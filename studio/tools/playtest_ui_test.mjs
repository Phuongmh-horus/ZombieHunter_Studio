// Playtest module in the studio (mock game build: GameAdapter.playtestStats / liveSettingPaths / createPlayable.setLiveSettings): the top-bar button and the command open the
// popup, the log shows ready / start / first-interaction / cta / end, the stats bar and the frames work, closing disposes the game, ad.tracking.preview sends <creativeId>_preview,
// the tab docks Left (command, layout.visible, data-fs="playtest-screen"), live settings skip the rebuild, the slot playtest.settings reaches the game, roles, no console errors.
//   node tools/playtest_ui_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/playtest';
const file = 'scratch/dev_mock_playtest.html';
fs.mkdirSync('scratch', { recursive: true });
const b = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', file, '--game', 'src/game-mock/index.js'], { encoding: 'utf8' });
if (b.status !== 0) { console.log('FAIL build of the mock-game studio\n' + (b.stdout || '') + (b.stderr || '')); process.exit(1); }

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else console.log('FAIL ' + m); };
const ENDPOINT = 'https://track.test/v1/batches';
const s = await openStudio({ file, level: '1' });
const { page } = s;
const created = () => s.ev(() => globalThis.__mockRenderer.created), disposed = () => s.ev(() => globalThis.__mockRenderer.dispose);
const rows = (type) => page.locator(`[data-pt=log-row]${type ? `[data-type=${type}]` : ''}`).count();
const ready = (sel) => page.waitForFunction((q) => { const el = document.querySelector(q); return el && el.querySelector('canvas') && !document.querySelector('.pt-loading'); }, sel, { timeout: 20000 });
const batches = [];
try {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  await s.ctx.route(ENDPOINT, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const body = JSON.parse(req.postData());
    batches.push(body);
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ accepted: true, duplicate: false, session_id: body.session_id, sequence: body.sequence, accepted_events: body.events.length, server_time: new Date().toISOString() }) });
  });
  await s.settle(400);
  ok(await s.ev(() => ['playtest.toggle', 'playtest.tab'].every((id) => __studio.registry.commands.has(id))), 'commands playtest.toggle and playtest.tab registered');
  ok(await page.locator('[data-pt=topbar]').count() === 1, 'top-bar button "Playtest"');

  // ---- popup
  const c0 = await created(), d0 = await disposed();
  await page.locator('[data-pt=topbar]').click();
  await page.waitForSelector('[data-pt=popup]', { timeout: 10000 });
  await ready('[data-pt=popup-screen]');
  await s.settle(300);
  ok(await created() === c0 + 1, 'the popup built the real ad runtime once');
  ok(await rows('ready') === 1 && await rows('start') === 0, 'log: ready, no start before the first tap');
  const stats = () => page.locator('[data-pt=stats]').innerText();
  ok(/Score/.test(await stats()) && /Thời gian/.test(await stats()), `stats bar: time + adapter.playtestStats (${(await stats()).replace(/\s+/g, ' ')})`);
  ok(await page.locator('[data-pt=popup] .seg button').count() === 4, 'four frames');
  const ratio = () => page.locator('[data-pt=popup] .pt-device').evaluate((el) => el.clientWidth / el.clientHeight);
  const r0 = await ratio();
  await page.locator('[data-pt=popup] .seg button', { hasText: '16:9' }).click(); await s.settle(400);
  ok(await page.locator('.pt-device').getAttribute('data-frame') === '16:9' && await ratio() > 1.3 && r0 < 0.7, `frame 16:9 is landscape (${r0.toFixed(2)} -> ${(await ratio()).toFixed(2)})`);
  await page.locator('[data-pt=popup] .seg button', { hasText: '3:4' }).click(); await s.settle(300);
  ok(await page.locator('.pt-device').getAttribute('data-frame') === '3:4' && Math.abs(await ratio() - 0.75) < 0.08, 'frame 3:4');
  await page.locator('[data-pt=popup] .seg button', { hasText: '9:16' }).click(); await s.settle(300);
  await page.locator('[data-pt=popup-screen] canvas').click({ position: { x: 40, y: 40 } });
  await page.locator('[data-pt=popup-screen] .pl-cta').click();
  await s.settle(300);
  ok(await rows('start') === 1 && await rows('first-interaction') === 1 && await rows('cta') === 1, 'log: start, first-interaction and cta after a tap and the CTA button');
  ok(/CTA/.test(await page.locator('[data-pt=info]').innerText()), 'the info line reports the CTA');
  const t0 = Number(await page.locator('[data-pt=log-row]').last().evaluate((el) => el.firstChild.textContent.replace('s', '')));
  ok(t0 >= 0, `log rows carry the time (${t0}s)`);
  await page.locator('[data-pt=slow]').click(); await s.settle(200); await page.locator('[data-pt=slow]').click();
  await page.locator('[data-pt=mute]').click(); await page.locator('[data-pt=mute]').click();
  await page.waitForFunction(() => document.querySelector('[data-pt=log-row][data-type=end]'), null, { timeout: 15000 });
  await s.settle(800);
  ok(await rows('end') === 1 && await rows('end-card') >= 1, 'log: end and end-card when the mock sim wins');
  ok(/Thắng/.test(await page.locator('[data-pt=info]').innerText()), 'the info line says won');
  await s.shot(`${prefix}_popup.png`);
  await page.locator('[data-pt=restart]').click(); await ready('[data-pt=popup-screen]'); await s.settle(200);
  ok(await created() === c0 + 2 && await rows('end') === 0 && await rows('ready') === 1, 'restart: a new runtime, a fresh log');
  await page.locator('[data-pt=bot]').click(); await s.settle(400);
  ok(await rows('start') === 1, 'bot: begins the run without a tap');
  await page.keyboard.press('Escape'); await s.settle(400);
  ok(await page.locator('[data-pt=popup]').count() === 0 && await disposed() === d0 + 2, 'Esc closes the popup and disposes the game');
  await s.ev(() => __studio.run('playtest.toggle'));
  await page.waitForSelector('[data-pt=popup]'); await ready('[data-pt=popup-screen]');
  await page.keyboard.press('p'); await s.settle(300);
  ok(await page.locator('[data-pt=popup]').count() === 0, 'command playtest.toggle opens, P closes');

  // ---- tracking (ad.tracking.preview)
  const track = (t) => s.ev((v) => __studio.patch('ad', 'tracking', v), t);
  const play = async () => {
    await s.ev(() => __studio.run('playtest.toggle')); await page.waitForSelector('[data-pt=popup]'); await ready('[data-pt=popup-screen]');
    await page.locator('[data-pt=popup-screen] canvas').click({ position: { x: 40, y: 40 } });
    await page.locator('[data-pt=popup-screen] .pl-cta').click(); await s.settle(300);
    await page.locator('[data-pt=close]').click(); await s.settle(500);
  };
  await track({ enabled: true, preview: false, endpoint: ENDPOINT, appId: 'studio_test', sendIntervalSeconds: 0.5 });
  await play();
  ok(batches.length === 0, 'tracking enabled, preview off: nothing is sent');
  await track({ enabled: true, preview: true, endpoint: ENDPOINT, appId: 'studio_test', sendIntervalSeconds: 0.5 });
  await play();
  const names = batches.flatMap((x) => x.events.map((e) => e.event_name));
  ok(batches.length >= 1 && batches.every((x) => x.creative_id === 'stage_1_preview' && x.app_id === 'studio_test'), `preview on: creative_id = <level id>_preview (${[...new Set(batches.map((x) => x.creative_id))]})`);
  ok(['playable_loaded', 'game_start', 'first_interaction', 'cta_click'].every((e) => names.includes(e)), `events follow the run (${names.join(',')})`);
  batches.length = 0;
  await track({ enabled: true, preview: true, endpoint: ENDPOINT, appId: 'studio_test', creativeId: 'my.creative', sendIntervalSeconds: 0.5 });
  await play();
  ok(batches.length >= 1 && batches.every((x) => x.creative_id === 'my.creative_preview'), `a creativeId of the config gets the suffix (${[...new Set(batches.map((x) => x.creative_id))]})`);
  await track({ enabled: false });

  // ---- tab
  ok(await s.ev(() => window.__layout.get().zones.left.tabs.includes('playtest')), 'the panel is docked Left by default');
  ok(await s.ev(() => !window.__layout.visible('playtest')), 'the tab starts closed (layout.visible)');
  const c1 = await created();
  await s.ev(() => __studio.run('playtest.tab'));
  await ready('[data-fs=playtest-screen]'); await s.settle(300);
  ok(await s.ev(() => window.__layout.visible('playtest') && window.__layout.get().zones.left.open && window.__layout.get().zones.left.active === 'playtest'), 'command playtest.tab reveals the tab in the left zone');
  ok(await page.locator('.dz [data-fs=playtest-screen] canvas').count() === 1 && await created() === c1 + 1, 'data-fs="playtest-screen" holds the running ad');
  await s.shot(`${prefix}_tab.png`);
  // live settings: a path of adapter.liveSettingPaths answered true -> no rebuild; false -> rebuild; any other edit -> debounced rebuild
  await s.ev(() => __studio.patch('settings', 'mockLive', 1)); await s.settle(1000);
  ok(await created() === c1 + 1 && await s.ev(() => __mockLive.calls) === 1 && await s.ev(() => __mockLive.last) === 1, 'live path accepted by setLiveSettings: no rebuild');
  await s.ev(() => __studio.patch('settings', 'mockLive', 'rebuild')); await s.settle(1000);
  ok(await created() === c1 + 2, 'setLiveSettings answered false: rebuild');
  await s.ev(() => __studio.patch('settings', 'mockOther', 5)); await s.settle(300);
  ok(await created() === c1 + 2, 'another edit waits for the 700 ms debounce');
  await s.settle(900);
  ok(await created() === c1 + 3, 'another edit rebuilds once after the debounce');
  await s.ev(() => { for (let i = 0; i < 4; i++) __studio.patch('settings', 'mockOther', 10 + i, { coalesce: false }); }); await s.settle(1300);
  ok(await created() === c1 + 4, 'a burst of edits is one rebuild');
  // slot playtest.settings
  await s.ev(() => { const r = __studio.registry; r._put(r.slots, 'slots', { id: 'test.pt', slot: 'playtest.settings', settings: (st) => { st.ptProbe = 'seen'; return st; } }); });
  await page.locator('[data-pt=tab] [data-pt=restart]').click(); await s.settle(800);
  ok(await s.ev(() => __mockLive.built.ptProbe) === 'seen', 'slot playtest.settings transforms the settings the game is built with');
  await s.ev(() => { const r = __studio.registry; r._put(r.slots, 'slots', { id: 'test.pt', slot: 'playtest.settings', settings: () => { throw new Error('broken item'); } }); });
  await page.locator('[data-pt=tab] [data-pt=restart]').click(); await s.settle(800);
  ok(await page.locator('[data-fs=playtest-screen] canvas').count() === 1, 'a throwing slot item does not stop the run');
  await s.ev(() => __studio.registry.remove('slots', 'test.pt'));
  const d1 = await disposed();
  await s.ev(() => __studio.run('playtest.tab')); await s.settle(400);
  ok(await page.locator('[data-fs=playtest-screen]').count() === 0 && await s.ev(() => !window.__layout.visible('playtest')), 'command playtest.tab again closes the tab');
  ok(await disposed() === d1 + 1, 'the closed tab disposed its game');

  // ---- duplicate tab: a second instance (panel playtest@2) that draws the SAME run from its own camera (viewer.js: no second game)
  await s.ev(() => __studio.run('playtest.tab'));
  await ready('[data-fs=playtest-screen]'); await s.settle(300);
  ok(await page.locator('[data-pt=tab] [data-pt=camera] select option').count() >= 1, 'the tab has a camera dropdown (service ve.cams)');
  const c2 = await created();
  await page.locator('[data-pt=tab][data-inst=playtest] [data-pt=dup]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-fs=playtest-screen] canvas').length === 2, null, { timeout: 15000 });
  ok(await created() === c2 && await s.ev(() => globalThis.__mockRenderer.views) === 1 && await s.ev(() => __studio.registry.panels.has('playtest@2')), 'duplicate: panel playtest@2 draws the same run (no second runtime, one more view of the game)');
  ok(await page.locator('[data-pt=tab][data-inst="playtest@2"] [data-pt=hud]').count() === 1 && await page.locator('[data-pt=tab][data-inst=playtest] [data-pt=hud]').count() === 0, 'the copy has a HUD switch, the first tab does not');
  ok(await page.locator('[data-inst="playtest@2"] [data-pt=hud-mirror]').count() === 1, 'HUD on: the copy mirrors the HUD of the first tab');
  await page.locator('[data-pt=tab][data-inst="playtest@2"] [data-pt=hud]').click(); await s.settle(200);
  ok(await s.ev(() => !document.querySelector('[data-inst="playtest@2"] [data-pt=hud-mirror]').firstChild) && await s.ev(() => JSON.parse(localStorage.getItem('zombie_hunter.playtest.v1')).huds['playtest@2']) === false, 'HUD off: nothing mirrored, kept in the store');
  // the HUD of a copy whose frame has ANOTHER aspect than the first tab's: the document UI is laid out for the copy's frame (docUi.mirror), not the first tab's picture scaled
  if (await page.locator('[data-pt=tab][data-inst=playtest] [data-pt=frame] select').count()) {   // needs a first tab whose frame aspect can change (a tab with a fixed 9:16 frame has nothing to mirror differently)
  await s.ev(() => { __studio.adapter.ui = { hud: () => ({}), sample: {} }; });
  await page.locator('[data-pt=tab][data-inst=playtest] [data-pt=restart]').click(); await s.settle(1200);
  await page.locator('[data-pt=tab][data-inst="playtest@2"] [data-pt=hud]').click(); await s.settle(300);   // HUD on again
  await page.locator('[data-pt=tab][data-inst=playtest] [data-pt=frame] select').selectOption('16:9'); await s.settle(800);
  const hudGeo = () => s.ev(() => {
    const tx = (el) => { const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(el.style.transform); return m ? [+m[1], +m[2]] : null; };
    const root = document.querySelector('[data-fs=playtest-screen][data-inst=playtest]'), cp = document.querySelector('[data-fs=playtest-screen][data-inst="playtest@2"]');
    const live = {}, mir = {};
    root.querySelectorAll('.su-el').forEach((el) => { live[el.dataset.id] = tx(el); });
    cp.querySelectorAll('[data-pt=hud-mirror] .su-el').forEach((el) => { mir[el.dataset.id] = tx(el); });
    return { rw: root.clientWidth, rh: root.clientHeight, cw: cp.clientWidth, ch: cp.clientHeight, live, mir };
  });
  const geo = await hudGeo(), shared = Object.keys(geo.mir).filter((id) => geo.live[id] && geo.mir[id]);
  ok(geo.rw > geo.rh && geo.ch > geo.cw && shared.length > 0, `a landscape first tab (${geo.rw}x${geo.rh}) and a portrait copy (${geo.cw}x${geo.ch}) both show the document HUD (${shared.length} elements)`);
  ok(shared.some((id) => Math.abs(geo.mir[id][0] - geo.live[id][0]) > 2 || Math.abs(geo.mir[id][1] - geo.live[id][1]) > 2), 'the copy HUD is laid out for the copy frame, not the first tab picture scaled');
  await page.locator('[data-pt=tab][data-inst=playtest] [data-pt=frame] select').selectOption('9:16'); await s.settle(500);
  await s.ev(() => { delete __studio.adapter.ui; });
  }
  ok(await page.locator('[data-pt=tab][data-inst="playtest@2"] [data-pt=mute]').count() === 0 && await page.locator('[data-pt=tab][data-inst=playtest] [data-pt=mute]').count() === 1, 'only the first instance has the sound switch');
  await s.ev(() => { const ve = JSON.parse(localStorage.getItem('zombie_hunter.playtest.v1')); window.__ptStore = ve; });
  ok(await s.ev(() => window.__ptStore.insts.join()) === 'playtest@2', 'the copy is kept in zombie_hunter.playtest.v1');
  const d2 = await disposed(), vc = (await s.ev(() => globalThis.__mockRenderer.viewsClosed)) || 0;
  await page.locator('[data-pt=tab][data-inst="playtest@2"] [data-pt=close-inst]').click(); await s.settle(500);
  ok(await s.ev(() => !__studio.registry.panels.has('playtest@2')) && await disposed() === d2 && await s.ev(() => globalThis.__mockRenderer.viewsClosed) === vc + 1 && await page.locator('[data-fs=playtest-screen] canvas').count() === 1, 'closing the copy unregisters its panel and drops its view (the run goes on)');
  ok(await s.ev(() => JSON.parse(localStorage.getItem('zombie_hunter.playtest.v1')).insts.length) === 0, 'and drops it from the store');
  await s.ev(() => __studio.run('playtest.tab')); await s.settle(300);

  // ---- keys: after a click in a PlayTest frame the editor shortcuts (W = Move / Fit) step aside; a click elsewhere gives them back
  await s.ev(() => __studio.run('playtest.tab')); await ready('[data-fs=playtest-screen]'); await s.settle(300);
  await s.ev(() => { window.__keys = []; addEventListener('keydown', (e) => window.__keys.push(e.key)); });
  await page.locator('.topbar').first().click({ position: { x: 4, y: 4 } }); await page.keyboard.press('w'); await s.settle(100);
  ok(await s.ev(() => window.__keys.length) === 0, 'W outside the PlayTest frame is taken by an editor shortcut (it never reaches the page)');
  await page.locator('[data-fs=playtest-screen] canvas').first().click({ position: { x: 30, y: 30 } }); await page.keyboard.press('w'); await page.keyboard.press('a'); await s.settle(100);
  ok(await s.ev(() => window.__keys.join()) === 'w,a', 'after a click in the PlayTest frame W and A reach the game (the editor ignores them)');
  await page.keyboard.press('F5'); await s.settle(300);
  ok(await page.locator('[data-pt=popup]').count() === 1, 'F5 still opens the play popup from the frame');
  await page.keyboard.press('Escape'); await s.settle(300);
  await page.locator('.topbar').first().click({ position: { x: 4, y: 4 } }); await s.ev(() => { window.__keys.length = 0; }); await page.keyboard.press('w'); await s.settle(100);
  ok(await s.ev(() => window.__keys.length) === 0, 'a click outside gives the shortcuts back');

  const own = s.errors.filter((e) => /broken item/.test(e));   // the one the throwing item was meant to report
  ok(own.length === 1 && s.errors.length === 1, `no console errors besides the reported broken item (${s.errors.slice(0, 3).join(' | ')})`);
} finally { await s.close(); }

// ---- roles: the button, the commands and the panel are for every role
for (const role of ['ve', 'ua']) {
  const r = await openStudio({ file, level: '1', role });
  try {
    await r.settle(300);
    ok(await r.page.locator('[data-pt=topbar]').count() === 1, `role ${role}: top-bar button`);
    await r.page.locator('[data-pt=topbar]').click();
    await r.page.waitForSelector('[data-pt=popup]', { timeout: 10000 });
    ok(true, `role ${role}: popup opens`);
    ok(r.errors.length === 0, `role ${role}: no console errors (${r.errors.slice(0, 2).join(' | ')})`);
  } finally { await r.close(); }
}
console.log(`playtest_ui_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
