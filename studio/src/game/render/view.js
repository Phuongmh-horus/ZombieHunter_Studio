// Game renderer for the studio viewport (mode 'edit'), the playtest and the exported ad ('playtest' | 'playable').
// Unity -> three: x stays, y stays, z flips (three.z = -unity.z); a Unity yaw of a degrees is three rotation.y = -a.
// Visual sources: data/unity (pipeline/unity) through ./assets.js; until a model is converted a labelled placeholder is drawn (never shipped silently:
// assets.js reports what is placeholder and the studio shows it).
import { loadGameAssets } from './assets.js';
import { createGameAudio } from '../engine/audio.js';
import { effectValue, particleSettings, zombieOutlineSettings } from '../effects.mjs';
import { createScreenFx } from './screenfx.js';
import { jumpPoint } from '../sim/terrain.mjs';
import { createLighting } from './lighting.js';
import PLA from '../../../data/gameplay/pla.json' with { type: 'json' };

const D2R = Math.PI / 180;
export const CAMERA_DEFAULT = { fov: 37, near: 0.28, far: 2000 };   // scene_wwz02_section1 MainCamera / WeaponCamera

export const bossWorldOcclusion = new WeakMap();

export function createZhRenderer({ THREE, scene, bank, settings, mode }) {
  const root = new THREE.Group(); root.name = 'ZombieHunter';
  scene.add(root);
  const disposables = [];
  const own = (x) => { disposables.push(x); return x; };
  const play = mode === 'playtest' || mode === 'playable';
  let C = null, assets = null, lastSeq = 0, audio = null;
  let tutorialOutline = false, rimFx = null;
  let bossOccluded = null;

  function mapOcclusion(world) {
    // Some visible scene geometry (e.g. pillars and vehicles) is absent from the gameplay colliders.
    world.updateWorldMatrix(true, true);
    const meshes = [];
    const opaque = (material) => material?.visible && !material.transparent && !material.alphaTest;
    world.traverseVisible((object) => {
      if (!object.isMesh) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (materials.some(opaque)) {
        if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
        meshes.push(object);
      }
    });
    const ray = new THREE.Raycaster(), direction = new THREE.Vector3(), hits = [];
    return (from, to) => {
      ray.ray.origin.set(from[0], from[1], -from[2]);
      direction.set(to[0], to[1], -to[2]).sub(ray.ray.origin);
      ray.far = direction.length() - 0.3;
      ray.ray.direction.copy(direction.normalize());
      return meshes.some((mesh) => {
        hits.length = 0;
        ray.intersectObject(mesh, false, hits);
        return hits.some(({ face }) => opaque(Array.isArray(mesh.material) ? mesh.material[face.materialIndex] : mesh.material));
      });
    };
  }

  // every mode but 'scene' (the Scene view brings its own camera) looks through the game camera; in 'edit' the Core viewport then shows the player's view of the map
  const camera = mode !== 'scene' ? new THREE.PerspectiveCamera(CAMERA_DEFAULT.fov, 9 / 16, CAMERA_DEFAULT.near, CAMERA_DEFAULT.far) : null;
  if (camera) { camera.rotation.order = 'YXZ'; scene.add(camera); }
  scene.fog = null;
  const lighting = createLighting({ THREE, root, useExposure: !!camera });   // doc.lighting: brightness pass, ambient on the dynamic objects, movable lights (the Scene view has no camera: it shows the objects, not the exposure)

  // ---- weapon layer: child of the camera, drawn last after a depth clear (Unity: WeaponCamera depth 1)
  const weaponRoot = new THREE.Group(); weaponRoot.name = 'weapon';
  if (camera) camera.add(weaponRoot);
  // the clear and the gun live in three's TRANSPARENT pass (drawn after every world object, opaque or not): in the opaque pass the clear
  // came before the world's transparent objects (shadows, cutout cards, glass, blood), which then drew through walls
  const depthClear = new THREE.Mesh(own(new THREE.BufferGeometry()), own(new THREE.MeshBasicMaterial({ transparent: true })));
  depthClear.frustumCulled = false; depthClear.renderOrder = 900;
  depthClear.onBeforeRender = (r) => r.clearDepth();
  weaponRoot.add(depthClear);

  // ---- PLA screen effects (EffectUI on a player hit, ScreenImpactEffect on a loss) and camera shakes (WeaponController per shot, RocketController per blast)
  const screen = camera && play ? createScreenFx({ THREE, camera, bank }) : null;
  const SHAKE_RANGE = Object.fromEntries((PLA.scene.weaponControllers || []).map((w) => [`w${String(w.weaponInfo).replace(/\D/g, '')}`, w.shootBasedOnGunDirection ? w.shakeCam : null]));
  let shake = null;   // { t, dur, mag, range, seed }: Euler(x, y) = Random(range) * magnitude, a new pick every frame (ShakeCamera)

  const zombies = new Map(), rewards = new Map(), props = new Map();
  let rocket = null;
  const seen = new Set(), rs = new Set(), ps = new Set();
  const setPosition = (object, p) => object.position.set(p[0], p[1], -p[2]);
  const toThree = (p) => new THREE.Vector3(p[0], p[1], -p[2]);

  const hpGeometry = own(new THREE.PlaneGeometry(1, 1));
  const barInk = (color) => own(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  const hpBack = barInk('#251a20'), hpGold = barInk('#ffcc57'), hpRed = barInk('#e44748'), hpElite = barInk('#ff9047');
  function healthBar(s) {
    const boss = !!s.boss || C.zombies[s.key]?.isBoss;
    const elite = boss || !/^bot_zombie_nor_/.test(s.key);   // every normal walker (nurse, suit, woman, bikini...) gets the small bar
    const width = boss ? 1.85 : elite ? 0.96 : 0.68;
    const height = boss ? 0.14 : elite ? 0.10 : 0.065;
    const group = new THREE.Group();
    const layer = (material, w, h, depth) => {
      const mesh = new THREE.Mesh(hpGeometry, material);
      mesh.scale.set(w, h, 1);
      mesh.position.z = depth;
      group.add(mesh);
      return mesh;
    };
    if (elite) layer(hpGold, width + 0.08, height + 0.065, 0);
    layer(hpBack, width, height, 0.006);
    const fill = layer(elite && !boss ? hpElite : hpRed, width, height * 0.67, 0.012);
    root.add(group);
    return { group, fill, width, y: /ogre/.test(s.key) ? 4.05 : boss || /bomber/.test(s.key) ? 2.85 : /dog/.test(s.key) ? 1.24 : 1.92 };
  }

  function makeRocket() {
    const group = new THREE.Group();
    const metal = own(new THREE.MeshStandardMaterial({ color: '#8797aa', metalness: 0.45, roughness: 0.38 }));
    const trim = own(new THREE.MeshBasicMaterial({ color: '#df8547' }));
    const flame = own(new THREE.MeshBasicMaterial({ color: '#ffd276', transparent: true, opacity: 0.82, depthWrite: false }));
    const part = (geometry, material, z, direction = 1) => {
      const mesh = new THREE.Mesh(own(geometry), material);
      mesh.rotation.x = direction * Math.PI / 2;
      mesh.position.z = z;
      group.add(mesh);
      return mesh;
    };
    part(new THREE.CylinderGeometry(0.13, 0.15, 0.68, 10), metal, 0);
    part(new THREE.ConeGeometry(0.13, 0.37, 10), trim, 0.52);
    part(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10), trim, -0.27);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(own(new THREE.BoxGeometry(0.045, 0.36, 0.24)), metal);
      fin.rotation.z = i * Math.PI / 2;
      fin.position.set(-Math.sin(fin.rotation.z) * 0.13, Math.cos(fin.rotation.z) * 0.13, -0.27);
      group.add(fin);
    }
    const exhaust = part(new THREE.ConeGeometry(0.12, 0.98, 10), flame, -0.83, -1);
    group.userData.exhaust = exhaust;
    return group;
  }

  let assetLoad = null, levelRevision = 0;
  const api = {
    async setLevel(compiled, ctx) {
      const revision = ++levelRevision;
      if (bossWorldOcclusion.get(C) === bossOccluded) bossWorldOcclusion.delete(C);
      C = compiled;
      tutorialOutline = !!C.presentation?.tutorial?.outline;
      const outlineFx = zombieOutlineSettings(C.presentation?.effects);
      rimFx = outlineFx.enabled ? outlineFx : null;
      if (!assets) {
        const loaded = await (assetLoad ||= loadGameAssets({ THREE, bank, map: C.map, mode, settings, compiled: C }).then((result) => {
          if (disposed) result.dispose?.();
          else assets = result;
          return result;
        }).finally(() => { assetLoad = null; }));
        if (disposed || revision !== levelRevision || assets !== loaded) return;
      }
      if (play && !settings?.scenePreview) audio?.dispose();
      if (play && !settings?.scenePreview) audio = createGameAudio({ bank, settings, compiled: C, overrides: C.presentation?.effects?.sounds, tier: (settings && settings.quality && settings.quality.assetTier) || 'lite' });
      if (rocket) root.remove(rocket);
      if (!rocket && play && C.mech.missileSupport.enabled) rocket = makeRocket();
      shells?.handle?.dispose(); shells = null;
      lastSeq = 0; shake = null; if (audio) audio.reset(); if (screen) screen.reset();   // a retry is a new sim whose events count from 1 again
      if (assets.world && !assets.world.parent) root.add(assets.world);
      if (play && assets.world && C.mech.bossFight.enabled) {
        bossOccluded = mapOcclusion(assets.world);
        bossWorldOcclusion.set(C, bossOccluded);
      }
      if (assets.fog) scene.fog = assets.fog;
      if (assets.lights) for (const l of assets.lights) if (!l.parent) root.add(l);
      lighting.apply(C.lighting, assets.lights, assets.world);
      if (camera && play) {
        weaponRoot.children.filter((c) => c !== depthClear).forEach((c) => weaponRoot.remove(c));
        const w = assets.weaponView(C.player.weapon, C.weaponView && C.weaponView[C.player.weapon]);
        weaponRoot.add(w.object); api._weapon = w;
      }
      if (camera) { const near = C.geo.near || CAMERA_DEFAULT.near; if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); } pose(C.geo.forwardYaw, C.geo.pitch0, 0, 0, C.geo.eye); }   // WWZ maps: FPCamera near 0.1 (PLA 0.28)
      for (const [, z] of zombies) { z.dispose(); if (z.hpBar) root.remove(z.hpBar.group); } zombies.clear();
      for (const [, r] of rewards) root.remove(r.object); rewards.clear();
      for (const [, q] of props) root.remove(q.object); props.clear(); cutFov = null;
      if (mode === 'scene') { clearOverlayResources(); drawEditOverlay(); sceneEntries(ctx && ctx.entries); }   // the Core's Flat view is a front elevation for grid games: nothing useful to draw there
    },
    update(dt, snap) {
      if (!snap || !C || !assets) return;
      // zombies
      seen.clear();
      for (const s of snap.zombies) {
        let z = zombies.get(s.id);
        if (!z) { z = assets.zombie(s.key); root.add(z.object); zombies.set(s.id, z); }
        setPosition(z.object, s.pos); z.object.rotation.set(0, -s.yaw * D2R, 0);   // Unity yaw a -> three -a (the model sits in a z-mirrored Unity root)
        z.object.visible = !s.hidden;
        const alive = play && s.hp > 0 && !s.hidden && s.state !== 'arrive';
        z.update(dt, s, alive && tutorialOutline, alive ? rimFx : null);
        const showHp = play && camera && !snap.cutscene && !s.hidden && s.hp > 0 && s.hitAge < 2.25;
        if (showHp && !z.hpBar) z.hpBar = healthBar(s);
        if (z.hpBar) {
          const { group, fill, width, y } = z.hpBar;
          group.visible = !!showHp;
          if (showHp) {
            const ratio = Math.min(1, s.hp / s.maxHp);
            group.position.copy(z.object.position);
            group.position.y += y;
            group.quaternion.copy(camera.quaternion);
            fill.scale.x = width * ratio;
            fill.position.x = (ratio - 1) * width / 2;
          }
        }
        seen.add(s.id);
      }
      for (const [id, z] of zombies) if (!seen.has(id)) { root.remove(z.object); if (z.hpBar) root.remove(z.hpBar.group); z.dispose(); zombies.delete(id); }
      // rewards
      rs.clear();
      for (const s of snap.rewards) {
        let r = rewards.get(s.id);
        if (!r) { r = assets.reward(s.key); root.add(r.object); rewards.set(s.id, r); }
        setPosition(r.object, s.pos); r.object.rotation.y = -s.spin * D2R;   // PowerUpDisplay rotates about Unity Y
        r.object.visible = !s.collected;
        rs.add(s.id);
      }
      for (const [id, r] of rewards) if (!rs.has(id)) { root.remove(r.object); rewards.delete(id); }
      // playable 2: gas cylinders (a shot one is gone from the snapshot; the explosion is an event)
      ps.clear();
      for (const s of snap.blobs || []) {
        let blob = props.get(s.id);
        if (!blob) { blob = assets.reward('BloodBlobBullet'); root.add(blob.object); props.set(s.id, blob); }
        setPosition(blob.object, s.pos);
        blob.object.rotation.set(s.t * 1.6, -s.yaw * D2R + s.t * 1.8, -s.t);
        blob.object.scale.set(1 + 0.09 * Math.sin(s.t * 7), 1 - 0.09 * Math.sin(s.t * 7), 1);
        ps.add(s.id);
      }
      for (const s of snap.props || []) {
        let q = props.get(s.id);
        if (!q) { q = assets.prop ? assets.prop(s.barrel) : null; if (!q) continue; root.add(q.object); props.set(s.id, q); }
        setPosition(q.object, s.pos); ps.add(s.id);
      }
      for (const [id, q] of props) if (!ps.has(id)) { root.remove(q.object); props.delete(id); }
      if (camera && play) updateMarks(dt, snap);
      if (audio) audio.update(snap);
      if (!camera) return;
      const missile = snap.missiles?.[0];
      if (missile && rocket) {
        if (!rocket.parent) root.add(rocket);
        const target = toThree(missile.at);
        rocket.position.copy(toThree(missile.from)).lerp(target, 1 - missile.t / missile.duration);
        rocket.lookAt(target);
        const exhaust = particleSettings(C.presentation?.effects, 'rocketExhaust');
        rocket.userData.exhaust.visible = exhaust.enabled;
        rocket.userData.exhaust.scale.set(exhaust.scale, exhaust.scale * (0.85 + 0.15 * Math.sin(snap.time * 90)), exhaust.scale);
      } else if (rocket?.parent) root.remove(rocket);
      // weapon swap and per-weapon view
      if (api._weapon && api._weapon.id !== snap.weapon) { weaponRoot.remove(api._weapon.object); api._weapon = assets.weaponView(snap.weapon, C.weaponView && C.weaponView[snap.weapon]); weaponRoot.add(api._weapon.object); }
      if (api._weapon) api._weapon.update(dt, snap);
      const shellFx = particleSettings(C.presentation?.effects, 'Weapon50');
      const manualShells = !!api._weapon?.shellParent;
      const shellParent = shellFx.enabled && (manualShells ? api._weapon.shellParent()
        : snap.firing && /^(w50|w87)$/.test(snap.weapon) ? api._weapon?.fxParent() : null);
      if (shells?.parent !== shellParent) {
        shells?.handle?.stop();
        shells = shellParent ? { parent: shellParent, shots: 0 } : null;
        if (shells) {
          const run = shells;
          const scale = shellFx.scale * (manualShells ? 0.42 : 1);
          assets.vfx?.spawn('Weapon50', run.parent, undefined, undefined, scale, (s) => s.name === 'DropShells', { manual: manualShells, atOrigin: manualShells }).then((handle) => {
            if (!handle) return;
            if (disposed || shells !== run) { handle.dispose(); return; }
            run.handle = handle;
            if (run.shots) handle.emit(run.shots);
            handle.group.traverse((o) => { o.renderOrder = 1001; });
            trackEffect(handle, manualShells ? Infinity : shellFx.lifetime);
          });
        }
      }
      // sim events since the last frame: what PLA plays for each
      const evs = snap.events || [], shots = [];
      for (const e of evs) {
        if (e.seq <= lastSeq) continue;
        if (e.type === 'shot') {
          if (manualShells && shells) {
            if (shells.handle) shells.handle.emit(1);
            else shells.shots = Math.min(3, shells.shots + 1);
          }
          shots.push(e); const r = SHAKE_RANGE[snap.weapon]; if (r) shake = { t: 0, dur: 0.1, mag: 0.05, range: r, seed: e.seq }; }   // WeaponController.ShakeCamera(0.1, 0.05)
        else if (e.type === 'explode') fx(e.dog ? 'BomberExplotion_2' : 'BomberExplotion_1', e.pos);
        else if (e.type === 'rewardCollect') fx(e.reward, e.pos); // PowerUpDisplay.CollectedEffect, by reward prefab
        else if (e.type === 'weakBurst') fx('BloodExplotionHead', e.pos);   // WeaknessExplosionController.explosionVFX (bot_zom_bighand)
        else if (e.type === 'missileBlast') {
          fx('BigExplosion_Rocket', e.at); // ExplosionRocket._timeRelease in the PLA prefab
          shake = { t: 0, dur: 0.2, mag: 0.05, range: [-30, 30], seed: e.seq }; // RocketController (Map6_Zombie)
        }
        else if (e.type === 'slam') fx('bot_zom_bighand', e.at);
        else if (e.type === 'ogreRoar') shake = { t: 0, dur: 0.5, mag: 0.05, range: [-30, 30], seed: e.seq };
        else if (e.type === 'ogreBlast') fx('ExplosionOgreOptimize', e.at, undefined, fxRoot, 0, e.final ? 1 : 0.7);
        else if (e.type === 'ogreBlobEnd') fx('BloodExplotionHead', e.at, undefined, fxRoot, 0, e.broken ? 0.6 : 0.9);
        else if (e.type === 'propExplode') fx('Oxygen_tanks_02', e.pos, undefined, fxRoot, 0, e.barrel ? 1.2 : 1); // BinhGa.Explosion plays the cylinder's own ParticleSystem
        else if (e.type === 'bossHit' && C.mech.hitShake && C.mech.hitShake.enabled) shake = { t: 0, dur: 0.5, mag: 0.08, range: [-30, 30], seed: e.seq };   // ref EventAnim_BossZomSwat.ShakeCamera(0.5, 0.1)
        else if (e.type === 'playerHit') {
          if (screen && C.presentation?.effects?.screen?.playerHit?.enabled !== false) screen.hit(e.seq, C.presentation?.effects?.screen?.playerHit);
          const H = C.mech.hitShake; if (H && H.enabled && !(shake && shake.dur >= H.dur)) shake = { t: 0, dur: H.dur, mag: H.mag, range: [-30, 30], seed: e.seq };   // playable 2: the camera shakes when the player is hit
        }
        else if (e.type === 'lose') { if (screen && C.presentation?.effects?.screen?.glass?.enabled !== false) screen.lose(e.seq, C.presentation?.effects?.screen?.glass); }
        else if (e.type === 'hit' && e.chain) { const z = snap.zombies.find((q) => q.id === e.id); if (z) fx('Electric', [z.pos[0], z.pos[1] + 1, z.pos[2]]); }
      }
      for (let i = effects.length - 1; i >= 0; i--) if (!effects[i].update(dt)) effects.splice(i, 1);
      if (evs.length) lastSeq = Math.max(lastSeq, evs[evs.length - 1].seq);
      let sx = 0, sy = 0;
      if (shake) {
        shake.t += dt; shake.n = (shake.n || 0) + 1;
        if (shake.t >= shake.dur) shake = null;
        else { const [a, b] = shake.range, r = (k) => { const x = Math.sin(shake.seed * 12.9898 + shake.n * 78.233 + k) * 43758.5453; return x - Math.floor(x); }; const mag = shake.mag * effectValue(C.presentation?.effects?.screen?.shake?.strength, 1, 0, 4); sx = (a + (b - a) * r(1)) * mag; sy = (a + (b - a) * r(2)) * mag; }
      }
      if (snap.cutscene) { const c = cutscenePose(snap); pose(c.yaw, c.pitch, sx + c.sx, sy + c.sy, c.eye); setFov(c.fov); }   // boss cutscene (ref CutSceneCam.MoveFromAToB + a light shake)
      else { pose(snap.camYaw, snap.pitch, sx, sy, snap.eye); if (cutFov != null) setFov(null); }
      for (const shot of shots) playShotFx(shot);
      if (screen) screen.update(dt);
    },
    resize(w, h) { if (camera) { camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); } api.viewport = { w, h }; },
    gameCamera: () => ({ projection: 'perspective', position: C ? C.geo.eye.slice() : [0, 1.6, 0], rotation: [C ? -(C.geo.pitch0 || 0) : 0, C ? C.geo.forwardYaw : 0, 0], fov: (C && C.presentation && C.presentation.camera.fov) || CAMERA_DEFAULT.fov, near: (C && C.geo.near) || CAMERA_DEFAULT.near, far: CAMERA_DEFAULT.far }),
    dispose() {
      for (const k of ['tut', 'weak', 'weak2']) if (marks[k]) root.remove(marks[k]);
      if (bossWorldOcclusion.get(C) === bossOccluded) bossWorldOcclusion.delete(C);
      disposed = true;
      clearOverlayResources();
      for (const h of effects) h.dispose();
      if (screen) screen.dispose();
      lighting.dispose();
      for (const [, z] of zombies) { z.dispose(); if (z.hpBar) root.remove(z.hpBar.group); }
      scene.remove(root); if (camera) scene.remove(camera);
      for (const d of disposables) d.dispose && d.dispose();
      if (assets && assets.dispose) assets.dispose();
      if (audio) audio.dispose();
    },
  };
  if (camera) api.camera = camera;

  /** view angles + the shake offset (degrees, Unity Euler(x, y) on the shake camera: a rotation only, ShakeCamera never moves it) */
  function pose(yawDeg, pitchDeg, shakeX = 0, shakeY = 0, eye = C && C.geo.eye) {
    if (!camera || !eye) return;
    camera.position.set(eye[0], eye[1], -eye[2]);
    camera.rotation.set((pitchDeg - shakeX) * D2R, -(yawDeg + shakeY) * D2R, 0);
    const fov = (C && C.presentation && C.presentation.camera.fov) || CAMERA_DEFAULT.fov;
    if (camera.fov !== fov) {
      camera.fov = fov; camera.updateProjectionMatrix();
      // the gun is posed for the PLA WeaponCamera (fov 37): scaling its camera-space x/y by tan(fov/2)/tan(37/2) projects it exactly as at 37 on any map fov (WWZ 60)
      const k = Math.tan((fov * D2R) / 2) / Math.tan((CAMERA_DEFAULT.fov * D2R) / 2);
      weaponRoot.scale.set(k, k, 1);
    }
  }

  // Unity VFX (engine/particles.js): world effects under a z-mirrored root, the muzzle flash under the weapon model (weapon layer)
  const fxRoot = new THREE.Group(); fxRoot.scale.z = -1; root.add(fxRoot);
  const effects = [];
  let shells = null, disposed = false;
  const MAX_FX = 40;
  function fx(id, pos, quat, parent = fxRoot, order = 0, gain = 1, atOrigin = false) {
    if (!assets?.vfx || effects.length >= MAX_FX) return;
    const { enabled, scale, lifetime } = particleSettings(C.presentation?.effects, id);
    if (!enabled) return;
    const include = (s) => {
      if (id === 'Weapon50') return !s.looping;
      // Shuriken's opaque splash card and ten-metre flash hide the target in the first-person web view.
      return !id.startsWith('BomberExplotion_') || (s.name !== 'Water' && s.name !== 'Bloodball');
    };
    assets.vfx.spawn(id, parent, pos, quat, scale * gain, include, { atOrigin }).then((h) => {
      if (!h) return;
      if (disposed) { h.dispose(); return; }
      if (order) h.group.traverse((o) => { o.renderOrder = order; });
      trackEffect(h, lifetime);
    });
  }
  function trackEffect(handle, lifetime) {
    let age = 0;
    effects.push(lifetime === Infinity ? handle : {
      dispose: () => handle.dispose(),
      update(dt) {
        age += dt;
        if (age >= lifetime) { handle.dispose(); return false; }
        return handle.update(dt);
      },
    });
  }
  const bulletForward = new THREE.Vector3(0, 0, -1);
  function shotTracer(muzzle, shot) {
    if (!assets.bullet) return;
    const start = muzzle.getWorldPosition(new THREE.Vector3());
    const distance = Math.min(shot.dist, 24);
    const end = new THREE.Vector3(...shot.from.map((v, i) => v + shot.dir[i] * distance));
    end.z *= -1;
    const direction = end.sub(start);
    const length = direction.length();
    if (length < 0.05 || distance < 0.6) return;
    direction.normalize();
    const bullet = assets.bullet.clone();
    bullet.name = 'bullet-tracer';
    bullet.position.copy(start);
    bullet.quaternion.setFromUnitVectors(bulletForward, direction);
    let trail, head;
    bullet.traverse((node) => {
      if (node.userData.unityName === 'Trail') trail = node;
      if (node.userData.unityName === 'Norman') head = node;
    });
    trail.scale.x = 0;
    const headScale = head.scale.clone();
    head.scale.multiplyScalar(0.25);
    root.add(bullet);
    let age = 0;
    // Show the departure from the barrel for the first few frames before reaching PLA's 300 m/s.
    const departureSpeed = 18, flightSpeed = 300;
    const departureDistance = Math.min(1.35, length);
    const departureTime = departureDistance / departureSpeed;
    trackEffect({
      update(dt) {
        age += dt;
        const travelled = Math.min(age, departureTime) * departureSpeed + Math.max(0, age - departureTime) * flightSpeed;
        bullet.position.copy(start).addScaledVector(direction, travelled);
        trail.scale.x = Math.min(3.5, travelled / 4.54);
        head.scale.copy(headScale).multiplyScalar(0.25 + 0.75 * Math.min(1, age / departureTime));
        return true;
      },
      dispose() { bullet.removeFromParent(); },
    }, departureTime + (length - departureDistance) / flightSpeed);
  }
  function playShotFx(e) {
    const muzzle = api._weapon?.fxParent?.();
    const fps = !!api._weapon?.shellParent;
    if (muzzle && fps && e.from) shotTracer(muzzle, e);
    if (muzzle) fx('Weapon50', [0, 0, 0], undefined, muzzle, 1001, fps ? 0.065 : 1, fps);
    if (e.hit === 'world' || !e.from) return;
    const d = e.dir, at = [e.from[0] + d[0] * e.dist, e.from[1] + d[1] * e.dist, e.from[2] + d[2] * e.dist];
    fx(e.hit === 'zombie' || e.hit === 'blob' ? 'BloodEffectZom' : e.hit === 'concrete' ? 'ConcreteImpact' : 'MetalImpact', at, undefined, fxRoot, 0, e.hit === 'blob' ? 0.55 : 1);   // BulletAndEffect.EffectBullet[0 | 2 | 1]; Effect.Init(pos) sets the position only
  }

  // ---- playable 2: the camera of the boss cutscene, the red target rings
  let cutFov = null;
  function setFov(f) {   // the cutscene widens the lens a little (ref: MoveFromAToB(0, 1, 2.5, 70)); null = back to the level's lens
    if (!camera) return;
    const base = (C && C.presentation && C.presentation.camera.fov) || CAMERA_DEFAULT.fov, want = f == null ? base : f;
    if (Math.abs(camera.fov - want) > 1e-3) { camera.fov = want; camera.updateProjectionMatrix(); const k = Math.tan((want * D2R) / 2) / Math.tan((CAMERA_DEFAULT.fov * D2R) / 2); weaponRoot.scale.set(k, k, 1); }
    cutFov = f;
  }
  function cutscenePose(snap) {
    const c = snap.cutscene, u = Math.min(1, c.t / c.dur), ease = (x) => x * x * (3 - 2 * x);
    const k = ease(Math.min(1, u / 0.35));   // glide to the boss, then hold on it until the sim hands the camera back
    const t = c.target;
    const eye = snap.eye, dx = t[0] - eye[0], dy = t[1] - eye[1], dz = t[2] - eye[2];
    const yaw = Math.atan2(dx, dz) / D2R, pitch = Math.atan2(dy, Math.hypot(dx, dz)) / D2R;
    const lerpA = (a, b, x) => a + (((b - a + 540) % 360) - 180) * x;
    const j = (n) => { const v = Math.sin(snap.time * 91.7 + n * 12.9) * 43758.5453; return v - Math.floor(v) - 0.5; };
    return { yaw: lerpA(snap.camYaw, yaw, k), pitch: snap.pitch + (pitch - snap.pitch) * k, eye, fov: (C.presentation?.camera?.fov || CAMERA_DEFAULT.fov) - 8 * k, sx: j(1) * 1.2 * k, sy: j(2) * 1.2 * k };
  }
  // the target mark: PLA's Detector art (p2_target_outer_red = the spiky outer ring, p2_target_inner_red = the inner ring; bank, pipeline/unity/convert-playable2-ui.mjs); a drawn ring when the bank lacks them
  const marks = { tut: null, weak: null, weak2: null }, blobMarks = [], ringTex = {};
  const ringTexture = (key, amber) => {
    const id = amber ? key + 'Amber' : key;
    if (ringTex[id]) return ringTex[id];
    const t = ringTex[id] = own(new THREE.Texture()); t.colorSpace = THREE.SRGBColorSpace;
    const doc = C && C.presentation && C.presentation.targetRing;
    const drawn = () => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'); g.strokeStyle = amber ? '#ffca25' : '#ff2020'; g.lineWidth = key === 'outer' ? 7 : 6; g.beginPath(); g.arc(64, 64, key === 'outer' ? 58 : 38, 0, Math.PI * 2); g.stroke(); t.image = cv; t.needsUpdate = true; };
    if (typeof doc === 'string' && bank && bank.has && bank.has(doc)) {
      bank.json(doc).then((j) => bank.url(`unity/${j.files[key].file}`)).then((u) => new THREE.TextureLoader().loadAsync(u)).then((l) => {
        if (amber) {
          const canvas = document.createElement('canvas');
          canvas.width = l.image.width; canvas.height = l.image.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(l.image, 0, 0);
          ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = '#ffca25';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          t.image = canvas;
        } else t.image = l.image;
        l.dispose();
        t.needsUpdate = true;
      }).catch(drawn);
    } else drawn();
    return t;
  };
  function ringSprite(amber = false) {   // two sprites that turn against each other
    const g = new THREE.Group(), mk = (key, k) => { const sp = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: ringTexture(key, amber), transparent: true, depthTest: false, depthWrite: false }))); sp.renderOrder = 950; sp.scale.setScalar(k); g.add(sp); return sp; };
    g.userData.outer = mk('outer', 1); g.userData.inner = mk('inner', 0.62); g.visible = false; root.add(g); return g;
  }
  const spinRing = (g, a) => { g.userData.outer.material.rotation += a; g.userData.inner.material.rotation -= a * 1.4; };
  function updateMarks(dt, snap) {   // red rotating ring on the tutorial target zombie; red ring on the boss's exposed weak point
    const tid = snap.dir && snap.dir.target, tz = tid != null ? snap.zombies.find((z) => z.id === tid) : null;
    if (tz) {
      const sp = marks.tut || (marks.tut = ringSprite()), p = toThree([tz.pos[0], tz.pos[1] + 1.25, tz.pos[2]]);
      sp.position.copy(p); sp.scale.setScalar(Math.max(0.85, Math.hypot(tz.pos[0] - snap.eye[0], tz.pos[2] - snap.eye[2]) * 0.05));   // about the same size on screen near and far
      spinRing(sp, dt * 2.6); sp.visible = true;
    } else if (marks.tut) marks.tut.visible = false;
    for (const [i, blob] of (snap.blobs || []).entries()) {
      const mark = blobMarks[i] || (blobMarks[i] = ringSprite(true));
      mark.position.copy(toThree(blob.pos));
      mark.scale.setScalar(1.55 + 0.12 * Math.sin(snap.time * 9));
      spinRing(mark, dt * 2.6);
      mark.visible = true;
    }
    for (let i = snap.blobs?.length || 0; i < blobMarks.length; i++) blobMarks[i].visible = false;
    const bz = snap.zombies.find((z) => z.boss && z.boss.weak);
    const targets = bz ? bz.boss.weakParts || [bz.boss.weak] : [];
    for (const [index, key] of ['weak', 'weak2'].entries()) {
      const point = targets[index];
      if (!point) { if (marks[key]) marks[key].visible = false; continue; }
      const mark = marks[key] || (marks[key] = ringSprite());
      mark.position.copy(toThree(point.pos)); mark.scale.setScalar(0.7 + 0.12 * Math.sin(snap.time * 12));
      spinRing(mark, -dt * 3); mark.visible = true;
    }
  }

  const overlayResources = [];
  const ownOverlay = (resource) => { overlayResources.push(resource); return resource; };
  const clearOverlayResources = () => { for (const resource of overlayResources.splice(0)) resource.dispose(); };

  // Scene view: one picking root per adapter.scene entry (userData.sceneKey = 'kind:id'), rebuilt on every level change
  let entryRoot = null;
  function sceneEntries(entries) {
    if (entryRoot) root.remove(entryRoot);
    entryRoot = new THREE.Group(); entryRoot.name = 'entries'; root.add(entryRoot);
    const REWARD_KEY = { RapidFire: 'powerup_reward_hitable', ChangeMachineGun: 'Powerup_Lazer' };
    for (const e of entries || []) {
      const holder = new THREE.Group(); holder.userData.sceneKey = `${e.kind}:${e.id}`;
      holder.position.copy(toThree(e.pos));
      const vis = e.kind === 'reward' ? assets.reward(REWARD_KEY[e.type] || e.type).object
        : e.kind === 'prop' ? assets.prop(e.barrel).object
        : e.kind === 'spawn' ? new THREE.Mesh(ownOverlay(new THREE.CylinderGeometry(0.3, 0.3, 1.8, 10)), ownOverlay(new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.45, depthWrite: false })))
          : e.kind === 'waypoint' ? new THREE.Mesh(ownOverlay(new THREE.SphereGeometry(0.22, 12, 8)), ownOverlay(new THREE.MeshBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.8, depthTest: false })))
          : new THREE.Mesh(ownOverlay(new THREE.ConeGeometry(0.25, 0.6, 12)), ownOverlay(new THREE.MeshBasicMaterial({ color: 0x4ade80, wireframe: true })));
      if (e.kind === 'spawn') vis.position.y = 0.9;
      if (e.kind === 'waypoint') { vis.position.y = 0.2; vis.renderOrder = 800; }
      if (e.kind === 'player') { vis.rotation.x = -Math.PI / 2; holder.rotation.set(-(e.rot[0]) * D2R, -e.rot[1] * D2R, 0, 'YXZ'); }
      vis.traverse((o) => { o.userData.sceneKey = holder.userData.sceneKey; });
      holder.add(vis); entryRoot.add(holder);
    }
  }

  let pathGroup = null;
  function drawEditOverlay() {
    // spawn paths (PathManager) used by the scenario's rounds and the player's eye, read from the compiled scene
    if (pathGroup) root.remove(pathGroup);
    const g = pathGroup = new THREE.Group(); g.name = 'paths'; g.userData.editorOnly = true;   // Scene camera preview leaves it out
    const colors = [0xff5a5a, 0x5ad1ff, 0xffd34d, 0x8cff6b, 0xd18cff];
    let k = 0;
    for (const [type, list] of Object.entries(C.geo.paths)) {
      if (!C.rounds.some((r) => r.bots.some((b) => b.botType === type))) continue;
      const mat = ownOverlay(new THREE.LineDashedMaterial({ color: colors[k++ % colors.length], dashSize: 0.4, gapSize: 0.25 }));
      const ramp = ownOverlay(new THREE.LineBasicMaterial({ color: 0x4ade80 }));
      const jump = ownOverlay(new THREE.LineBasicMaterial({ color: 0xffa347 }));
      for (const p of list) {
        if (!C.mech.terrain.enabled || !p.kinds) {
          const line = new THREE.Line(ownOverlay(new THREE.BufferGeometry().setFromPoints(p.points.map(toThree))), mat);
          line.computeLineDistances(); g.add(line);
          continue;
        }
        for (const [i, b] of p.points.slice(1).entries()) {
          const a = p.points[i], kind = p.kinds[i];
          const points = kind === 'jump' ? Array.from({ length: 17 }, (_, j) => jumpPoint(a, b, j / 16, p.drop ? { ...C.mech.terrain.jump, freeFallAbove: 0.01 } : C.mech.terrain.jump)) : [a, b];
          const line = new THREE.Line(ownOverlay(new THREE.BufferGeometry().setFromPoints(points.map(toThree))), kind === 'jump' ? jump : kind === 'ramp' ? ramp : mat);
          line.computeLineDistances(); g.add(line);
        }
      }
    }
    const eyeM = new THREE.Mesh(ownOverlay(new THREE.SphereGeometry(0.25, 12, 8)), ownOverlay(new THREE.MeshBasicMaterial({ color: 0x4ade80 })));
    eyeM.position.copy(toThree(C.geo.eye)); g.add(eyeM);
    root.add(g);
  }
  return api;
}
