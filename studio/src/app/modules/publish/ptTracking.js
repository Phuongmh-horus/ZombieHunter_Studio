// Playtest analytics: ad.tracking with its `preview` switch ("send from Playtest") on.
// The same client and event names as the exported ad (src/playable/tracking.js), fed by the PlayableGame hooks of the studio playtest.
// creative_id gets '_preview' so the backend can tell studio sessions from real ads (the Publish preview does the same to the exported file).
import { createAnalyticsClient } from '../../../shared/analytics/client.js';
import { fetchTransport } from '../../../shared/analytics/transport-fetch.js';

/** -> event functions + { creativeId } when sending, else { off: 'disabled' | 'preview' | <config error> } */
export function playtestTracker(ad, levelId) {
  const T = (ad && ad.tracking) || {};
  if (!T.enabled) return { off: 'disabled' };
  if (!T.preview) return { off: 'preview' };
  const n = String(T.creativeId || levelId || 'playtest');
  const cfg = { ...T, creativeId: (/^[A-Za-z0-9]/.test(n) ? n : 'p' + n).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 92) + '_preview' };
  delete cfg.enabled; delete cfg.preview;
  let c;
  try { c = createAnalyticsClient(cfg, { transport: fetchTransport() }); } catch (e) { return { off: String((e && e.message) || e) }; }
  const timer = setInterval(c.tick, 250);
  let started = false, touched = false;
  return {
    creativeId: cfg.creativeId, client: c,
    loaded: () => c.log('playable_loaded'),
    start: () => { if (!started) { started = true; c.log('game_start'); } },
    interaction: () => { if (!touched) { touched = true; c.log('first_interaction'); } },
    end: (win) => { c.log(win ? 'level_complete' : 'level_fail'); c.log('game_end'); c.sendData(); },
    cta: () => { c.log('cta_click'); c.sendData(); },
    retry: () => c.log('level_retry'),
    close: () => { clearInterval(timer); c.sendData(); },
  };
}
