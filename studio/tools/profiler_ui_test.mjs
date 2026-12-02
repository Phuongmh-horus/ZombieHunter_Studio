// Profiler module in the studio (docs/PROFILER.md section 5), mock game, modules publish + profiler: the card "Hiệu năng" of the Publish Export tab
// (slot publish.export.extras), the box "Gắn profiler" (data slot publish.export.options) -> an export is a profiling build (name _PROFILE, the add-on in
// the html), the box turns itself off after the export run, the reader of one report file, no console errors; and without the module no card.
//   node tools/profiler_ui_test.mjs [outPrefix=scratch/logs/profiler_ui]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/logs/profiler_ui';
const build = (file, modules) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  execFileSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--modules', modules, '--out', file, '--game', 'src/game-mock/index.js'], { stdio: 'inherit' });
};
const FILE = 'scratch/dev_mock_profiler.html', FILE_NO = 'scratch/dev_mock_noprofiler.html';
build(FILE, 'publish,profiler');
build(FILE_NO, 'publish');

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else { console.log('FAIL ' + m); process.exitCode = 1; } };
const fixture = path.resolve('tools/tests/fixtures/profiler_report.json');

{
  const s = await openStudio({ file: FILE, lang: 'vi', level: '1' });
  const { page } = s;
  try {
    await s.settle(500);
    ok(await s.ev(() => !!__studio.service('profiler')), 'the profiler service is registered');
    ok(await s.ev(() => __studio.registry.slotItems('publish.export.options').map((d) => d.id).join() === 'profiler.options' && __studio.registry.slots.get('profiler.card').owner === 'profiler'), 'the module registers its data slot and card slot, owned by "profiler"');
    await s.ev(() => { __studio.run('publish.open'); });
    await page.waitForSelector('.pb-studio', { timeout: 10000 });
    await page.locator('.pb-main .tab').nth(3).click(); await s.settle(300);
    ok(await page.locator('[data-pb=profiler]').count() === 1, 'the card "Hiệu năng" is in the Export tab');
    ok(await page.locator('[data-pb=profiler] h3').innerText().then((x) => /hiệu năng/i.test(x)), 'its title is in Vietnamese');
    ok(await page.locator('[data-pf=attach]').getAttribute('data-on') === '0', 'the box "Gắn profiler" is off by default');
    await s.shot(`${prefix}_1_off.png`);

    // an ordinary export: no add-on, no _PROFILE
    const dl = async () => {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('[data-pb=export-now]').click()]);
      const f = path.resolve(`${prefix}_dl.bin`); await d.saveAs(f);
      return { name: d.suggestedFilename(), text: fs.readFileSync(f, 'latin1') };
    };
    const plain = await dl();
    ok(!/_PROFILE/.test(plain.name) && !plain.text.includes('pl-prof') && !plain.text.includes('__plProf'), `box off: an ordinary export (${plain.name}), no add-on`);

    // box on: the next export is a profiling build
    await page.locator('[data-pf=attach] input[type=checkbox], [data-pf=attach] [role=checkbox], [data-pf=attach] label').first().click(); await s.settle(300);
    ok(await page.locator('[data-pf=attach]').getAttribute('data-on') === '1', 'ticking the box turns it on');
    ok(await s.ev(() => __studio.service('publish').options && true) && await s.ev(() => Object.keys(window.__studio.service('profiler').state).includes('attach') && __studio.service('profiler').state.attach === true), 'the module state says attach');
    ok(await page.locator('.pf-attach.on').count() === 1, 'the box shows its warning style');
    await s.shot(`${prefix}_2_on.png`);
    const prof = await dl();
    ok(/_PROFILE\.html$/.test(prof.name) && prof.text.includes('<script id="pl-prof">') && prof.text.includes('__plProf'), `box on: the export is a profiling build (${prof.name})`);
    await s.settle(400);
    ok(await page.locator('[data-pf=attach]').getAttribute('data-on') === '0', 'after the export run the box turned itself off');
    const after = await dl();
    ok(!/_PROFILE/.test(after.name) && !after.text.includes('pl-prof'), `the next export is an ordinary one again (${after.name})`);

    // the measured results follow the option (cache key)
    const keyOff = await s.ev(async () => { const p = __studio.service('publish'); const e = await p.measure('generic', { force: true }); return e.key; });
    await s.ev(() => __studio.service('profiler').setAttach(true));
    const keyOn = await s.ev(() => { const p = __studio.service('publish'); return p.measure('generic').then((e) => e.key); });
    ok(keyOff !== keyOn && /prof/.test(keyOn), `a measured result is keyed by the add-on option (${keyOff.slice(-12)} -> ${keyOn.slice(-18)})`);
    await s.ev(() => __studio.service('profiler').setAttach(false));

    // a report file
    ok(await page.locator('[data-pf=report]').count() === 0, 'no report shown before a file is opened');
    await page.setInputFiles('[data-pf=file] input', path.resolve('package.json'));
    await s.settle(300);
    ok(await page.locator('[data-pf=filebad]').count() === 1 && await page.locator('[data-pf=report]').count() === 0, 'a file that is not a report: a message, no report');
    await page.setInputFiles('[data-pf=file] input', fixture);
    await s.settle(500);
    ok(await page.locator('[data-pf=report]').count() === 1 && await page.locator('[data-pf=filebad]').count() === 0, 'a real report file: the report is shown');
    ok(await page.locator('[data-pf=device] b').innerText().then((x) => x.length > 2), 'the device line');
    ok(await page.locator('[data-pf=boot] i').count() >= 6 && await page.locator('[data-pf=frames] .pf-stat').count() >= 5 && await page.locator('[data-pf=memory] .pf-stat').count() >= 3, 'boot bar, frame stats and memory stats are drawn');
    ok(await page.locator('[data-pf=chart]').evaluate((cv) => { const g = cv.getContext('2d'); const d = g.getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; }), 'the frame chart has pixels');
    ok(await page.locator('.pf-g[data-grade]').count() >= 5 && await page.locator('[data-pf=issues] li').count() >= 1, 'grades and the issue list');
    ok(await page.locator('[data-pf=source]').innerText().then((x) => /profiler_report\.json/.test(x)), 'the source line names the file');
    await s.shot(`${prefix}_3_report.png`);
    await page.locator('[data-pf=clear]').click(); await s.settle(200);
    ok(await page.locator('[data-pf=report]').count() === 0, 'the close button removes the report');

    // the role: the card is a technical one, for the Dev role only
    await page.keyboard.press('Escape'); await page.waitForSelector('.pb-studio', { state: 'detached', timeout: 5000 });
    await page.click('[data-role-opt="ua"]'); await s.settle(300);
    await s.ev(() => { __studio.run('publish.open'); });
    await page.waitForSelector('.pb-studio', { timeout: 10000 });
    await page.locator('.pb-main .tab').nth(3).click(); await s.settle(300);
    ok(await page.locator('[data-pb=export-now]').count() === 1 && await page.locator('[data-pb=profiler]').count() === 0, 'UA: the Export tab has no profiler card, the export button stays');
    ok(await s.ev(() => JSON.stringify(__studio.registry.slots.get('profiler.card').roles) === '["dev"]' && __studio.service('profiler').state.attach === false), 'the card slot item is for the Dev role; the box is off');
    await page.keyboard.press('Escape'); await page.waitForSelector('.pb-studio', { state: 'detached', timeout: 5000 });
    await page.click('[data-role-opt="dev"]'); await s.settle(300);

    // language
    await s.ev(() => __studio.setLang && __studio.setLang('en'));
    await s.settle(300);
    ok(await s.ev(() => __studio.service('profiler') && true), 'still running after a language switch');
    ok(s.errors.length === 0, 'no console errors' + (s.errors.length ? ': ' + s.errors.slice(0, 3).join(' | ') : ''));
  } finally { await s.close(); }
}
{
  // without the module: no card, an export is as before
  const s = await openStudio({ file: FILE_NO, lang: 'vi', level: '1' });
  try {
    await s.settle(500);
    await s.ev(() => { __studio.run('publish.open'); });
    await s.page.waitForSelector('.pb-studio', { timeout: 10000 });
    await s.page.locator('.pb-main .tab').nth(3).click(); await s.settle(300);
    ok(!(await s.ev(() => !!__studio.service('profiler'))) && await s.page.locator('[data-pb=profiler]').count() === 0, 'module left out of the build: no service, no card');
    ok(s.errors.length === 0, 'no console errors without the module');
  } finally { await s.close(); }
}
console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} profiler ui checks`);
process.exit(n === all ? 0 : 1);
