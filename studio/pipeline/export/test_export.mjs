// End-to-end tests of the playable exporter.
//
//   node pipeline/export/test_export.mjs [--levels 1,3] [--networks mintegral,google] [--quick] [--deep-all] [--no-browser] [--table out.md] [--keep dir]
//
// 1. unit section (no browser): codecs, validation codes, zip networks, size limits, external-URL scan, determinism, pack contents == collectAssets.
// 2. browser section: every shipped level x every network profile (src/export/networks.js) is exported, opened from file:// in headless Chromium with the
//    network's SDK mocked (pipeline/export/mocks.mjs) and checked:
//      boot       ready <= 20 s, no console errors / warnings, no page errors, no requests other than the profile's own SDK tags
//      lifecycle  the network's "ready" calls, start (first pointer drag), end (forced loss), end card
//      cta        the persistent CTA button calls the network's store API exactly once per click (double click inside 400 ms = once), with the platform's store URL
//      pause      host viewability / page visibility pauses and resumes the sim
//      redirects  (level 1 x every network, every level x generic) ad.autoCtaAfterSeconds / maxInteractionsBeforeCta / ctaOnFirstEnd fire once each, or are
//                 refused where the network forbids automatic redirects
//    The deep part (drag, bot, loss, end card, redirects) runs for level 1 x every network and every level x generic by default (the entry code is level independent),
//    for every combination with --deep-all.  --quick = level 1 only.
// 3. prints the markdown size table (plain / runtime deflated / base85) per level x network.
// Exit code 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import {
  loadContext, launch, listNetworks, getNetwork, resolveAdapterId, mockFor, exportPlayable, openPlayable, waitStatus, calls, drag, problems, Checks, sleep,
  STORE, expectedStore, tempDir, arg, flag, DATA, ROOT,
} from './harness.mjs';
import { toBase64, toBase85, fromBase85 } from '../../src/export/encode.js';
import { INFLATE_SRC } from '../../src/export/inflate-stub.js';
import { validateExport, ExportError, EXPORT_CODES } from '../../src/export/exporter.js';
import { collectAssets, docPaths } from '../../src/export/game-hooks.js';
import { AssetBank, b64ToBytes } from '../../src/engine/bank.js';
import { deflateSync } from 'fflate';

const t0 = Date.now();
const outDir = arg('keep') ? path.resolve(arg('keep')) : tempDir('export');
fs.mkdirSync(outDir, { recursive: true });
const kb = (n) => (n / 1024).toFixed(1);
let failures = 0;
const report = (label, checks) => {
  if (checks.fail.length) { failures += checks.fail.length; console.log(`FAIL ${label}`); for (const f of checks.fail) console.log('     - ' + f); }
  else console.log(`ok   ${label} (${checks.count} checks)`);
};

const ctx = await loadContext();
const { rt, bank, levels } = ctx;
const allNets = listNetworks();
const wantLevels = arg('levels') ? arg('levels').split(',').map((s) => s.trim()) : flag('quick') ? ['1'] : null;
const wantNets = arg('networks') ? arg('networks').split(',') : null;
const levelsSel = levels.filter((l) => !wantLevels || wantLevels.some((w) => l.id === String(w)));
const netsSel = allNets.filter((n) => !wantNets || wantNets.includes(n.id));
console.log(`runtime ${(rt.bytes / 1024).toFixed(1)} KB; levels: ${levelsSel.map((l) => l.id).join(', ')}; networks: ${netsSel.map((n) => n.id).join(', ')}`);

const baseSettings = {};
const baseAd = { storeUrls: STORE };
const resolvedAd = { ...baseAd };
const exp = (level, network, over = {}) => exportPlayable({ level: level.json, settings: over.settings || baseSettings, ad: { ...baseAd, ...(over.ad || {}) }, network, bank, runtimeJs: rt.code, options: { name: `${level.id}.${typeof network === 'string' ? network : network.id}`, ...(over.options || {}) } });

/* ------------------------------------------------------------------------------------------------------------------------------ 1. unit */
{
  const c = new Checks('unit');
  // codecs
  for (const n of [0, 1, 2, 3, 4, 5, 7, 8, 33, 1000]) {
    const u = new Uint8Array(n).map((_, i) => (i * 37 + n * 11) & 255);
    c.eq(Array.from(fromBase85(toBase85(u))), Array.from(u), `base85 round trip n=${n}`);
    c.eq(Array.from(b64ToBytes(toBase64(u))), Array.from(u), `base64 round trip n=${n}`);
    c.ok(!/[<>&'"`\\$]/.test(toBase85(u)), `base85 alphabet is script safe n=${n}`);
  }
  // the inflate stub inflates what fflate deflates (it ships inside compressRuntime exports)
  {
    const src = new TextEncoder().encode(rt.code.slice(0, 60000));
    const z = deflateSync(src, { level: 9 });
    const inflate = new Function('return ' + INFLATE_SRC)();
    const out = inflate(z, src.length);
    c.ok(out.length === src.length && out.every((v, i) => v === src[i]), 'inflate stub reproduces fflate output');
  }
  // validation codes
  const lvl = levelsSel[0] || levels[0];
  const codes = (v) => v.errors.map((e) => e.code);
  c.ok(codes(validateExport({ level: lvl.json, network: 'nope' })).includes('NETWORK_UNKNOWN'), 'unknown network -> NETWORK_UNKNOWN');
  c.ok(codes(validateExport({ level: lvl.json, settings: { seed: 'x' } })).includes('SETTINGS_TYPE'), 'bad setting -> SETTINGS_TYPE');
  c.ok(validateExport({ level: lvl.json, settings: { bogus: 1 } }).warnings.some((w) => w.code === 'SETTINGS_UNKNOWN_KEY'), 'unknown setting key -> warning');
  c.ok(codes(validateExport({ level: lvl.json, ad: { orientation: 'diagonal' } })).includes('AD_ORIENTATION'), 'bad orientation -> AD_ORIENTATION');
  c.ok(codes(validateExport({ level: lvl.json, ad: { storeUrls: { ios: 'ftp://x' } } })).includes('AD_STORE_URL_INVALID'), 'bad store url');
  c.ok(codes(validateExport({ level: '{not json' })).includes('LEVEL_PARSE'), 'garbage level -> LEVEL_PARSE');
  {
    const j = JSON.parse(JSON.stringify(lvl.json));
    delete j.Grid;
    c.ok(codes(validateExport({ level: j })).includes('LEVEL_INVALID'), 'a level the game rejects (mock: no Grid) -> LEVEL_INVALID');
    c.ok(validateExport({ level: lvl.json }).errors.length === 0, 'a shipped stage validates without errors');
  }
  // exportPlayable throws readable errors and can return them instead
  try { await exportPlayable({ level: lvl.json, network: 'generic', bank: AssetBank.fromFiles({}), runtimeJs: rt.code }); c.ok(false, 'empty bank must throw'); }
  catch (e) { c.ok(e instanceof ExportError && e.errors.some((x) => x.code === 'BANK_MISSING_DOC'), 'empty bank -> ExportError BANK_MISSING_DOC'); }
  {
    const r = await exportPlayable({ level: lvl.json, network: 'generic', bank: AssetBank.fromFiles({}), runtimeJs: rt.code, options: { throwOnError: false } });
    c.ok(r.report.ok === false && r.report.errors.length > 0 && r.report.errors.every((e) => e.code && e.message), 'throwOnError:false returns { code, message } errors');
  }
  {
    const r = await exportPlayable({ level: lvl.json, network: 'generic', bank, runtimeJs: rt.code, options: { throwOnError: false, validateSim: true }, settings: {} });
    c.ok(r.report.ok, `the mock game exports a shipped stage (errors ${JSON.stringify(r.report.errors)})`);
  }
  // a file the level needs is missing from the bank
  {
    const victim = 'ui/does_not_exist.png';
    const r = await exportPlayable({ level: lvl.json, network: 'generic', bank, runtimeJs: rt.code, settings: { mockMissing: victim }, options: { throwOnError: false } });
    c.ok(r.report.errors.some((e) => e.code === 'BANK_MISSING_ASSET' && e.message.includes(victim)), `a needed file missing from the bank -> BANK_MISSING_ASSET naming it (${victim})`);
    const files = new Map(bank.files); files.delete('items.json');
    const r2 = await exportPlayable({ level: lvl.json, network: 'generic', bank: AssetBank.fromFiles(files), runtimeJs: rt.code, options: { throwOnError: false } });
    c.ok(r2.report.errors.some((e) => e.code === 'BANK_MISSING_DOC' && e.message.includes('items.json')), 'a required document missing from the bank -> BANK_MISSING_DOC naming it');
  }
  // a bank backed by a base URL (the editor's dev server) fetches the collected files during the export and produces the same bytes as an in-memory bank
  {
    const fetched = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const rel = String(url).replace(/^http:\/\/bank\.test\//, '');
      fetched.push(rel);
      const f = path.join(DATA, rel);
      if (!fs.existsSync(f)) return { ok: false, status: 404 };
      const b = fs.readFileSync(f);
      return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
    };
    try {
      const args = { level: lvl.json, network: 'generic', runtimeJs: rt.code, ad: baseAd, options: { name: 'lazybank' } };
      const lazy = await exportPlayable({ ...args, bank: AssetBank.fromUrl('http://bank.test/') });
      const mem = await exportPlayable({ ...args, bank });
      c.ok(lazy.html.length === mem.html.length && lazy.html.every((v, i) => v === mem.html[i]), 'a base-URL bank exports the same bytes as an in-memory bank');
      const total = bank.paths().filter((p) => !p.startsWith('levels/')).length;
      c.ok(fetched.length >= 2 && fetched.length < total / 2, `the base-URL bank fetched only what the level needs (${fetched.length} of ${total} data files)`);
      const bad = await exportPlayable({ ...args, bank: AssetBank.fromUrl('http://bank.test/nowhere/'), options: { name: 'lazybank', throwOnError: false } });
      c.ok(bad.report.errors.length > 0 && bad.report.errors.every((e) => e.code && e.message), 'a base-URL bank that answers 404 -> readable errors, no throw');
    } finally { globalThis.fetch = realFetch; }
  }
  // every error / warning code the exporter can emit is documented
  for (const code of Object.keys(EXPORT_CODES)) c.ok(typeof EXPORT_CODES[code] === 'string' && EXPORT_CODES[code].length > 10, `EXPORT_CODES.${code} has a description`);
  // custom profile objects: zip output + size limit + external url scan
  const zipNet = {
    id: 'custom_zip', name: 'Custom zip', output: 'zip', maxBytes: 60 * 1024, head: () => '<script src="https://cdn.example.com/sdk.js"></script>', preScript: () => 'window.__x=1;',
    bodyEnd: () => '', extraFiles: () => ({ 'config.json': '{"orientation":1}' }), zipLayout: { main: 'index.html', name: '{name}.zip' }, externalAllow: [], ctaApi: 'x',
  };
  {
    const r = await exportPlayable({ level: lvl.json, network: zipNet, bank, runtimeJs: rt.code, options: { name: 'zipcase', throwOnError: false } });
    c.ok(r.main === 'zipcase.zip' && r.mime === 'application/zip', 'zip network produces name.zip');
    const z = unzipSync(r.files[r.main]);
    c.ok(z['index.html'] && z['config.json'] && strFromU8(z['config.json']) === '{"orientation":1}', 'zip holds index.html and the profile extraFiles');
    c.ok(r.report.errors.some((e) => e.code === 'SIZE_LIMIT'), 'over the profile limit -> SIZE_LIMIT');
    c.ok(r.report.warnings.some((w) => w.code === 'EXTERNAL_URL' && /cdn\.example\.com/.test(w.message)), 'external SDK tag not in externalAllow -> EXTERNAL_URL warning');
    const r2 = await exportPlayable({ level: lvl.json, network: { ...zipNet, maxBytes: 0, externalAllow: ['^https://cdn\\.example\\.com/'] }, bank, runtimeJs: rt.code, options: { name: 'zipcase', throwOnError: false } });
    c.ok(!r2.report.warnings.some((w) => w.code === 'EXTERNAL_URL'), 'allowed external SDK tag is not reported');
  }
  // text safety: Vietnamese texts, markup characters in the title, a poster
  {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const texts = { cta: 'CÀI ĐẶT NGAY', win: 'Chiến thắng </script><!-- & "quoted"' };
    const r = await exp(lvl, 'generic', { settings: { ui: { texts } }, ad: { title: 'Màn <1> & "x"', lang: 'vi', poster: png } });
    const html = new TextDecoder().decode(r.html);
    c.ok(r.report.ascii === true && /^[\x00-\x7f]*$/.test(html), 'Vietnamese / markup text in settings and title: the html stays pure ASCII');
    c.ok(/<title>M&#xe0;n &lt;1&gt; &amp; &quot;x&quot;<\/title>/.test(html), 'the title is escaped (non-ASCII as numeric entities)');
    c.ok(/<html lang="vi">/.test(html), 'ad.lang reaches <html lang>');
    const m = /window\.__PLAYABLE__=(\{[\s\S]*?\});<\/script>/.exec(html);
    let cfg = null; try { cfg = JSON.parse(m[1]); } catch (e) { /* reported below */ }
    c.ok(!!cfg, '__PLAYABLE__ is valid JSON inside the script tag');
    c.eq(cfg && cfg.settings.ui.texts, texts, 'settings.ui.texts survive the ASCII escaping unchanged (incl. "</script>" and "<!--")');
    c.ok(html.indexOf('</script><!--') === -1, 'no raw "</script>" from user text inside the page');
    c.ok(html.includes(`background-image:url(${png})`), 'the poster is the background of the loading state');
    c.ok(!r.report.warnings.some((w) => w.code === 'EXTERNAL_URL'), 'a data: poster is not an external reference');
    const bad = await exp(lvl, 'generic', { ad: { poster: 'https://example.com/p.png' }, options: { throwOnError: false } });
    c.ok(bad.report.errors.some((e) => e.code === 'AD_POSTER'), 'a poster that is not a data: URL -> AD_POSTER');
  }
  // determinism
  {
    const a = await exp(lvl, 'generic'), b = await exp(lvl, 'generic');
    c.ok(a.html.length === b.html.length && a.html.every((v, i) => v === b.html[i]), 'two exports of the same input are byte identical');
  }
  // the pack inside the html == collectAssets (+ level.json), pruned documents keep their ids, breakdown sums to the file size
  {
    const r = await exp(lvl, 'generic');
    const html = new TextDecoder().decode(r.html);
    const m = /<script type="application\/octet-stream" id="pl-assets">([^<]*)<\/script>/.exec(html);
    c.ok(!!m, 'asset pack tag present');
    const packBank = AssetBank.fromZip(b64ToBytes(m[1]));
    const col = await collectAssets({ level: lvl.json, settings: baseSettings, bank });
    const inPack = packBank.paths();
    c.eq(inPack.filter((p) => p !== 'level.json'), col.paths, 'pack paths == collectAssets paths');
    c.ok(packBank.has('level.json'), 'pack has level.json');
    const sum = r.report.breakdown.reduce((n, b) => n + b.bytes, 0);
    c.eq(sum, r.html.length, 'breakdown parts add up to the html size');
    c.ok(/id="app"/.test(html) && /id="pl-boot"/.test(html) && /name="viewport"/.test(html), 'html shell has #app, #pl-boot and a viewport meta');
    c.ok(!/\bhttps?:\/\/(?!www\.w3\.org)/i.test(html.replace(/https:\/\/(apps\.apple\.com|play\.google\.com|example\.com)[^"]*/g, '')), 'no external URL in the generic html (store URLs aside)');
  }
  // compressRuntime / b85 / embed variants produce valid, smaller or equal files
  {
    const base = await exp(lvl, 'generic');
    const comp = await exp(lvl, 'generic', { options: { compressRuntime: true } });
    const b85 = await exp(lvl, 'generic', { options: { encoding: 'b85' } });
    const js = await exp(lvl, 'generic', { options: { embed: 'js' } });
    c.ok(comp.html.length < base.html.length, `compressRuntime is smaller (${kb(comp.html.length)} < ${kb(base.html.length)} KB)`);
    c.ok(b85.html.length < base.html.length, `base85 pack is smaller (${kb(b85.html.length)} < ${kb(base.html.length)} KB)`);
    c.ok(js.html.length > 0, 'embed:js export works');
    c.ok(comp.report.warnings.some((w) => w.code === 'COMPRESSED_RUNTIME'), 'compressRuntime reports its warning');
  }
  // every profile: exports without errors / surprises, the file layout the profile declares, structure of the html
  for (const n of allNets) {
    const net = getNetwork(n.id);
    const r = await exp(lvl, n.id, { options: { name: 'My Level 1!' } });
    c.eq(r.report.errors, [], `${n.id}: export has no errors`);
    const unexpected = r.report.warnings.filter((w) => !['NET_SIZE_ADVISORY', 'AD_IOS_PLACEHOLDER'].includes(w.code));    // the test store links carry the iOS placeholder id on purpose: the exporter flags it (A5, feature 011)
    c.eq(unexpected, [], `${n.id}: no unexpected warnings`);
    c.ok(r.report.warnings.some((w) => w.code === 'AD_IOS_PLACEHOLDER'), `${n.id}: the iOS placeholder store id (id0000000000) is flagged`);
    const nm = (net.sanitizeName ? net.sanitizeName('My_Level_1') : 'My_Level_1');
    let htmlBytes = r.html;
    if (net.output === 'zip') {
      c.eq(r.main, String(net.zipLayout.name).replace('{name}', nm), `${n.id}: zip file name`);
      const z = unzipSync(r.files[r.main]);
      const mainPath = String(net.zipLayout.main).replace(/\{name\}/g, nm);
      c.ok(!!z[mainPath], `${n.id}: zip holds ${mainPath} (has ${Object.keys(z).join(', ')})`);
      c.ok(z[mainPath] && z[mainPath].length === r.html.length && z[mainPath].every((v, i) => v === r.html[i]), `${n.id}: the zipped html is the reported html`);
      for (const k of Object.keys(net.extraFiles(resolvedAd, {}) || {})) c.ok(!!z[k], `${n.id}: zip holds the profile's ${k}`);
      htmlBytes = z[mainPath] || r.html;
    } else c.eq(r.main, String(net.htmlName || '{name}.html').replace('{name}', nm), `${n.id}: html file name`);
    const text = new TextDecoder().decode(htmlBytes);
    c.ok(/^<!DOCTYPE html>/.test(text) && /<html[ >]/.test(text) && /<head>/.test(text) && /<\/head>/.test(text) && /<body>/.test(text) && /<\/body>\s*<\/html>\s*$/.test(text), `${n.id}: complete document with explicit end tags`);
    c.ok(/<meta charset="utf-8">/.test(text), `${n.id}: charset meta`);
    c.eq((text.match(/<meta[^>]*name="viewport"/g) || []).length, 1, `${n.id}: exactly one viewport meta`);
    c.ok(r.report.ascii === true, `${n.id}: the document is pure ASCII`);
    c.ok(r.report.totalBytes === r.files[r.main].length, `${n.id}: report.totalBytes is the produced file`);
    const lim = net.maxBytes || 0;
    c.ok(!lim || r.report.measuredBytes <= lim, `${n.id}: ${kb(r.report.measuredBytes)} KB <= limit ${kb(lim)} KB (basis ${net.limitBasis})`);
    // the profile's options reach the file: orientation for Google / TikTok
    if (n.id === 'google') { const o = await exp(lvl, n.id, { ad: { orientation: 'landscape' } }); c.ok(/name="ad\.orientation" content="landscape"/.test(new TextDecoder().decode(unzipSync(o.files[o.main])['index.html'])), 'google: ad.orientation meta follows ad.orientation'); }
    if (n.id === 'tiktok') { const o = await exp(lvl, n.id, { ad: { orientation: 'portrait' } }); c.eq(JSON.parse(strFromU8(unzipSync(o.files[o.main])['config.json'])).playable_orientation, 1, 'tiktok: config.json playable_orientation follows ad.orientation'); }
    // an automatic redirect on a network that forbids it is reported
    if (net.rules && net.rules.autoRedirect === 'forbidden') {
      const o = await exp(lvl, n.id, { ad: { autoCtaAfterSeconds: 5 } });
      c.ok(o.report.warnings.some((w) => /AUTO_REDIRECT|AUTO_CTA/.test(w.code)), `${n.id}: autoCtaAfterSeconds is reported as blocked`);
    }
  }
  report('unit', c);
}

/* ------------------------------------------------------------------------------------------------------------------------------ 2. browser */
const sizeRows = [];
/** advance the game by hand (the headless GL renderer is slow and shared: wall clock frames are not a reliable clock); draw=false skips rendering */
const step = (t, n, dt = 0.05) => t.evaluate(([n, dt]) => { const g = window.__playable.game; for (let i = 0; i < n; i++) g.advance(dt, false); return { phase: g.phase, t: g.sim.time }; }, [n, dt]);
const frames = (t) => t.evaluate(() => window.__playable.game.stats.frames);
const waitFrames = (t, from, more = 1, ms = 45000) => t.waitForFunction(([f, m]) => window.__playable.game.stats.frames >= f + m, [from, more], { timeout: ms, polling: 200 });

async function checkRedirects(browser, level, netInfo, mock, platform) {
  const c = new Checks('redirects');
  const adapterId = getNetwork(netInfo.id).adapter || resolveAdapterId(netInfo.id);
  const exported = await exp(level, netInfo.id, { ad: { autoCtaAfterSeconds: 3, maxInteractionsBeforeCta: 3, ctaOnFirstEnd: true, ctaOnEndDelay: 0.5, ctaThrottleMs: 200 } });
  const file = path.join(outDir, `${level.id}.${netInfo.id}.redir.html`);          // always the html (zip networks: the inner index.html)
  fs.writeFileSync(file, exported.html);
  const P = await openPlayable(browser, file, { mock, platform, viewport: { width: 640, height: 360 } });
  try {
    const st = await waitStatus(P.target, 25000);
    if (!c.ok(st.ok, `redirects: ready (${JSON.stringify(st)})`)) return c;
    const allowsAuto = await P.target.evaluate(() => window.__playable.adapter.allowsAutoCta ? window.__playable.adapter.allowsAutoCta() : true);
    const ctaCalls = async () => (await calls(P.page, P.target)).filter((x) => (mock.cta.api === 'message' ? x.api === 'message' && x.args[0] === 'download' : x.api === mock.cta.api)).length;
    const srcs = async () => (await P.target.evaluate(() => window.__playable.events.filter((e) => e.type === 'cta').map((e) => e.source)));
    // two presses: nothing yet; the third one fires 'interactions' (the redirect rules count pointer presses, the one that starts the run included)
    for (let i = 0; i < 2; i++) { await drag(P.page, { steps: 2 }); await sleep(100); }
    c.ok(!(await srcs()).includes('interactions'), 'redirects: two presses do not fire maxInteractionsBeforeCta (3)');
    await drag(P.page, { steps: 2 });
    await P.target.evaluate(() => window.__playable.game.setPaused(true));      // cheaper: the entry's own play clock (wall time) keeps running
    await sleep(300);
    c.eq((await srcs()).filter((x) => x === 'interactions').length, 1, 'redirects: the third press fires maxInteractionsBeforeCta once');
    // autoCtaAfterSeconds (play time)
    await P.target.waitForFunction(() => window.__playable.events.some((e) => e.type === 'cta' && e.source === 'auto'), null, { timeout: 15000, polling: 100 }).catch(() => {});
    await sleep(800);
    c.eq((await srcs()).filter((x) => x === 'auto').length, 1, 'redirects: autoCtaAfterSeconds fires once');
    // loss -> end card -> ctaOnFirstEnd
    await P.target.evaluate(() => { window.__playable.game.forceEnd(false); });
    await step(P.target, 120);
    try { await P.target.waitForFunction(() => window.__playable.events.some((e) => e.type === 'end-card'), null, { timeout: 20000, polling: 100 }); } catch (e) { c.ok(false, 'redirects: end card did not appear'); }
    await P.target.waitForFunction(() => window.__playable.events.some((e) => e.type === 'cta' && e.source === 'end'), null, { timeout: 10000, polling: 100 }).catch(() => {});
    await sleep(1500);
    c.eq((await srcs()).filter((x) => x === 'end').length, 1, 'redirects: ctaOnFirstEnd fires once');
    c.eq((await srcs()).length, 3, 'redirects: exactly three automatic CTAs in total');
    const n = await ctaCalls();
    c.eq(n, allowsAuto ? 3 : 0, allowsAuto ? 'redirects: three network CTA calls' : 'redirects: no network CTA call (automatic redirects are forbidden)');
    const blocked = await P.target.evaluate(() => window.__playable.adapter.info && window.__playable.adapter.info.counts ? window.__playable.adapter.info.counts.ctaBlocked : -1);
    if (!allowsAuto) c.eq(blocked, 3, 'redirects: the adapter refused the three automatic redirects of a network that forbids them');
    c.ok(P.log.errors.length === 0, 'redirects: no page errors');
    void adapterId;
  } finally { await P.close(); }
  return c;
}

async function runCombo(browser, level, netInfo, idx, deep) {
  const c = new Checks(`${level.id} / ${netInfo.id}`);
  const adapterId = getNetwork(netInfo.id).adapter || resolveAdapterId(netInfo.id);
  const mock = mockFor(adapterId);
  const allow = (getNetwork(netInfo.id).externalAllow || []).map((x) => new RegExp(x));        // the network's own mandatory SDK tags: the mock answers them
  const platform = ['android', 'ios', 'other'][idx % 3];
  const portrait = idx % 2 === 1;
  const viewport = portrait ? { width: 390, height: 780 } : { width: 800, height: 450 };
  const te0 = Date.now();
  let exported;
  try { exported = await exp(level, netInfo.id); } catch (e) { c.ok(false, `export threw: ${e.message}`); return c; }
  c.ok(exported.report.ok, `export report ok (errors: ${JSON.stringify(exported.report.errors)})`);
  const net = getNetwork(netInfo.id);
  if (net.maxBytes) c.ok(exported.report.totalBytes <= net.maxBytes, `size ${kb(exported.report.totalBytes)} KB <= limit ${kb(net.maxBytes)} KB`);
  // size variants for the table
  const variants = {};
  for (const [k, o] of [['comp', { compressRuntime: true }], ['b85', { encoding: 'b85' }]]) {
    try { variants[k] = (await exp(level, netInfo.id, { options: { ...o, throwOnError: false } })).report.totalBytes; } catch (e) { variants[k] = null; }
  }
  sizeRows.push({ level: level.id, network: netInfo.id, output: exported.mime === 'text/html' ? 'html' : 'zip', bytes: exported.report.totalBytes, html: exported.report.htmlBytes, gz: exported.report.htmlGzBytes, comp: variants.comp, b85: variants.b85, limit: exported.report.limitBytes, warnings: exported.report.warnings.length });
  // the file to open is always the html (zip networks: the inner index.html)
  const file = path.join(outDir, `${level.id}.${netInfo.id}.html`);
  fs.writeFileSync(file, exported.html);

  const P = await openPlayable(browser, file, { mock, platform, viewport, hasTouch: false });
  try {
    // --- boot
    const st = await waitStatus(P.target, 20000);
    if (!c.ok(st.ok, `ready within 20 s (${JSON.stringify(st)})`)) { for (const p of problems(P.log, { allowExternal: allow })) c.ok(false, p); return c; }
    const readyMs = st.ms;
    const err = await P.target.evaluate(() => window.__playable.error);
    c.ok(!err, `__playable.error is empty (${err})`);
    const hasGame = await P.target.evaluate(() => !!(window.__playable.game && window.__playable.game.sim && window.__playable.adapter));
    c.ok(hasGame, '__playable exposes game, sim and adapter');
    c.ok(await P.target.evaluate(() => window.__playable.adapter.id === (window.__playable.network)), 'adapter id == network id');
    // network "ready" calls
    await sleep(300);
    let cl = await calls(P.page, P.target);
    const names = () => cl.map((x) => x.api);
    for (const api of mock.lifecycle.ready) c.ok(names().includes(api), `network got '${api}' after load (calls: ${names().join(',')})`);
    if (mock.events) for (const ev of mock.events.ready) c.ok(cl.some((x) => x.api === 'ALPlayableAnalytics.trackEvent' && x.args[0] === ev), `analytics event ${ev} after load`);
    // --- persistent CTA: a double click in the same tick = one call, a later click = a second call
    const ctaCount = async () => (await calls(P.page, P.target)).filter((x) => (mock.cta.api === 'message' ? x.api === 'message' && x.args[0] === 'download' : x.api === mock.cta.api));
    const before = (await ctaCount()).length;
    await P.target.evaluate(() => { const b = document.querySelector('.pl-cta'); b.click(); b.click(); });
    await sleep(700);
    let cc = await ctaCount();
    c.eq(cc.length - before, 1, 'double click on .pl-cta inside the throttle window = one network CTA call');
    if (mock.cta.url && cc.length) c.eq(cc[cc.length - 1].args[0], expectedStore(platform), `CTA opens the ${platform} store url`);
    await P.target.click('.pl-cta', { force: true });
    await sleep(700);
    cc = await ctaCount();
    c.eq(cc.length - before, 2, 'a real click on .pl-cta later = a second CTA call');
    if (!deep) { for (const p of problems(P.log, { allowExternal: allow })) c.ok(false, p); c.readyMs = readyMs; return c; }

    // --- pointer drag starts the sim; the render loop is alive; the bot drives the sim
    await drag(P.page);
    await P.target.waitForFunction(() => window.__playable.game.phase === 'running', null, { timeout: 30000, polling: 100 }).catch(() => {});
    const run1 = await P.target.evaluate(() => ({ phase: window.__playable.game.phase, t: window.__playable.game.sim.time, started: window.__playable.adapter.info.started, f: window.__playable.game.stats.frames }));
    c.eq(run1.phase, 'running', 'pointer drag starts the run');
    c.ok(run1.started === true, 'adapter.start() was called');
    for (const api of mock.lifecycle.start) c.ok((await calls(P.page, P.target)).some((x) => x.api === api), `network got '${api}' at start`);
    if (mock.events) for (const ev of mock.events.start) c.ok((await calls(P.page, P.target)).some((x) => x.api === 'ALPlayableAnalytics.trackEvent' && x.args[0] === ev), `analytics event ${ev} at start`);
    try { await waitFrames(P.target, run1.f, 2); c.ok(true, 'render loop runs'); } catch (e) { c.ok(false, 'render loop does not advance (frames)'); }
    await P.target.evaluate(() => window.__playable.game.setBot({ skill: 0.8 }));
    const s1 = await step(P.target, 40);
    c.ok(s1.t > run1.t + 1.5, `bot run advances the sim (${run1.t.toFixed(2)} -> ${s1.t.toFixed(2)})`);
    // --- pause: host viewability (MRAID / dapi / Vungle) or page visibility; frames stop, resume continues
    const hostPause = ['mraid', 'unity', 'applovin', 'liftoff', 'inmobi', 'ironsource', 'vungle'].includes(mock.id);
    if (hostPause) await P.target.evaluate(() => window.__host.viewable(false));
    else await P.target.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await sleep(2500);                                                   // a frame that was already running may still finish
    const f1 = await frames(P.target);
    await sleep(3500);
    const f2 = await frames(P.target);
    c.ok(await P.target.evaluate(() => window.__playable.game.paused === true), 'game is paused when the ad is not viewable');
    c.eq(f2, f1, 'no frames advance while paused');
    if (hostPause) await P.target.evaluate(() => window.__host.viewable(true));
    else await P.target.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    try { await waitFrames(P.target, f2, 1); c.ok(true, 'frames resume when viewable again'); } catch (e) { c.ok(false, 'frames did not resume after the ad became viewable'); }
    c.ok(await P.target.evaluate(() => window.__playable.game.paused === false), 'game.paused is false again');

    // --- forced loss -> end card, network "end" calls (the loop is switched off for speed, the sim is stepped by hand)
    await P.target.evaluate(() => { const g = window.__playable.game; g.setPaused(true); g.setBot(null); g.forceEnd(false); });
    await step(P.target, 120);
    let card = true;
    try { await P.target.waitForFunction(() => window.__playable.events.some((e) => e.type === 'end-card'), null, { timeout: 20000, polling: 100 }); } catch (e) { card = false; }
    c.ok(card, 'end card appears after a loss');
    await sleep(600);
    c.ok(await P.target.evaluate(() => !!document.querySelector('.pl-end:not(.pl-hide) .pl-btn.big')), 'end card shows the CTA button');
    cl = await calls(P.page, P.target);
    if (mock.id === 'mintegral') c.eq(cl.filter((x) => x.api === 'gameEnd').length, 1, 'Mintegral gameEnd called once');
    if (mock.id === 'vungle') c.eq(cl.filter((x) => x.api === 'message' && x.args[0] === 'complete').length, 1, "Vungle postMessage('complete') once");
    if (mock.events) for (const ev of mock.events.endLoss) c.ok(cl.some((x) => x.api === 'ALPlayableAnalytics.trackEvent' && x.args[0] === ev), `analytics event ${ev} at the end`);
    const endCount = await P.target.evaluate(() => window.__playable.events.filter((e) => e.type === 'end').length);
    c.eq(endCount, 1, 'end hook fired once');
    // --- end card CTA
    const b4 = (await ctaCount()).length;
    await sleep(500);
    await P.target.click('.pl-end .pl-btn.big', { force: true });
    await sleep(1500);
    c.eq((await ctaCount()).length - b4, 1, 'end card CTA = one network CTA call');
    // --- retry returns to the ready state
    if (await P.target.evaluate(() => !!document.querySelector('.pl-retry'))) {
      await P.target.click('.pl-retry', { force: true });
      await P.target.waitForFunction(() => window.__playable.game.phase !== 'lost' && window.__playable.game.phase !== 'won', null, { timeout: 20000, polling: 100 }).catch(() => {});
      const ph = await P.target.evaluate(() => window.__playable.game.phase);
      c.ok(ph === 'ready' || ph === 'running', `retry restarts the level (phase ${ph})`);
      c.ok(await P.target.evaluate(() => !document.querySelector('.pl-end:not(.pl-hide)')), 'end card is gone after retry');
    }
    for (const p of problems(P.log, { allowExternal: allow })) c.ok(false, p);
  } finally { await P.close(); }
  c.ms = Date.now() - te0;
  return c;
}

/**
 * The exporter runs in the editor (a browser): bundle src/export/exporter.js for the browser, run it in Chromium against a bank that is backed by a base URL
 * (the dev server: the files are fetched during the export) and compare the produced files byte for byte with the Node export.
 */
async function checkBrowserExporter(browser, level) {
  const c = new Checks('browser exporter');
  const { build } = await import('esbuild');
  const entry = `export { exportPlayable, validateExport, listNetworks } from ${JSON.stringify(path.join(ROOT, 'src/export/exporter.js'))}; export { AssetBank } from ${JSON.stringify(path.join(ROOT, 'src/engine/bank.js'))}; import ${JSON.stringify(path.join(ROOT, 'src/game-mock/index.js'))};`;
  const built = await build({ stdin: { contents: entry, resolveDir: ROOT, loader: 'js' }, bundle: true, format: 'iife', globalName: '__exp', platform: 'browser', target: 'es2020', write: false, logLevel: 'silent' });
  const code = built.outputFiles[0].text;
  const bctx = await browser.newContext();
  const page = await bctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  let fetched = 0;
  await page.route('http://bank.test/**', async (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\//, ''));
    const f = path.join(DATA, rel);
    const headers = { 'access-control-allow-origin': '*' };
    if (!fs.existsSync(f)) { await route.fulfill({ status: 404, headers, body: '' }); return; }
    fetched++;
    await route.fulfill({ status: 200, headers, body: fs.readFileSync(f) });
  });
  try {
    await page.goto('about:blank');
    await page.addScriptTag({ content: code });
    for (const network of ['generic', 'google']) {          // one html network, one zip network
      const res = await page.evaluate(async ([rtCode, lv, ad, network]) => {
        const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
        const bank = window.__exp.AssetBank.fromUrl('http://bank.test/');
        const stages = [];
        const r = await window.__exp.exportPlayable({ level: lv, network, bank, runtimeJs: rtCode, ad, options: { name: 'inbrowser', onProgress: (st) => stages.push(st) } });
        return { main: r.main, mime: r.mime, b64: toB64(r.files[r.main]), ok: r.report.ok, stages, errors: r.report.errors, nets: window.__exp.listNetworks().length };
      }, [rt.code, level.json, baseAd, network]);
      const ref = await exp(level, network, { options: { name: 'inbrowser' } });
      const got = Buffer.from(res.b64, 'base64');
      const want = Buffer.from(ref.files[ref.main]);
      c.ok(res.ok && res.errors.length === 0, `${network}: the in-browser export has no errors (${JSON.stringify(res.errors)})`);
      c.ok(res.main === ref.main && res.mime === ref.mime, `${network}: same file name and type (${res.main})`);
      c.ok(got.length === want.length && got.equals(want), `${network}: the file exported in the browser is byte identical to the Node export (${got.length} vs ${want.length} bytes)`);
      c.ok(res.stages.includes('collect') && res.stages.includes('pack') && res.stages.includes('assemble'), `${network}: onProgress reports the stages (${res.stages.join(',')})`);
      c.eq(res.nets, allNets.length, `${network}: listNetworks() in the browser`);
    }
    c.ok(fetched >= 2, `the files were fetched from the base URL (${fetched} requests)`);
    for (const e of errs) c.ok(false, 'page: ' + e);
  } finally { await bctx.close(); }
  return c;
}

/** export options that change how the file is assembled must still boot and work: compressed runtime, base85, js-string pack, data: URLs */
async function checkVariant(browser, level, label, options) {
  const c = new Checks(`variant ${label}`);
  const exported = await exp(level, 'generic', { options: { ...options, name: `${level.id}.v_${label}` } });
  const file = path.join(outDir, exported.main);
  fs.writeFileSync(file, exported.html);
  const mock = mockFor('generic');
  const P = await openPlayable(browser, file, { mock, viewport: { width: 480, height: 270 } });
  try {
    const st = await waitStatus(P.target, 40000);
    c.ok(st.ok, `variant ${label}: ready (${JSON.stringify(st)})`);
    if (st.ok) {
      const n0 = (await calls(P.page, P.target)).filter((x) => x.api === 'window.open').length;
      await P.target.click('.pl-cta', { force: true });
      await sleep(700);
      c.eq((await calls(P.page, P.target)).filter((x) => x.api === 'window.open').length - n0, 1, `variant ${label}: CTA opens the store once`);
      const mode = await P.target.evaluate(() => ({ urlMode: window.__playable.bank.urlMode, b: window.__playable.config.build }));
      c.eq(mode.b.compressed, !!options.compressRuntime, `variant ${label}: build.compressed`);
      if (options.urlMode === 'data') {
        const srcs = await P.target.evaluate(() => [...document.querySelectorAll('img')].map((i) => i.src.slice(0, 5)));
        c.ok(srcs.every((x) => x === 'data:'), `variant ${label}: every <img> source is a data: URL (${srcs.length} images)`);
      }
    }
    for (const p of problems(P.log)) c.ok(false, p);
  } finally { await P.close(); }
  return c;
}

/** a profile object (not in networks.js) works: its id picks the adapter (`mraid_myhost` -> MRAID), its markup and file layout are used */
async function checkCustomProfile(browser, level) {
  const c = new Checks('custom profile');
  const net = {
    id: 'mraid_myhost', name: 'My MRAID host', output: 'html', maxBytes: 5 * 1000 * 1000, ctaApi: 'mraid.open(storeUrl)', externalAllow: ['^mraid\\.js$'],
    head: () => '<meta name="x-myhost" content="1"><script src="mraid.js"></script>', preScript: () => 'window.__myhost=1;', bodyEnd: () => '<!-- end -->', extraFiles: () => ({}),
    rules: { autoRedirect: 'forbidden' },
  };
  const exported = await exp(level, net, { options: { name: `${level.id}.custom` } });
  c.ok(exported.report.ok, `custom profile exports (${JSON.stringify(exported.report.errors)})`);
  c.ok(!exported.report.warnings.some((w) => w.code === 'EXTERNAL_URL'), 'its mraid.js tag is allowed by its externalAllow');
  const text = new TextDecoder().decode(exported.html);
  c.ok(/x-myhost/.test(text) && /window\.__myhost=1;/.test(text) && /<!-- end -->/.test(text), 'head / preScript / bodyEnd of the profile are in the file');
  const file = path.join(outDir, exported.main);
  fs.writeFileSync(file, exported.html);
  const mock = mockFor('mraid');
  const P = await openPlayable(browser, file, { mock, viewport: { width: 480, height: 270 } });
  try {
    const st = await waitStatus(P.target, 40000);
    c.ok(st.ok, `custom profile: ready (${JSON.stringify(st)})`);
    if (st.ok) {
      c.eq(await P.target.evaluate(() => [window.__playable.network, window.__playable.adapter.info.sdk, window.__myhost]), ['mraid_myhost', 'mraid', 1], 'custom profile: the MRAID adapter is chosen by the id and the preScript ran');
      await P.target.click('.pl-cta', { force: true });
      await sleep(700);
      const open = (await calls(P.page, P.target)).filter((x) => x.api === 'mraid.open');
      c.eq(open.length, 1, 'custom profile: the CTA calls mraid.open once');
    }
    for (const p of problems(P.log)) c.ok(false, p);
  } finally { await P.close(); }
  return c;
}

if (!flag('no-browser')) {
  const browser = await launch();
  let idx = 0;
  try {
    if (levelsSel.length) report('exporter in the browser (base URL bank)', await checkBrowserExporter(browser, levelsSel[0]));
    for (const level of levelsSel) {
      for (const net of netsSel) {
        const isGeneric = net.id === 'generic';
        const deep = flag('deep-all') || isGeneric || level === levelsSel[0];
        const c = await runCombo(browser, level, net, idx++, deep);
        report(`${level.id} / ${net.id}${deep ? ' (deep)' : ''} ${c.ms ? Math.round(c.ms / 1000) + ' s' : ''}`, c);
        if (deep && (flag('deep-all') || isGeneric || level === levels[0])) {
          // redirect rules: level 1 x every network and every level x generic
          if (isGeneric || level === levels[0]) {
            const r = await checkRedirects(browser, level, net, mockFor(getNetwork(net.id).adapter || resolveAdapterId(net.id)), ['android', 'ios', 'other'][idx % 3]);
            report(`${level.id} / ${net.id} redirects`, r);
          }
        }
      }
    }
    if (!flag('no-variants') && levelsSel.length) {
      for (const [label, o] of [['compress', { compressRuntime: true }], ['b85', { encoding: 'b85' }], ['jsstring', { embed: 'js' }], ['dataurl', { urlMode: 'data' }]]) {
        report(`variant ${label} (${levelsSel[0].id})`, await checkVariant(browser, levelsSel[0], label, o));
      }
    }
    if (levelsSel.length && !flag('no-variants')) report('custom profile object', await checkCustomProfile(browser, levelsSel[0]));
  } finally { await browser.close(); }
}

/* ------------------------------------------------------------------------------------------------------------------------------ 3. table */
if (sizeRows.length) {
  const lv = [...new Set(sizeRows.map((r) => r.level))];
  const nets = [...new Set(sizeRows.map((r) => r.network))];
  const lines = [`| network | file | limit KB | ${lv.map((l) => l.replace(/^/, 'S')).join(' | ')} |`, `|---|---|---:|${lv.map(() => '---:').join('|')}|`];
  for (const n of nets) {
    const rs = lv.map((l) => sizeRows.find((r) => r.level === l && r.network === n));
    const lim = rs.find((r) => r)?.limit;
    lines.push(`| ${n} | ${rs.find((r) => r)?.output} | ${lim ? kb(lim) : '-'} | ${rs.map((r) => (r ? `${kb(r.bytes)} (${r.comp ? kb(r.comp) : '-'} / ${r.b85 ? kb(r.b85) : '-'})` : '-')).join(' | ')} |`);
  }
  lines.push('', 'Cells: file KB (runtime deflated inside the file / base85 pack) - the first number is the default export.');
  const table = lines.join('\n');
  console.log('\n' + table);
  if (arg('table')) fs.writeFileSync(path.resolve(arg('table')), table + '\n');
}
console.log(`\n${failures ? 'FAILED' : 'PASSED'}: ${failures} failure(s) in ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(failures ? 1 : 0);
