// Generic worker bundle (exposed to the studio as `virtual:analysis-worker`, a string that the pool turns into a Blob worker; works from file://).
//
//   buildWorkerBundle({ minify }) -> { code, bytes, attr, kinds }
//
// Precedence: a hand-written `src/app/workers/analysis_worker.js` (feature 009) wins when it exists. Otherwise the worker is generated from the inline ENTRY below, so no
// file in src/ can clash between agents. Handlers are wired by a generated virtual module (`virtual:worker-kinds`) that only imports files that EXIST, so the build never
// breaks while the owners land their parts in any order: the bundle gets `run` once `src/shared/balance/runner.mjs` exists and `smoke` once the sim exists.
//
// PROTOCOL (main -> worker, worker -> main; every job has a caller chosen numeric/string `id`)
//   {id, kind:'run',   level|compiled?, seed, tier, settings, maxSeconds, heat, ...}   -> runBot(...) of src/shared/balance/runner.mjs (AN); the worker compiles `level` itself
//                                                                                        (a compiled level has functions and cannot be structured-cloned), `onProgress` /
//                                                                                        `isCancelled` / `yieldNow` are added to the options object
//   {id, kind:'smoke', level, seed?, steps?, settings?}                                 -> {steps, time, digest, done, hud}: createSim + `steps` x step(0.02) (imports the sim inside the worker)
//   {id, kind:'cancel'}                                                                  cooperative: sets a flag, handlers that `await ctx.yieldNow()` in their loop stop and the
//                                                                                        worker answers {id, type:'cancelled'}; a pool may also terminate() the worker
//   {kind:'ping', t}                                                                     -> {type:'pong', kinds, t}
//   worker -> main: {type:'ready', kinds:[...]} once at start, then per job {id, type:'progress', p, info} * , {id, type:'result', result} | {id, type:'error', message, stack} | {id, type:'cancelled'}
// Results are posted with structured clone (plain data, typed arrays); a handler may set `result.__transfer = [ArrayBuffer...]` to transfer buffers.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { ROOT, attribution } from './runtime.mjs';

const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const posix = (rel) => path.join(ROOT, rel).split(path.sep).join('/');

/** the generated handler table: only files that exist are imported */
export function workerKindsSource() {
  const imports = [], handlers = [];
  const haveCompile = exists('src/game/compile.mjs');
  if (haveCompile) imports.push(`import { compileLevel } from '${posix('src/game/compile.mjs')}';`);
  const toCompiled = haveCompile ? '(m) => m.compiled || compileLevel(m.level)' : '(m) => { throw new Error("worker: src/game/compile.mjs is missing"); }';
  if (exists('src/shared/balance/runner.mjs')) {
    imports.push(`import * as RUNNER from '${posix('src/shared/balance/runner.mjs')}';`);
    handlers.push(`run: async (m, ctx) => { const compiled = (${toCompiled})(m); const { id, kind, level, ...o } = m; return RUNNER.runBot({ ...o, compiled, onProgress: ctx.progress, isCancelled: ctx.cancelled, yieldNow: ctx.yieldNow }); }`);
  }
  if (exists('src/shared/sim/index.mjs') && haveCompile) {
    imports.push(`import { createSim } from '${posix('src/shared/sim/index.mjs')}';`);
    handlers.push(`smoke: async (m, ctx) => { const sim = createSim((${toCompiled})(m), { seed: m.seed === undefined ? 1 : m.seed, options: { mode: 'smoke', settings: m.settings || {} } }); const n = m.steps || 50; for (let i = 0; i < n && !sim.done; i++) { sim.step(0.02); if (i % 100 === 99) { ctx.progress((i + 1) / n); await ctx.yieldNow(); if (ctx.cancelled()) return null; } } return { steps: sim.steps, time: sim.time, done: sim.done, digest: sim.digest(), hud: sim.hud ? JSON.parse(JSON.stringify(sim.hud())) : null }; }`);
  }
  return `${imports.join('\n')}\nexport const handlers = {\n  ${handlers.join(',\n  ')}\n};\n`;
}

const ENTRY = `
import { handlers } from 'virtual:worker-kinds';
const post = (m, tr) => self.postMessage(m, tr || []);
const cancelled = new Set();
const yieldNow = () => new Promise((r) => setTimeout(r, 0));
self.onmessage = async (e) => {
  const m = e.data || {};
  if (m.kind === 'cancel') { cancelled.add(m.id); return; }
  if (m.kind === 'ping') { post({ type: 'pong', kinds: Object.keys(handlers), t: m.t }); return; }
  const h = handlers[m.kind];
  if (!h) { post({ id: m.id, type: 'error', message: 'worker: unknown kind ' + m.kind }); return; }
  const ctx = { id: m.id, progress: (p, info) => post({ id: m.id, type: 'progress', p, info }), cancelled: () => cancelled.has(m.id), yieldNow };
  try {
    const result = await h(m, ctx);
    if (cancelled.has(m.id)) { cancelled.delete(m.id); post({ id: m.id, type: 'cancelled' }); return; }
    post({ id: m.id, type: 'result', result }, result && result.__transfer);
  } catch (err) { post({ id: m.id, type: 'error', message: String(err && err.message || err), stack: String(err && err.stack || '') }); }
};
post({ type: 'ready', kinds: Object.keys(handlers) });
`;

function kindsPlugin() {
  return {
    name: 'worker-kinds',
    setup(b) {
      b.onResolve({ filter: /^virtual:worker-kinds$/ }, (a) => ({ path: a.path, namespace: 'worker-kinds' }));
      b.onLoad({ filter: /.*/, namespace: 'worker-kinds' }, () => ({ contents: workerKindsSource(), loader: 'js', resolveDir: ROOT }));
    },
  };
}

export async function buildWorkerBundle({ minify = true } = {}) {
  const custom = path.join(ROOT, 'src', 'app', 'workers', 'analysis_worker.js');
  const common = { bundle: true, format: 'iife', platform: 'browser', target: 'es2020', write: false, minify, charset: 'ascii', legalComments: 'none', logLevel: 'warning', absWorkingDir: ROOT, metafile: true };
  const r = fs.existsSync(custom)
    ? await build({ ...common, entryPoints: [custom] })
    : await build({ ...common, stdin: { contents: ENTRY, resolveDir: ROOT, sourcefile: 'worker-entry.js', loader: 'js' }, plugins: [kindsPlugin()] });
  const code = r.outputFiles[0].text;
  const kinds = [...workerKindsSource().matchAll(/^\s{2}(\w+): async/gm)].map((m) => m[1]);
  return { code, bytes: code.length, attr: attribution(r.metafile).slice(0, 40), kinds, custom: fs.existsSync(custom) };
}
