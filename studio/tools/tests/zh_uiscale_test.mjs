// test_all: timeout=120 browser
// Text size of the dock panels and width of the label column ("Cỡ chữ và cột nhãn", top bar): the sliders write two CSS variables, the panel hosts zoom (viewport / top bar do not),
// the label column follows, the choice survives a reload, "Về mặc định" restores it.   node tools/tests/zh_uiscale_test.mjs [dist/dev.html]
import assert from 'node:assert/strict';
import { openStudio } from '../studio_test.mjs';

const file = process.argv[2] || 'dist/dev.html';
const s = await openStudio({ file, w: 1440, h: 900, lang: 'vi', level: '2' });
const { page, ev } = s;
let n = 0;
const ok = (m) => { n++; console.log('ok   ' + m); };
const probe = () => ev(() => {
  const q = (sel) => document.querySelector(sel), cs = (e) => (e ? getComputedStyle(e) : null);
  const lbl = q('.dz-right .field > .lbl');
  return { zoom: cs(q('.dz-right .panel-host')).zoom, vzoom: cs(q('.area.view')).zoom, topZoom: cs(q('.topbar')).zoom, lblW: lbl ? Math.round(lbl.getBoundingClientRect().width / (+cs(q('.dz-right .panel-host')).zoom || 1)) : null,
    host: q('.dz-right .panel-host').getBoundingClientRect().height, body: q('.dz-right > .dock-body').getBoundingClientRect().height, root: document.documentElement.style.getPropertyValue('--zh-ui-zoom') };
});
try {
  await ev(() => { localStorage.removeItem('zombie_hunter.uiScale.v1'); __studio.setUi({ inspectorOpen: true, inspectorTab: 'scenario' }); });
  await page.reload(); await page.waitForFunction(() => window.__studio && window.__studio.ready); await ev(() => __studio.openTemplate('2'));
  await ev(() => __studio.setUi({ inspectorOpen: true, inspectorTab: 'scenario' })); await s.settle(800);
  const base = await probe();
  assert.equal(base.zoom, '1', 'default zoom 1');
  await page.locator('[data-zh=ui-scale-btn]').click();
  await page.waitForSelector('[data-zh=ui-scale]');
  // the text-size slider shows a percentage (keyboard: 6 x ArrowRight = +0.30), the label column slider has a number input
  const track = page.locator('[data-zh=ui-scale] .slider .track').first();
  await track.focus(); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await s.settle(200);
  const lbl = page.locator('[data-zh=ui-scale] .slider input').first();
  await lbl.fill('160'); await lbl.press('Enter'); await s.settle(300);
  await page.keyboard.press('Escape'); await s.settle(500);
  const big = await probe();
  assert.equal(big.root, '1.3', 'the CSS variable is 1.3');
  assert.equal(big.zoom, '1.3', 'panel hosts zoom 1.3');
  assert.equal(big.vzoom, '1', 'the viewport is not zoomed'); assert.equal(big.topZoom, '1', 'the top bar is not zoomed');
  assert.ok(Math.abs(big.host - big.body) <= 2, `the zoomed panel still fills its dock (${big.host} vs ${big.body})`);
  assert.ok(Math.abs(big.lblW - 160) <= 2, `label column 160 px (${big.lblW})`);
  ok('text size 130 % and label column 160 px applied, dock keeps its size');
  console.log('     stored:', await ev(() => [localStorage.getItem('zombie_hunter.uiScale.v1'), !!document.getElementById('zh-ui-scale'), document.documentElement.style.cssText, performance.now() | 0].join(' ; ')));
  await s.settle(5500);   // Chrome commits localStorage to disk about 5 s after a write; let the browser commit its localStorage before the page goes away (a reload right after a write can lose it on file:// pages)
  { const u = page.url(); await page.goto('about:blank'); await s.settle(500); await page.goto(u); }   // leaving the page flushes localStorage to disk (a plain reload can lose a fresh write on file:// pages)
   await page.waitForFunction(() => window.__studio && window.__studio.ready); await ev(() => __studio.openTemplate('2'));
  await ev(() => __studio.setUi({ inspectorOpen: true, inspectorTab: 'scenario' })); await s.settle(800);
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--zh-ui-zoom') === '1.3', null, { timeout: 5000 }).catch(() => {});
  const dbg = await ev(() => JSON.stringify({ ls: localStorage.getItem('zombie_hunter.uiScale.v1'), keys: Object.keys(localStorage), css: document.documentElement.style.cssText }));
  assert.equal((await probe()).zoom, '1.3', 'survives a reload ' + dbg);
  ok('kept across a reload');
  await page.locator('[data-zh=ui-scale-btn]').click(); await page.waitForSelector('[data-zh=ui-scale]');
  await page.locator('[data-zh=ui-scale-reset]').click(); await s.settle(300); await page.keyboard.press('Escape'); await s.settle(300);
  const back = await probe();
  assert.equal(back.zoom, '1', 'reset: zoom 1'); assert.ok(Math.abs(back.lblW - 104) <= 2, 'reset: label column 104');
  ok('"Về mặc định" restores 100 % / 104 px');
  assert.deepEqual(s.errors, [], 'no console errors: ' + JSON.stringify(s.errors).slice(0, 300));
  console.log(`PASS ${n} groups`);
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e)); await s.shot('scratch/logs/uiscale_fail.png').catch(() => {}); process.exitCode = 1;
} finally { await s.close(); }
