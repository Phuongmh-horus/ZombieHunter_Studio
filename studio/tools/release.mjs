#!/usr/bin/env node
// Release tool of Template Project (feature 012, docs/RELEASE.md): cuts and verifies the delivery folder `release/`
// (= the delivery folder of the project). Deterministic: the same tree gives the same bytes; the only wall-clock value is the date inside
// release/MANIFEST.json and samples/SIZES.md (never inside a zip). Never touches the Unity project, never runs git.
//
//   node tools/release.mjs check    [--strict] [--json]                the tree that would ship: forbidden files, layout, sizes by directory, specs complete n/m (exit 1 on a violation)
//   node tools/release.mjs build    [--no-install]                     production build twice, sha256 must be equal, size <= 8 MB; installs dist/TemplateProject.html atomically
//   node tools/release.mjs samples  [--stages 1,5,10,...]              real exports: generic playables + stage 1 on all 15 networks (networks_stage1.zip) + SIZES.md
//   node tools/release.mjs source                                      deterministic source zip release/source/TemplateProject_source.zip (built twice, must be equal)
//   node tools/release.mjs proof    [--reuse-node-modules] [--keep]    unzip the source zip in a clean dir, npm ci, build, compare sha256 with dist/TemplateProject.html
//   node tools/release.mjs stage                                       copy the html, README.md and docs/ into release/
//   node tools/release.mjs manifest                                    release/MANIFEST.json (file, bytes, sha256, tool versions, date, verification results)
//   node tools/release.mjs all      [--strict] [--reuse-node-modules] [--skip proof,samples]     check, build, stage, samples, source, proof, manifest
// Heavy (two production builds, npm ci, ~30 exports): run it through tools/heavy.sh when other jobs are running. Exit code 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
/** `npm` is `npm.cmd` on Windows, and Node refuses to start a .cmd without a shell (the arguments here are plain words) */
const runNpm = (args, opts = {}) => spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { ...opts, shell: process.platform === 'win32' });
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { buildZip, zipEntryStats, ZIP_MTIME } from '../src/export/pack.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LIMITS = { tool: 8_000_000, file: 20_000_000, samples: 60_000_000, zipPart: 17_000_000 };
/** what the source zip (and `check`) covers; anything else at the top level is a violation unless it is in TOP_IGNORED */
export const SHIP_DIRS = ['build', 'data', 'docs', 'pipeline', 'specs', 'src', 'tools'];
export const SHIP_FILES = ['package.json', 'package-lock.json', 'README.md', 'NOTES.md', 'studio.config.json', 'core-baseline.json', 'core-deviations.json'];
export const TOP_IGNORED = ['node_modules', 'dist', 'scratch', 'release'];       // never shipped inside the source zip, never a violation
export const TOP_HIDDEN_OK = ['.gitignore'];
/** skipped at any depth (caches / VCS): not shipped, not a violation */
export const SKIP_DIRS_ANY = new Set(['node_modules', '.cache', '.git', '.studio']);
/** not shipped by design, not a violation: the internal agent briefs of the build process, and generated test bundles (rebuilt by tools/perf_game.mjs and tools/regress_render.mjs: their bytes depend on the last test run) */
export const SKIP_PATHS = [/^docs\/briefs\//, /^tools\/test_runtime\/bundle\.js$/];
/** a file matching one of these inside the shipped tree is a VIOLATION (the zip never contains it either) */
export const FORBIDDEN = [
  [/\.jks$/i, 'Java keystore'], [/\.keystore$/i, 'keystore'], [/(^|\/)google-services\.json$/, 'Firebase config'], [/(^|\/)GoogleService-Info\.plist$/, 'Firebase config'],
  [/(^|\/)\.env(\..*)?$/, 'env file'], [/\.(p12|pfx|pem|key)$/i, 'key material'], [/(^|\/)id_(rsa|ed25519)/, 'ssh key'],
  [/\.log$/i, 'log file'], [/\.(tmp|bak|orig|rej|swp|pid)$/i, 'temp / backup file'], [/~$/, 'editor backup'], [/(^|\/)(\.DS_Store|Thumbs\.db)$/, 'OS metadata file'],
];
/** expected products of the release (relative to release/); `manifest` fails when one is missing */
export const REQUIRED = ['TemplateProject.html', 'README.md', 'docs/README.md', 'samples/SIZES.md', 'samples/networks_stage1.zip', 'source/TemplateProject_source.zip'];
/** sample stages of the delivery: up to 10, evenly spread over the stage ids found in data/levels (a game with 75 stages gets 1 5 10 ... 75 style spacing) */
export const SAMPLE_STAGES = (() => {
  let ids = [];
  try { ids = fs.readdirSync(path.join(ROOT, 'data', 'levels')).map((f) => /^(\d+)\.json$/.exec(f)).filter(Boolean).map((m) => +m[1]).sort((a, b) => a - b); } catch { /* no data folder */ }
  if (ids.length <= 10) return ids;
  return [...new Set(Array.from({ length: 10 }, (_, k) => ids[Math.round(k * (ids.length - 1) / 9)]))];
})();
/** the ad length of every sample (the Publish dialog's default, feature 019); with the time cap of feature 022 it is also the play time after which the end card appears (a sample of stage 1 would otherwise run for minutes) */
export const SAMPLE_LENGTH = 35;

const posix = (p) => p.split(path.sep).join('/');
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const MB = (n) => (n / 1e6).toFixed(2);
const fmt = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} KB` : `${n} B`);
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;

/* ------------------------------------------------------------------------------------------------------------------------ the tree that ships */

function walk(abs, rel, out) {
  for (const e of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => cmp(a.name, b.name))) {
    if (e.isDirectory()) { if (!SKIP_DIRS_ANY.has(e.name)) walk(path.join(abs, e.name), `${rel}/${e.name}`, out); continue; }
    const p = `${rel}/${e.name}`, f = path.join(abs, e.name);
    if (e.isSymbolicLink()) { out.push({ path: p, size: 0, symlink: true }); continue; }
    if (e.isFile()) { const st = fs.statSync(f); out.push({ path: p, size: st.size, mtimeMs: st.mtimeMs }); }
  }
  return out;
}

/**
 * The tree that would ship, with its violations. `limit` = the per-file bridge limit (tests lower it).
 * @returns {{ files: {path,size}[], skipped: string[], violations: {kind,path,why}[], bytes, byDir, biggest, ignored }}
 */
export function scanShip(root = ROOT, { limit = LIMITS.file } = {}) {
  const violations = [], skipped = [], files = [];
  const top = fs.readdirSync(root, { withFileTypes: true }).map((e) => e.name).sort(cmp);
  for (const name of top) {
    if (SHIP_DIRS.includes(name) || SHIP_FILES.includes(name) || TOP_IGNORED.includes(name) || TOP_HIDDEN_OK.includes(name) || SKIP_DIRS_ANY.has(name)) continue;
    violations.push({ kind: 'outside-layout', path: name, why: `not part of the repo layout (dirs: ${SHIP_DIRS.join(' ')}; files: ${SHIP_FILES.join(' ')})` });
  }
  for (const d of SHIP_DIRS) {
    const abs = path.join(root, d);
    if (!fs.existsSync(abs)) { violations.push({ kind: 'missing', path: d, why: 'a directory of the layout is missing' }); continue; }
    walk(abs, d, files);
  }
  for (const f of SHIP_FILES) {
    const abs = path.join(root, f);
    if (!fs.existsSync(abs)) { violations.push({ kind: 'missing', path: f, why: 'a file of the layout is missing' }); continue; }
    const st = fs.statSync(abs);
    files.push({ path: f, size: st.size, mtimeMs: st.mtimeMs });
  }
  files.sort((a, b) => cmp(a.path, b.path));
  const kept = [], lower = new Map();
  for (const f of files) {
    if (SKIP_PATHS.some((r) => r.test(f.path))) { skipped.push(f.path); continue; }
    const bad = FORBIDDEN.find(([r]) => r.test(f.path));
    if (bad) violations.push({ kind: 'forbidden', path: f.path, why: bad[1] });
    if (f.symlink) violations.push({ kind: 'symlink', path: f.path, why: 'symbolic links are not portable (Windows) and not reproducible in a zip' });
    if (f.size > limit) violations.push({ kind: 'too-big', path: f.path, why: `${fmt(f.size)} > ${fmt(limit)} (the delivery bridge takes 20 MB per file)` });
    if (/[<>:"\\|?*\x00-\x1f]/.test(f.path) || /[ .]$/.test(f.path) || f.path.length > 200) violations.push({ kind: 'bad-name', path: f.path, why: 'not a portable Windows file name (forbidden character, trailing space / dot, or longer than 200 characters)' });
    const k = f.path.toLowerCase();
    if (lower.has(k)) violations.push({ kind: 'case-collision', path: f.path, why: `differs only by case from ${lower.get(k)} (collides on Windows)` });
    else lower.set(k, f.path);
    kept.push(f);
  }
  const byDir = {};
  for (const f of kept) { const k = f.path.includes('/') ? f.path.split('/')[0] : '(top-level files)'; const o = byDir[k] || (byDir[k] = { files: 0, bytes: 0 }); o.files++; o.bytes += f.size; }
  const biggest = kept.slice().sort((a, b) => b.size - a.size).slice(0, 8);
  return { files: kept, skipped, violations, bytes: kept.reduce((n, f) => n + f.size, 0), byDir, biggest, ignored: TOP_IGNORED.filter((n) => fs.existsSync(path.join(root, n))) };
}

/**
 * Cheap fingerprint of the tree (path, size, mtime of every file the build or the source zip can read). It tells "the build is not deterministic" from
 * "somebody edited a file while the two builds ran" (several agents / people share one working tree).
 */
export function treeFingerprint(root = ROOT) {
  const h = crypto.createHash('sha256');
  for (const f of scanShip(root).files) h.update(`${f.path}\t${f.size}\t${f.mtimeMs}\n`);
  return h.digest('hex').slice(0, 16);
}

const FOUR = ['spec', 'plan', 'tasks', 'converge'];
/** every specs/NNN-* folder: has it spec / plan / tasks / converge (a name suffix `_models` is accepted: spec_models.md) with some content */
export function specsStatus(root = ROOT) {
  const dir = path.join(root, 'specs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && /^\d{3}-/.test(e.name)).map((e) => e.name).sort(cmp).map((name) => {
    const files = fs.readdirSync(path.join(dir, name));
    const row = { id: name.slice(0, 3), dir: name };
    for (const k of FOUR) row[k] = files.some((f) => new RegExp(`^${k}(_[A-Za-z0-9]+)?\\.md$`).test(f) && fs.statSync(path.join(dir, name, f)).size >= 200);
    row.complete = FOUR.every((k) => row[k]);
    return row;
  });
}
/** the board of specs/README.md: [{ id, spec, plan, tasks, implement, converge }] with 'x' | '~' | '-' | '!' */
export function boardStatus(root = ROOT) {
  const f = path.join(root, 'specs', 'README.md');
  if (!fs.existsSync(f)) return [];
  const rows = [];
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const c = line.split('|').map((s) => s.trim());
    if (c.length >= 9 && /^\d{3}$/.test(c[1])) rows.push({ id: c[1], spec: c[4], plan: c[5], tasks: c[6], implement: c[7], converge: c[8] });
  }
  return rows;
}

/**
 * Generated data that has to be regenerated whenever the sim changes (round 3: S2 changed the chip model, W1's ad table and AN's corpus depend on it):
 * a placeholder, a `provisional` flag, or a `generated` date older than the newest file of src/shared/sim is a WARNING (`--strict` makes it a violation).
 */
export function generatedDataStatus(root = ROOT) {
  const out = [];
  const readJ = (p) => { try { return JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')); } catch { return null; } };
  let simM = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.(mjs|js)$/.test(e.name)) simM = Math.max(simM, fs.statSync(f).mtimeMs); } };
  try { walk(path.join(root, 'src', 'shared', 'sim')); } catch { /* no sim folder: nothing to compare with */ }
  const when = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? t : 0; };
  const stale = (g) => when(g) > 0 && simM > 0 && when(g) < simM;
  const ad = readJ('data/adpreset.json');
  if (!ad) { /* optional derived data of a game: nothing to compare */ }
  else if (ad.placeholder || !(Array.isArray(ad.stages) && ad.stages.length)) out.push({ kind: 'generated-data', path: 'data/adpreset.json', why: 'a placeholder without stage rows: every ad length falls back to the formula; run `nohup tools/heavy.sh node pipeline/balance/ad_table.mjs --workers 2 > scratch/logs/ad_table.log 2>&1 &` (docs/AD_PACING.md section 6)' });
  else if (stale(ad.generated)) out.push({ kind: 'generated-data', path: 'data/adpreset.json', why: `generated ${ad.generated} is older than the newest file of src/shared/sim: regenerate it (docs/AD_PACING.md section 6)` });
  const co = readJ('data/analysis/corpus.json');
  if (co && co.provisional) out.push({ kind: 'generated-data', path: 'data/analysis/corpus.json', why: `flagged provisional (generated ${co.generated || '?'}): regenerate it on the final sim (docs/ANALYSIS.md section 6)` });
  else if (co && stale(co.generated)) out.push({ kind: 'generated-data', path: 'data/analysis/corpus.json', why: `generated ${co.generated} is older than the newest file of src/shared/sim: regenerate it (docs/ANALYSIS.md section 6)` });
  return out;
}

export function checkTree(root = ROOT, { strict = false, limit = LIMITS.file } = {}) {
  const scan = scanShip(root, { limit });
  const specs = specsStatus(root), board = boardStatus(root);
  const warnings = [];
  for (const s of specs.filter((x) => !x.complete)) warnings.push({ kind: 'specs-incomplete', path: `specs/${s.dir}`, why: `missing: ${FOUR.filter((k) => !s[k]).join(', ')}` });
  for (const s of specs) {
    const b = board.find((x) => x.id === s.id);
    if (!b) warnings.push({ kind: 'board-missing', path: `specs/${s.dir}`, why: 'no row on the board specs/README.md' });
    else for (const k of FOUR) if (b[k] === 'x' && !s[k]) warnings.push({ kind: 'board-mismatch', path: `specs/${s.dir}`, why: `the board says ${k} = x but the file is missing or empty` });
  }
  for (const b of board) if (!specs.some((s) => s.id === b.id)) warnings.push({ kind: 'board-orphan', path: `specs/README.md row ${b.id}`, why: 'the board lists a feature without a folder' });
  warnings.push(...generatedDataStatus(root));
  const violations = scan.violations.slice();
  if (strict) violations.push(...warnings.map((w) => ({ ...w, kind: `strict:${w.kind}` })));
  return { ...scan, specs, board, warnings, violations, ok: violations.length === 0, specsComplete: specs.filter((s) => s.complete).length };
}

/* ------------------------------------------------------------------------------------------------------------------------ zips and manifest */

/** sorted names, fixed DOS mtime (2000-01-01), no extra fields, no unix modes: the same input gives the same bytes (src/export/pack.js buildZip, fflate) */
export function deterministicZip(files, { level = 9 } = {}) {
  return buildZip(files instanceof Map ? files : new Map(Object.entries(files)), { level });
}
export function buildSourceZip(root = ROOT, { limit = LIMITS.file } = {}) {
  const scan = scanShip(root, { limit });
  if (scan.violations.length) throw new Error(`the tree has ${scan.violations.length} violation(s), first: ${scan.violations[0].kind} ${scan.violations[0].path} (${scan.violations[0].why}); run: node tools/release.mjs check`);
  const files = new Map();
  for (const f of scan.files) files.set(f.path, fs.readFileSync(path.join(root, f.path)));
  const zip = deterministicZip(files);
  return { zip, count: scan.files.length, rawBytes: scan.bytes, sha256: sha256(zip) };
}
/** facts of a zip's central directory, to prove determinism in tests: entry names in order, DOS time / date fields, extra field lengths, unix attributes */
export function zipFacts(zip) {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let e = zip.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const out = [], td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    out.push({ name: td.decode(zip.subarray(p + 46, p + 46 + nl)), time: dv.getUint16(p + 12, true), date: dv.getUint16(p + 14, true), extra: xl, comment: cl, extAttr: dv.getUint32(p + 38, true), versionMadeBy: dv.getUint16(p + 4, true) });
    p += 46 + nl + xl + cl;
  }
  return out;
}

const listDir = (dir, rel = '', out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => cmp(a.name, b.name))) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) listDir(path.join(dir, e.name), p, out); else if (e.isFile()) out.push(p);
  }
  return out;
};
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

export function toolVersions(root = ROOT) {
  const v = { node: process.version };
  const npm = runNpm(['--version'], { encoding: 'utf8' });
  if (npm.status === 0) v.npm = npm.stdout.trim();
  const pkg = readJson(path.join(root, 'package.json'), {});
  for (const name of Object.keys(pkg.dependencies || {}).sort()) v[name] = (readJson(path.join(root, 'node_modules', name, 'package.json')) || {}).version || `(not installed; wanted ${pkg.dependencies[name]})`;
  return v;
}

/** release/MANIFEST.json content for a directory: every file except the manifest itself, sorted; zips list their entry count */
export function manifestFor(dir, { date = new Date().toISOString(), tools = {}, verification = {}, notes = [] } = {}) {
  const files = listDir(dir).filter((p) => p !== 'MANIFEST.json').map((p) => {
    const buf = fs.readFileSync(path.join(dir, p));
    const o = { file: p, bytes: buf.length, sha256: sha256(buf) };
    if (/\.zip$/i.test(p)) { try { o.entries = zipEntryStats(new Uint8Array(buf.buffer, buf.byteOffset, buf.length)).length; } catch { /* not a plain zip */ } }
    return o;
  });
  const missing = REQUIRED.filter((p) => !files.some((f) => f.file === p));
  const bySection = {};
  for (const f of files) { const k = f.file.includes('/') ? f.file.split('/')[0] : '(top-level)'; const o = bySection[k] || (bySection[k] = { files: 0, bytes: 0 }); o.files++; o.bytes += f.bytes; }
  return { name: 'Template Project release', format: 1, date, tools, verification, notes, missing, totals: { files: files.length, bytes: files.reduce((n, f) => n + f.bytes, 0), bySection }, files };
}
export const manifestText = (m) => JSON.stringify(m, null, 2) + '\n';

/* ------------------------------------------------------------------------------------------------------------------------ helpers for the commands */

const SCRATCH = path.join(ROOT, 'scratch', 'release');
const out = (...a) => console.log(...a);
const lineOf = (ok, text) => out(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
function atomicCopy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const tmp = `${to}.${process.pid}.tmp`;
  fs.copyFileSync(from, tmp);
  fs.renameSync(tmp, to);
}
function atomicWrite(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
const record = (name, data) => { try { atomicWrite(path.join(SCRATCH, `${name}.json`), JSON.stringify(data, null, 1) + '\n'); } catch { /* scratch only */ } };
const relDir = (o) => path.resolve(o.out || path.join(ROOT, 'release'));
/** the built tool the release works on: dist/TemplateProject.html, or --dist <file> (debug runs that must not touch dist/) */
const distOf = (o) => (o.dist ? path.resolve(o.dist) : path.join(ROOT, 'dist', 'TemplateProject.html'));

/* ------------------------------------------------------------------------------------------------------------------------ commands */

export async function cmdCheck(o = {}) {
  const r = checkTree(ROOT, { strict: !!o.strict });
  if (o.json) { out(JSON.stringify({ ok: r.ok, files: r.files.length, bytes: r.bytes, byDir: r.byDir, violations: r.violations, warnings: r.warnings, specs: `${r.specsComplete}/${r.specs.length}` }, null, 1)); return r.ok ? 0 : 1; }
  out(`tree that would ship (${r.files.length} files, ${fmt(r.bytes)} raw; not shipped: ${r.ignored.join(', ') || '-'}, docs/briefs/ (${r.skipped.length} files), caches):`);
  for (const [k, v] of Object.entries(r.byDir)) out(`  ${k.padEnd(18)} ${String(v.files).padStart(5)} files ${fmt(v.bytes).padStart(10)}`);
  out('largest files: ' + r.biggest.slice(0, 5).map((f) => `${f.path} ${fmt(f.size)}`).join(', '));
  out(`specs complete (spec / plan / tasks / converge): ${r.specsComplete}/${r.specs.length}` + (r.specsComplete < r.specs.length ? `   incomplete: ${r.specs.filter((s) => !s.complete).map((s) => s.dir).join(', ')}` : ''));
  for (const w of r.warnings) out(`warn ${w.kind}: ${w.path} - ${w.why}`);
  for (const v of r.violations) out(`VIOLATION ${v.kind}: ${v.path} - ${v.why}`);
  lineOf(r.ok, r.ok ? 'check: nothing forbidden in the shipping tree' : `check: ${r.violations.length} violation(s)`);
  return r.ok ? 0 : 1;
}

function runBuild(outFile) {
  const t = Date.now();
  const p = spawnSync(process.execPath, ['build/build.mjs', '--quiet', '--out', outFile], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  return { status: p.status, stderr: (p.stderr || '').slice(-1500), ms: Date.now() - t };
}
export async function cmdBuild(o = {}) {
  const a = path.join(SCRATCH, 'build_a', 'TemplateProject.html'), b = path.join(SCRATCH, 'build_b', 'TemplateProject.html');
  for (const f of [a, b]) fs.mkdirSync(path.dirname(f), { recursive: true });
  // Two builds back to back. If the bytes differ AND a source file changed while they ran (the tree is shared), that proves nothing: try again.
  let ra, rb, A, B, fp, stable = false;
  const TRIES = o.tries || 4;
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const f0 = treeFingerprint();
    ra = runBuild(a);
    if (ra.status !== 0) { lineOf(false, `production build #1 failed (${secs(ra.ms)}):\n${ra.stderr}`); return 1; }
    const f1 = treeFingerprint();
    rb = runBuild(b);
    if (rb.status !== 0) { lineOf(false, `production build #2 failed (${secs(rb.ms)}):\n${rb.stderr}`); return 1; }
    const f2 = treeFingerprint();
    A = fs.readFileSync(a); B = fs.readFileSync(b);
    stable = f0 === f1 && f1 === f2;
    fp = f2;
    if (A.equals(B) || stable) break;
    out(`warn the source tree changed while the builds ran (somebody is editing files); the two outputs differ, so nothing is proven: trying again (${attempt}/${TRIES})`);
  }
  const ha = sha256(A), hb = sha256(B), equal = ha === hb, small = A.length <= LIMITS.tool;
  const unstable = !equal && !stable;
  lineOf(equal, `two production builds: ${equal ? 'byte-identical' : unstable ? 'DIFFERENT but the tree kept changing while they ran, NOT PROVEN (run again when nobody edits)' : 'DIFFERENT with an unchanged tree: the build is NOT deterministic'}  sha256 ${ha.slice(0, 16)}...${equal ? '' : ' vs ' + hb.slice(0, 16)}  (${secs(ra.ms)} + ${secs(rb.ms)})`);
  lineOf(small, `size ${A.length} B = ${MB(A.length)} MB (limit ${MB(LIMITS.tool)} MB)`);
  let installed = false;
  if (equal && small && !o.noInstall) {
    atomicCopy(a, path.join(ROOT, 'dist', 'TemplateProject.html'));
    const rep = path.join(path.dirname(a), 'build_report.json');
    if (fs.existsSync(rep)) atomicCopy(rep, path.join(ROOT, 'dist', 'build_report.json'));
    installed = true;
    out(`installed dist/TemplateProject.html (atomic rename)`);
  }
  record('build', { sha256: ha, sha256Second: hb, equal, stable, fingerprint: fp, bytes: A.length, limit: LIMITS.tool, ms: [ra.ms, rb.ms], installed });
  return equal && small ? 0 : 1;
}

export async function cmdSource(o = {}) {
  const t = Date.now();
  const scan = scanShip(ROOT);
  if (scan.violations.length) { for (const v of scan.violations) out(`VIOLATION ${v.kind}: ${v.path} - ${v.why}`); lineOf(false, 'source: refusing to zip a tree with violations (node tools/release.mjs check)'); return 1; }
  let one, two, fp, stable = false;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const f0 = treeFingerprint();
    one = buildSourceZip(ROOT); two = buildSourceZip(ROOT);
    fp = treeFingerprint();
    stable = f0 === fp;
    if (one.sha256 === two.sha256 || stable) break;
    out(`warn the source tree changed while the zip was built twice (somebody is editing files): trying again (${attempt}/4)`);
  }
  const equal = one.sha256 === two.sha256;
  const big = one.zip.length <= LIMITS.file;
  const file = path.join(relDir(o), 'source', 'TemplateProject_source.zip');
  atomicWrite(file, one.zip);
  lineOf(equal, `source zip built twice: ${equal ? 'byte-identical' : stable ? 'DIFFERENT with an unchanged tree: the zip is NOT deterministic' : 'DIFFERENT but the tree kept changing, NOT PROVEN'}  sha256 ${one.sha256.slice(0, 16)}...`);
  lineOf(big, `${one.count} files, ${fmt(one.rawBytes)} raw -> ${fmt(one.zip.length)} (limit ${fmt(LIMITS.file)}) -> ${path.relative(ROOT, file)}  (${secs(Date.now() - t)})`);
  record('source', { sha256: one.sha256, equal, stable, fingerprint: fp, files: one.count, rawBytes: one.rawBytes, bytes: one.zip.length });
  return equal && big ? 0 : 1;
}

export async function cmdProof(o = {}) {
  const t = Date.now();
  const zipFile = path.join(relDir(o), 'source', 'TemplateProject_source.zip'), distFile = distOf(o);
  if (!fs.existsSync(zipFile)) { lineOf(false, 'proof: no source zip (node tools/release.mjs source)'); return 1; }
  if (!fs.existsSync(distFile)) { lineOf(false, `proof: no ${path.relative(ROOT, distFile)} (node tools/release.mjs build)`); return 1; }
  fs.mkdirSync(path.join(SCRATCH, 'proof'), { recursive: true });
  const tmp = fs.mkdtempSync(path.join(SCRATCH, 'proof', 'p-'));
  const files = unzipSync(new Uint8Array(fs.readFileSync(zipFile)));
  let n = 0;
  for (const [name, data] of Object.entries(files)) {
    if (name.startsWith('/') || name.split('/').includes('..')) throw new Error(`unsafe entry name in the source zip: ${name}`);
    const f = path.join(tmp, name);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, data);
    n++;
  }
  out(`unzipped ${n} files into ${path.relative(ROOT, tmp)}`);
  let mode = 'npm ci', npmOk = true, npmMs = 0, npmNote = '';
  if (o.reuseNodeModules) {
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
    mode = 'reused node_modules (not a clean install)';
  } else {
    const t1 = Date.now();
    const p = runNpm(['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: tmp, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 900_000 });
    npmMs = Date.now() - t1;
    fs.writeFileSync(path.join(SCRATCH, 'proof_npm.log'), `${p.stdout || ''}\n${p.stderr || ''}\n`);
    npmOk = p.status === 0;
    if (!npmOk) npmNote = ((p.stderr || '') + (p.error ? String(p.error) : '')).slice(-1200);
  }
  if (!npmOk) {
    lineOf(false, `proof: npm ci failed (${secs(npmMs)}); log scratch/release/proof_npm.log\n${npmNote}\nIf the registry is not reachable, run: node tools/release.mjs proof --reuse-node-modules (weaker: it proves the sources, not the install)`);
    record('proof', { ok: false, mode, npmCi: false, note: npmNote });
    return 1;
  }
  if (!o.reuseNodeModules) out(`npm ci ok (${secs(npmMs)})`);
  const rebuilt = path.join(tmp, 'out', 'TemplateProject.html');
  const rb = spawnSync(process.execPath, ['build/build.mjs', '--quiet', '--out', rebuilt], { cwd: tmp, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (rb.status !== 0) { lineOf(false, `proof: the build in the clean directory failed:\n${(rb.stderr || '').slice(-1500)}`); record('proof', { ok: false, mode, build: false }); return 1; }
  const A = fs.readFileSync(distFile), B = fs.readFileSync(rebuilt), ha = sha256(A), hb = sha256(B), equal = ha === hb;
  lineOf(equal, `rebuild from the source zip (${mode}): ${equal ? 'IDENTICAL' : 'DIFFERENT'}  ${B.length} B vs ${A.length} B  sha256 ${hb.slice(0, 16)}... vs ${ha.slice(0, 16)}...  (${secs(Date.now() - t)})`);
  if (!equal) {
    out(`   first differing byte: ${firstDiff(A, B)}`);
    const rb0 = readJson(path.join(SCRATCH, 'build.json')), rs0 = readJson(path.join(SCRATCH, 'source.json'));
    if (rb0 && rs0 && rb0.fingerprint && rs0.fingerprint && rb0.fingerprint !== rs0.fingerprint) out(`   NOTE the tree changed between \`build\` (${rb0.fingerprint}) and \`source\` (${rs0.fingerprint}): the zip holds other sources than dist/ was built from. Run build, source and proof again while nobody edits files.`);
  }
  record('proof', { ok: equal, mode, npmCi: !o.reuseNodeModules, sha256: ha, sha256Rebuilt: hb, bytes: A.length, ms: Date.now() - t, sourceZipSha256: sha256(fs.readFileSync(zipFile)) });
  if (!o.keep) fs.rmSync(tmp, { recursive: true, force: true }); else out(`kept ${tmp}`);
  return equal ? 0 : 1;
}
function firstDiff(A, B) {
  const n = Math.min(A.length, B.length);
  for (let i = 0; i < n; i++) if (A[i] !== B[i]) return `${i} (context: ${JSON.stringify(A.subarray(Math.max(0, i - 40), i + 40).toString('latin1'))} | ${JSON.stringify(B.subarray(Math.max(0, i - 40), i + 40).toString('latin1'))})`;
  return `length ${A.length} vs ${B.length}`;
}

export async function cmdStage(o = {}) {
  const rel = relDir(o), distFile = distOf(o);
  if (!fs.existsSync(distFile)) { lineOf(false, `stage: no ${path.relative(ROOT, distFile)} (node tools/release.mjs build)`); return 1; }
  fs.mkdirSync(rel, { recursive: true });
  atomicCopy(distFile, path.join(rel, 'TemplateProject.html'));
  atomicCopy(path.join(ROOT, 'README.md'), path.join(rel, 'README.md'));
  fs.rmSync(path.join(rel, 'docs'), { recursive: true, force: true });                    // release/docs is generated: replaced as a whole
  let n = 0, bytes = 0;
  const copyDocs = (dir, relp) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => cmp(a.name, b.name))) {
      const p = relp ? `${relp}/${e.name}` : e.name;
      if (e.isDirectory()) { copyDocs(path.join(dir, e.name), p); continue; }
      if (!e.isFile() || SKIP_PATHS.some((r) => r.test(`docs/${p}`))) continue;
      const to = path.join(rel, 'docs', p);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(dir, e.name), to);
      n++; bytes += fs.statSync(to).size;
    }
  };
  copyDocs(path.join(ROOT, 'docs'), '');
  lineOf(true, `stage: TemplateProject.html, README.md and docs/ (${n} files, ${fmt(bytes)}) copied into ${path.relative(ROOT, rel) || '.'}`);
  return 0;
}

/* ---- samples ------------------------------------------------------------------------------------------------------------------------------------ */

const NOTES_EN = [
  'All sizes are decimal (1 MB = 1,000,000 bytes), measured on the real exported file on each network\'s own basis (file | zip | unzipped).',
  'Every export is made by the real exporter with the real game (the same functions as the Publish dialog and build/export-cli.mjs).',
  'The 15 profiles were verified against MOCKS written from public documents (docs/NETWORKS.md, docs/PUBLISH.md section 7). Acceptance by a real network is NOT proven: upload each file to the network\'s own preview tool first (README.md, section "15 mạng quảng cáo").',
  'The iOS store link inside these samples is the PLACEHOLDER (warning AD_IOS_PLACEHOLDER): replace it in the Ad tab before a campaign.',
];

export async function cmdSamples(o = {}) {
  const t0 = Date.now();
  const rel = relDir(o), dir = path.join(rel, 'samples');
  const stages = o.stages && o.stages.length ? o.stages : SAMPLE_STAGES;
  const { bankFromDir } = await import('../src/engine/bank-node.js');
  const { buildRuntime } = await import('../build/runtime.mjs');
  await import('../src/game/index.js');
  const { getGameAdapter } = await import('../src/shared/game-adapter.mjs');
  const { exportOne } = await import('../src/export/matrix.js');
  const { exportSettingsFor, effectiveAd, adForLength } = await import('../src/export/presets.js');
  const { listNetworks, getNetwork } = await import('../src/export/networks.js');
  const { sizeLevers, formatBytes } = await import('../src/export/report.js');
  const adapter = getGameAdapter();
  // feature 019 (W1): the measured ad length table is studio / CLI data (src/game/studio.js and build/export-cli.mjs register it; it never travels inside an ad).
  // The samples must see what the Publish dialog sees: with the table a shipped stage gets its measured row (35 s), without it the formula preset.
  const adTableFile = path.join(ROOT, 'data', 'adpreset.json');
  let adTable = 'formula (no data/adpreset.json)';
  if (adapter.registerAdTable && fs.existsSync(adTableFile)) {
    const t = JSON.parse(fs.readFileSync(adTableFile, 'utf8'));
    const ok = adapter.registerAdTable(t), n = Array.isArray(t.stages) ? t.stages.length : 0;
    adTable = !ok ? 'formula (data/adpreset.json is not a valid table)'
      : t.placeholder || !n ? 'formula (data/adpreset.json is a placeholder without stage rows: `node pipeline/balance/ad_table.mjs` has not been run)'
      : `data/adpreset.json (${n} stages, generated ${String(t.generated || '?').slice(0, 10)}, sim ${t.sim && t.sim.hash || '?'})`;
  }
  out(`ad length preset: ${adTable}`);
  const rt = await buildRuntime();
  const bank = bankFromDir(path.join(ROOT, 'data'), { filter: (p) => !p.startsWith('levels/') && !p.startsWith('analysis/') });
  const level = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', `${n}.json`), 'utf8'));
  const run = (stage, network, { settings = {}, options = {}, name } = {}) => {
    const lv = level(stage);
    const xs = exportSettingsFor({ adapter, compiled: adapter.compileLevel(lv), settings, length: SAMPLE_LENGTH });          // game defaults + ad preset + overrides: the Publish dialog's function
    return exportOne({ level: lv, settings: xs, ad: effectiveAd(adForLength({}, SAMPLE_LENGTH)), network, bank, runtimeJs: rt.code, options: { ...options, name } });
  };
  const applyLevers = (ids, levers) => {
    const settings = {}, options = {};
    for (const id of ids) {
      const l = levers.find((x) => x.id === id);
      if (!l || !l.apply) continue;
      Object.assign(options, l.apply.options || {});
      if (l.apply.settings) { const [k, v] = l.apply.settings; const [a, b] = k.split('.'); settings[a] = { ...(settings[a] || {}), [b]: v }; }
    }
    return { settings, options };
  };
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  let failed = 0;
  const bad = (m) => { failed++; lineOf(false, m); };
  const codes = (row) => [...new Set([...(row.report?.warnings || []), ...(row.report?.info || [])].map((f) => f.code))].sort();

  // 1. generic playables, one file per chosen stage
  const generic = [];
  for (const st of stages) {
    const name = `stage_${String(st).padStart(2, '0')}_generic`;
    const row = await run(st, 'generic', { name });
    if (row.error || !row.bytes || !row.ok) { bad(`stage ${st} generic: ${row.error || 'report not ok'}`); generic.push({ stage: st, file: name + '.html', ok: false }); continue; }
    fs.writeFileSync(path.join(dir, row.file), row.bytes);
    generic.push({ stage: st, file: row.file, bytes: row.bytes.length, limit: row.limit, ok: true, codes: codes(row) });
    out(`ok   ${row.file.padEnd(28)} ${String(row.bytes.length).padStart(9)} B  (${MB(row.bytes.length)} MB of ${MB(row.limit)} MB)`);
  }

  // 2. determinism of the exporter (AC3): stage 1 generic twice, same name, same bytes
  const nm = 'stage_01_generic';
  const r1 = await run(1, 'generic', { name: nm }), r2 = await run(1, 'generic', { name: nm });
  const same = !!r1.bytes && !!r2.bytes && Buffer.compare(Buffer.from(r1.bytes), Buffer.from(r2.bytes)) === 0;
  lineOf(same, `exporter determinism: stage 1 generic exported twice is ${same ? 'byte-identical' : 'DIFFERENT'} (sha256 ${r1.bytes ? sha256(Buffer.from(r1.bytes)).slice(0, 16) : '-'}...)`);
  if (!same) failed++;

  // 3. stage 1 on every network profile, exported the way the Publish dialog does it: the exporter's own size loop (options.fit = 'auto', feature 021) pulls
  //    base85, lite textures, lite BGM, music off - only while the file is over its limit - and reports what it pulled in report.levers; `compressRuntime` is manual
  const auto = (r) => (r && r.report && r.report.levers && Array.isArray(r.report.levers.applied) ? r.report.levers.applied.map((x) => x.id) : []);
  const nets = [], zipFiles = new Map();
  for (const n of listNetworks()) {
    const name = `template-project_stage01`;
    let row = await run(1, n.id, { name });
    let levers = auto(row), variant = levers.length ? levers.join(' + ') : 'defaults';
    if (!row.error && row.limit && row.measured > row.limit) {
      // every automatic lever is used and the file is still over: the manual last resort (compressed runtime, an unconfirmed lever)
      const row2 = await run(1, n.id, { name, options: { compressRuntime: true } });
      const lv2 = [...auto(row2), 'compress'];
      if (!row2.error && row2.ok && row2.measured <= row2.limit) { row = row2; levers = lv2; variant = lv2.join(' + '); }
      else { nets.push({ id: n.id, ok: false, over: true, measured: row.measured, limit: row.limit, levers: lv2, retried: row2.error || row2.measured }); bad(`${n.id}: over ${MB(row.limit)} MB (${MB(row.measured)} MB) and the levers ${lv2.join('+')} do not fit it (${row2.error || MB(row2.measured) + ' MB'})`); continue; }
    }
    if (row.error || !row.bytes || !row.ok) { nets.push({ id: n.id, ok: false, error: row.error || 'report not ok' }); bad(`${n.id}: ${row.error || 'report not ok'}`); continue; }
    zipFiles.set(`${n.id}/${row.file}`, row.bytes);
    const prof = getNetwork(n.id);
    nets.push({ id: n.id, ok: true, file: row.file, measured: row.measured, limit: row.limit, basis: row.basis, confidence: prof.confidence, variant, levers, codes: codes(row), fileBytes: row.bytes.length });
    out(`ok   ${n.id.padEnd(14)} ${row.file.padEnd(34)} ${formatBytes(row.measured).padStart(9)} / ${row.limit ? formatBytes(row.limit) : '-'}  ${variant === 'defaults' ? '' : 'levers: ' + variant}`);
  }

  // 4. facebook_html: what each lever buys (stage 1), measured with the exporter's size loop OFF so that a row is exactly the levers it names
  const fbRows = [];
  {
    const name = 'template-project_stage01', off = { fit: 'off' };
    const first = await run(1, 'facebook_html', { name, options: off });
    const lv = first.report ? sizeLevers(first.report, { settings: {}, options: off }) : [];
    const has = (id) => lv.some((x) => x.id === id);
    const WORD = { encoding: 'base85 pack', textures: 'lite textures', audio: 'lite BGM', bgm: 'music off', compress: 'compressed runtime (unconfirmed by any network)' };
    const plans = [[], ['encoding'], ['encoding', 'textures'], ['encoding', 'textures', 'audio'], ['encoding', 'textures', 'bgm'], ['encoding', 'textures', 'bgm', 'compress']]
      .map((ids) => ids.filter(has))
      .filter((ids, i, a) => i === 0 || ids.join() !== a[i - 1].join());                 // a lever the stage cannot use is dropped, not repeated
    for (const ids of plans) {
      const ap = applyLevers(ids, lv);
      const row = ids.length ? await run(1, 'facebook_html', { name, settings: ap.settings, options: { ...ap.options, ...off } }) : first;
      fbRows.push({ label: ids.length ? `+ ${ids.map((id) => WORD[id]).join(' + ')}` : 'defaults (size loop off)', ids, measured: row.measured, limit: row.limit, ok: !row.error && row.ok, error: row.error || null });
    }
  }

  // 5. networks_stage1.zip (+ a README without dates), split in two parts if it would pass the bridge limit
  const sizesBody = sizesMarkdown({ generic, nets, fbRows, stages, formatBytes, adTable });
  const readmeTxt = [
    'Template Project - stage 1 exported for the 15 network profiles (real exporter, real game).',
    '', ...nets.map((x) => `${x.id.padEnd(14)} ${x.ok ? `${x.file}  ${formatBytes(x.measured)} of ${x.limit ? formatBytes(x.limit) : '-'} (${x.basis})${x.variant !== 'defaults' ? '  levers: ' + x.variant : ''}` : 'NOT EXPORTED'}`),
    '', 'Every folder holds the file to upload to that network. Only MOCKS of the networks were tested: use the network\'s own preview tool before a campaign (README.md, docs/PUBLISH.md section 6).',
    'The iOS store link in these files is a placeholder; replace it in the Ad tab of the studio and export again.', '',
  ].join('\n');
  const entries = new Map(zipFiles);
  entries.set('README.txt', Buffer.from(readmeTxt)); entries.set('SIZES.md', Buffer.from(sizesBody));
  let netZip = deterministicZip(entries), parts = 1;
  if (netZip.length > LIMITS.zipPart) {
    const names = [...zipFiles.keys()].sort(cmp), half = Math.ceil(names.length / 2);
    const mk = (list, extra) => deterministicZip(new Map([...list.map((k) => [k, zipFiles.get(k)]), ['README.txt', Buffer.from(readmeTxt)], ['SIZES.md', Buffer.from(sizesBody)], ...extra]));
    const a = mk(names.slice(0, half), []), b = mk(names.slice(half), []);
    fs.writeFileSync(path.join(dir, 'networks_stage1.zip'), a); fs.writeFileSync(path.join(dir, 'networks_stage1_part2.zip'), b);
    parts = 2; netZip = a;
    out(`networks_stage1 split in two zips (${fmt(a.length)} + ${fmt(b.length)}) because one zip would be ${fmt(deterministicZip(entries).length)} > ${fmt(LIMITS.zipPart)}`);
  } else fs.writeFileSync(path.join(dir, 'networks_stage1.zip'), netZip);
  fs.writeFileSync(path.join(dir, 'SIZES.md'), `${sizesBody.replace('\n', `\n\nGenerated by \`node tools/release.mjs samples\` on ${(process.env.SOURCE_DATE_EPOCH ? new Date(+process.env.SOURCE_DATE_EPOCH * 1000) : new Date()).toISOString().slice(0, 10)}.\n`)}`);

  // 6. limits: total <= 60 MB, every file <= 20 MB
  const all = listDir(dir).map((p) => ({ p, size: fs.statSync(path.join(dir, p)).size }));
  const total = all.reduce((n, f) => n + f.size, 0), biggest = all.reduce((m, f) => Math.max(m, f.size), 0);
  lineOf(total <= LIMITS.samples, `samples total ${fmt(total)} in ${all.length} files (limit ${fmt(LIMITS.samples)})`);
  lineOf(biggest <= LIMITS.file, `largest sample file ${fmt(biggest)} (limit ${fmt(LIMITS.file)})`);
  if (total > LIMITS.samples || biggest > LIMITS.file) failed++;
  record('samples', { stages, generic, nets, fbRows, adTable, determinism: same, total, biggest, parts, failed, ms: Date.now() - t0 });
  out(`samples: ${failed ? failed + ' problem(s)' : 'all ok'}  (${secs(Date.now() - t0)})`);
  return failed ? 1 : 0;
}

function sizesMarkdown({ generic, nets, fbRows, stages, formatBytes, adTable }) {
  const L = [];
  L.push('# Template Project - sample sizes', '');
  L.push('## Stage 1 on the 15 network profiles (`networks_stage1.zip`)', '');
  L.push('| network | file | size | limit | basis | % of limit | confidence | levers applied | findings |', '|---|---|---:|---:|---|---:|---|---|---|');
  for (const n of nets) {
    if (!n.ok) { L.push(`| ${n.id} | NOT EXPORTED | - | ${n.limit ? formatBytes(n.limit) : '-'} | - | - | - | ${n.levers && n.levers.length ? n.levers.join(' + ') : '-'} | ${n.error || 'over the limit even with the levers'} |`); continue; }
    L.push(`| ${n.id} | ${n.file} | ${formatBytes(n.measured)} | ${n.limit ? formatBytes(n.limit) : '-'} | ${n.basis} | ${n.limit ? Math.round((n.measured / n.limit) * 100) + '%' : '-'} | ${n.confidence} | ${n.variant === 'defaults' ? 'none' : n.variant} | ${n.codes.join(', ') || '-'} |`);
  }
  L.push('', '## facebook_html (Meta single HTML, limit 2 MB): what each lever buys, stage 1', '');
  L.push('| variant | size | limit | fits |', '|---|---:|---:|---|');
  for (const r of fbRows) L.push(`| ${r.label} | ${r.error ? '-' : formatBytes(r.measured)} | ${r.limit ? formatBytes(r.limit) : '-'} | ${r.error ? 'error: ' + r.error : r.ok && r.measured <= r.limit ? 'yes' : 'NO'} |`);
  L.push('', 'Each row adds the levers it names to the row above (the exporter\'s size loop is switched off for this table, `options.fit = off`). By default the size loop pulls base85, lite textures, lite BGM and music off, in that order, only while the file is over its limit and stops at the first fit: the sample `facebook_html/...` in the zip is what it produced (levers column of the first table). The compressed runtime is never pulled by itself: it is an unconfirmed last resort, some validators dislike a script that unpacks code (docs/PUBLISH.md section 5). Other stages: docs/PUBLISH.md and `node tools/size_all_stages.mjs`.');
  L.push('', `## Generic playables, ${generic.length} stages (one HTML file each, double-click to play)`, '');
  L.push('| stage | file | size | limit | status |', '|---:|---|---:|---:|---|');
  for (const g of generic) L.push(`| ${g.stage} | ${g.file} | ${g.ok ? formatBytes(g.bytes) : '-'} | ${g.limit ? formatBytes(g.limit) : '-'} | ${g.ok ? 'ok' + (g.codes.length ? ' (' + g.codes.join(', ') + ')' : '') : 'NOT EXPORTED'} |`);
  L.push('', '## Notes (honest)', '', ...NOTES_EN.map((s) => `- ${s}`), `- Ad length preset of every sample: ${SAMPLE_LENGTH} s (the Publish dialog's default), source: ${adTable}. Every sample also has the time cap ad.endCardAfterSeconds = ${SAMPLE_LENGTH}: the end card ("TIME'S UP!") appears after ${SAMPLE_LENGTH} s of play when the stage is not complete (docs/AD_PACING.md section 11).`, '');
  void stages;
  return L.join('\n');
}

/* ---- manifest -------------------------------------------------------------------------------------------------------------------------------------- */

export async function cmdManifest(o = {}) {
  const rel = relDir(o);
  if (!fs.existsSync(rel)) { lineOf(false, 'manifest: no release/ folder'); return 1; }
  const htmlFile = path.join(rel, 'TemplateProject.html');
  const htmlHash = fs.existsSync(htmlFile) ? sha256(fs.readFileSync(htmlFile)) : null;
  const verification = {};
  for (const k of ['build', 'proof', 'samples', 'source']) {
    const r = readJson(path.join(SCRATCH, `${k}.json`));
    if (!r) { verification[k] = { run: false }; continue; }
    const stale = (k === 'build' || k === 'proof') && htmlHash && r.sha256 && r.sha256 !== htmlHash;
    verification[k] = stale ? { run: true, stale: true, note: 'the recorded run concerns another build than release/TemplateProject.html' } : { run: true, ...pick(r, k) };
  }
  const date = process.env.SOURCE_DATE_EPOCH ? new Date(+process.env.SOURCE_DATE_EPOCH * 1000).toISOString() : new Date().toISOString();
  const notes = [
    'Network profiles were verified against mocks only (tiers 1-3); acceptance by a real network is not proven (README.md, docs/PUBLISH.md).',
    'Edited stages live in the studio project format and are NOT written back into the Unity project.',
    'Zips contain no timestamps (fixed DOS time 2000-01-01); only this manifest and samples/SIZES.md carry the date.',
  ];
  // generated data that depends on the sim and was not regenerated travels with the release as an OPEN note (the tree check warns about the same)
  const open = generatedDataStatus(ROOT);
  for (const w of open) { notes.push(`OPEN: ${w.path} - ${w.why}`); out(`warn generated-data: ${w.path} - ${w.why}`); }
  const m = manifestFor(rel, { date, tools: toolVersions(), verification, notes });
  atomicWrite(path.join(rel, 'MANIFEST.json'), manifestText(m));
  const bad = m.missing.length > 0;
  lineOf(!bad, `manifest: ${m.totals.files} files, ${fmt(m.totals.bytes)}${bad ? `; MISSING: ${m.missing.join(', ')}` : ''} -> ${path.relative(ROOT, path.join(rel, 'MANIFEST.json'))}`);
  const tooBig = m.files.filter((f) => f.bytes > LIMITS.file);
  for (const f of tooBig) lineOf(false, `${f.file} is ${fmt(f.bytes)} > ${fmt(LIMITS.file)} (bridge limit)`);
  return bad || tooBig.length ? 1 : 0;
}
function pick(r, k) {
  if (k === 'build') return { equal: r.equal, bytes: r.bytes, sha256: r.sha256, limit: r.limit };
  if (k === 'proof') return { ok: r.ok, mode: r.mode, npmCi: r.npmCi, sha256: r.sha256, sha256Rebuilt: r.sha256Rebuilt };
  if (k === 'samples') return { stages: r.stages, exporterDeterministic: r.determinism, total: r.total, biggest: r.biggest, problems: r.failed, adLengthPreset: r.adTable };
  return { equal: r.equal, files: r.files, bytes: r.bytes, sha256: r.sha256 };
}

/* ---- all --------------------------------------------------------------------------------------------------------------------------------------------- */

export async function cmdAll(o = {}) {
  const skip = new Set(o.skip || []);
  if (o.noInstall && !o.dist) o = { ...o, dist: path.join(SCRATCH, 'build_a', 'TemplateProject.html') };   // --no-install: stage and proof work on the file that was just built
  const steps = [
    ['check', () => cmdCheck({ strict: o.strict })],
    ['build', () => cmdBuild(o)],
    ['stage', () => cmdStage(o)],
    ['samples', () => cmdSamples(o)],
    ['source', () => cmdSource(o)],
    ['proof', () => cmdProof(o)],
    ['manifest', () => cmdManifest(o)],
  ];
  const t0 = Date.now(), times = [];
  let code = 0;
  for (const [name, fn] of steps) {
    if (skip.has(name)) { out(`--- ${name}: skipped`); times.push([name, 'skipped']); continue; }
    out(`--- ${name}`);
    const t = Date.now();
    let c = 1;
    try { c = await fn(); } catch (e) { lineOf(false, `${name} threw: ${e && e.stack || e}`); }
    times.push([name, `${c === 0 ? 'ok' : 'FAILED'} ${secs(Date.now() - t)}`]);
    if (c !== 0) { code = 1; break; }
  }
  out('\nrelease summary:');
  for (const [n, s] of times) out(`  ${n.padEnd(10)} ${s}`);
  out(code === 0 ? `release ready in ${path.relative(process.cwd(), relDir(o)) || '.'} (${secs(Date.now() - t0)} in total)` : 'release NOT ready: fix the first FAILED step and run it again');
  return code;
}

/* ------------------------------------------------------------------------------------------------------------------------ CLI */

const HELP = `usage: node tools/release.mjs <check|build|samples|source|proof|stage|manifest|all> [options]
  check    [--strict] [--json]     the tree that would ship; exit 1 on a violation (--strict: incomplete specs / board mismatches too)
  build    [--no-install]          production build twice, sha256 equal, size <= 8 MB; installs dist/TemplateProject.html
  samples  [--stages 1,5,10,...]   generic playables + stage 1 on 15 networks + samples/SIZES.md
  source                           deterministic source zip (built twice)
  proof    [--reuse-node-modules] [--keep] [--dist file]   clean-directory rebuild from the source zip, sha256 compare with dist/TemplateProject.html (or --dist)
  stage                            copy the html, README.md, docs/ into release/
  manifest                         release/MANIFEST.json
  all      [--strict] [--reuse-node-modules] [--no-install] [--skip proof,samples]   (--no-install: never touches dist/, works on scratch/release/build_a)
  --out <dir>   release directory (default: release/)`;

async function main(argv) {
  const cmd = argv[0];
  const flag = (k) => argv.includes(k);
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined; };
  const o = {
    strict: flag('--strict'), json: flag('--json'), noInstall: flag('--no-install'), reuseNodeModules: flag('--reuse-node-modules'), keep: flag('--keep'),
    out: val('--out'), dist: val('--dist'), stages: val('--stages') ? val('--stages').split(',').map(Number).filter((n) => n >= 1) : null, skip: val('--skip') ? val('--skip').split(',') : [],
  };
  const table = { check: cmdCheck, build: cmdBuild, samples: cmdSamples, source: cmdSource, proof: cmdProof, stage: cmdStage, manifest: cmdManifest, all: cmdAll };
  if (!table[cmd]) { out(HELP); return cmd ? 2 : 0; }
  return table[cmd](o);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => process.exit(c || 0), (e) => { console.error(e && e.stack || e); process.exit(1); });
}
