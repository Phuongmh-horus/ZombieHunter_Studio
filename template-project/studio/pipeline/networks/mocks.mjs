// Host-side mocks of the ad networks' containers for pipeline/networks/test_adapters.mjs.
//
// Every mock reproduces what the network's documentation (or, where no page could be read, the open-source implementation named in the comment) says the container
// provides, and RECORDS what the playable calls: window.__calls = [{ seq, t, api, args }] (api names are the documented ones: 'mraid.open', 'ExitApi.exit', ...).
// docs/NETWORKS.md has the sources; each section here names the one it follows.
//
//   hostFor(kind, opts) -> { init, scripts:[{ url, body }], framed, hostJs, note }
//     init     JS run before any script of the page, in every frame (context.addInitScript)
//     scripts  absolute / page-relative URLs the container serves (the SDK tags of the profile: mraid.js, exitapi.js, playable-sdk.js, dapi.js)
//     framed   the playable runs inside an iframe of a host page (Vungle / ironSource DAPI containers are the parent window)
//     hostJs   JS of the host page (runs in the PARENT window when framed)
//
// kinds: none | mraid2 | mraid3 | applovin | liftoff | ironsource-dapi | ironsource-standin | ironsource-mraid | mintegral | vungle | meta | google | tiktok
// The functions below are serialised with toString(): they must be self-contained (no closure variables).

export const ORIGIN = 'https://ad.test';
export const AD_URL = ORIGIN + '/ad/index.html';
export const HOST_URL = ORIGIN + '/host.html';
export const MRAID_URL = ORIGIN + '/ad/mraid.js';
export const DAPI_URL = ORIGIN + '/dapi/dapi.js';

// literal URLs of the documentation, written out again on purpose (the profiles must agree with them, not with their own constants)
export const DOC_GOOGLE_EXITAPI = 'https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js';
export const DOC_TIKTOK_SDK = 'https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js';

export const STORE = { ios: 'https://apps.apple.com/app/id0000000000', android: 'https://play.google.com/store/apps/details?id=com.example.templateproject', default: 'https://play.google.com/store/apps/details?id=com.example.templateproject' };   // CONTRACTS 8: Android real, iOS = PLACEHOLDER (id0000000000)
export const UA = {
  android: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1',
  desktop: undefined,
};

const inline = (fn, opts) => '(' + fn.toString() + ')(' + JSON.stringify(opts || {}) + ');';

/** recorder shared by every mock: window.__rec(api, ...args) -> window.__calls; window.open is a recording stub (a real webview would leave the page) */
export const REC_INIT = inline(function () {
  var top = window;
  try { if (window.top && window.top.__seqHolder) top = window.top; } catch (e) { top = window; }
  if (!top.__seqHolder) top.__seqHolder = { n: 0 };
  window.__calls = window.__calls || [];
  window.__rec = function (api) {
    var a = Array.prototype.slice.call(arguments, 1);
    var h = top.__seqHolder; h.n++;
    window.__calls.push({ seq: h.n, t: Date.now(), api: api, args: a });
  };
  window.open = function (u, t) { window.__rec('window.open', u, t); return null; };
});

/* ---------------------------------------------------------------------------------------------------------------------------------------------- MRAID */

/**
 * IAB MRAID 2.0 / 3.0 bridge (https://www.iab.com/wp-content/uploads/2017/07/MRAID_3.0_FINAL.pdf, .../2015/08/IAB_MRAID_v2_FINAL.pdf):
 * mraid.getState() is 'loading' until the host fires 'ready' (then 'default'); isViewable(); events viewableChange(bool), stateChange(state), error(message, action),
 * MRAID 3.0: exposureChange(percent, rect, occlusions), audioVolumeChange(percent | null); methods are not usable while loading (host answers with an 'error' event).
 * Host controls: window.__host.viewable(bool), volume(0..100|null), close().
 */
function mraidBridge(o) {
  var L = {}, state = 'loading', viewable = o.startViewable !== false, v3 = parseFloat(o.version) >= 3;
  function emit(e) { var a = Array.prototype.slice.call(arguments, 1); (L[e] || []).slice().forEach(function (f) { try { f.apply(null, a); } catch (x) { /* a listener must not break the host */ } }); }
  function guard(name, fn) {
    return function () {
      if (state === 'loading') { window.__rec('mraid.' + name + '@loading'); emit('error', 'Method ' + name + ' cannot be used while loading', name); return undefined; }
      return fn.apply(null, arguments);
    };
  }
  window.mraid = {
    getVersion: function () { return o.version; },
    getState: function () { return state; },
    getPlacementType: function () { return o.placement || 'interstitial'; },
    isViewable: function () { return viewable; },
    addEventListener: function (e, f) { (L[e] = L[e] || []).push(f); },
    removeEventListener: function (e, f) { L[e] = (L[e] || []).filter(function (x) { return x !== f; }); },
    open: guard('open', function (url) { window.__rec('mraid.open', url); }),
    close: guard('close', function () { window.__rec('mraid.close'); }),
    expand: guard('expand', function () { window.__rec('mraid.expand'); }),
    useCustomClose: function () {},
    getMaxSize: function () { return { width: innerWidth, height: innerHeight }; },
    getScreenSize: function () { return { width: innerWidth, height: innerHeight }; },
    getCurrentPosition: function () { return { x: 0, y: 0, width: innerWidth, height: innerHeight }; },
    getDefaultPosition: function () { return { x: 0, y: 0, width: innerWidth, height: innerHeight }; },
    supports: function () { return false; },
  };
  if (o.audioVolume !== undefined) window.mraid.getAudioVolume = function () { return o.audioVolume; };      // not in the MRAID spec: some hosts offer it
  window.__host = window.__host || {};
  window.__host.viewable = function (v) {
    viewable = !!v; window.__rec('host:viewable', viewable);
    emit('viewableChange', viewable);
    if (v3) emit('exposureChange', viewable ? 100 : 0, viewable ? { x: 0, y: 0, width: innerWidth, height: innerHeight } : null, null);
  };
  window.__host.volume = function (pct) { window.__rec('host:volume', pct); if (v3) emit('audioVolumeChange', pct); };
  window.__host.close = function () { state = 'hidden'; emit('stateChange', 'hidden'); };
  setTimeout(function () { state = 'default'; window.__rec('host:ready'); emit('ready'); }, o.loadMs === undefined ? 60 : o.loadMs);
}

/** AppLovin's SDK provides ALPlayableAnalytics (https://support.applovin.com/en/growth/promoting-your-apps/welcome-to-applovin/playable-analytics-integration) */
function alAnalytics() {
  window.ALPlayableAnalytics = { trackEvent: function (name) { window.__rec('ALPlayableAnalytics.trackEvent', name); } };
}

/* ---------------------------------------------------------------------------------------------------------------------------------------------- ironSource dapi */

/**
 * ironSource dapi object (names read in open-source code that implements ironSource's protocol: @smoud/playable-sdk 1.2.1): isReady(), isViewable(), getAudioVolume(),
 * getScreenSize(), addEventListener / removeEventListener ('ready', 'viewableChange' -> { isViewable }, 'audioVolumeChange' -> volume, 'adResized' -> { width, height }),
 * openStoreUrl(). Served as the script the container names in its answer to the bootstrap snippet ("$$DAPI_SERVICE:{ name:'connection.getDapiUrl', data:url }");
 * loading it REPLACES the stand-in object in window.dapi.
 */
function realDapi(o) {
  var L = {}, ready = false, vis = false, vol = 1;
  function emit(e, p) { (L[e] || []).slice().forEach(function (f) { try { f(p); } catch (x) { /* ignore */ } }); }
  window.dapi = {
    isReady: function () { return ready; },
    isViewable: function () { return vis; },
    getAudioVolume: function () { return vol; },
    getScreenSize: function () { return { width: innerWidth, height: innerHeight }; },
    addEventListener: function (e, f) { (L[e] = L[e] || []).push(f); },
    removeEventListener: function (e, f) { L[e] = (L[e] || []).filter(function (x) { return x !== f; }); },
    openStoreUrl: function () { window.__rec('dapi.openStoreUrl'); },
  };
  window.__host = window.__host || {};
  window.__host.viewable = function (v) { vis = !!v; window.__rec('host:viewable', vis); emit('viewableChange', { isViewable: vis }); };
  window.__host.volume = function (v) { vol = v; window.__rec('host:volume', v); emit('audioVolumeChange', v); };
  setTimeout(function () { ready = true; vis = o.startViewable !== false; window.__rec('host:ready'); emit('ready'); }, o.readyMs === undefined ? 80 : o.readyMs);
}

/** the parent window of a DAPI container: answers the bootstrap snippet's request (window.__host forwards to the real dapi mock inside the ad frame) */
function dapiContainer(o) {
  var inner = function () { return document.getElementById('f').contentWindow.__host; };
  window.__host = {
    viewable: function (v) { inner().viewable(v); },
    volume: function (v) { inner().volume(v); },
  };
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (typeof d !== 'string') return;
    window.__rec('postMessage', d);
    var i = d.indexOf('$$DAPI_AD:');
    if (i < 0) return;
    var msg;
    try { msg = JSON.parse(d.slice(i + '$$DAPI_AD:'.length)); } catch (x) { return; }
    if (msg && msg.state === 'getDapiUrl' && !o.silent) {
      setTimeout(function () {
        window.__rec('host:answer-getDapiUrl');
        e.source.postMessage('$$DAPI_SERVICE:' + JSON.stringify({ name: 'connection.getDapiUrl', data: o.dapiUrl }), '*');
      }, o.answerMs || 30);
    }
  });
}

/* ---------------------------------------------------------------------------------------------------------------------------------------------- bridges */

/** Mintegral: window.gameReady / gameEnd / install are provided by the SDK (the playable calls them); the SDK calls the playable's global gameStart() after gameReady, gameClose() when the ad closes */
function mintegralSdk(o) {
  if (o.noInstall !== true) window.install = function () { window.__rec('install', arguments.length); };
  window.gameReady = function () {
    window.__rec('gameReady');
    if (o.autoStart !== false) setTimeout(function () { if (typeof window.gameStart === 'function') { window.__rec('host:gameStart'); window.gameStart(); } }, 40);
  };
  window.gameEnd = function () { window.__rec('gameEnd'); };
}

/** Vungle / Liftoff Monetize: the playable is framed; the container receives parent.postMessage('complete' | 'download', '*') and fires ad-event-pause / ad-event-resume on the ad's window */
function vungleContainer() {
  window.addEventListener('message', function (e) { window.__rec('postMessage', e.data); });
  var frame = function () { return document.getElementById('f').contentWindow; };
  window.__host = {
    pause: function () { window.__rec('host:ad-event-pause'); frame().dispatchEvent(new Event('ad-event-pause')); },
    resume: function () { window.__rec('host:ad-event-resume'); frame().dispatchEvent(new Event('ad-event-resume')); },
  };
}

/** Meta (and Moloco): FbPlayableAd.onCTAClick() is provided by the container ("without any parameters") */
function fbPlayable() {
  window.FbPlayableAd = { onCTAClick: function () { window.__rec('FbPlayableAd.onCTAClick', arguments.length); } };
}

/** exitapi.js (read live on 2026-10-02): defines ExitApi.exit(), FbPlayableAd / playableSDK stand-ins and REPLACES window.open */
function googleExitApi() {
  window.ExitApi = { exit: function () { window.__rec('ExitApi.exit', arguments.length); }, close: function () {}, delayCloseButton: function () {} };
  window.open = function (u) { window.__rec('exitapi:window.open', u); return null; };
}

/** TikTok / Pangle playable-sdk.js: window.openAppStore() */
function tiktokSdk() {
  window.openAppStore = function () { window.__rec('openAppStore', arguments.length); };
}

const rec = (fn, o) => REC_INIT + inline(fn, o);

/**
 * @param kind  see the header
 * @param opts  { version, loadMs, startViewable, readyMs, silent, noInstall, autoStart, analytics }
 */
export function hostFor(kind, opts = {}) {
  const base = { init: REC_INIT, scripts: [], framed: false, hostJs: '', note: '' };
  switch (kind) {
    case 'none': return { ...base, note: 'no container' };
    case 'mraid2': return { ...base, init: rec(mraidBridge, { version: '2.0', ...opts }), note: 'IAB MRAID 2.0 bridge injected by the host' };
    case 'mraid3': return { ...base, init: rec(mraidBridge, { version: '3.0', ...opts }), note: 'IAB MRAID 3.0 bridge injected by the host' };
    case 'mraid-tag': return { ...base, scripts: [{ url: MRAID_URL, body: inline(mraidBridge, { version: '3.0', ...opts }) }], note: 'the host answers the <script src="mraid.js"> request with the bridge' };
    case 'applovin': return { ...base, init: REC_INIT + inline(mraidBridge, { version: '2.0', ...opts }) + (opts.analytics === false ? '' : inline(alAnalytics)), note: 'MRAID 2.0 + ALPlayableAnalytics' };
    case 'liftoff': return { ...base, init: REC_INIT + inline(mraidBridge, { version: '3.0', ...opts }) + (opts.noLiftoff ? '' : 'window.Liftoff={open:function(){window.__rec("Liftoff.open",arguments.length)}};'), note: 'MRAID + Liftoff.open' };
    case 'ironsource-dapi': return { ...base, framed: true, scripts: [{ url: DAPI_URL, body: REC_INIT + inline(realDapi, opts) }], hostJs: inline(dapiContainer, { dapiUrl: DAPI_URL, ...opts }), note: 'container answers the DAPI bootstrap, serves the real dapi' };
    case 'ironsource-standin': return { ...base, framed: true, hostJs: inline(dapiContainer, { dapiUrl: DAPI_URL, silent: true }), note: 'container never answers: the bootstrap stand-in stays in window.dapi' };
    case 'ironsource-mraid': return { ...base, init: rec(mraidBridge, { version: '2.0', ...opts }), note: 'ironSource Exchange: MRAID' };
    case 'mintegral': return { ...base, init: rec(mintegralSdk, opts), note: 'Mintegral SDK globals' };
    case 'vungle': return { ...base, framed: true, hostJs: inline(vungleContainer), note: 'Vungle container: postMessage + ad-event-pause / resume' };
    case 'meta': return { ...base, init: rec(fbPlayable), note: 'FbPlayableAd' };
    case 'google': return { ...base, scripts: [{ url: DOC_GOOGLE_EXITAPI, body: REC_INIT + inline(googleExitApi) }], note: 'exitapi.js answers the head script tag' };
    case 'tiktok': return { ...base, scripts: [{ url: DOC_TIKTOK_SDK, body: REC_INIT + inline(tiktokSdk) }], note: 'playable-sdk.js answers the SDK script tag' };
    default: throw new Error('unknown host kind ' + kind);
  }
}

/** which host kind(s) a profile id is tested against by default: [{ kind, label, opts }] (the first one is the primary) */
export const HOSTS_OF = {
  generic: ['none'],
  mraid: ['mraid-tag', 'mraid2', 'mraid3'],
  applovin: ['applovin'],
  unity: ['mraid3'],
  ironsource: ['ironsource-dapi', 'ironsource-mraid', 'ironsource-standin'],
  mintegral: ['mintegral'],
  mintegral_zip: ['mintegral'],
  vungle: ['vungle'],
  liftoff: ['liftoff'],
  facebook: ['meta'],
  facebook_html: ['meta'],
  google: ['google'],
  tiktok: ['tiktok'],
  moloco: ['meta'],
  inmobi: ['mraid3'],
};
