#!/usr/bin/env node
// One command for every green suite. Runs the suites one after another (the machine has 2 cores; browser suites would disturb each other), logs each one
// under scratch/logs/<name>.log and prints a table. Exit code 1 when any suite fails.
//   node tools/test_all.mjs [--fast] [--only a,b] [--skip a,b] [--list] [--no-build] [--jobs N]
//   --fast   skips the slow suites (export end to end, entry, anything declaring `slow`); everything else still runs (about 2 minutes)
//   a tools/tests/*_test.mjs file can declare `// test_all: timeout=240 browser slow` in its first lines (default timeout 90 s)
// Suites: the node suites of tools/tests/*_test.mjs are DISCOVERED (other features add theirs there and show up automatically); the rest is listed below.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] ? argv[i + 1].split(',') : null; };
const only = opt('only'), skip = opt('skip') || [];
const fast = argv.includes('--fast');
const LOGS = path.join(ROOT, 'scratch', 'logs');
fs.mkdirSync(LOGS, { recursive: true });

const node = (name, args, o = {}) => ({ name, cmd: process.execPath, args, timeout: 120, ...o });
const suites = [];
if (!argv.includes('--no-build')) suites.push(node('build-fast', ['build/build.mjs', '--fast', '--quiet', '--out', 'dist/dev.html'], { timeout: 120 }));
const testsDir = path.join(ROOT, 'tools', 'tests');
// a test file may declare its needs in its first lines:  // test_all: timeout=240 browser slow   (default: 90 s, node only, not slow)
const headerOf = (f) => {
  const m = /^\/\/\s*test_all:\s*(.+)$/m.exec(fs.readFileSync(path.join(testsDir, f), 'utf8').split('\n').slice(0, 12).join('\n'));
  const o = { timeout: 90 };
  for (const w of (m ? m[1].trim().split(/\s+/) : [])) { const t = /^timeout=(\d+)$/.exec(w); if (t) o.timeout = +t[1]; else if (w === 'browser' || w === 'slow') o[w] = true; }
  return o;
};
for (const f of fs.existsSync(testsDir) ? fs.readdirSync(testsDir).filter((x) => /_test\.mjs$/.test(x)).sort() : []) suites.push(node(f.replace(/_test\.mjs$/, ''), ['tools/tests/' + f], headerOf(f)));
suites.push(
  node('shell-dev', ['tools/studio_shell_test.mjs', 'dist/dev.html', 'scratch/shell'], { timeout: 150, browser: true }),
  node('studio-renderer', ['tools/studio_renderer_test.mjs', 'scratch/logs/studio_renderer'], { timeout: 150, browser: true }),
  node('webgl-smoke', ['tools/webgl-smoke.mjs'], { timeout: 60, browser: true }),
  node('publish-ui', ['tools/publish_ui_test.mjs'], { timeout: 300, browser: true }),        // A5: Publish studio (mock game build of the publish module only)
  node('slot-ui', ['tools/slot_ui_test.mjs'], { timeout: 90, browser: true }),                                       // <Slot> host component (registry slots, error boundary, removeOwner)
  node('profiler-ui', ['tools/profiler_ui_test.mjs', 'scratch/logs/profiler_ui'], { timeout: 240, browser: true }),               // Profiler module in Publish (mock game)
  node('ctatrack-ui', ['tools/ctatrack_ui_test.mjs', 'scratch/logs/ctatrack_ui'], { timeout: 240, browser: true }),               // CTA & Tracking panel + Ad tab edit the same settings
  node('layout-ui',['tools/layout_ui_test.mjs', 'scratch/logs/layout_ui'], { timeout: 240, browser: true }),                      // docking shell + UI mode (mock game, all modules)
  node('window-ui', ['tools/window_ui_test.mjs'], { timeout: 180, browser: true }),                                                         // a panel in its own OS window (popup)
  node('modellab-ui', ['tools/modellab_ui_test.mjs', 'scratch/logs/modellab'], { timeout: 150, browser: true }),     // Model Lab module (mock game: MSH1 codec)
  node('properties-ui', ['tools/properties_ui_test.mjs', 'scratch/logs/properties'], { timeout: 240, browser: true }),   // Properties module (mock game: camera + audioEvents hooks)
  node('assets-ui', ['tools/assets_ui_test.mjs', 'scratch/logs/assets'], { timeout: 240, browser: true }),               // Assets module (mock game): image / audio quality, settings.assetPrefs in the bank
  node('uiedit-ui', ['tools/uiedit_ui_test.mjs', 'scratch/logs/uiedit'], { timeout: 240, browser: true }),
  node('uiedit-u2', ['tools/uiedit_u2_test.mjs', 'dist/dev.html'], { timeout: 240, browser: true }),   // UI editor U2 on the real game (multi-select, align, snap, paste)         // UI editor module (mock game + GameAdapter.ui)
  node('uiedit-u3', ['tools/uiedit_u3_test.mjs', 'dist/dev.html'], { timeout: 240, browser: true }),   // UI editor U3: device picker, notch / safe area overlay, `safe` HUD elements
  node('scene-routes-ui', ['tools/scene_routes_ui_test.mjs', 'dist/dev.html'], { timeout: 240, browser: true }),   // zombie route waypoints in the Hierarchy / inspector (ADR 0007)
  node('optimize-ui', ['tools/optimize_ui_test.mjs', 'dist/dev.html'], { timeout: 300, browser: true }),
  node('playable-ui', ['tools/playable_ui_test.mjs', 'dist/dev.html'], { timeout: 240, browser: true }),   // KICHBAN level 2 in the studio: gun pose, end cards, preview values, image chooser (ADR 0008, UI editor U4)
  node('playtest-ui', ['tools/playtest_ui_test.mjs', 'scratch/logs/playtest'], { timeout: 240, browser: true }),     // Playtest module: popup, tab, tracking preview (mock game)
  node('scene-ui', ['tools/scene_ui_test.mjs', 'scratch/logs/scene_ui'], { timeout: 300, browser: true }),                // Scene Editor module (mock game: adapter.scene, renderer mode 'scene'): gizmos, hierarchy, camera link, keys
  node('ve-ui', ['tools/ve_ui_test.mjs', 'scratch/logs/ve_ui'], { timeout: 240, browser: true }),                          // Video editor module (mock game, faked capture): Hide UI, hand, local camera, Record, roles
  node('tour-ui', ['tools/tour_ui_test.mjs', 'scratch/logs/tour_ui'], { timeout: 180, browser: true }),                // Tour module: data-tour targets, steps from the registry, roles, first run
  node('autotest-ui', ['tools/autotest_ui_test.mjs', 'scratch/logs/autotest_ui'], { timeout: 240, browser: true }),      // Auto Test module (mock game: sim.setBot, adapter.autoTest): run, result table, Stop, roles, hidden without a bot
  node('schema-ui', ['tools/schema_ui_test.mjs', 'scratch/logs/schema_ui'], { timeout: 180, browser: true }),                // SchemaPanel (mock game registers an example panel): edits, reset, one undo step, roles
  node('ui-runtime', ['tools/ui_runtime_test.mjs', 'scratch/logs/ui_runtime'], { timeout: 180, browser: true }),     // UI document in the ad runtime (GenericPlayable)
  node('ui-safe', ['tools/ui_safe_test.mjs'], { timeout: 120, browser: true }),   // UI runtime: safe-area anchored elements (U3)
  node('networks-static', ['pipeline/networks/test_networks.mjs', '--export'], { timeout: 120 }),
  node('networks-adapters', ['pipeline/networks/test_adapters.mjs'], { timeout: 300, browser: true }),
  node('export-unit', ['pipeline/export/test_export.mjs', '--quick', '--no-browser'], { timeout: 120 }),
  node('perf-game', ['tools/perf_game.mjs', '--frames', '30'], { timeout: 120, browser: true }),
  node('regress-editor', ['tools/regress_render.mjs', 'editor', 'scratch/logs/regress_editor.json'], { timeout: 200, browser: true }),
  node('regress-game', ['tools/regress_render.mjs', 'game', 'scratch/logs/regress_game.json', '--game', 'mock'], { timeout: 200, browser: true }),
  node('networks-entry', ['pipeline/networks/test_entry.mjs'], { timeout: 300, browser: true, slow: true }),
  node('export-e2e', ['pipeline/export/test_export.mjs', '--quick', '--table', 'scratch/logs/export_sizes.md'], { timeout: 900, browser: true, slow: true }),
);
if (argv.includes('--list')) { for (const s of suites) console.log(`${s.name.padEnd(20)} ${s.args.join(' ')}${s.slow ? '  (slow)' : ''}`); process.exit(0); }

const selected = suites.filter((s) => (!only || only.includes(s.name)) && !skip.includes(s.name) && !(fast && s.slow));
const summary = (text) => {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean).reverse();
  return (lines.find((l) => /^(PASS|FAIL)\w* \d+\/\d+/.test(l) || /\d+\/\d+ (checks|scenarios)/.test(l) || /^(PASSED|FAILED)/.test(l)) || lines[0] || '').slice(0, 90);
};
const run = (s) => new Promise((resolve) => {
  const t0 = Date.now(), log = path.join(LOGS, s.name + '.log');
  const out = fs.createWriteStream(log);
  const p = spawn(s.cmd, s.args, { cwd: ROOT, env: process.env });
  let text = '';
  const feed = (d) => { text += d; out.write(d); };
  p.stdout.on('data', feed); p.stderr.on('data', feed);
  const timer = setTimeout(() => { feed(`\n[test_all] timeout after ${s.timeout} s\n`); p.kill('SIGKILL'); }, s.timeout * 1000);
  p.on('close', (code, sig) => { clearTimeout(timer); out.end(); resolve({ name: s.name, ok: code === 0, code: sig || code, sec: (Date.now() - t0) / 1000, note: summary(text), log: path.relative(ROOT, log) }); });
});

const results = [];
const report = (r) => console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(20)} ${r.sec.toFixed(1).padStart(6)} s  ${r.note}`);
const wall0 = Date.now();
// --jobs N: after the build step the suites run N at a time (default 1). The browser suites wait on the page far more than they compute (measured: about 80 % idle on 2 cores),
// so 2 jobs is safe on the standard machine; every suite writes only its own scratch/logs/<name> files and serves on an ephemeral port.
const jobs = Math.max(1, +((opt('jobs') || ['1'])[0]) || 1);
const head = selected.filter((s) => s.name === 'build-fast'), rest = selected.filter((s) => s.name !== 'build-fast');
if (jobs > 1) rest.sort((a, b) => (b.slow ? 1 : 0) - (a.slow ? 1 : 0) || b.timeout - a.timeout);   // longest first, so the slow suites overlap the many short ones
for (const s of head) { const r = await run(s); results.push(r); report(r); }
let next = 0;
await Promise.all(Array.from({ length: jobs }, async () => {
  while (next < rest.length) { const s = rest[next++]; const r = await run(s); results.push(r); report(r); }
}));
const bad = results.filter((r) => !r.ok);
console.log(`\n${bad.length ? 'FAILED' : 'ALL GREEN'}: ${results.length - bad.length}/${results.length} suites in ${((Date.now() - wall0) / 1000).toFixed(0)} s wall (${results.reduce((n, r) => n + r.sec, 0).toFixed(0)} s of suite time, jobs ${jobs}); logs in scratch/logs/`);
for (const r of bad) console.log(`  see ${r.log}`);
process.exit(bad.length ? 1 : 0);
