// test_all: timeout=300 browser
// The offline delivery build: fresh onboarding, workspace controls and data across switches.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from '../browser.mjs';

const file = pathToFileURL(path.resolve(process.argv[2] || 'dist/dev.html')).href;
const out = process.argv[3];
if (out) await mkdir(out, { recursive: true });
const roles = {
  dev: { label: 'PLA', panels: ['scenario', 'scenario.map', 'properties', 'publish', 'optimize', 'assets', 'ctatrack', 'videoeditor', 'recorder', 'modellab', 'autotest', 'playtest'] },
  ua: { label: 'UA', panels: ['publish', 'optimize', 'assets', 'ctatrack', 'playtest'] },
  ve: { label: 'VE', panels: ['videoeditor', 'recorder', 'playtest'] },
};
const actions = {
  'scenario.open': ['dev'], 'generate.open': ['dev'], 'uiedit.open': ['dev'], 'autotest.open': ['dev'],
  'publish.open': ['dev', 'ua'], 'publish.exportNow': ['dev', 'ua'], 'module.optimize.open': ['dev', 'ua'],
  've.record': ['dev', 've'], 'recorder.open': ['dev', 've'], 'scene.tool.move': ['dev', 've'],
  'scene.hier': ['dev'], 'playtest.toggle': ['dev', 'ua', 've'], 'tour.start': ['dev', 'ua', 've'],
};
const buttons = {
  '[data-lb=new]': actions['generate.open'],
  '[data-ue=topbar]': ['dev'],
  '[data-pb=topbar-export]': actions['publish.open'],
  '[data-ve=record]': actions['ve.record'],
  '[data-pt=topbar]': actions['playtest.toggle'],
};
const panelIds = [...new Set(Object.values(roles).flatMap(({ panels }) => panels))];

async function enter(page, id) {
  const selected = page.getByRole('radio', { name: roles[id].label, exact: true });
  await selected.click();
  await page.waitForFunction((r) => document.documentElement.dataset.role === r, id);
}

async function checkWorkspace(page, id) {
  const visible = await page.evaluate((ids) => ids.filter((p) => !__layout.hiddenByMode(p)), panelIds);
  assert.deepEqual(visible.sort(), [...roles[id].panels].sort(), roles[id].label);
  for (const [selector, visibleTo] of Object.entries(buttons)) {
    assert.equal(await page.locator('.topbar ' + selector).count(), Number(visibleTo.includes(id)), selector);
  }
  assert.equal(await page.locator('[data-sc=hier-split]').count(), Number(id === 'dev'));
  await page.keyboard.press('Control+k');
  const search = page.locator('.cp input');
  await search.waitFor();
  for (const [command, visibleTo] of Object.entries(actions)) {
    await search.fill(command);
    assert.equal(await page.locator(`[data-command="${command}"]`).count(), Number(visibleTo.includes(id)), command);
  }
  await page.keyboard.press('Escape');
}

const browser = await launch();
try {
  for (const [id, { label }] of Object.entries(roles)) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(60_000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    await page.goto(file);
    const picker = page.getByTestId('role-picker');
    await page.waitForFunction(() => window.__studio?.ready, null, { timeout: 60_000 });
    await picker.waitFor();
    assert.equal(await page.getByTestId('tour').count(), 0);
    if (out && id === 'dev') await page.screenshot({ path: path.join(out, '01-chon-vai-tro.png') });
    await picker.locator(`[data-role-pick="${id}"]`).click();
    const card = page.getByTestId('tour-card');
    await card.waitFor();
    assert.match(await card.locator('b').innerText(), new RegExp(label));
    if (out) await page.screenshot({ path: path.join(out, `tour-${label.toLowerCase()}.png`) });
    const targets = [];
    while (await card.count()) {
      targets.push(await card.getAttribute('data-target'));
      await page.getByTestId('tour-next').click();
    }
    assert.equal(targets.includes('pub-export'), id === 'ua');
    assert.equal(targets.includes('ve-record'), id === 've');
    assert.equal(targets.includes('view'), id === 'dev');
    await checkWorkspace(page, id);
    if (id !== 'dev') {
      await page.keyboard.press('Control+Shift+U');
      assert.equal(await page.locator('[data-ue=stage]').count(), 0, 'hidden UI Editor shortcut');
    }
    if (out) {
      const command = { dev: 'scenario.open', ua: 'module.optimize.open', ve: 'module.videoeditor.open' }[id];
      await page.evaluate((c) => __studio.run(c), command);
      const panel = { dev: 'scenario', ua: 'optimize', ve: 'videoeditor' }[id];
      await page.locator(`[data-panel="${panel}"]`).first().waitFor();
      await page.screenshot({ path: path.join(out, `vai-tro-${label.toLowerCase()}.png`) });
    }
    if (id === 'dev') {
      await page.evaluate(async () => {
        await __studio.openTemplate('2');
        __studio.patch('level', 'DraftName', 'Role round-trip');
        __studio.patch('settings', 'background', 0x123456);
        __studio.patch('ad', 'title', 'UA title retained');
        await __studio.run('app.save');
      });
      const snapshot = () => page.evaluate(() => JSON.stringify({ level: __studio.level, settings: __studio.settings, ad: __studio.ad, id: __studio.project.id }));
      const before = await snapshot();
      for (const role of ['ua', 've', 'dev']) {
        await enter(page, role);
        assert.equal(await snapshot(), before);
      }
      await page.reload();
      await page.waitForFunction(() => window.__studio?.ready);
      assert.equal(await snapshot(), before, 'reload restores level, settings and ad of the same project');
      assert.equal(await page.locator('html').getAttribute('data-role'), 'dev');
      assert.equal(await picker.count(), 0);
      assert.equal(await page.getByTestId('tour').count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${label}: picker, role tour, panels, buttons, command palette${id === 'dev' ? ', role switches and project reload' : ''}`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
