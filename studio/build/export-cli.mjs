#!/usr/bin/env node
// Command line exporter.
//
//   node build/export-cli.mjs --level data/levels/1.json --network mintegral --out dist/ [--settings s.json] [--ad ad.json] [--compress] [--encoding b85]
//   node build/export-cli.mjs --all [--out dist/matrix] [--network a,b] [--levels 1,20,75] [--table docs/img/size_table.md]     every level x every network + a size table
//   --game real|mock   the game adapter the export uses (default: the starter game in src/game; `mock` = src/game-mock, the test fixture)
//   node build/export-cli.mjs --samples [--out dist/samples]                                                           the shipped sample set (html only)
//   node build/export-cli.mjs --list-networks
//   --profiler     a TEST build with the profiler add-on (docs/PROFILER.md): build/profiler.mjs goes in the <head>, every file name ends in _PROFILE, never upload it
//   node build/export-cli.mjs --runtime-sizes                                                                          bundle size variants (slim three / target / compression)
//
// Options: --data <dir>   data directory (default: <repo>/data)        --name <base>   output base name (default: level id [+ .network])
//          --no-slim      bundle the whole of three                    --no-prune      ship the unpruned JSON documents
//          --no-fit       do not pull the size levers by itself (default: when a file is over its network's limit the exporter applies base85, lite textures, lite BGM, music off, in that order; feature 021)
//          --length 20|35|60   target seconds of play to the goal (default 35, feature 019): the measured row of data/adpreset.json for a shipped stage, the formula otherwise;
//                              it also sets ad.endCardAfterSeconds to that length (feature 022: the end card comes after that many seconds of play) unless --ad or --cap sets one
//          --cap <seconds>     ad.endCardAfterSeconds: end card after that many seconds of play although the stage is not complete (0 = off, the default without --length)
//          --ios <url> --android <url> --store <url>   store URLs of the ad config (shortcut of --ad)
//          --quiet        only errors and the table                    --json          print the machine readable report(s)
// Exit code 1 when an export has errors.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildRuntime, buildTracking, ROOT, attribution } from './runtime.mjs';
import { buildProfiler } from './profiler.mjs';
import { audioVariants } from '../src/game/engine/audio-variants.mjs';
import { canOptimize, mapMeshTargets, optimizeStudioAsset, protectedZombieAssets } from '../pipeline/pack/optimized-assets.mjs';
import { getGameAdapter } from '../src/shared/game-adapter.mjs';
import { exportSettingsFor, effectiveAd, adForLength } from '../src/export/presets.js';
import { exportPlayable, ExportError } from '../src/export/exporter.js';
import { listNetworks } from '../src/export/networks.js';
import { applySampleContent } from '../src/shared/sample-overrides.mjs';
import { bankFromDir } from '../src/engine/bank-node.js';

const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const quiet = flag('--quiet');
const log = (...a) => { if (!quiet) console.log(...a); };
const kb = (n) => (n / 1024).toFixed(n < 10240 ? 2 : 1);
const readJson = (f) => JSON.parse(fs.readFileSync(path.resolve(f), 'utf8'));
/** a shipped sample (data/levels/<id>.json) with the content saved over it in data/sample-overrides/<id>.json, as the studio opens it; --raw skips the overrides */
const readLevel = (f) => {
  const doc = readJson(f), over = path.join(path.dirname(path.dirname(path.resolve(f))), 'sample-overrides', path.basename(f));
  return !process.argv.includes('--raw') && path.basename(path.dirname(path.resolve(f))) === 'levels' && fs.existsSync(over) ? applySampleContent(doc, readJson(over)) : doc;
};

if (flag('--list-networks')) {
  for (const n of listNetworks()) console.log(`${n.id.padEnd(12)} ${String(n.output).padEnd(5)} ${n.maxBytes ? kb(n.maxBytes).padStart(8) + ' KB' : '        -'}  ${n.name}`);
  process.exit(0);
}

const dataDir = path.resolve(val('--data', path.join(ROOT, 'data')));
const outDir = path.resolve(val('--out', path.join(ROOT, 'dist')));
const settings = val('--settings') ? readJson(val('--settings')) : {};
const adBase = val('--ad') ? readJson(val('--ad')) : {};
// store URL shortcuts (also for --all): --ios <url> --android <url> --store <default url>
if (val('--ios') || val('--android') || val('--store')) adBase.storeUrls = { ...(adBase.storeUrls || {}), ...(val('--ios') ? { ios: val('--ios') } : {}), ...(val('--android') ? { android: val('--android') } : {}), ...(val('--store') ? { default: val('--store') } : {}) };
if (val('--cap') !== undefined) adBase.endCardAfterSeconds = Math.max(0, Number(val('--cap')) || 0);          // feature 022: explicit time cap (0 = off, beats --length)
const GAME = val('--game', 'real');
const LENGTH = Number(val('--length', 0)) || 0;                              // 0 = the default length (35 s)
const GAME_FILE = GAME === 'mock' ? 'src/game-mock/index.js' : '';          // '' = the registration module of the real game (src/game/index.js)
const baseOptions = {
  compressRuntime: flag('--compress'), encoding: val('--encoding', flag('--b85') ? 'b85' : 'b64'), pruneDocs: !flag('--no-prune'), fit: flag('--no-fit') ? 'off' : 'auto',
};

async function main() {
  if (flag('--runtime-sizes')) return runtimeSizes();
  await import(GAME === 'mock' ? '../src/game-mock/index.js' : '../src/game/index.js');       // registers the GameAdapter the exporter talks to
  const adapter = getGameAdapter();
  // feature 019 (W1): the measured ad length table (written by pipeline/balance/ad_table.mjs): a row per shipped stage x 20 / 35 / 60 s. No file = the formula (default warm start, cashMult scaled by 35 / length).
  const adTableFile = path.join(dataDir, 'adpreset.json');
  if (adapter.registerAdTable && fs.existsSync(adTableFile)) adapter.registerAdTable(readJson(adTableFile));
  const [rt, trackingJs] = await Promise.all([buildRuntime({ slimThree: !flag('--no-slim'), game: GAME_FILE }), buildTracking()]);
  if (flag('--profiler')) {
    const prof = await buildProfiler();
    Object.assign(baseOptions, { profiler: true, profilerJs: prof.code });
    log(`profiler add-on: ${kb(prof.bytes)} KB in every file (test build, names end in _PROFILE)`);
  }
  const bank = bankFromDir(dataDir, { filter: (p) => !p.startsWith('levels/') && !p.startsWith('analysis/') });
  if (GAME !== 'mock') {
    const prefsFile = path.join(dataDir, 'shared-audio.json');
    const sharedAudio = fs.existsSync(prefsFile) ? readJson(prefsFile) : {};
    const audioPaths = audioVariants(bank.has('unity/audio.json') ? await bank.json('unity/audio.json') : null);
    const modelKinds = settings.modelGlobal?.fit === 'budget' && bank.has('gameplay/meshes.json')
      ? new Map((await bank.json('gameplay/meshes.json')).map(({ id, kind }) => [id, kind])) : new Map();
    const zombieAssets = protectedZombieAssets(dataDir), mapTargets = mapMeshTargets(dataDir);
    const bytes = bank.bytes.bind(bank), optimized = new Map();
    bank.bytes = async (p) => {
      if (!canOptimize(p)) return bytes(p);
      if (!optimized.has(p)) {
        const kind = /\.(mp3|ogg|wav|m4a)$/i.test(p) ? 'audio' : 'image';
        const audioKey = audioPaths.get(p) || p;
        const id = path.basename(p, '.zmesh');
        const targetTris = adapter.modelOptimize?.budgets?.[modelKinds.get(id)]?.tris;
        const pref = p.endsWith('.zmesh')
          ? settings.modelDetail?.[id] ?? settings.modelGlobal?.detail ?? (targetTris ? { targetTris } : undefined)
          : Object.hasOwn(sharedAudio, audioKey) ? sharedAudio[audioKey]
            : settings.assetPrefs?.[p] ?? settings.assetPrefs?.[audioKey] ?? settings.assetGlobal?.[kind];
        optimized.set(p, bytes(p).then((source) => optimizeStudioAsset(mapTargets, zombieAssets, p, source, pref)).then((result) => {
          bank.set(p, result); // the packer reads bytesSync after loading dependencies
          return result;
        }));
      }
      return optimized.get(p);
    };
  }
  const levelsDir = path.join(dataDir, 'levels');
  const num = (f) => parseInt(String(f).replace(/\D+/g, ''), 10) || 0;
  const allLevels = fs.existsSync(levelsDir) ? fs.readdirSync(levelsDir).filter((f) => /^(level_)?\d+\.json$/.test(f)).sort((a, b) => num(a) - num(b)) : [];
  const netIds = (val('--network') && val('--network') !== 'all') ? val('--network').split(',') : listNetworks().map((n) => n.id);

  let jobs;
  if (flag('--samples')) {
    jobs = [];
    for (const f of allLevels) jobs.push({ file: path.join(levelsDir, f), network: 'generic', htmlOnly: true });
    if (allLevels[0]) for (const n of listNetworks()) if (n.id !== 'generic') jobs.push({ file: path.join(levelsDir, allLevels[0]), network: n.id, htmlOnly: true });
  } else if (flag('--all')) {
    const pick = val('--levels') ? val('--levels').split(',').map((s) => s.trim()) : null;
    const files = allLevels.filter((f) => !pick || pick.some((p) => num(f) === num(p) || f === p));
    jobs = [];
    for (const f of files) for (const n of netIds) jobs.push({ file: path.join(levelsDir, f), network: n, htmlOnly: false });
  } else {
    const lv = val('--level');
    if (!lv) { console.error('usage: node build/export-cli.mjs --level <level.json> --network <id> --out <dir>   (or --all / --samples / --list-networks / --runtime-sizes)'); process.exit(2); }
    jobs = [{ file: path.resolve(lv), network: netIds[0] || 'generic', htmlOnly: false }];
  }

  fs.mkdirSync(outDir, { recursive: true });
  const rows = [];
  let failed = 0;
  for (const job of jobs) {
    const level = readLevel(job.file);
    const lid = adapter.levelId ? adapter.levelId(level) : (level.id || path.basename(job.file, '.json'));
    const base = val('--name') || (jobs.length > 1 || job.network !== 'generic' ? `${lid}.${job.network}` : lid);
    const t0 = Date.now();
    const row = { level: lid, network: job.network };
    const xSettings = exportSettingsFor({ adapter, compiled: adapter.compileLevel(level), settings, length: LENGTH || undefined });       // game defaults + ad preset + overrides: the same function as the studio's dialog
    const xAd = effectiveAd(val('--cap') !== undefined ? adBase : adForLength(adBase, LENGTH));      // feature 022: --length L also caps the play at L seconds unless a cap was given
    try {
      const res = await exportPlayable({ level, settings: xSettings, ad: xAd, network: job.network, bank, runtimeJs: rt.code, trackingJs, options: { ...baseOptions, name: base } });
      let written = res.main, bytes = res.files[res.main];
      if (job.htmlOnly) { written = `${base}.html`; bytes = res.html; }                                 // samples: always the plain html, named after the level and network
      const dir = jobs.length > 1 && !job.htmlOnly ? path.join(outDir, job.network) : outDir;           // --all: one folder per network (several profiles name the file index.html)
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, written), bytes);
      Object.assign(row, { file: written, bytes: bytes.length, htmlBytes: res.html.length, gz: gzipSync(res.html, { level: 9 }).length, limit: res.report.limitBytes, ok: res.report.ok, warnings: res.report.warnings, ms: Date.now() - t0 });
      // the second variant of the table: runtime deflated inside the file
      if (flag('--all')) {
        const alt = await exportPlayable({ level, settings: xSettings, ad: xAd, network: job.network, bank, runtimeJs: rt.code, trackingJs, options: { ...baseOptions, name: base, compressRuntime: !baseOptions.compressRuntime, throwOnError: false } });
        row.altBytes = alt.report.totalBytes;
      }
      if (!res.report.ok) failed++;
      log(`${row.ok ? 'ok  ' : 'FAIL'} ${written.padEnd(36)} ${String(bytes.length).padStart(9)} B  (html ${kb(res.html.length)} KB, gz ${kb(row.gz)} KB${row.limit ? `, limit ${kb(row.limit)} KB` : ''}) ${row.ms} ms`);
      for (const w of res.report.warnings) log(`      warning ${w.code}: ${w.message}`);
      for (const i of res.report.info) if (i.code === 'SIZE_LEVER_APPLIED' || i.code === 'SIZE_LEVERS_EXHAUSTED') log(`      ${i.code}: ${i.message}`);
      if (flag('--json')) console.log(JSON.stringify(res.report, null, 1));
    } catch (e) {
      failed++;
      row.ok = false; row.error = e instanceof ExportError ? e.errors : String(e && e.message || e);
      console.error(`FAIL ${row.level} / ${job.network}: ${e && e.message}`);
    }
    rows.push(row);
  }
  if (flag('--samples')) {
    const total = rows.reduce((n, r) => n + (r.bytes || 0), 0), big = rows.reduce((m, r) => Math.max(m, r.bytes || 0), 0);
    console.log(`\n${rows.length} sample(s) in ${outDir}: ${(total / 1048576).toFixed(1)} MB in total, the largest ${kb(big)} KB`);
  } else if (jobs.length > 1) {
    const table = sizeTable(rows, baseOptions.compressRuntime);
    console.log('\n' + table);
    if (val('--table')) { fs.mkdirSync(path.dirname(path.resolve(val('--table'))), { recursive: true }); fs.writeFileSync(path.resolve(val('--table')), table + '\n'); }
  }
  process.exit(failed ? 1 : 0);
}

/** markdown: rows = network, columns = level; cell = file KB (runtime deflated variant in brackets) */
function sizeTable(rows, altIsPlain) {
  const levels = [...new Set(rows.map((r) => r.level))];
  const nets = [...new Set(rows.map((r) => r.network))];
  const hdr = `| network | limit | ${levels.join(' | ')} |`;
  const sep = `|---|---:|${levels.map(() => '---:').join('|')}|`;
  const lines = [hdr, sep];
  for (const n of nets) {
    const rs = levels.map((l) => rows.find((r) => r.level === l && r.network === n));
    const limit = rs.find((r) => r && r.limit)?.limit;
    const cell = (r) => (!r ? '-' : r.error ? 'ERROR' : `${kb(r.bytes)}${r.altBytes ? ` (${kb(r.altBytes)})` : ''}${r.ok ? '' : ' !'}`);
    lines.push(`| ${n} | ${limit ? kb(limit) : '-'} | ${rs.map(cell).join(' | ')} |`);
  }
  lines.push('', `Sizes in KB (1 KB = 1024 B) of the produced file. In brackets: the same export with ${altIsPlain ? 'the runtime stored plain' : 'compressRuntime (runtime deflated + base64 inside the file)'}. "!" = the export has errors (for example over the size limit).`);
  return lines.join('\n');
}

async function runtimeSizes() {
  const variants = [
    ['slim three, es2019 (default)', {}],
    ['slim three, es2020', { target: 'es2020' }],
    ['whole three, es2019', { slimThree: false }],
    ['slim three, not minified', { minify: false }],
  ];
  const { deflateRawSync } = await import('node:zlib');
  console.log('| runtime bundle | bytes | deflate | gzip |\n|---|---:|---:|---:|');
  for (const [label, o] of variants) {
    const r = await buildRuntime(o);
    const b = Buffer.from(r.code);
    console.log(`| ${label} | ${r.bytes} | ${deflateRawSync(b, { level: 9 }).length} | ${gzipSync(b, { level: 9 }).length} |`);
  }
  const r = await buildRuntime();
  console.log('\nattribution of the default bundle (bytes in output):');
  for (const a of attribution(r.metafile).slice(0, 10)) console.log(`  ${String(a.bytes).padStart(8)}  ${a.name}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
