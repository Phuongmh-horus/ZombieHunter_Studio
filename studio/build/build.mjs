#!/usr/bin/env node
// Builds the editor into ONE html file (JS + CSS + game data inline):  node build/build.mjs [--out dist/TemplateProject.html] [--fast] [--no-data] [--modules a,b] [--quiet] [--game src/game-mock/index.js (test build: the studio registers that game instead of src/game/index.js)]
//   --fast       no minification of the app bundle, the ad runtime string comes from a disk cache when the sources did not change (dev loop)
//   --no-data    do not embed the data pack: the page loads it from ?data=<base url>   (served by tools/serve.mjs)
//   --modules    only these editor modules (viewport,inspector,analysis,publish); the others become empty stubs. Lets parallel workstreams build in isolation.
//   --sourcemap  inline sourcemap of the app bundle (debugging)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { buildRuntime, buildTracking, reachableFiles, gameSwapPlugin, attribution, ROOT } from './runtime.mjs';
import { buildProfiler } from './profiler.mjs';
import { buildWorkerBundle } from './worker.mjs';
import { buildDataPack, formatManifest } from './datapack.mjs';
import { loadStudioIdentity } from '../tools/studio-identity.mjs';

const SRC = path.join(ROOT, 'src');
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
export const MODULE_NAMES = ['scenario', 'viewport', 'inspector', 'analysis', 'publish', 'modellab', 'uiedit', 'profiler', 'properties', 'generator', 'workspace', 'playtest', 'assets', 'tour', 'scene', 'videoeditor', 'autotest', 'optimize'];   // a module without src/app/modules/<name>/index.js becomes an empty stub (owners may land in any order)

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, base, out);
    else out.push(path.relative(base, f).split(path.sep).join('/'));
  }
  return out.sort();
}

/** the ad runtime IIFE; with `cache` it is stored in dist/.cache and reused while no reachable source is newer */
async function runtimeString(cache, game = '') {
  const entry = path.join(SRC, 'playable', 'entry.js');
  const file = path.join(ROOT, 'dist', '.cache', 'runtime.js');
  const side = path.join(ROOT, 'dist', '.cache', 'runtime.attr.json');
  if (cache && !game && fs.existsSync(file)) {
    const m = fs.statSync(file).mtimeMs;
    const newest = Math.max(...(await reachableFiles(entry)).map((f) => fs.statSync(f).mtimeMs), fs.statSync(path.join(ROOT, 'build', 'runtime.mjs')).mtimeMs);
    if (newest <= m) { let attr = null; try { attr = JSON.parse(fs.readFileSync(side, 'utf8')); } catch (e) { /* no sidecar */ } return { code: fs.readFileSync(file, 'utf8'), cached: true, attr }; }
  }
  const r = await buildRuntime({ game });
  if (game) return { code: r.code, cached: false, warnings: r.warnings, attr: attribution(r.metafile).slice(0, 40) };   // test build with a mock game: never cached
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const attr = attribution(r.metafile).slice(0, 40);          // bytes per package / src folder inside the ad runtime (planck, three, src/shared/sim ...)
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, r.code);
  fs.renameSync(tmp, file);                                   // atomic: parallel builds never read a half written cache
  try { const t2 = `${side}.${process.pid}.tmp`; fs.writeFileSync(t2, JSON.stringify(attr)); fs.renameSync(t2, side); } catch (e) { /* cache only */ }
  return { code: r.code, cached: false, warnings: r.warnings, attr };
}

function virtualPlugin({ runtimeJs, workerJs, trackingJs, profilerJs, modules }) {
  return {
    name: 'studio-virtual',
    setup(b) {
      b.onResolve({ filter: /^virtual:(playable-runtime|playable-tracking|playable-profiler|analysis-worker)$/ }, (a) => ({ path: a.path, namespace: 'studio-virtual' }));
      const code = { 'virtual:playable-runtime': runtimeJs, 'virtual:playable-tracking': trackingJs, 'virtual:playable-profiler': profilerJs, 'virtual:analysis-worker': workerJs };
      b.onLoad({ filter: /.*/, namespace: 'studio-virtual' }, (a) => ({ contents: `export default ${JSON.stringify(code[a.path])};`, loader: 'js' }));
      // modules/index.js is generated so that `--modules` can leave workstreams out
      b.onResolve({ filter: /[\\/]modules[\\/]index\.js$/ }, () => ({ path: 'studio-modules-index', namespace: 'studio-modules' }));
      b.onLoad({ filter: /.*/, namespace: 'studio-modules' }, () => {
        const dir = path.join(SRC, 'app', 'modules').split(path.sep).join('/');
        const lines = MODULE_NAMES.map((n) => (modules.includes(n) && fs.existsSync(path.join(SRC, 'app', 'modules', n, 'index.js')) ? `import * as ${n} from '${dir}/${n}/index.js';` : `const ${n} = { register() {} };`));
        return {
          contents: `import { registry } from '${path.join(SRC, 'app', 'core', 'registry.js').split(path.sep).join('/')}';\n${lines.join('\n')}\nexport const MODULES = { ${MODULE_NAMES.join(', ')} };\nexport function registerModules() { for (const [name, m] of Object.entries(MODULES)) { try { registry.withOwner(name, () => m.register()); } catch (e) { console.error('module ' + name + ' failed to register', e); } } }`,
          loader: 'js', resolveDir: path.join(SRC, 'app'),
        };
      });
    },
  };
}

const kb = (n) => (n / 1024).toFixed(n < 102400 ? 1 : 0) + ' KB';
const esc = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

export async function buildStudio(o = {}) {
  const identity = loadStudioIdentity(ROOT); // fail before any bundle/output is written
  const studioName = identity.name.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const { out = path.join(ROOT, 'dist', 'TemplateProject.html'), fast = false, data = true, modules = MODULE_NAMES, sourcemap = false, quiet = false, game = '', snapshot = false } = o;
  const log = (...a) => { if (!quiet) console.log(...a); };
  const t0 = Date.now();
  const [rt, worker, trackingJs, prof] = await Promise.all([runtimeString(fast, game), buildWorkerBundle({ minify: !fast }), buildTracking({ minify: !fast }), buildProfiler({ minify: !fast })]);
  log(`runtime string ${kb(rt.code.length)}${rt.cached ? ' (cached)' : ''}, worker ${kb(worker.bytes)} (kinds: ${(worker.kinds || []).join(',') || 'none'}${worker.custom ? ', custom entry' : ''})  [${Date.now() - t0} ms]`);
  const t1 = Date.now();
  const r = await build({
    entryPoints: [path.join(SRC, 'app', 'main.jsx')], bundle: true, format: 'iife', platform: 'browser', target: 'es2020', write: false, logLevel: 'warning',
    minify: !fast, jsx: 'automatic', jsxImportSource: 'preact', charset: 'ascii', legalComments: 'none', sourcemap: sourcemap ? 'inline' : false, metafile: true,
    define: { 'process.env.NODE_ENV': fast ? '"development"' : '"production"' }, outdir: path.join(ROOT, 'dist', '.studio'),
    loader: { '.js': 'jsx', '.woff2': 'dataurl', '.svg': 'dataurl', '.wasm': 'binary' },
    plugins: [...(game ? [gameSwapPlugin(game)] : []), virtualPlugin({ runtimeJs: rt.code, workerJs: worker.code, trackingJs, profilerJs: prof.code, modules })],
    absWorkingDir: ROOT,
  });
  const js = r.outputFiles.find((f) => f.path.endsWith('.js')).text;
  let css = (r.outputFiles.find((f) => f.path.endsWith('.css')) || { text: '' }).text;
  log(`app bundle js ${kb(js.length)}, css ${kb(css.length)}  [${Date.now() - t1} ms]`);
  const appAttr = attribution(r.metafile).slice(0, 40);
  const planckApp = (appAttr.find((a) => a.name === 'planck') || {}).bytes || 0, planckRt = ((rt.attr || []).find((a) => a.name === 'planck') || {}).bytes || 0, planckWorker = ((worker.attr || []).find((a) => a.name === 'planck') || {}).bytes || 0;
  log(`planck in output bytes: studio ${planckApp}, ad runtime ${planckRt}, worker ${planckWorker}  (top studio inputs: ${appAttr.slice(0, 5).map((a) => `${a.name} ${kb(a.bytes)}`).join(', ')})`);

  const fontFile = path.join(ROOT, 'data', 'fonts', 'lilita_ui.woff2');    // the game's own UI font (FC Lilita One, agent 4b); without it the CSS falls back to system fonts
  if (fs.existsSync(fontFile)) css = `@font-face{font-family:'Lilita';font-weight:300 700;font-style:normal;font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(fontFile).toString('base64')}) format('woff2')}\n${css}`;

  let dataB64 = '', zipBytes = 0, manifest = null;
  if (data) {
    const t2 = Date.now();
    const dir = path.join(ROOT, 'data');
    const pack = await buildDataPack(dir, { snapshot, optimizeAssets: !game });
    const zip = pack.zip;
    manifest = pack.manifest;
    zipBytes = zip.length;
    dataB64 = Buffer.from(zip).toString('base64');
    log(formatManifest(manifest));
    log(`data pack ${kb(zip.length)} (base64 ${kb(dataB64.length)})  [${Date.now() - t2} ms]`);
  }
  const icon = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46e6ff"/><stop offset="1" stop-color="#9a6bff"/></linearGradient></defs><rect width="32" height="32" rx="7" fill="#0d1119"/><path d="M16 4l10.4 6v12L16 28 5.6 22V10z" fill="none" stroke="url(#g)" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 12h5a4 4 0 010 8h-5z" fill="url(#g)"/></svg>');
  const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<meta name="color-scheme" content="dark">
<title>${studioName}</title>
<link rel="icon" href="data:image/svg+xml,${icon}">
<style>${esc(css)}</style>
</head>
<body>
<div id="app"></div>
<div id="splash"></div>
<noscript>${studioName} needs JavaScript.</noscript>
${data ? `<script id="sc-data" type="text/plain">${dataB64}</script>\n` : ''}<script>${esc(js)}</script>
</body>
</html>
`;
  if (out === null) return html;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  const stat = { out, categories: manifest ? manifest.categories : null, bytes: Buffer.byteLength(html), jsBytes: js.length, cssBytes: css.length, runtimeBytes: rt.code.length, workerBytes: worker.bytes, dataBytes: zipBytes, ms: Date.now() - t0,
    packages: { studio: appAttr.slice(0, 14), runtime: rt.attr ? rt.attr.slice(0, 14) : null, worker: worker.attr ? worker.attr.slice(0, 14) : null }, planck: { studio: planckApp, runtime: planckRt, worker: planckWorker } };
  try { fs.writeFileSync(path.join(path.dirname(out), fast ? 'build_report.dev.json' : 'build_report.json'), JSON.stringify({ file: path.basename(out), fast, ...stat, out: undefined }, null, 1) + '\n'); } catch (e) { /* read-only dist */ }
  log(`-> ${out}  ${(stat.bytes / 1048576).toFixed(2)} MB  (gzip ${(gzipSync(html, { level: 1 }).length / 1048576).toFixed(2)} MB)  in ${stat.ms} ms`);
  return stat;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mods = val('--modules');
  buildStudio({
    out: path.resolve(val('--out', path.join(ROOT, 'dist', 'TemplateProject.html'))), fast: flag('--fast'), data: !flag('--no-data'),
    modules: mods ? mods.split(',').map((s) => s.trim()).filter(Boolean) : MODULE_NAMES, sourcemap: flag('--sourcemap'), snapshot: flag('--snapshot'), quiet: flag('--quiet'), game: val('--game', ''),
  }).catch((e) => { console.error(e.errors ? e.errors.map((x) => `${x.location ? `${x.location.file}:${x.location.line}:${x.location.column}: ` : ''}${x.text}`).join('\n') : e); process.exit(1); });
}
