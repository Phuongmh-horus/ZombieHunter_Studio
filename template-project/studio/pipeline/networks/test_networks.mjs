// Static tests of the ad-network profiles (src/export/networks.js) and of the adapter bundle (src/playable/ads.js). No browser needed.
//
//   node pipeline/networks/test_networks.mjs [--export]
//
// --export additionally runs the REAL exporter (src/export/exporter.js + build/runtime.mjs + data/) for the first level x every profile and applies the profile's own
// validateOutput() plus the exporter's scanners to the produced files (slow: builds the runtime; pipeline/export/test_export.mjs covers the same ground end to end).
//
// What is checked:
//   * profile shape (docs/ROUND2.md section D), frozen registry, getNetwork / listNetworks / aliases
//   * every snippet that ships inside an export: ASCII only, no "</script", ES5 syntax for the preScript / head scripts, no forbidden API token
//     (src/export/validate.js FORBIDDEN_TOKENS), no external URL except the profile's externalAllow (src/export/validate.js scanExternalRefs)
//   * the adapter bundle contains none of the literals that networks reject: the XHR object name and the MRAID script file name (Moloco / Meta / TikTok),
//     document.location.reload (Vungle), window.location (Liftoff / Vungle), storage / eval APIs, http(s) URLs
//   * ads.js and networks.js agree (auto redirect policy, strategy ids)
//   * checkAdConfig / validateOutput behave as documented in the profile notes
import { build, transformSync } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as N from '../../src/export/networks.js';
import { ADAPTER_META, ADAPTER_IDS, resolveAdapterId } from '../../src/playable/ads.js';
import { scanExternalRefs, scanForbidden } from '../../src/export/validate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WITH_EXPORT = process.argv.includes('--export');

let nOk = 0;
const fails = [];
const ok = (c, m) => { nOk++; if (!c) fails.push(m); return !!c; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
const section = (s) => console.log('# ' + s);

const IDS = N.NETWORK_IDS;
const AD_VARIANTS = [{}, { orientation: 'portrait' }, { orientation: 'landscape' }, { orientation: 'auto', storeUrls: { ios: 'https://apps.apple.com/app/id1', android: 'https://play.google.com/store/apps/details?id=a.b', default: '' } }];
const ctx = { name: 'sample', title: 'Sample', levelId: 'stage_1', encoding: 'b85', compressed: false };

/** a JS source with its string literals blanked out (crude, enough for our snippets: no regex literals, no template strings) */
const stripStrings = (js) => js.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""');
const scriptBodies = (html) => [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).filter((b) => b.trim());

/* ------------------------------------------------------------------------------------------------------------------------------ shape */

section('profile shape');
{
  eq(IDS.length, new Set(IDS).size, 'unique ids');
  for (const id of ['generic', 'mraid', 'applovin', 'unity', 'ironsource', 'mintegral', 'vungle', 'facebook', 'google', 'tiktok', 'moloco']) ok(IDS.includes(id), `priority network '${id}' has a profile`);
  ok(Object.isFrozen(N.NETWORKS), 'NETWORKS is frozen');
  for (const id of IDS) {
    const n = N.getNetwork(id);
    const w = (m) => `${id}: ${m}`;
    ok(Object.isFrozen(n), w('profile frozen'));
    eq(n.id, id, w('id'));
    ok(typeof n.name === 'string' && n.name.length > 2, w('name'));
    ok(['html', 'zip'].includes(n.output), w('output'));
    ok(Number.isFinite(n.maxBytes) && n.maxBytes >= 1e6 && n.maxBytes <= 6e6, w(`maxBytes plausible (${n.maxBytes})`));
    ok(['file', 'zip', 'unzipped'].includes(n.limitBasis), w('limitBasis'));
    ok(n.output === 'zip' || n.limitBasis === 'file', w('an html export is measured as a file'));
    ok(Number.isFinite(n.warnBytes) && n.warnBytes >= 0 && (!n.warnBytes || n.warnBytes < n.maxBytes), w('warnBytes below maxBytes'));
    ok(n.specChecked === null || (n.specChecked.date === N.SPEC_DATE && /^https:\/\//.test(n.specChecked.source)), w('specChecked { date, source } | null'));
    if (id !== 'generic') ok(n.specChecked !== null, w('a spec source is named'));
    ok(Array.isArray(n.notes) && n.notes.length >= 1 && n.notes.every((x) => typeof x === 'string' && x.length > 10), w('notes'));
    for (const f of ['head', 'preScript', 'bodyEnd', 'extraFiles']) ok(typeof n[f] === 'function', w(f + ' is a function'));
    ok(n.zipLayout && typeof n.zipLayout.main === 'string' && typeof n.zipLayout.name === 'string', w('zipLayout'));
    ok(/^[A-Za-z0-9._\-\/{}]+$/.test(n.zipLayout.main) && !n.zipLayout.main.startsWith('/'), w('zipLayout.main is a relative ASCII path'));
    ok(/\.zip$/.test(n.zipLayout.name), w('zipLayout.name ends with .zip'));
    ok(n.output !== 'html' || /^[A-Za-z0-9._\-{}]+\.html$/.test(n.htmlName), w(`htmlName (${n.htmlName})`));
    ok(Array.isArray(n.externalAllow) && n.externalAllow.every((r) => typeof r === 'string' && (() => { try { new RegExp(r); return true; } catch (e) { return false; } })()), w('externalAllow = valid regex strings'));
    ok(typeof n.ctaApi === 'string' && n.ctaApi.length > 3, w('ctaApi'));
    ok(['high', 'medium', 'low'].includes(n.confidence), w('confidence'));
    ok(ADAPTER_IDS.includes(n.adapter), w(`adapter strategy '${n.adapter}' exists in ads.js`));
    eq(resolveAdapterId(id), n.adapter, w('ads.js resolves the profile id to the profile adapter'));
    ok(['forbidden', 'discouraged', 'allowed'].includes(n.rules.autoRedirect), w('rules.autoRedirect'));
    eq(ADAPTER_META[n.adapter].autoRedirect, n.rules.autoRedirect, w('auto redirect policy agrees with ads.js'));
    eq(ADAPTER_META[n.adapter].domAfterSdkReady, n.rules.domAfterReady === true, w('domAfterReady agrees with ads.js'));
    ok(Array.isArray(n.lifecycle) && n.lifecycle.length >= 1, w('lifecycle described'));
    ok(Array.isArray(n.sources) && (id === 'generic' || n.sources.length >= 1), w('sources listed'));
    for (const s of n.sources) {
      ok(/^https:\/\//.test(s.url) && ['official', 'official-unreadable', 'secondary', 'code'].includes(s.kind) && s.checked === N.SPEC_DATE && typeof s.what === 'string', w(`source entry ${s.url}`));
    }
    if (id !== 'generic') ok(n.sources.some((s) => s.kind === 'official' || s.kind === 'official-unreadable'), w('at least one official source (readable or not)'));
    if (n.confidence === 'high' && id !== 'generic') ok(n.sources.some((s) => s.kind === 'official'), w('high confidence needs a readable official source'));
    for (const r of [...n.rules.forbid, ...n.rules.require]) ok(typeof r.pattern === 'string' && typeof r.why === 'string' && (() => { try { new RegExp(r.pattern, r.flags || ''); return true; } catch (e) { return false; } })(), w(`rule ${r.pattern}`));
    for (const o of n.options) ok(typeof o.key === 'string' && typeof o.doc === 'string', w('option entries'));
    for (const p of n.preview) ok(/^https:\/\//.test(p.url) && p.name, w('preview entries'));
    ok(JSON.parse(JSON.stringify(n.rules)).autoRedirect === n.rules.autoRedirect, w('rules are JSON serialisable'));
  }
}

section('registry: getNetwork / aliases / listNetworks');
{
  let err = null;
  try { N.getNetwork('nope'); } catch (e) { err = e; }
  ok(err && err.code === 'NETWORK_UNKNOWN' && /nope/.test(err.message) && /mintegral/.test(err.message), 'unknown id throws a readable coded error');
  eq(N.getNetwork().id, 'generic', 'default network');
  eq(N.getNetwork('').id, 'generic', 'empty id');
  for (const [a, id] of [['Meta', 'facebook'], ['pangle', 'tiktok'], ['LevelPlay', 'ironsource'], ['google_ads', 'google'], ['mtg', 'mintegral'], ['mintegral-zip', 'mintegral_zip'], ['liftoff_monetize', 'vungle'], ['mraid3', 'mraid'], ['MRAID', 'mraid']]) eq(N.resolveNetworkId(a), id, `alias ${a}`);
  eq(N.resolveNetworkId('zzz'), null, 'resolveNetworkId(unknown)');
  const l = N.listNetworks();
  eq(l.map((x) => x.id), IDS, 'listNetworks order');
  for (const x of l) ok(x.id && x.name && x.output && x.maxBytes && x.limitBasis && x.confidence, `listNetworks entry ${x.id}`);
  ok(JSON.stringify(l).length < 20000, 'listNetworks is a small JSON summary');
}

/* ------------------------------------------------------------------------------------------------------------------------------ snippets */

section('snippets that ship inside the export');
{
  for (const id of IDS) {
    const n = N.getNetwork(id);
    for (const ad of AD_VARIANTS) {
      const head = n.head(ad, ctx), pre = n.preScript(ad, ctx), end = n.bodyEnd(ad, ctx), files = n.extraFiles(ad, ctx);
      const w = (m) => `${id} ${JSON.stringify(ad.orientation || 'default')}: ${m}`;
      ok(typeof head === 'string' && typeof pre === 'string' && typeof end === 'string' && files && typeof files === 'object', w('types'));
      const all = head + '\n' + pre + '\n' + end;
      ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(all), w('ASCII only'));
      for (const [k, v] of Object.entries(files)) ok(typeof v === 'string' ? /^[\x09\x0a\x0d\x20-\x7e]*$/.test(v) : v instanceof Uint8Array, w(`extra file ${k}`));
      ok(!/<\/script/i.test(head.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')) , w('no stray </script in head'));
      ok(!/<!--/.test(all), w('no HTML comment'));
      eq(scanForbidden(all), [], w('no forbidden API token'));
      eq(scanExternalRefs(all, n.externalAllow, []), [], w('no external reference outside externalAllow'));
      // every inline script of the snippets: ES5 only (old webviews: Vungle / Mintegral / Pangle report ES5 only) and parseable
      const bodies = scriptBodies(head + '\n' + (/^\s*<script/i.test(pre) ? pre : pre ? `<script>${pre}</script>` : '') + '\n' + end);
      for (const b of bodies) {
        let msg = '';
        try { transformSync(b, { target: 'es5', loader: 'js', logLevel: 'silent' }); } catch (e) { msg = (e.errors && e.errors[0] && e.errors[0].text) || e.message; }
        ok(!msg, w(`ES5 transform: ${msg}`));
        const s = stripStrings(b);
        ok(!/=>|`|\.\.\.|\*\*|(?<![.\w$])(let|const|class|async|await)(?![\w$])/.test(s), w('ES5: no arrow / template / spread / let / const / class / async'));
        try { new Function(b); } catch (e) { ok(false, w('snippet does not parse: ' + e.message)); }
      }
      if (n.output === 'html') ok(Object.keys(files).length === 0, w('html networks have no extra files'));
    }
  }
  // mandatory SDK tags as documented
  const g = N.getNetwork('google').head({});
  ok(g.includes('<script type="text/javascript" src="https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js"></script>'), 'google: exitapi.js is a literal script tag in the head');
  ok(/<meta name="ad\.orientation" content="portrait,landscape">/.test(g), 'google: ad.orientation meta');
  const t = N.getNetwork('tiktok');
  eq(t.preScript({}, ctx), '<script src="https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js"></script>', 'tiktok: SDK tag (lower-case path) comes through preScript (before the runtime)');
  ok(t.preScript({ tiktok: { sdkUrl: 'https://example.com/x.js' } }, ctx).includes('https://example.com/x.js'), 'tiktok: sdkUrl option');
  eq(Object.keys(t.extraFiles({})), ['config.json'], 'tiktok: config.json');
  eq(JSON.parse(t.extraFiles({ tiktok: { config: { playable_languages: ['en'] } } })['config.json']), { playable_orientation: 0, playable_languages: ['en'] }, 'tiktok: config option merged');
  const v = N.getNetwork('vungle').preScript({}, ctx);
  ok(v.includes("parent.postMessage('download','*')") && v.includes("parent.postMessage('complete','*')"), "vungle: literal parent.postMessage('download','*') for the Creative Verifier");
  ok(v.includes('ad-event-pause') && v.includes('ad-event-resume'), 'vungle: pause / resume events');
  const m = N.getNetwork('mintegral').head({});
  ok(/function gameStart\(\)/.test(m) && /function gameClose\(\)/.test(m) && /name="viewport"/.test(m), 'mintegral: gameStart / gameClose / viewport meta');
  ok(!/mraid\.js/.test(N.getNetwork('moloco').head({})) && !/mraid\.js/.test(N.getNetwork('facebook').head({})) && !/mraid\.js/.test(t.head({})), 'meta / moloco / tiktok: no mraid.js tag');
  for (const id of ['mraid', 'unity', 'inmobi']) ok(N.getNetwork(id).head({}).includes('<script src="mraid.js"></script>'), `${id}: mraid.js tag`);
  ok(!N.getNetwork('applovin').head({}).includes('mraid.js') && N.getNetwork('applovin').head({ applovin: { mraidScript: true } }).includes('mraid.js'), 'applovin: mraid.js tag only on request');
  ok(!N.getNetwork('liftoff').head({}).includes('mraid.js') && N.getNetwork('liftoff').head({ extra: { liftoff: { mraidScript: true } } }).includes('mraid.js'), 'liftoff: mraid.js tag only on request (ad.extra.liftoff)');
  ok(!N.getNetwork('unity').head({ unity: { mraidScript: false } }).includes('mraid.js'), 'unity: mraidScript:false removes the tag');
  // escape hatches
  const eh = N.getNetwork('mintegral');
  ok(eh.head({ mintegral: { headHtml: '<meta name="x" content="1">' } }).includes('<meta name="x" content="1">'), 'headHtml escape hatch');
  ok(/^<script src="[^"]+"><\/script>\n<script>var q=1<\/script>$/.test(N.getNetwork('tiktok').preScript({ tiktok: { preScriptJs: 'var q=1' } }, ctx)), 'preScriptJs appended to markup as a script element');
  ok(N.getNetwork('vungle').preScript({ vungle: { preScriptJs: 'var q=1' } }, ctx).endsWith(';\nvar q=1'), 'preScriptJs appended to raw JS');
  ok(N.getNetwork('google').bodyEnd({ bodyEndHtml: '<i></i>' }) === '<i></i>', 'bodyEndHtml (top level)');
  // the DAPI loader is a verbatim copy of an MIT source: attribution present in networks.js
  const src = fs.readFileSync(path.join(ROOT, 'src/export/networks.js'), 'utf8');
  ok(/MIT, Copyright \(c\) 2025-present Smoud/.test(src), 'the MIT attribution of the DAPI loader is in networks.js');
  ok(N.DAPI_LOADER_JS.includes('DAPI_SERVICE:') && N.DAPI_LOADER_JS.includes('DAPI_AD:') && N.DAPI_LOADER_JS.includes('connection.getDapiUrl') && N.DAPI_LOADER_JS.includes('isDemoDapi'), 'DAPI loader keeps the protocol names');
}

/* ------------------------------------------------------------------------------------------------------------------------------ adapter bundle */

section('adapter bundle (src/playable/ads.js) literals');
let ADS_MIN = '';
{
  const min = await build({ entryPoints: [path.join(ROOT, 'src/playable/ads.js')], bundle: true, format: 'iife', globalName: 'A', target: 'es2019', minify: true, write: false, logLevel: 'silent' });
  const raw = await build({ entryPoints: [path.join(ROOT, 'src/playable/ads.js')], bundle: true, format: 'iife', globalName: 'A', target: 'es2019', minify: false, write: false, logLevel: 'silent', legalComments: 'none' });
  ADS_MIN = min.outputFiles[0].text;
  const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
  const RAW = stripComments(raw.outputFiles[0].text);
  const FORBID = [
    ['XMLHttpRequest', /XMLHttpRequest/], ['mraid.js', /mraid\.js/i], ['location.reload', /location\s*\.\s*reload/], ['.reload(', /\.reload\s*\(/], ['window.location', /window\s*\.\s*location/],
    ['document.location', /document\s*\.\s*location/], ['location.href', /location\s*\.\s*href/], ['window.open', /window\s*\.\s*open\b/], ['localStorage', /localStorage/], ['sessionStorage', /sessionStorage/], ['indexedDB', /indexedDB/],
    ['document.cookie', /document\.cookie/], ['eval(', /(^|[^\w$.])eval\s*\(/], ['new Function', /new\s+Function/], ['sendBeacon', /sendBeacon/], ['WebSocket', /WebSocket/], ['importScripts', /importScripts/],
    ['fetch(', /(^|[^\w$.])fetch\s*\(/], ['iframe', /iframe/i], ['alert(', /(^|[^\w$.])alert\s*\(/], ['http(s) URL', /https?:\/\//i], ['document.write', /document\.write/],
  ];
  for (const [label, re] of FORBID) {
    ok(!re.test(ADS_MIN), `minified ads.js bundle must not contain ${label}`);
    ok(!re.test(RAW), `ads.js code (comments removed) must not contain ${label}`);
  }
  ok(ADS_MIN.length < 30000, `adapter bundle is small (${ADS_MIN.length} bytes minified)`);
  eq(scanForbidden(ADS_MIN), [], 'validate.js FORBIDDEN_TOKENS');
}

/* ------------------------------------------------------------------------------------------------------------------------------ checkAdConfig */

section('checkAdConfig');
{
  const codes = (id, ad) => N.checkAdConfig(id, ad).map((f) => f.code);
  eq(codes('mintegral', {}), [], 'clean config -> no finding');
  eq(codes('moloco', { orientation: 'auto', storeUrls: { default: 'https://x.y/z' } }), [], 'clean config (moloco)');
  eq(codes('nope', {}), ['NETWORK_UNKNOWN'], 'unknown network');
  eq(N.checkAdConfig('nope', {})[0].severity, 'error', 'unknown network is an error');
  eq(codes('applovin', { autoCtaAfterSeconds: 5 }), ['AUTO_CTA_FORBIDDEN'], 'applovin: auto CTA forbidden');
  eq(codes('applovin', { autoCtaAfterSeconds: 5, applovin: { forceAutoCta: true } }), [], 'applovin: forceAutoCta silences it');
  eq(codes('applovin', { ctaOnFirstEnd: true, maxInteractionsBeforeCta: 3 }), ['AUTO_CTA_FORBIDDEN'], 'applovin: one finding listing every option');
  ok(/ctaOnFirstEnd/.test(N.checkAdConfig('applovin', { ctaOnFirstEnd: true, maxInteractionsBeforeCta: 3 })[0].message) && /maxInteractionsBeforeCta=3/.test(N.checkAdConfig('applovin', { ctaOnFirstEnd: true, maxInteractionsBeforeCta: 3 })[0].message), 'message names the options');
  eq(codes('mintegral', { autoCtaAfterSeconds: 5 }), ['AUTO_CTA_DISCOURAGED'], 'mintegral: discouraged');
  eq(codes('generic', { autoCtaAfterSeconds: 5, ctaOnFirstEnd: true }), [], 'generic: allowed');
  eq(N.checkAdConfig('applovin', { autoCtaAfterSeconds: 5 })[0].severity, 'warning', 'AUTO_CTA_FORBIDDEN is a warning (the adapter refuses at run time)');
  eq(codes('unity', { orientation: 'portrait' }), ['NET_ORIENTATION_NOTE'], 'unity: both orientations documented');
  eq(N.checkAdConfig('unity', { orientation: 'portrait' })[0].severity, 'info', 'orientation note is informational');
  eq(codes('google', { orientation: 'portrait' }), [], 'google: orientation reaches the meta tag');
  eq(codes('tiktok', { orientation: 'landscape' }), [], 'tiktok: orientation reaches config.json');
  eq(codes('unity', { storeUrls: { ios: 'https://itunes.apple.com/app/id1' } }), ['NET_STORE_URL_HOST'], 'unity: itunes.apple.com');
  eq(codes('mintegral', { mraidScript: 'yes' }), ['NET_OPTION_INVALID'], 'mraidScript must be boolean');
  eq(codes('moloco', { moloco: { mraidScript: true } }), ['NET_MRAID_SCRIPT_IGNORED'], 'moloco ignores mraidScript');
  eq(codes('applovin', { applovin: { mraidScript: true } }), [], 'applovin honours mraidScript');
  eq(codes('ironsource', { ironsource: { protocol: 'xx' } }), ['NET_OPTION_INVALID'], 'ironsource protocol');
  eq(codes('ironsource', { ironsource: { protocol: 'dapi' } }), [], 'ironsource protocol dapi');
  eq(codes('tiktok', { tiktok: { sdkUrl: 'http://x/y.js', config: [] } }), ['NET_OPTION_INVALID', 'NET_OPTION_INVALID'], 'tiktok options');
  eq(codes('google', { google: { headHtml: 5 } }), ['NET_OPTION_INVALID'], 'headHtml must be a string');
  eq(codes('liftoff', { extra: { liftoff: { forceAutoCta: true } }, autoCtaAfterSeconds: 3 }), [], 'options are also read from ad.extra.<id>');
  ok(Object.keys(N.NETWORK_CODES).every((k) => typeof N.NETWORK_CODES[k] === 'string'), 'NETWORK_CODES documented');
  for (const id of IDS) for (const f of N.checkAdConfig(id, { autoCtaAfterSeconds: 4, orientation: 'portrait' })) ok(f.code in N.NETWORK_CODES, `${id}: finding code ${f.code} is documented in NETWORK_CODES`);
}

/* ------------------------------------------------------------------------------------------------------------------------------ validateOutput */

section('validateOutput');
{
  const te = new TextEncoder();
  const mk = (n) => new Uint8Array(n);
  /** a minimal valid page of a profile: the exporter's skeleton + the profile's own snippets (so every `require` rule of the profile is met) */
  const pageOf = (id, ad = {}, extra = '') => {
    const n = N.getNetwork(id);
    let pre = n.preScript(ad, ctx);
    if (pre && !/^\s*<script/i.test(pre)) pre = `<script>${pre}</script>`;
    return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8">${n.head(ad, ctx)}<style>html{height:100%}</style></head><body><div id="app"></div>${pre}<script>var a=1;</script>${n.bodyEnd(ad, ctx)}${extra}</body></html>`;
  };
  const filesOf = (id, ad = {}, extra = {}, html = pageOf(id, ad)) => {
    const n = N.getNetwork(id);
    const f = { [n.zipLayout.main.replace(/\{name\}/g, 'p')]: te.encode(html) };
    for (const [k, v] of Object.entries(n.extraFiles(ad, ctx))) f[k] = typeof v === 'string' ? te.encode(v) : v;
    return { ...f, ...extra };
  };
  const run = (id, o = {}) => N.validateOutput(id, { html: pageOf(id), name: 'p', ...(N.getNetwork(id).output === 'zip' ? { files: filesOf(id), zipBytes: 1000 } : {}), ...o });
  const codes = (id, o) => run(id, o).map((f) => f.code);

  // a clean page of every profile passes without any finding
  for (const id of IDS) eq(run(id), [], `${id}: a clean page of the profile has no finding`);

  // size on the network's basis
  eq(codes('mintegral', { fileBytes: 5000001 }), ['SIZE_LIMIT'], 'mintegral: 5,000,001 bytes is over the 5 MB limit');
  eq(codes('mintegral', { fileBytes: 5000000 }), ['SIZE_NEAR_LIMIT'], 'mintegral: exactly 5,000,000 passes (decimal MB) but is near the limit');
  eq(codes('mintegral', { fileBytes: 4600000 }), ['SIZE_NEAR_LIMIT'], 'within 10 % -> warning');
  eq(N.validateOutput('mintegral', { html: pageOf('mintegral'), fileBytes: 4600000 })[0].severity, 'warning', 'near limit is a warning');
  eq(codes('facebook_html', { fileBytes: 2100000 }), ['SIZE_LIMIT'], 'meta single html: 2 MB');
  eq(codes('liftoff', { fileBytes: 1500000 }), ['NET_SIZE_ADVISORY'], 'liftoff: recommended 1 MB');
  eq(codes('ironsource', { fileBytes: 4300000 }), ['NET_SIZE_ADVISORY'], 'ironsource: 4 MB advisory');
  eq(codes('ironsource', { fileBytes: 4600000 }).sort(), ['NET_SIZE_ADVISORY', 'SIZE_NEAR_LIMIT'], 'ironsource: advisory + near limit');
  eq(codes('vungle', { files: filesOf('vungle', {}, { 'a.bin': mk(5100000) }), zipBytes: 100 }), ['SIZE_LIMIT'], 'vungle measures the unzipped sum');
  eq(codes('facebook', { files: filesOf('facebook', {}, { 'a.bin': mk(5100000) }), zipBytes: 100 }), ['SIZE_LIMIT'], 'meta zip: uncompressed sum');
  eq(codes('google', { files: filesOf('google', {}, { 'a.bin': mk(9000000) }), zipBytes: 1000 }), [], 'google measures the zip file, not the sum');
  eq(codes('google', { zipBytes: 5100000 }), ['SIZE_LIMIT'], 'google: zip over 5 MB');
  eq(codes('tiktok', { zipBytes: 5100000 }), ['SIZE_LIMIT'], 'tiktok: zip over 5 MB');

  // forbidden strings
  const XHR = 'XMLHttp' + 'Request', MR = 'mraid' + '.js';
  const withExtra = (id, extra, o = {}) => N.validateOutput(id, { html: pageOf(id, {}, extra), name: 'p', ...(N.getNetwork(id).output === 'zip' ? { files: filesOf(id, {}, {}, pageOf(id, {}, extra)), zipBytes: 1000 } : {}), ...o });
  const onlyForbidden = (list) => list.filter((f) => f.code === 'NET_FORBIDDEN_STRING');
  eq(onlyForbidden(withExtra('moloco', `<script>new ${XHR}()</script>`)).map((f) => f.severity), ['error'], 'moloco: XHR is an error');
  eq(onlyForbidden(withExtra('moloco', `<script src="${MR}"></script>`)).map((f) => f.severity), ['error'], 'moloco: mraid script is an error');
  eq(onlyForbidden(withExtra('facebook', `<script>new ${XHR}()</script>`)).map((f) => f.severity), ['warning'], 'meta: XHR is only a warning (its upload tool warns, PlayCanvas says it can be ignored)');
  eq(onlyForbidden(withExtra('tiktok', `<script src="${MR}"></script>`)).map((f) => f.severity), ['error'], 'tiktok: mraid script is an error');
  eq(onlyForbidden(withExtra('tiktok', '<script>window.location.href="x"</script>')).map((f) => f.severity), ['warning'], 'tiktok: JS redirect');
  eq(onlyForbidden(withExtra('tiktok', '<script>if(a.location===b){}</script>')).length, 0, 'tiktok: a comparison of a location property is not a redirect');
  eq(onlyForbidden(withExtra('vungle', '<script>document.location.reload()</script>')).map((f) => f.severity), ['error'], 'vungle: location.reload');
  eq(onlyForbidden(withExtra('vungle', '<style>div{width:100vw}</style>')).map((f) => f.severity), ['warning'], 'vungle: vw / vh in CSS');
  eq(onlyForbidden(withExtra('vungle', '<script>var w="100vw"</script>')).length, 0, 'vungle: vw inside a script string is not CSS');
  eq(onlyForbidden(withExtra('vungle', '<div style="height:100vh"></div>')).length, 1, 'vungle: vh in a style attribute');
  eq(onlyForbidden(withExtra('google', '<iframe src="x"></iframe>')).map((f) => f.severity), ['error'], 'google: iframe in markup');
  eq(onlyForbidden(withExtra('google', '<script>var s="<iframe>"</script>')).length, 0, 'google: an iframe string inside a script is not markup');
  eq(onlyForbidden(withExtra('google', '<script>document.createElement("iframe")</script>')).map((f) => f.severity), ['warning'], 'google: script that creates an iframe');
  eq(onlyForbidden(withExtra('inmobi', `<script>new ${XHR}()</script>`)).map((f) => f.severity), ['error'], 'inmobi: XHR');
  eq(onlyForbidden(withExtra('liftoff', '<script>window.location="x"</script>')).map((f) => f.severity), ['warning'], 'liftoff: window.location');

  // required literals
  const bare = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>';
  ok(codes('vungle', { html: bare, files: { 'index.html': te.encode(bare) } }).includes('NET_REQUIRED_MISSING'), "vungle: missing parent.postMessage('download','*')");
  eq(codes('google', { html: bare, files: { 'index.html': te.encode(bare) } }).filter((c) => c === 'NET_REQUIRED_MISSING').length, 2, 'google: exitapi tag + ad.orientation required (the doctype is there)');
  eq(codes('google', { html: '<html></html>', files: { 'index.html': te.encode('<html></html>') } }).filter((c) => c === 'NET_REQUIRED_MISSING').length, 3, 'google: ... and the doctype');
  eq(codes('mintegral', { html: bare }).filter((c) => c === 'NET_REQUIRED_MISSING').length, 2, 'mintegral: gameStart / gameClose required');
  eq(codes('tiktok', { html: bare, files: { 'index.html': te.encode(bare), 'config.json': te.encode('{}') } }).filter((c) => c === 'NET_REQUIRED_MISSING').length, 1, 'tiktok: SDK tag required');

  // zip layouts
  ok(codes('vungle', { files: { 'x/index.html': te.encode('x') } }).includes('NET_ZIP_LAYOUT'), 'vungle: nested zip');
  ok(codes('tiktok', { files: { 'index.html': te.encode(pageOf('tiktok')) } }).includes('NET_ZIP_LAYOUT'), 'tiktok: config.json missing');
  eq(codes('mintegral_zip', { files: { 'p/p.html': te.encode(pageOf('mintegral_zip')) }, zipBytes: 5 }), [], 'mintegral zip layout {name}/{name}.html');
  eq(codes('mintegral_zip', { files: { 'index.html': te.encode(pageOf('mintegral_zip')) }, zipBytes: 5 }), ['NET_ZIP_LAYOUT'], 'mintegral zip layout wrong');
  ok(codes('vungle', { files: filesOf('vungle', {}, { 'a b.png': mk(3) }) }).includes('NET_FILENAME'), 'file names: space');
  eq(N.getNetwork('mintegral_zip').sanitizeName('My Level-01.final'), 'My_Level_01_final', 'mintegral zip name alphabet');
  eq(N.getNetwork('mintegral_zip').sanitizeName(''), 'playable', 'mintegral zip name fallback');
  eq(N.validateOutput('nope', {})[0].code, 'NETWORK_UNKNOWN', 'validateOutput unknown network');
  eq(N.validateOutput('mintegral', { html: te.encode(pageOf('mintegral')) }), [], 'Uint8Array html is accepted');
  eq(N.validateOutput('moloco', {}).map((f) => f.code), [], 'no html given: nothing to say');
}

/* ------------------------------------------------------------------------------------------------------------------------------ real exports */

if (WITH_EXPORT) {
  section('real exports (exporter + runtime + data)');
  const { loadContext, exportPlayable, STORE } = await import('../export/harness.mjs');
  const { unzipSync } = await import('fflate');
  const cx = await loadContext();
  const lv = cx.levels[0];
  const rows = [];
  for (const id of IDS) {
    const n = N.getNetwork(id);
    const ad = { storeUrls: STORE, orientation: 'auto', title: 'Net test' };
    const r = await exportPlayable({ level: lv.json, settings: {}, ad, network: id, bank: cx.bank, runtimeJs: cx.rt.code, options: {} });
    const rep = r.report;
    const w = (m) => `${id}: ${m}`;
    ok(rep.ok, w('export ok: ' + JSON.stringify(rep.errors)));
    eq(rep.network.id, id, w('report.network.id'));
    const mainBytes = r.files[r.main];
    ok(mainBytes && mainBytes.length > 100000, w('main file produced'));
    const name = r.main.replace(/\.(html|zip)$/, '');
    const files = n.output === 'zip' ? unzipSync(mainBytes) : undefined;
    const findings = N.validateOutput(id, { html: r.html, files, zipBytes: n.output === 'zip' ? mainBytes.length : undefined, fileBytes: r.html.length, name });
    eq(findings.filter((f) => f.severity !== 'warning' && f.severity !== 'info').map((f) => f.code + ' ' + f.message), [], w('validateOutput errors'));
    eq(rep.warnings.filter((x) => x.code === 'EXTERNAL_URL'), [], w('no EXTERNAL_URL warning'));
    eq(rep.warnings.filter((x) => x.code === 'FORBIDDEN_API'), [], w('no FORBIDDEN_API warning'));
    eq(rep.warnings.filter((x) => x.code === 'NON_ASCII'), [], w('ASCII only'));
    if (n.output === 'zip') eq(Object.keys(files).sort(), ['index.html', ...Object.keys(n.extraFiles(ad, ctx))].map((x) => x.replace(/^index\.html$/, n.zipLayout.main.replace(/\{name\}/g, name))).sort(), w('zip entries'));
    rows.push(`${id.padEnd(14)} ${n.output.padEnd(4)} ${String(mainBytes.length).padStart(8)} B  limit ${String(n.maxBytes).padStart(8)} (${n.limitBasis})  main=${r.main}  findings=${findings.map((x) => x.code).join(',') || '-'}  warnings=${rep.warnings.map((x) => x.code).join(',') || '-'}`);
  }
  console.log(rows.join('\n'));
}

/* ------------------------------------------------------------------------------------------------------------------------------ result */

console.log(`\n${nOk - fails.length}/${nOk} checks passed`);
if (fails.length) { for (const f of fails.slice(0, 80)) console.log('  FAIL ' + f); if (fails.length > 80) console.log(`  ... and ${fails.length - 80} more`); process.exit(1); }
