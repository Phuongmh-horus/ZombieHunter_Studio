// Ad-network profiles: everything the EXPORTER needs to know about a network (file type, size limit, markup the network requires, extra zip files, allowed
// external URLs) - the RUNTIME half is src/playable/ads.js (createAdapter). Pure strings / objects, no DOM, no Node API: runs in Node and in the browser.
//
//   import { getNetwork, listNetworks } from './networks.js';
//   const net = getNetwork('mintegral');
//   net.head(ad, ctx)        extra <head> markup (meta / script tags the network requires)           -> string
//   net.preScript(ad, ctx)   JS placed BEFORE the runtime (raw JS, or markup that starts with "<script", the exporter keeps that as is)  -> string
//   net.bodyEnd(ad, ctx)     markup at the very end of <body> (after the runtime; no profile needs it, the TikTok SDK tag goes through preScript for that reason) -> string
//   net.extraFiles(ad, ctx)  { [fileName]: string | Uint8Array } added next to the main file of a zip export (TikTok config.json)
//   ...                      id, name, output, maxBytes, limitBasis, htmlName, zipLayout, externalAllow, ctaApi, specChecked, notes, rules, sources, preview (see `profile()` below)
//
// Everything here was checked against the networks' documentation on 2026-10-02; docs/NETWORKS.md has the quotes, the URLs, what could NOT be read and the open
// questions. The `confidence` of each profile says how far the numbers can be trusted; `notes` says what to look at in the network's own preview tool.
//
// `ad` = the resolved `ad` config of the export (src/playable/adcfg.js). Options of the profiles live in `ad[networkId]` (or `ad.extra[networkId]`, `ad.extra`, `ad`):
//   mraidScript true|false          include / omit <script src="mraid.js"> (profiles that use MRAID; the default is per network, see `rules.mraidScript`)
//   protocol 'both'|'dapi'|'mraid'  ironSource only
//   sdkUrl string                   TikTok only: another playable SDK URL (the SDK URL of other TikTok / Pangle regions)
//   config object                   TikTok only: more keys for config.json
//   headHtml / preScriptJs / bodyEndHtml   raw strings appended to head / preScript / bodyEnd of ANY profile: the escape hatch for what only the network's test tool can tell

export const SPEC_DATE = '2026-10-02';
const MB = 1000 * 1000;       // the networks write "5 MB" and never say MiB: decimal megabytes, the stricter reading

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** option lookup, same layering as the adapter (ads.js readCfg): ad[id] -> ad.extra[id] -> ad.extra -> ad */
function opt(ad, ids, key, fallback) {
  const a = isObj(ad) ? ad : {};
  const ex = isObj(a.extra) ? a.extra : {};
  const layers = [];
  for (const id of ids) { if (isObj(a[id])) layers.push(a[id]); if (isObj(ex[id])) layers.push(ex[id]); }
  layers.push(ex, a);
  for (const L of layers) if (L[key] !== undefined) return L[key];
  return fallback;
}
const str = (v) => (typeof v === 'string' ? v : '');
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const orientationOf = (ad) => (isObj(ad) && (ad.orientation === 'portrait' || ad.orientation === 'landscape') ? ad.orientation : 'both');

/* ------------------------------------------------------------------------------------------------------------------------------ ES5 snippets */
// These run in old webviews: ES5 only (no let / const / arrow functions / template strings). They must not contain the patterns the exporter's external-URL scan
// reads as attributes (`src=`, `href=`, `data=` ...) and must not use any forbidden API (src/export/validate.js FORBIDDEN_TOKENS).

/** `globalThis` does not exist in the oldest webviews (Vungle's legacy runtime; bundles reference it): one line, harmless everywhere */
export const COMPAT_JS = 'window.globalThis=window.globalThis||window;';

/**
 * Event bus shared with src/playable/ads.js (`ensureBus`): same shape { h:[history], l:[listeners], on(f), emit(type, detail) }, so events fired by a network (Mintegral
 * gameStart / gameClose, Vungle pause / resume) BEFORE the runtime has loaded are replayed to the adapter.
 */
export const BUS_JS = 'if(!window.__plNet||!window.__plNet.h||!window.__plNet.l){window.__plNet={h:[],l:[],'
  + 'on:function(f){this.l.push(f);for(var i=0;i<this.h.length;i++){try{f(this.h[i][0],this.h[i][1])}catch(e){}}},'
  + 'emit:function(t,d){this.h.push([t,d]);if(this.h.length>50)this.h.shift();var l=this.l.slice();for(var i=0;i<l.length;i++){try{l[i](t,d)}catch(e){}}}}}';

/** Mintegral: the SDK CALLS the global functions gameStart() and gameClose() (the playable must define them); gameReady / gameEnd / install are provided BY the SDK and called by us */
export const MINTEGRAL_JS = BUS_JS + ';function gameStart(){window.__plNet.emit("gameStart")}function gameClose(){window.__plNet.emit("gameClose")}';

/**
 * Vungle / Liftoff Monetize: the two literal calls `parent.postMessage('download','*')` and `parent.postMessage('complete','*')` have to be present in the page text (the Creative
 * Verifier greps for the first one: "parent.postMessage('download','*') NOT found!"), pause / resume arrive as window events.
 */
export const VUNGLE_JS = BUS_JS + ';window.__plVungle={download:function(){parent.postMessage(\'download\',\'*\')},complete:function(){parent.postMessage(\'complete\',\'*\')}};'
  + 'window.addEventListener("ad-event-pause",function(){window.__plNet.emit("pause")});window.addEventListener("ad-event-resume",function(){window.__plNet.emit("resume")})';

/**
 * ironSource DAPI bootstrap: leaves a stand-in in window.dapi (isDemoDapi, isReady() false) and asks the container (parent window) for the real dapi script through postMessage
 * ("$$DAPI_AD:" / "$$DAPI_SERVICE:" / "connection.getDapiUrl"), then re-registers the listeners that were added to the stand-in.
 * SOURCE: DAPIInjectorPlugin.js of @smoud/playable-scripts 1.2.15 (MIT, Copyright (c) 2025-present Smoud, https://github.com/smoudjs/playable-scripts), taken on 2026-10-02 from the
 * npm tarball (`npm pack @smoud/playable-scripts@1.2.15`, core/plugins/DAPIInjectorPlugin.js; the same file is served at
 * https://cdn.jsdelivr.net/npm/@smoud/playable-scripts@1.2.15/core/plugins/DAPIInjectorPlugin.js); the only change is `n.src=e` -> `n.setAttribute("src",e)` (same behaviour; the
 * exporter's external-URL scan would take `src=e` for an attribute). apponboard's ironSource page says "The ad must include the DAPI script within the HTML head section".
 * NOT verified against ironSource's own documentation (its pages redirect to the Unity docs and the DAPI page is gone there): docs/NETWORKS.md, "ironSource".
 */
export const DAPI_LOADER_JS = 'function getScript(e,i){var n=document.createElement("script");n.type="text/javascript",n.async=!0,i&&(n.onload=i),n.setAttribute("src",e),document.head.appendChild(n)}'
  + 'function parseMessage(e){var i=e.data,n=i.indexOf(DOLLAR_PREFIX+RECEIVE_MSG_PREFIX);if(-1!==n){var t=i.slice(n+2);return getMessageParams(t)}return{}}'
  + 'function getMessageParams(e){var i,n=[],t=e.split("/"),a=t.length;if(-1===e.indexOf(RECEIVE_MSG_PREFIX)){if(a>=2&&a%2===0)for(i=0;a>i;i+=2)n[t[i]]=t.length<i+1?null:decodeURIComponent(t[i+1])}else{var o=e.split(RECEIVE_MSG_PREFIX);void 0!==o[1]&&(n=JSON&&JSON.parse(o[1]))}return n}'
  + 'function getDapi(e){var i=parseMessage(e);if(!i||i.name===GET_DAPI_URL_MSG_NAME){var n=i.data;getScript(n,onDapiReceived)}}'
  + 'function invokeDapiListeners(){for(var e in dapiEventsPool)dapiEventsPool.hasOwnProperty(e)&&dapi.addEventListener(e,dapiEventsPool[e])}'
  + 'function onDapiReceived(){dapi=window.dapi,window.removeEventListener("message",getDapi),invokeDapiListeners()}'
  + 'function init(){window.dapi.isDemoDapi&&(window.parent.postMessage(DOLLAR_PREFIX+SEND_MSG_PREFIX+JSON.stringify({state:"getDapiUrl"}),"*"),window.addEventListener("message",getDapi,!1))}'
  + 'var DOLLAR_PREFIX="$$",RECEIVE_MSG_PREFIX="DAPI_SERVICE:",SEND_MSG_PREFIX="DAPI_AD:",GET_DAPI_URL_MSG_NAME="connection.getDapiUrl",dapiEventsPool={},'
  + 'dapi=window.dapi||{isReady:function(){return!1},addEventListener:function(e,i){dapiEventsPool[e]=i},removeEventListener:function(e){delete dapiEventsPool[e]},isDemoDapi:!0};init();';

const script = (js) => `<script>${js}</script>`;
const MRAID_TAG = '<script src="mraid.js"></script>';

/** TikTok / Pangle playable SDK (lower case path: the capitalised variant printed on one of the help pages answers 404, checked live on 2026-10-02) */
export const TIKTOK_SDK_URL = 'https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js';
/** Google Ads: exitapi.js defines ExitApi (and FbPlayableAd / playableSDK stand-ins) and replaces window.open */
export const GOOGLE_EXITAPI_URL = 'https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js';

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
const allowUrl = (u) => `^${escRe(u)}$`;
const MRAID_ALLOW = ['^mraid\\.js$'];

/* ------------------------------------------------------------------------------------------------------------------------------ profile factory */

const DEFAULT_ZIP = Object.freeze({ main: 'index.html', name: '{name}.zip' });

/**
 * Fills the defaults, adds the escape hatches (ad.<id>.headHtml / preScriptJs / bodyEndHtml) and freezes the result.
 *   id, name, group            identity; group = UI family
 *   output 'html'|'zip'        what the exporter writes
 *   htmlName                   file name of an html export ('{name}.html' or 'index.html'; {name} = sanitised export name); src/export/exporter.js honours it
 *   maxBytes, limitBasis       hard size limit in bytes; 'file' = the produced file, 'zip' = the zip file, 'unzipped' = sum of the files inside
 *   warnBytes                  advisory size (a stricter figure found in another official page, or a recommendation)
 *   zipLayout                  { main:'index.html' | '{name}/{name}.html', name:'{name}.zip' }  ({name} = sanitised export name)
 *   externalAllow              RegExp sources: the only external URLs the page may contain (the network's own SDK tags)
 *   ctaApi, lifecycle[]        what the adapter calls (display strings)
 *   adapter                    strategy id in src/playable/ads.js
 *   rules                      { autoRedirect:'forbidden'|'discouraged'|'allowed', networkRequests:'forbidden'|'discouraged'|'allowed' (ad.tracking: not inlined | inlined + warning | inlined),
 *                                mraidScript:boolean|null, domAfterReady?:boolean, forbid:[], require:[] }  (checked by validateOutput / checkAdConfig;
 *                              domAfterReady = the network documents "no DOM access before the MRAID ready event": the entry awaits adapter.sdkReady first)
 *   confidence                 'high'|'medium'|'low': how much of this profile is backed by a readable official page
 *   specChecked                { date, source, official } | null
 *   sources[], preview[], options[]   documentation links, test tools, ad.<id> options
 *   sanitizeName(name)         optional: the network's file-name alphabet (Mintegral zip)
 */
function profile(p) {
  const ids = [p.id, p.adapter || p.id];
  const extraHead = (ad) => str(opt(ad, ids, 'headHtml', ''));
  const extraPre = (ad) => str(opt(ad, ids, 'preScriptJs', ''));
  const extraBody = (ad) => str(opt(ad, ids, 'bodyEndHtml', ''));
  const join = (a, b) => (a && b ? a + '\n' + b : a || b);
  const wrapPre = (a, js) => {                       // preScript may be raw JS or "<script..." markup: appending JS to markup needs a tag
    if (!js) return a;
    if (!a) return js;
    return /^\s*<script/i.test(a) ? a + '\n' + script(js) : a + ';\n' + js;
  };
  const out = {
    group: 'other', output: 'html', htmlName: '{name}.html', limitBasis: 'file', warnBytes: 0, zipLayout: DEFAULT_ZIP, externalAllow: [], lifecycle: [], notes: [],
    sources: [], preview: [], options: [], confidence: 'medium', specChecked: null, adapter: p.id, ...p,
    rules: { autoRedirect: 'forbidden', networkRequests: 'discouraged', mraidScript: null, forbid: [], require: [], ...(p.rules || {}) },
    head: (ad, ctx) => join(p.head ? p.head(ad, ctx) : '', extraHead(ad)),
    preScript: (ad, ctx) => wrapPre(p.preScript ? p.preScript(ad, ctx) : '', extraPre(ad)),
    bodyEnd: (ad, ctx) => join(p.bodyEnd ? p.bodyEnd(ad, ctx) : '', extraBody(ad)),
    extraFiles: (ad, ctx) => (p.extraFiles ? p.extraFiles(ad, ctx) : {}),
  };
  out.zipLayout = Object.freeze({ ...DEFAULT_ZIP, ...(p.zipLayout || {}) });
  for (const k of ['externalAllow', 'lifecycle', 'notes', 'sources', 'preview', 'options']) out[k] = Object.freeze([...out[k]]);
  out.rules = Object.freeze({ ...out.rules, forbid: Object.freeze([...out.rules.forbid]), require: Object.freeze([...out.rules.require]) });
  if (out.specChecked) out.specChecked = Object.freeze({ ...out.specChecked });
  return Object.freeze(out);
}

const src = (url, kind, what, quote) => Object.freeze({ url, kind, checked: SPEC_DATE, what, ...(quote ? { quote } : {}) });
// kind: 'official'            read through the fetch tool on SPEC_DATE (the tool summarises: quotes are "as returned")
//       'official-unreadable' the official page exists but could not be read (robots.txt, script-rendered page, redirect to another site)
//       'secondary'           third-party documentation / tool vendors (used only to fill gaps, always flagged)
//       'code'                open-source production code (MIT) that implements the network's protocol
const SPEC = (url, official = true) => ({ date: SPEC_DATE, source: url, official });

/** the mraid.js tag when wanted: ad.<id>.mraidScript (true | false) wins, `dflt` otherwise (a non-boolean value counts as unset: checkAdConfig reports it) */
const mraidTag = (ad, id, dflt) => { const v = opt(ad, [id], 'mraidScript', undefined); return (typeof v === 'boolean' ? v : dflt) ? MRAID_TAG : ''; };

/* ------------------------------------------------------------------------------------------------------------------------------ the profiles */

const P = {};

P.generic = profile({
  id: 'generic', name: 'Generic HTML5 (no ad SDK)', group: 'generic', output: 'html', maxBytes: 5 * MB, confidence: 'high',
  adapter: 'generic', ctaApi: "window.open(storeUrl, '_blank')",
  lifecycle: ['no SDK: CTA opens the store URL with window.open'],
  specChecked: null,
  rules: { autoRedirect: 'allowed', networkRequests: 'allowed', mraidScript: false },
  head: () => script(COMPAT_JS),
  notes: [
    'No ad SDK: for QA, for hosting the playable on a web page, or as the base for a network that is not listed.',
    '5 MB is only the common upper limit of the listed networks (there is no spec to check against).',
    'Automatic redirects (ad.autoCtaAfterSeconds, ad.ctaOnFirstEnd, ad.maxInteractionsBeforeCta) are allowed here and nowhere else.',
  ],
});

P.mraid = profile({
  id: 'mraid', name: 'MRAID 2.0 / 3.0 (reference host)', group: 'mraid', output: 'html', maxBytes: 5 * MB, confidence: 'high',
  adapter: 'mraid', ctaApi: 'mraid.open(storeUrl)',
  lifecycle: ['wait for getState() !== "loading" or the "ready" event', 'viewableChange / exposureChange pause and resume', 'audioVolumeChange mutes', 'CTA: mraid.open(url), user initiated only'],
  specChecked: SPEC('https://www.iab.com/wp-content/uploads/2017/07/MRAID_3.0_FINAL.pdf'),
  rules: { autoRedirect: 'forbidden', mraidScript: true },
  externalAllow: MRAID_ALLOW,
  head: (ad) => [mraidTag(ad, 'mraid', true), script(COMPAT_JS)].filter(Boolean).join('\n'),
  options: [{ key: 'mraidScript', type: 'boolean', default: true, doc: 'include <script src="mraid.js"> (the host answers that request with its MRAID bridge)' }],
  notes: [
    'Reference behaviour of the IAB MRAID standard; use it for any MRAID host that has no profile of its own (Chartboost, Smadex, Digital Turbine, AdColony ...: those could not be verified, see docs/NETWORKS.md).',
    'Kayzen (help.kayzen.io, read 2026-10-02) is an MRAID 2.0 host but its page asks for creative code "<10kb" that loads "<5mb assets" from a CDN and says the code "should not contain <iframe>" / single-line comments: a self-contained export does not fit that model, there is no Kayzen profile.',
    'MRAID 3.0: "Ad designers must avoid using the string mraid.js for any purpose other than to identify the use of MRAID" - the page contains it once, in the script tag.',
    'MRAID 3.0: open() and the other methods "must be user initiated": automatic store redirects are blocked by the adapter.',
    'Kayzen Ad Viewer Tool (https://play.kayzen.io/ad-viewer/index.html) renders MRAID creatives for a quick look.',
  ],
  sources: [
    src('https://www.iab.com/wp-content/uploads/2017/07/MRAID_3.0_FINAL.pdf', 'official', 'IAB MRAID 3.0: ready / getState / viewableChange / exposureChange / audioVolumeChange / open', '"Ad designers must avoid using the string mraid.js for any purpose other than to identify the use of MRAID."'),
    src('https://www.iab.com/wp-content/uploads/2015/08/IAB_MRAID_v2_FINAL.pdf', 'official', 'IAB MRAID 2.0: the ready / loading state machine, isViewable, open', 'if (mraid.getState() === \'loading\') { mraid.addEventListener(\'ready\', showMyAd); } else { showMyAd(); }'),
    src('https://help.kayzen.io/en/articles/5718423-html-and-playable-technical-specifications', 'official', 'Kayzen MRAID guidance (ad viewer tool, mraid.open only)'),
  ],
  preview: [{ name: 'Kayzen Ad Viewer', url: 'https://play.kayzen.io/ad-viewer/index.html' }],
});

P.applovin = profile({
  id: 'applovin', name: 'AppLovin (Axon / MAX) playable', group: 'mraid', output: 'html', htmlName: 'index.html', maxBytes: 5 * MB, confidence: 'high',
  adapter: 'applovin', ctaApi: "mraid.open(storeUrl) + ALPlayableAnalytics.trackEvent('CTA_CLICKED')",
  lifecycle: [
    'ALPlayableAnalytics: LOADING (page start) -> LOADED (game ready) -> DISPLAYED (ready and viewable) -> CHALLENGE_STARTED (first run) -> CHALLENGE_PASS_25/50/75 -> CHALLENGE_SOLVED | CHALLENGE_FAILED (-> CHALLENGE_RETRY) -> ENDCARD_SHOWN',
    'wait for the MRAID ready event before any MRAID call', 'CTA: mraid.open(url) only after a user tap (never on the first tap)', 'audio and timers only after the first user interaction',
  ],
  specChecked: SPEC('https://support.applovin.com/en/growth/promoting-your-apps/welcome-to-applovin/creative-specs-and-guidelines'),
  rules: { autoRedirect: 'forbidden', mraidScript: false, domAfterReady: true, forbid: [{ pattern: 'XMLHttpRequest', flags: '', severity: 'warning', why: 'AppLovin: "External network calls are prohibited"' }] },
  externalAllow: MRAID_ALLOW,
  head: (ad) => [mraidTag(ad, 'applovin', false), script(COMPAT_JS)].filter(Boolean).join('\n'),
  options: [
    { key: 'mraidScript', type: 'boolean', default: false, doc: 'add <script src="mraid.js"> (AppLovin documents "a single in-line HTML file with no external references"; the SDK injects the bridge)' },
    { key: 'analytics', type: 'boolean', default: true, doc: 'send the ALPlayableAnalytics events (runtime option)' },
  ],
  notes: [
    'Single in-line HTML file <= 5 MB, resources embedded as base64 / base122, no external references (AppLovin asks for permission before external requests are allowed).',
    'MRAID v2.0: wait for "ready" (or getState() !== "loading") before calling MRAID; click-through only with mraid.open(), "otherwise click-through fails".',
    'No auto-click / auto-redirect, no redirect on the first tap; audio muted until the first interaction, muted again when the ad closes; the ad timer starts only after the first interaction.',
    'AppLovin renders the close button and requires a loading indicator (the exporter shell has one). Both orientations must work.',
    'Whether the page must contain <script src="mraid.js"> is NOT documented: the default is "no tag" (spec says "no external references"; open-source builders do not add it for AppLovin). If the preview reports that the MRAID object is undefined, set ad.applovin.mraidScript = true.',
    'ALPlayableAnalytics is provided by AppLovin: never define it; every call is guarded. DISPLAYED is the only required event; all events are optional for a playable with a loading screen if the whole sequence is consistent.',
    'MRAID creative page: "Do not execute any JavaScript code that modifies or references the DOM until the MRAID ready event fires." The adapter therefore attaches its own document listeners only after the host answered (rules.domAfterReady, adapter.info.policy.domAfterSdkReady); the entry awaits `adapter.sdkReady` before it creates the game (src/playable/entry.js main(); docs/NETWORKS.md section 1.3; pipeline/networks/test_entry.mjs checks it on a real export).',
    'Test: AppLovin Playable Preview (web) https://p.applov.in/playablePreview?create=1 and the "Playable Preview" iOS / Android apps.',
  ],
  sources: [
    src('https://support.applovin.com/en/growth/promoting-your-apps/welcome-to-applovin/creative-specs-and-guidelines', 'official', 'size, single HTML, MRAID v2.0, audio, orientation, no auto redirect', '"Each ad file must be 5 MB or smaller"; "Use mraid.open() for click-through actions"; "Audio must remain muted until the first user interaction"'),
    src('https://p.applov.in/playablePreview?create=1', 'official', 'AppLovin Playable Preview page (same rules)', '"Each ad must be playable and must not redirect to app stores on the first tap/click."'),
    src('https://support.applovin.com/en/max/demand-partners/demand-side-platforms/applovin-ortb-specification/creative-types', 'official', 'MAX creative types: MRAID v2.0, loading indicator, close button', '"Remove any close button from your MRAID ad. AppLovin supplies the close button."'),
    src('https://support.applovin.com/en/growth/promoting-your-apps/welcome-to-applovin/playable-analytics-integration', 'official', 'ALPlayableAnalytics events', '"Do not define ALPlayableAnalytics" (the SDK provides it); "DISPLAYED is the only strictly required event"'),
    src('https://playablekit.app/applovin-playable-ads.html', 'secondary', 'the page does NOT say whether mraid.js is included'),
    src('https://makeitplayable.com/networks', 'secondary', 'claims "MRAID Injected by the SDK - the build must not add its own script tag" (unverified)'),
  ],
  preview: [{ name: 'AppLovin Playable Preview', url: 'https://p.applov.in/playablePreview?create=1' }],
});

P.unity = profile({
  id: 'unity', name: 'Unity Ads (MRAID 3.0)', group: 'mraid', output: 'html', htmlName: 'index.html', maxBytes: 5 * MB, confidence: 'high',
  adapter: 'unity', ctaApi: 'mraid.open(storeUrl)',
  lifecycle: ['wait for the MRAID viewableChange event before starting the playable', 'CTA: mraid.open(storeUrl), never automatic', 'respect isViewable'],
  specChecked: SPEC('https://docs.unity.com/en-us/grow/acquire/creatives/playable/specifications'),
  rules: { autoRedirect: 'forbidden', mraidScript: true, forbid: [{ pattern: 'XMLHttpRequest', flags: '', severity: 'warning', why: 'Unity: "Ads should not need any network requests (XHR)"' }] },
  externalAllow: MRAID_ALLOW,
  head: (ad) => [mraidTag(ad, 'unity', true), script(COMPAT_JS)].filter(Boolean).join('\n'),
  options: [{ key: 'mraidScript', type: 'boolean', default: true, doc: 'include <script src="mraid.js"> (the Unity Ads webview "provides MRAID"; not stated whether the tag is needed)' }],
  notes: [
    '"Contained in a single HTML index file (index.html), with no links to other files or folders", inlined, minified, under 5 MB, MRAID 3.0 compliant.',
    '"Ads should wait for the MRAID viewableChange event before starting playable content": the adapter gates game.start() on it (4 s timeout if the host never reports).',
    '"Do not automatically redirect or use the first touch to redirect to the app store": automatic redirects are blocked. Both orientations must be supported; Android 4.4+, iOS 9+ are the stated baselines.',
    'The store URL must be set under the playable settings of the campaign and (PlayTurbo FAQ, secondary) match the URL inside the bundle exactly; use apps.apple.com, not itunes.apple.com, for iOS (secondary, unverified).',
    'The mraid.js tag is included by default (MRAID 3.0 says an ad identifies MRAID by requesting it; open-source builders add it for Unity). If Unity\'s validation complains about links to other files set ad.unity.mraidScript = false.',
    'Test: Unity "Ad Testing" app (https://docs.unity.com/en-us/grow/acquire/creatives/creative-packs/test): the .html must be reachable by https URL.',
  ],
  sources: [
    src('https://docs.unity.com/en-us/grow/acquire/creatives/playable/specifications', 'official', 'Unity playable specification', '"Under 5 MB."; "Ads should wait for the MRAID viewableChange event before starting playable content."'),
    src('https://docs.unity.com/en-us/user-acquisition/creatives/creative-specifications', 'official', 'same list on the UA creative specifications page'),
    src('https://docs.unity.com/en-us/grow/acquire/creatives/end-cards/playable', 'official', 'playable END cards: "Do not automatically redirect or use the first touch to redirect to the app store."'),
    src('https://docs.unity.com/en-us/grow/acquire/creatives/creative-packs/test', 'official', 'Ad Testing app: https URL, .html extension, < 5 MB'),
    src('https://doc.playturbo.com/export-and-deployment/faqs-for-export-and-deployment.md', 'secondary', 'store URL must match the campaign URL; apps.apple.com'),
  ],
  preview: [{ name: 'Unity Ad Testing app', url: 'https://docs.unity.com/en-us/grow/acquire/creatives/creative-packs/test' }],
});

P.ironsource = profile({
  id: 'ironsource', name: 'ironSource / Unity LevelPlay (dapi + MRAID)', group: 'mraid', output: 'html', htmlName: 'index.html', maxBytes: 5 * MB, warnBytes: 4 * MB, confidence: 'low',
  adapter: 'ironsource', ctaApi: 'dapi.openStoreUrl() | mraid.open(storeUrl)',
  lifecycle: ['dapi: isReady() / "ready" -> isViewable() + getAudioVolume() -> "viewableChange", "audioVolumeChange", "adResized"', 'MRAID: ready / viewableChange as for Unity', 'CTA: dapi.openStoreUrl() (MRAID: mraid.open(url)), never automatic'],
  specChecked: SPEC('https://docs.unity.com/en-us/grow/programmatic/ironsource-exchange/mraid-specifications-guidelines'),
  rules: { autoRedirect: 'forbidden', mraidScript: true, forbid: [{ pattern: 'XMLHttpRequest', flags: '', severity: 'warning', why: 'ironSource / Unity: no network requests' }] },
  externalAllow: MRAID_ALLOW,
  head: (ad) => {
    const protocol = ['dapi', 'mraid'].includes(opt(ad, ['ironsource'], 'protocol', 'both')) ? opt(ad, ['ironsource'], 'protocol', 'both') : 'both';
    const parts = [];
    if (protocol !== 'dapi') parts.push(mraidTag(ad, 'ironsource', true));
    if (protocol !== 'mraid') parts.push(script(DAPI_LOADER_JS));
    parts.push(script(COMPAT_JS));
    return parts.filter(Boolean).join('\n');
  },
  options: [
    { key: 'protocol', type: "'both'|'dapi'|'mraid'", default: 'both', doc: 'which bridge the page prepares for: dapi bootstrap snippet, mraid.js tag, or both (the adapter uses whichever the webview provides; a real dapi wins)' },
    { key: 'mraidScript', type: 'boolean', default: true, doc: 'include <script src="mraid.js"> (protocol both / mraid)' },
  ],
  notes: [
    'LOW CONFIDENCE: ironSource\'s own pages (developers.is.com) now redirect to docs.unity.com/grow and the DAPI page could not be found there; the DAPI names come from open-source builders (MIT) and an ironSource partner page, not from an official page.',
    'Sizes found: Unity Grow playable spec "< 5 MB" (used as the hard limit), ironSource Exchange MRAID spec "all assets + code ... up to 4MB max" (warnBytes), an app-onboarding partner page "2MB (1.3 available)". Keep the export <= 4 MB to be safe.',
    'Single self-contained index.html; no GDPR button, no own timer / close button (ironSource renders them); the creative must autoplay (no interaction needed); URLs must be https.',
    '"In order to get the size of the ad, you must use mraid.getMaxSize()" (Exchange MRAID spec): the exported page sizes itself from its container (100 % of the viewport), which is the same box; flagged as a check item.',
    'Default protocol "both": the head carries the DAPI bootstrap snippet AND <script src="mraid.js">; the adapter takes a real dapi first, then MRAID. Narrow it with ad.ironsource.protocol once the test shows which one the webview uses.',
    'ironSource Web Test Tool (https://demos.ironsrc.com/test-tool/?adUnitLoader=dapi&mode=testing) could not be fetched (robots.txt); Luna Labs says it was "deprecated in March 2023" and builds are reviewed through the dashboard - verify.',
  ],
  sources: [
    src('https://docs.unity.com/en-us/grow/programmatic/ironsource-exchange/mraid-specifications-guidelines', 'official', 'ironSource Exchange MRAID 2.0 spec', '"All assets + code downloaded to the device must be up to 4MB max."; "ironSource will render the timer and the close button. Don\'t add your own."'),
    src('https://docs.unity.com/en-us/grow/acquire/creatives/playable/specifications', 'official', 'Unity Grow playable spec (successor of the ironSource KC page)', '"Under 5 MB."; MRAID 3.0; viewableChange'),
    src('https://developers.is.com/ironsource-mobile/general/html-upload/', 'official-unreadable', 'ironSource "Submit an HTML asset for review": 302 redirect to https://docs.unity.com/en-us/grow, no content'),
    src('https://demos.ironsrc.com/test-tool/?adUnitLoader=dapi&mode=testing', 'official-unreadable', 'ironSource Playable Test Tool: robots.txt blocked the fetch'),
    src('https://community.apponboard.com/help/ironsource-playable-ads/', 'secondary', 'partner page: DAPI protocol, dapi.openStoreUrl(), "DAPI script within the HTML head section", 2 MB'),
    src('https://cdn.jsdelivr.net/npm/@smoud/playable-sdk@1.2.1/dist/esm/index.js', 'code', 'open-source SDK (MIT): dapi.isReady, addEventListener("ready" | "viewableChange" | "audioVolumeChange" | "adResized"), isViewable, getAudioVolume, getScreenSize, openStoreUrl'),
    src('https://cdn.jsdelivr.net/npm/@smoud/playable-scripts@1.2.15/core/plugins/DAPIInjectorPlugin.js', 'code', 'DAPI bootstrap snippet used by DAPI_LOADER_JS (MIT)'),
    src('https://www.pocketgamer.biz/news/69326/ironsource-launches-new-playable-test-tool-for-ads/', 'secondary', '"The tool supports the MRAID protocol and DAPI protocol - IronSource\'s external protocol."'),
  ],
  preview: [{ name: 'ironSource Playable Test Tool (not fetchable)', url: 'https://demos.ironsrc.com/test-tool/?adUnitLoader=dapi&mode=testing' }],
});

const MINTEGRAL_VIEWPORT = '<meta name="viewport" content="width=device-width,user-scalable=no,initial-scale=1.0,minimum-scale=1.0,maximum-scale=1.0">';
const mintegralBase = {
  group: 'bridge', maxBytes: 5 * MB, confidence: 'medium', adapter: 'mintegral', ctaApi: 'window.install()',
  lifecycle: ['window.gameReady() when loaded (provided by the SDK)', 'the SDK calls the global gameStart() / gameClose() that the page defines', 'window.gameEnd() once, at the first end', 'CTA: window.install() (fallback mraid.open(url) when install is missing)'],
  specChecked: SPEC('https://helpcenter.mintegral.com/en/docs/asset-specs'),
  rules: {
    autoRedirect: 'discouraged', mraidScript: false,
    require: [{ pattern: 'function gameStart', why: 'the SDK calls the global gameStart()' }, { pattern: 'function gameClose', why: 'the SDK calls the global gameClose()' }],
  },
  head: () => [MINTEGRAL_VIEWPORT, script(COMPAT_JS), script(MINTEGRAL_JS)].join('\n'),
};
const mintegralSources = [
  src('https://helpcenter.mintegral.com/en/docs/asset-specs', 'official', 'Mintegral creative asset specs, playable row', '"HTML (single file)", "5 MB"; "No fixed size. Must render in portrait or landscape modes"'),
  src('https://helpcenter.mintegral.com/en/docs/playable-ad-guide', 'official-unreadable', 'Mintegral "Playable Test Guide": only links to https://www.mindworks-creative.com/review/doc (redirects to https://www.playturbo.com/review/doc, a script-rendered page that could not be read)'),
  src('https://docs.lunalabs.io/docs/playable/ad-networks/mintegral/', 'secondary', 'Luna Labs: "Single html file (index.html) or zip file with resources"; zip, folder and html named identically; up to 5MB'),
  src('https://playablekit.app/mintegral-playable-ads.html', 'secondary', '"a ZIP archive. Mintegral does not accept a single self-contained HTML file" (contradicts the official asset page); window.install() with mraid.open(url) fallback; window.gameEnd()'),
  src('https://github.com/dkbozkurt/dkb-ply-network-converter-kit', 'secondary', 'zip with folder <Name>/<Name>.html; names limited to [A-Za-z0-9_] per the Mindworks uploader'),
  src('https://cdn.jsdelivr.net/npm/@smoud/playable-scripts@1.2.15/core/plugins/MintegralInjectorPlugin.js', 'code', 'head script of an open-source builder (MIT): function gameStart(){...} function gameClose(){...}'),
  src('https://cdn.jsdelivr.net/npm/@smoud/playable-sdk@1.2.1/dist/esm/index.js', 'code', 'open-source SDK (MIT): window.gameReady, window.gameEnd, window.install are called when present'),
];
const mintegralNotes = [
  'Mintegral\'s own "Playable Test Guide" (Mindworks) could NOT be read (script-rendered page): API names come from open-source builders (MIT code, read 2026-10-02) and third-party docs; the official asset page only gives format, size and orientation.',
  'Calls (by us): window.gameReady() when the game is loaded, window.gameEnd() once at the first end, window.install() on every CTA (fallback mraid.open(url) when install is not defined). The SDK calls the global gameStart() / gameClose() (defined in <head>): gameClose pauses and mutes.',
  'Viewport meta = the Mintegral-specific one of the open-source builder: width=device-width,user-scalable=no,initial-scale=1.0,minimum-scale=1.0,maximum-scale=1.0 (no viewport-fit=cover).',
  'Sequence found in open-source production code (@smoud/playable-sdk 1.2.1, MIT; NOT in an official page): the playable pauses itself and calls window.gameReady(); the container answers with the global gameStart(), which resumes it; window.gameEnd() is sent once when the experience is over, and ALSO right before window.install() when the user taps the CTA before the end. The adapter does the same (it waits for gameStart, 4 s timeout when no container calls it; gameEnd once, before install).',
  'Automatic redirects are not documented as forbidden; they are allowed but logged (cta:auto-discouraged). Check the Mindworks guide before using ad.autoCtaAfterSeconds.',
  'Third-party claim (unverified): Mintegral webviews are old Android forks, "ES5 only". The runtime is ES2019 + WebGL2: see docs/NETWORKS.md, "Runtime vs. network baselines".',
  'Test: the Mindworks playable test / preview tool (https://www.mindworks-creative.com/review/doc -> playturbo.com) and Mintegral\'s own playable preview.',
];

P.mintegral = profile({
  ...mintegralBase, id: 'mintegral', name: 'Mintegral (single HTML)', output: 'html', htmlName: '{name}.html',
  notes: ['Official asset page: "HTML (single file)", 5 MB. If the Mindworks uploader insists on a zip use the "mintegral_zip" profile.', ...mintegralNotes],
  sources: mintegralSources,
  preview: [{ name: 'Mindworks playable test guide / preview', url: 'https://www.mindworks-creative.com/review/doc' }],
});

P.mintegral_zip = profile({
  ...mintegralBase, id: 'mintegral_zip', name: 'Mintegral (zip: name/name.html)', output: 'zip', limitBasis: 'zip', confidence: 'low',
  zipLayout: { main: '{name}/{name}.html', name: '{name}.zip' },
  sanitizeName: (n) => String(n || 'playable').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'playable',
  notes: [
    'Zip layout from three third-party sources (Luna Labs, playablekit.app, an open-source converter): "mintegral.zip > mintegral > mintegral.html" - zip, folder and html share ONE name made of [A-Za-z0-9_]. The official asset page only mentions a single HTML file: confidence LOW.',
    'A THIRD convention (besides the official "single HTML" and the folder layout) exists in the open-source builder @smoud/playable-scripts 1.2.15 (production code, MIT): for Mintegral it writes a zip whose ROOT holds <name>.html next to the (not inlined) JS, every character outside [A-Za-z0-9] replaced by "_". Nothing official settles folder vs flat: if the uploader rejects "name/name.html" re-pack the files flat.',
    'The exporter must replace {name} in zipLayout.main (and use profile.sanitizeName for the name).',
    ...mintegralNotes,
  ],
  sources: mintegralSources,
  preview: [{ name: 'Mindworks playable test guide / preview', url: 'https://www.mindworks-creative.com/review/doc' }],
});

P.vungle = profile({
  id: 'vungle', name: 'Vungle / Liftoff Monetize (adaptive creative zip)', group: 'postmessage', output: 'zip', maxBytes: 5 * MB, limitBasis: 'unzipped', confidence: 'medium',
  adapter: 'vungle', ctaApi: "parent.postMessage('download','*')",
  lifecycle: ["parent.postMessage('complete','*') once, when the primary experience is over (first end)", "parent.postMessage('download','*') on a user tap, never together with 'complete'", 'window events ad-event-pause / ad-event-resume pause and resume audio and game'],
  specChecked: SPEC('https://support.vungle.com/hc/en-us/articles/360056663752-Dos-and-Don-ts-of-Adaptive-Creative'),
  zipLayout: { main: 'index.html', name: '{name}.zip' },
  rules: {
    autoRedirect: 'forbidden', mraidScript: false,
    forbid: [
      { pattern: 'location\\.reload', flags: '', severity: 'error', why: 'Vungle: "Never use document.location.reload."' },
      { pattern: 'window\\.location', flags: '', severity: 'warning', why: 'Liftoff / Vungle: "Do not use window.location" for click-through' },
      { pattern: '[0-9.]\\s*(vw|vh)\\b', flags: 'i', severity: 'warning', why: 'Vungle: "Avoid using vw and vh units in the CSS."', scope: 'css' },
    ],
    require: [{ pattern: "parent.postMessage('download','*')", why: 'the Creative Verifier reports "parent.postMessage(\'download\',\'*\') NOT found!" otherwise', literal: true }],
  },
  head: () => script(COMPAT_JS),
  preScript: () => VUNGLE_JS,
  notes: [
    'Zip with a FLAT layout ("Do not use nested directories. All files (e.g CSS, JS and other assets) must be kept at the same level as ad.html."): index.html at the root. The official page says "Ensure your main HTML file is named ad.html or index.html"; the Creative Verifier error list says "\'index.html\' NOT found!" - index.html is used. (PlayTurbo\'s table says "Name your main html file \'ad.html\'": rename inside the zip if the Liftoff contact asks.)',
    '"Always send a complete event in your ad experience." and "Do not use the download event without user interaction."; the asset-requirements page says "download" and "complete" events "should never trigger together" (the adapter delays a CTA by up to 450 ms after complete). Complete after >= 5 interactions when there is no clear end point (Dos and Don\'ts page); the Chinese requirements page asks for >= 3 steps of play.',
    '"Never use a close button" (Vungle generates it); "Do not use assets which are hosted externally"; no ad tracking links; no vw / vh CSS units; no document.location.reload; CTA must be visible during the whole experience; the ad must work from file://.',
    'The audio must be mutable remotely: "by including the START_MUTED token" - what that token is could not be found in any readable page (open question, ask Liftoff). Pause / resume events cover pause only.',
    'Size: "the total file size of the ad should not exceed 5MB" (the sum of the files is used as the basis). A partner page says 3 MB: unverified.',
    'MRAID is NOT part of this protocol (Liftoff Accelerate, the DSP side, uses MRAID: profile "liftoff").',
    'A third-party tutorial says some testers want itunes.apple.com store URLs instead of apps.apple.com (unverified, the opposite of what is said for Unity).',
    'Test: Liftoff Creative Verifier (install the app on a test device, upload the bundle from the browser): https://support.vungle.com/hc/en-us/articles/4908908675355-Test-Your-Playable-Asset-With-Our-Creative-Verifier',
  ],
  sources: [
    src('https://support.vungle.com/hc/en-us/articles/360056663752-Dos-and-Don-ts-of-Adaptive-Creative', 'official', 'Adaptive creative dos and don\'ts', '"Always send a complete event in your ad experience."; "Do not use the download event without user interaction."; "the total file size of the ad should not exceed 5MB."; "Do not use nested directories."; "Never use document.location.reload."; "Avoid using vw and vh units in the CSS."'),
    src('https://support.vungle.com/hc/en-us/articles/360061060131-Adaptive-Creative-Asset-Requirements', 'official', 'download / complete rules per creative type', '"download" and "complete" events should never trigger together'),
    src('https://support.vungle.com/hc/en-us/articles/4908908675355-Test-Your-Playable-Asset-With-Our-Creative-Verifier', 'official', 'Creative Verifier error list', "\"parent.postMessage('download','*') NOT found!\"; \"'index.html' NOT found!\""),
    src('https://support.vungle.com/hc/zh-cn/articles/360050398992-Vungle%E5%8F%AF%E8%AF%95%E7%8E%A9%E5%B9%BF%E5%91%8A%E5%88%B6%E4%BD%9C%E8%A6%81%E6%B1%82', 'official', 'playable production requirements (Chinese): ad-event-pause / ad-event-resume, 3 steps, no vw / vh, no location.reload()'),
    src('https://cdn.jsdelivr.net/npm/@smoud/playable-scripts@1.2.15/core/plugins/VungleLegacyRuntimePlugin.js', 'code', 'open-source builder (MIT) adds window.globalThis=window.globalThis||window; for "legacy Vungle runtimes" (COMPAT_JS)'),
    src('https://community.apponboard.com/help/vungle/', 'secondary', 'main file ad.html, 3 MB (unverified)'),
  ],
  preview: [{ name: 'Liftoff Creative Verifier', url: 'https://support.vungle.com/hc/en-us/articles/4908908675355-Test-Your-Playable-Asset-With-Our-Creative-Verifier' }],
});

P.liftoff = profile({
  id: 'liftoff', name: 'Liftoff Accelerate (MRAID + Liftoff.open)', group: 'mraid', output: 'html', htmlName: 'index.html', maxBytes: 5 * MB, warnBytes: 1 * MB, confidence: 'medium',
  adapter: 'liftoff', ctaApi: 'Liftoff.open() | mraid.open()',
  lifecycle: ['wait for the MRAID ready event, check viewable right after it, else wait for viewableChange (once)', 'CTA: Liftoff.open() when present, else mraid.open(); only after ready', 'sound only after the first user interaction'],
  specChecked: SPEC('https://docs.liftoff.io/creative_integration_api'),
  rules: { autoRedirect: 'forbidden', mraidScript: false, forbid: [{ pattern: 'window\\.location', flags: '', severity: 'warning', why: 'Liftoff: "Do not use window.location"' }] },
  externalAllow: MRAID_ALLOW,
  head: (ad) => [mraidTag(ad, 'liftoff', false), script(COMPAT_JS)].filter(Boolean).join('\n'),
  options: [{ key: 'mraidScript', type: 'boolean', default: false, doc: 'add <script src="mraid.js"> (the Liftoff page never mentions the tag)' }],
  notes: [
    'Liftoff Accelerate (the UA / DSP side) is a different product from Vungle\'s adaptive creatives (profile "vungle").',
    'Size: "We recommend that the total size of a creative ... be less than 700 kb (1 MB at the most) for creatives without videos and < 5MB for creatives with videos." The runtime alone is ~1 MB: a RECOMMENDATION is exceeded by every export (warnBytes = 1 MB). Ask the Liftoff contact whether playables get the 5 MB allowance.',
    '"Liftoff must receive creatives as a zip file containing a single folder" but "Users can upload a single HTML file directly (without a zip file)": a single index.html is exported.',
    '"Do not use any iframe elements", "Do not include a close button" (the top corners 50 x 50 px may be covered), ASCII file names only, "Do not start any audio automatically on page load".',
    'The page does not say whether mraid.js has to be referenced (default: no tag).',
  ],
  sources: [
    src('https://docs.liftoff.io/creative_integration_api', 'official', 'Liftoff Accelerate creative integration', '"open the destination URL using mraid.open (preferred) or window.open. Do not use window.location."; "Always check mraid.viewable immediately after mraid.ready and start the creative if true."; "Do not use any iframe elements."'),
  ],
});

const facebookDef = {
  id: 'facebook', name: 'Meta / Facebook playable (zip)', group: 'bridge', output: 'zip', maxBytes: 5 * MB, limitBasis: 'unzipped', confidence: 'low',
  adapter: 'facebook', ctaApi: 'FbPlayableAd.onCTAClick()',
  lifecycle: ['FbPlayableAd.onCTAClick() on every CTA (no parameters)', 'no ready / end callbacks exist'],
  specChecked: SPEC('https://en-gb.facebook.com/business/help/412951382532338', false),
  zipLayout: { main: 'index.html', name: '{name}.zip' },
  rules: {
    autoRedirect: 'discouraged', mraidScript: false,
    forbid: [
      { pattern: 'XMLHttpRequest', flags: '', severity: 'warning', why: 'Meta\'s upload tool warns "the source may contain an XMLHttpRequest" (PlayCanvas docs: that warning can be ignored when the code path is dead)' },
      { pattern: 'mraid\\.js', flags: '', severity: 'warning', why: 'secondary sources: MRAID creatives are rejected by Meta' },
    ],
  },
  head: () => script(COMPAT_JS),
  notes: [
    'LOW CONFIDENCE: Meta\'s own page ("Specifications for playable ads") cannot be fetched (robots.txt). Format and size come from PlayCanvas\' Facebook export docs and PlayTurbo\'s table: single HTML <= 2 MB (uncompressed) OR zip <= 5 MB (uncompressed). Another vendor page claims "Exactly 1 (no ZIP, no folder)" with a 5 MB ceiling: conflicting.',
    'Our exports are bigger than 2 MB, so the zip variant is the default (index.html at the root); "facebook_html" is the single-file variant (2 MB).',
    'The call is FbPlayableAd.onCTAClick() "without any parameters" (Moloco\'s official page documents the same function; PlayCanvas lists it as mandatory in the playable checklist). Meta\'s container provides the object.',
    'No external requests, no auto-playing audio; a CTA must be visible or the end card reachable early (third-party claim: within 5 s).',
    'The 2 MB (html) / 5 MB (zip) figures are called "uncompressed" by PlayCanvas: they are applied to the SUM of the files in the zip (limitBasis "unzipped").',
    'Test: the preview of the Meta Ads Manager playable upload ("Playable Preview (Beta)"); device testing needs the ad published first (PlayCanvas: "a strange limitation by Facebook").',
  ],
  sources: [
    src('https://en-gb.facebook.com/business/help/412951382532338', 'official-unreadable', 'Meta "Specifications for playable ads": ROBOTS_DISALLOWED (web.archive.org was blocked as well)'),
    src('https://developer.playcanvas.com/user-manual/editor/publishing/playable-ads/fb-playable-ads/', 'secondary', 'single HTML 2MB (uncompressed), ZIP 5MB (uncompressed); FbPlayableAd.onCTAClick() "mandatory requirement listed in the playable ad checklist"'),
    src('https://doc.playturbo.com/export-and-deployment/playable-upload-specifications-for-networks.md', 'secondary', 'table: Facebook "2 MB HTML / 5 MB Zip"'),
    src('https://playablekit.app/meta-playable-ads.html', 'secondary', 'claims "Exactly 1 (no ZIP, no folder)", "5 MB maximum, 2 MB recommended" - conflicts with the two sources above'),
    src('https://help.moloco.com/hc/en-us/articles/24124525963799-Playable-and-Interactive-End-Card-IEC-creative-guide', 'official', 'Moloco documents the same FbPlayableAd.onCTAClick() contract'),
  ],
  preview: [{ name: 'Meta Ads Manager playable preview', url: 'https://en-gb.facebook.com/business/help/412951382532338' }],
};
P.facebook = profile(facebookDef);
P.facebook_html = profile({
  ...facebookDef, id: 'facebook_html', name: 'Meta / Facebook playable (single HTML)', output: 'html', htmlName: 'index.html', maxBytes: 2 * MB, limitBasis: 'file',
  notes: ['Single-file variant: 2 MB (uncompressed) per PlayCanvas / PlayTurbo. A runtime of ~1 MB plus assets rarely fits: prefer the zip profile.', ...facebookDef.notes],
});

P.google = profile({
  id: 'google', name: 'Google Ads (App campaigns HTML5 zip)', group: 'bridge', output: 'zip', maxBytes: 5 * MB, limitBasis: 'zip', confidence: 'high',
  adapter: 'google', ctaApi: 'ExitApi.exit()',
  lifecycle: ['ExitApi.exit() on every CTA (exitapi.js is a literal <script> in <head>)', 'no ready / end callbacks exist'],
  specChecked: SPEC('https://support.google.com/google-ads/answer/9981650?hl=en'),
  zipLayout: { main: 'index.html', name: '{name}.zip' },
  externalAllow: [allowUrl(GOOGLE_EXITAPI_URL)],
  rules: {
    autoRedirect: 'discouraged', mraidScript: false,
    forbid: [
      { pattern: '<(iframe|frame|frameset)\\b', flags: 'i', severity: 'error', why: 'Google: iframes / frames are prohibited in HTML5 ads', scope: 'markup' },
      { pattern: 'createElement\\(\\s*["\']iframe', flags: 'i', severity: 'warning', why: 'Google: iframes are prohibited (script that creates one)' },
    ],
    require: [{ pattern: GOOGLE_EXITAPI_URL, why: 'the ExitApi script must be a literal <script> tag in <head>', literal: true }, { pattern: 'ad.orientation', why: 'the primary HTML file needs an ad.size or ad.orientation meta tag', literal: true },
      { pattern: '<!doctype\\s+html', flags: 'i', why: 'Google: the document must start with <!DOCTYPE html> (plus <html>, <body> and explicit end tags)' }],
  },
  head: (ad) => {
    const o = orientationOf(ad);
    const content = o === 'both' ? 'portrait,landscape' : o;
    return `<meta name="ad.orientation" content="${attr(content)}">\n<script type="text/javascript" src="${GOOGLE_EXITAPI_URL}"></script>\n${script(COMPAT_JS)}`;
  },
  notes: [
    '".ZIP file with a maximum size of 5MB and no more than 512 files" (HTML5 assets in interstitial dimensions 320x480 / 480x320 may be 5.2 MB); the zip holds only index.html (allowed types: CSS, GIF, HTML, JPEG, JS, PNG, SVG; file names letters, digits, . - _).',
    'Meta tag: <meta name="ad.orientation" content="portrait" | "landscape" | "portrait,landscape"> from ad.orientation (auto = both). "If both meta tags are declared in HTML, the "ad.orientation" value will be used.", so ad.size is not added.',
    '"the ExitAPI script must be included as a literal <script> tag in the <head> and not added through other JavaScript": it is. exitapi.js (read on 2026-10-02) defines ExitApi.exit() and REPLACES window.open with a function that opens a Google URL: the page never calls window.open for Google.',
    'Allowed external resources besides the zip: Google Fonts and Google-hosted jQuery / GreenSock / CreateJS only; the page references none. Iframes are prohibited; the document needs <!DOCTYPE html>, <html>, <body> and explicit end tags (the exporter shell has them).',
    'Open question: Google\'s validator may report the inert URL strings inside the three.js bundle (http://www.w3.org/1999/xhtml, https://jcgt.org/...) as external references: check in the upload dialog (tick "Select for App Campaigns").',
    'Google rejects "download inducement" end screens (PlayTurbo FAQ): content policy, not technical.',
  ],
  sources: [
    src('https://support.google.com/google-ads/answer/9981650?hl=en', 'official', 'About HTML5/Playable ads for App campaigns', '"Upload your asset as a .ZIP file with a maximum size of 5MB and no more than 512 files within the .ZIP."; <meta name="ad.orientation" content="portrait,landscape">; ExitApi.exit()'),
    src('https://support.google.com/google-ads/answer/12771973?hl=en', 'official', 'Fix issues with HTML5 assets for App campaigns', '"the ExitAPI script must be included as a literal <script> tag in the <head> and not added through other JavaScript."; "If both meta tags are declared in HTML, the "ad.orientation" value will be used."'),
    src(GOOGLE_EXITAPI_URL, 'official', 'exitapi.js itself (code read live): defines ExitApi, FbPlayableAd, playableSDK stand-ins and replaces window.open'),
    src('https://cdn.jsdelivr.net/npm/@smoud/playable-scripts@1.2.15/core/plugins/ExitAPIInjectorPlugin.js', 'code', 'open-source builder (MIT): the same tag + ad.size and ad.orientation meta tags'),
  ],
  preview: [{ name: 'Google Ads asset upload preview (App campaigns)', url: 'https://support.google.com/google-ads/answer/9981650?hl=en' }],
});

const tiktokConfig = (ad) => {
  const o = orientationOf(ad);
  const extra = opt(ad, ['tiktok'], 'config', null);
  return { playable_orientation: o === 'portrait' ? 1 : o === 'landscape' ? 2 : 0, ...(isObj(extra) ? extra : {}) };
};
P.tiktok = profile({
  id: 'tiktok', name: 'TikTok / Pangle (zip + config.json)', group: 'bridge', output: 'zip', maxBytes: 5 * MB, limitBasis: 'zip', confidence: 'medium',
  adapter: 'tiktok', ctaApi: 'window.openAppStore()',
  lifecycle: ['SDK script tag before our code: playable-sdk.js', 'window.openAppStore() on every CTA', 'no ready / end callbacks are documented'],
  specChecked: SPEC('https://ads.tiktok.com/resources/help/article/how-to-create-tiktok-pangle-playable-ads'),
  zipLayout: { main: 'index.html', name: '{name}.zip' },
  externalAllow: [allowUrl(TIKTOK_SDK_URL)],
  rules: {
    autoRedirect: 'forbidden', networkRequests: 'forbidden', mraidScript: false,          // TikTok notes: no "HTTP requests"
    forbid: [
      { pattern: 'mraid\\.js', flags: '', severity: 'error', why: 'TikTok: "should not be in mraid.js format"' },
      { pattern: '(?:window|document|top|self|parent)\\.location(?:\\.href)?\\s*=(?!=)|\\blocation\\.(?:replace|assign)\\s*\\(', flags: '', severity: 'warning', why: 'TikTok: "must not contain any JS redirects"' },
    ],
    require: [{ pattern: TIKTOK_SDK_URL, why: 'the playable SDK script tag is mandatory', literal: true }],
  },
  head: () => script(COMPAT_JS),
  // the SDK tag has to come "at the bottom of body and before the developer's own JS": the exporter puts bodyEnd AFTER the runtime, preScript (raw <script ...> markup is
  // kept as is) is emitted inside <body> right before the config + runtime scripts, which is exactly that position
  preScript: (ad) => `<script src="${attr(str(opt(ad, ['tiktok'], 'sdkUrl', '')) || TIKTOK_SDK_URL)}"></script>`,
  extraFiles: (ad) => ({ 'config.json': JSON.stringify(tiktokConfig(ad)) + '\n' }),
  options: [
    { key: 'sdkUrl', type: 'string', default: TIKTOK_SDK_URL, doc: 'another playable SDK URL (other TikTok / Pangle regions); the exporter reports it as an external URL' },
    { key: 'config', type: 'object', default: null, doc: 'more keys for config.json (the PlayTurbo table mentions "playable_languages" - not in the official page)' },
  ],
  notes: [
    '".zip", "smaller than 5MB (after compression)", the main html "in the first-level directory ... named index.html", plus config.json in the first-level directory: {"playable_orientation": 0 | 1 | 2} = either / portrait only / landscape only (from ad.orientation). The help page prints the example with a trailing comma (invalid JSON): valid JSON is written.',
    'Key spelling: the 2025+ article prints "playable_orientation" (also used by PlayTurbo and by an open-source builder), an older article prints "Playable_orientation" (and a capitalised SDK URL that answers 404). The lower-case spelling is used.',
    'SDK tag: <script src="' + TIKTOK_SDK_URL + '"></script> "at the bottom of body and before the developer\'s own JS" (emitted through preScript; the lower-case URL answered 200 when fetched on 2026-10-02).',
    'Forbidden: mraid.js, "loading dynamic materials via external networks", "any JS redirects", "any HTTP requests". Only the SDK tag is an external URL.',
    'SDK URL discrepancy: the official 2025+ article (and this profile) prints the lower-case .../union-fe-nc-i18n/playable/sdk/playable-sdk.js on sf16-muse-va.ibytedtos.com; the open-source builder @smoud/playable-scripts 1.2.15 injects other hosts into the HEAD: Pangle https://sf3-ttcdn-tos.pstatp.com/obj/union-fe-nc/playable/sdk/playable-sdk.js, TikTok https://sf1-ttcdn-tos.pstatp.com/obj/ttfe/union/playable/sdk/index.b5662ec443f458c8a87e.js. The official one is used; the others are not allowed by externalAllow (ad.tiktok.sdkUrl replaces it for a region that needs another).',
    'window.openAppStore is documented but the SDK bundle could only be skimmed (it is a webpack bundle with a native bridge, JSBridge / ToutiaoJSBridge, and internal sdk_open_app_store / sdk_viewable_change / mutedChange events that are NOT documented): viewability / mute are not forwarded.',
    'Third-party claim (unverified): "the first interaction has to be possible within three seconds", fixed 375x667 stage, "ES5 only" for Pangle.',
    '"You are only allowed to check your Playable ads during the preview process. Jumping to the App Store is not supported." (TikTok): the CTA can only be exercised after approval.',
  ],
  sources: [
    src('https://ads.tiktok.com/resources/help/article/how-to-create-tiktok-pangle-playable-ads', 'official', 'How to create TikTok (Pangle) playable ads', '"The main .html file in the first-level directory should be named index.html."; "Place the following code at the bottom of body and before the developer\'s own JS."; window.openAppStore();'),
    src('https://ads.tiktok.com/help/article/playable-ads?lang=en', 'official', 'About TikTok playable ads (older text: capitalised SDK URL and key)', '"smaller than 5MB (after compression)"; "Playable ad materials must not make any HTTP requests"'),
    src('https://ads.tiktok.com/help/article/specifications-for-pangle-ad-assets', 'official', 'Pangle asset specs: ".zip", "5MB", 1280x720 / 720x1280 (interstitial and rewarded)'),
    src(TIKTOK_SDK_URL, 'official', 'the SDK file: loads (200); lower-case path. The capitalised ".../Playable/sdk/Playable-sdk.js" of the old article answers 404'),
    src('https://cdn.jsdelivr.net/npm/@smoud/playable-scripts@1.2.15/core/resources/tiktok-config.json', 'code', 'open-source builder (MIT): { "playable_orientation": 0 }'),
    src('https://doc.playturbo.com/export-and-deployment/playable-upload-specifications-for-networks.md', 'secondary', 'config.json with orientation 0 / 1 / 2 and a "playable_languages" array'),
  ],
  preview: [{ name: 'TikTok Ads Manager preview (no store jump)', url: 'https://ads.tiktok.com/help/article/playable-ads?lang=en' }],
});

P.moloco = profile({
  id: 'moloco', name: 'Moloco (playable / interactive end card, single HTML)', group: 'bridge', output: 'html', htmlName: '{name}.html', maxBytes: 5 * MB, confidence: 'high',
  adapter: 'moloco', ctaApi: 'FbPlayableAd.onCTAClick()',
  lifecycle: ['FbPlayableAd.onCTAClick() on every CTA (no parameters)', 'no ready / end callbacks are documented'],
  specChecked: SPEC('https://help.moloco.com/hc/en-us/articles/24124525963799-Playable-and-Interactive-End-Card-IEC-creative-guide'),
  rules: {
    autoRedirect: 'forbidden', networkRequests: 'forbidden', mraidScript: false,
    forbid: [
      { pattern: 'XMLHttpRequest', flags: '', severity: 'error', why: 'Moloco: "must not include the JavaScript object XMLHttpRequest"' },
      { pattern: 'mraid\\.js', flags: '', severity: 'error', why: 'Moloco: "must not include mraid.js"' },
    ],
  },
  head: () => script(COMPAT_JS),
  notes: [
    'HTML5 ".html / .htm", "Less than 5MB", NOT zipped ("Ad file must not be compressed into .zip format for upload"), every asset "data-URI-compressed" into the single file, portrait and landscape.',
    'Forbidden strings: XMLHttpRequest, mraid.js; "must not make any external references such as dynamic asset loading through an external network and HTTP requests"; "Ad file assets must not include JavaScript redirect".',
    'CTA: "call the function FbPlayableAd.onCTAClick() without any parameters for redirection to app store to work as intended" (the same object as Meta\'s). PlayTurbo lists "2MB HTML / 5MB zip" for Moloco: contradicted by Moloco\'s own page, which is used.',
    'The asset pack is embedded as base64 text and turned into blob: URLs at run time (ad.urlMode / options.urlMode "data" avoids blob: for webviews that block it): not mentioned by Moloco, check with the test tool.',
    'No test tool is documented by Moloco; use the Moloco creative preview in the dashboard.',
  ],
  sources: [
    src('https://help.moloco.com/hc/en-us/articles/24124525963799-Playable-and-Interactive-End-Card-IEC-creative-guide', 'official', 'Moloco playable / IEC creative guide', '"Less than 5MB"; "must not include the JavaScript object XMLHttpRequest"; "must not include mraid.js"; "call the function FbPlayableAd.onCTAClick() without any parameters"'),
    src('https://doc.playturbo.com/export-and-deployment/playable-upload-specifications-for-networks.md', 'secondary', 'table says "2MB HTML / 5MB zip" for Moloco (contradicts the official page)'),
  ],
});

P.inmobi = profile({
  id: 'inmobi', name: 'InMobi (MRAID 3.0 playable)', group: 'mraid', output: 'html', htmlName: 'index.html', maxBytes: 5 * MB, confidence: 'medium',
  adapter: 'inmobi', ctaApi: 'mraid.open(storeUrl) | FbPlayableAd.onCTAClick()',
  lifecycle: ['<script src="mraid.js"> in <head>', 'wait for the mraid viewableChange event before initialising the playable', 'CTA: mraid.open(url); FbPlayableAd.onCTAClick() when MRAID is absent', 'no auto redirect'],
  specChecked: SPEC('https://support.inmobi.com/choice/other-resources/creative-specifications-and-guidelines'),
  rules: {
    autoRedirect: 'forbidden', networkRequests: 'forbidden', mraidScript: true,
    forbid: [{ pattern: 'XMLHttpRequest', flags: '', severity: 'error', why: 'InMobi: "External network requests (e.g., HTTP, XMLHttpRequest)" are prohibited' }],
  },
  externalAllow: MRAID_ALLOW,
  head: (ad) => [mraidTag(ad, 'inmobi', true), script(COMPAT_JS)].filter(Boolean).join('\n'),
  options: [{ key: 'mraidScript', type: 'boolean', default: true, doc: 'include <script src="mraid.js"> (the InMobi table lists it; the same page prohibits it inside "interactive end cards": set false for those)' }],
  notes: [
    'Playable ads: "Ad creatives must comply with MRAID 3.0.", table row "Maximum File Size | 5 MB", media format "HTML5 with JavaScript (JS) tags", fullscreen portrait + landscape; a single index.html with all assets inlined (data-URI) or a zipped folder; "Ensure the HTML is minified and optimized for machine reading.".',
    '"Add <script src="mraid.js"></script> in the HTML <head>", "Use mraid.open(url) to route users to app stores", "Wait for the mraid.viewableChange event before initializing the playable experience".',
    'The same page ALSO says "Inclusion of mraid.js within interactive end cards" is prohibited and that playable ads "follow the same technical requirements as Interactive End Cards": internally contradictory. The tag is included (playable ad); for an IEC set ad.inmobi.mraidScript = false.',
    'Click tracking placeholders "FbPlayableAd.onCTAClick() or $HTML_ESC_CLICK_URL" are listed. An open-source builder\'s InMobi template also defines a "var INMOBI_DSPMACROS" object ($P_AD_READY, $P_FIRST_ENGAGEMENT, $P_GAMEPLAY_DONE ...): NOT found in InMobi\'s page, not implemented - ask the InMobi contact.',
    'Prohibited: auto-redirects without user action, "External network requests (e.g., HTTP, XMLHttpRequest)", "Dynamic asset loading or JS redirects to external domains".',
  ],
  sources: [
    src('https://support.inmobi.com/choice/other-resources/creative-specifications-and-guidelines', 'official', 'InMobi creative specifications, Playable Ads section', '"Ad creatives must comply with MRAID 3.0."; table: "Maximum File Size | 5 MB"; table: "JS File Reference | Add <script src="mraid.js"></script> in the HTML <head>"'),
    src('https://cdn.jsdelivr.net/npm/@smoud/playable-scripts@1.2.15/core/utils/generateInMobiHtmlWebpackPluginConfig.js', 'code', 'open-source InMobi template (MIT): INMOBI_DSPMACROS + <script src="mraid.js">'),
  ],
});

/* ------------------------------------------------------------------------------------------------------------------------------ registry */

export const NETWORKS = Object.freeze(P);
export const NETWORK_IDS = Object.freeze(Object.keys(P));
export const DEFAULT_NETWORK = 'generic';

const ALIASES = {
  meta: 'facebook', fb: 'facebook', facebookads: 'facebook', metaads: 'facebook', 'meta_html': 'facebook_html', 'fb_html': 'facebook_html', facebookzip: 'facebook',
  pangle: 'tiktok', tiktokads: 'tiktok', 'tiktok_pangle': 'tiktok', bytedance: 'tiktok',
  levelplay: 'ironsource', is: 'ironsource', ironsrc: 'ironsource', unitylevelplay: 'ironsource', dapi: 'ironsource',
  googleads: 'google', uac: 'google', googleuac: 'google', 'google_ads': 'google',
  mtg: 'mintegral', mintegralhtml: 'mintegral', 'mintegral_html': 'mintegral', mintegralzip: 'mintegral_zip',
  unityads: 'unity', axon: 'applovin', applovinmax: 'applovin', 'liftoff_accelerate': 'liftoff', 'liftoff_monetize': 'vungle', liftoffmonetize: 'vungle',
  mraid2: 'mraid', mraid3: 'mraid', html: 'generic', plain: 'generic', none: 'generic',
};
const norm = (id) => String(id == null || id === '' ? DEFAULT_NETWORK : id).trim().toLowerCase();

/** resolves an id or alias ('meta', 'pangle', 'levelplay' ...) to the profile id, or null */
export function resolveNetworkId(id) {
  const k = norm(id);
  if (P[k]) return k;
  if (ALIASES[k] && P[ALIASES[k]]) return ALIASES[k];
  const k2 = k.replace(/[\s-]+/g, '_');
  if (P[k2]) return k2;
  if (ALIASES[k2] && P[ALIASES[k2]]) return ALIASES[k2];
  return null;
}
export const hasNetwork = (id) => resolveNetworkId(id) !== null;

/** the profile; throws a readable Error (code NETWORK_UNKNOWN) for an unknown id: the exporter reports it */
export function getNetwork(id) {
  const k = resolveNetworkId(id);
  if (!k) {
    const e = new Error(`unknown ad network '${id}' (known: ${NETWORK_IDS.join(', ')})`);
    e.code = 'NETWORK_UNKNOWN';
    throw e;
  }
  return P[k];
}

/** short summaries for UI lists / the report: [{ id, name, group, output, maxBytes, warnBytes, limitBasis, htmlName, confidence, ctaApi, specChecked }] */
export function listNetworks() {
  return NETWORK_IDS.map((id) => {
    const n = P[id];
    return { id: n.id, name: n.name, group: n.group, output: n.output, maxBytes: n.maxBytes, warnBytes: n.warnBytes, limitBasis: n.limitBasis, htmlName: n.htmlName, confidence: n.confidence, ctaApi: n.ctaApi, specChecked: n.specChecked };
  });
}

/* ------------------------------------------------------------------------------------------------------------------------------ checks */

/** codes of the findings below; AUTO_CTA_* and SIZE_* are the exporter's own codes (src/export/validate.js EXPORT_CODES), the NET_* ones are new */
export const NETWORK_CODES = {
  NETWORK_UNKNOWN: 'The requested ad network id is not known (see listNetworks()).',
  AUTO_CTA_FORBIDDEN: 'An automatic redirect option (ad.autoCtaAfterSeconds / ad.ctaOnFirstEnd / ad.maxInteractionsBeforeCta) is set but the network forbids automatic redirects: the adapter refuses them (ad.<network>.forceAutoCta overrides).',
  AUTO_CTA_DISCOURAGED: 'An automatic redirect option is set and the network does not document automatic redirects as allowed (review risk).',
  SIZE_LIMIT: 'The produced output is larger than the network limit (measured on the basis the network uses: limitBasis).',
  SIZE_NEAR_LIMIT: 'The produced output is within 10 % of the network limit.',
  NET_SIZE_ADVISORY: 'The produced output is larger than a stricter / recommended size that the network documents (warnBytes).',
  NET_ORIENTATION_NOTE: 'The network wants the playable to work in portrait AND landscape while ad.orientation names one: the page stays responsive, the value only reaches the networks that read it (Google meta tag, TikTok config.json).',
  NET_STORE_URL_HOST: 'A store URL has a host that the network (or a test tool of it) is reported to dislike.',
  NET_OPTION_INVALID: 'A per-network option of the ad config has the wrong type or value.',
  NET_MRAID_SCRIPT_IGNORED: 'ad.<network>.mraidScript is set but this profile never emits the mraid.js tag (Meta / Moloco / TikTok reject it, the others do not use MRAID).',
  NET_FORBIDDEN_STRING: 'The produced HTML contains text the network rejects (or warns about).',
  NET_REQUIRED_MISSING: 'The produced HTML lacks a literal the network checks for.',
  NET_ZIP_LAYOUT: 'The zip layout does not match the network\'s rules (main file location / flat zip / config.json).',
  NET_FILENAME: 'A file name uses characters the network does not accept.',
};

const AUTO_KEYS = (a) => {
  const used = [];
  if (Number(a.autoCtaAfterSeconds) > 0) used.push(`autoCtaAfterSeconds=${a.autoCtaAfterSeconds}`);
  if (a.ctaOnFirstEnd === true) used.push('ctaOnFirstEnd');
  if (Number(a.maxInteractionsBeforeCta) > 0) used.push(`maxInteractionsBeforeCta=${a.maxInteractionsBeforeCta}`);
  return used;
};
/** networks whose documentation asks for both orientations (ad.orientation does not reach them: the page is responsive) */
const BOTH_ORIENTATIONS = ['applovin', 'unity', 'mintegral', 'mintegral_zip', 'moloco', 'inmobi'];

/**
 * Findings about the `ad` config alone (before exporting). -> [{ code, message, severity:'error'|'warning'|'info' }]
 * Complements adcfg.validateAd (which knows nothing about networks; the empty-store-URL warning stays there).
 */
export function checkAdConfig(id, ad) {
  const out = [];
  let net;
  try { net = getNetwork(id); } catch (e) { return [{ code: 'NETWORK_UNKNOWN', message: e.message, severity: 'error' }]; }
  const a = isObj(ad) ? ad : {};
  const ids = [net.id, net.adapter];
  const add = (code, message, severity = 'warning') => out.push({ code, message, severity });
  const auto = AUTO_KEYS(a);
  const forced = opt(a, ids, 'forceAutoCta', false) === true;
  if (auto.length && net.rules.autoRedirect === 'forbidden' && !forced) add('AUTO_CTA_FORBIDDEN', `${net.name} forbids automatic redirects: ${auto.join(', ')} will be refused by the adapter (the user must tap the CTA; ad.${net.id}.forceAutoCta = true overrides it at your own risk)`);
  else if (auto.length && net.rules.autoRedirect === 'discouraged') add('AUTO_CTA_DISCOURAGED', `${net.name} does not document automatic redirects as allowed (${auto.join(', ')}): check the network's review rules / preview tool`);
  if ((a.orientation === 'portrait' || a.orientation === 'landscape') && BOTH_ORIENTATIONS.includes(net.id)) add('NET_ORIENTATION_NOTE', `${net.name} wants the playable to work in portrait and landscape; ad.orientation = '${a.orientation}' is not forwarded to it (the page stays responsive)`, 'info');
  const urls = isObj(a.storeUrls) ? a.storeUrls : {};
  if (net.id === 'unity' && /(^|\/\/)itunes\.apple\.com/i.test(str(urls.ios))) add('NET_STORE_URL_HOST', 'Unity: use apps.apple.com, not itunes.apple.com, for the iOS store URL (PlayTurbo FAQ, secondary source)');
  if (net.id === 'vungle' && /(^|\/\/)apps\.apple\.com/i.test(str(urls.ios))) add('NET_STORE_URL_HOST', 'Vungle: a third-party tutorial says some testers want itunes.apple.com instead of apps.apple.com (unverified)', 'info');
  const ms = opt(a, ids, 'mraidScript', undefined);
  if (ms !== undefined && typeof ms !== 'boolean') add('NET_OPTION_INVALID', `ad.${net.id}.mraidScript must be true or false`, 'error');
  else if (ms === true && !net.options.some((o) => o.key === 'mraidScript')) add('NET_MRAID_SCRIPT_IGNORED', `${net.name} never emits <script src="mraid.js"> (ad.${net.id}.mraidScript = true is ignored; TikTok / Moloco / Meta reject mraid.js)`);
  if (net.id === 'ironsource') {
    const p = opt(a, ids, 'protocol', 'both');
    if (!['both', 'dapi', 'mraid'].includes(p)) add('NET_OPTION_INVALID', "ad.ironsource.protocol must be 'both', 'dapi' or 'mraid'", 'error');
  }
  if (net.id === 'tiktok') {
    const c = opt(a, ids, 'config', null);
    if (c !== null && !isObj(c)) add('NET_OPTION_INVALID', 'ad.tiktok.config must be an object', 'error');
    const u = opt(a, ids, 'sdkUrl', '');
    if (u && !/^https:\/\//i.test(str(u))) add('NET_OPTION_INVALID', 'ad.tiktok.sdkUrl must be an https URL', 'error');
  }
  for (const k of ['headHtml', 'preScriptJs', 'bodyEndHtml']) {
    const v = opt(a, ids, k, undefined);
    if (v !== undefined && typeof v !== 'string') add('NET_OPTION_INVALID', `ad.${net.id}.${k} must be a string`, 'error');
  }
  return out;
}

const toText = (h) => (typeof h === 'string' ? h : h && typeof h.length === 'number' ? new TextDecoder().decode(h) : '');
const bytesOf = (v) => (typeof v === 'string' ? new TextEncoder().encode(v).length : v && typeof v.length === 'number' ? v.length : 0);
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
const SCRIPT_BLOCKS = /<script\b[\s\S]*?<\/script>/gi;
const CSS_BLOCKS = /<style\b[\s\S]*?<\/style>|\sstyle\s*=\s*"[^"]*"/gi;

/**
 * Findings about a produced export. -> [{ code, message, severity }]
 *   html      the main HTML (string | Uint8Array)
 *   files     { [path inside the zip]: Uint8Array|string }  (zip networks; the main html included)
 *   zipBytes  size of the zip file (zip networks); fileBytes = size of the html file (html networks; defaults to the length of `html`)
 *   name      the sanitised export name (fills {name} of zipLayout.main)
 * The size is measured on the network's basis (limitBasis): this is what a plain "output bytes" check cannot know.
 * rules.forbid / rules.require entries are { pattern, flags?, severity?, why, scope?: 'markup'|'css', literal? }; scope 'markup' = the HTML without <script> bodies,
 * 'css' = <style> blocks and style attributes, default = the whole text.
 */
export function validateOutput(id, { html, files, zipBytes, fileBytes, name } = {}) {
  const out = [];
  let net;
  try { net = getNetwork(id); } catch (e) { return [{ code: 'NETWORK_UNKNOWN', message: e.message, severity: 'error' }]; }
  const add = (code, message, severity = 'error') => out.push({ code, message, severity });
  const text = toText(html);
  const htmlBytes = typeof fileBytes === 'number' ? fileBytes : bytesOf(html);
  const names = files ? Object.keys(files) : [];
  let measured = htmlBytes, what = 'the html file';
  if (net.output === 'zip') {
    if (net.limitBasis === 'unzipped') { measured = names.length ? names.reduce((n, k) => n + bytesOf(files[k]), 0) : htmlBytes; what = 'the files inside the zip (uncompressed)'; }
    else if (typeof zipBytes === 'number') { measured = zipBytes; what = 'the zip file'; }
  }
  if (net.maxBytes && measured > net.maxBytes) add('SIZE_LIMIT', `${net.name}: ${what} is ${kb(measured)} (${measured} bytes), over the limit of ${kb(net.maxBytes)} (${net.maxBytes} bytes)`);
  else {
    if (net.maxBytes && measured > net.maxBytes * 0.9) add('SIZE_NEAR_LIMIT', `${net.name}: ${what} is ${kb(measured)}, within 10 % of the limit of ${kb(net.maxBytes)}`, 'warning');
    if (net.warnBytes && measured > net.warnBytes) add('NET_SIZE_ADVISORY', `${net.name}: ${what} is ${kb(measured)}, above the ${kb(net.warnBytes)} the network documents as ${net.warnBytes < net.maxBytes ? 'recommended / stricter' : 'advisory'}`, 'warning');
  }
  const view = { all: text };
  const scoped = (scope) => {
    if (scope === 'markup') return view.markup || (view.markup = text.replace(SCRIPT_BLOCKS, '<script></script>'));
    if (scope === 'css') return view.css || (view.css = (text.replace(SCRIPT_BLOCKS, '').match(CSS_BLOCKS) || []).join('\n'));
    return text;
  };
  for (const r of net.rules.forbid) {
    const m = scoped(r.scope).match(new RegExp(r.pattern, r.flags || ''));
    if (m) add('NET_FORBIDDEN_STRING', `${net.name}: found "${m[0].slice(0, 60)}" - ${r.why}`, r.severity || 'error');
  }
  for (const r of net.rules.require) {
    const ok = r.literal ? text.includes(r.pattern) : new RegExp(r.pattern, r.flags || '').test(text);
    if (!ok) add('NET_REQUIRED_MISSING', `${net.name}: the page lacks "${r.pattern}" - ${r.why}`);
  }
  if (net.output === 'zip' && files) {
    const main = String(net.zipLayout.main);
    if (name || !/\{name\}/.test(main)) {
      const want = main.replace(/\{name\}/g, name || '');
      if (!names.includes(want)) add('NET_ZIP_LAYOUT', `${net.name}: the zip must contain '${want}' (found: ${names.join(', ') || 'nothing'})`);
    }
    if (net.id === 'vungle' && names.some((n) => n.includes('/'))) add('NET_ZIP_LAYOUT', 'Vungle: "Do not use nested directories": every file must be at the root of the zip');
    if (net.id === 'tiktok' && !names.includes('config.json')) add('NET_ZIP_LAYOUT', 'TikTok: config.json is required in the first-level directory');
    if (net.id === 'google' && names.length > 512) add('NET_ZIP_LAYOUT', 'Google: no more than 512 files per zip');
    for (const n of names) if (/[^A-Za-z0-9._\-\/]/.test(n)) add('NET_FILENAME', `${net.name}: '${n}' has characters outside letters, digits, . _ - /`, 'warning');
  }
  return out;
}
