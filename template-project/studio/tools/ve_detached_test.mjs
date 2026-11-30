// Regression: a detached PlayTest frame uses its own document for the VE hand.
// Uses the real mock-game studio and the shell's detach/dock buttons, with native pointer input.
//   CHROME_CHANNEL=msedge node tools/ve_detached_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/ve_detached';
const file = 'scratch/dev_mock_ve_detached.html';
fs.mkdirSync('scratch', { recursive: true });
const build = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', file, '--game', 'src/game-mock/index.js'], { encoding: 'utf8' });
if (build.status !== 0) throw new Error(`mock build failed\n${build.stdout}\n${build.stderr}`);

let passed = 0, total = 0;
const check = (condition, message) => {
  total++;
  if (condition) passed++;
  console.log(`${condition ? 'ok  ' : 'FAIL'} ${message}`);
};
const ready = async (page) => {
  await page.waitForSelector('[data-fs=playtest-screen] canvas', { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.pt-loading'));
};
const hand = (page) => page.evaluate(() => {
  const img = document.querySelector('.ve-hand');
  return img ? {
    count: document.querySelectorAll('.ve-hand').length,
    display: getComputedStyle(img).display,
    x: parseFloat(img.style.left), y: parseFloat(img.style.top),
    transform: img.style.transform, width: img.style.width, src: img.getAttribute('src'),
  } : { count: 0, display: 'absent' };
});
const moveInside = async (page) => {
  const b = await page.locator('[data-fs=playtest-screen]').boundingBox();
  const point = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(100);
  return point;
};
const errors = [];
const s = await openStudio({ file, level: '1', role: 've', lang: 'en', init: () => {
  // Seed supported preferences, including distinct normal/pressed images and pivots.
  const img = (fill) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="${fill}"/></svg>`);
  localStorage.setItem('zombie_hunter.ve.v1', JSON.stringify({
    hideUi: false, hand: { on: false, size: 96, normal: img('blue'), clicked: img('red'), pn: [0.2, 0.1], pc: [0.5, 0.6] }, cam: {},
  }));
} });

const toggle = () => s.page.locator('[data-ve=hand] .toggle').first().click();
const detach = async () => {
  const pending = s.page.waitForEvent('popup');
  const panel = s.page.locator('[data-panel=playtest]').first();
  const dock = panel.locator('xpath=ancestor::section[@data-zone-el]');
  if (await dock.count()) await dock.locator('.dz-acts [data-tip^="Open in its own window"]').click();
  else await s.page.locator('[data-float=playtest] [data-tip^="Open in its own window"]').click();
  const popup = await pending;
  popup.on('pageerror', e => errors.push(`popup ${e.stack || e.message}`));
  popup.on('console', m => { if (m.type() === 'error') errors.push(`popup ${m.text()}`); });
  await ready(popup);
  return popup;
};
try {
  await s.ev(() => __studio.run('module.videoeditor.open'));
  await s.ev(() => __studio.run('playtest.tab'));
  await ready(s.page);
  await s.settle(200);

  // Attach first, then enable Hand in the main window.
  let popup = await detach();
  await toggle();
  const p = await moveInside(popup);
  let h = await hand(popup);
  check(h.count === 1 && h.display === 'block', `Hand enabled after detach appears once in popup (${JSON.stringify(h)})`);
  check(Math.abs(h.x - p.x) < 1.5 && Math.abs(h.y - p.y) < 1.5, 'popup Hand follows popup client coordinates');
  check(h.width === '96px' && /translate\(-20%, -10%\)/.test(h.transform || ''), 'popup Hand uses configured size and normal pivot');
  const normalSrc = h.src;
  // Focus a real toolbar control first: its blur when the canvas is clicked is not a window blur.
  await popup.locator('[data-pt=mute]').click();
  await moveInside(popup);
  await popup.mouse.down();
  h = await hand(popup);
  check(h.src && h.src !== normalSrc && /translate\(-50%, -60%\)/.test(h.transform), 'pressed image and pivot are used in popup');
  await popup.mouse.up();
  check((await hand(popup)).src === normalSrc && (await hand(popup)).display === 'block', 'pointerup restores normal Hand');

  // Settings edits in the opener propagate to the already-open popup.
  const sizeInput = s.page.locator('[data-ve=hand] .num input').first();
  await sizeInput.fill('132'); await sizeInput.press('Enter');
  await s.settle(150);
  check((await hand(popup)).width === '132px', 'size edit in opener immediately updates popup');
  await s.page.locator('[data-ve=panel] .toggle').first().click();
  await s.settle(100);
  check(await popup.evaluate(() => document.body.classList.contains('ve-hideui')), 'Hide UI state updates the popup document');
  await s.page.locator('[data-ve=panel] .toggle').first().click();

  await popup.mouse.move(2, 2);
  check((await hand(popup)).display === 'none', 'leaving the frame hides popup Hand');
  await moveInside(popup);
  await popup.mouse.down();
  await popup.evaluate(() => window.dispatchEvent(new Event('blur')));
  check((await hand(popup)).display === 'none', 'window blur hides Hand and cancels pressed state');
  await popup.mouse.up();
  await moveInside(popup);
  h = await hand(popup);
  check(h.count === 1 && h.display === 'block' && h.src === normalSrc, 'returning after blur uses normal image');

  await s.page.locator('[data-role-opt=dev]').click();
  await s.settle(200);
  check(!popup.isClosed() && (await hand(popup)).display === 'none', 'switching to Dev hides Hand in existing popup');
  await s.page.locator('[data-role-opt=ve]').click();
  await s.settle(200); await moveInside(popup);
  check((await hand(popup)).display === 'block', 'switching back to VE restores Hand in existing popup');
  await toggle();
  check((await hand(popup)).display === 'none', 'Hand off in opener hides popup Hand');

  // Dock back, enable before detach, and reopen: no duplicate cursor survives.
  await Promise.all([
    popup.waitForEvent('close'),
    popup.locator('.xw > header [data-tip="Dock back into the layout"]').click(),
  ]);
  await ready(s.page); await s.settle(150);
  await toggle();
  await moveInside(s.page);
  check((await hand(s.page)).count === 1 && (await hand(s.page)).display === 'block', 'docked PlayTest still has one functioning main-window Hand');
  popup = await detach();
  await moveInside(popup);
  h = await hand(popup);
  check(h.count === 1 && h.display === 'block' && h.width === '132px', 'Hand enabled before detach appears once after reopening');
  await popup.screenshot({ path: `${prefix}.png` });
  await popup.close();
  await ready(s.page); await s.settle(150);
  await moveInside(s.page);
  check((await hand(s.page)).count === 1 && (await hand(s.page)).display === 'block', 'closing the popup restores main-frame Hand without duplicates');
  check(s.errors.length === 0 && errors.length === 0, `no console/page errors (${JSON.stringify([...s.errors, ...errors])})`);
} finally {
  fs.mkdirSync(prefix.replace(/[\\/][^\\/]+$/, '') || '.', { recursive: true });
  fs.writeFileSync(`${prefix}.json`, JSON.stringify({ passed, total, errors: [...s.errors, ...errors] }, null, 2));
  await s.close();
}
console.log(`ve_detached_test ${passed}/${total}`);
process.exitCode = passed === total ? 0 : 1;
