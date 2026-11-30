// test_all: timeout=180 browser
// A panel in its own OS window (docs/LAYOUT.md, "Own window"): the Detach button opens a popup that holds the panel with the studio CSS, the main window
// stops drawing it, the popup's dock-back button (and closing it) docks it again at its default dock, layout.close takes the popup with it, and a tab
// dragged out of the page opens one too. Headless Chromium, mock game.
//   node tools/window_ui_test.mjs
import { execFileSync } from 'node:child_process';
import { openStudio } from './studio_test.mjs';

const FILE = 'scratch/dev_mock_window.html';
execFileSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', FILE, '--game', 'src/game-mock/index.js'], { stdio: 'inherit' });

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else { console.log('FAIL ' + m); process.exitCode = 1; } };
const s = await openStudio({ file: FILE, w: 1440, h: 810, lang: 'vi', level: '1', uimode: 'expert' });
const { page } = s;
const ID = 'publish';
const where = () => s.ev((id) => { const l = window.__layout.get(); const z = ['left', 'right', 'top', 'bottom'].find((k) => l.zones[k].tabs.includes(id)); return { zone: z || null, float: l.floats.some((f) => f.id === id) }; }, ID);
const popupOf = async (act) => { const [p] = await Promise.all([page.context().waitForEvent('page', { timeout: 8000 }), act()]); await p.waitForLoadState('domcontentloaded'); await s.settle(400); return p; };
try {
  await page.evaluate((id) => window.__layout.reveal(id), ID); await s.settle(300);
  ok((await where()).zone === 'bottom', 'start: Publish is a tab of the bottom band');

  // ---- 1. the Detach button
  const pop = await popupOf(() => page.click('[data-zone-el="bottom"] .dz-acts [data-tip^="Mở trong cửa sổ riêng"]'));
  ok(await pop.locator(`.xw [data-panel="${ID}"]`).count() === 1 && (await pop.locator('.xw .panel-host').innerText()).length > 20, 'detach: the popup holds the panel with its content');
  ok(await pop.evaluate(() => document.querySelectorAll('style, link[rel=stylesheet]').length > 0 && getComputedStyle(document.querySelector('.xw')).display === 'flex'), 'detach: the studio CSS is applied in the popup');
  let w = await where();
  ok(w.float && !w.zone, 'detach: the layout keeps the panel as a float (the fallback after a reload)');
  ok(await page.locator(`.fw[data-float="${ID}"]`).count() === 0 && await page.locator(`[data-zone-el="bottom"] [data-panel="${ID}"]`).count() === 0, 'detach: the main window no longer draws it');

  // ---- 1b. styles and fonts are shared by every window: a game adds its CSS to the document it runs in, a copy of the game's picture may live in another one
  await page.evaluate(() => { const st = document.createElement('style'); st.id = 'probe-main'; st.textContent = '.probe-a{color:rgb(1,2,3)}'; document.head.appendChild(st); });
  await pop.evaluate(() => { const st = document.createElement('style'); st.id = 'probe-pop'; st.textContent = '.probe-b{color:rgb(4,5,6)}'; document.head.appendChild(st); });
  await s.settle(400);
  const sheetHas = (pg, txt) => pg.evaluate((q) => [...document.head.querySelectorAll('style')].some((x) => x.textContent.includes(q)), txt);
  ok(await sheetHas(pop, 'probe-a') && await sheetHas(page, 'probe-b'), 'a <style> added in the main window reaches the popup, one added in the popup reaches the main window');
  await page.evaluate(() => { document.getElementById('probe-main').textContent = '.probe-a{color:rgb(7,8,9)}'; });
  await s.settle(400);
  ok(await pop.evaluate(() => [...document.head.querySelectorAll('style')].some((x) => x.textContent.includes('rgb(7,8,9)')) && ![...document.head.querySelectorAll('style')].some((x) => x.textContent.includes('rgb(1,2,3)'))), 'an edited <style> is rewritten in its copies');
  await page.evaluate(() => document.getElementById('probe-main').remove()); await s.settle(400);
  ok(!(await sheetHas(pop, 'probe-a')) && await pop.evaluate(() => document.head.querySelectorAll('[data-sync-key]').length) > 0, 'a removed <style> goes from its copies; the others stay (no copy of a copy)');

  // ---- 2. dock back from the popup
  await pop.click('.xw .fw-head .iconbtn'); await s.settle(500);
  w = await where();
  ok(pop.isClosed() && w.zone === 'bottom' && !w.float, 'dock back: the popup closes and the panel is a bottom tab again');

  // ---- 3. closing the popup with the window X is the same
  const pop2 = await popupOf(() => page.click('[data-zone-el="bottom"] .dz-acts [data-tip^="Mở trong cửa sổ riêng"]'));
  await pop2.close(); await s.settle(500);
  w = await where();
  ok(w.zone === 'bottom' && !w.float, 'close: closing the popup window docks the panel back');

  // ---- 4. layout.close takes the popup with it
  const pop3 = await popupOf(() => page.click('[data-zone-el="bottom"] .dz-acts [data-tip^="Mở trong cửa sổ riêng"]'));
  await s.ev((id) => window.__layout.close(id), ID); await s.settle(500);
  w = await where();
  ok(pop3.isClosed() && !w.zone && !w.float, 'layout.close: the popup is closed with the panel');
  await s.ev((id) => window.__layout.reveal(id), ID); await s.settle(300);

  // ---- 5. a tab dragged out of the page
  const tab = await page.locator(`.dz-bottom [data-tab="${ID}"]`).evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const pop4 = await popupOf(async () => {
    await page.mouse.move(tab.x, tab.y); await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(tab.x, tab.y - ((tab.y + 30) * i) / 12);
    await page.mouse.up();
  });
  ok(await pop4.locator(`.xw [data-panel="${ID}"]`).count() === 1, 'drag out: a tab released outside the page opens its own window');
  await pop4.close(); await s.settle(400);
  ok(s.errors.length === 0, 'no console errors' + (s.errors.length ? ': ' + s.errors.slice(0, 3).join(' | ') : ''));
} finally { await s.close(); }
console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} window ui checks`);
process.exit(n === all ? 0 : 1);
