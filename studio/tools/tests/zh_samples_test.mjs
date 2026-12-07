// test_all: timeout=180 browser
// Shipped sample scenarios (Kịch bản › Thư viện, "Màn chơi" dialog): each card shows its map picture, a sample can take the user's changes ("Lưu thay đổi vào mẫu")
// and then OPENS with them everywhere until "Khôi phục mẫu gốc", the original file is never written.   node tools/tests/zh_samples_test.mjs [dist/server or dev.html url|file]
import assert from 'node:assert/strict';
import { openStudio } from '../studio_test.mjs';

const s = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1440, h: 900, lang: 'vi', level: '2' });
const { page, ev } = s;
let n = 0;
const ok = (m) => { n++; console.log('ok   ' + m); };
try {
  await ev(() => __studio.run('scenario.open'));
  await page.getByRole('tab', { name: /^(Thư viện|Library)$/ }).click();
  await page.waitForSelector('[data-sc=preset][data-sample]');
  const cards = await page.locator('[data-sc=preset][data-sample]').count();
  assert.ok(cards >= 2, `${cards} sample cards`);
  // the one-file build has no map catalog (only the server build, npm run studio, holds all maps and their pictures): the picture checks run where the catalog exists
  const hasCatalog = await ev(() => __studio.assets.bank.has('gameplay/maps/catalog.json'));
  if (hasCatalog) {
    // the one-file build holds the wwz02 map only; the server build (npm run studio) holds all maps: a card shows the picture of its map when the bank has it
    const expected = await ev(async () => { let k = 0; for (const tp of __studio.assets.templates()) { const d = await __studio.assets.templateJson(tp.id); if (__studio.assets.bank.has(`gameplay/maps/thumbs/${d.map || 'wwz02'}.webp`)) k++; } return k; });
    assert.ok(expected >= 1, 'at least one sample sits on a map with a picture');
    await page.waitForFunction((k) => document.querySelectorAll('[data-sc=preset][data-sample] [data-sc=preset-map] img').length >= k, expected, { timeout: 20000 });
    const withPic = await page.locator('[data-sc=preset][data-sample] [data-sc=preset-map] img').count();
    assert.equal(withPic, expected, 'every sample card on a map with a picture shows it');
    ok(`${cards} sample cards, ${withPic} with their map picture`);

    // the level browser card: the picture is drawn into the thumbnail
    const pix = await ev(async () => {
      const A = __studio.adapter, lv = await __studio.assets.templateJson('1'), plain = { ...lv, map: 'nope' };
      await new Promise((r) => setTimeout(r, 800));
      const px = (cv) => { const g = cv.getContext('2d'), d = g.getImageData(0, 0, cv.width, Math.floor(cv.height * 0.3)).data; let r = 0, gr = 0, b = 0, c = 0, lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; c++; const l = (d[i] + d[i + 1] + d[i + 2]) / 3; lo = Math.min(lo, l); hi = Math.max(hi, l); } return { mean: [r / c, gr / c, b / c].map((v) => Math.round(v)), spread: Math.round(hi - lo) }; };
      return { pic: px(A.thumbnail(lv, 240, 320)), plain: px(A.thumbnail(plain, 240, 320)) };
    });
    assert.ok(pix.pic.spread > pix.plain.spread + 15, `the card thumbnail carries the map picture (${JSON.stringify(pix)})`);
    ok('level browser thumbnail draws the map picture');

  }
  else console.log('     (no map catalog in this build: picture checks skipped; run against the server build to include them)');

  // apply a sample, change it, save the change into the sample
  const id = await page.locator('[data-sc=preset][data-sample]').nth(1).getAttribute('data-sample');
  const before = await ev((i) => __studio.assets.templateJson(i).then((d) => d.objective), id);
  await page.locator(`[data-sc=preset][data-sample="${id}"]`).getByRole('button', { name: /^(Áp dụng|Apply)$/ }).click(); await s.settle(600);
  assert.equal(await ev(() => __studio.level.presetSource && __studio.level.presetSource.id), `sample:${id}`, 'the open scenario remembers the sample it came from');
  await page.waitForSelector('[data-sc=preset-source]');
  assert.equal(await page.locator('[data-sc=source-save]').count(), 0, 'unchanged: nothing to save');
  await ev(() => __studio.patch('level', 'objective', 'SAVED INTO SAMPLE', { label: 'test' })); await s.settle(300);
  await page.locator('[data-sc=source-save]').click(); await s.settle(500);
  assert.equal(await page.locator(`[data-sc=preset][data-sample="${id}"] [data-sc=sample-edited]`).count(), 1, 'the card says it was edited');
  assert.equal(await ev((i) => __studio.assets.templateJson(i).then((d) => d.objective), id), 'SAVED INTO SAMPLE', 'the sample now opens with the change');
  assert.equal(await page.locator('[data-sc=source-save]').count(), 0, 'and the bar is clean again');
  ok('changes saved into the sample, which now opens with them');

  // opening the sample (the "Màn chơi" path) uses the saved version; identity keys stay the sample's
  await ev((i) => __studio.openTemplate(i), id); await s.settle(600);
  assert.equal(await ev(() => __studio.level.objective), 'SAVED INTO SAMPLE', 'openTemplate gives the saved version');
  assert.equal(await ev((i) => __studio.level.StageId === +i, id), true, 'StageId is still the sample\'s');
  ok('openTemplate returns the saved sample');

  // overwrite a sample with the OPEN scenario, whatever it came from (a saved project / another sample)
  await ev(() => __studio.patch('level', 'objective', 'OVERWRITTEN FROM OPEN', { label: 'test' })); await s.settle(300);
  await ev(() => __studio.run('scenario.open'));
  await page.getByRole('tab', { name: /^(Thư viện|Library)$/ }).click();
  const targetName = await ev((i) => __studio.assets.templateJson(i).then((doc) => doc.DraftName || doc.name), id);
  await page.locator('.topbar button').filter({ visible: true }).and(page.locator('[data-tip="Dự án"], [data-tip="Project"]')).click();
  await page.locator('.menu').getByText(/Ghi đè mẫu bằng kịch bản đang mở|Overwrite the sample with the open scenario/).click();
  await page.locator('.menu').getByText(targetName, { exact: true }).click();
  await page.getByRole('button', { name: /^(Ghi đè|Overwrite)( |$)/ }).last().click(); await s.settle(500);
  assert.equal(await ev((i) => __studio.assets.templateJson(i).then((d) => d.objective), id), 'OVERWRITTEN FROM OPEN', 'the sample now opens with the open scenario');
  ok('"Ghi đè mẫu bằng kịch bản đang mở" overwrites the sample');

  // restore the original
  await ev(() => __studio.run('scenario.open'));
  await page.getByRole('tab', { name: /^(Thư viện|Library)$/ }).click();
  await page.locator(`[data-sc=preset][data-sample="${id}"] [data-sc=preset-more]`).click();
  await page.getByText(/Khôi phục mẫu gốc|Restore the original sample/).first().click();
  await page.getByRole('button', { name: /Khôi phục mẫu gốc|Restore the original sample/ }).last().click(); await s.settle(500);
  assert.equal(await ev((i) => __studio.assets.templateJson(i).then((d) => d.objective), id), before, 'the original is back');
  assert.equal(await page.locator(`[data-sc=preset][data-sample="${id}"] [data-sc=sample-edited]`).count(), 0, 'no "edited" badge');
  ok('"Khôi phục mẫu gốc" brings the original back');
  assert.deepEqual(s.errors, [], 'no console errors: ' + JSON.stringify(s.errors).slice(0, 300));
  console.log(`PASS ${n} groups`);
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e)); await s.shot('scratch/logs/samples_fail.png').catch(() => {}); process.exitCode = 1;
} finally { await s.close(); }
