// The `ad` configuration of an exported playable: defaults, normalisation and validation (shared by the exporter and the in-ad entry).
// Pure JS (no DOM, no node APIs). Documented in docs/PUBLISH.md (section 4, "The ad schema").
import { DEFAULT_CONFIG as TRACKING_DEFAULTS, validateConfig as validateTracking } from '../shared/analytics/client.js';
//
//   storeUrls            { ios, android, default }  store pages, picked by the UA at click time (adapter.cta()), `default` is the fallback
//   orientation          'auto' | 'portrait' | 'landscape'   handed to the network profile (meta tags / network flags); the game itself is responsive
//   autoCtaAfterSeconds  > 0: seconds of *play time* (running game, visible, unpaused) after which the store is opened automatically (once). 0 = off
//   ctaOnFirstEnd        true: the store is opened automatically `ctaOnEndDelay` s after the FIRST end card appeared (win or loss), once
//   ctaOnEndDelay        seconds, default 1.6
//   maxInteractionsBeforeCta  > 0: the Nth pointer press (the one that starts the game counts) opens the store automatically (once). 0 = off
//   endCardAfterSeconds  > 0: seconds of *play time* (fixed sim steps of the running game of this attempt: no loading, no wait for the first tap, no pause, no popup) after which the end card
//                        appears when the stage is not complete (title text `timeUp`, adapters see end(false)). Not a redirect: allowed on every network. 0 = off (feature 022)
//   ctaThrottleMs        double-click guard: a second CTA inside this window is ignored (default 400)
//   poster               optional data: URL shown behind the loading spinner
//   title                <title> of the page (default: the level name)
//   lang                 <html lang>
//   texts                { vi: {cta, win, lose, retry, tap}, en: {...} } end-card / button texts per language (the exporter picks settings.ui.lang and writes the flat settings.ui.texts)
//   extra                free-form object forwarded to the network profile / adapter (per-network options)
//   tracking             { enabled:false, preview:false (studio Preview tab only), endpoint, appId, creativeId (default: the export name), debug, ...client knobs } opt-in analytics (src/playable/tracking.js,
//                        src/shared/analytics/client.js). Inlined only on networks whose profile does not forbid network requests (rules.networkRequests)
// Unknown keys are kept and forwarded (the NETWORKS profiles read their own keys, e.g. `ad.mintegral`, `ad.applovin`).

export const AD_DEFAULTS = Object.freeze({
  storeUrls: Object.freeze({ ios: '', android: '', default: '' }),
  orientation: 'auto',
  autoCtaAfterSeconds: 0,
  ctaOnFirstEnd: false,
  ctaOnEndDelay: 1.6,
  maxInteractionsBeforeCta: 0,
  endCardAfterSeconds: 0,
  ctaThrottleMs: 400,
  poster: null,
  title: '',
  lang: 'en',
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** defaults + user values (shallow for scalars, merged for storeUrls). Never mutates its input. */
export function resolveAd(ad) {
  const a = ad && typeof ad === 'object' ? ad : {};
  const out = { ...AD_DEFAULTS, ...a, storeUrls: { ...AD_DEFAULTS.storeUrls, ...(a.storeUrls || {}) } };
  return out;
}

/** -> [{ code, message, severity:'error'|'warning' }] */
export function validateAd(ad, { network } = {}) {
  const out = [];
  const err = (code, message) => out.push({ code, message, severity: 'error' });
  const warn = (code, message) => out.push({ code, message, severity: 'warning' });
  if (ad !== undefined && ad !== null && (typeof ad !== 'object' || Array.isArray(ad))) { err('AD_INVALID', 'ad must be an object'); return out; }
  const a = resolveAd(ad);
  if (typeof a.storeUrls !== 'object') err('AD_STORE_URLS', 'ad.storeUrls must be { ios, android, default }');
  else {
    for (const k of ['ios', 'android', 'default']) {
      const u = a.storeUrls[k];
      if (u && (typeof u !== 'string' || !/^(https?:\/\/|market:\/\/|itms-apps:\/\/|itms-appss:\/\/)/i.test(u))) err('AD_STORE_URL_INVALID', `ad.storeUrls.${k} must be an http(s) / market:// / itms-apps:// URL`);
    }
    if (!a.storeUrls.ios && !a.storeUrls.android && !a.storeUrls.default) warn('AD_NO_STORE_URL', 'ad.storeUrls is empty: the CTA has nowhere to go (the network may still provide the click-through URL)');
  }
  if (typeof a.storeUrls === 'object' && typeof a.storeUrls.ios === 'string' && a.storeUrls.ios.includes('id0000000000')) warn('AD_IOS_PLACEHOLDER', 'ad.storeUrls.ios still has the placeholder App Store id (id0000000000): set the real link before running the ad');
  if (a.texts != null && !(typeof a.texts === 'object' && !Array.isArray(a.texts) && Object.values(a.texts).every((o) => o && typeof o === 'object' && Object.values(o).every((x) => typeof x === 'string')))) err('AD_TEXTS', 'ad.texts must be { vi: {key: text}, en: {key: text} }');
  if (!['auto', 'portrait', 'landscape'].includes(a.orientation)) err('AD_ORIENTATION', "ad.orientation must be 'auto', 'portrait' or 'landscape'");
  for (const k of ['autoCtaAfterSeconds', 'ctaOnEndDelay', 'maxInteractionsBeforeCta', 'endCardAfterSeconds', 'ctaThrottleMs']) if (!isNum(a[k]) || a[k] < 0) err('AD_NUMBER', `ad.${k} must be a number >= 0`);
  if (typeof a.ctaOnFirstEnd !== 'boolean') err('AD_BOOLEAN', 'ad.ctaOnFirstEnd must be true or false');
  if (isNum(a.endCardAfterSeconds) && a.endCardAfterSeconds > 0 && a.endCardAfterSeconds < 5) warn('AD_TIMECAP_SHORT', `ad.endCardAfterSeconds is ${a.endCardAfterSeconds} s: under 5 s the player barely sees the first cash before the end card`);
  if (a.poster != null && !(typeof a.poster === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(a.poster))) err('AD_POSTER', 'ad.poster must be a data:image/...;base64 URL');
  if (a.poster && a.poster.length > 600000) warn('AD_POSTER_BIG', `ad.poster is ${(a.poster.length / 1024) | 0} KB: it is embedded in the HTML as is`);
  if (a.tracking != null && (typeof a.tracking !== 'object' || Array.isArray(a.tracking))) err('AD_TRACKING', 'ad.tracking must be an object');
  else if (a.tracking && a.tracking.enabled) {
    const why = validateTracking({ ...TRACKING_DEFAULTS, ...a.tracking, creativeId: a.tracking.creativeId || 'export_name' });
    if (why) err('AD_TRACKING', `ad.tracking: ${why}`);
  }
  void network;
  return out;
}
