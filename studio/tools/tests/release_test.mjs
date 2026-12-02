// test_all: timeout=120
// node tools/tests/release_test.mjs : feature 012 (specs/012-qa-release): the file lists, the exclude rules, deterministic zip bytes and the manifest schema of tools/release.mjs,
// plus the hygiene of the manual (README.md images exist, no unfilled placeholder). Light: no build, no browser, no network (the real steps are `node tools/release.mjs all`).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { unzipSync } from 'fflate';
import {
  ROOT, LIMITS, SHIP_DIRS, SHIP_FILES, TOP_IGNORED, SKIP_PATHS, FORBIDDEN, REQUIRED, SAMPLE_STAGES, sha256,
  scanShip, checkTree, generatedDataStatus, specsStatus, boardStatus, deterministicZip, buildSourceZip, zipFacts, manifestFor, manifestText, treeFingerprint,
} from '../release.mjs';

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) n++; else { console.log('FAIL ' + m); process.exitCode = 1; } };
const put = (root, rel, data = 'x') => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return f; };
const kinds = (r) => r.violations.map((v) => v.kind);
const has = (r, kind, p) => r.violations.some((v) => v.kind === kind && (p === undefined || v.path === p));
const tmps = [];
const mkroot = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-release-test-')); tmps.push(d); return d; };
/** a minimal repo layout: every shipped directory and file exists */
function layout(root) {
  for (const d of SHIP_DIRS) put(root, `${d}/keep.txt`, d);
  for (const f of SHIP_FILES) put(root, f, f);
  return root;
}

try {
  /* ---- 1. constants -------------------------------------------------------------------------------------------------------------- */
  ok(LIMITS.tool === 8_000_000 && LIMITS.file === 20_000_000 && LIMITS.samples === 60_000_000, 'limits: tool 8 MB, file 20 MB, samples 60 MB');
  ok(SAMPLE_STAGES.length >= 1 && SAMPLE_STAGES.length <= 10 && SAMPLE_STAGES.every((s) => Number.isInteger(s) && s >= 1) && new Set(SAMPLE_STAGES).size === SAMPLE_STAGES.length, 'up to ten distinct sample stages, taken from data/levels');
  ok(SAMPLE_STAGES.every((id) => fs.existsSync(path.join(ROOT, 'data', 'levels', `${id}.json`))), 'every sample stage exists in data/levels');
  ok(['TemplateProject.html', 'README.md', 'docs/README.md', 'samples/SIZES.md', 'samples/networks_stage1.zip', 'source/TemplateProject_source.zip'].every((f) => REQUIRED.includes(f)), 'REQUIRED lists the six products of the release');
  ok(SHIP_DIRS.join() === 'build,data,docs,pipeline,specs,src,tools' && SHIP_FILES.includes('package-lock.json') && SHIP_FILES.includes('README.md') && SHIP_FILES.includes('NOTES.md') && SHIP_FILES.includes('studio.config.json'), 'ship list: build data docs pipeline specs src tools + package.json package-lock.json README.md NOTES.md');
  ok(['node_modules', 'dist', 'scratch', 'release'].every((d) => TOP_IGNORED.includes(d)), 'top-level node_modules dist scratch release are never shipped');
  ok(SKIP_PATHS.some((r) => r.test('docs/briefs/D1.md')) && !SKIP_PATHS.some((r) => r.test('docs/README.md')), 'docs/briefs/ is skipped, the rest of docs/ is not');
  const secretNames = ['a/b/x.jks', 'x.keystore', 'app/google-services.json', 'ios/GoogleService-Info.plist', '.env', 'a/.env.local', 'k/id_rsa', 'z.pem', 'a.log', 'a/b~', 'a/.DS_Store', 'Thumbs.db'];
  ok(secretNames.every((p) => FORBIDDEN.some(([r]) => r.test(p))), 'FORBIDDEN catches keystores, firebase configs, env files, keys, logs, backups, OS metadata');
  ok(!['src/app/main.jsx', 'data/levels/1.json', 'docs/PUBLISH.md', 'tools/release.mjs', 'package-lock.json', 'src/environment.js'].some((p) => FORBIDDEN.some(([r]) => r.test(p))), 'FORBIDDEN does not catch ordinary files (an "env" in a word is fine)');

  /* ---- 2. the real tree ---------------------------------------------------------------------------------------------------------- */
  const real = scanShip(ROOT);
  ok(real.violations.length === 0, `the real tree has no violation (${real.violations.slice(0, 3).map((v) => `${v.kind} ${v.path}`).join('; ')})`);
  const paths = real.files.map((f) => f.path);
  ok(paths.length > 80, `the real tree lists its files (${paths.length})`);
  ok(paths.every((p) => SHIP_DIRS.some((d) => p.startsWith(d + '/')) || SHIP_FILES.includes(p)), 'every listed file is inside the layout');
  ok(!paths.some((p) => /^(scratch|dist|node_modules|release)\//.test(p) || /(^|\/)node_modules\//.test(p) || p.startsWith('docs/briefs/')), 'no scratch, dist, node_modules, release, docs/briefs in the list');
  ok(['README.md', 'NOTES.md', 'package.json', 'package-lock.json', 'tools/release.mjs', 'build/build.mjs', 'src/export/networks.js', 'data/levels/1.json', 'specs/001-core-extract/spec.md'].every((p) => paths.includes(p)), 'the key files are in the list');
  ok(paths.join('\n') === paths.slice().sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join('\n'), 'the list is sorted (byte order)');
  ok(real.files.every((f) => f.size <= LIMITS.file), 'no shipped file is over 20 MB');
  const chk = checkTree(ROOT);
  ok(chk.ok && chk.specs.length >= 1, `checkTree ok over ${chk.specs.length} spec folders`);
  ok(specsStatus(ROOT).filter((s) => ['001'].includes(s.id)).every((s) => s.complete), 'feature 001 has spec / plan / tasks / converge');
  ok(boardStatus(ROOT).length >= 1, `the board of specs/README.md has rows (${boardStatus(ROOT).length})`);
  const cli = spawnSync(process.execPath, [path.join(ROOT, 'tools/release.mjs'), 'check', '--json'], { encoding: 'utf8' });
  let cj = null; try { cj = JSON.parse(cli.stdout); } catch { /* reported below */ }
  ok(cli.status === 0 && cj && cj.ok === true && cj.files > 100, 'CLI: check --json exits 0 with ok true');
  const usage = spawnSync(process.execPath, [path.join(ROOT, 'tools/release.mjs')], { encoding: 'utf8' });
  ok(usage.status === 0 && /usage: node tools\/release\.mjs/.test(usage.stdout), 'CLI without arguments prints the usage');
  ok(spawnSync(process.execPath, [path.join(ROOT, 'tools/release.mjs'), 'nope'], { encoding: 'utf8' }).status === 2, 'CLI: an unknown command exits 2');

  /* ---- 3. exclude rules on a synthetic tree -------------------------------------------------------------------------------------- */
  const t1 = layout(mkroot());
  put(t1, 'src/a.js'); put(t1, 'data/x.json'); put(t1, 'tools/t.mjs');
  put(t1, 'docs/briefs/b.md'); put(t1, 'tools/test_runtime/bundle.js', 'generated'); put(t1, 'node_modules/m/i.js'); put(t1, 'src/node_modules/n/i.js'); put(t1, 'tools/.cache/c.bin');
  put(t1, 'scratch/s.txt'); put(t1, 'dist/d.html'); put(t1, 'release/r.txt');
  put(t1, '.git', 'gitdir: ../.git/modules/x');   // a submodule checkout has a top-level .git file: VCS, not a violation
  const r1 = scanShip(t1);
  const p1 = r1.files.map((f) => f.path);
  ok(r1.violations.length === 0, `a clean synthetic tree has no violation (${kinds(r1).join()})`);
  ok(['src/a.js', 'data/x.json', 'tools/t.mjs', 'package.json', 'README.md'].every((p) => p1.includes(p)), 'allowed files are listed');
  ok(!p1.some((p) => p.startsWith('docs/briefs/') || p === 'tools/test_runtime/bundle.js' || /node_modules|\.cache|^scratch|^dist|^release/.test(p)), 'briefs, the generated test bundle, node_modules, .cache, scratch, dist, release are not listed');
  ok(r1.skipped.includes('docs/briefs/b.md') && r1.skipped.includes('tools/test_runtime/bundle.js'), 'the skipped by-design files are reported as skipped');
  ok(r1.ignored.includes('node_modules') && r1.ignored.includes('scratch') && r1.ignored.includes('dist') && r1.ignored.includes('release'), 'the ignored top-level directories are reported');

  const t2 = layout(mkroot());
  put(t2, 'src/key.jks'); put(t2, 'data/google-services.json'); put(t2, 'tools/ios/GoogleService-Info.plist'); put(t2, '.env'); put(t2, 'docs/run.log'); put(t2, 'stray/file.txt'); put(t2, 'big.bin', 'x'); put(t2, 'src/huge.bin', Buffer.alloc(3000));
  put(t2, 'src/bad.');   // trailing dot: not a Windows name
  const r2 = scanShip(t2, { limit: 2000 });
  ok(has(r2, 'forbidden', 'src/key.jks') && has(r2, 'forbidden', 'data/google-services.json') && has(r2, 'forbidden', 'tools/ios/GoogleService-Info.plist') && has(r2, 'forbidden', 'docs/run.log'), 'keystore, firebase configs and logs inside the layout are violations');
  ok(has(r2, 'outside-layout', '.env') && has(r2, 'outside-layout', 'stray') && has(r2, 'outside-layout', 'big.bin'), 'top-level strays (.env, stray/, big.bin) are violations');
  ok(has(r2, 'too-big', 'src/huge.bin'), 'a file over the limit is a violation (limit lowered to 2000 B)');
  ok(has(r2, 'bad-name', 'src/bad.'), 'a name with a trailing dot is a violation');
  let linkMade = false;
  try { fs.symlinkSync(path.join(t2, 'src', 'keep.txt'), path.join(t2, 'src', 'link.txt')); linkMade = true; } catch { /* no symlinks here */ }
  if (linkMade) ok(has(scanShip(t2), 'symlink', 'src/link.txt'), 'a symbolic link is a violation');
  put(t2, 'src/Case.js'); put(t2, 'src/case.js');
  if (fs.readdirSync(path.join(t2, 'src')).filter((f) => f.toLowerCase() === 'case.js').length === 2) ok(has(scanShip(t2), 'case-collision'), 'names that differ only by case are a violation');
  let threw = false;
  try { buildSourceZip(t2); } catch (e) { threw = /violation/.test(String(e.message)); }
  ok(threw, 'the source zip refuses a tree with violations');
  const t3 = mkroot();
  put(t3, 'src/a.js');
  const r3 = scanShip(t3);
  ok(has(r3, 'missing', 'data') && has(r3, 'missing', 'package.json'), 'a missing directory or file of the layout is a violation');

  /* ---- 4. deterministic zip bytes ------------------------------------------------------------------------------------------------ */
  const files = new Map([['b/two.txt', Buffer.from('two two two two')], ['a/one.json', Buffer.from('{"one":1}')], ['c.png', Buffer.from([137, 80, 78, 71, 1, 2, 3])], ['a/z.html', Buffer.from('<html>' + 'x'.repeat(2000) + '</html>')]]);
  const z1 = deterministicZip(files), z2 = deterministicZip(files);
  ok(Buffer.compare(Buffer.from(z1), Buffer.from(z2)) === 0, 'deterministicZip: same input, same bytes');
  const shuffled = new Map([...files].reverse());
  ok(Buffer.compare(Buffer.from(z1), Buffer.from(deterministicZip(shuffled))) === 0, 'deterministicZip: insertion order does not matter');
  const facts = zipFacts(z1);
  ok(facts.map((f) => f.name).join() === 'a/one.json,a/z.html,b/two.txt,c.png', `entry names are sorted (${facts.map((f) => f.name).join()})`);
  ok(facts.every((f) => f.time === 0 && f.date === (((2000 - 1980) << 9) | (1 << 5) | 1)), 'every entry carries the fixed DOS time 2000-01-01 00:00:00');
  ok(facts.every((f) => f.extra === 0 && f.comment === 0), 'no extra fields, no comments');
  const back = unzipSync(new Uint8Array(z1));
  ok(Object.keys(back).length === 4 && [...files].every(([k, v]) => Buffer.compare(Buffer.from(back[k]), v) === 0), 'the zip round-trips (fflate unzip)');
  // the same source tree zipped twice, with the mtimes of the files changed in between
  const t4 = layout(mkroot());
  put(t4, 'src/a.js', 'console.log(1)'); put(t4, 'data/d.json', '{"d":1}'); put(t4, 'specs/s.md', '# s');
  const s1 = buildSourceZip(t4);
  const old = new Date('2001-02-03T04:05:06Z');
  for (const f of scanShip(t4).files) fs.utimesSync(path.join(t4, f.path), old, old);
  const s2 = buildSourceZip(t4);
  ok(s1.sha256 === s2.sha256 && Buffer.compare(Buffer.from(s1.zip), Buffer.from(s2.zip)) === 0, 'source zip: identical bytes twice, whatever the file mtimes');
  ok(s1.count === scanShip(t4).files.length && s1.sha256 === sha256(Buffer.from(s1.zip)), 'source zip: entry count and sha256 are consistent');
  const names = Object.keys(unzipSync(new Uint8Array(s1.zip)));
  ok(names.includes('src/a.js') && names.includes('package-lock.json') && !names.some((p) => /^(scratch|dist|node_modules|release)\//.test(p)), 'source zip holds the layout and nothing else');
  put(t4, 'src/a.js', 'console.log(2)');
  ok(buildSourceZip(t4).sha256 !== s1.sha256, 'source zip: a changed file changes the zip');

  /* ---- 5. the fingerprint of the tree -------------------------------------------------------------------------------------------- */
  const f0 = treeFingerprint(t4);
  ok(f0 === treeFingerprint(t4) && /^[0-9a-f]{16}$/.test(f0), 'treeFingerprint is stable and 16 hex characters');
  put(t4, 'src/new.js', 'new');
  const f1 = treeFingerprint(t4);
  ok(f1 !== f0, 'treeFingerprint changes when a file is added');
  fs.utimesSync(path.join(t4, 'src/new.js'), new Date('2010-01-01T00:00:00Z'), new Date('2010-01-01T00:00:00Z'));
  ok(treeFingerprint(t4) !== f1, 'treeFingerprint changes when an mtime changes');

  /* ---- 5b. generated data that depends on the sim (placeholders and stale files are warnings) ------------------------------------------ */
  const g1 = mkroot();
  put(g1, 'src/shared/sim/index.mjs', '//');
  fs.utimesSync(path.join(g1, 'src/shared/sim/index.mjs'), new Date('2026-10-05T09:00:00Z'), new Date('2026-10-05T09:00:00Z'));
  ok(generatedDataStatus(g1).length === 0, 'generatedDataStatus: derived data is optional, a game without it gets no warning');
  put(g1, 'data/adpreset.json', JSON.stringify({ schema: 'sc-adpreset-1', placeholder: true, stages: [] }));
  ok(generatedDataStatus(g1).some((w) => w.path === 'data/adpreset.json' && /placeholder/.test(w.why)), 'generatedDataStatus: a placeholder ad table is reported with the command');
  put(g1, 'data/adpreset.json', JSON.stringify({ schema: 'sc-adpreset-1', generated: '2026-10-05T08:00:00Z', stages: [{ stage: 1 }] }));
  ok(generatedDataStatus(g1).some((w) => w.path === 'data/adpreset.json' && /older than/.test(w.why)), 'generatedDataStatus: an ad table older than the sim sources is reported');
  put(g1, 'data/adpreset.json', JSON.stringify({ schema: 'sc-adpreset-1', generated: '2026-10-05T10:00:00Z', stages: [{ stage: 1 }] }));
  put(g1, 'data/analysis/corpus.json', JSON.stringify({ provisional: true, generated: '2026-10-05T10:00:00Z' }));
  const gd = generatedDataStatus(g1);
  ok(!gd.some((w) => w.path === 'data/adpreset.json') && gd.some((w) => w.path === 'data/analysis/corpus.json' && /provisional/.test(w.why)), 'generatedDataStatus: a fresh table is fine, a provisional corpus is reported');
  put(g1, 'data/analysis/corpus.json', JSON.stringify({ generated: '2026-10-05T10:00:00Z' }));
  ok(generatedDataStatus(g1).length === 0, 'generatedDataStatus: fresh table and corpus give no warning');
  const gw = (strict) => { const r = layout(mkroot()); put(r, 'src/shared/sim/index.mjs', '//'); put(r, 'data/adpreset.json', JSON.stringify({ placeholder: true, stages: [] })); return checkTree(r, strict ? { strict: true } : {}); };
  const cw = gw(false);
  ok(cw.warnings.some((w) => w.kind === 'generated-data') && !cw.violations.some((v) => v.kind === 'generated-data'), 'checkTree: generated-data findings are warnings, not violations');
  ok(gw(true).violations.some((v) => v.kind === 'strict:generated-data'), 'checkTree --strict: generated-data findings become violations');

  /* ---- 6. manifest schema -------------------------------------------------------------------------------------------------------- */
  const rel = mkroot();
  put(rel, 'TemplateProject.html', '<html>tool</html>'); put(rel, 'README.md', '# r'); put(rel, 'docs/README.md', '# d'); put(rel, 'docs/img/a.png', 'png'); put(rel, 'samples/SIZES.md', '# sizes');
  fs.mkdirSync(path.join(rel, 'source'), { recursive: true });
  fs.writeFileSync(path.join(rel, 'samples/networks_stage1.zip'), deterministicZip(files));
  fs.writeFileSync(path.join(rel, 'source/TemplateProject_source.zip'), s1.zip);
  fs.writeFileSync(path.join(rel, 'MANIFEST.json'), '{"stale":true}');
  const m = manifestFor(rel, { date: '2026-10-05T00:00:00.000Z', tools: { node: 'v22' }, verification: { build: { equal: true } }, notes: ['n'] });
  ok(m.format === 1 && typeof m.name === 'string' && m.date === '2026-10-05T00:00:00.000Z' && m.tools.node === 'v22' && m.verification.build.equal === true && m.notes[0] === 'n', 'manifest: format, name, date, tools, verification, notes');
  ok(Array.isArray(m.missing) && m.missing.length === 0, `manifest: nothing missing when the six products exist (${m.missing.join()})`);
  ok(m.files.length === 7 && !m.files.some((f) => f.file === 'MANIFEST.json'), 'manifest: lists every file except itself');
  ok(m.files.every((f) => typeof f.file === 'string' && Number.isInteger(f.bytes) && /^[0-9a-f]{64}$/.test(f.sha256)), 'manifest: each file has file, bytes, sha256 (64 hex)');
  ok(m.files.map((f) => f.file).join() === m.files.map((f) => f.file).sort().join(), 'manifest: files sorted');
  const html = m.files.find((f) => f.file === 'TemplateProject.html');
  ok(html && html.bytes === 17 && html.sha256 === sha256(Buffer.from('<html>tool</html>')), 'manifest: bytes and sha256 are those of the file');
  const zf = m.files.find((f) => f.file === 'samples/networks_stage1.zip');
  ok(zf && zf.entries === 4, 'manifest: a zip lists its entry count');
  ok(m.totals.files === 7 && m.totals.bytes === m.files.reduce((a, f) => a + f.bytes, 0) && m.totals.bySection.docs.files === 2 && m.totals.bySection['(top-level)'].files === 2, 'manifest: totals and sections add up');
  fs.rmSync(path.join(rel, 'samples/SIZES.md'));
  ok(manifestFor(rel).missing.join() === 'samples/SIZES.md', 'manifest: a missing product is reported');
  const text = manifestText(m);
  ok(text.endsWith('\n') && JSON.stringify(JSON.parse(text)) === JSON.stringify(m), 'manifestText is JSON with a final newline and round-trips');

  /* ---- 7. the manual and the docs ------------------------------------------------------------------------------------------------ */
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const heads = [...readme.matchAll(/^## (\d+)\. /gm)].map((x) => +x[1]);
  ok(heads.length >= 5 && heads.join() === heads.map((_, i) => i + 1).join(), `README has numbered sections 1..${heads.length} in order (${heads.join()})`);
  ok(new RegExp(`^## ${heads.length}\\. English summary`, 'm').test(readme), 'README ends with the English summary');
  ok(!/@[A-Z0-9_]+(:[a-z0-9_]+)?@/.test(readme), 'README has no unfilled @placeholder@');
  const imgs = [...new Set([...readme.matchAll(/\(docs\/img\/([A-Za-z0-9_.-]+\.png)\)/g)].map((x) => x[1]))];
  
  const missingImgs = imgs.filter((f) => !fs.existsSync(path.join(ROOT, 'docs/img', f)));
  ok(missingImgs.length === 0, `every screenshot of the README exists (${missingImgs.join()})`);
  const ui = (fs.existsSync(path.join(ROOT, 'docs/img')) ? fs.readdirSync(path.join(ROOT, 'docs/img')) : []).filter((f) => /^ui_.*\.png$/.test(f));
  const uiBytes = ui.map((f) => fs.statSync(path.join(ROOT, 'docs/img', f)).size);
  ok(uiBytes.every((b) => b < 200 * 1024), `each ui_*.png is under 200 KB (largest ${Math.max(0, ...uiBytes)} B)`);
  ok(uiBytes.reduce((a, b) => a + b, 0) < 3 * 1024 * 1024, `the ui_*.png set is under 3 MB (${uiBytes.reduce((a, b) => a + b, 0)} B)`);
  ok(ui.every((f) => imgs.includes(f)), `every ui_*.png is used by the README (${ui.filter((f) => !imgs.includes(f)).join()})`);
  const relDoc = fs.readFileSync(path.join(ROOT, 'docs/RELEASE.md'), 'utf8');
  ok(!/@[A-Z0-9_]+@/.test(relDoc), 'docs/RELEASE.md has no unfilled @placeholder@');
  const index = fs.existsSync(path.join(ROOT, 'docs/README.md')) ? fs.readFileSync(path.join(ROOT, 'docs/README.md'), 'utf8') : '';
  ok(index.length > 500, 'docs/README.md (the index) exists');
  const docs = fs.readdirSync(path.join(ROOT, 'docs')).filter((f) => /\.md$/.test(f) && f !== 'README.md');
  const unlisted = docs.filter((f) => !index.includes(f));
  if (unlisted.length) console.log(`WARN docs/README.md does not mention: ${unlisted.join(', ')}`);   // a warning only: a doc added after the index is not a release blocker
  ok(['PUBLISH.md', 'NETWORKS.md', 'NEW_GAME.md', 'RELEASE.md', 'EDITOR_CONTRACT.md'].every((f) => index.includes(f)), 'the index mentions the core docs');
} finally {
  for (const d of tmps) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* temp */ } }
}
console.log(`${process.exitCode ? 'FAIL' : 'PASS'} ${n}/${all} checks`);
