// SPIKE (T1, docs/PLAN_V2.md): a first-person stand-still shooter registered as a GameAdapter WITHOUT touching a core file and WITHOUT a real grid:
// compileLevel returns the placeholder frame { cols:1, rows:1, cell:1 }. Placeholder boxes only; not the game, never shipped (build: --game spikes/fps-nogrid/index.js).
import { registerGameAdapter } from '../../src/shared/game-adapter.mjs';
import { createSpikeSim, DEFAULT_ZOMBIES, EYE, YAW_LIMIT } from './sim.mjs';
import { spikeUiDoc, hudScope, HUD_SAMPLE } from './ui-doc.mjs';

const D2R = Math.PI / 180;
export const SPIKE_CAM = { projection: 'perspective', position: [0, 1.6, 0], rotation: [0, 0, 0], fov: 60, orthSize: 4, near: 0.1, far: 120 };
export const SPIKE_LEVEL = { StageId: 101, DraftName: 'SPIKE fps-nogrid', Grid: { Columns: 16, Rows: 4, CellSize: 1 }, Player: { hp: 100 }, Zombies: DEFAULT_ZOMBIES.map((z) => ({ ...z, pos: z.pos.slice() })) };

// compiled.camera: only the viewport's "game view" without a running playtest reads it (src/app/viewport/core.js:312-322, `c.camera.at(..).three`, orthographic); the stub keeps that branch alive.
const CAMERA_STUB = { scroll: { minY: 0, maxY: 0, homeY: 0, canScroll: false }, gridTopY: 0, at: () => ({ three: { left: -8, right: 8, top: 4, bottom: -1, near: 0.3, far: 100, position: [0, 0, 50], rotationXRad: 0 } }) };

export function compileLevel(json) {
  const L = json || {};
  const list = Array.isArray(L.Zombies) && L.Zombies.length ? L.Zombies : DEFAULT_ZOMBIES;
  const g = L.Grid || {}, cols = g.Columns || 16, rows = g.Rows || 4, cell = g.CellSize || 1;   // the studio frames editor.frame = level.Grid (editor.js:86), so the placeholder frame is a 16 x 4 m "front elevation" box
  return {
    id: L.StageId != null ? L.StageId : 0, cols, rows, cell, bounds: { minX: -cols * cell / 2, maxX: cols * cell / 2, minY: -rows * cell, maxY: 0 },
    player: { hp: (L.Player && L.Player.hp) || 100 },
    zombies: list.map((z) => ({ id: z.id, pos: z.pos.slice(), speed: z.speed != null ? z.speed : 1.1, hp: z.hp != null ? z.hp : 90 })),
    camera: CAMERA_STUB,
  };
}

const sceneList = (level) => (level && Array.isArray(level.Zombies) && level.Zombies.length ? level.Zombies : DEFAULT_ZOMBIES);
const sceneOwn = (level) => (level.Zombies = level.Zombies && level.Zombies.length ? level.Zombies : JSON.parse(JSON.stringify(DEFAULT_ZOMBIES)));

function createRenderer({ THREE, scene, settings, mode }) {
  const probe = (globalThis.__spikeRenderer = globalThis.__spikeRenderer || { created: 0, modes: [], setLevel: 0, update: 0, dispose: 0 });
  probe.created++; probe.modes.push(mode);
  let cam = { ...SPIKE_CAM, ...((settings && settings.camera) || {}) };
  const projection = cam.projection;
  const group = new THREE.Group(); group.name = 'SPIKE fps-nogrid';
  const geos = [], mats = [];
  const G = (g) => { geos.push(g); return g; }, M = (c) => { const m = new THREE.MeshBasicMaterial({ color: c }); mats.push(m); return m; };
  const floor = new THREE.Mesh(G(new THREE.PlaneGeometry(14, 60)), M(0x2a3140)); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -24);
  const wallL = new THREE.Mesh(G(new THREE.BoxGeometry(0.4, 4, 60)), M(0x56627a)), wallR = wallL.clone(), back = new THREE.Mesh(G(new THREE.BoxGeometry(14, 4, 0.4)), M(0x3c455a));
  wallL.position.set(-7, 2, -24); wallR.position.set(7, 2, -24); back.position.set(0, 2, -54);
  const muzzle = new THREE.Mesh(G(new THREE.PlaneGeometry(0.35, 0.35)), M(0xffd34d)); muzzle.visible = false;
  const body = G(new THREE.BoxGeometry(0.6, 1.2, 0.4)), head = G(new THREE.BoxGeometry(0.34, 0.34, 0.34));
  group.add(floor, wallL, wallR, back, muzzle);
  const zs = new Map();   // id -> { root, bodyMat }
  let label = null;
  scene.add(group);

  const camera = mode === 'playtest' || mode === 'playable' ? new THREE.PerspectiveCamera(cam.fov, 9 / 16, cam.near, cam.far) : null;
  const pose = (yaw = 0, pitch = 0) => {
    if (!camera) return;
    camera.position.set(cam.position[0], cam.position[1], -cam.position[2]);
    camera.rotation.set(-(cam.rotation[0] + pitch) * D2R, -(cam.rotation[1] + yaw) * D2R, 0, 'YXZ');
    camera.fov = cam.fov; camera.near = cam.near; camera.far = cam.far; camera.updateProjectionMatrix();
    muzzle.position.set(camera.position.x + Math.sin(-(cam.rotation[1] + yaw) * D2R) * -0.9, camera.position.y - 0.18, camera.position.z - Math.cos((cam.rotation[1] + yaw) * D2R) * 0.9);
    muzzle.quaternion.copy(camera.quaternion);
  };
  pose();

  const ensure = (id, key) => {
    let z = zs.get(id);
    if (!z) {
      const root = new THREE.Group(), bm = M(0x5fa35a), b = new THREE.Mesh(body, bm), h = new THREE.Mesh(head, M(0xd9c7a1));
      b.position.y = 0.6; h.position.y = 1.4; root.add(b, h);
      if (key) { root.userData.sceneKey = key; b.userData.sceneKey = key; h.userData.sceneKey = key; }
      group.add(root); z = { root, bm }; zs.set(id, z);
    }
    return z;
  };
  const prune = (seen) => { for (const [id, z] of zs) if (!seen.has(id)) { group.remove(z.root); zs.delete(id); } };

  const api = {
    setLevel(c, ctx) {
      probe.setLevel++;
      if (mode === 'edit') group.position.y = -c.rows * c.cell;   // Flat viewport = orthographic front elevation of the frame [-rows*cell, 0]: lower the world (y 0..rows) into it
      const seen = new Set();
      const entries = ctx && ctx.entries;
      const list = entries ? entries.filter((e) => e.kind === 'zombie').map((e) => ({ id: e.id, pos: e.pos, key: `${e.kind}:${e.id}` })) : c.zombies.map((z) => ({ id: z.id, pos: z.pos }));
      for (const z of list) { const m = ensure(z.id, z.key); m.root.position.set(z.pos[0], z.pos[1], -z.pos[2]); m.root.rotation.set(0, 0, 0); seen.add(z.id); m.bm.color.setHex(0x5fa35a); }
      prune(seen);
      if (!label && typeof document !== 'undefined') {
        const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
        const g = cv.getContext('2d'); g.fillStyle = '#ffd34d'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.fillText('SPIKE', 128, 46);
        const tex = new THREE.CanvasTexture(cv); const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true }); mats.push(m, tex);
        label = new THREE.Mesh(G(new THREE.PlaneGeometry(4, 1)), m); label.position.set(0, 3, -53.7); group.add(label);
      }
      if (camera) pose();
    },
    update(dt, snap) {
      probe.update++;
      if (!snap) return;
      for (const s of snap.zombies) {
        const z = zs.get(s.id); if (!z) continue;
        z.root.position.x = s.x; z.root.position.z = -s.z;
        const k = s.dead ? Math.min(1, s.deadT * 3) : 0;
        z.root.rotation.set(-k * Math.PI / 2, 0, 0); z.root.position.y = -k * 0.2;
        z.bm.color.setHex(snap.hitId === s.id && snap.hitAge < 0.12 ? 0xff3b30 : 0x5fa35a);
      }
      muzzle.visible = !!snap.muzzle;
      pose(snap.yaw, snap.pitch);
    },
    resize(w, h) { if (camera) { camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); } },
    gameCamera: () => ({ ...cam, position: [...cam.position], rotation: [...cam.rotation] }),
    setCamera(c) { if (c.projection !== projection) return false; cam = { ...c }; pose(); return true; },
    dispose() {
      probe.dispose++; scene.remove(group);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
  if (camera) api.camera = camera;
  return api;
}

const sceneSeam = {
  entries: (level) => sceneList(level).map((z) => ({ kind: 'zombie', id: z.id, label: `Zombie ${z.id}`, group: 'Zombies', pos: z.pos.slice(), rot: [0, 180, 0], scale: [1, 1, 1], size: [0.6, 1.8, 0.4], offset: [0, 0.9, 0], scalable: false, color: '#5fa35a' })),
  transformEntry(level, key, patch) {
    const z = sceneOwn(level).find((o) => `zombie:${o.id}` === key);
    if (z && patch.pos) z.pos = patch.pos.slice();
  },
  groundY: 0,
  hierarchy: { issues: (level) => Object.fromEntries(sceneList(level).filter((z) => z.pos[2] < 2).map((z) => [`zombie:${z.id}`, 'Too close to the player'])) },
  gizmos: [{
    id: 'aimLimits', label: 'Aim limits', default: true,
    create({ THREE }) {
      const a = YAW_LIMIT * D2R, L = 30, pts = [EYE[0], EYE[1], -EYE[2], Math.sin(-a) * L, EYE[1], -Math.cos(a) * L, EYE[0], EYE[1], -EYE[2], Math.sin(a) * L, EYE[1], -Math.cos(a) * L];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      return { object: new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x7dff6b })) };
    },
  }],
};

async function assetManifest() { return { files: [], reasons: {} }; }

export const spikeAdapter = {
  id: 'spike-fps-nogrid',
  compileLevel,
  createSim: (compiled, { seed = 1, options } = {}) => createSpikeSim(compiled, { seed, options }),
  createRenderer,
  assetManifest,
  validateLevel(json) { const errors = []; if (!json || !Array.isArray(json.Zombies) || !json.Zombies.length) return { ok: true, errors, warnings: [{ code: 'SPIKE_DEFAULT_ZOMBIES', message: 'no Zombies in the stage: the default wave is used' }] }; return { ok: true, errors, warnings: [] }; },
  levelName: (json) => (json && (json.DraftName || `Stage ${json.StageId}`)) || 'SPIKE',
  levelId: (json) => `stage_${json && json.StageId}`,
  docPaths: [],
  defaultSettings: () => ({}),
  scene: sceneSeam,
  hasItem: (level, kind, id) => kind !== 'zombie' || sceneList(level).some((z) => z.id === id),
  camera: { defaults: SPIKE_CAM },
  ui: { defaultDoc: spikeUiDoc, hud: (snap) => hudScope(snap), sample: HUD_SAMPLE },
  playtestStats: (snap) => [{ icon: 'target', label: 'Kills', value: `${snap.kills}/${snap.total}` }],
};
registerGameAdapter(spikeAdapter);
/** alias: `src/game/studio.js` (swapped in by gameSwapPlugin) imports `starterAdapter` from the registration module */
export const starterAdapter = spikeAdapter;
