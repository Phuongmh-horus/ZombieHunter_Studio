// test_all: timeout=180 browser
import assert from 'node:assert/strict';
import { openStudio } from '../studio_test.mjs';

const s = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1440, h: 900, lang: 'en' });
const { page, ev } = s;
const activeRole = () => page.locator('[data-testid=role] [aria-checked=true]');
try {
  const name = page.locator('.lvname input');
  const original = await name.inputValue();
  await name.fill('Uncommitted draft');
  await name.press('Escape');
  assert.equal(await name.inputValue(), original);
  assert.equal(await ev(() => __studio.levelName), original);
  const undo = await ev(() => __studio.history.undoStack.length);
  await name.fill('A long project name to test the Studio header '.repeat(4));
  await name.press('Enter');
  assert.equal(await ev(() => __studio.history.undoStack.length), undo + 1);

  for (const lang of ['EN', 'VI']) {
    await page.locator('.topbar-lang').getByRole('button', { name: lang }).click();
    for (const width of [1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const header = await page.locator('.topbar').evaluate((e) => ({ w: e.clientWidth, content: e.scrollWidth }));
      assert.ok(header.content <= header.w + 1, `${lang} ${width}: ${JSON.stringify(header)}`);
    }
  }
  const exportButton = page.locator('.topbar [data-pb=topbar-export]');
  await exportButton.focus();
  await page.keyboard.press('Enter');
  const publish = page.locator('[data-pb=studio]');
  await publish.waitFor();
  const networkTab = publish.getByRole('tab').first();
  await networkTab.focus();
  await networkTab.press('End');
  assert.equal(await publish.getByRole('tab').last().getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Escape');
  await publish.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.matches('.topbar [data-pb=topbar-export]'));

  await page.locator('.topbar [data-tour=window]').click();
  const menu = page.locator('.menu');
  await menu.waitFor();
  await page.waitForFunction(() => document.activeElement?.closest('.menu'));
  await page.keyboard.press('End');
  assert.ok(await menu.locator('button:not([disabled])').last().evaluate((e) => e === document.activeElement));
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('.topbar [data-tour=window]').evaluate((e) => e === document.activeElement));

  await ev(() => __studio.run('scenario.open'));
  const tab = page.locator('.sc-tabs [aria-selected=true]');
  const oldTab = await tab.innerText();
  await tab.press('ArrowRight');
  assert.notEqual(await tab.innerText(), oldTab);
  const handle = page.locator('[data-zone-el=right] > [role=separator]');
  const oldSize = Number(await handle.getAttribute('aria-valuenow'));
  await handle.press('ArrowLeft');
  await page.waitForFunction((size) => Number(document.querySelector('[data-zone-el=right] > [role=separator]').getAttribute('aria-valuenow')) === size, oldSize + 16);

  await activeRole().press('ArrowRight');
  await page.waitForFunction(() => document.documentElement.dataset.role === 've');
  await ev(() => __layout.reveal('recorder'));
  assert.equal(await page.locator('[data-rc=panel] .rc-body').evaluate((e) => getComputedStyle(e).flexDirection), 'column');
  await activeRole().press('ArrowRight');
  await page.waitForFunction(() => document.documentElement.dataset.role === 'ua');
  await ev(() => __studio.openTemplate('2'));
  await exportButton.click();
  await publish.waitFor();
  await publish.locator('[data-net=generic]').click();
  await publish.getByRole('tab').last().click();

  let count = 0;
  page.on('download', () => count++);
  const download = page.waitForEvent('download');
  const single = publish.locator('[data-pb=export-now]');
  await single.evaluate((e) => { e.click(); __studio.run('publish.exportNow'); });
  await page.waitForFunction(() => document.querySelector('[data-pb=export-now]')?.getAttribute('aria-busy') === 'true');
  assert.equal(await single.isDisabled(), true);
  assert.equal(await publish.locator('[data-pb=export-all-btn]').isDisabled(), true);
  const file = await download;
  assert.match(file.suggestedFilename(), /\.html$/);
  assert.equal(await file.failure(), null);
  await page.waitForFunction(() => document.querySelector('[data-pb=export-now]')?.getAttribute('aria-busy') === 'false');
  assert.equal(count, 1);
  assert.deepEqual(s.errors, []);
  console.log('PASS: compact header in two languages, draft and focus behavior, tab and splitter keyboard controls, VE Recorder, UA single-export lock');
} finally {
  await s.close();
}
