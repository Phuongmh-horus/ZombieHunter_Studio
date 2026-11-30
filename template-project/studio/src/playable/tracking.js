// Analytics of an exported playable (opt-in, ad.tracking): a separate script the exporter inlines AFTER the runtime, only when ad.tracking.enabled and the network
// profile does not forbid network requests (rules.networkRequests). Without it the ad holds no request code at all. Built by build/runtime.mjs buildTracking().
// Reads window.__PLAYABLE_TRACKING__ (client config, src/shared/analytics/client.js) and the entry's event log (window.__playable.events + .listeners).
// Never breaks the ad: every failure is swallowed; delivery is best effort (AnalystPlayable backend, POST /v1/batches).
// cfg.debug (field test builds only): console diagnostics + one on-screen line: origin | session | state status | last ACK (no console on devices).
import { createAnalyticsClient } from '../shared/analytics/client.js';
import { fetchTransport } from '../shared/analytics/transport-fetch.js';

const w = window;
const cfg = w.__PLAYABLE_TRACKING__;
const h = w.__playable;
try {
  if (cfg && h && h.listeners) {
    const c = createAnalyticsClient(cfg, { transport: fetchTransport(), diagnostic: cfg.debug ? (m) => console.warn('[tracking]', m) : undefined });
    h.tracking = c;                                       // replaces entry.js's no-op: window.__playable.tracking.log('custom_name', 3)
    const MAP = { ready: 'playable_loaded', start: 'game_start', 'first-interaction': 'first_interaction', cta: 'cta_click', restart: 'level_retry' };
    let bound = false;
    const flush = () => c.sendData();
    const on = (e) => {
      if (e.type === 'end') { c.log(e.win ? 'level_complete' : 'level_fail'); c.log('game_end'); flush(); return; }
      const n = MAP[e.type];
      if (n) c.log(n);
      if (e.type === 'cta') flush();
      if (e.type === 'ready' && !bound) {                 // after the network's ready: AppLovin forbids touching the document before it
        bound = true;
        w.addEventListener('pagehide', flush);
        document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
        if (cfg.debug) debugLine(c);
      }
    };
    h.events.forEach(on);                                 // what happened before this script ran
    h.listeners.push(on);
    setInterval(c.tick, 250);
  }
} catch (e) { /* tracking is never allowed to break the ad */ }

function debugLine(c) {
  const el = document.createElement('div');
  el.id = 'pl-tracking-debug';
  el.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99;pointer-events:none;font:11px/1.3 monospace;color:#0f0;background:rgba(0,0,0,.6);padding:2px 4px;word-break:break-all';
  document.body.appendChild(el);
  const show = () => {
    const d = c.diagnostic, a = c.lastAck;
    el.textContent = `origin ${location.origin} | session ${c.sessionId} | ${d.state} ${d.status == null ? '-' : d.status} | ack ${a ? `seq ${a.sequence} x${a.accepted_events}` : '-'}`;
  };
  show(); setInterval(show, 500);
}
