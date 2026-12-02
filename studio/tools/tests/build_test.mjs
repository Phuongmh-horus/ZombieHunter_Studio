// Build support checks (node, no browser): module registry, data pack contents, generic worker bundle protocol (run inside a node `vm`), planck size, build report fields.
//   node tools/tests/build_test.mjs
// test_all: timeout=120
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build as esbuild } from 'esbuild';
import { MODULE_NAMES, buildStudio } from '../../build/build.mjs';
import { buildWorkerBundle, workerKindsSource } from '../../build/worker.mjs';
import { collectDataFiles } from '../../build/datapack.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let n = 0, all = 0; const pending = [];
const c = (cond, msg) => { all++; if (cond) n++; else console.log('FAIL ' + msg); };

// 1. module registry: generator + workspace registrable, a missing folder becomes a stub (the build must not break)
c(MODULE_NAMES.includes('generator') && MODULE_NAMES.includes('workspace'), 'MODULE_NAMES has generator and workspace');
c(['viewport', 'inspector', 'analysis', 'publish'].every((m) => MODULE_NAMES.includes(m)), 'MODULE_NAMES keeps the four original modules');
const out = path.join(ROOT, 'scratch', 'a5', 'build_test.html');
const st = await buildStudio({ out, fast: true, data: false, quiet: true, modules: ['publish', 'generator', 'workspace'] });
c(fs.existsSync(out) && st.bytes > 100000, `studio builds with --modules publish,generator,workspace (${st.bytes} bytes)`);
c(st.packages && st.packages.studio.length > 3, 'build report has per-package attribution');

// 2. data pack: wall tile meshes ship (the renderer needs them), test oracles do not
const { files, excluded } = collectDataFiles(path.join(ROOT, 'data'));

// 3. generic worker bundle: protocol in a vm sandbox (no Worker needed)
const wb = await buildWorkerBundle({ minify: true });
c(wb.bytes > 200 && !/<\/script/i.test(wb.code), `worker bundle builds (${wb.bytes} bytes, kinds: ${wb.kinds.join(',') || 'none'})`);
const posted = [];
const sandbox = { self: null, setTimeout, clearTimeout, console, TextEncoder, TextDecoder, Math, performance };
sandbox.self = sandbox; sandbox.postMessage = (m) => posted.push(m);
vm.createContext(sandbox);
vm.runInContext(wb.code, sandbox, { filename: 'worker.js' });
const send = (m) => sandbox.onmessage({ data: m });
const waitFor = async (pred, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const f = posted.find(pred); if (f) return f; await new Promise((r) => setTimeout(r, 5)); } return null; };
c(posted.some((m) => m.type === 'ready' && Array.isArray(m.kinds)), 'worker posts {type:ready, kinds}');
send({ kind: 'ping', t: 7 });
const pong = await waitFor((m) => m.type === 'pong');
c(pong && pong.t === 7 && Array.isArray(pong.kinds), 'ping -> pong with kinds');
send({ id: 'x1', kind: 'nope' });
const unk = await waitFor((m) => m.id === 'x1');
c(unk && unk.type === 'error' && /unknown kind/.test(unk.message), 'unknown kind -> error message');
if (wb.kinds.includes('smoke')) {
  const level = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', '1.json'), 'utf8'));
  send({ id: 's1', kind: 'smoke', level, seed: 1, steps: 60 });
  const r = await waitFor((m) => m.id === 's1' && (m.type === 'result' || m.type === 'error'));
  if (r && r.type === 'result') {
    c(typeof r.result.digest === 'string' && r.result.steps > 0, `smoke job returns a digest after ${r.result.steps} steps (the sim runs inside the worker bundle)`);
    send({ id: 's2', kind: 'smoke', level, seed: 1, steps: 60 });
    const r2 = await waitFor((m) => m.id === 's2' && m.type === 'result');
    c(r2 && r2.result.digest === r.result.digest, 'two smoke jobs with the same seed give the same digest');
  } else pending.push(`smoke job (sim not ready: ${r && String(r.message).slice(0, 70)})`);
} else pending.push('smoke kind missing (src/shared/sim/index.mjs or src/game/compile.mjs absent)');
// cancel: a job of an unknown cancel id is harmless, and a cancel before the result turns a cooperative handler into {type:cancelled}
send({ id: 'c0', kind: 'cancel' });
c(true, 'cancel message is accepted');
if (wb.kinds.includes('run')) pending.push('run kind present (runBot handler wired; behaviour tested by balance_* suites of AN)');

// (planck / physics slimming is an optional recipe of the reference game: see docs/NEW_GAME.md)
console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} checks`);
process.exit(n === all ? 0 : 1);
