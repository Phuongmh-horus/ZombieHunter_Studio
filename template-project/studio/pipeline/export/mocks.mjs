// Host-side mocks of the ad networks' SDK globals for the end-to-end export tests. Each mock is an init script (runs before the page's own scripts, in every
// frame) that defines the objects the network's container injects (MRAID bridge, dapi, FbPlayableAd, ExitApi ...) and RECORDS every call into window.__calls:
//     { api:'mraid.open', args:[url], t }
// The shapes follow what src/playable/ads.js (agent NETWORKS) documents; they are NOT the playable's own functions (window.gameReady / window.install of Mintegral are
// provided by the SDK too, so they are mocked here as well; the playable only calls them).
//
//   mockFor(adapterId, opts) -> { id, init, cta:{ api, url:boolean }, lifecycle:{ ready:[...], start:[...], end:[...] }, framed:boolean, viewable:boolean, sdkScripts:[{ re, body }] }
//   lifecycle lists are ordered subsequences of the recorded api names that must appear (in order) after the named phase.
//
// Window helpers available to the tests (all mocks): window.__host.viewable(bool) / window.__host.volume(0..1) simulate the container; window.__calls = recorded calls.

const REC = `
window.__calls = window.__calls || [];
window.__rec = function (api) { var a = Array.prototype.slice.call(arguments, 1); window.__calls.push({ api: api, args: a, t: Math.round(performance.now()) }); };
window.open = function (u, t) { window.__rec('window.open', u, t); return null; };
window.__host = window.__host || { viewable: function () {}, volume: function () {} };
`;

/** IAB MRAID bridge: state 'loading' -> 'ready' event -> 'default'; viewableChange true after `viewableAfterMs`. */
const mraid = ({ version = '3.0', loadMs = 150, viewableAfterMs = 120, startViewable = false } = {}) => `
(function () {
  var L = {}, state = 'loading', vis = !!${startViewable};
  var emit = function (e) { var a = Array.prototype.slice.call(arguments, 1); (L[e] || []).slice().forEach(function (f) { f.apply(null, a); }); };
  window.mraid = {
    getState: function () { return state; }, getVersion: function () { return '${version}'; }, getPlacementType: function () { return 'interstitial'; },
    isViewable: function () { return vis; },
    addEventListener: function (e, f) { (L[e] = L[e] || []).push(f); }, removeEventListener: function (e, f) { L[e] = (L[e] || []).filter(function (x) { return x !== f; }); },
    open: function (u) { window.__rec('mraid.open', u); }, close: function () { window.__rec('mraid.close'); }, expand: function () {}, useCustomClose: function () {},
    getMaxSize: function () { return { width: innerWidth, height: innerHeight }; }, getScreenSize: function () { return { width: innerWidth, height: innerHeight }; },
    supports: function () { return false; }
  };
  window.__host.viewable = function (v) { vis = !!v; emit('viewableChange', vis); if (${version === '3.0' ? 'true' : 'false'}) emit('exposureChange', vis ? 100 : 0); };
  window.__host.volume = function (v) { emit('audioVolumeChange', Math.round(v * 100)); };
  setTimeout(function () { state = 'default'; emit('ready'); }, ${loadMs});
  setTimeout(function () { vis = true; emit('viewableChange', true); }, ${loadMs + viewableAfterMs});
})();`;

/** ironSource dapi */
const dapi = ({ readyMs = 150, viewableAfterMs = 100 } = {}) => `
(function () {
  var L = {}, ready = false, vis = false, vol = 1;
  var emit = function (e) { var a = Array.prototype.slice.call(arguments, 1); (L[e] || []).slice().forEach(function (f) { f.apply(null, a); }); };
  window.dapi = {
    isReady: function () { return ready; }, isViewable: function () { return vis; }, getAudioVolume: function () { return vol; },
    addEventListener: function (e, f) { (L[e] = L[e] || []).push(f); }, removeEventListener: function (e, f) { L[e] = (L[e] || []).filter(function (x) { return x !== f; }); },
    openStoreUrl: function () { window.__rec('dapi.openStoreUrl'); }, getScreenSize: function () { return { width: innerWidth, height: innerHeight }; }
  };
  window.__host.viewable = function (v) { vis = !!v; emit('viewableChange', vis); };
  window.__host.volume = function (v) { vol = v; emit('audioVolumeChange', Math.round(v * 100)); };
  setTimeout(function () { ready = true; emit('ready'); }, ${readyMs});
  setTimeout(function () { vis = true; emit('viewableChange', true); }, ${readyMs + viewableAfterMs});
})();`;

/** Mintegral: the SDK defines window.install / gameReady / gameEnd and calls window.gameStart() after gameReady. */
const mintegral = () => `
(function () {
  window.install = function () { window.__rec('install'); };
  window.gameEnd = function () { window.__rec('gameEnd'); };
  window.gameReady = function () { window.__rec('gameReady'); setTimeout(function () { if (typeof window.gameStart === 'function') { window.__rec('host:gameStart'); window.gameStart(); } }, 60); };
})();`;

/** Vungle / Liftoff Monetize: the playable is framed; the container listens to postMessage and sends ad-event-pause / ad-event-resume. */
const vungle = () => `
(function () {
  if (window.parent === window) {
    window.__msgs = [];
    window.addEventListener('message', function (e) { window.__rec('message', e.data); });
  } else {
    window.__host.viewable = function (v) { window.dispatchEvent(new Event(v ? 'ad-event-resume' : 'ad-event-pause')); };
  }
})();`;

const fbPlayable = () => `window.FbPlayableAd = { onCTAClick: function () { window.__rec('FbPlayableAd.onCTAClick'); } };`;
const exitApi = () => `window.ExitApi = { exit: function () { window.__rec('ExitApi.exit'); } };`;
const tiktok = () => `window.openAppStore = function () { window.__rec('openAppStore'); };`;
const appLovinAnalytics = () => `window.ALPlayableAnalytics = { trackEvent: function (n) { window.__rec('ALPlayableAnalytics.trackEvent', n); } };`;

const wrap = (body) => `(function(){${REC}\n${body}\n})();`;

/**
 * @param {string} adapterId  strategy id of ads.js (generic, mraid, unity, applovin, liftoff, inmobi, ironsource, mintegral, vungle, facebook, moloco, google, tiktok)
 */
export function mockFor(adapterId) {
  const base = { id: adapterId, framed: false, viewable: true, sdkScripts: [], lifecycle: { ready: [], start: [], end: [] } };
  switch (adapterId) {
    case 'mraid':
    case 'unity':
    case 'liftoff':
    case 'inmobi':
      return { ...base, init: wrap(mraid({ version: '3.0' })), cta: { api: 'mraid.open', url: true } };
    case 'applovin':
      return {
        ...base, init: wrap(mraid({ version: '2.0' }) + appLovinAnalytics()), cta: { api: 'mraid.open', url: true },
        lifecycle: { ready: ['ALPlayableAnalytics.trackEvent'], start: ['ALPlayableAnalytics.trackEvent'], end: ['ALPlayableAnalytics.trackEvent'] },
        events: { ready: ['LOADING', 'LOADED', 'DISPLAYED'], start: ['CHALLENGE_STARTED'], endLoss: ['CHALLENGE_FAILED', 'ENDCARD_SHOWN'] },
      };
    case 'ironsource':
      return { ...base, init: wrap(dapi()), cta: { api: 'dapi.openStoreUrl', url: false } };
    case 'mintegral':
      return { ...base, init: wrap(mintegral()), cta: { api: 'install', url: false }, lifecycle: { ready: ['gameReady', 'host:gameStart'], start: [], end: ['gameEnd'] } };
    case 'vungle':
      return { ...base, init: wrap(vungle()), framed: true, cta: { api: 'message', arg: 'download', url: false }, lifecycle: { ready: [], start: [], end: ['message'] } };
    case 'facebook':
    case 'moloco':
      return { ...base, init: wrap(fbPlayable()), cta: { api: 'FbPlayableAd.onCTAClick', url: false } };
    case 'google':
      return { ...base, init: wrap(exitApi()), cta: { api: 'ExitApi.exit', url: false }, sdkScripts: [{ re: /exitapi\.js/i, body: exitApi() }] };
    case 'tiktok':
      return { ...base, init: wrap(''), cta: { api: 'openAppStore', url: false }, sdkScripts: [{ re: /playable[-_.]?sdk/i, body: tiktok() }] };
    default:
      return { ...base, init: wrap(''), cta: { api: 'window.open', url: true }, id: 'generic' };
  }
}

/** every strategy id that has a mock */
export const MOCKED_ADAPTERS = ['generic', 'mraid', 'unity', 'applovin', 'liftoff', 'inmobi', 'ironsource', 'mintegral', 'vungle', 'facebook', 'moloco', 'google', 'tiktok'];
