// Game renderer for the studio viewport (mode 'edit'), the playtest and the exported ad ('playtest' | 'playable').
// Unity -> three: x stays, y stays, z flips (three.z = -unity.z); a Unity yaw of a degrees is three rotation.y = -a.
// Visual sources: data/unity (pipeline/unity) through ./assets.js; until a model is converted a labelled placeholder is drawn (never shipped silently:
// assets.js reports what is placeholder and the studio shows it).
import { loadGameAssets } from './assets.js';
import { createGameAudio } from '../engine/audio.js';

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

  // ---- weapon layer: child of the camera, drawn last after a depth clear (Unity: WeaponCamera depth 1)
  const weaponRoot = new THREE.Group(); weaponRoot.name = 'weapon';
  if (camera) camera.add(weaponRoot);
  // the clear and the gun live in three's TRANSPARENT pass (drawn after every world object, opaque or not): in the opaque pass the clear
  // came before the world's transparent objects (shadows, cutout cards, glass, blood), which then drew through walls
  const depthClear = new THREE.Mesh(own(new THREE.BufferGeometry()), own(new THREE.MeshBasicMaterial({ transparent: true })));
  depthClear.frustumCulled = false; depthClear.renderOrder = 900;
  depthClear.onBeforeRender = (r) => r.clearDepth();
  weaponRoot.add(depthClear);

  // ---- screen flash (EffectUI blood / booster flash) as a quad in front of the camera
  const flashMat = own(new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
  const flash = new THREE.Mesh(own(new THREE.PlaneGeometry(4, 4)), flashMat);
  flash.position.set(0, 0, -0.3); flash.renderOrder = 2000; flash.frustumCulled = false;
  if (camera) camera.add(flash);

  // ---- pools: tracers, muzzle flash, impacts
  const tracerMat = own(new THREE.LineBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.9 }));
  const tracerElec = own(new THREE.LineBasicMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.95 }));
  const tracers = [];
  const impactGeo = own(new THREE.SphereGeometry(0.08, 6, 4));
  const impactMats = { zombie: own(new THREE.MeshBasicMaterial({ color: 0x8a0000 })), reward: own(new THREE.MeshBasicMaterial({ color: 0xffd34d })), world: own(new THREE.MeshBasicMaterial({ color: 0xbfb8a8 })) };
  const impacts = [];

  const zombies = new Map(), rewards = new Map();
  const toThree = (p) => new THREE.Vector3(p[0], p[1], -p[2]);

  const api = {
    async setLevel(compiled, ctx) {
      C = compiled;
      assets = assets || await loadGameAssets({ THREE, bank, map: C.map, mode, settings });
      if (play && !audio) audio = createGameAudio({ bank, settings, tier: (settings && settings.quality && settings.quality.assetTier) || 'ad' });
      if (assets.world && !assets.world.parent) root.add(assets.world);
      if (assets.fog) scene.fog = assets.fog;
      if (assets.lights) for (const l of assets.lights) if (!l.parent) root.add(l);
      if (camera && play) {
        weaponRoot.children.filter((c) => c !== depthClear).forEach((c) => weaponRoot.remove(c));
        const w = assets.weaponView(C.player.weapon);
        weaponRoot.add(w.object); api._weapon = w;
      }
      if (camera) pose(C.geo.forwardYaw, C.geo.pitch0, 0, 0, 0, C.geo.eye);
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
      if (api._weapon && api._weapon.id !== snap.weapon) { weaponRoot.remove(api._weapon.object); api._weapon = assets.weaponView(snap.weapon); weaponRoot.add(api._weapon.object); }
      if (api._weapon) api._weapon.update(dt, snap);
      // sim events since the last frame: tracers and impacts
      const evs = snap.events || [];
      for (const e of evs) {
        if (e.seq <= lastSeq) continue;
        if (e.type === 'shot') { spawnTracer(snap, e); playShotFx(e); }
        else if (e.type === 'explode') fx('BomberExplotion_1', e.pos);
        else if (e.type === 'hit' && e.chain) { const z = snap.zombies.find((q) => q.id === e.id); if (z) fx('Electric', [z.pos[0], z.pos[1] + 1, z.pos[2]]); }
      }
      for (let i = effects.length - 1; i >= 0; i--) if (!effects[i].update(dt)) effects.splice(i, 1);
      if (evs.length) lastSeq = Math.max(lastSeq, evs[evs.length - 1].seq);
      for (let i = tracers.length - 1; i >= 0; i--) { const t = tracers[i]; t.life -= dt; if (t.life <= 0) { root.remove(t.line); t.line.geometry.dispose(); tracers.splice(i, 1); } }
      for (let i = impacts.length - 1; i >= 0; i--) { const m = impacts[i]; m.life -= dt; m.mesh.scale.setScalar(1 + (0.18 - m.life) * 6); if (m.life <= 0) { root.remove(m.mesh); impacts.splice(i, 1); } }
      // camera: view angles + director shake / zoom
      const cam = snap.dir ? snap.dir.camera : { shake: 0, zoom: 0, seed: 0 };
      pose(snap.camYaw, snap.pitch, cam.shake, cam.seed, cam.zoom, snap.eye);
      const f = snap.dir && snap.dir.flash;
      flashMat.opacity = f ? f.alpha : 0;
      if (f) flashMat.color.set(f.color);
    },
    resize(w, h) { if (camera) { camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); } api.viewport = { w, h }; },
    gameCamera: () => ({ projection: 'perspective', position: C ? C.geo.eye.slice() : [0, 1.6, 0], rotation: [C ? -(C.geo.pitch0 || 0) : 0, C ? C.geo.forwardYaw : 0, 0], fov: (C && C.presentation && C.presentation.camera.fov) || CAMERA_DEFAULT.fov, near: CAMERA_DEFAULT.near, far: CAMERA_DEFAULT.far }),
    dispose() {
      for (const h of effects) h.dispose();
      for (const [, z] of zombies) z.dispose();
      scene.remove(root); if (camera) scene.remove(camera);
      for (const d of disposables) d.dispose && d.dispose();
      if (assets && assets.dispose) assets.dispose();
      if (audio) audio.dispose();
    },
  };
  if (camera) api.camera = camera;

  function pose(yawDeg, pitchDeg, shake = 0, seed = 0, zoom = 0, eye = C && C.geo.eye) {
    if (!camera || !eye) return;
    const sx = shake ? Math.sin(seed * 91.7) * shake : 0, sy = shake ? Math.cos(seed * 77.3) * shake : 0;
    camera.position.set(eye[0] + sx * 0.3, eye[1] + sy * 0.3, -eye[2]);
    camera.rotation.set((pitchDeg + sy * 8) * D2R, -(yawDeg + sx * 8) * D2R, 0);
    const fov = ((C && C.presentation && C.presentation.camera.fov) || CAMERA_DEFAULT.fov) + zoom;
    if (camera.fov !== fov) {
      camera.fov = fov; camera.updateProjectionMatrix();
      // the gun is posed for the PLA WeaponCamera (fov 37): scaling its camera-space x/y by tan(fov/2)/tan(37/2) projects it exactly as at 37 on any map fov (WWZ 60)
      const k = Math.tan(((fov - zoom) * D2R) / 2) / Math.tan((CAMERA_DEFAULT.fov * D2R) / 2);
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
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-d[0], -d[1], -d[2]));   // Effect faces the shooter (Unity space)
    fx(e.hit === 'zombie' ? 'BloodEffectZom' : e.hit === 'concrete' ? 'ConcreteImpact' : 'MetalImpact', at, [q.x, q.y, q.z, q.w]);   // BulletAndEffect.EffectBullet[0 | 2 | 1]
  }

  function spawnTracer(snap, e) {
    const from = api._weapon ? api._weapon.muzzleWorld(camera) : camera.position.clone();
    const d = e.dir, eye = snap.eye, dist = e.dist || 65;
    const to = new THREE.Vector3(eye[0] + d[0] * dist, eye[1] + d[1] * dist, -(eye[2] + d[2] * dist));
    const g = new THREE.BufferGeometry().setFromPoints([from, to]);
    const line = new THREE.Line(g, e.electric ? tracerElec : tracerMat);
    root.add(line); tracers.push({ line, life: 0.05 });
    if ((e.hit !== 'world' || dist < 65) && !(assets && assets.vfx)) {
      const m = new THREE.Mesh(impactGeo, impactMats[e.hit] || impactMats.world); m.position.copy(to);
      root.add(m); impacts.push({ mesh: m, life: 0.18 });
    }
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
          : new THREE.Mesh(own(new THREE.ConeGeometry(0.25, 0.6, 12)), own(new THREE.MeshBasicMaterial({ color: 0x4ade80, wireframe: true })));
      if (e.kind === 'spawn') vis.position.y = 0.9;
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
