// Ad-network adapters: the RUNTIME half of the network profiles in src/export/networks.js (documented in docs/NETWORKS.md).
//
//   const adapter = createAdapter(networkId, adCfg, window);
//   adapter.ready()            the game finished loading            (Mintegral gameReady, AppLovin LOADED/DISPLAYED)
//   adapter.start()            the first run began                   (AppLovin CHALLENGE_STARTED)
//   adapter.end(win)           the run ended, first call only for gameEnd / complete   (Mintegral gameEnd, Vungle 'complete', AppLovin SOLVED/FAILED)
//   adapter.cta(source)        open the store through the network's documented API; automatic sources are refused where the network forbids them
//   adapter.onViewable(cb)     cb(isViewable)  - the entry pauses the game; adapter.isViewable()
//   adapter.onAudio(cb)        cb(audioOn, { volume, muted })  - the network muted / unmuted the ad
//   adapter.gate(ms)           Promise: resolves when the host SDK is ready (and, where the network documents it, the ad is viewable): `await` it before game.start()
//   adapter.endCard(win) / retry() / progress(0..1) / interaction()   optional extras (AppLovin ALPlayableAnalytics); harmless elsewhere
//   adapter.sdkReady           Promise<boolean>: true = the host SDK answered, false = standalone (no host found within sdkWaitMs)
//   adapter.info.policy        { autoRedirect, waitForViewable, domAfterSdkReady }: domAfterSdkReady (AppLovin) = the entry must `await adapter.sdkReady` before it touches the DOM
//   adapter.info               live diagnostics { sdk, sdkVersion, viewable, volume, platform, storeUrl, calls[], errors[], policy, counts }
//
// Pure ES module: no imports, DOM only through the injected `win`, never throws, never touches the network, no storage, no eval.
// NOTE for bundling: this code ships inside every export. Several networks reject HTML that contains certain literal strings (Moloco / Meta:
// the XHR object name and the MRAID script file name; Vungle: location reloads), so this file must never contain them - pipeline/networks/test_networks.mjs greps the bundle.

const isFn = (f) => typeof f === 'function';
const isObj = (v) => v !== null && typeof v === 'object';
const tryCall = (fn, fallback) => { try { return fn(); } catch (e) { return fallback; } };
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/* ------------------------------------------------------------------------------------------------------------------------- small helpers */

/** 'ios' | 'android' | 'other' from the user agent (iPadOS reports a Mac UA + touch points) */
export function detectPlatform(win) {
  const nav = (win && win.navigator) || {};
  const ua = String(nav.userAgent || '');
  if (/android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Macintosh|MacIntel/i.test(ua + ' ' + String(nav.platform || '')) && (nav.maxTouchPoints || 0) > 1) return 'ios';
  return 'other';
}

/** store URL for the platform: platform specific -> default -> the other platform */
export function pickStoreUrl(storeUrls, platform) {
  const u = isObj(storeUrls) ? storeUrls : {};
  const order = platform === 'ios' ? [u.ios, u.default, u.android] : platform === 'android' ? [u.android, u.default, u.ios] : [u.default, u.android, u.ios];
  for (const x of order) if (typeof x === 'string' && x) return x;
  return '';
}

/**
 * CTA sources that are NOT an explicit tap on a call-to-action: the redirect rules of the `ad` config (entry.js uses 'auto', 'interactions', 'end')
 * and anything starting with timer / forced / redirect. 'button', 'error', 'api', 'endcard', ... are user driven.
 */
export function isAutoSource(source) { return /^(auto|timer|interactions|end$|end-auto|forced|redirect|scheduled)/i.test(String(source == null ? '' : source)); }

/** shared event bus of the preScript (ES5, defined by the network profile before the runtime) and of this adapter; identical shape on both sides */
function ensureBus(w) {
  let b = w.__plNet;
  if (!isObj(b) || !Array.isArray(b.h) || !Array.isArray(b.l)) {
    b = w.__plNet = {
      h: [], l: [],
      on(f) { this.l.push(f); for (const e of this.h.slice()) tryCall(() => f(e[0], e[1])); },
      emit(t, d) { this.h.push([t, d]); if (this.h.length > 50) this.h.shift(); for (const f of this.l.slice()) tryCall(() => f(t, d)); },
    };
  }
  return b;
}

/**
 * wait for a host object that the SDK injects (MRAID bridge, dapi, ...): found -> onFound(host).
 * Not found within sdkWaitMs -> the adapter declares itself standalone (the loading gate opens) but keeps looking, slowly, for sdkLateMs more:
 * a host that injects its bridge late (after window load) is still attached (viewability / audio / state events), and cta() reads the object at call time anyway.
 */
function pollHost(a, getHost, onFound) {
  const step = 40, slow = 250;
  let left = Math.max(0, a.cfg.sdkWaitMs), late = Math.max(0, a.cfg.sdkLateMs), found = false;
  const tick = () => {
    if (a.destroyed || found) return;
    const h = tryCall(getHost);
    if (h) { found = true; tryCall(() => onFound(h), undefined); return; }
    if (left > 0) { left -= step; a.timer(tick, step); return; }
    if (!a._sdkDone) { a.log('sdk:none'); a.sdkUp(false, { sdk: 'none' }); }
    if (late > 0) { late -= slow; a.timer(tick, slow); }
  };
  tick();
}

/** addEventListener that remembers how to remove itself */
function listen(a, target, evt, fn) {
  if (!target || !isFn(target.addEventListener)) return false;
  try { target.addEventListener(evt, fn); } catch (e) { a.err('listen:' + evt, e); return false; }
  a._cleanup.push(() => { if (isFn(target.removeEventListener)) tryCall(() => target.removeEventListener(evt, fn)); });
  return true;
}

/* ------------------------------------------------------------------------------------------------------------------------- MRAID (2.0 / 3.0) */

/** IAB MRAID: https://www.iab.com/wp-content/uploads/2017/07/MRAID_3.0_FINAL.pdf  (state machine: loading -> default; 'ready' event; viewableChange; MRAID 3: exposureChange, audioVolumeChange) */
function attachMraid(a, m) {
  a.info.sdk = 'mraid';
  const on = (evt, fn) => listen(a, m, evt, fn);
  const onReady = () => {
    const ver = tryCall(() => m.getVersion(), null);
    const v3 = parseFloat(ver) >= 3;
    a.info.sdkVersion = ver ? String(ver) : null;
    a.info.sdkState = String(tryCall(() => m.getState(), 'default'));
    a.info.placement = tryCall(() => m.getPlacementType(), null);
    // initial viewability: isViewable() (deprecated in 3.0 but still provided by hosts), Liftoff's docs also mention a `viewable` property
    let v = null;
    if (isFn(m.isViewable)) v = !!tryCall(() => m.isViewable(), true);
    else if (typeof m.viewable === 'boolean') v = m.viewable;
    if (v !== null) a.setViewable(v, 'mraid.isViewable');
    if (isFn(m.getAudioVolume)) {          // not part of MRAID 3.0 (only the audioVolumeChange event is); some hosts offer it and open-source production code (@smoud/playable-sdk) reads it
      const av = tryCall(() => m.getAudioVolume(), null);
      if (typeof av === 'number') a.setVolume(av > 1 ? av / 100 : av, 'mraid.getAudioVolume');
      else if (typeof av === 'boolean') a.setVolume(av ? 1 : 0, 'mraid.getAudioVolume');
    }
    on('viewableChange', (x) => a.setViewable(!!x, 'viewableChange'));
    on('stateChange', (s) => {
      a.info.sdkState = String(s);
      if (s === 'hidden') { a.info.closed = true; a.setViewable(false, 'stateChange:hidden'); }
    });
    on('error', (message, action) => a.err('mraid:' + String(action || 'error'), message));
    if (v3) {
      on('exposureChange', (pct) => { if (typeof pct === 'number') a.setViewable(pct > 0, 'exposureChange'); });
      on('audioVolumeChange', (pct) => a.setVolume(typeof pct === 'number' ? pct / 100 : null, 'audioVolumeChange'));
    }
    a.sdkUp(true, { sdk: 'mraid' });
  };
  const state = tryCall(() => m.getState(), 'default');
  if (state === 'loading' && isFn(m.addEventListener)) {
    let fired = false;
    on('ready', () => { if (!fired) { fired = true; onReady(); } });
  } else onReady();
}

function mraidOpen(a) {
  const m = a.win.mraid;
  if (!m || !isFn(m.open)) return false;
  const url = a.storeUrl();
  a.log(url ? 'mraid.open' : 'mraid.open()', url || undefined);
  try { if (url) m.open(url); else m.open(); return true; } catch (e) { a.err('mraid.open', e); return false; }
}

/**
 * MRAID family base: networks that inject the MRAID bridge into the webview that shows the playable.
 * waitForViewable: Unity ("wait for the MRAID viewableChange event before starting"), Liftoff ("check viewable right after ready, else wait for viewableChange")
 * and InMobi document it; for the others it costs nothing: gate() resolves at once when the host already reports the ad as viewable (or never reports anything).
 */
function mraidFamily(extra) {
  return Object.assign({
    family: 'mraid', autoRedirect: 'forbidden', waitForViewable: true,
    init(a) { pollHost(a, () => a.win.mraid, (m) => attachMraid(a, m)); },
    cta(a) { return mraidOpen(a); },
  }, extra);
}

/* ------------------------------------------------------------------------------------------------------------------------- AppLovin analytics */

/** AppLovin's SDK provides ALPlayableAnalytics (never define it): https://support.applovin.com/en/growth/promoting-your-apps/welcome-to-applovin/playable-analytics-integration */
function alTrack(a, name) {
  if (a.cfg.analytics === false) return;
  const q = a.s.alQueue || (a.s.alQueue = []);
  q.push(name);
  alFlush(a);
}
function alFlush(a) {
  const al = a.win.ALPlayableAnalytics;
  if (typeof al === 'undefined' || al === null || !isFn(al.trackEvent)) { const q = a.s.alQueue; if (q && q.length > 30) q.splice(0, q.length - 30); return; }
  const q = a.s.alQueue || [];
  while (q.length) {
    const n = q.shift();
    a.log('ALPlayableAnalytics.trackEvent', n);
    tryCall(() => al.trackEvent(n));
  }
}
function alDisplayed(a) {
  if (a.s.displayed || !a.info.gameReady || !a.isViewable()) return;
  a.s.displayed = true;
  alTrack(a, 'DISPLAYED');
}
const AL_PASSES = [[0.25, 'CHALLENGE_PASS_25'], [0.5, 'CHALLENGE_PASS_50'], [0.75, 'CHALLENGE_PASS_75']];

/* ------------------------------------------------------------------------------------------------------------------------- strategies */

const STRATEGIES = Object.create(null);
const def = (id, s) => { STRATEGIES[id] = s; return s; };

def('generic', {
  name: 'Generic (no SDK)', family: 'none', autoRedirect: 'allowed', waitForViewable: false,
  init(a) { a.sdkUp(true, { sdk: 'none' }); },
  ready(a) { a.emitDom('ready'); },
  start(a) { a.emitDom('start'); },
  end(a, win) { a.emitDom('end', { win }); },
  cta() { return false; },                                    // -> window.open(storeUrl)
});

def('mraid', mraidFamily({ name: 'MRAID 2/3 (reference)' }));

def('unity', mraidFamily({
  name: 'Unity Ads (MRAID 3.0)', waitForViewable: true,       // "Ads should wait for the MRAID viewableChange event before starting playable content."
}));

def('applovin', mraidFamily({
  name: 'AppLovin (MRAID 2.0)',
  domAfterReady: true,                                        // AppLovin: "Do not execute any JavaScript code that modifies or references the DOM until the MRAID ready event fires."
  init(a) {
    a.s.passed = {};
    pollHost(a, () => a.win.mraid, (m) => attachMraid(a, m));
    alTrack(a, 'LOADING');                                    // we always have a loading screen: LOADING must be followed by LOADED
  },
  ready(a) { alTrack(a, 'LOADED'); alDisplayed(a); },
  onViewable(a, v) { if (v) alDisplayed(a); },
  start(a) { alTrack(a, 'CHALLENGE_STARTED'); },
  progress(a, p) {
    for (const [t, n] of AL_PASSES) if (p >= t && !a.s.passed[n]) { a.s.passed[n] = true; alTrack(a, n); }
  },
  end(a, win) {
    if (win) for (const [, n] of AL_PASSES) if (!a.s.passed[n]) { a.s.passed[n] = true; alTrack(a, n); }      // reaching the finish passed 25 / 50 / 75 % by definition
    alTrack(a, win ? 'CHALLENGE_SOLVED' : 'CHALLENGE_FAILED');
  },
  endCard(a) { if (!a.s.endCard) { a.s.endCard = true; alTrack(a, 'ENDCARD_SHOWN'); } },
  retry(a) { a.s.passed = {}; alTrack(a, 'CHALLENGE_RETRY'); },
  cta(a) { alTrack(a, 'CTA_CLICKED'); return mraidOpen(a); },
  sdkUp(a) { alFlush(a); },
}));

def('liftoff', mraidFamily({
  name: 'Liftoff Accelerate (MRAID / Liftoff.open)', waitForViewable: true,
  cta(a) {
    const L = a.win.Liftoff;                                  // docs.liftoff.io: "if (window.Liftoff && window.Liftoff.open) { window.Liftoff.open(); }" after the MRAID ready event
    if (isObj(L) && isFn(L.open)) { a.log('Liftoff.open'); try { L.open(); return true; } catch (e) { a.err('Liftoff.open', e); } }
    return mraidOpen(a);
  },
}));

def('inmobi', mraidFamily({
  name: 'InMobi (MRAID 3.0)', waitForViewable: true,
  cta(a) {
    if (mraidOpen(a)) return true;
    const f = a.win.FbPlayableAd;                             // InMobi lists "FbPlayableAd.onCTAClick() or $HTML_ESC_CLICK_URL" for click tracking
    if (isObj(f) && isFn(f.onCTAClick)) { a.log('FbPlayableAd.onCTAClick'); try { f.onCTAClick(); return true; } catch (e) { a.err('FbPlayableAd.onCTAClick', e); } }
    return false;
  },
}));

/**
 * ironSource `dapi` protocol. The page carries ironSource's bootstrap snippet in its <head> (networks.js: DAPI_LOADER): it leaves a STAND-IN object in window.dapi
 * (`isDemoDapi:true`, isReady() === false, one listener per event name) and asks the container for the real dapi script; when that loads, window.dapi is REPLACED and the
 * stand-in's listeners are re-registered on the new object. So this code never keeps a reference: it reads window.dapi every time, and polls isReady() as a safety net
 * (a listener added after the real object became ready may never get its 'ready' event).
 * API names (isReady, addEventListener/removeEventListener 'ready' | 'viewableChange' | 'audioVolumeChange' | 'adResized', isViewable, getAudioVolume, getScreenSize,
 * openStoreUrl) were read in the open-source @smoud/playable-sdk 1.2.1 (MIT) and match ironSource's public template as far as we recall it: docs/NETWORKS.md, "ironSource".
 */
const realDapi = (w) => { const d = w.dapi; return isObj(d) && !d.isDemoDapi ? d : null; };

function attachDapi(a, first) {
  if (a.s.dapi) return;
  a.s.dapi = true;
  a.info.sdk = 'dapi';
  const cur = () => (isObj(a.win.dapi) ? a.win.dapi : first);
  const boolOf = (e) => (typeof e === 'boolean' ? e : isObj(e) ? !!(e.isViewable !== undefined ? e.isViewable : e.viewable !== undefined ? e.viewable : e.value) : !!e);
  const volOf = (e) => { const v = isObj(e) ? (e.audioVolume !== undefined ? e.audioVolume : e.volume) : e; return typeof v === 'number' ? (v > 1 ? v / 100 : v) : null; };
  const add = (evt, fn) => { const d = cur(); if (isFn(d.addEventListener)) { try { d.addEventListener(evt, fn); } catch (e) { a.err('dapi.addEventListener:' + evt, e); } } };
  let done = false;
  const onReady = () => {
    if (done) return;
    done = true;
    const d = cur();
    if (isFn(d.removeEventListener)) tryCall(() => d.removeEventListener('ready', onReady));
    a.info.sdkState = 'ready';
    if (isFn(d.isViewable)) a.setViewable(!!tryCall(() => d.isViewable(), true), 'dapi.isViewable');
    if (isFn(d.getAudioVolume)) a.setVolume(volOf(tryCall(() => d.getAudioVolume(), null)), 'dapi.getAudioVolume');
    if (isFn(d.getScreenSize)) a.info.size = tryCall(() => d.getScreenSize(), null);
    add('viewableChange', (e) => a.setViewable(boolOf(e), 'dapi.viewableChange'));
    add('audioVolumeChange', (e) => a.setVolume(volOf(e), 'dapi.audioVolumeChange'));
    add('adResized', (e) => { a.info.size = isObj(e) ? { width: e.width, height: e.height } : null; });
    a.sdkUp(true, { sdk: 'dapi' });
  };
  const ready = () => { const d = cur(); return isFn(d.isReady) ? !!tryCall(() => d.isReady(), false) : !d.isDemoDapi; };
  if (ready()) { onReady(); return; }
  add('ready', onReady);
  // safety net + stand-in handling: ask again while the real object may have replaced the stand-in, or an MRAID bridge may show up instead
  const poll = () => {
    if (done || a.destroyed) return;
    if (ready()) { onReady(); return; }
    if (cur() !== first && !a.s.dapiRe) { a.s.dapiRe = true; add('ready', onReady); }       // the real object arrived: make sure it has our listener
    if (!realDapi(a.win) && isObj(a.win.mraid) && !a.s.mraidToo) { a.s.mraidToo = true; attachMraid(a, a.win.mraid); }
    a.timer(poll, 120);
  };
  a.timer(poll, 120);
  // only a stand-in (the container has not answered): stop gating after demoDapiWaitMs, but stay attached for a late answer; once the real object has replaced the
  // stand-in the wait is bounded by sdkReadyTimeoutMs only (it is loading / initialising: the 'ready' event is coming)
  if (first.isDemoDapi) a.timer(() => { if (!done && !realDapi(a.win)) { a.log('dapi:standin'); a.sdkUp(false, { sdk: 'dapi-standin' }); } }, a.cfg.demoDapiWaitMs);
}

/** which host object does the ironSource webview give us? a real dapi first, then MRAID, then the dapi stand-in of the bootstrap snippet (its container may still answer) */
function ironHost(a) {
  const w = a.win;
  const d = realDapi(w);
  if (d) return { kind: 'dapi', o: d };
  if (isObj(w.mraid)) return { kind: 'mraid', o: w.mraid };
  if (isObj(w.dapi)) return { kind: 'dapi', o: w.dapi };
  return null;
}

def('ironsource', {
  name: 'ironSource / Unity LevelPlay (dapi or MRAID)', family: 'dapi', autoRedirect: 'forbidden', waitForViewable: true,
  init(a) { pollHost(a, () => ironHost(a), (h) => (h.kind === 'dapi' ? attachDapi(a, h.o) : attachMraid(a, h.o))); },
  cta(a) {
    const d = a.win.dapi;
    if (isObj(d) && isFn(d.openStoreUrl) && !d.isDemoDapi) { a.log('dapi.openStoreUrl'); try { d.openStoreUrl(); return true; } catch (e) { a.err('dapi.openStoreUrl', e); } }
    return mraidOpen(a);
  },
});

/**
 * Mintegral: window.* bridge. The playable CALLS gameReady / gameEnd / install; the SDK CALLS gameStart / gameClose (defined by the preScript or here).
 * Sequence (docs/NETWORKS.md "Mintegral", the official guide could not be read: this follows open-source production code, @smoud/playable-sdk): gameReady() when loaded -> the SDK
 * answers with gameStart() when the ad is shown -> the playable runs; gameClose() pauses; gameEnd() once when the experience is over, ALSO before install() when the user taps
 * the CTA before the end (the open-source SDK finishes first, then installs).
 */
function mintegralEnd(a) {
  if (a.s.endSent) return;
  a.s.endSent = true;
  const w = a.win;
  if (isFn(w.gameEnd)) { a.log('gameEnd'); tryCall(() => w.gameEnd()); }
}
def('mintegral', {
  name: 'Mintegral (window.gameReady / gameEnd / install)', family: 'bridge', autoRedirect: 'discouraged', waitForViewable: false,
  init(a) {
    const w = a.win;
    const bus = ensureBus(w);
    a.s.waiters = [];
    bus.on((t) => {
      if (t === 'gameStart') { a.s.started = true; a.info.closed = false; a.setViewable(true, 'gameStart'); for (const f of a.s.waiters.splice(0)) tryCall(f); }      // (re)start after a gameClose resumes
      else if (t === 'gameClose') { a.info.closed = true; a.setViewable(false, 'gameClose'); }
    });
    if (!isFn(w.gameStart)) w.gameStart = () => bus.emit('gameStart');
    if (!isFn(w.gameClose)) w.gameClose = () => bus.emit('gameClose');
    a.sdkUp(true, { sdk: isFn(w.install) || isFn(w.gameReady) ? 'bridge' : 'none' });      // there is no handshake to wait for before gameReady: never gate the loading on the host
  },
  ready(a) { const w = a.win; if (isFn(w.gameReady)) { a.log('gameReady'); tryCall(() => w.gameReady()); } },
  /** after gameReady() the SDK calls gameStart(): do not run before it. A container that never calls it (preview tool, plain browser) must not hang the ad: viewableTimeoutMs */
  gate(a, ms) {
    if (a.s.started || !isFn(a.win.gameReady)) return true;
    return new Promise((res) => {
      a.s.waiters.push(() => res(true));
      const t = ms === undefined ? a.cfg.viewableTimeoutMs : ms;
      if (t > 0) a.timer(() => { a.log('gameStart:timeout'); res(false); }, t);
    });
  },
  end(a, win, first) { if (first) mintegralEnd(a); },
  cta(a) {
    const w = a.win;
    mintegralEnd(a);
    if (isFn(w.install)) { a.log('install'); try { w.install(); return true; } catch (e) { a.err('install', e); } }
    return mraidOpen(a);                                       // documented fallback when install() is not available in the render context
  },
});

/** Vungle / Liftoff Monetize "adaptive creative": parent.postMessage('download'|'complete','*'), window events ad-event-pause / ad-event-resume */
def('vungle', {
  name: 'Vungle / Liftoff Monetize (postMessage)', family: 'postmessage', autoRedirect: 'forbidden', waitForViewable: false,
  init(a) {
    const w = a.win;
    const bus = ensureBus(w);
    bus.on((t) => { if (t === 'pause') a.setViewable(false, 'ad-event-pause'); else if (t === 'resume') a.setViewable(true, 'ad-event-resume'); });
    if (!isObj(w.__plVungle)) {            // no preScript (not exported through the profile): minimal in-bundle fallback
      w.__plVungle = { download() { w.parent.postMessage('download', '*'); }, complete() { w.parent.postMessage('complete', '*'); } };
      listen(a, w, 'ad-event-pause', () => bus.emit('pause'));
      listen(a, w, 'ad-event-resume', () => bus.emit('resume'));
    }
    a.sdkUp(true, { sdk: 'postMessage' });
  },
  end(a, win, first) {
    if (!first) return;
    a.s.completeAt = Date.now();
    a.log("postMessage('complete')");
    tryCall(() => a.win.__plVungle.complete());
  },
  cta(a) {
    const w = a.win;
    if (w.parent === w) return false;                          // not framed: nobody listens, fall back to window.open
    const send = () => { a.log("postMessage('download')"); tryCall(() => w.__plVungle.download()); };
    const gap = 450 - (Date.now() - (a.s.completeAt || 0));    // "complete" and "download" must never fire together
    if (a.s.completeAt && gap > 0) a.timer(send, gap); else send();
    return true;
  },
});

/** Meta / Facebook playable ads (FbPlayableAd is injected by the Meta container) */
def('facebook', {
  name: 'Meta (FbPlayableAd.onCTAClick)', family: 'bridge', autoRedirect: 'discouraged', waitForViewable: false,
  init(a) { a.sdkUp(true, { sdk: isObj(a.win.FbPlayableAd) ? 'FbPlayableAd' : 'none' }); },
  cta(a) {
    const f = a.win.FbPlayableAd;
    if (isObj(f) && isFn(f.onCTAClick)) { a.log('FbPlayableAd.onCTAClick'); try { f.onCTAClick(); return true; } catch (e) { a.err('FbPlayableAd.onCTAClick', e); } }
    return false;
  },
});

/** Moloco's playable / interactive end card spec requires the same API as Meta */
def('moloco', Object.assign({}, STRATEGIES.facebook, { name: 'Moloco (FbPlayableAd.onCTAClick)', autoRedirect: 'forbidden' }));

/** Google Ads (App campaigns HTML5 / playable): exitapi.js is a literal script tag in the head and defines ExitApi */
def('google', {
  name: 'Google Ads (ExitApi.exit)', family: 'bridge', autoRedirect: 'discouraged', waitForViewable: false,
  init(a) { a.sdkUp(true, { sdk: isObj(a.win.ExitApi) ? 'ExitApi' : 'none' }); },
  cta(a) {
    const e = a.win.ExitApi;
    if (isObj(e) && isFn(e.exit)) { a.log('ExitApi.exit'); try { e.exit(); return true; } catch (err) { a.err('ExitApi.exit', err); } }
    return false;                                              // note: exitapi.js replaces window.open, the fallback only matters when the script is missing
  },
});

/** TikTok / Pangle: playable-sdk.js (script tag before our code) provides window.openAppStore() */
def('tiktok', {
  name: 'TikTok / Pangle (window.openAppStore)', family: 'bridge', autoRedirect: 'forbidden', waitForViewable: false,
  init(a) { a.sdkUp(true, { sdk: isFn(a.win.openAppStore) ? 'playable-sdk' : 'none' }); },
  cta(a) {
    const w = a.win;
    if (isFn(w.openAppStore)) { a.log('openAppStore'); try { w.openAppStore(); return true; } catch (e) { a.err('openAppStore', e); } }
    const p = w.playableSDK;                                   // the same function lives on playableSDK in Google's exitapi.js stub
    if (isObj(p) && isFn(p.openAppStore)) { a.log('playableSDK.openAppStore'); try { p.openAppStore(); return true; } catch (e) { a.err('playableSDK.openAppStore', e); } }
    return false;
  },
});

const ALIASES = {
  meta: 'facebook', fb: 'facebook', facebookads: 'facebook', metaads: 'facebook',
  pangle: 'tiktok', tiktokads: 'tiktok', tiktokpangle: 'tiktok', bytedance: 'tiktok',
  levelplay: 'ironsource', is: 'ironsource', ironsrc: 'ironsource', unitylevelplay: 'ironsource',
  googleads: 'google', uac: 'google', googleuac: 'google',
  mtg: 'mintegral', mintegralzip: 'mintegral', mintegralhtml: 'mintegral',
  unityads: 'unity', applovinmax: 'applovin', axon: 'applovin', liftoffaccelerate: 'liftoff', liftoffmonetize: 'vungle',
  mraid2: 'mraid', mraid3: 'mraid', mraid20: 'mraid', mraid30: 'mraid', molocoads: 'moloco',
};

/**
 * profile id (networks.js) -> strategy id. Variants of one network share its strategy: 'mintegral_zip' -> 'mintegral', 'facebook_html' -> 'facebook'.
 * Unknown ids fall back to 'generic' (never throws).
 */
export function resolveAdapterId(networkId) {
  const lower = String(networkId == null ? 'generic' : networkId).toLowerCase();
  const raw = lower.replace(/[^a-z0-9]+/g, '');
  if (STRATEGIES[raw]) return raw;
  if (ALIASES[raw]) return ALIASES[raw];
  const base = lower.split(/[^a-z0-9]+/)[0];
  if (STRATEGIES[base]) return base;
  return ALIASES[base] || 'generic';
}

/** strategy facts (autoRedirect policy, family, name): networks.js has the same flags in `rules`, tests/test_networks.mjs checks they agree */
export const ADAPTER_META = Object.freeze(Object.fromEntries(Object.keys(STRATEGIES).map((k) => [k, Object.freeze({
  name: STRATEGIES[k].name, family: STRATEGIES[k].family, autoRedirect: STRATEGIES[k].autoRedirect, waitForViewable: !!STRATEGIES[k].waitForViewable, domAfterSdkReady: !!STRATEGIES[k].domAfterReady,
})])));
export const ADAPTER_IDS = Object.freeze(Object.keys(STRATEGIES));

/* ------------------------------------------------------------------------------------------------------------------------- config */

/**
 * adCfg = the `ad` object of the export (docs/PUBLISH.md section 4, "The ad schema"): { storeUrls:{ios,android,default}, ... }. Adapter options (all optional), looked up in
 * ad[networkId] -> ad.extra[networkId] -> ad.extra -> ad:
 *   platform 'ios'|'android'|'other'   override the UA detection
 *   forceAutoCta false                 true = let automatic CTA sources through even where the network forbids them (tests / experiments)
 *   sdkWaitMs 1500                     how long to wait for the host object (MRAID bridge, dapi) before running standalone
 *   sdkLateMs 8000                     after that, keep looking (slowly) this long for a host that injects its bridge late
 *   demoDapiWaitMs 3000                ironSource: how long the dapi STAND-IN (bootstrap snippet) may wait for the container before the gate opens
 *   sdkReadyTimeoutMs 6000             hard limit for the whole host handshake (a host that never answers 'ready')
 *   viewableTimeoutMs 4000             gate(): start anyway after this long if the host never reports 'viewable'
 *   analytics true                     AppLovin: send ALPlayableAnalytics events
 *   debug false                        console.log every adapter call
 */
function readCfg(adCfg, ids) {
  const a = isObj(adCfg) ? adCfg : {};
  const ex = isObj(a.extra) ? a.extra : {};
  const layers = [];
  for (const id of ids) { if (isObj(a[id])) layers.push(a[id]); if (isObj(ex[id])) layers.push(ex[id]); }
  layers.push(ex, a);
  const pick = (k, d) => { for (const L of layers) if (L[k] !== undefined) return L[k]; return d; };
  const num = (k, d) => { const v = pick(k, d); return typeof v === 'number' && isFinite(v) && v >= 0 ? v : d; };
  const urls = Object.assign({ ios: '', android: '', default: '' }, isObj(a.storeUrls) ? a.storeUrls : {});
  if (typeof a.storeUrl === 'string' && a.storeUrl && !urls.default) urls.default = a.storeUrl;
  return {
    storeUrls: urls,
    platform: ['ios', 'android', 'other'].includes(pick('platform')) ? pick('platform') : null,
    forceAutoCta: pick('forceAutoCta', false) === true,
    sdkWaitMs: num('sdkWaitMs', 1500),
    sdkLateMs: num('sdkLateMs', 8000),
    demoDapiWaitMs: num('demoDapiWaitMs', 3000),
    sdkReadyTimeoutMs: num('sdkReadyTimeoutMs', 6000),
    viewableTimeoutMs: num('viewableTimeoutMs', 4000),
    analytics: pick('analytics', true) !== false,
    debug: pick('debug', false) === true,
  };
}

/* ------------------------------------------------------------------------------------------------------------------------- adapter */

class Adapter {
  constructor(profileId, strategyId, strat, adCfg, win) {
    this.id = profileId;
    this.strategyId = strategyId;
    this.strat = strat;
    this.name = strat.name;
    this.family = strat.family;
    this.win = win || {};
    this.cfg = readCfg(adCfg, profileId === strategyId ? [strategyId] : [profileId, strategyId]);
    this.platform = this.cfg.platform || detectPlatform(this.win);
    this.s = {};                              // strategy scratch space
    this.destroyed = false;
    this.viewHost = null;                     // viewability told by the host: true / false / null (unknown)
    this.pageVisible = true;
    this.volume = null;
    this._sdkDone = false;
    this._cleanup = [];
    this._timers = [];
    this._pendingCta = null;
    this._lastView = true;
    this._audioOn = true;
    this._ended = false;
    this._listeners = { viewable: [], audio: [] };
    this._fired = { ready: false, start: false };
    this.info = {
      network: profileId, adapter: strategyId, name: this.name, family: this.family, sdk: 'none', sdkVersion: null, sdkState: 'init', sdkReady: false,
      platform: this.platform, storeUrl: pickStoreUrl(this.cfg.storeUrls, this.platform), viewable: true, volume: null, muted: null, audioOn: true, closed: false,
      gameReady: false, started: false, ended: false, calls: [], errors: [],
      counts: { cta: 0, ctaBlocked: 0, fallbackOpen: 0, interaction: 0, end: 0 },
      policy: { autoRedirect: strat.autoRedirect, waitForViewable: !!strat.waitForViewable, domAfterSdkReady: !!strat.domAfterReady },
    };
    this.sdkReady = new Promise((res) => { this._resolveSdk = res; });
    if (strat.domAfterReady) this.sdkReady.then(() => { if (!this.destroyed) this._watchPage(); });      // the page-visibility listeners reference `document`: not before the host said ready
    else this._watchPage();
    this._sdkTimer = this.timer(() => { if (!this._sdkDone) { this.log('sdk:timeout'); this.sdkUp(false, { sdkState: 'timeout' }); } }, this.cfg.sdkReadyTimeoutMs);
    try { if (isFn(strat.init)) strat.init(this); } catch (e) { this.err('init', e); this.sdkUp(false); }
  }

  /* ---- plumbing ------------------------------------------------------------------------------------------------------- */

  timer(fn, ms) {
    const st = this.win.setTimeout || (typeof setTimeout !== 'undefined' ? setTimeout : null);
    if (!st) return 0;
    const id = st.call(this.win, () => { if (!this.destroyed) tryCall(fn); }, ms);
    this._timers.push(id);
    return id;
  }

  log(api, ...args) {
    const perf = this.win.performance;
    const e = { t: Math.round(perf && isFn(perf.now) ? perf.now() : Date.now()), api, args: args.filter((x) => x !== undefined) };
    const c = this.info.calls;
    c.push(e);
    if (c.length > 80) c.shift();
    if (this.cfg.debug && this.win.console && isFn(this.win.console.log)) tryCall(() => this.win.console.log('[ad:' + this.id + ']', api, ...e.args));
  }

  err(where, e) {
    const message = String(isObj(e) && e.message !== undefined ? e.message : e);
    const L = this.info.errors;
    L.push({ where, message });
    if (L.length > 20) L.shift();
    this.log('error:' + where, message);
  }

  emitDom(type, detail) {
    const w = this.win;
    tryCall(() => { if (isFn(w.dispatchEvent) && isFn(w.CustomEvent)) w.dispatchEvent(new w.CustomEvent('playable:' + type, { detail: detail || {} })); });
  }

  /** the host SDK answered (ok) or is not there (standalone). Idempotent; a host that shows up after we declared "standalone" upgrades the diagnostics only (the gate is already open). */
  sdkUp(ok, patch) {
    if (this._sdkDone) {
      if (ok && !this.info.sdkReady) { Object.assign(this.info, patch || {}); this.info.sdkReady = true; this.info.sdkState = 'ready-late'; this.log('sdk:late'); }
      return;
    }
    this._sdkDone = true;
    Object.assign(this.info, patch || {});
    this.info.sdkReady = !!ok;
    if (this.info.sdkState === 'init' || ok) this.info.sdkState = ok ? 'ready' : 'standalone';
    if (isFn(this.strat.sdkUp)) tryCall(() => this.strat.sdkUp(this, !!ok));
    this._resolveSdk(!!ok);
    if (this._pendingCta !== null) { const src = this._pendingCta; this._pendingCta = null; this._doCta(src); }
  }

  _watchPage() {
    const w = this.win, d = w.document;
    const set = () => { this.pageVisible = !(d && d.visibilityState === 'hidden'); this._viewChanged(); };
    if (d) { this.pageVisible = d.visibilityState !== 'hidden'; listen(this, d, 'visibilitychange', set); }
    listen(this, w, 'pagehide', () => { this.pageVisible = false; this._viewChanged(); });
    listen(this, w, 'pageshow', () => { if (!d || d.visibilityState !== 'hidden') { this.pageVisible = true; this._viewChanged(); } });
  }

  /* ---- viewability / audio ---------------------------------------------------------------------------------------------- */

  /** host says visible / hidden (true / false), null = unknown */
  setViewable(v, from) {
    this.viewHost = v === null ? null : !!v;
    this.log('viewable', this.viewHost, from);
    this._viewChanged();
  }

  _viewChanged() {
    const v = this.isViewable();
    this.info.viewable = v;
    if (v === this._lastView) return;
    this._lastView = v;
    for (const cb of this._listeners.viewable.slice()) tryCall(() => cb(v));
    if (isFn(this.strat.onViewable)) tryCall(() => this.strat.onViewable(this, v));
  }

  isViewable() { return !this.destroyed && this.pageVisible && this.viewHost !== false && !this.info.closed; }

  onViewable(cb) {
    if (!isFn(cb)) return () => {};
    this._listeners.viewable.push(cb);
    return () => { const i = this._listeners.viewable.indexOf(cb); if (i >= 0) this._listeners.viewable.splice(i, 1); };
  }

  /** Promise<boolean>: true as soon as the ad is viewable (host SDK ready first); false after `timeoutMs` (0 = wait forever) without a viewable signal */
  whenViewable(timeoutMs) {
    const ms = timeoutMs === undefined ? this.cfg.viewableTimeoutMs : timeoutMs;
    return new Promise((resolve) => {
      let off = () => {}, t = null, done = false;
      const fin = (v) => { if (done) return; done = true; if (t) tryCall(() => (this.win.clearTimeout || clearTimeout)(t)); off(); resolve(v); };
      this.sdkReady.then(() => {
        if (done) return;
        if (this.isViewable()) { fin(true); return; }
        off = this.onViewable((v) => { if (v) fin(true); });
      });
      if (ms > 0) t = this.timer(() => fin(this.isViewable()), ms);
    });
  }

  /** Promise<void>: host SDK answered (or is absent) and, for networks that document it (Unity, ironSource, Liftoff, InMobi: viewable; Mintegral: gameStart), the ad may run. `await` before game.start(). */
  gate(timeoutMs) {
    return this.sdkReady.then(() => (isFn(this.strat.gate) ? this.strat.gate(this, timeoutMs) : this.strat.waitForViewable ? this.whenViewable(timeoutMs) : true)).then(() => undefined);
  }

  /** volume 0..1 told by the host, null = unknown */
  setVolume(v, from) {
    const vol = typeof v === 'number' && isFinite(v) ? clamp01(v) : null;
    this.volume = vol;
    this.info.volume = vol;
    this.info.muted = vol === null ? null : vol === 0;
    this.log('volume', vol, from);
    const on = vol === null ? true : vol > 0;
    if (on === this._audioOn) return;
    this._audioOn = on;
    this.info.audioOn = on;
    for (const cb of this._listeners.audio.slice()) tryCall(() => cb(on, { volume: vol, muted: vol === 0 }));
  }

  onAudio(cb) {
    if (!isFn(cb)) return () => {};
    this._listeners.audio.push(cb);
    return () => { const i = this._listeners.audio.indexOf(cb); if (i >= 0) this._listeners.audio.splice(i, 1); };
  }

  getVolume() { return this.volume; }

  /* ---- lifecycle -------------------------------------------------------------------------------------------------------- */

  /** the game finished loading. Returns sdkReady (Promise<boolean>) so `await adapter.ready()` also waits for the host handshake. */
  ready() {
    if (!this._fired.ready) {
      this._fired.ready = true;
      this.info.gameReady = true;
      if (isFn(this.strat.ready)) tryCall(() => this.strat.ready(this), undefined);
    }
    return this.sdkReady;
  }

  /** the first run began (first gameplay start) */
  start() {
    if (this._fired.start) return;
    this._fired.start = true;
    this.info.started = true;
    if (isFn(this.strat.start)) tryCall(() => this.strat.start(this));
  }

  interaction() { this.info.counts.interaction++; if (isFn(this.strat.interaction)) tryCall(() => this.strat.interaction(this)); }

  /** a run ended (win / loss). Network "game end" style calls go out for the first run only (`first`), analytics-style ones for every run. */
  end(win) {
    const first = !this._ended;
    this._ended = true;
    this.info.ended = true;
    this.info.counts.end++;
    if (isFn(this.strat.end)) tryCall(() => this.strat.end(this, !!win, first));
  }

  endCard(win) { if (isFn(this.strat.endCard)) tryCall(() => this.strat.endCard(this, !!win)); }
  retry() { if (isFn(this.strat.retry)) tryCall(() => this.strat.retry(this)); }
  progress(p) { if (typeof p === 'number' && isFn(this.strat.progress)) tryCall(() => this.strat.progress(this, clamp01(p))); }

  // aliases of the names used in docs/ROUND2.md section B
  gameReady() { return this.ready(); }
  gameStart() { this.start(); }
  gameEnd(win) { this.end(win); }

  /* ---- call to action --------------------------------------------------------------------------------------------------- */

  /** may automatic CTAs (timers, "Nth tap", "on first end card") reach the store? false where the network forbids auto redirects */
  allowsAutoCta() { return this.cfg.forceAutoCta || this.strat.autoRedirect === 'allowed' || this.strat.autoRedirect === 'discouraged'; }

  storeUrl() { return pickStoreUrl(this.cfg.storeUrls, this.platform); }

  /** open the store through the network's API. Returns true when a store-open call was made (or queued until the host is ready). */
  cta(source = 'button') {
    if (isAutoSource(source) && !this.allowsAutoCta()) {
      this.info.counts.ctaBlocked++;
      this.log('cta:blocked', String(source), 'auto redirect is forbidden by ' + this.id);
      return false;
    }
    if (isAutoSource(source) && this.strat.autoRedirect === 'discouraged' && !this.cfg.forceAutoCta) this.log('cta:auto-discouraged', String(source));
    this.info.counts.cta++;
    if (!this._sdkDone && this.family !== 'none') { this._pendingCta = source; this.log('cta:queued', String(source)); return true; }   // Liftoff: "always await the API before calling open"
    return this._doCta(source);
  }

  _doCta(source) {
    let ok = false;
    try { ok = !!this.strat.cta(this, source); } catch (e) { this.err('cta', e); }
    if (!ok) ok = this._fallbackOpen();
    this.emitDom('cta', { source, ok });
    return ok;
  }

  /** no (usable) SDK object: plain window.open of the store URL, still inside the click's user activation */
  _fallbackOpen() {
    const url = this.storeUrl();
    if (!url) { this.log('cta:no-url'); return false; }
    this.info.counts.fallbackOpen++;
    this.log('fallback:open', url);
    try { this.win.open(url, '_blank'); return true; } catch (e) { this.err('fallback:open', e); return false; }
  }

  destroy() {
    this.destroyed = true;
    for (const f of this._cleanup.splice(0)) tryCall(f);
    const ct = this.win.clearTimeout || (typeof clearTimeout !== 'undefined' ? clearTimeout : null);
    if (ct) for (const t of this._timers.splice(0)) tryCall(() => ct.call(this.win, t));
    this._listeners.viewable.length = 0;
    this._listeners.audio.length = 0;
  }

  toJSON() { return this.info; }
}

/**
 * @param networkId profile id of src/export/networks.js ('applovin', 'mintegral', 'mintegral_zip', ...). Unknown ids behave like 'generic'.
 * @param adCfg     the `ad` config of the export (storeUrls, per-network options, see readCfg)
 * @param win       the window (defaults to the global one)
 */
export function createAdapter(networkId, adCfg = {}, win = (typeof window !== 'undefined' ? window : undefined)) {
  const sid = resolveAdapterId(networkId);
  return new Adapter(String(networkId || 'generic'), sid, STRATEGIES[sid], adCfg, win);
}
