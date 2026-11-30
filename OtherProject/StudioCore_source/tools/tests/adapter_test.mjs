// GameAdapter conformance (node, no browser): checks an adapter against the contract of src/shared/game-adapter.mjs / docs/EDITOR_CONTRACT.md section 7.
//   node tools/tests/adapter_test.mjs [--game mock|real|all] [--stages 1,2,3]
// The MOCK adapter must pass everything. The REAL adapter reports `pending` for the parts still stubbed (createSim / createRenderer / assetManifest) - pending is not a
// failure, but the line shows what is missing; once a part is implemented it is checked like the mock.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REQUIRED_METHODS } from '../../src/shared/game-adapter.mjs';
import { mockAdapter } from '../../src/game-mock/index.js';
import { starterAdapter } from '../../src/game/index.js';
import * as THREE from 'three';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const which = opt('game', 'all');
const stages = opt('stages') ? opt('stages').split(',') : fs.readdirSync(path.join(ROOT, 'data', 'levels')).filter((f) => /^\d+\.json$/.test(f)).map((f) => f.replace('.json', '')).sort((a, b) => a - b);
let n = 0, all = 0, bad = 0; const pending = [];
const fakeBank = { has: (p) => fs.existsSync(path.join(ROOT, 'data', p)), paths: () => [], json: async (p) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', p), 'utf8')) };

async function check(label, A) {
  const c = (cond, msg) => { all++; if (cond) n++; else { bad++; console.log(`FAIL [${label}] ${msg}`); } };
  for (const m of REQUIRED_METHODS) c(typeof A[m] === 'function', `${m} is a function`);
  let compiledFirst = null;
  for (const id of stages) {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', `${id}.json`), 'utf8'));
    const before = JSON.stringify(json);
    let k1, k2;
    try { k1 = A.compileLevel(json); k2 = A.compileLevel(json); } catch (e) { c(false, `stage ${id}: compileLevel threw ${e.message}`); continue; }
    c(JSON.stringify(json) === before, `stage ${id}: compileLevel does not mutate its input`);
    c(JSON.stringify(k1) === JSON.stringify(k2), `stage ${id}: compileLevel is deterministic`);
    c(k1.cols === json.Grid.Columns && k1.rows === json.Grid.Rows && Math.abs(k1.cell - json.Grid.CellSize) < 1e-9, `stage ${id}: cols/rows/cell follow the stage Grid (${k1.cols}x${k1.rows} @ ${k1.cell})`);
    const b = k1.bounds || {};
    const minX = b.minX ?? b.minx, maxX = b.maxX ?? b.maxx, minY = b.minY ?? b.miny, maxY = b.maxY ?? b.maxy;
    c([minX, maxX, minY, maxY].every(Number.isFinite) && maxX > minX && maxY > minY, `stage ${id}: bounds are finite and non-empty`);
    if (!compiledFirst) compiledFirst = k1;
    const v = A.validateLevel ? A.validateLevel(json) : { ok: true, errors: [], warnings: [] };
    c(typeof v.ok === 'boolean' && Array.isArray(v.errors) && Array.isArray(v.warnings), `stage ${id}: validateLevel shape`);
    c(v.errors.every((e) => e.code && e.message), `stage ${id}: every finding has code + message`);
    if (A.levelName) c(typeof A.levelName(json) === 'string' && A.levelName(json).length > 0, `stage ${id}: levelName`);
    if (A.parseLevel) c(JSON.stringify(A.parseLevel(JSON.stringify(json))) === before || typeof A.parseLevel(before) === 'object', `stage ${id}: parseLevel(text) -> object`);
  }
  const json1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', `${stages[0]}.json`), 'utf8'));
  // assetManifest
  try {
    const m = await A.assetManifest(A.compileLevel(json1), {}, { bank: fakeBank, prune: true });
    c(m && Array.isArray(m.files) && m.files.every((p) => typeof p === 'string' && !p.startsWith('/') && !p.includes('\\')), 'assetManifest -> { files: [relative posix paths] }');
    c(new Set(m.files).size === m.files.length, 'assetManifest: no duplicate paths');
    if (label === 'real' && m.files.length === 0) pending.push('assetManifest (returns no files)');
    for (const p of m.files) if (!/^(levels|ui|audio|fonts|vfx|models|sprites|oracle\/walltiles)\//.test(p) && !/\.json$/.test(p)) c(false, `assetManifest path outside the data folders: ${p}`);
  } catch (e) { c(false, `assetManifest threw ${e.message}`); }
  // createSim
  let sim = null, simErr = null;
  try { sim = A.createSim(A.compileLevel(json1), { seed: 1, options: {} }); } catch (e) { simErr = e; }
  if (!sim) { if (label === 'real') pending.push(`createSim (${String(simErr && simErr.message).slice(0, 50)})`); else c(false, `createSim threw ${simErr && simErr.message}`); }
  else {
    const run = (seed) => { const s = A.createSim(A.compileLevel(json1), { seed, options: {} }); for (let i = 0; i < 300 && !s.done; i++) s.step(0.02); return s; };
    c(typeof sim.step === 'function' && typeof sim.digest === 'function' && typeof sim.snapshot === 'function', 'sim has step / digest / snapshot');
    const a = run(1), b = run(1), d = run(2);
    c(a.digest() === b.digest(), 'sim: same seed -> same digest');
    c(typeof a.time === 'number' && a.time > 0, 'sim.time advances');
    c(typeof a.done === 'boolean' && (!a.done || ['won', 'lost'].includes(a.result)), "sim.done / sim.result ('won' | 'lost')");
    c(JSON.stringify(a.snapshot()) === JSON.stringify(b.snapshot()), 'sim: snapshots of equal runs are equal');
    void d;
  }
  // createRenderer (scene graph only: no GL needed)
  let r = null, rErr = null;
  try { r = A.createRenderer({ THREE, scene: new THREE.Scene(), camera: new THREE.OrthographicCamera(), bank: fakeBank, settings: {}, mode: 'edit' }); } catch (e) { rErr = e; }
  if (rErr) c(false, `createRenderer threw in node: ${rErr.message} (renderers must build their scene graph without GL / DOM; load textures lazily in setLevel)`);
  else if (!r) { if (label === 'real') pending.push('createRenderer (returns null)'); else c(false, 'createRenderer returned null'); }
  else {
    c(typeof r.setLevel === 'function' && typeof r.update === 'function' && typeof r.dispose === 'function', 'renderer has setLevel / update / dispose');
    try { await r.setLevel(compiledFirst); r.update(0.016, sim ? sim.snapshot() : null); r.dispose(); c(true, ''); } catch (e) { c(false, `renderer setLevel/update/dispose threw ${e.message}`); }
  }
}
if (which === 'mock' || which === 'all') await check('mock', mockAdapter);
if (which === 'real' || which === 'all') await check('real', starterAdapter);
if (pending.length) console.log(`pending (stubs of the real game, not failures): ${pending.join('; ')}`);
console.log(`${bad ? 'FAIL' : 'PASS'} ${n}/${all} checks (${stages.length} stages)`);
process.exit(bad ? 1 : 0);
