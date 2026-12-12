// test_all: timeout=180 browser
// Tour module ("?" tutorial, docs/TOUR.md) in the real studio, headless Chromium, mock game, all modules: the data-tour targets of the shell, the "?" button and the
// tour.start command, steps from the registry (a step whose target is missing is skipped), the role decides the step set (a role switch changes it), Back / Next / Esc / Skip,
// the spotlight on the target, and the first-run tour: once after the first-visit role picker, once at start when a role is stored, never again after it was closed.
//   node tools/tour_ui_test.mjs [outDir=scratch/logs/tour_ui]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openStudio } from './studio_test.mjs';

const out = process.argv[2] || 'scratch/logs/tour_ui';
fs.mkdirSync(path.dirname(out), { recursive: true });
const FILE = 'scratch/dev_mock_tour.html';
execFileSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', FILE, '--game', 'src/game-mock/index.js'], { stdio: 'inherit' });

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else { console.log('FAIL ' + m); process.exitCode = 1; } };
const AUTO = () => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true }); };   // a real visitor: automated browsers are not toured
const KEY = 'zombie_hunter.tour.v1';

// ------------------------------------------------------------------------------------------------------------------------ manual tour (the harness is an automated browser)
{
  const s = await openStudio({ file: FILE, w: 1440, h: 810, lang: 'en', level: '1' });
  const { page } = s;
  const count = (sel) => page.locator(sel).count();
  try {
    await s.settle(1800);
    ok(await count('[data-testid=tour]') === 0 && await s.ev((k) => localStorage.getItem(k), KEY) === null, 'an automated browser is not toured on its own');
    ok(await s.ev(() => !!__studio.registry.commands.get('tour.start') && __studio.registry.commands.get('tour.start').roles.length === 3), 'command tour.start for every role');
    ok(await s.ev(() => { const x = __studio.registry.topbar.get('tour'); return !!x && x.order === 95 && x.align === 'right'; }), 'top-bar item "tour" at order 95, right side');
    ok(await s.ev(() => __studio.registry.entries.get('tour.core').kind === 'tour'), 'core steps are a registry entry of kind tour');
    const miss = await s.ev(() => ['topbar', 'toolrail', 'view', 'dockzone-right', 'dockzone-bottom', 'window', 'role-switch', 'tour-help'].filter((x) => !document.querySelector(`[data-tour="${x}"]`)));
    ok(miss.length === 0, `data-tour on the shell zones, top bar, window menu, role switch and "?" (missing: ${miss.join(',')})`);

    await s.ev(() => {
      const r = __studio.registry;
      r._put(r.entries, 'entries', { id: 'test.tour', kind: 'tour', order: 50, steps: [
        { target: 'no-such-target', title: 'T.missing', body: 'B', order: 55 },
        { target: 'topbar', title: 'T.dev', body: 'B', order: 56, roles: ['dev'] },
        { target: 'topbar', title: 'T.ve', body: 'B', order: 57, roles: ['ve'] },
      ] });
    });
    // walk the whole tour with Next, return { titles, targets }
    const walk = async () => {
      await page.locator('[data-tour=tour-help]').click();
      await page.waitForSelector('[data-testid=tour]');
      const targets = [], titles = [];
      for (let i = 0; i < 40; i++) {
        targets.push(await page.locator('[data-testid=tour-card]').getAttribute('data-target'));
        titles.push(await page.locator('[data-testid=tour-card] b').innerText());
        await page.locator('[data-testid=tour-next]').click(); await s.settle(60);
        if (await count('[data-testid=tour]') === 0) break;
      }
      return { targets, titles };
    };

    const dev = await walk();
    ok(await s.ev((k) => localStorage.getItem(k), KEY) === '1', 'finishing the tour marks it seen (zombie_hunter.tour.v1)');
    ok(dev.targets[0] === '' && dev.titles[0] === 'PLA workspace', `the first step is the centred role welcome (${dev.titles[0]})`);
    ok(dev.targets[dev.targets.length - 1] === 'tour-help', 'the last step is the "?" button');
    ok(dev.targets.includes('role-switch') && dev.targets.includes('topbar') && dev.targets.includes('window'), 'the role switch, top bar and window menu have a step');
    ok(dev.targets.indexOf('role-switch') > dev.targets.indexOf('dockzone-right') && dev.targets.indexOf('role-switch') < dev.targets.indexOf('tour-help'), 'steps follow their `order`');
    ok(!dev.titles.includes('T.missing'), 'a step whose target is missing is skipped');
    ok(dev.titles.includes('T.dev') && !dev.titles.includes('T.ve'), 'Dev: the Dev step is in, the VE step is out');
    ok(!dev.targets.includes('dockzone-top'), 'an empty zone (hidden target) is skipped');

    await page.locator('[data-role-opt=ve]').click(); await s.settle(250);
    const ve = await walk();
    ok(ve.titles.includes('T.ve') && !ve.titles.includes('T.dev'), 'VE: the step set changed with the role');
    await page.locator('[data-role-opt=ua]').click(); await s.settle(250);
    const ua = await walk();
    ok(!ua.titles.includes('T.ve') && !ua.titles.includes('T.dev') && ua.targets.includes('role-switch'), `UA: neither role step, the role switch step stays (${ua.titles.length} steps)`);

    // controls on the first two steps
    await s.ev(() => { __studio.run('tour.start'); });
    await page.waitForSelector('[data-testid=tour]');
    ok(await count('[data-testid=tour-spot]') === 0, 'the welcome card has no spotlight');
    await page.keyboard.press('ArrowRight'); await s.settle(120); await page.waitForFunction(() => { const e = document.querySelector('[data-testid=tour-spot]'); return e && e.getBoundingClientRect().width > 0; }, null, { timeout: 5000 }).catch(() => {}); await s.settle(500);   // the spotlight animates to its target
    const spot = await page.locator('[data-testid=tour-spot]').boundingBox(), bar = await page.locator('.topbar').boundingBox();
    ok(!!spot && Math.abs(spot.x - (bar.x - 4)) < 2 && Math.abs(spot.width - (bar.width + 8)) < 2, 'the spotlight lies on the target (top bar)');
    ok(await page.locator('[data-testid=tour-card]').getAttribute('data-target') === 'topbar', 'ArrowRight goes to the next step');
    await page.locator('[data-testid=tour-back]').click(); await s.settle(80);
    ok(await page.locator('[data-testid=tour-card]').getAttribute('data-target') === '', 'Back returns to the first step');
    await s.shot(`${out}_1.png`);
    await page.keyboard.press('Escape'); await s.settle(120);
    ok(await count('[data-testid=tour]') === 0, 'Esc closes the tour');
    await s.ev(() => { __studio.run('tour.start'); __studio.run('tour.start'); });
    await s.settle(150);
    ok(await count('[data-testid=tour]') === 1, 'starting twice shows one tour');
    await page.locator('[data-testid=tour-skip]').click(); await s.settle(120);
    ok(await count('[data-testid=tour]') === 0, 'Skip closes the tour');
    ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).join(' | ')})`);
  } finally { await s.close(); }
}

// ------------------------------------------------------------------------------------------------------------------------ first run with a stored role: once, then never
{
  const s = await openStudio({ file: FILE, w: 1440, h: 810, lang: 'en', level: '1', init: AUTO });
  const { page } = s;
  try {
    await page.waitForSelector('[data-testid=tour]', { timeout: 15000 });
    await s.settle(1500);
    ok(await page.locator('[data-testid=tour]').count() === 1, 'first visit with a stored role: the tour starts by itself, once');
    await page.locator('[data-testid=tour-skip]').click(); await s.settle(200);
    ok(await s.ev((k) => localStorage.getItem(k), KEY) === '1', 'Skip is remembered');
    await s.settle(2500); { const u = page.url(); await page.goto('about:blank'); await s.settle(500); await page.goto(u, { waitUntil: 'load' }); }   // leaving the page flushes localStorage
    await page.waitForFunction(() => window.__studio && window.__studio.ready);
    await s.settle(2500);
    ok(await page.locator('[data-testid=tour]').count() === 0, 'a second visit: no tour');
    ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).join(' | ')})`);
  } finally { await s.close(); }
}

// ------------------------------------------------------------------------------------------------------------------------ first visit: the role picker first, the tour right after it
{
  const s = await openStudio({ file: FILE, w: 1440, h: 810, lang: 'en', level: '1', init: () => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true }); try { localStorage.removeItem('zombie_hunter.role.v1'); } catch (e) { /* ignore */ } } });
  const { page } = s;
  try {
    await page.waitForSelector('[data-testid=role-picker]', { timeout: 15000 });
    await s.settle(1500);
    ok(await page.locator('[data-testid=tour]').count() === 0, 'while the role picker is open there is no tour');
    await page.locator('[data-role-pick=ua]').click();
    await page.waitForSelector('[data-testid=tour]', { timeout: 8000 });
    await s.settle(1200);
    ok(await page.locator('[data-testid=tour]').count() === 1 && await page.locator('[data-testid=role-picker]').count() === 0, 'choosing a role (even the default one) starts the tour, once');
    await page.keyboard.press('Escape'); await s.settle(200);
    ok(await s.ev((k) => localStorage.getItem(k), KEY) === '1', 'closing it marks the tour seen');
    ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).join(' | ')})`);
  } finally { await s.close(); }
}
console.log(`tour_ui_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
