// MOCK game used ONLY by tests (pipeline/export, pipeline/networks, tools): a minimal but complete GameAdapter. Never imported by src/app or src/playable
// directly (build/runtime.mjs `game: 'src/game-mock/index.js'` swaps it in for `src/game/index.js`). Level = any stage JSON (data/levels/1.json).
//   compileLevel   frame of the stage (cols x rows x cell) + counts
//   createSim      a clock that "wins" after options.duration seconds (default 6); forceEnd(win); deterministic score from the seeded rng; digest()
//   createRenderer one rotating box + the stage frame, added to ctx.scene
//   assetManifest  rules.json + items.json when the bank has them (pack size stays small); settings.mockPackAll -> everything outside levels/
//   renderer.addView                   a PlayTest copy (one more camera on the same run)
//   camera / audioEvents / renderer.gameCamera + setCamera   the Properties module's hooks (a perspective camera that cannot change projection live, three sound events)
//   modelOptimize  models/<id>.msh in the MSH1 format (msh1.js): the Model Lab / src/shared/modelopt on a second, foreign model codec
//   playtestStats, liveSettingPaths, createPlayable (+ setLiveSettings)  the Playtest module's optional hooks
//   setBot         the Auto Test module's default path: a bot with { skill, rng } wins with probability skill ^ (rows / 12), so the five profiles and the stages rate differently
//   scene          the Scene Editor module's seam: five props (level.Scene3D, default list while the level has none) with pos / rot / scale, a renderer in mode 'scene', two gizmos, issue flags, a palette drop
import { registerGameAdapter } from '../shared/game-adapter.mjs';
import { mulberry32 } from '../shared/rng.mjs';
import { msh1 } from './msh1.js';

function compileLevel(json) {
  const g = (json && json.Grid) || {};
  const cols = g.Columns || 11, rows = g.Rows || 23, cell = g.CellSize || 1.171003;
  return { id: json && json.StageId != null ? json.StageId : 0, cols, rows, cell, bounds: { minX: -cols * cell / 2, maxX: cols * cell / 2, minY: -rows * cell, maxY: 0 },
    items: ((json && json.Items) || []).length, lanes: ((json && json.Lanes) || []).length };
}

function createSim(compiled, { seed = 1, options = {} } = {}) {
  const rng = mulberry32(seed), duration = options.duration || 6;
  const sim = {
    time: 0, done: false, result: null, score: 0, bot: null,
    step(dt) {
      if (sim.done) return;
      sim.time += dt; sim.score += rng() * dt;
      if (sim.time < duration) return;
      const b = sim.bot;   // an Auto Test bot ({ skill 0..1, rng }) wins with probability skill ^ (rows / 12): the taller the stage the harder; any other bot or none always wins
      sim.done = true; sim.result = !b || typeof b.rng !== 'function' || b.rng() < Math.pow(b.skill, compiled.rows / 12) ? 'won' : 'lost';
    },
    forceEnd(win) { sim.done = true; sim.result = win ? 'won' : 'lost'; },
    setBot(p) { sim.bot = p; },
    snapshot() { return { time: sim.time, score: sim.score, angle: sim.time * 2 }; },
    digest() { return `${compiled.id}:${sim.time.toFixed(3)}:${sim.score.toFixed(6)}:${sim.result}`; },
  };
  return sim;
}

const MOCK_CAM = { projection: 'perspective', position: [0, 6, -10], rotation: [20, 0, 0], fov: 50, orthSize: 8, near: 0.1, far: 200 };

// ---- scene (Scene Editor module): Unity space, y up, the ground at y = 0, the mock camera looks at the origin from z = -10
const SCENE_DEFAULT = [
  { id: 0, shape: 'box', label: 'Crate', pos: [-3, 0.5, 2], rot: [0, 20, 0], scale: [1, 1, 1], color: 0xffb41f },
  { id: 1, shape: 'sphere', label: 'Ball', pos: [0, 0.5, 0], rot: [0, 0, 0], scale: [1, 1, 1], color: 0x46e6ff },
  { id: 2, shape: 'cylinder', label: 'Drum', pos: [3, 0.75, 3], rot: [0, 0, 0], scale: [1, 1.5, 1], color: 0xff5d73 },
  { id: 3, shape: 'cone', label: 'Cone', pos: [-1.5, 0.5, 5], rot: [0, 45, 0], scale: [1, 1, 1], color: 0x8bff6b },
  { id: 4, shape: 'box', label: 'Wall', group: 'Walls', pos: [0, 1, 8], rot: [0, 0, 0], scale: [8, 2, 0.4], color: 0x6a7fa8 },
];
const sceneList = (level) => (level && level.Scene3D) || SCENE_DEFAULT;
const sceneOwn = (level) => (level.Scene3D ||= JSON.parse(JSON.stringify(SCENE_DEFAULT)));   // the first edit copies the defaults into the level
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const sceneScene = {
  entries: (level) => sceneList(level).map((o) => ({ kind: 'prop', id: o.id, label: o.label, group: o.group || 'Props', icon: o.shape === 'sphere' ? 'target' : 'cube', color: hex(o.color), shape: o.shape,
    pos: o.pos.slice(), rot: o.rot.slice(), scale: o.scale.slice(), size: [1, 1, 1] })),
  transformEntry(level, key, patch) {
    const o = sceneOwn(level).find((x) => `prop:${x.id}` === key);
    if (o) for (const k of ['pos', 'rot', 'scale']) if (patch[k]) o[k] = patch[k].slice();
  },
  groundY: 0,
  settingsAffectsScene: ['mockScene'],
  hierarchy: { issues: (level) => Object.fromEntries(sceneList(level).filter((o) => o.pos[1] < 0).map((o) => [`prop:${o.id}`, 'Below the ground'])) },
  dropMime: 'application/x-mock-object',
  drop(level, data, point) {
    const list = sceneOwn(level), id = list.reduce((m, o) => Math.max(m, o.id), -1) + 1;
    list.push({ id, shape: (data && data.shape) || 'box', label: (data && data.label) || 'Dropped', pos: [Math.round(point[0] * 100) / 100, Math.round((point[1] + 0.5) * 100) / 100, Math.round(point[2] * 100) / 100], rot: [0, 0, 0], scale: [1, 1, 1], color: 0xc58bff });
    return `prop:${id}`;
  },
  gizmos: [
    { id: 'spawn', label: 'Spawn point', default: true, create({ THREE }) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd34d, depthTest: false, transparent: true })); m.position.set(0, 0.2, 2); m.renderOrder = 30;
      return { object: m, draw(g, { project }) { const p = project([0, 0.2, -2]); if (p[2] < 1) { g.fillStyle = '#ffd34d'; g.font = '650 10.5px system-ui, sans-serif'; g.fillText('Spawn', p[0] + 10, p[1] + 4); } } };
    } },
    { id: 'limits', label: 'Level limits', default: false, create({ THREE }) {
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(12, 4, 20)), new THREE.LineBasicMaterial({ color: 0x7dff6b, transparent: true, opacity: 0.7 })); l.position.set(0, 2, -4);
      return { object: l };
    } },
  ],
};
function createSceneRenderer({ THREE, scene, mode }) {
  const calls = (globalThis.__mockRenderer = globalThis.__mockRenderer || { created: 0, setLevel: 0, update: 0, dispose: 0, modes: [] });
  calls.created++; calls.modes.push(mode); calls.scene = (calls.scene || 0) + 1;
  const group = new THREE.Group(), meshes = new Map(), geo = { box: new THREE.BoxGeometry(1, 1, 1), sphere: new THREE.SphereGeometry(0.5, 20, 14), cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 20), cone: new THREE.ConeGeometry(0.5, 1, 20) };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshLambertMaterial({ color: 0x1b2a40 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01;
  const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(-4, 9, 6);
  group.add(floor, new THREE.AmbientLight(0xffffff, 0.8), sun);
  scene.add(group);
  const qy = new THREE.Quaternion(), qx = new THREE.Quaternion(), qz = new THREE.Quaternion();
  return {
    setLevel(c, ctx) {
      const entries = (ctx && ctx.entries) || [], seen = new Set();
      for (const e of entries) {
        const k = `${e.kind}:${e.id}`; seen.add(k);
        let m = meshes.get(k);
        if (!m) { m = new THREE.Mesh(geo[e.shape] || geo.box, new THREE.MeshLambertMaterial({ color: new THREE.Color(e.color || '#ffffff') })); m.userData.sceneKey = k; meshes.set(k, m); group.add(m); }
        const r = e.rot || [0, 0, 0], d = Math.PI / 180;                                  // Unity Euler (Z, X, Y) -> quaternion, then the z mirror into three
        qy.setFromAxisAngle({ x: 0, y: 1, z: 0 }, r[1] * d); qx.setFromAxisAngle({ x: 1, y: 0, z: 0 }, r[0] * d); qz.setFromAxisAngle({ x: 0, y: 0, z: 1 }, r[2] * d);
        qy.multiply(qx).multiply(qz); m.quaternion.set(-qy.x, -qy.y, qy.z, qy.w);
        m.position.set(e.pos[0], e.pos[1], -e.pos[2]); const s = e.scale || [1, 1, 1]; m.scale.set(s[0], s[1], s[2]);
      }
      for (const [k, m] of meshes) if (!seen.has(k)) { group.remove(m); m.material.dispose(); meshes.delete(k); }
    },
    update() {},
    gameCamera: () => ({ ...MOCK_CAM, ...((globalThis.__studio && globalThis.__studio.settings && globalThis.__studio.settings.camera) || {}) }),
    dispose() { calls.dispose++; scene.remove(group); for (const g of Object.values(geo)) g.dispose(); },
  };
}

function createRenderer({ THREE, scene, mode, settings }) {
  if (mode === 'scene') return createSceneRenderer({ THREE, scene, mode });
  const calls = (globalThis.__mockRenderer = globalThis.__mockRenderer || { created: 0, setLevel: 0, update: 0, dispose: 0, modes: [] });   // test probe (tools/studio_renderer_test.mjs)
  calls.created++; calls.modes.push(mode);
  let cam = { ...MOCK_CAM, ...((settings && settings.camera) || {}) };                       // the projection is fixed when the renderer is created (like a game's camera type)
  const projection = cam.projection;
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffb41f }));
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x1b2a40 }));
  frame.position.z = -1; group.add(frame, box); scene.add(group);
  return {
    setLevel(c) { calls.setLevel++; frame.scale.set(c.cols * c.cell, c.rows * c.cell, 1); frame.position.set(0, -c.rows * c.cell / 2, -1); box.position.set(0, -c.rows * c.cell / 2, 0); box.scale.setScalar(c.cell * 3); },
    update(dt, snap) { calls.update++; if (snap) { box.rotation.z = snap.angle; box.rotation.x = snap.angle * 0.5; } },
    gameCamera: () => ({ ...cam, position: [...cam.position], rotation: [...cam.rotation] }),
    setCamera(c) { calls.setCamera = (calls.setCamera || 0) + 1; calls.lastCamera = c; if (c.projection !== projection) return false; cam = { ...c }; return true; },   // false: another projection needs a new renderer
    /** a PlayTest copy draws this run from its own camera (app/modules/playtest/viewer.js): a perspective camera on the box */
    addView() {
      calls.views = (calls.views || 0) + 1;
      const c = new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 1000);
      const aim = () => { c.position.set(box.position.x, box.position.y, box.scale.x * 4 + 2); c.lookAt(box.position); };
      aim(); scene.add(c);
      return { camera: c, resize: (w, h) => { aim(); c.aspect = w / Math.max(1, h); c.updateProjectionMatrix(); }, dispose: () => { calls.viewsClosed = (calls.viewsClosed || 0) + 1; scene.remove(c); } };
    },
    dispose() { calls.dispose++; scene.remove(group); },
  };
}

async function assetManifest(compiled, settings = {}, { bank } = {}) {
  const has = (p) => (bank ? bank.has(p) : true);
  const files = ['rules.json', 'items.json'].filter(has);
  const reasons = Object.fromEntries(files.map((p) => [p, 'mock game data document']));
  if (settings.mockPackAll && bank) for (const p of bank.paths()) if (!p.startsWith('levels/') && !files.includes(p)) { files.push(p); reasons[p] = 'mockPackAll'; }
  if (settings.mockMissing) { files.push(settings.mockMissing); reasons[settings.mockMissing] = 'mockMissing (test: a needed file the bank lacks)'; }
  return { files, reasons };
}

export const mockAdapter = {
  id: 'mock',
  compileLevel, createSim, createRenderer, assetManifest,
  validateLevel(json) { const errors = []; if (!json || !json.Grid) errors.push({ code: 'MOCK_NO_GRID', message: 'the stage has no Grid', path: 'Grid' }); return { ok: !errors.length, errors, warnings: [] }; },
  levelName: (json) => (json && (json.DraftName || `Stage ${json.StageId}`)) || 'mock',
  levelId: (json) => `stage_${json && json.StageId}`,
  docPaths: ['rules.json', 'items.json'],
  defaultSettings: () => ({}),
  audioEvents: () => [{ id: 'tap', label: 'Tap', volume: 0.8 }, { id: 'win', label: 'Win jingle', volume: 1 }, { id: 'lose', label: 'Lose sting', volume: 1 }],
  scene: sceneScene,
  hasItem: (level, kind, id) => kind !== 'prop' || sceneList(level).some((o) => o.id === id),   // selection pruning after an undo (the Scene Editor selects props)
  camera: { defaults: MOCK_CAM },                                                         // settings.camera as it is: no mapping
  playtestStats: (snap) => [{ icon: 'target', label: 'Score', value: snap.score.toFixed(1) }],
  liveSettingPaths: ['mockLive'],
  createPlayable(o) {   // test probe (tools/playtest_ui_test.mjs): setLiveSettings answers true unless settings.mockLive === 'rebuild'
    const g = new o.GenericPlayable(o), live = globalThis.__mockLive = globalThis.__mockLive || { calls: 0, last: null };
    live.built = o.settings;
    g.setLiveSettings = (s) => { live.calls++; live.last = s.mockLive; return s.mockLive !== 'rebuild'; };
    return g;
  },
  modelOptimize: {
    codec: msh1,
    resolve: (bank, id) => (bank.has(`models/${id}.msh`) ? `models/${id}.msh` : null),
    models: (editor) => { const b = editor.assets && editor.assets.bank; return b ? b.paths().filter((p) => /^models\/[^/]+\.msh$/.test(p)).map((p) => ({ id: p.slice(7, -4), kind: 'prop' })) : []; },
    budgets: { prop: { tris: 1000, bytes: 32 * 1024 } },
  },
};
registerGameAdapter(mockAdapter);
/** alias so that `src/game/studio.js` (which imports `mockAdapter`) still bundles when a studio test build swaps the registration module (`node build/build.mjs --game src/game-mock/index.js`) */
export const starterAdapter = mockAdapter;
