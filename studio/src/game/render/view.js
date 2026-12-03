// Game renderer for the studio viewport (mode 'edit'), the playtest and the exported ad ('playtest' | 'playable').
// Unity -> three: x stays, y stays, z flips (three.z = -unity.z); a Unity yaw of a degrees is three rotation.y = -a.
// Visual sources: data/unity (pipeline/unity) through ./assets.js; until a model is converted a labelled placeholder is drawn (never shipped silently:
// assets.js reports what is placeholder and the studio shows it).
import { loadGameAssets } from './assets.js';
import { createGameAudio } from '../engine/audio.js';
import { createScreenFx } from './screenfx.js';
import { createLighting } from './lighting.js';
import PLA from '../../../data/gameplay/pla.json' with { type: 'json' };

const D2R = Math.PI / 180;
export const CAMERA_DEFAULT = { fov: 37, near: 0.28, far: 2000 };   // scene_wwz02_section1 MainCamera / WeaponCamera

export function createZhRenderer({ THREE, scene, bank, settings, mode }) {
  const root = new THREE.Group(); root.name = 'ZombieHunter';
  scene.add(root);
  const disposables = [];
  const own = (x) => { disposables.push(x); return x; };
  const play = mode === 'playtest' || mode === 'playable';
  let C = null, assets = null, lastSeq = 0, audio = null;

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

  const zombies = new Map(), rewards = new Map();
  const toThree = (p) => new THREE.Vector3(p[0], p[1], -p[2]);

  const api = {
    async setLevel(compiled, ctx) {
      C = compiled;
      assets = assets || await loadGameAssets({ THREE, bank, map: C.map, mode, settings });
      if (play && !audio) audio = createGameAudio({ bank, settings, tier: (settings && settings.quality && settings.quality.assetTier) || 'ad' });
      lastSeq = 0; shake = null; if (audio) audio.reset(); if (screen) screen.reset();   // a retry is a new sim whose events count from 1 again
      if (assets.world && !assets.world.parent) root.add(assets.world);
      if (assets.fog) scene.fog = assets.fog;
      if (assets.lights) for (const l of assets.lights) if (!l.parent) root.add(l);
      lighting.apply(C.lighting, assets.lights, assets.world);
      if (camera && play) {
        weaponRoot.children.filter((c) => c !== depthClear).forEach((c) => weaponRoot.remove(c));
        const w = assets.weaponView(C.player.weapon, C.weaponView && C.weaponView[C.player.weapon]);
        weaponRoot.add(w.object); api._weapon = w;
      }
      if (camera) { const near = C.geo.near || CAMERA_DEFAULT.near; if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); } pose(C.geo.forwardYaw, C.geo.pitch0, 0, 0, C.geo.eye); }   // WWZ maps: FPCamera near 0.1 (PLA 0.28)
      for (const [, z] of zombies) z.dispose(); zombies.clear();
      for (const [, r] of rewards) root.remove(r.object); rewards.clear();
      if (mode === 'scene') { drawEditOverlay(); sceneEntries(ctx && ctx.entries); }   // the Core's Flat view is a front elevation for grid games: nothing useful to draw there
    },
    update(dt, snap) {
      if (!snap || !C || !assets) return;
      // zombies
      const seen = new Set();
      for (const s of snap.zombies) {
        let z = zombies.get(s.id);
        if (!z) { z = assets.zombie(s.key); root.add(z.object); zombies.set(s.id, z); }
        z.object.position.copy(toThree(s.pos)); z.object.rotation.set(0, -s.yaw * D2R, 0);   // Unity yaw a -> three -a (the model sits in a z-mirrored Unity root)
        z.object.visible = !s.hidden;
        z.update(dt, s);
        seen.add(s.id);
      }
      for (const [id, z] of zombies) if (!seen.has(id)) { root.remove(z.object); z.dispose(); zombies.delete(id); }
      // rewards
      const rs = new Set();
      for (const s of snap.rewards) {
        let r = rewards.get(s.id);
        if (!r) { r = assets.reward(s.key); root.add(r.object); rewards.set(s.id, r); }
        r.object.position.copy(toThree(s.pos)); r.object.rotation.y = -s.spin * D2R;   // PowerUpDisplay rotates about Unity Y
        r.object.visible = !s.collected;
        rs.add(s.id);
      }
      for (const [id, r] of rewards) if (!rs.has(id)) { root.remove(r.object); rewards.delete(id); }
      if (audio) audio.update(snap);
      if (!camera) return;
      // weapon swap and per-weapon view
      if (api._weapon && api._weapon.id !== snap.weapon) { weaponRoot.remove(api._weapon.object); api._weapon = assets.weaponView(snap.weapon, C.weaponView && C.weaponView[snap.weapon]); weaponRoot.add(api._weapon.object); }
      if (api._weapon) api._weapon.update(dt, snap);
      // sim events since the last frame: what PLA plays for each
      const evs = snap.events || [];
      for (const e of evs) {
        if (e.seq <= lastSeq) continue;
        if (e.type === 'shot') { playShotFx(e); const r = SHAKE_RANGE[snap.weapon]; if (r) shake = { t: 0, dur: 0.1, mag: 0.05, range: r, seed: e.seq }; }   // WeaponController.ShakeCamera(0.1, 0.05)
        else if (e.type === 'explode') fx('BomberExplotion_1', e.pos);
        else if (e.type === 'rewardCollect') fx(e.reward, e.pos); // PowerUpDisplay.CollectedEffect, by reward prefab
        else if (e.type === 'weakBurst') fx('BloodExplotionHead', e.pos);   // WeaknessExplosionController.explosionVFX (bot_zom_bighand)
        else if (e.type === 'missileBlast') {
          fx('BigExplosion_Rocket', e.at); // Rocket._explosion in the PLA prefab
          shake = { t: 0, dur: 0.2, mag: 0.05, range: [-30, 30], seed: e.seq }; // RocketController (Map6_Zombie)
        }
        else if (e.type === 'playerHit') { if (screen) screen.hit(e.seq); }
        else if (e.type === 'lose') { if (screen) screen.lose(e.seq); }
        else if (e.type === 'hit' && e.chain) { const z = snap.zombies.find((q) => q.id === e.id); if (z) fx('Electric', [z.pos[0], z.pos[1] + 1, z.pos[2]]); }
      }
      for (let i = effects.length - 1; i >= 0; i--) if (!effects[i].update(dt)) effects.splice(i, 1);
      if (evs.length) lastSeq = Math.max(lastSeq, evs[evs.length - 1].seq);
      let sx = 0, sy = 0;
      if (shake) {
        shake.t += dt; shake.n = (shake.n || 0) + 1;
        if (shake.t >= shake.dur) shake = null;
        else { const [a, b] = shake.range, r = (k) => { const x = Math.sin(shake.seed * 12.9898 + shake.n * 78.233 + k) * 43758.5453; return x - Math.floor(x); }; sx = (a + (b - a) * r(1)) * shake.mag; sy = (a + (b - a) * r(2)) * shake.mag; }
      }
      pose(snap.camYaw, snap.pitch, sx, sy, snap.eye);
      if (screen) screen.update(dt);
    },
    resize(w, h) { if (camera) { camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); } api.viewport = { w, h }; },
    gameCamera: () => ({ projection: 'perspective', position: C ? C.geo.eye.slice() : [0, 1.6, 0], rotation: [C ? -(C.geo.pitch0 || 0) : 0, C ? C.geo.forwardYaw : 0, 0], fov: (C && C.presentation && C.presentation.camera.fov) || CAMERA_DEFAULT.fov, near: (C && C.geo.near) || CAMERA_DEFAULT.near, far: CAMERA_DEFAULT.far }),
    dispose() {
      for (const h of effects) h.dispose();
      if (screen) screen.dispose();
      lighting.dispose();
      for (const [, z] of zombies) z.dispose();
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
  const MAX_FX = 40;
  function fx(id, pos, quat, parent = fxRoot, order = 0) {
    if (!assets || !assets.vfx || effects.length >= MAX_FX) return;
    assets.vfx.spawn(id, parent, pos, quat).then((h) => { if (!h) return; if (order) h.group.traverse((o) => { o.renderOrder = order; }); effects.push(h); });
  }
  function playShotFx(e) {
    if (api._weapon && api._weapon.fxParent) { const p = api._weapon.fxParent(); if (p) fx('Weapon50', [0, 0, 0], [0, 0, 0, 1], p, 1001); }
    if (e.hit === 'world' || !e.from) return;
    const d = e.dir, at = [e.from[0] + d[0] * e.dist, e.from[1] + d[1] * e.dist, e.from[2] + d[2] * e.dist];
    fx(e.hit === 'zombie' ? 'BloodEffectZom' : e.hit === 'concrete' ? 'ConcreteImpact' : 'MetalImpact', at, [0, 0, 0, 1]);   // BulletAndEffect.EffectBullet[0 | 2 | 1]; Effect.Init(pos) sets the position only
  }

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
        : e.kind === 'spawn' ? new THREE.Mesh(own(new THREE.CylinderGeometry(0.3, 0.3, 1.8, 10)), own(new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.45, depthWrite: false })))
          : e.kind === 'waypoint' ? new THREE.Mesh(own(new THREE.SphereGeometry(0.22, 12, 8)), own(new THREE.MeshBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.8, depthTest: false })))
          : new THREE.Mesh(own(new THREE.ConeGeometry(0.25, 0.6, 12)), own(new THREE.MeshBasicMaterial({ color: 0x4ade80, wireframe: true })));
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
      const mat = own(new THREE.LineDashedMaterial({ color: colors[k++ % colors.length], dashSize: 0.4, gapSize: 0.25 }));
      for (const p of list) { const ln = new THREE.Line(own(new THREE.BufferGeometry().setFromPoints(p.points.map(toThree))), mat); ln.computeLineDistances(); g.add(ln); }
    }
    const eyeM = new THREE.Mesh(own(new THREE.SphereGeometry(0.25, 12, 8)), own(new THREE.MeshBasicMaterial({ color: 0x4ade80 })));
    eyeM.position.copy(toThree(C.geo.eye)); g.add(eyeM);
    root.add(g);
  }
  return api;
}
