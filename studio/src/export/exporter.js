// Playable ad packager (browser + Node; no node-only APIs): (level, settings, ad config, network, asset bank, runtime IIFE) -> a store-ready
// single-file HTML (or a zip for networks that want one) that plays the level exactly like the editor's Play mode.
//
//   const { files, main, mime, html, report } = await exportPlayable({ level, settings, ad, network:'mintegral', bank, runtimeJs, options });
//
// Layout of the produced index.html (all inline, no external request):
//   <head>  charset + [profiler add-on, options.profiler only] + viewport + <title> + network markup (net.head(ad)) + <style>
//   <body>  <div id="app"><div id="pl-boot">…CSS spinner / poster…</div></div>
//           <script>net.preScript(ad)</script>                       defines / mocks the network hooks before the runtime
//           <script>window.__PLAYABLE__ = { v:1, level:null, levelPath:'level.json', settings, ad, build }</script>
//           <script type="application/octet-stream" id="pl-assets">  deflate zip (fflate) -> base64|base85  </script>
//           <script>  runtime IIFE  </script>   (or the deflated runtime + a 1.6 KB inflate stub, options.compressRuntime)
//           <script>window.__PLAYABLE_TRACKING__=…</script><script> tracking IIFE </script>   only with ad.tracking.enabled + a network that allows requests
//           net.bodyEnd(ad)
// The zip holds every bank file the level needs (adapter.assetManifest, via game-hooks.js collectAssets) with pruned JSON documents + level.json.
import { gzipSync, deflateSync } from 'fflate';
import { parseLevel, validateLevel, docPaths, settingsSchema, levelId, levelTitle, createSmokeSim, collectAssets, prepareExportLevel } from './game-hooks.js';
import { AssetBank } from '../engine/bank.js';
import * as NET from './networks.js';      // namespace import: the optional helpers (checkAdConfig / validateOutput) are used when present
import { buildZip, packFiles, zipEntryStats } from './pack.js';
import { toBase64, toBase85 } from './encode.js';
import { INFLATE_SRC } from './inflate-stub.js';
import { resolveAd, validateAd } from '../playable/adcfg.js';
import { validateSettings, scanExternalRefs, scanRuntimeUrls, scanForbidden, scanProfiler, EXPORT_CODES } from './validate.js';

export const listNetworks = NET.listNetworks;
export { buildZip, EXPORT_CODES };
export const EXPORTER_VERSION = 1;

/** thrown for problems that make an export impossible; `errors` = [{ code, message }], `warnings` likewise */
export class ExportError extends Error {
  constructor(errors, warnings = []) {
    super(errors.map((e) => `[${e.code}] ${e.message}`).join('\n'));
    this.name = 'ExportError';
    this.errors = errors;
    this.warnings = warnings;
    this.code = errors[0] && errors[0].code;
  }
}

const te = new TextEncoder();
const td = new TextDecoder();
const tick = () => new Promise((r) => setTimeout(r, 0));
/** HTML text / attribute escape; non-ASCII as numeric entities (the page must read right even when a webview ignores the charset) */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0080-\u{10ffff}]/gu, (c) => '&#x' + c.codePointAt(0).toString(16) + ';');
/** JSON text that is safe inside an inline <script> and survives any document charset: no "<", no U+2028/2029, everything non-ASCII as \uXXXX */
const jsonSafe = (s) => s.replace(/</g, '\\u003c').replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const sanitizeName = (s) => String(s || 'playable').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'playable';
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

/** the CSS every export carries (also drives the loading state shown while the runtime parses / the pack unzips) */
export const SHELL_CSS = 'html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#101820;overscroll-behavior:none;'
  + '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;touch-action:none}'
  + '#app{position:fixed;left:0;top:0;right:0;bottom:0;overflow:hidden}'
  + '#pl-boot{position:absolute;left:0;top:0;right:0;bottom:0;z-index:20;background:#101820 center/cover no-repeat;display:flex;align-items:center;justify-content:center}'
  + '#pl-boot i{display:block;width:44px;height:44px;border:5px solid rgba(255,255,255,.25);border-top-color:#fff;border-radius:50%;animation:pls .9s linear infinite}'
  + '@keyframes pls{to{transform:rotate(360deg)}}';

/* ---------------------------------------------------------------------------------------------------------------------------- helpers */

const call = (obj, fn, ...args) => {
  if (!obj || typeof obj[fn] !== 'function') return '';
  const r = obj[fn](...args);
  return typeof r === 'string' ? r : r == null ? '' : String(r);
};

function toBank(bank) {
  if (!bank) return null;
  if (bank instanceof AssetBank || (bank.files instanceof Map && typeof bank.json === 'function')) return bank;
  return AssetBank.fromFiles(bank);
}

const kindOf = (p) => (p === 'level.json' ? 'level' : p.endsWith('.json') ? 'data' : p.startsWith('sprites/') ? 'sprites' : p.startsWith('audio/') ? 'audio'
  : p.startsWith('ui/') ? (p.endsWith('.woff2') ? 'font' : 'ui') : p.startsWith('fonts/') || p.endsWith('.woff2') ? 'font' : p.startsWith('vfx/') ? 'vfx' : p.startsWith('models/clips/') ? 'clips' : p.startsWith('models/') || p.startsWith('oracle/') ? 'models' : 'data');

const gz = (u8) => gzipSync(u8, { level: 9 }).length;

/** run the headless sim for a moment on the data the runtime will see: catches broken levels / unrunnable sims at export time */
/** documents under audio/ are optional: without them the ad is silent (a warning, not an error) */
const isOptionalDoc = (p) => /^audio\//.test(p);
function smokeSim({ level, settings }) { return createSmokeSim(level, settings); }

const toBytes = (v) => (v instanceof Uint8Array ? v : te.encode(typeof v === 'string' ? v : JSON.stringify(v)));

/* ---------------------------------------------------------------------------------------------------------------------------- validation */

/**
 * Everything that can be checked without producing the file. -> { errors, warnings, level (LevelData|null), network (profile|null), ad (resolved) }
 * `bank` and `runtimeJs` are optional here (the checks that need them are skipped).
 */
export function validateExport({ level, settings, ad, network = 'generic', bank = null, runtimeJs, options = {} } = {}) {
  const errors = [], warnings = [], info = [];
  /** findings of the validators: { code, message, severity:'error'|'warning'|'info' (default error), source? } */
  const add = (f) => {
    const o = { code: f.code, message: f.message };
    if (f.source !== undefined) o.source = f.source;
    (f.severity === 'warning' ? warnings : f.severity === 'info' ? info : errors).push(o);
  };
  let net = null;
  if (network && typeof network === 'object') net = { id: 'custom', name: 'Custom profile', output: 'html', ...network };      // a profile object (custom networks, tests)
  else { try { net = NET.getNetwork(network); } catch (e) { errors.push({ code: 'NETWORK_UNKNOWN', message: String(e && e.message || `unknown network '${network}'`) }); } }
  for (const f of validateSettings(settings, settingsSchema())) add(f);
  for (const f of validateAd(ad, { network: net ? net.id : network })) add(f);
  const A = resolveAd(ad);
  if (net) {
    if (typeof network === 'string' && typeof NET.checkAdConfig === 'function') for (const f of NET.checkAdConfig(net.id, A)) add(f);      // the network's own rules about the ad config
    else {
      const pol = net.rules && net.rules.autoRedirect;
      const used = [A.autoCtaAfterSeconds > 0 && 'autoCtaAfterSeconds', A.maxInteractionsBeforeCta > 0 && 'maxInteractionsBeforeCta', A.ctaOnFirstEnd && 'ctaOnFirstEnd'].filter(Boolean);
      if (used.length && pol === 'forbidden') warnings.push({ code: 'AUTO_CTA_FORBIDDEN', message: `${net.name || net.id} forbids automatic redirects: ${used.join(', ')} will be refused by the adapter (the user must tap the CTA)` });
      else if (used.length && pol === 'discouraged') warnings.push({ code: 'AUTO_CTA_DISCOURAGED', message: `${net.name || net.id} discourages automatic redirects (${used.join(', ')}): check the network's review rules` });
    }
  }
  let ld = null;
  try { ld = parseLevel(level); } catch (e) { errors.push({ code: 'LEVEL_PARSE', message: String(e && e.message || e) }); }
  const b = toBank(bank);
  let docs = null;
  if (b) {
    docs = {};
    for (const p of docPaths()) {
      if (!b.has(p) && !b.baseUrl) { if (!isOptionalDoc(p)) errors.push({ code: 'BANK_MISSING_DOC', message: `the asset bank has no '${p}'` }); else warnings.push({ code: 'BANK_MISSING_DOC', message: `the asset bank has no '${p}' (the ad will be silent)` }); }
    }
  }
  if (runtimeJs !== undefined) {
    if (typeof runtimeJs !== 'string' || runtimeJs.length < 1000) errors.push({ code: 'RUNTIME_MISSING', message: 'runtimeJs must be the runtime IIFE string (build/runtime.mjs buildRuntime().code)' });
  }
  if (options && options.encoding && !['b64', 'b85'].includes(options.encoding)) errors.push({ code: 'OPTIONS_INVALID', message: "options.encoding must be 'b64' or 'b85'" });
  if (options && options.embed && !['tag', 'js'].includes(options.embed)) errors.push({ code: 'OPTIONS_INVALID', message: "options.embed must be 'tag' or 'js'" });
  if (options && options.profiler && !(typeof options.profilerJs === 'string' && scanProfiler(options.profilerJs).length)) errors.push({ code: 'OPTIONS_INVALID', message: 'options.profiler needs options.profilerJs: the add-on bundle of build/profiler.mjs (buildProfiler().code)' });
  if (ld) {
    const lv = validateLevel(ld);                       // the game's own rules (GameAdapter.validateLevel)
    for (const e of lv.errors) errors.push({ code: 'LEVEL_INVALID', message: `${e.code || 'LEVEL'}${e.path ? ' at ' + e.path : ''}: ${e.message || e.msg || ''}`, source: e.code });
    for (const w of lv.warnings) warnings.push({ code: 'LEVEL_WARNING', message: `${w.code || 'LEVEL'}${w.path ? ' at ' + w.path : ''}: ${w.message || w.msg || ''}`, source: w.code });
  }
  return { errors, warnings, info, level: ld, network: net, ad: A };
}

/* ---------------------------------------------------------------------------------------------------------------------------- main */

/**
 * @param {object} a
 * @param a.level     LevelData | level json | json text
 * @param [a.settings] PlayableGame settings (docs/PUBLISH.md section 4; the game side: settings.game / ui / audio of src/game/settings.mjs)
 * @param [a.ad]      ad config (docs/PUBLISH.md section 4, "The ad schema"; adcfg.js)
 * @param [a.network] network id from networks.js (default 'generic') or a profile object of the same shape (custom networks, tests)
 * @param a.bank      AssetBank (or Map / object of files) holding ALL data files (or at least what the level needs)
 * @param a.runtimeJs string: the IIFE from build/runtime.mjs
 * @param [a.trackingJs] string: the analytics IIFE from build/runtime.mjs buildTracking() (inlined only when ad.tracking.enabled, see trackingBlock())
 * @param [a.options] { compressRuntime=false, encoding='b64'|'b85', embed='tag'|'js', minifyJson=true, poster, name, title, urlMode='blob'|'data',
 *                      pruneDocs=true, pruneDisabledParallax=true, validateSim=true, throwOnError=true, onProgress(stage), reportTop=12,
 *                      packAll=false (diagnostics: ship every data file, unpruned), record=false (diagnostics: the in-ad bank records requested paths),
 *                      profiler=false + profilerJs (docs/PROFILER.md: a TEST build with the profiler add-on right after <meta charset>, file name + '_PROFILE', never for upload) }
 * @returns {Promise<{ files:Object<string,Uint8Array>, main:string, mime:string, html:Uint8Array, report:object }>}
 */
async function exportOnce({ level, settings = {}, ad = {}, network = 'generic', bank, runtimeJs, trackingJs, options = {} } = {}) {
  const t0 = Date.now();
  const O = {
    compressRuntime: false, encoding: 'b64', embed: 'tag', minifyJson: true, urlMode: 'blob', pruneDocs: true, pruneDisabledParallax: true,
    validateSim: true, throwOnError: true, reportTop: 12, ...options,
  };
  const stage = async (name) => { try { O.onProgress && O.onProgress(name); } catch (e) { /* ignore */ } await tick(); };
  await stage('validate');
  const v = validateExport({ level, settings, ad, network, bank, runtimeJs, options: O });
  const errors = v.errors.slice(), warnings = v.warnings.slice(), info = v.info.slice();
  const fatal = () => { if (errors.length) { if (O.throwOnError) throw new ExportError(errors, warnings); return true; } return false; };
  if (fatal()) return emptyResult(errors, warnings, network);
  const net = v.network, A = v.ad, ld = v.level;
  const B = toBank(bank);
  if (!B) { errors.push({ code: 'BANK_MISSING_DOC', message: 'no asset bank given' }); fatal(); return emptyResult(errors, warnings, network); }

  // ---- data documents + level json ----------------------------------------------------------------------------------------------
  const J = async (p) => { try { return await B.json(p); } catch (e) { return null; } };
  const docList = docPaths();
  const docVals = await Promise.all(docList.map(J));
  docList.forEach((p, k) => { if (!docVals[k] && !isOptionalDoc(p)) errors.push({ code: 'BANK_MISSING_DOC', message: `the asset bank has no usable '${p}'` }); });
  if (fatal()) return emptyResult(errors, warnings, network);

  const levelJson = await prepareExportLevel(JSON.parse(JSON.stringify(ld)), B);   // e.g. the map geometry the ad runtime cannot look up
  const strippedSprites = [];
  const lid = levelId(levelJson), ltitle = levelTitle(levelJson);

  // ---- what the level needs ------------------------------------------------------------------------------------------------------
  await stage('collect');
  const exportSettings = JSON.parse(JSON.stringify(settings || {}));
  // per-language end-card / button texts of the Ad tab (`ad.texts = { vi: {cta, win, ...}, en: {...} }`): the runtime reads the flat `ui.texts` of the chosen language
  if (isObj(A.texts)) {
    const lang = (exportSettings.ui && exportSettings.ui.lang) || A.lang || 'en';
    const per = isObj(A.texts[lang]) ? A.texts[lang] : isObj(A.texts.en) ? A.texts.en : null;
    if (per) exportSettings.ui = { ...(exportSettings.ui || {}), lang, texts: { ...((exportSettings.ui && exportSettings.ui.texts) || {}), ...per } };
  }
  if (exportSettings.audio && exportSettings.audio.enabled === false && !(exportSettings.ui && exportSettings.ui.muteButton === false)) {
    exportSettings.ui = { ...(exportSettings.ui || {}), muteButton: false };      // nothing to unmute
    warnings.push({ code: 'SETTINGS_ADJUSTED', message: 'audio is disabled: the mute button was hidden and no sound is shipped' });
  }
  // an uploaded BGM (settings.audio.bgmData, base64 inside the config json) of music that is switched off is dead bytes: leave it out of the file
  const au = exportSettings.audio;
  if (au && (au.enabled === false || au.bgm === false) && (au.bgmData || au.bgmName)) {
    const n = typeof au.bgmData === 'string' ? au.bgmData.length : 0;
    delete au.bgmData; delete au.bgmName;
    if (n) warnings.push({ code: 'SETTINGS_ADJUSTED', message: `music is off: the uploaded BGM (${n} characters of config) was left out of the file` });
  }
  const col = await collectAssets({ level: levelJson, settings: exportSettings, bank: B, prune: O.pruneDocs && !O.packAll });
  for (const m of col.missing) {
    const code = m.code || 'BANK_MISSING_ASSET';
    const dup = errors.some((e) => e.code === code && e.message.includes(m.id));
    if (m.fatal !== false) { if (!dup) errors.push({ code, message: m.why || `${m.kind || 'asset'} '${m.id}' is missing` }); } else warnings.push({ code, message: m.why || `${m.kind || 'asset'} '${m.id}' is missing` });
  }
  for (const w of col.warnings || []) (w.severity === 'info' ? info : warnings).push({ code: w.code, message: w.message });
  if (fatal()) return emptyResult(errors, warnings, network);

  // ---- load the files (an in-memory bank has them; a bank backed by a base URL, the editor's dev server, fetches them now) -------------------------
  await stage('load');
  const VAR = col.variants || {};                          // lite profile: shipped path -> the bank path whose bytes are written under it (feature 021)
  for (const pth of col.paths) {
    if (col.docs[pth] !== undefined) continue;
    const src = VAR[pth] || pth;
    if (!B.has(src) && !B.baseUrl) { errors.push({ code: 'BANK_MISSING_ASSET', message: `'${src}' is not in the asset bank (${col.reasons.get(pth)})` }); continue; }
    try { await B.bytes(src); } catch (e) { errors.push({ code: 'BANK_MISSING_ASSET', message: `'${src}' could not be read from the asset bank (${col.reasons.get(pth)}): ${String(e && e.message || e)}` }); }
  }
  if (fatal()) return emptyResult(errors, warnings, network);

  if (O.validateSim) {
    try { smokeSim({ level: levelJson, settings: exportSettings }); }
    catch (e) { errors.push({ code: 'LEVEL_SIM_FAIL', message: String(e && e.message || e) }); }
    if (fatal()) return emptyResult(errors, warnings, network);
  }

  // ---- asset pack ----------------------------------------------------------------------------------------------------------------
  await stage('pack');
  let name = sanitizeName(O.name || lid || 'playable');
  if (O.profiler && !/_PROFILE$/.test(name)) name += '_PROFILE';                             // a profiling build reads as one in every file name
  if (typeof net.sanitizeName === 'function') name = net.sanitizeName(name);               // the network's own file name alphabet (Mintegral zip)
  const levelBytes = te.encode(JSON.stringify(levelJson));
  const files = new Map();                                // every collected file is in B.files now (see 'load'); `col.docs` replaces pruned documents
  for (const p of col.paths) {
    let b = col.docs[p] !== undefined ? toBytes(col.docs[p]) : B.bytesSync(VAR[p] || p);
    if (O.minifyJson && p.endsWith('.json') && col.docs[p] === undefined) { try { b = te.encode(JSON.stringify(JSON.parse(td.decode(b)))); } catch (e) { /* keep the bytes */ } }
    files.set(p, b);
  }
  if (O.packAll) for (const p of B.paths()) if (!p.startsWith('levels/') && !files.has(p)) files.set(p, await B.bytes(p));      // diagnostics: ship every data file (recording runs)
  files.set('level.json', levelBytes);
  const packZip = packFiles(files);
  const stats = zipEntryStats(packZip);
  const packedOf = new Map(stats.map((s) => [s.name, s.packed]));

  await stage('encode');
  const encoding = O.encoding;
  const packText = encoding === 'b85' ? toBase85(packZip) : toBase64(packZip);

  // ---- runtime ----------------------------------------------------------------------------------------------------------------------
  let runtime = runtimeJs;
  if (/<\/script|<!--/i.test(runtime)) {
    runtime = runtime.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
    warnings.push({ code: 'RUNTIME_UNSAFE', message: 'the runtime contained "</script" or "<!--": escaped' });
  }
  const runtimeBytes = te.encode(runtime);
  let runtimeBlock, runtimeStored;
  if (O.compressRuntime) {
    const raw = runtimeBytes;
    const z = deflateSync(raw, { level: 9 });
    const b64 = toBase64(z);
    runtimeStored = b64.length;
    runtimeBlock = `<script type="application/octet-stream" id="pl-rt" data-n="${raw.length}">${b64}</script>\n`
      + `<script>(function(){var I=${INFLATE_SRC},e=document.getElementById("pl-rt"),s=atob(e.textContent),u=new Uint8Array(s.length),i,t,x;`
      + 'for(i=0;i<s.length;i++)u[i]=s.charCodeAt(i);u=I(u,+e.getAttribute("data-n"));'
      + 't=typeof TextDecoder!="undefined"?new TextDecoder().decode(u):"";if(!t)for(i=0;i<u.length;i+=8192)t+=String.fromCharCode.apply(null,u.subarray(i,i+8192));'
      + 'x=document.createElement("script");x.text=t;document.head.appendChild(x)})();</script>\n';
    warnings.push({ code: 'COMPRESSED_RUNTIME', message: EXPORT_CODES.COMPRESSED_RUNTIME });
  } else {
    runtimeStored = runtimeBytes.length;
    runtimeBlock = `<script>${runtime}</script>\n`;
  }

  // ---- config + html ----------------------------------------------------------------------------------------------------------------
  await stage('assemble');
  const poster = O.poster || A.poster || null;
  const adRuntime = { ...A }; delete adRuntime.poster; delete adRuntime.texts; delete adRuntime.tracking;
  const title = O.title || A.title || ltitle || name;
  const cfg = {
    v: 1, level: null, levelPath: 'level.json', settings: exportSettings, ad: adRuntime,
    build: { network: net.id, name, encoding, urlMode: O.urlMode, compressed: !!O.compressRuntime, levelId: lid, exporter: EXPORTER_VERSION, ...(O.record ? { record: true } : {}) },
  };
  const cfgJson = jsonSafe(JSON.stringify(cfg, null, O.minifyJson ? 0 : 2));
  const netCtx = { name, title, levelId: lid, encoding, compressed: !!O.compressRuntime };
  const adForNet = { ...A, ...(poster ? { poster } : {}) };
  const head = call(net, 'head', adForNet, netCtx);
  let pre = call(net, 'preScript', adForNet, netCtx);
  const bodyEnd = call(net, 'bodyEnd', adForNet, netCtx);
  if (pre && !/^\s*<script/i.test(pre)) pre = `<script>${pre}</script>\n`;
  const hasViewport = /name\s*=\s*["']viewport["']/i.test(head);
  // PROFILER (docs/PROFILER.md): with options.profiler the add-on goes right after <meta charset>, before everything it measures. Off (the default) adds nothing, so every
  // other export stays byte-identical; a file that carries the add-on anyway is refused below (AD_PROFILER_CODE).
  const profBlock = O.profiler ? `<script id="pl-prof">${String(O.profilerJs).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')}</script>\n` : '';
  const packBlock = O.embed === 'js'
    ? `<script>window.__PLAYABLE__.pack="${packText}";</script>\n`
    : `<script type="application/octet-stream" id="pl-assets">${packText}</script>\n`;
  const shellParts = {
    top: `<!DOCTYPE html>\n<html lang="${esc((exportSettings.ui && exportSettings.ui.lang) || A.lang || 'en')}">\n<head>\n<meta charset="utf-8">\n`,
    prof: profBlock,
    top2: `${hasViewport ? '' : '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">\n'}<title>${esc(title)}</title>\n`,
    head: head ? head + '\n' : '',
    style: `<style>${SHELL_CSS}</style>\n</head>\n<body>\n`,
    body: `<div id="app"><div id="pl-boot"${poster ? ` style="background-image:url(${poster})"` : ''}><i></i></div></div>\n`,
    pre,
    cfg: `<script>window.__PLAYABLE__=${cfgJson};</script>\n`,
    pack: packBlock,
    runtime: runtimeBlock,
    tracking: trackingBlock({ A, net, name, trackingJs, warnings }),
    end: `${bodyEnd ? bodyEnd + '\n' : ''}</body>\n</html>\n`,
  };
  const htmlText = shellParts.top + shellParts.prof + shellParts.top2 + shellParts.head + shellParts.style + shellParts.body + shellParts.pre + shellParts.cfg + shellParts.pack + shellParts.runtime + shellParts.tracking + shellParts.end;
  const html = te.encode(htmlText);

  // ---- output file(s) ---------------------------------------------------------------------------------------------------------------
  const fill = (tpl) => String(tpl).replace(/\{name\}/g, name);
  // a profiling build keeps _PROFILE in its file name even where the network fixes the name (index.html -> index_PROFILE.html); the html inside a zip keeps the network's name
  const tagged = (f) => (O.profiler && !/_PROFILE/.test(f) ? f.replace(/(\.[A-Za-z0-9]+)?$/, '_PROFILE$1') : f);
  const outZip = net.output === 'zip';
  const zl = net.zipLayout || {};
  const mainInZip = fill(zl.main || 'index.html');
  let main, mime, outBytes, zipFiles = null, zipBytes = 0;
  const out = {};
  if (outZip) {
    const ex = typeof net.extraFiles === 'function' ? net.extraFiles(adForNet, netCtx) || {} : {};
    zipFiles = { [mainInZip]: html };
    for (const [k, val] of Object.entries(ex)) zipFiles[k] = typeof val === 'string' ? te.encode(val) : val;
    const zip = buildZip(zipFiles, { level: 9 });
    main = tagged(fill(zl.name || '{name}.zip'));
    out[main] = zip; mime = 'application/zip'; outBytes = zipBytes = zip.length;
  } else {
    main = tagged(fill(net.htmlName || '{name}.html'));
    out[main] = html; mime = 'text/html'; outBytes = html.length;
  }

  // ---- report -----------------------------------------------------------------------------------------------------------------------
  const limit = typeof net.maxBytes === 'number' ? net.maxBytes : 0;
  const unzipped = zipFiles ? Object.values(zipFiles).reduce((n, f) => n + f.length, 0) : html.length;
  const basis = net.limitBasis || (outZip ? 'zip' : 'file');
  const measured = basis === 'unzipped' ? unzipped : outBytes;
  if (typeof NET.validateOutput === 'function' && typeof network === 'string') {
    // the network's own post-build rules: size on its measuring basis, forbidden / required strings, zip layout, file names
    for (const f of NET.validateOutput(net.id, { html, files: zipFiles || undefined, zipBytes: outZip ? zipBytes : undefined, fileBytes: html.length, name })) {
      const o = { code: f.code, message: f.message };
      (f.severity === 'warning' ? warnings : f.severity === 'info' ? info : errors).push(o);
    }
  } else {
    if (limit && measured > limit) errors.push({ code: 'SIZE_LIMIT', message: `${main} is ${kb(measured)} (${measured} bytes, measured on '${basis}'), over the ${net.name || net.id} limit of ${kb(limit)}` });
    else if (limit && measured > limit * 0.9) warnings.push({ code: 'SIZE_NEAR_LIMIT', message: `${main} is ${kb(measured)}, within 10 % of the ${net.name || net.id} limit (${kb(limit)})` });
  }

  // external references: markup of the shell + network snippets (the config json carries the store urls on purpose)
  const urlsAllowed = Object.values(A.storeUrls || {}).filter(Boolean);
  const scanText = shellParts.top + shellParts.head + shellParts.style + shellParts.body + shellParts.pre + shellParts.end;
  const ext = scanExternalRefs(scanText, net.externalAllow || [], urlsAllowed);
  for (const e of ext) warnings.push({ code: 'EXTERNAL_URL', message: `external ${e.kind}: ${e.url}` });
  const rtUrls = scanRuntimeUrls(runtime);
  if (rtUrls.length) warnings.push({ code: 'EXTERNAL_URL_RUNTIME', message: `runtime strings: ${rtUrls.slice(0, 5).join(', ')}${rtUrls.length > 5 ? ` (+${rtUrls.length - 5})` : ''}` });
  // PROFILER: on = a test build (a warning that says so); off = no trace of the add-on may be in the file (an error, so the export fails)
  if (O.profiler) warnings.push({ code: 'PROFILER_BUILD', message: `the profiler add-on is in this file (${te.encode(profBlock).length} bytes): a test build, do not upload it to a network` });
  else for (const m of scanProfiler(runtime + pre + head + bodyEnd + shellParts.tracking)) errors.push({ code: 'AD_PROFILER_CODE', message: `${m.marker} x${m.count} in the exported html: the profiler add-on is in a build exported without the profiler option` });
  const forb = scanForbidden(runtime + pre + head + bodyEnd + shellParts.tracking).filter((f) => !(O.compressRuntime && f.token === 'eval()'));
  for (const f of forb) warnings.push({ code: 'FORBIDDEN_API', message: `${f.token} x${f.count} in the exported code` });

  const byKind = {};
  const assetList = [];
  for (const p of [...files.keys()]) {
    const raw = files.get(p).length, packed = packedOf.get(p) ?? raw;
    const k = kindOf(p);
    const e = byKind[k] || (byKind[k] = { count: 0, bytes: 0, packed: 0 });
    e.count++; e.bytes += raw; e.packed += packed;
    assetList.push({ path: p, bytes: raw, packed });
  }
  assetList.sort((a, b) => b.packed - a.packed);
  const gzHtml = gz(html);
  const shellBytes = te.encode(shellParts.top + shellParts.top2 + shellParts.head + shellParts.style + shellParts.body + shellParts.pre + shellParts.end);
  let nonAscii = 0;
  for (let i = 0; i < html.length; i++) if (html[i] > 127) nonAscii++;
  if (nonAscii) warnings.push({ code: 'NON_ASCII', message: `${nonAscii} non-ASCII byte(s) in the html (network snippets?): a webview that ignores the charset would garble them` });
  const breakdown = [
    { part: 'html shell (head, css, boot, network snippets)', bytes: shellBytes.length, gz: gz(shellBytes) },
    { part: 'config json (__PLAYABLE__)', bytes: te.encode(shellParts.cfg).length, gz: gz(te.encode(shellParts.cfg)) },
    { part: `asset pack (${encoding})`, bytes: te.encode(packBlock).length, gz: gz(te.encode(packBlock)), raw: packZip.length },
    { part: O.compressRuntime ? 'runtime js (deflated, base64) + inflate stub' : 'runtime js', bytes: te.encode(runtimeBlock).length, gz: gz(te.encode(runtimeBlock)), raw: runtimeBytes.length },
    ...(O.profiler ? [{ part: 'profiler add-on (test build, not for upload)', bytes: te.encode(profBlock).length, gz: gz(te.encode(profBlock)) }] : []),
    ...(shellParts.tracking ? [{ part: 'tracking js (ad.tracking)', bytes: te.encode(shellParts.tracking).length, gz: gz(te.encode(shellParts.tracking)) }] : []),
  ];
  const docsRaw = docList.reduce((n, p) => n + (B.size(p) > 0 ? B.size(p) : 0), 0);
  const docsPruned = docList.reduce((n, p) => n + (files.get(p) ? files.get(p).length : 0), 0);
  const report = {
    ok: errors.length === 0,
    network: {
      id: net.id, name: net.name, group: net.group || null, output: net.output, confidence: net.confidence || null, specChecked: net.specChecked || null, ctaApi: net.ctaApi || null,
      limitBasis: basis, warnBytes: net.warnBytes || 0, notes: net.notes || [], preview: net.preview || [], rules: net.rules || null,
    },
    level: { id: lid, name: ltitle },
    file: main, mime,
    totalBytes: outBytes, limitBytes: limit, measuredBytes: measured, htmlBytes: html.length, htmlGzBytes: gzHtml, zipBytes: outZip ? outBytes : 0, unzippedBytes: unzipped,
    errors, warnings, info,
    breakdown,
    assets: {
      count: files.size, bytes: [...files.values()].reduce((n, f) => n + f.length, 0), packedBytes: packZip.length, byKind,
      top: assetList.slice(0, O.reportTop),
      pruning: { docsRawBytes: docsRaw, docsPrunedBytes: docsPruned, strippedParallaxSprites: strippedSprites },
      redirects: (col.used && col.used.redirects) || {},
      lite: col.lite || null,
      variants: Object.keys(VAR).length,
    },
    runtime: { bytes: runtimeBytes.length, storedBytes: runtimeStored, compressed: !!O.compressRuntime },
    ...(O.profiler ? { profiler: { bytes: te.encode(profBlock).length } } : {}),
    options: { compressRuntime: !!O.compressRuntime, encoding, embed: O.embed, urlMode: O.urlMode, pruneDocs: !!O.pruneDocs, pruneDisabledParallax: !!O.pruneDisabledParallax },
    ascii: nonAscii === 0,
    durationMs: Date.now() - t0,
  };
  if (errors.length && O.throwOnError === 'all') throw new ExportError(errors, warnings);
  return { files: out, main, mime, html, report };
}

/* ---------------------------------------------------------------------------------------------------------------------------- size fit (feature 021) */

/**
 * The levers the size loop pulls on its own when the file is over its network's limit, least visible impact first (docs/PUBLISH.md section 5):
 *   encoding  base85 pack (+25 % instead of +33 %, invisible)           textures  settings.quality.profile = 'lite' (same-size lossy WebP variants, data/tex-lite)
 *   audio     settings.audio.profile = 'lite' (BGM at 24 kbps, data/audio-lite)   bgm  music off (last resort: the ad loses its music)
 * `compressRuntime` is deliberately NOT here: no network has confirmed a runtime that unpacks itself, so it stays a manual, flagged lever.
 */
export const FIT_LEVERS = Object.freeze(['encoding', 'textures', 'audio', 'bgm']);
const audioOn = (s) => !(s && s.audio && s.audio.enabled === false);
function leverActive(id, a) {
  const o = a.options || {}, s = a.settings || {};
  if (id === 'encoding') return o.encoding === 'b85';
  if (id === 'textures') return !!(s.quality && s.quality.profile === 'lite');
  if (id === 'audio') return !!(s.audio && s.audio.profile === 'lite') || !audioOn(s);
  if (id === 'bgm') return !!(s.audio && s.audio.bgm === false) || !audioOn(s);
  return true;
}
function leverApply(id, a) {
  const n = { ...a, options: { ...(a.options || {}) }, settings: JSON.parse(JSON.stringify(a.settings || {})) };
  if (id === 'encoding') n.options.encoding = 'b85';
  else if (id === 'textures') n.settings.quality = { ...(n.settings.quality || {}), profile: 'lite' };
  else if (id === 'audio') n.settings.audio = { ...(n.settings.audio || {}), profile: 'lite' };
  else if (id === 'bgm') n.settings.audio = { ...(n.settings.audio || {}), bgm: false };
  return n;
}
/** can the lever save anything at all for this stage? (from the report of the first export: lite variants exist, music is in the pack) */
function leverUseful(id, rep) {
  const lite = (rep.assets && rep.assets.lite) || {};
  if (id === 'encoding') return true;
  if (id === 'textures') return !!(lite.textures && lite.textures.count);
  if (id === 'audio') return !!(lite.audio && lite.audio.count);
  if (id === 'bgm') return ((rep.assets && rep.assets.top) || []).some((x) => /^audio\/bgm/.test(x.path));
  return false;
}

/**
 * @param {object} a  same arguments as below; `a.options.fit` = 'auto' (default) | 'off': when the file is over its network's size limit the exporter re-exports with the
 *   FIT_LEVERS one by one (those not already on) and stops at the first fit. Every lever that stayed is an info finding SIZE_LEVER_APPLIED with the measured saving; when none is
 *   left and the file is still over, SIZE_LEVERS_EXHAUSTED (info) and the SIZE_LIMIT error of the last attempt stay. `report.levers` = { auto, applied:[{id, before, after, saving}], fits, exhausted, limit }.
 *   The designer's own settings / options are never changed: the levers act on the copy that is exported.
 */
export async function exportPlayable(a = {}) {
  const strict = !!(a.options && a.options.throwOnError === 'all');                // 'all' = the size error throws too: the loop has to run first
  const res = await fitLoop(strict ? { ...a, options: { ...a.options, throwOnError: false } } : a);
  if (strict && res.report.errors.length) throw new ExportError(res.report.errors, res.report.warnings);
  return res;
}
async function fitLoop(a) {
  const first = await exportOnce(a);
  const fit = a.options && a.options.fit !== undefined ? a.options.fit : 'auto';
  const rep = first.report;
  if (!fit || fit === 'off' || !rep || !rep.limitBytes || !(rep.measuredBytes > rep.limitBytes)) return first;
  if (rep.errors.some((e) => e.code !== 'SIZE_LIMIT')) return first;               // something else is wrong: levers would not help
  const limit = rep.limitBytes;
  let cur = first, args = { ...a, options: { throwOnError: false, ...(a.options || {}) } };
  const applied = [];
  for (const id of FIT_LEVERS) {
    if (leverActive(id, args) || !leverUseful(id, first.report)) continue;
    const next = leverApply(id, args);
    const res = await exportOnce(next);
    if (!res.report || !res.report.ok && res.report.errors.some((e) => e.code !== 'SIZE_LIMIT')) continue;       // the lever broke something: skip it
    const saving = cur.report.measuredBytes - res.report.measuredBytes;
    if (saving <= 0) continue;
    applied.push({ id, before: cur.report.measuredBytes, after: res.report.measuredBytes, saving });
    cur = res; args = next;
    if (cur.report.measuredBytes <= limit) break;
  }
  const r = cur.report;
  const fits = r.measuredBytes <= limit;
  for (const x of applied) r.info.push({ code: 'SIZE_LEVER_APPLIED', message: `${x.id}: ${x.before} -> ${x.after} bytes (-${x.saving}) against the ${r.network.name || r.network.id} limit of ${limit} bytes` });
  if (!fits) r.info.push({ code: 'SIZE_LEVERS_EXHAUSTED', message: `every automatic lever is on (${applied.map((x) => x.id).join(', ') || 'none could save anything'}) and the file is still ${r.measuredBytes - limit} bytes over the limit of ${limit}` });
  r.levers = { auto: true, applied, fits, exhausted: !fits, limit, firstMeasured: first.report.measuredBytes };
  return cur;
}

/** ad.tracking -> the two script tags (config + client IIFE), or '' with a TRACKING_* warning; the profile's rules.networkRequests decides */
function trackingBlock({ A, net, name, trackingJs, warnings }) {
  const T = A.tracking;
  if (!T || !T.enabled) return '';
  const pol = (net.rules && net.rules.networkRequests) || 'discouraged';
  const who = net.name || net.id;
  if (pol === 'forbidden') { warnings.push({ code: 'TRACKING_SKIPPED', message: `${who} forbids network requests: ad.tracking is left out of this export` }); return ''; }
  if (typeof trackingJs !== 'string' || !trackingJs) { warnings.push({ code: 'TRACKING_SKIPPED', message: 'ad.tracking is on but no trackingJs (build/runtime.mjs buildTracking()) was given: left out' }); return ''; }
  if (pol === 'discouraged') warnings.push({ code: 'TRACKING_DISCOURAGED', message: `${who} does not document network requests as allowed: the analytics requests to ${T.endpoint || 'the endpoint'} may be blocked or fail review` });
  const cfg = { ...T, creativeId: T.creativeId || (/^[A-Za-z0-9]/.test(name) ? name : 'p' + name).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 100) };
  delete cfg.enabled; delete cfg.preview;              // studio switches, not client options
  const js = trackingJs.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  return `<script>window.__PLAYABLE_TRACKING__=${jsonSafe(JSON.stringify(cfg))};</script>\n<script>${js}</script>\n`;
}

function emptyResult(errors, warnings, network) {
  return { files: {}, main: '', mime: '', html: new Uint8Array(0), report: { ok: false, network: { id: network && network.id ? network.id : network }, errors, warnings, info: [], totalBytes: 0, limitBytes: 0, breakdown: [], assets: { count: 0, bytes: 0, byKind: {}, top: [] } } };
}

/** the zip a zip-type export contains, parsed (for tests / the editor's size panel) */
export function readExportZip(zipBytes) { return zipEntryStats(zipBytes); }
export { td as _decoder };
