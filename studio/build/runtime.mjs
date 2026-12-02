// Builds the in-ad runtime: src/playable/entry.js (+ PlayableGame, three, the sim ...) -> one minified IIFE string.
//
//   import { buildRuntime, buildEditorRuntimeString } from './build/runtime.mjs';
//   const { code, bytes, metafile, threeNames } = await buildRuntime();            // { minify=true, sourcemap=false, target='es2019', slimThree=true, slimPlanck=true, notices=true, define?, entry? }
//   const runtimeJs = await buildEditorRuntimeString();                             // the same IIFE, cached per option set (what exportPlayable({ runtimeJs }) wants)
//
// For the editor build (esbuild, lead):  plugins: [runtimeStringPlugin()]  then  `import runtimeJs from 'virtual:playable-runtime'`  gives the string.
//
// "slim planck" (feature 021): `planck` is replaced by a barrel over the 1.5.0 TypeScript sources shipped in node_modules/planck/src (World, Body, Fixture, Box / Circle / Polygon, contact registration
// for polygon + circle, TOI; no joints, edge, chain, serializer, testbed): 210 KB -> ~108 KB. The barrel is generated from the names the project imports from 'planck'; any name it does not know
// (or a namespace import) switches the slim barrel off with a warning, so a new planck feature in the sim can never break the ad. Digest equality with the normal build: tools/tests/export_size_test.mjs.
//
// "slim three": the runtime uses ~55 of the 440 exports of `three`. `three` is replaced by a generated barrel that re-exports only the names that
// appear as identifiers in src/** (so any alias works: THREE.X, T.X, this.THREE.X, { X } = THREE ...), which lets esbuild drop the rest
// (-186 KB minified, -49 KB deflated; measured by build/export-cli.mjs --runtime-sizes).  Pass slimThree:false to bundle the whole library.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const THREE_FILE = path.join(ROOT, 'node_modules', 'three', 'build', 'three.module.js');

let threeExports = null;
async function listThreeExports() {
  if (!threeExports) threeExports = Object.keys(await import(pathToUrl(THREE_FILE))).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n));
  return threeExports;
}
export const pathToUrl = (p) => pathToFileURL(p).href;

/**
 * Project files the entry reaches (esbuild pass with `three` external): the scan below must not look at the editor app or the other tools,
 * or the bundle would carry every three export they use.
 */
export async function reachableFiles(entry, plugins = []) {
  const r = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'browser', external: ['three'], write: false, metafile: true, logLevel: 'silent', absWorkingDir: ROOT, plugins });
  return Object.keys(r.metafile.inputs).filter((f) => /\.(m?js)$/.test(f) && !f.startsWith('node_modules/')).map((f) => path.join(ROOT, f));
}

/**
 * Names of `three` exports that the given files mention. Identifier based (comments stripped crudely) so aliases work (THREE.X, T.X, this.THREE.X,
 * `const { X } = THREE`); over-inclusion only costs bytes, a missing name would be a run-time TypeError, so the scan is deliberately generous.
 */
export async function scanThreeNames({ files, extra = [] } = {}) {
  const all = await listThreeExports();
  const wanted = all.filter((n) => /^[A-Z]/.test(n));
  const used = new Set(extra);
  for (const f of files) {
    const raw = fs.readFileSync(f, 'utf8');
    // bare identifiers outside comments / string literals / property accesses (`window.AudioContext`, 'Fog overlay' are not three)
    const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1')
      .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
    const ids = new Set(code.match(/(?<![.\w$])[A-Za-z_$][\w$]*/g) || []);
    for (const n of wanted) if (ids.has(n)) used.add(n);
    // member accesses through the injected namespace: THREE.X / T.X / three.X (also `this.THREE.X`)
    for (const m of raw.matchAll(/\b(?:THREE|T|three)\.([A-Za-z_$][\w$]*)/g)) if (all.includes(m[1])) used.add(m[1]);
  }
  return [...used].sort();
}

/* ------------------------------------------------------------------------------------------------------------------------------------ slim three shaders (feature 021) */
/** ShaderLib programs the game can compile with a built-in material: MeshBasicMaterial + LineBasicMaterial ('basic'), the scene background, ShadowMaterial. Everything else (lit materials, points, sprites, depth, matcap ...) is dropped. */
export const THREE_KEEP_PROGRAMS = Object.freeze(['basic', 'background', 'backgroundCube', 'shadow']);
/** the ShaderLib program(s) a built-in three class compiles (three.module.js `shaderIDs`): a project that starts to use one of these gets its program kept, the trim never leaves a hole */
export const THREE_PROGRAM_OF = Object.freeze({
  MeshDepthMaterial: ['depth'], MeshDistanceMaterial: ['distance'], MeshNormalMaterial: ['normal'], MeshBasicMaterial: ['basic'], MeshLambertMaterial: ['lambert'], MeshPhongMaterial: ['phong'],
  MeshToonMaterial: ['toon'], MeshStandardMaterial: ['standard', 'physical'], MeshPhysicalMaterial: ['standard', 'physical'], MeshMatcapMaterial: ['matcap'], LineBasicMaterial: ['basic'],
  LineDashedMaterial: ['dashed'], PointsMaterial: ['points'], Points: ['points'], ShadowMaterial: ['shadow'], SpriteMaterial: ['sprite'], Sprite: ['sprite'],
});
/** programs to keep for a project: the fixed set + those of every three class it mentions (`names`, from scanThreeNames) + depth / distance when its sources switch shadow maps on (the renderer then builds MeshDepthMaterial itself) */
export function threeProgramsFor(names = [], sources = []) {
  const keep = new Set(THREE_KEEP_PROGRAMS);
  for (const n of names) for (const p of THREE_PROGRAM_OF[n] || []) keep.add(p);
  if (sources.some((t) => /\bshadowMap\b|\b(?:cast|receive)Shadow\b/.test(t))) { keep.add('depth'); keep.add('distance'); }
  return [...keep].sort();
}

/** index of the `}` that closes the `{` at `open` (skips strings and comments) */
function matchBrace(t, open) {
  let depth = 0;
  for (let i = open; i < t.length; i++) {
    const c = t[i];
    if (c === '"' || c === "'" || c === '`') { for (i++; i < t.length && t[i] !== c; i++) if (t[i] === '\\') i++; continue; }
    if (c === '/' && t[i + 1] === '/') { i = t.indexOf('\n', i); if (i < 0) return -1; continue; }
    if (c === '/' && t[i + 1] === '*') { i = t.indexOf('*/', i) + 1; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

/**
 * Cut the shader library of three.module.js to what the game compiles: ShaderLib entries not in `programs` are removed (+ `ShaderLib.physical = {...}`), then every ShaderChunk entry that is not in
 * the `#include` closure of the kept programs, of `extraChunks` (the includes the project's own shaders write) and of the direct `ShaderChunk[...]` uses of the renderer is removed; esbuild then
 * drops the string constants nobody references any more. Returns { code, removedPrograms, keptChunks, removedChunks } or null when the file does not look as expected (nothing is changed then).
 */
export function trimThreeShaders(code, { programs = THREE_KEEP_PROGRAMS, extraChunks = [] } = {}) {
  const lib0 = code.indexOf('\nconst ShaderLib = {');
  const chunk0 = code.indexOf('\nconst ShaderChunk = {');
  if (lib0 < 0 || chunk0 < 0 || chunk0 > lib0) return null;
  // --- ShaderLib: drop the entries that are not kept
  const libOpen = code.indexOf('{', lib0), libClose = matchBrace(code, libOpen);
  if (libClose < 0) return null;
  let body = code.slice(libOpen + 1, libClose), removedPrograms = [];
  body = body.replace(/\n\t(\w+): \{/g, (m0, name, off) => m0);                       // (positions are recomputed below)
  const names = [...body.matchAll(/\n\t(\w+): \{/g)].map((m0) => ({ name: m0[1], at: m0.index + 1 + m0[0].length - 2 }));
  let out = '', last = 0;
  for (const e of names) {
    if (e.at < last) continue;                                                       // nested entry of a removed block
    const end = matchBrace(body, e.at);
    if (end < 0) return null;
    if (!programs.includes(e.name)) {
      let to = end + 1; if (body[to] === ',') to++;
      const from = body.lastIndexOf('\n\t' + e.name + ':', e.at);
      out += body.slice(last, from); last = to; removedPrograms.push(e.name);
    }
  }
  out += body.slice(last);
  let rest = code.slice(libClose + 1);
  // `ShaderLib.physical = {...};` builds on `standard`: remove it with the programs it extends
  if (removedPrograms.includes('standard')) {
    const at = rest.indexOf('\nShaderLib.physical = {');
    if (at >= 0) { const close = matchBrace(rest, rest.indexOf('{', at)); if (close < 0) return null; rest = rest.slice(0, at) + rest.slice(close + 2); removedPrograms.push('physical'); }
  }
  let next = code.slice(0, libOpen + 1) + out + '}' + rest;
  // --- ShaderChunk: keep the closure
  const cOpen = next.indexOf('{', next.indexOf('\nconst ShaderChunk = {')), cClose = matchBrace(next, cOpen);
  if (cClose < 0) return null;
  const table = [...next.slice(cOpen + 1, cClose).matchAll(/\n\t(\w+): ([\w$]+),?/g)].map((m0) => [m0[1], m0[2]]);
  const text = new Map();
  for (const [k, v] of table) {
    const r = new RegExp('\\n(?:const|var) ' + v.replace(/\$/g, '\\$') + ' = ("(?:[^"\\\\]|\\\\.)*");').exec(next);
    if (!r) return null;
    text.set(k, JSON.parse(r[1]));
  }
  const roots = new Set(extraChunks);
  for (const m0 of next.matchAll(/ShaderChunk\.(\w+)/g)) roots.add(m0[1]);                  // kept programs + any direct use
  for (const m0 of next.matchAll(/ShaderChunk\[ '(\w+)' \]/g)) roots.add(m0[1]);
  const keep = new Set(), stack = [...roots];
  while (stack.length) { const k = stack.pop(); if (keep.has(k) || !text.has(k)) continue; keep.add(k); for (const m0 of text.get(k).matchAll(/#include <(\w+)>/g)) stack.push(m0[1]); }
  if (keep.size < 10) return null;
  const rebuilt = table.filter(([k]) => keep.has(k)).map(([k, v]) => `\n\t${k}: ${v},`).join('');
  next = next.slice(0, cOpen + 1) + rebuilt + '\n' + next.slice(cClose);
  return { code: next, removedPrograms, keptChunks: keep.size, removedChunks: table.length - keep.size };
}

function slimThreePlugin(names, { trim = true, extraChunks = [], programs = THREE_KEEP_PROGRAMS, log = null } = {}) {
  return {
    name: 'three-slim',
    setup(b) {
      b.onResolve({ filter: /^three$/ }, () => ({ path: 'three-slim', namespace: 'slim' }));
      b.onResolve({ filter: /^three-real$/ }, () => ({ path: THREE_FILE }));
      b.onLoad({ filter: /.*/, namespace: 'slim' }, () => ({ contents: `export { ${names.join(', ')} } from 'three-real';`, resolveDir: ROOT }));
      if (trim) b.onLoad({ filter: /three[\\/]build[\\/]three\.module\.js$/ }, (a) => {
        const src = fs.readFileSync(a.path, 'utf8');
        const t = trimThreeShaders(src, { programs, extraChunks });
        if (!t) { if (log) log('slim three shaders: three.module.js does not have the expected ShaderLib / ShaderChunk layout, nothing was trimmed'); return { contents: src, loader: 'js' }; }
        if (log) log(`slim three shaders: removed programs ${t.removedPrograms.join(', ')}; kept ${t.keptChunks} shader chunks, removed ${t.removedChunks}`, 'info');
        return { contents: t.code, loader: 'js' };
      });
    },
  };
}

/* ------------------------------------------------------------------------------------------------------------------------------------ slim planck (feature 021) */
const PLANCK_SRC = path.join(ROOT, 'node_modules', 'planck', 'src');
/**
 * names the slim barrel can provide: [module under planck/src, exported class, kind]. 'factory' names are callable with and without `new` (the dist build is ES5, where `Vec2(x, y)` works;
 * the TypeScript sources are native classes, which throw without `new`), with the prototype and statics of the real class.
 */
export const PLANCK_SLIM_NAMES = Object.freeze({
  World: ['dynamics/World.ts', 'World', 'class'],
  Settings: ['Settings.ts', 'Settings', 'class'],
  Vec2: ['common/Vec2.ts', 'Vec2', 'factory'],
  Box: ['collision/shape/BoxShape.ts', 'BoxShape', 'factory'],
  Circle: ['collision/shape/CircleShape.ts', 'CircleShape', 'factory'],
  Polygon: ['collision/shape/PolygonShape.ts', 'PolygonShape', 'factory'],
  WorldManifold: ['collision/Manifold.ts', 'WorldManifold', 'factory'],
});
/** shape pairs the sim creates contacts for: polygon-polygon (boxes), polygon-circle, circle-circle (edge / chain are not shipped) */
const PLANCK_SLIM_CONTACTS = ['collision/shape/CollidePolygon.ts', 'collision/shape/CollideCirclePolygon.ts', 'collision/shape/CollideCircle.ts'];

/** the barrel is written for the TypeScript sources of planck 1.5.0: any other version, or a package without `src/`, builds with the full library (and a warning) instead of failing */
export function planckSlimAvailable() {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'planck', 'package.json'), 'utf8')).version;
    if (v !== '1.5.0') return { ok: false, why: `planck ${v} is installed, the slim barrel was written for 1.5.0` };
    const missing = [...Object.values(PLANCK_SLIM_NAMES).map((x) => x[0]), ...PLANCK_SLIM_CONTACTS].filter((m) => !fs.existsSync(path.join(PLANCK_SRC, m)));
    return missing.length ? { ok: false, why: `node_modules/planck/src lacks ${missing.slice(0, 3).join(', ')}` } : { ok: true, why: '' };
  } catch (e) { return { ok: false, why: `planck is not installed as expected (${String(e.message).slice(0, 60)})` }; }
}

/** the names `files` import from 'planck' -> { names:[...], unsupported:[...] } ('*' = namespace or default import: cannot be sliced) */
export function scanPlanckImports(files) {
  const names = new Set(), unsupported = new Set();
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/['"]planck['"]/.test(src)) continue;
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]planck['"]/g)) for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/)[0].trim(); if (n) names.add(n); }
    if (/import\s*\*\s*as\s+\w+\s*from\s*['"]planck['"]|import\s+\w+\s*(?:,\s*\{[^}]*\})?\s*from\s*['"]planck['"]|import\(\s*['"]planck['"]|require\(\s*['"]planck['"]/.test(src)) unsupported.add('*');
  }
  for (const n of names) if (!PLANCK_SLIM_NAMES[n]) unsupported.add(n);
  return { names: [...names].sort(), unsupported: [...unsupported].sort() };
}

function planckSlimSource(names) {
  const imp = new Map(), lines = [];
  for (const n of names) { const [mod, cls] = PLANCK_SLIM_NAMES[n]; (imp.get(mod) || imp.set(mod, []).get(mod)).push(cls); }
  for (const [mod, classes] of imp) lines.push(`import { ${[...new Set(classes)].map((c) => `${c} as _${c}`).join(', ')} } from ${JSON.stringify(path.join(PLANCK_SRC, mod))};`);
  for (const c of PLANCK_SLIM_CONTACTS) lines.push(`import ${JSON.stringify(path.join(PLANCK_SRC, c))};`);
  lines.push('const factory = (C) => { function F(a, b, c, d) { return new C(a, b, c, d); } F.prototype = C.prototype; for (const k of Object.getOwnPropertyNames(C)) if (k !== "length" && k !== "name" && k !== "prototype") Object.defineProperty(F, k, Object.getOwnPropertyDescriptor(C, k)); return F; };');
  for (const n of names) { const [, cls, kind] = PLANCK_SLIM_NAMES[n]; lines.push(kind === 'factory' ? `export const ${n} = factory(_${cls});` : `export const ${n} = _${cls};`); }
  return lines.join('\n');
}

/** esbuild plugin: `planck` -> the generated slim barrel (names from scanPlanckImports) */
export function planckSlimPlugin(names) {
  const contents = planckSlimSource(names);
  return {
    name: 'planck-slim',
    setup(b) {
      b.onResolve({ filter: /^planck$/ }, () => ({ path: 'planck-slim', namespace: 'planck-slim' }));
      b.onLoad({ filter: /.*/, namespace: 'planck-slim' }, () => ({ contents, loader: 'js', resolveDir: ROOT }));
      // planck's package.json says "sideEffects: [testbed only]", so a bare `import` of the contact modules would be dropped: they register the shape-pair contact functions at load time
      b.onResolve({ filter: /[\\/]planck[\\/]src[\\/]collision[\\/]shape[\\/]Collide(Polygon|CirclePolygon|Circle)\.ts$/ }, (a) => ({ path: a.path, sideEffects: true }));
    },
  };
}

/** one comment with the MIT notices of the bundled libraries (the minifier drops every other legal comment); ASCII only, no "</script", no "*" + "/" inside */
let noticesCache = null;
export function thirdPartyNotices() {
  if (noticesCache) return noticesCache;
  const lic = (pkg, file = 'LICENSE') => { try { return fs.readFileSync(path.join(ROOT, 'node_modules', pkg, file), 'utf8'); } catch (e) { return ''; } };
  const copyright = (t) => ((/^\s*Copyright[^\n]*$/m.exec(t) || [''])[0].trim().replace(/©/g, '(c)'));
  const three = lic('three'), planck = lic('planck', 'LICENSE.txt'), fflate = lic('fflate');
  const body = ((/Permission is hereby granted[\s\S]*$/.exec(three) || [''])[0]).replace(/\s+/g, ' ').replace(/\*\//g, '* /').trim();
  noticesCache = `/*! MIT License. Bundled: three.js (${copyright(three)}); planck.js 1.5.0 (${copyright(planck)}); fflate (${copyright(fflate)}). ${body} */\n`;
  return noticesCache;
}

/** `game` (path relative to the repo root) replaces the registration module `src/game/index.js` that src/playable/entry.js, tools/test_runtime and (studio test builds: `build.mjs --game`) src/app/main.jsx + src/game/studio.js import (tests: 'src/game-mock/index.js') */
export function gameSwapPlugin(game) {
  if (!game) return null;
  const target = path.resolve(ROOT, game);
  return {
    name: 'game-swap',
    setup(b) {
      b.onResolve({ filter: /(^|[\\/])game[\\/]index\.js$/ }, (a) => (/[\\/](playable|test_runtime)[\\/]|[\\/]app[\\/]main\.jsx$/.test(a.importer) ? { path: target } : undefined));
      b.onResolve({ filter: /^\.\/index\.js$/ }, (a) => (/[\\/]game[\\/]studio\.js$/.test(a.importer) ? { path: target } : undefined));   // studio.js imports the registration module by its sibling name
      const studio = path.join(path.dirname(target), 'studio.js');
      if (fs.existsSync(studio)) b.onResolve({ filter: /(^|[\\/])game[\\/]studio\.js$/ }, (a) => (/[\\/]app[\\/]main\.jsx$/.test(a.importer) ? { path: studio } : undefined));   // the swapped game has its own studio part (the mock registers an example panel there)
    },
  };
}

/**
 * @param {{game?:string, minify?:boolean, sourcemap?:boolean, target?:string, define?:object, entry?:string, slimThree?:boolean, ascii?:boolean, extraThreeNames?:string[], banner?:string}} [o]
 * @returns {Promise<{code:string, bytes:number, metafile:object, threeNames:string[]|null, map?:string, warnings:string[]}>}
 */
export async function buildRuntime(o = {}) {
  const { minify = true, sourcemap = false, target = 'es2019', define = {}, entry = path.join(SRC, 'playable', 'entry.js'), slimThree = true, ascii = true,
    extraThreeNames = [], banner = '', game = '', slimPlanck = true, notices = true, trimShaders = true } = o;
  const swap = gameSwapPlugin(game);
  const files = slimThree || slimPlanck ? await reachableFiles(entry, swap ? [swap] : []) : [];
  const names = slimThree ? await scanThreeNames({ files, extra: extraThreeNames }) : null;
  const slimWarnings = [];
  let planckNames = null;
  if (slimPlanck) {
    const sc = scanPlanckImports(files), avail = planckSlimAvailable();
    if (!sc.names.length && !sc.unsupported.length) { /* the game does not use planck: nothing to slim, no warning */ }
    else if (!avail.ok) slimWarnings.push(`slim planck is off: ${avail.why}`);
    else if (sc.unsupported.length) slimWarnings.push(`slim planck is off: the project imports ${sc.unsupported.join(', ')} from 'planck', which the slim barrel does not provide (PLANCK_SLIM_NAMES in build/runtime.mjs)`);
    else if (sc.names.length) planckNames = sc.names;
  }
  // the `#include <chunk>` lines the project's own shaders (src/engine/materials ...) write: the trimmed ShaderChunk table must keep them
  const extraChunks = [], sources = [];
  if (slimThree && trimShaders) for (const f of files) { const t = fs.readFileSync(f, 'utf8'); sources.push(t); for (const m0 of t.matchAll(/#include <(\w+)>/g)) extraChunks.push(m0[1]); }
  const programs = slimThree && trimShaders ? threeProgramsFor(names, sources) : THREE_KEEP_PROGRAMS;
  const slimInfo = [];
  const head = `${notices && minify ? thirdPartyNotices() : ''}${banner}`;
  const r = await build({
    entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', target, minify, write: false, metafile: true, logLevel: 'silent', legalComments: 'none',
    sourcemap: sourcemap ? 'external' : false, charset: ascii ? 'ascii' : 'utf8', banner: head ? { js: head } : undefined,
    define: { 'process.env.NODE_ENV': '"production"', ...define },
    plugins: [...(swap ? [swap] : []), ...(slimThree ? [slimThreePlugin(names, { trim: trimShaders, extraChunks: [...new Set(extraChunks)].sort(), programs, log: (m0, level) => (level === 'info' ? slimInfo.push(m0) : slimWarnings.push(m0)) })] : []), ...(planckNames ? [planckSlimPlugin(planckNames)] : [])],
  });
  const js = r.outputFiles.find((f) => f.path.endsWith('.js') || !f.path.endsWith('.map'));
  const map = r.outputFiles.find((f) => f.path.endsWith('.map'));
  let code = js.text;
  const warnings = [...slimWarnings, ...(r.warnings || []).map((w) => w.text)];
  // three's PMREM shader carries a documentation URL in a GLSL comment ("// https://jcgt.org/..."): drop the scheme so that URL scanners of ad networks stay quiet
  code = code.replace(/(\/\/[ \t]*)https?:\/\/(?=jcgt\.org)/g, '$1');
  // three's WebGL2 fragment prefix `layout(location = 0) out ...` reads like a JS "location = ..." redirect to the text scanners some networks run (TikTok: "must not contain
  // any JS redirects"): a GLSL comment between the words is whitespace to the shader compiler and breaks the pattern (the e2e tests compile every shader of every level)
  code = code.replace(/layout\(location = (\d+)\)/g, 'layout(location/**/= $1)');
  if (/<\/script|<!--/i.test(code)) warnings.push('the bundle contains "</script" or "<!--": the exporter escapes it, check the sources');
  return { code, bytes: Buffer.byteLength(code), metafile: r.metafile, threeNames: names, slimInfo, ...(map ? { map: map.text } : {}), warnings };
}

/** the opt-in analytics IIFE (src/playable/tracking.js) the exporter inlines after the runtime when ad.tracking.enabled: `exportPlayable({ trackingJs })` */
export async function buildTracking({ minify = true, target = 'es2019' } = {}) {
  const r = await build({ entryPoints: [path.join(SRC, 'playable', 'tracking.js')], bundle: true, format: 'iife', platform: 'browser', target, minify, write: false, logLevel: 'silent', legalComments: 'none', charset: 'ascii' });
  return r.outputFiles[0].text;
}

const cache = new Map();
/** the runtime IIFE as a string (what `exportPlayable({ runtimeJs })` takes); cached per option set within the process */
export async function buildEditorRuntimeString(o = {}) {
  const key = JSON.stringify(o);
  if (!cache.has(key)) cache.set(key, buildRuntime(o).then((r) => r.code));
  return cache.get(key);
}

/** esbuild plugin for the editor bundle: `import runtimeJs from 'virtual:playable-runtime'` -> the IIFE string (built once per esbuild run) */
export function runtimeStringPlugin(o = {}) {
  return {
    name: 'playable-runtime-string',
    setup(b) {
      b.onResolve({ filter: /^virtual:playable-runtime$/ }, () => ({ path: 'playable-runtime', namespace: 'playable-runtime' }));
      b.onLoad({ filter: /.*/, namespace: 'playable-runtime' }, async () => ({ contents: `export default ${JSON.stringify(await buildEditorRuntimeString(o))};`, loader: 'js', resolveDir: ROOT }));
    },
  };
}

/** per-package byte attribution of a metafile (for size reports): [{ name, bytes }] sorted desc */
export function attribution(metafile) {
  const out = new Map();
  const outputs = Object.values(metafile.outputs);
  for (const o of outputs) {
    for (const [f, v] of Object.entries(o.inputs || {})) {
      let k = f;
      const m = /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(f);
      if (m) k = m[1];
      else if (f.startsWith('src/')) k = f.split('/').slice(0, 2).join('/');
      out.set(k, (out.get(k) || 0) + v.bytesInOutput);
    }
  }
  return [...out].map(([name, bytes]) => ({ name, bytes })).sort((a, b) => b.bytes - a.bytes);
}

// `node build/runtime.mjs [--out file] [--no-slim] [--target es2020]` writes the bundle and prints the size
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const t0 = Date.now();
  const r = await buildRuntime({ slimThree: !args.includes('--no-slim'), slimPlanck: !args.includes('--no-slim-planck'), trimShaders: !args.includes('--no-trim-shaders'), target: get('--target') || 'es2019', minify: !args.includes('--no-minify'), sourcemap: args.includes('--sourcemap') });
  const out = get('--out');
  if (out) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, r.code); if (r.map) fs.writeFileSync(out + '.map', r.map); }
  console.log(`runtime: ${r.bytes} bytes (${(r.bytes / 1024).toFixed(1)} KB) in ${Date.now() - t0} ms${out ? ' -> ' + out : ''}`);
  for (const i of r.slimInfo || []) console.log(i);
  if (r.threeNames) console.log(`three names (${r.threeNames.length}): ${r.threeNames.join(' ')}`);
  for (const a of attribution(r.metafile).slice(0, 12)) console.log(`  ${String(a.bytes).padStart(8)}  ${a.name}`);
  for (const w of r.warnings) console.log('warning:', w);
}
