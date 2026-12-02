// test_all: timeout=240
// Pure logic of the Publish tab and the export matrix (no browser): code translations, network rows, preflight rows, size parts / limit bar, length presets, ad.texts, schema, export-all zip + tables.
// Uses the MOCK game (src/game-mock) so it does not depend on the sim / renderer: the real game is covered by tools/tests/assets_test.mjs and tools/export_real_e2e.mjs.   node tools/tests/publish_test.mjs [--quiet]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { bankFromDir } from '../../src/engine/bank-node.js';
import { buildEditorRuntimeString } from '../../build/runtime.mjs';
import '../../src/game-mock/index.js';
import { CODE_LIST, ALL_CODES, networkRows, preflightRows, countBySeverity, sizeParts, limitBar, sizeTableCsv, sizeTableMarkdown, formatBytes, verificationTier, assetKinds, topAssets } from '../../src/export/report.js';
import { exportOne, exportAll } from '../../src/export/matrix.js';
import { exportPlayable, validateExport } from '../../src/export/exporter.js';
import { applyLength, fallbackLength, AD_LENGTHS, STORE_DEFAULTS, isIosPlaceholder, GAME_KNOBS, exportSettingsFor } from '../../src/export/presets.js';
import { mockAdapter } from '../../src/game-mock/index.js';
import { validateSettings } from '../../src/export/validate.js';
import { validateAd, resolveAd } from '../../src/playable/adcfg.js';
import { CODE_TEXT } from '../../src/app/modules/publish/strings.js';
import { dictOf } from '../../src/app/core/i18n.js';

const quiet = process.argv.includes('--quiet');
let nOk = 0, nAll = 0;
const ok = (c, m) => { nAll++; if (c) nOk++; else process.exitCode = 1; if (!c || !quiet) console.log((c ? 'ok   ' : 'FAIL ') + m); };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// ------------------------------------------------------------------------------------------------------------------ strings: every code is translated, vi and en have the same keys
{
  const missing = CODE_LIST.filter((c) => !CODE_TEXT[c]);
  ok(missing.length === 0, `every exporter / network finding code has a Vietnamese + English text (${CODE_LIST.length} codes${missing.length ? ', missing: ' + missing.join(',') : ''})`);
  const vi = dictOf('vi'), en = dictOf('en');
  const pub = (d) => Object.keys(d).filter((k) => k.startsWith('pub.'));
  const onlyVi = pub(vi).filter((k) => !(k in en)), onlyEn = pub(en).filter((k) => !(k in vi));
  ok(onlyVi.length === 0 && onlyEn.length === 0, `pub.* strings: vi and en have the same keys (${pub(vi).length} vs ${pub(en).length}${onlyVi.length ? ', only vi: ' + onlyVi.slice(0, 5) : ''}${onlyEn.length ? ', only en: ' + onlyEn.slice(0, 5) : ''})`);
  const empty = pub(vi).filter((k) => !String(vi[k]).trim()).concat(pub(en).filter((k) => !String(en[k]).trim()));
  ok(empty.length === 0, 'no empty pub.* string');
  const diacritics = CODE_LIST.filter((c) => !/[À-ỹ]/.test(CODE_TEXT[c][1]));
  ok(diacritics.length === 0, `Vietnamese explanations carry diacritics (${diacritics.join(',') || 'all'})`);
}

// ------------------------------------------------------------------------------------------------------------------ network rows
{
  const rows = networkRows();
  ok(rows.length === 15, `15 network profiles (${rows.length})`);
  ok(rows.every((n) => ['high', 'medium', 'low'].includes(n.confidence) && ['official', 'secondary', 'unverified'].includes(n.tier) && n.group && n.limit > 0), 'every row has confidence, verification tier, group and a size limit');
  const byId = Object.fromEntries(rows.map((n) => [n.id, n]));
  ok(byId.facebook_html && byId.facebook_html.limit === 2_000_000, 'facebook_html limit is 2,000,000 bytes');
  ok(byId.liftoff && byId.liftoff.warnBytes === 1_000_000, 'liftoff advisory is 1,000,000 bytes');
  ok(rows.every((n) => n.tests.realNetwork === false && n.tests.adapterMock === true), 'honesty: no row claims real-network acceptance');
  ok(verificationTier({ confidence: 'high' }).tier === 'unverified' && verificationTier({ specChecked: { date: 'd', official: true }, confidence: 'high' }).tier === 'official', 'verification tier text: official / secondary / unverified');
  ok(byId.vungle.basis === 'unzipped' && byId.google.basis === 'zip' && byId.generic.basis === 'file', 'limit basis per network (file | zip | unzipped)');
}

// ------------------------------------------------------------------------------------------------------------------ preflight rows, size parts, limit bar, tables
{
  const rep = { errors: [{ code: 'SIZE_LIMIT', message: 'too big' }, { code: 'ZZ_UNKNOWN', message: 'x' }], warnings: [{ code: 'AD_NO_STORE_URL', message: 'w' }, { code: 'AD_NO_STORE_URL', message: 'w' }, { code: 'AD_NO_STORE_URL', message: 'w2' }], info: [{ code: 'EXTERNAL_URL_RUNTIME', message: 'i' }] };
  const rows = preflightRows(rep);
  ok(rows.map((r) => r.severity).join() === 'error,error,warning,warning,info', `rows sorted errors > warnings > info (${rows.map((r) => r.severity[0]).join('')})`);
  ok(rows.length === 5, 'identical (code, message) pairs are merged (6 -> 5)');
  ok(rows.find((r) => r.code === 'ZZ_UNKNOWN').known === false && rows.find((r) => r.code === 'SIZE_LIMIT').known === true, 'unknown codes are flagged (shown by their raw code)');
  const c = countBySeverity(rows);
  ok(c.error === 2 && c.warning === 2 && c.info === 1, 'counts by severity');
  const report = { breakdown: [{ part: 'shell', bytes: 1000, gz: 500 }, { part: 'config', bytes: 500, gz: 300 }, { part: 'pack', bytes: 7000, gz: 6900 }, { part: 'runtime', bytes: 2000, gz: 800 }], measuredBytes: 10500, limitBytes: 10000, network: { limitBasis: 'file', warnBytes: 9000 } };
  const parts = sizeParts(report);
  ok(parts.map((p) => p.id).join() === 'shell,config,pack,runtime' && Math.abs(parts.reduce((s, p) => s + p.share, 0) - 1) < 1e-9, 'size parts: shell, config, pack, runtime; shares sum to 1');
  const lb = limitBar(report);
  ok(lb.level === 'over' && lb.headroom === -500 && lb.advisory === 9000, 'limit bar: over the limit, advisory exceeded');
  ok(limitBar({ measuredBytes: 6000, limitBytes: 10000 }).level === 'ok' && limitBar({ measuredBytes: 8000, limitBytes: 10000 }).level === 'warn' && limitBar({ measuredBytes: 5 }).level === 'none', 'limit bar levels ok < 70% <= warn <= 100% < over; none without a limit');
  ok(formatBytes(1_620_000) === '1.62 MB' && formatBytes(812_000) === '812 KB' && formatBytes(5) === '5 B', 'formatBytes is decimal');
  ok(assetKinds({ assets: { byKind: { ui: { count: 2, bytes: 5, packed: 3 }, audio: { count: 1, bytes: 9, packed: 8 } } } })[0].kind === 'audio' && topAssets({ assets: { top: [{ path: 'a' }, { path: 'b' }] } }, 1).length === 1, 'asset kinds sorted by packed bytes; top assets capped');
  const md = sizeTableMarkdown([{ network: 'x', file: 'a.html', measured: 1_500_000, limit: 2_000_000, basis: 'file', ok: true, errors: 0, warnings: 1 }, { network: 'y', error: 'boom', measured: 0, limit: 5, basis: 'zip', ok: false }], { title: '# T' });
  ok(/\| x \| a\.html \| 1\.50 MB \| 2\.00 MB \| file \| 75% \| ok \(1 warnings\) \|/.test(md) && /ERROR: boom/.test(md), 'markdown table rows');
  const csv = sizeTableCsv([{ network: 'x', file: 'a,b.html', measured: 3, limit: 6, basis: 'file', ok: true, errors: 0, warnings: 0, parts: [{ id: 'pack', bytes: 2 }] }]).trim().split('\n');
  ok(csv.length === 2 && /^"x","a,b\.html",3,6,"file",50,1,0,0,,,2,$/.test(csv[1]), 'csv quotes names and carries the parts');
}

// ------------------------------------------------------------------------------------------------------------------ schema: settings.game / ui / quality, store defaults
{
  ok(validateSettings({ game: { cashMult: 2, chipRateMult: 1.5, startCharges: 3, goalCash: null, maxChips: 120, gems: false, autoTap: { enabled: true, interval: 0.4 } }, ui: { lang: 'vi', texts: { cta: 'X' } }, quality: { tier: 'low', maxPixelRatio: 1.5 } }).filter((f) => f.severity === 'error').length === 0, 'settings.game / ui / quality knobs of the Ad tab validate');
  ok(validateSettings({ game: { cashMult: 'x' } }).some((f) => f.code === 'SETTINGS_TYPE'), 'a wrong knob type is a SETTINGS_TYPE error');
  ok(!validateSettings({ assetPrefs: { 'sprites/a.png': { q: 60, scale: 0.5 }, 'audio/b.ogg': { trim: [0, 1], gain: 1, mono: true, kbps: 32 } } }).length && !validateSettings({ assetPrefs: undefined }).length, 'settings.assetPrefs is a known key (undefined = reset)');
  ok(validateSettings({ assetPrefs: { 'a.png': 3 } }).some((f) => f.code === 'SETTINGS_TYPE' && /assetPrefs/.test(f.message)), 'a bad assetPrefs entry is a SETTINGS_TYPE error');
  { const s = { assetPrefs: { 'a.png': { q: 50 } }, seed: 3 }; const x = exportSettingsFor({ adapter: {}, settings: s }); ok(!('assetPrefs' in x) && x.seed === 3 && 'assetPrefs' in s, 'exportSettingsFor drops the editor-only assetPrefs and leaves the input alone'); }
  ok(GAME_KNOBS.every((k) => validateSettings({ game: { [k.key]: k.def === null ? 100 : k.def } }).filter((f) => f.severity === 'error').length === 0), 'every knob default is accepted by the schema');
  ok(isIosPlaceholder(STORE_DEFAULTS.ios) && !isIosPlaceholder(STORE_DEFAULTS.android) && STORE_DEFAULTS.android.endsWith('id=com.example.templateproject'), 'iOS default is the flagged placeholder, Android is the real package');
  ok(validateAd({ storeUrls: STORE_DEFAULTS }).some((f) => f.code === 'AD_IOS_PLACEHOLDER' && f.severity === 'warning'), 'the iOS placeholder is a preflight warning (AD_IOS_PLACEHOLDER)');
  ok(!validateAd({ storeUrls: { ...STORE_DEFAULTS, ios: 'https://apps.apple.com/app/id1234567890' } }).some((f) => f.code === 'AD_IOS_PLACEHOLDER'), 'a real iOS link clears the warning');
  ok(validateAd({ texts: { en: { cta: 5 } } }).some((f) => f.code === 'AD_TEXTS'), 'ad.texts must be strings');
}

// ------------------------------------------------------------------------------------------------------------------ length presets
{
  const seen = [];
  const fake = async (o) => { seen.push(o); return { settings: { game: { cashMult: 7 } }, seconds: 21.5, tier: 'regular' }; };
  const a = await applyLength({ autoTune: fake, compiled: { id: 1 }, targetSeconds: 20, preset: { startCharges: 5 } });
  ok(a.measured === true && a.game.cashMult === 7 && a.game.startCharges === 5 && a.seconds === 21.5 && seen[0].targetSeconds === 20, 'autoTune result is merged under the ad preset and marked measured');
  const b = await applyLength({ autoTune: async () => { throw new Error('boom'); }, compiled: { id: 1 }, targetSeconds: 60, preset: { cashMult: 4 } });
  ok(b.measured === false && /boom/.test(b.error) && b.game.cashMult < 4, 'a failing autoTune falls back to the estimate and reports the error');
  const c = await applyLength({ compiled: { id: 1 }, targetSeconds: 35, preset: { cashMult: 4 } });
  ok(c.measured === false && c.game.cashMult === 4, 'no autoTune service: standard 35 s keeps the preset (estimate, measured=false)');
  const s20 = fallbackLength({ preset: { cashMult: 4 }, targetSeconds: 20 }).game.cashMult, s35 = fallbackLength({ preset: { cashMult: 4 }, targetSeconds: 35 }).game.cashMult, s60 = fallbackLength({ preset: { cashMult: 4 }, targetSeconds: 60 }).game.cashMult;
  ok(s20 > s35 && s35 > s60 && AD_LENGTHS.map((l) => l.seconds).join() === '20,35,60', `fallback: shorter ad = more cash per chip (${s20} > ${s35} > ${s60})`);
}

// ------------------------------------------------------------------------------------------------------------------ export matrix with the mock game
const runtimeJs = await buildEditorRuntimeString({ game: 'src/game-mock/index.js' });
const bank = bankFromDir(path.join(ROOT, 'data'), { filter: (p) => /^(rules|items)\.json$/.test(p) || p.startsWith('audio/') });
const level = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', '1.json'), 'utf8'));
const ad = resolveAd({ storeUrls: STORE_DEFAULTS });
{
  const all = await exportAll({ level, settings: {}, ad, bank, runtimeJs, name: 'stage_1' });
  ok(all.rows.length === 15 && all.rows.every((r) => !r.error), `export-all: 15 rows, no exception (${all.rows.filter((r) => r.error).map((r) => r.network + ':' + r.error).join('; ')})`);
  ok(all.rows.every((r) => r.measured > 0 && r.limit > 0 && r.parts.length === 4), 'every row has a measured size, a limit and the 4 size parts');
  ok(all.rows.every((r) => r.ok), `every network passes with the mock (${all.rows.filter((r) => !r.ok).map((r) => r.network).join(',') || 'all ok'})`);
  const z = unzipSync(all.zip);
  const folders = new Set(Object.keys(z).filter((n) => n.includes('/')).map((n) => n.split('/')[0]));
  ok(folders.size === 15 && ['sizes.csv', 'sizes.md', 'README.txt'].every((n) => n in z), 'zip: one folder per network + sizes.csv, sizes.md, README.txt');
  ok(all.csv.trim().split('\n').length === 16 && all.md.split('\n').filter((l) => l.startsWith('|')).length === 17, 'csv has header + 15 rows, markdown table has header + separator + 15 rows');
  ok(/Verified against mocks only/.test(all.md) && /Only mock adapters/.test(Buffer.from(z['README.txt']).toString()), 'tables and README state that only mocks were tested');
  const again = await exportAll({ level, settings: {}, ad, bank, runtimeJs, name: 'stage_1' });
  const same = Object.keys(z).filter((n) => !/^(README|sizes)/.test(n)).every((n) => Buffer.compare(Buffer.from(z[n]), Buffer.from(unzipSync(again.zip)[n])) === 0);
  ok(same, 'deterministic: a second export-all gives identical files');
  const fb = all.rows.find((r) => r.network === 'facebook_html'), gen = all.rows.find((r) => r.network === 'generic');
  ok(fb.limit === 2_000_000 && fb.basis === 'file', `facebook_html is measured against 2 MB on the file (${formatBytes(fb.measured)})`);
  console.log('     mock sizes: ' + all.rows.map((r) => `${r.network} ${(r.measured / 1000).toFixed(0)}k`).join(', '));
  void gen;
  const cancelled = await exportAll({ level, settings: {}, ad, bank, runtimeJs, networks: ['generic', 'mraid', 'applovin'], cancelled: (() => { let n = 0; return () => ++n > 1; })() });
  ok(cancelled.rows.length === 1, 'cancel stops export-all after the current network');
  const only = await exportAll({ level, settings: {}, ad, bank, runtimeJs, networks: ['tiktok'] });
  ok(only.rows.length === 1 && Object.keys(unzipSync(only.zip)).some((n) => /^tiktok\/.*\.zip$/.test(n)), 'a single network can be exported (zip networks nest the zip)');
}
// options: base85 is smaller than base64, compressRuntime warns, bad option is an error row
{
  const b64 = await exportOne({ level, settings: {}, ad, network: 'generic', bank, runtimeJs, options: { encoding: 'b64' } });
  const b85 = await exportOne({ level, settings: {}, ad, network: 'generic', bank, runtimeJs, options: { encoding: 'b85' } });
  ok(b85.measured < b64.measured, `base85 is smaller than base64 (${b85.measured} < ${b64.measured})`);
  const cr = await exportOne({ level, settings: {}, ad, network: 'generic', bank, runtimeJs, options: { compressRuntime: true } });
  ok(cr.measured < b64.measured && cr.report.warnings.some((w) => w.code === 'COMPRESSED_RUNTIME'), `compressRuntime shrinks the file (${b64.measured} -> ${cr.measured}) and warns (COMPRESSED_RUNTIME)`);
  const bad = await exportOne({ level, settings: {}, ad, network: 'generic', bank, runtimeJs, options: { encoding: 'zz' } });
  ok(!bad.ok && (bad.error || bad.report.errors.some((e) => e.code === 'OPTIONS_INVALID')), 'an invalid option is reported, not thrown');
  const nonet = await exportOne({ level, settings: {}, ad, network: 'nope', bank, runtimeJs });
  ok(!!nonet.error || nonet.errors > 0 || !nonet.ok, 'an unknown network is an error row');
}
// ad.texts -> settings.ui.texts (per language), html lang
{
  const cfgOf = (html) => {                                   // balanced-brace read of the object assigned to window.__PLAYABLE__
    const i = html.indexOf('window.__PLAYABLE__='), a = html.indexOf('{', i);
    let d = 0, inStr = false;
    for (let k = a; k < html.length; k++) { const ch = html[k]; if (inStr) { if (ch === '\\') k++; else if (ch === '"') inStr = false; } else if (ch === '"') inStr = true; else if (ch === '{') d++; else if (ch === '}' && --d === 0) return JSON.parse(html.slice(a, k + 1)); }
    throw new Error('config not found');
  };
  const mk = async (lang) => {
    const r = await exportPlayable({ level, settings: { ui: { lang } }, ad: resolveAd({ storeUrls: STORE_DEFAULTS, texts: { vi: { cta: 'TẢI NGAY', win: 'THẮNG' }, en: { cta: 'GET IT' } } }), network: 'generic', bank, runtimeJs, options: { throwOnError: false } });
    return { r, html: new TextDecoder().decode(r.html || r.files[r.main]) };
  };
  const vi = await mk('vi'), en = await mk('en');
  const cv = cfgOf(vi.html), ce = cfgOf(en.html);
  ok(cv.settings.ui.texts.cta === 'TẢI NGAY' && cv.settings.ui.texts.win === 'THẮNG' && ce.settings.ui.texts.cta === 'GET IT' && !('win' in (ce.settings.ui.texts || {})), 'ad.texts picks the language of settings.ui.lang and writes the flat settings.ui.texts');
  ok(!('texts' in cv.ad), 'ad.texts itself is not shipped (only the resolved language)');
  ok(/<html lang="vi"/.test(vi.html) && /<html lang="en"/.test(en.html), 'html lang follows settings.ui.lang');
  const v = validateExport({ level, settings: {}, ad: { storeUrls: STORE_DEFAULTS, autoCtaAfterSeconds: 5 }, network: 'applovin', bank, runtimeJs });
  ok(v.warnings.concat(v.errors).some((f) => /AUTO_CTA/.test(f.code)), 'auto-CTA on a network that forbids it is flagged before the export');
  const g = validateExport({ level, settings: {}, ad: { storeUrls: STORE_DEFAULTS, autoCtaAfterSeconds: 5, ctaOnFirstEnd: true, maxInteractionsBeforeCta: 3 }, network: 'generic', bank, runtimeJs });
  ok(!g.warnings.concat(g.errors).some((f) => /AUTO_CTA/.test(f.code)), 'the three auto-CTA options (seconds, first end card, taps) are accepted on the generic network');
}

// ------------------------------------------------------------------------------------------------------------------ CTA & Tracking panel: shared cards, strings, registration
{
  const vi = dictOf('vi'), en = dictOf('en');
  ok(['pub.ctatrack.title', 'pub.ctatrack.hint'].every((k) => vi[k] && en[k]), 'panel strings exist in vi and en');
  const src = (f) => fs.readFileSync(path.join(ROOT, 'src/app/modules/publish', f), 'utf8');
  ok(/registerPanel\(\{ id: 'ctatrack', roles: FOR_ADS, slot: 'inspector', defaultDock: 'right'/.test(src('index.js')) && /FOR_ADS = \['ua', 'dev'\]/.test(src('index.js')), 'ctatrack: inspector panel docked right for ua + dev');
  ok(/<CtaAuto \/>/.test(src('AdTab.jsx')) && /<Tracking \/>/.test(src('AdTab.jsx')) && /<CtaAuto p="ct-" \/>/.test(src('CtaTrack.jsx')) && /<Tracking p="ct-" \/>/.test(src('CtaTrack.jsx')), 'the Ad tab and the panel render the same two components');
}
// Properties module keys (audio volumes, per-SFX volumes, uploaded BGM, camera, background mode): shipped to the ad, valid, and unused = byte-identical
{
  const cfgOf = (html) => { const i = html.indexOf('window.__PLAYABLE__='), a = html.indexOf('{', i); let d = 0, inStr = false; for (let k = a; k < html.length; k++) { const ch = html[k]; if (inStr) { if (ch === '\\') k++; else if (ch === '"') inStr = false; } else if (ch === '"') inStr = true; else if (ch === '{') d++; else if (ch === '}' && --d === 0) return JSON.parse(html.slice(a, k + 1)); } throw new Error('config not found'); };
  const run = async (settings) => { const r = await exportPlayable({ level, settings: exportSettingsFor({ adapter: mockAdapter, settings }), ad, network: 'generic', bank, runtimeJs, options: { throwOnError: false } }); const html = new TextDecoder().decode(r.html || r.files[r.main]); return { r, html }; };
  const used = { backgroundMode: 'color', background: 0x336699, backgroundImage: 'bg.webp', audio: { masterVolume: 0.5, sfx: { tap: 0.25, 'ui.click': 0 }, bgmData: 'data:audio/mpeg;base64,AAAA', bgmName: 'a.mp3' }, camera: { projection: 'orthographic', position: [0, 1, -2], rotation: [10, 20, 0], fov: 60, orthSize: 9, near: 0.1, far: 100 } };
  const u = await run(used), cfg = cfgOf(u.html);
  ok(JSON.stringify(cfg.settings.audio.sfx) === '{"tap":0.25,"ui.click":0}' && cfg.settings.audio.masterVolume === 0.5 && cfg.settings.audio.bgmName === 'a.mp3', 'export: settings.audio.sfx / masterVolume / bgmData reach the ad');
  ok(cfg.settings.camera.projection === 'orthographic' && cfg.settings.camera.orthSize === 9, 'export: settings.camera reaches the ad');
  ok(!('backgroundMode' in cfg.settings) && cfg.settings.background === 0x336699 && !('backgroundImage' in cfg.settings), 'export: background mode "color" is resolved into the two host keys (the image is left out, the editor-only mode is not shipped)');
  const findings = (u.r.report.errors || []).concat(u.r.report.warnings || []).filter((f) => /^SETTINGS_/.test(f.code));
  ok(findings.length === 0, `export: the new settings keys raise no settings finding (${findings.map((f) => f.message).join('; ')})`);
  const bad = await run({ audio: { sfx: { tap: 7 } }, camera: { projection: 'fisheye' } });
  ok((bad.r.report.errors || []).filter((f) => f.code === 'SETTINGS_TYPE').length === 2, 'export: a bad per-SFX volume and a bad projection are settings errors');
  const a0 = await run({}), a1 = await exportPlayable({ level, settings: {}, ad, network: 'generic', bank, runtimeJs, options: { throwOnError: false } });
  ok(a0.html === new TextDecoder().decode(a1.html || a1.files[a1.main]), 'feature unused: the export is byte-identical to one without the module (exportSettingsFor is the identity)');
  const twice = await run(used);
  ok(twice.html === u.html, 'the export with the new keys is deterministic');
}
console.log(`\npublish_test ${nOk}/${nAll}`);
void ALL_CODES;
