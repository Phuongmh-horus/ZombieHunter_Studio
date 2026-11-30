// MOCK game used ONLY by tests (pipeline/export, pipeline/networks, tools): a minimal but complete GameAdapter. Never imported by src/app or src/playable
// directly (build/runtime.mjs `game: 'src/game-mock/index.js'` swaps it in for `src/game/index.js`). Level = any stage JSON (data/levels/1.json).
//   compileLevel   frame of the stage (cols x rows x cell) + counts
//   createSim      a clock that "wins" after options.duration seconds (default 6); forceEnd(win); deterministic score from the seeded rng; digest()
//   createRenderer one rotating box + the stage frame, added to ctx.scene
//   assetManifest  rules.json + items.json when the bank has them (pack size stays small); settings.mockPackAll -> everything outside levels/
import { registerGameAdapter } from '../shared/game-adapter.mjs';
import { mulberry32 } from '../shared/rng.mjs';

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
    step(dt) { if (sim.done) return; sim.time += dt; sim.score += rng() * dt; if (sim.time >= duration) { sim.done = true; sim.result = 'won'; } },
    forceEnd(win) { sim.done = true; sim.result = win ? 'won' : 'lost'; },
    setBot(p) { sim.bot = p; },
    snapshot() { return { time: sim.time, score: sim.score, angle: sim.time * 2 }; },
    digest() { return `${compiled.id}:${sim.time.toFixed(3)}:${sim.score.toFixed(6)}:${sim.result}`; },
  };
  return sim;
}

function createRenderer({ THREE, scene, mode }) {
  const calls = (globalThis.__mockRenderer = globalThis.__mockRenderer || { created: 0, setLevel: 0, update: 0, dispose: 0, modes: [] });   // test probe (tools/studio_renderer_test.mjs)
  calls.created++; calls.modes.push(mode);
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffb41f }));
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x1b2a40 }));
  frame.position.z = -1; group.add(frame, box); scene.add(group);
  return {
    setLevel(c) { calls.setLevel++; frame.scale.set(c.cols * c.cell, c.rows * c.cell, 1); frame.position.set(0, -c.rows * c.cell / 2, -1); box.position.set(0, -c.rows * c.cell / 2, 0); box.scale.setScalar(c.cell * 3); },
    update(dt, snap) { calls.update++; if (snap) { box.rotation.z = snap.angle; box.rotation.x = snap.angle * 0.5; } },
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
};
registerGameAdapter(mockAdapter);
/** alias so that `src/game/studio.js` (which imports `mockAdapter`) still bundles when a studio test build swaps the registration module (`node build/build.mjs --game src/game-mock/index.js`) */
export const starterAdapter = mockAdapter;
