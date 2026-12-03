// Bundle entry of an exported playable ad (esbuild IIFE -> build/runtime.mjs). Runs INSIDE the ad:
//   window.__PLAYABLE__ = { v:1, level:<json>|null, levelPath?:'level.json', settings:{...PlayableGame settings}, ad:{...}, build:{ network, name, encoding:'b64'|'b85' } }
//   <script type="application/octet-stream" id="pl-assets">…zip as base64 / base85…</script>   (or  __PLAYABLE__.pack = "…")
// It decodes the pack into an AssetBank, creates the PlayableGame, wires the network adapter (lifecycle, CTA, viewability, audio),
// the redirect rules of the `ad` config (see adcfg.js) and an error boundary. No network requests, no storage, no eval.
// Test handle: window.__playable = { game, config, adapter, bank, status:'loading'|'ready'|'error', error, ctaCount, events[], listeners[] (f(event) per log entry), whenReady, cta(source) }.
import { AssetBank, b64ToBytes } from '../engine/bank.js';
import '../game/index.js';                            // registers the GameAdapter (build/runtime.mjs `game:` option swaps it for tests)
import { PlayableGame } from './game-hook.js';
import { fromBase85 } from '../export/encode.js';
import { createAdapter } from './ads.js';
import { resolveAd } from './adcfg.js';
import { mountLoading } from './loading.js';

const w = window;
const d = document;
const now = () => (w.performance && performance.now ? performance.now() : Date.now());

const cfg = w.__PLAYABLE__ || {};
const ad = resolveAd(cfg.ad);
const network = (cfg.build && cfg.build.network) || 'generic';
const handle = w.__playable = {
  version: 1, config: cfg, ad, network, game: null, adapter: null, bank: null, status: 'loading', error: null,
  ctaCount: 0, events: [], listeners: [], whenReady: null, cta: (s) => doCta(s || 'api'),
  tracking: { log: () => false, sendData() {} },   // no-op until tracking.js (ad.tracking) replaces it: game code may always call __playable.tracking.log()
};
const log = (type, data) => {
  const e = Object.assign({ t: Math.round(now()), type }, data); const L = handle.events; L.push(e); if (L.length > 300) L.shift();
  for (const f of handle.listeners) { try { f(e); } catch (x) { /* a listener (tracking.js) never breaks the ad */ } }
};

/* ---------------------------------------------------------------------------------------------------------------- helpers */

const safe = (what, fn) => { try { return fn(); } catch (e) { log('adapter-error', { what, message: String(e && e.message || e) }); return undefined; } };
const raf2 = () => new Promise((res) => { const t = setTimeout(res, 120); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); res(); })); });

function readPack() {
  const el = d.getElementById('pl-assets');
  const txt = (el ? el.textContent : cfg.pack) || '';
  if (!txt) throw new Error('asset pack not found');
  return (cfg.build && cfg.build.encoding === 'b85') ? fromBase85(txt) : b64ToBytes(txt.replace(/\s+/g, ''));
}

/* ---------------------------------------------------------------------------------------------------------------- adapter */

let adapter = null;
try { adapter = createAdapter(network, ad, w); } catch (e) { log('adapter-create-failed', { message: String(e && e.message || e) }); }
if (!adapter) {
  // last resort: behave like the generic network (open the store URL)
  adapter = {
    id: 'fallback', info: {}, ready() {}, start() {}, end() {}, onViewable() {}, onAudio() {}, isViewable: () => true, gate: () => Promise.resolve(),
    cta() { const u = ad.storeUrls.default || ad.storeUrls.ios || ad.storeUrls.android; if (u) w.open(u, '_blank'); },
  };
}
handle.adapter = adapter;

/* ---------------------------------------------------------------------------------------------------------------- CTA + redirect rules */

let lastCta = -1e9;
const fired = { auto: false, interactions: false, end: false };

function doCta(source) {
  const t = now();
  if (t - lastCta < ad.ctaThrottleMs) { log('cta-throttled', { source }); return false; }
  lastCta = t;
  handle.ctaCount++;
  log('cta', { source });
  safe('cta', () => adapter.cta(source));
  return true;
}

let playClock = 0, playLast = 0, playing = false, interactions = 0, startedOnce = false, endedOnce = false, readyDone = false;

function tickClock() {
  const t = now();
  const dt = Math.min(1000, t - playLast);
  playLast = t;
  if (!playing || paused()) return;
  playClock += dt;
  const g = handle.game;
  if (g && g.sim && g.sim.state && adapter.progress) safe('progress', () => adapter.progress(g.sim.state.progress || 0));
  if (ad.autoCtaAfterSeconds > 0 && !fired.auto && playClock >= ad.autoCtaAfterSeconds * 1000) { fired.auto = true; doCta('auto'); }
}
setInterval(tickClock, 200);

/* ---------------------------------------------------------------------------------------------------------------- pause / viewability / audio */

let viewable = true;
safe('isViewable', () => { viewable = adapter.isViewable ? adapter.isViewable() !== false : true; });
const paused = () => !viewable || d.hidden === true;

function applyPause() {
  const g = handle.game;
  if (!g) return;
  const p = paused();
  g.setPaused(p);
  const ctx = g.audio && g.audio.ctx;
  if (ctx) { try { if (p) ctx.suspend(); else if (g.audio.unlocked) ctx.resume(); } catch (e) { /* ignore */ } }
  log(p ? 'paused' : 'resumed', {});
}
safe('onViewable', () => adapter.onViewable && adapter.onViewable((v) => { viewable = v !== false; applyPause(); }));
// (the page visibility listener is attached in main(): AppLovin forbids document access before the MRAID ready event)

let netMuted = false, prevMuted = false;
safe('onAudio', () => adapter.onAudio && adapter.onAudio((on) => {
  const g = handle.game;
  if (!g || !g.audio) return;
  if (!on && !netMuted) { netMuted = true; prevMuted = g.audio.muted; g.audio.setMuted(true); g.ui && g.ui.setMuted(true); }
  else if (on && netMuted) { netMuted = false; g.audio.setMuted(prevMuted); g.ui && g.ui.setMuted(prevMuted); }
  log('network-audio', { on: !!on });
}));

/** touch screens only grant the audio "user activation" on pointerup / touchend / click: unlock on every gesture until the context runs */
function bindAudioUnlock() {
  const evs = ['pointerup', 'touchend', 'click', 'keydown'];
  const un = () => {
    const g = handle.game;
    if (!g || !g.audio) return;
    g.audio.unlock(); g.audio.flushLoops();
    if (g.audio.ctx && g.audio.ctx.state === 'running') for (const e of evs) d.removeEventListener(e, un, true);
  };
  for (const e of evs) d.addEventListener(e, un, true);
}

/* ---------------------------------------------------------------------------------------------------------------- error boundary */

let errCount = 0;
function showError(msg) {
  if (d.getElementById('pl-err')) return;
  const box = d.createElement('div');
  box.id = 'pl-err';
  box.setAttribute('role', 'alert');
  const line = d.createElement('span');
  line.textContent = msg;
  const btn = d.createElement('button');
  btn.className = 'pl-err-cta';
  btn.textContent = 'INSTALL';
  btn.addEventListener('click', (e) => { e.stopPropagation(); doCta('error'); });
  box.appendChild(line); box.appendChild(btn);
  (d.getElementById('app') || d.body).appendChild(box);
}
/** one overlay line + a working CTA; the game keeps running unless it throws every frame */
function fail(err, where) {
  errCount++;
  const msg = String(err && err.message || err || 'error');
  if (!handle.error) handle.error = msg;
  log('error', { where, message: msg });
  if (!readyDone) {
    handle.status = 'error';
    const sp = d.querySelector('#pl-boot i');            // the loading spinner must not keep turning behind the error line
    if (sp) sp.style.display = 'none';
  }
  if (errCount <= 3) console.error('[playable]', where, msg);
  showError('Something went wrong - tap INSTALL to continue');
  if (errCount > 20 && handle.game) handle.game.setPaused(true);
}
/** errors of our own inline code carry the page URL as file name; foreign SDK scripts must not trigger the overlay */
const isOwn = (f) => !!f && (f.split('#')[0] === String(d.URL).split('#')[0] || /^(about:srcdoc|blob:|data:)/.test(f));
w.addEventListener('error', (e) => { if (e && e.error !== undefined && isOwn(e.filename)) fail(e.error || e.message, 'error'); else log('foreign-error', { message: String(e && e.message) }); });
w.addEventListener('unhandledrejection', (e) => { log('rejection', { message: String(e && e.reason && e.reason.message || e.reason) }); });

/* ---------------------------------------------------------------------------------------------------------------- boot */

function injectStyle() {
  const s = d.createElement('style');
  s.id = 'pl-entry-style';
  s.textContent = '#pl-err{position:absolute;left:0;right:0;bottom:0;z-index:30;display:flex;gap:12px;align-items:center;justify-content:center;padding:10px 14px;'
    + 'background:rgba(0,0,0,.78);color:#fff;font:600 14px/1.2 system-ui,Arial,sans-serif;pointer-events:auto}'
    + '#pl-err button{font:700 14px system-ui,Arial,sans-serif;border:0;border-radius:6px;padding:8px 16px;background:#ffb200;color:#222;cursor:pointer}'
    + '#pl-boot{transition:opacity .35s}#pl-boot.done{opacity:0;pointer-events:none}';
  d.head.appendChild(s);
}

function hideBoot() {
  const b = d.getElementById('pl-boot');
  if (!b) return;
  b.classList.add('done');
  setTimeout(() => { if (b.parentNode) b.parentNode.removeChild(b); }, 450);
}

/** loaded: tell the network, wait for its gate (SDK handshake, viewability where documented), run, then lift the loading screen */
async function markReady(game) {
  if (readyDone) return;
  readyDone = true;
  log('ready', {});
  safe('ready', () => adapter.ready());
  try { if (adapter.gate) await adapter.gate(); } catch (e) { log('adapter-error', { what: 'gate', message: String(e && e.message || e) }); }
  game.start();
  applyPause();
  await raf2();                                        // first frame is on screen
  handle.status = 'ready';
  hideBoot();
}

async function main() {
  // AppLovin: "Do not execute any JavaScript code that modifies or references the DOM until the MRAID ready event fires" (profile rules.domAfterReady): wait for the host's
  // answer first. The adapter declares itself standalone after its own timeout when no host exists, so this never waits for ever; the loading state is plain CSS.
  const pol = adapter.info && adapter.info.policy;
  if (pol && pol.domAfterSdkReady && adapter.sdkReady) { try { await adapter.sdkReady; } catch (e) { /* never rejects; be safe */ } }
  d.addEventListener('visibilitychange', applyPause);
  injectStyle();
  mountLoading({ boot: d.getElementById('pl-boot'), settings: cfg.settings });   // UI editor "Loading" page over the CSS boot element (no loading elements = unchanged)
  const root = d.getElementById('app') || d.body.appendChild(Object.assign(d.createElement('div'), { id: 'app' }));
  // static page behaviour: no scroll / zoom / context menu
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  d.addEventListener('contextmenu', stop);
  d.addEventListener('gesturestart', stop, { passive: false });
  root.addEventListener('touchmove', stop, { passive: false });

  await raf2();                                        // let the CSS loading state paint before the synchronous unzip below
  const bank = AssetBank.fromZip(readPack(), { urlMode: cfg.build && cfg.build.urlMode === 'data' ? 'data' : 'blob' });
  if (cfg.build && cfg.build.record) bank.record(true);       // test / diagnostics: remember every requested path (bank.requested), see pipeline/export/test_assets.mjs
  handle.bank = bank;
  const level = cfg.level || await bank.json(cfg.levelPath || 'level.json');
  const hooks = {
    onReady: (g) => { handle.game = g; },
    onStart: () => {
      if (!playing) { playing = true; playLast = now(); }
      if (!startedOnce) { startedOnce = true; log('start', {}); safe('start', () => adapter.start()); }
    },
    onInteraction: () => {
      interactions++;
      if (interactions === 1) log('first-interaction', {});
      safe('interaction', () => adapter.interaction && adapter.interaction());
      if (ad.maxInteractionsBeforeCta > 0 && interactions >= ad.maxInteractionsBeforeCta && !fired.interactions) { fired.interactions = true; doCta('interactions'); }
    },
    onEnd: (win, kind) => {
      log('end', kind === 'time' ? { win, kind } : { win });         // kind 'time' = ad.endCardAfterSeconds elapsed (feature 022); the adapter sees end(false) like any run that did not solve the stage
      if (!endedOnce) { endedOnce = true; safe('end', () => adapter.end(win)); }
    },
    onEndCard: (win) => {
      log('end-card', { win });
      safe('endCard', () => adapter.endCard && adapter.endCard(win));
      if (ad.ctaOnFirstEnd && !fired.end) { fired.end = true; setTimeout(() => doCta('end'), Math.max(0, ad.ctaOnEndDelay * 1000)); }
    },
    onCTA: (source) => { doCta(source || 'button'); },
    onRestart: () => { log('restart', {}); safe('retry', () => adapter.retry && adapter.retry()); },
  };
  const game = new PlayableGame({ container: root, bank, level, settings: cfg.settings || {}, hooks });
  const cap = Number(ad.endCardAfterSeconds);
  game.timeCap = Number.isFinite(cap) && cap > 0 ? cap : 0;                    // feature 022: seconds of play after which the end card comes (0 = off); counted by the host in fixed sim steps
  handle.game = game;
  const adv = game.advance.bind(game);
  game.advance = (a, b) => { try { adv(a, b); } catch (e) { fail(e, 'frame'); } };      // a throwing frame must not kill the rAF loop
  await game.init();
  bindAudioUnlock();
  await markReady(game);
}

handle.whenReady = main().then(() => handle, (e) => { fail(e, 'boot'); throw e; });
handle.whenReady.catch(() => {});

/* ---------------------------------------------------------------------------------------------------------------- resize robustness */

const kick = () => { const g = handle.game; if (g && readyDone) { try { g.resize(); } catch (e) { /* ignore */ } } };
w.addEventListener('orientationchange', () => { setTimeout(kick, 120); setTimeout(kick, 500); });
if (w.visualViewport) w.visualViewport.addEventListener('resize', kick);
