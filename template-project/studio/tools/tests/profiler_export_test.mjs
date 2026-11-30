// test_all: timeout=240
// Profiler add-on as a build option of the exporter (docs/PROFILER.md section 2), node only, MOCK game:
//   1. off (the default): the file is byte-identical with or without `options.profilerJs` given, and carries no trace of the add-on
//   2. on: the add-on sits right after <meta charset> (before the title, the config, the pack and the runtime), the name ends in _PROFILE,
//      build.profiler is set, the report warns PROFILER_BUILD and lists the add-on's bytes; apart from the add-on block, the suffix and the flag the file
//      is the same as the default one - for an html network, a zip network and a network that fixes the html name
//   3. refusals: options.profiler without the add-on (OPTIONS_INVALID); an add-on smuggled into a default build (AD_PROFILER_CODE)
//   4. the CLI: --profiler writes <name>_PROFILE.html with the add-on, the plain CLI none
//   node tools/tests/profiler_export_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { unzipSync } from 'fflate';
import { bankFromDir } from '../../src/engine/bank-node.js';
import { buildEditorRuntimeString, ROOT } from '../../build/runtime.mjs';
import { buildProfiler } from '../../build/profiler.mjs';
import '../../src/game-mock/index.js';
import { exportPlayable } from '../../src/export/exporter.js';
import { STORE_DEFAULTS } from '../../src/export/presets.js';
import { resolveAd } from '../../src/playable/adcfg.js';
import { listNetworks } from '../../src/export/networks.js';

let nOk = 0, nAll = 0;
const ok = (c, m) => { nAll++; if (c) nOk++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const OUT = path.join(ROOT, 'scratch', 'profiler', 'export');

const rt = await buildEditorRuntimeString({ game: 'src/game-mock/index.js' });
const bank = bankFromDir(path.join(ROOT, 'data'), { filter: (p) => /^(rules|items)\.json$/.test(p) || p.startsWith('audio/') });
const level = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', '1.json'), 'utf8'));
const ad = resolveAd({ storeUrls: STORE_DEFAULTS });
const prof = await buildProfiler();
const run = (network, options, runtimeJs = rt) => exportPlayable({ level, settings: {}, ad, network, bank, runtimeJs, options: { name: 'prof_test', throwOnError: false, ...options } });
const text = (u8) => Buffer.from(u8).toString('latin1');
const same = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
/** the html of an export: the html itself, or the one inside the zip */
const htmlOf = (res) => text(res.html);

const nets = listNetworks();
const pick = ['generic', 'applovin', nets.find((n) => n.output === 'zip').id, nets.find((n) => n.htmlName && !/\{name\}/.test(n.htmlName)) && nets.find((n) => n.htmlName && !/\{name\}/.test(n.htmlName)).id].filter(Boolean);
for (const network of [...new Set(pick)]) {
  // 1. off
  const off = await run(network, {});
  const off2 = await run(network, { profiler: false, profilerJs: prof.code });
  const offHtml = htmlOf(off);
  ok(off.report.ok && same(off.files[off.main], off2.files[off2.main]) && off.main === off2.main, `${network}: off, the file is the same with or without the add-on given (${off.main}, ${off.files[off.main].length} B)`);
  ok(!/pl-prof|__plProf/.test(offHtml) && !off.report.profiler && !off.report.warnings.some((w) => w.code === 'PROFILER_BUILD') && !/_PROFILE/.test(off.main), `${network}: off, no trace of the add-on`);

  // 2. on
  const on = await run(network, { profiler: true, profilerJs: prof.code });
  const onHtml = htmlOf(on), r = on.report;
  const at = (s) => onHtml.indexOf(s);
  ok(r.ok, `${network}: on, the export succeeds (${r.errors.map((e) => e.code).join(', ') || 'no error'})`);
  ok(/_PROFILE\.(html|zip)$/.test(on.main), `${network}: on, the file name ends in _PROFILE (${on.main})`);
  ok(onHtml.includes('<meta charset="utf-8">\n<script id="pl-prof">') && at('pl-prof') < at('<title>') && at('pl-prof') < at('window.__PLAYABLE__=') && at('window.__PLAYABLE__=') < at('id="pl-assets"'),
    `${network}: on, the add-on comes right after <meta charset>, before the title, the config, the pack and the runtime`);
  ok(r.warnings.some((w) => w.code === 'PROFILER_BUILD') && r.profiler && r.profiler.bytes > prof.bytes && r.breakdown.some((b) => /^profiler add-on/.test(b.part)),
    `${network}: on, the PROFILER_BUILD warning and the add-on bytes in the report (${r.profiler && r.profiler.bytes} B)`);
  const stripped = onHtml.replace(/<script id="pl-prof">[\s\S]*?<\/script>\n/, '').replace(/_PROFILE/g, '');
  ok(stripped === offHtml, `${network}: on, nothing but the add-on block and the name suffix differs from the default file`);
  if (on.mime === 'application/zip') {
    const z = unzipSync(on.files[on.main]);
    ok(Object.keys(z).some((f) => /\.html?$/.test(f)) && Buffer.from(Object.entries(z).find(([f]) => /\.html?$/.test(f))[1]).toString('latin1').includes('<script id="pl-prof">'), `${network}: on, the html inside the zip carries the add-on`);
  }
}

// 3. refusals
const noJs = await run('generic', { profiler: true });
ok(!noJs.report.ok && noJs.report.errors.some((e) => e.code === 'OPTIONS_INVALID' && /profilerJs/.test(e.message)), 'options.profiler without the add-on bundle is refused (OPTIONS_INVALID)');
const notAddon = await run('generic', { profiler: true, profilerJs: 'console.log(1)'.repeat(200) });
ok(!notAddon.report.ok && notAddon.report.errors.some((e) => e.code === 'OPTIONS_INVALID'), 'a profilerJs that is not the add-on (no __plProf) is refused');
const smuggled = await run('generic', {}, rt + '\n;window.__plProf={};');
ok(!smuggled.report.ok && smuggled.report.errors.some((e) => e.code === 'AD_PROFILER_CODE'), 'an add-on smuggled into a default build is refused (AD_PROFILER_CODE)');
const escaped = await run('generic', { profiler: true, profilerJs: prof.code + '\n/* </script> <!-- */' });
ok(escaped.report.ok && !/<\/script> <!--/.test(htmlOf(escaped)) && htmlOf(escaped).includes('<\\/script>'), 'a "</script" or "<!--" inside the add-on is escaped');

// 4. the CLI
const cliArgs = ['build/export-cli.mjs', '--game', 'mock', '--level', 'data/levels/1.json', '--network', 'generic', '--quiet'];
for (const [dir, extra] of [['cli', ['--profiler']], ['plain', []]]) {
  fs.rmSync(path.join(OUT, dir), { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, dir), { recursive: true });
  const r = spawnSync(process.execPath, [...cliArgs, ...extra, '--out', path.join(OUT, dir)], { cwd: ROOT, encoding: 'utf8' });
  const files = fs.readdirSync(path.join(OUT, dir)).filter((f) => f.endsWith('.html'));
  const html = files.length ? fs.readFileSync(path.join(OUT, dir, files[0]), 'latin1') : '';
  if (extra.length) ok(r.status === 0 && files.length === 1 && /_PROFILE\.html$/.test(files[0]) && html.includes('<script id="pl-prof">'), `the CLI --profiler writes ${files.join(', ') || 'nothing'} with the add-on (exit ${r.status})`);
  else ok(r.status === 0 && files.length === 1 && !/_PROFILE/.test(files[0]) && !html.includes('pl-prof'), `the CLI without --profiler writes ${files.join(', ')} without it (exit ${r.status})`);
}

console.log(`${nOk === nAll ? 'PASS' : 'FAIL'} ${nOk}/${nAll} profiler export checks`);
process.exit(nOk === nAll ? 0 : 1);
