// THE registration point of the game. Imported by src/app/main.jsx (the studio) and src/playable/entry.js (the exported ad runtime):
// importing this module registers the GameAdapter. The studio and the exporter never import the game directly (docs/EDITOR_CONTRACT.md section 7).
// This is the STARTER game: a stage is { StageId, DraftName, Grid:{Columns,Rows,CellSize}, Items:[], Lanes:[] }; the sim is a clock that wins after
// `options.duration` seconds. Replace this file (and data/) with your game; keep the five required members (docs/NEW_GAME.md).
//   REQUIRED  compileLevel(json) -> compiled (pure)      createSim(compiled,{seed,options}) -> fixed-step sim      createRenderer(ctx) -> {setLevel,update,dispose}
//             assetManifest(compiled, settings, {bank,prune}) -> {files, reasons}
//   OPTIONAL  validateLevel, parseLevel, serializeLevel, levelName, levelId, docPaths, defaultSettings, settingsSchema, adPreset, adKnobs (false hides the Ad tab balance block), createPlayable, thumbnail
import { registerGameAdapter } from '../shared/game-adapter.mjs';
import { mulberry32 } from '../shared/rng.mjs';

export function compileLevel(json) {
  const g = (json && json.Grid) || {};
  const cols = g.Columns || 11, rows = g.Rows || 23, cell = g.CellSize || 1;
  return { id: json && json.StageId != null ? json.StageId : 0, cols, rows, cell,
    bounds: { minX: -cols * cell / 2, maxX: cols * cell / 2, minY: -rows * cell, maxY: 0 },
    items: ((json && json.Items) || []).length, lanes: ((json && json.Lanes) || []).length };
}

/** fixed step (the host calls step(0.02)); only the seeded rng may be random */
export function createSim(compiled, { seed = 1, options = {} } = {}) {
  const rng = mulberry32(seed), duration = options.duration || 6;
  const sim = {
    time: 0, done: false, result: null, score: 0, bot: null,
    step(dt) { if (sim.done) return; sim.time += dt; sim.score += rng() * dt; if (sim.time >= duration) { sim.done = true; sim.result = 'won'; } },
    forceEnd(win) { sim.done = true; sim.result = win ? 'won' : 'lost'; },
    setBot(p) { sim.bot = p; },
    snapshot() { return { time: sim.time, score: sim.score, angle: sim.time * 2 }; },
    digest() { return `${compiled.id}:${sim.time.toFixed(3)}:${sim.score.toFixed(6)}:${sim.result}`; },
  };
  return sim;
}

/** adds its objects to ctx.scene; modes 'edit' | 'playtest' | 'playable' */
export function createRenderer({ THREE, scene }) {
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffb41f }));
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x1b2a40 }));
  frame.position.z = -1; group.add(frame, box); scene.add(group);
  return {
    setLevel(c) { frame.scale.set(c.cols * c.cell, c.rows * c.cell, 1); frame.position.set(0, -c.rows * c.cell / 2, -1); box.position.set(0, -c.rows * c.cell / 2, 0); box.scale.setScalar(c.cell * 3); },
    update(dt, snap) { if (snap) { box.rotation.z = snap.angle; box.rotation.x = snap.angle * 0.5; } },
    dispose() { scene.remove(group); },
  };
}

/** exactly the data files this level needs (the exporter packs these + level.json); the bank has every file of data/ in the studio */
export async function assetManifest(compiled, settings = {}, { bank } = {}) {
  const files = docPaths.filter((p) => (bank ? bank.has(p) : true));
  return { files, reasons: Object.fromEntries(files.map((p) => [p, 'starter game data document'])) };
}

export const docPaths = ['rules.json', 'items.json'];

export const starterAdapter = {
  id: 'starter',
  compileLevel, createSim, createRenderer, assetManifest, docPaths,
  validateLevel(json) { const errors = []; if (!json || !json.Grid) errors.push({ code: 'NO_GRID', message: 'the stage has no Grid', path: 'Grid' }); return { ok: !errors.length, errors, warnings: [] }; },
  levelName: (json) => (json && (json.DraftName || `Stage ${json.StageId}`)) || 'stage',
  levelId: (json) => `stage_${json && json.StageId}`,
  defaultSettings: () => ({}),
};
registerGameAdapter(starterAdapter);
