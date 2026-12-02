// test_all: timeout=180 browser
// ad.tracking (opt-in analytics, src/playable/tracking.js + src/shared/analytics): what the exporter inlines per network policy (rules.networkRequests), and a real
// export of the MOCK game in a browser whose batches reach a fake AnalystPlayable endpoint with the backend's ACK.   node tools/tests/tracking_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { bankFromDir } from '../../src/engine/bank-node.js';
import { buildEditorRuntimeString, buildTracking, ROOT } from '../../build/runtime.mjs';
import '../../src/game-mock/index.js';
import { exportPlayable } from '../../src/export/exporter.js';
import { validateAd } from '../../src/playable/adcfg.js';
import { getNetwork, listNetworks } from '../../src/export/networks.js';
import { playtestTracker } from '../../src/app/modules/publish/ptTracking.js';
import { launch } from '../browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const runtimeJs = await buildEditorRuntimeString({ game: 'src/game-mock/index.js' });
const trackingJs = await buildTracking();
const bank = bankFromDir(path.join(ROOT, 'data'), { filter: (p) => /^(rules|items)\.json$/.test(p) || p.startsWith('audio/') });
const level = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'levels', '1.json'), 'utf8'));
const ENDPOINT = 'https://track.test/v1/batches';
const TRACK = { enabled: true, preview: true, endpoint: ENDPOINT, appId: 'studio_test', sendIntervalSeconds: 0.5 };
const ad = (tracking) => ({ storeUrls: { default: 'https://example.com/app' }, ...(tracking ? { tracking } : {}) });
const exp = (network, tracking, extra = {}) => exportPlayable({ level, settings: {}, ad: ad(tracking), network, bank, runtimeJs, trackingJs, options: { throwOnError: false, name: 'stage_1', ...extra } });
const html = (r) => Buffer.from(r.html).toString('utf8');
const codes = (r) => r.report.warnings.map((w) => w.code);

// ---- policy + config
ok(getNetwork('generic').rules.networkRequests === 'allowed', 'generic allows requests');
for (const id of ['moloco', 'inmobi', 'tiktok']) ok(getNetwork(id).rules.networkRequests === 'forbidden', `${id} forbids requests`);
ok(listNetworks().every((n) => ['allowed', 'discouraged', 'forbidden'].includes(getNetwork(n.id).rules.networkRequests)), 'every profile has a networkRequests policy');
ok(validateAd(ad(TRACK)).every((f) => f.code !== 'AD_TRACKING'), 'valid tracking config');
ok(validateAd(ad({ enabled: true, endpoint: 'ftp://x', appId: 'a' })).some((f) => f.code === 'AD_TRACKING' && f.severity === 'error'), 'bad endpoint is an AD_TRACKING error');
ok(validateAd(ad({ enabled: false, endpoint: 'nonsense' })).every((f) => f.code !== 'AD_TRACKING'), 'a disabled config is not checked');
ok(validateAd(ad([1])).some((f) => f.code === 'AD_TRACKING'), 'ad.tracking must be an object');

// ---- what each export holds
const off = await exp('generic', null);
const offOn = await exp('generic', { ...TRACK, enabled: false });
ok(off.report.ok && !html(off).includes('__PLAYABLE_TRACKING__') && !html(off).includes(ENDPOINT), 'off: no tracking script, no endpoint');
ok(!html(offOn).includes(ENDPOINT), 'enabled:false keeps the endpoint out of the config json too');
const gen = await exp('generic', TRACK);
ok(gen.report.ok && html(gen).includes('window.__PLAYABLE_TRACKING__=') && !codes(gen).some((c) => /^TRACKING_/.test(c)), 'generic: inlined, no warning');
ok(gen.report.breakdown.some((p) => /tracking js/.test(p.part)), 'size report lists the tracking script');
ok(/"creativeId":"stage_1"/.test(html(gen)), 'creativeId defaults to the export name');
ok(!/"(enabled|preview)":/.test(html(gen).match(/__PLAYABLE_TRACKING__=([^;]*);/)[1]), 'the studio switches (enabled, preview) are not shipped');
// the five fields of the Tracking card (Ad tab and ctatrack panel): an explicit creativeId beats the export name, a bad one is an error
const own = await exp('generic', { ...TRACK, creativeId: 'card_creative' });
ok(/"creativeId":"card_creative"/.test(html(own)) && /"appId":"studio_test"/.test(html(own)), 'creativeId and appId typed in the card are what ships');
ok(validateAd(ad({ ...TRACK, creativeId: 'bad id!' })).some((f) => f.code === 'AD_TRACKING' && f.severity === 'error'), 'a creativeId that is not an identifier is an AD_TRACKING error');
ok(validateAd(ad({ ...TRACK, appId: '' })).some((f) => f.code === 'AD_TRACKING' && f.severity === 'error'), 'an empty appId is an AD_TRACKING error');
ok(!/"tracking"/.test(html(gen).match(/window\.__PLAYABLE__=([\s\S]*?);<\/script>/)[1]), 'ad.tracking is not copied into __PLAYABLE__.ad');
for (const id of ['moloco', 'inmobi', 'tiktok']) {
  const r = await exp(id, TRACK);
  ok(r.report.ok && codes(r).includes('TRACKING_SKIPPED') && !html(r).includes('__PLAYABLE_TRACKING__'), `${id}: left out with TRACKING_SKIPPED`);
}
const un = await exp('unity', TRACK);
ok(un.report.ok && codes(un).includes('TRACKING_DISCOURAGED') && html(un).includes('__PLAYABLE_TRACKING__'), 'unity: inlined with TRACKING_DISCOURAGED');
const noJs = await exportPlayable({ level, settings: {}, ad: ad(TRACK), network: 'generic', bank, runtimeJs, options: { throwOnError: false } });
ok(codes(noJs).includes('TRACKING_SKIPPED') && !html(noJs).includes('__PLAYABLE_TRACKING__'), 'no trackingJs: left out with TRACKING_SKIPPED');

// ---- studio playtest (src/app/modules/publish/ptTracking.js): the `preview` switch, creative_id '<id>_preview', the same events and batches as the ad
{
  const sent = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body); sent.push({ url, b });
    return { status: 200, headers: new Map(), text: async () => JSON.stringify({ accepted: true, duplicate: false, session_id: b.session_id, sequence: b.sequence, accepted_events: b.events.length, server_time: new Date().toISOString() }) };
  };
  try {
    const T = (extra) => ({ tracking: { enabled: true, preview: true, endpoint: ENDPOINT, appId: 'studio_test', ...extra } });
    ok(playtestTracker({}, 'stage_1').off === 'disabled' && playtestTracker(null, 'x').off === 'disabled', 'playtest: no tracking config -> off (disabled)');
    ok(playtestTracker({ tracking: { enabled: true, endpoint: ENDPOINT, appId: 'a' } }, 'x').off === 'preview', 'playtest: enabled without preview -> off (preview): studio sessions stay local');
    ok(/endpoint/.test(playtestTracker(T({ endpoint: 'ftp://x' }), 'x').off), 'playtest: a bad config is reported, not thrown');
    const id = (ad, lvl) => { const t = playtestTracker(ad, lvl); const c = t.creativeId; t.close(); return c; };
    ok(id(T(), 'stage_1') === 'stage_1_preview', 'playtest: creative_id defaults to the level id + _preview');
    ok(id(T({ creativeId: 'my.id' }), 'stage_1') === 'my.id_preview', 'playtest: a configured creativeId gets the suffix');
    ok(id(T(), 'Stage 1') === 'Stage_1_preview' && id(T(), '_a') === 'p_a_preview' && id(T(), '') === 'playtest_preview', 'playtest: ids are made identifier-safe');
    ok(id(T({ creativeId: 'x'.repeat(200) }), 'a').length === 92 + '_preview'.length, 'playtest: long ids are cut before the suffix');
    const t = playtestTracker(T(), 'stage_1');
    t.loaded(); t.start(); t.start(); t.interaction(); t.interaction(); t.retry(); t.cta();
    await new Promise((r) => setTimeout(r, 80));
    const ev = sent.flatMap((x) => x.b.events.map((e) => e.event_name));
    ok(sent.length >= 1 && sent.every((x) => x.url === ENDPOINT && x.b.creative_id === 'stage_1_preview' && x.b.app_id === 'studio_test'), 'playtest: batches go to the endpoint with the _preview creative_id');
    ok(ev.join() === 'playable_loaded,game_start,first_interaction,level_retry,cta_click', `playtest: ad event names, start / interaction once, cta flushes at once (${ev.join()})`);
    t.end(true); t.close();
    await new Promise((r) => setTimeout(r, 80));
    ok(sent.flatMap((x) => x.b.events.map((e) => e.event_name)).slice(ev.length).join() === 'level_complete,game_end', 'playtest: end(win) -> level_complete + game_end');
  } finally { globalThis.fetch = realFetch; }
}

// ---- in a browser: batches reach the endpoint with ACKs, events follow the entry's log
const browser = await launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 480, height: 800 } });
  const batches = [];
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  await ctx.route('**/*', async (route) => {
    const req = route.request(), url = req.url();
    if (url === 'https://ad.test/index.html') return route.fulfill({ status: 200, contentType: 'text/html', body: Buffer.from(gen.html) });
    if (url === ENDPOINT && req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url === ENDPOINT) {
      const b = JSON.parse(req.postData());
      batches.push({ b, ct: req.headers()['content-type'] });
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ accepted: true, duplicate: false, session_id: b.session_id, sequence: b.sequence, accepted_events: b.events.length, server_time: new Date().toISOString() }) });
    }
    return route.abort('blockedbyclient');
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('https://ad.test/index.html');
  await page.evaluate(() => window.__playable.whenReady);
  await page.mouse.click(240, 400); await page.mouse.click(240, 420);
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.__playable.tracking.log('custom_metric', 7); window.__playable.game.forceEnd(true); window.__playable.cta('api'); });
  await page.waitForFunction(() => { const t = window.__playable.tracking; return t && t.pendingCount === 0 && !t.inFlightPayload; }, null, { timeout: 15000 });
  const entry = await page.evaluate(() => window.__playable.events.map((e) => e.type));
  const events = batches.flatMap((x) => x.b.events);
  const names = events.map((e) => e.event_name);
  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  ok(batches.length >= 1 && batches.every((x) => x.ct === 'application/json' && x.b.schema_version === 1 && x.b.app_id === 'studio_test' && x.b.creative_id === 'stage_1'), `batches carry the wire format (${batches.length})`);
  ok(batches.every((x, i) => x.b.sequence === i + 1) && new Set(batches.map((x) => x.b.session_id)).size === 1, 'one session, sequence 1..n');
  ok(events.every((e, i) => e.event_index === i + 1), 'event_index 1..n without gaps');
  ok(names[0] === 'playable_loaded', `first event is playable_loaded (${names.join(',')})`);
  ok(entry.includes('first-interaction') === names.includes('first_interaction') && entry.includes('start') === names.includes('game_start'), `entry log and tracking agree (entry: ${entry.join(',')})`);
  ok(names.includes('custom_metric') && events.find((e) => e.event_name === 'custom_metric').value === 7, 'custom events through __playable.tracking.log');
  ok(names.join().includes('level_complete,game_end'), 'end(win) -> level_complete + game_end');
  ok(names[names.length - 1] === 'cta_click', 'cta_click is sent at once (flush on CTA)');
  ok(await page.locator('#pl-tracking-debug').count() === 0, 'no debug line without tracking.debug');
  console.log(`     events: ${names.join(', ')}`);
  // tracking.debug (field builds): an on-screen line with origin, session, state and the last ACK
  const dbg = await exp('generic', { ...TRACK, debug: true });
  await ctx.route('https://ad.test/debug.html', (rt) => rt.fulfill({ status: 200, contentType: 'text/html', body: Buffer.from(dbg.html) }));
  await page.goto('https://ad.test/debug.html');
  await page.evaluate(() => { window.__playable.whenReady.then(() => window.__playable.cta('api')); return window.__playable.whenReady; });
  await page.waitForFunction(() => /success 200 \| ack seq 1/.test((document.getElementById('pl-tracking-debug') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
  const line = await page.evaluate(() => (document.getElementById('pl-tracking-debug') || {}).textContent || '');
  ok(/^origin https:\/\/ad\.test \| session [0-9a-f-]{36} \| success 200 \| ack seq 1 x\d+$/.test(line), `debug line (${line})`);
  // tracking off: the ad has the no-op stub, so game code calling __playable.tracking.log() never throws
  await ctx.route('https://ad.test/off.html', (rt) => rt.fulfill({ status: 200, contentType: 'text/html', body: Buffer.from(off.html) }));
  await page.goto('https://ad.test/off.html');
  await page.evaluate(() => window.__playable.whenReady);
  ok(await page.evaluate(() => window.__playable.tracking.log('x', 1) === false && !window.__playable.tracking.sessionId), 'tracking off: __playable.tracking.log() is a safe no-op');
  await ctx.close();
} finally { await browser.close(); }

console.log(fail ? `FAIL ${fail}/${pass + fail} checks` : `PASS ${pass}/${pass} checks`);
process.exit(fail ? 1 : 0);
