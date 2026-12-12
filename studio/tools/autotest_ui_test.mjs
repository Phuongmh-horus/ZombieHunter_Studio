// test_all: browser
// Auto Test module (docs/AUTOTEST.md) in the real studio, headless Chromium, mock game (sim.setBot, bot wins with probability skill ^ (rows / 12)): the dock tab and its roles
// (UA + Dev, not VE), run -> progress -> result table (one row per level, one column per player type), the same result on a second run, scope (open level | all levels), saved
// options, Stop, the UI staying responsive while a heavy sim runs, adapter.autoTest (own profiles, own play, an error row), and the tab hiding itself without a bot-capable sim.
//   node tools/autotest_ui_test.mjs [outPrefix=scratch/logs/autotest_ui]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openStudio } from './studio_test.mjs';

const out = process.argv[2] || 'scratch/logs/autotest_ui';
fs.mkdirSync('scratch/logs', { recursive: true });
const FILE = 'scratch/dev_mock_autotest.html';
execFileSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', FILE, '--game', 'src/game-mock/index.js'], { stdio: 'inherit' });

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else { console.log('FAIL ' + m); process.exitCode = 1; } };
const KEY = 'zombie_hunter.autotest.opts.v1';

const s = await openStudio({ file: FILE, w: 1440, h: 900, lang: 'en', level: '1' });
const { page } = s;
const count = (sel) => page.locator(sel).count();
const tabsShown = () => s.ev(() => [...document.querySelectorAll('.dz .dock-head [data-tab]')].map((b) => b.getAttribute('data-tab')));
const idle = () => page.waitForFunction(() => !__studio.service('autotest').state.running, null, { timeout: 60000 });
const scores = () => s.ev(() => [...document.querySelectorAll('[data-at=result] [data-score]')].map((e) => e.getAttribute('data-score')));
const cells = () => s.ev(() => [...document.querySelectorAll('[data-at=result] tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ')));
const trials = async (v) => { const i = page.locator('[data-at=panel] .num input'); await i.fill(String(v)); await i.press('Enter'); await s.settle(80); };
const scope = async (label) => { await page.locator('[data-at=panel] .seg button', { hasText: label }).click(); await s.settle(80); };
const reveal = async () => { await s.ev(() => __layout.reveal('autotest')); await page.waitForSelector('[data-at=panel]'); await s.settle(150); };

try {
  await s.settle(900);
  // ---- registration, role, layout
  ok(await s.ev(() => { const p = __studio.registry.panels.get('autotest'); return !!p && p.slot === 'dock' && JSON.stringify(p.roles) === '["dev"]' && typeof p.when === 'function'; }), 'panel `autotest`: slot dock, role PLA (dev) only, with a `when`');
  ok(await s.ev(() => { const c = __studio.registry.commands.get('autotest.open'); return !!c && JSON.stringify(c.roles) === '["dev"]'; }), 'command autotest.open for PLA (dev) only');
  ok(await s.ev(() => __layout.get().zones.bottom.tabs.join()) === 'publish,assets,modellab,autotest,optimize' && (await s.ev(() => [...document.querySelectorAll('[data-zone-el=bottom] .dock-head [data-tab]')].map((b) => b.getAttribute('data-tab')).join())) === 'publish,assets,modellab,autotest,optimize','Dev: the bottom band holds Publish, Assets, Model, Auto Test and Optimize (in that order)');
  ok(await s.ev(() => __studio.service('autotest').available() === true), 'the mock sim has setBot: the module is available with a level open');
  await s.ev(() => __studio.run('autotest.open')); await page.waitForSelector('[data-at=panel]'); await s.settle(200);
  ok(await s.ev(() => __layout.get().zones.bottom.active) === 'autotest', 'the command shows the tab');
  ok(await count('[data-at=profiles] input[type=checkbox]') === 5 && await count('[data-at=run]') === 1 && await count('[data-at=stop]') === 0 && await count('[data-at=result]') === 0, 'five player types ticked, Run shown, no Stop, no table yet');
  ok((await page.locator('[data-at=profiles] label').allInnerTexts()).join() === 'Random,Newbie,Average,Master,Perfect', 'the player types are named Random, Newbie, Average, Master, Perfect');
  ok(/rate the difficulty/.test(await page.locator('[data-at=panel] .hint').innerText()), 'before the first run: the hint');
  await s.shot(`${out}_0_empty.png`);

  // ---- a run on the open level
  await scope('Open level'); await trials(3);
  await page.locator('[data-at=run]').click();
  await page.waitForSelector('[data-at=result] [data-score]', { timeout: 30000 }); await idle(); await s.settle(150);
  ok(await count('[data-at=result] tbody tr') === 1 && await count('[data-at=result] thead th') === 7 && await count('[data-at=progress]') === 0 && await count('[data-at=stop]') === 0, 'one row (the open level), 7 columns (level, difficulty, 5 types); progress and Stop are gone when it ends');
  const first = await cells(), sc1 = await scores();
  ok(/^\d+$/.test(sc1[0]) && +sc1[0] >= 0 && +sc1[0] <= 100 && /^wwz02 \(bản gốc\) \d+ (Easy|Medium|Hard|Very hard)( \d+%){4} 100%$/.test(first[0]), `row "Stage 1": score, rating and a win rate per type, perfect 100 % (${first[0]})`);
  await s.shot(`${out}_1_result.png`);
  await page.locator('[data-at=run]').click(); await idle(); await s.settle(150);
  ok(JSON.stringify(await cells()) === JSON.stringify(first), 'a second run of the same level gives the identical table (fixed seeds)');
  ok(await s.ev(() => JSON.stringify(__studio.service('autotest').state.rows[0].result) !== undefined) && await s.ev(() => __studio.service('autotest').state.profiles.join()) === 'random,newbie,average,master,perfect', 'the run state is on the service (rows, profiles)');

  // ---- scope: every level
  await scope('All levels'); await trials(4);
  await page.locator('[data-at=run]').click();
  await idle(); await s.settle(200);
  const rows = await s.ev(() => [...document.querySelectorAll('[data-at=result] tbody tr')].map((r) => r.getAttribute('data-at-level')));
  const sc = (await scores()).map(Number);
  ok(rows.join() === 'stage_1,stage_2,stage_3' && sc.length === 3 && sc[0] < sc[1] && sc[1] < sc[2], `all levels: the open level first, the shipped stages after it, the open one not twice (${rows.join(' ')}; scores ${sc.join(' / ')})`);
  await s.shot(`${out}_2_all.png`);

  // ---- the open level is the live copy: an edit changes its row, the next run reads it
  const live = await s.ev(() => { const L = __studio.level; const a = JSON.stringify(L.Grid); L.Grid.Rows = 5; __studio.emit('level', { kind: 'edit' }); return a; });
  await scope('Open level'); await page.locator('[data-at=run]').click(); await idle(); await s.settle(120);
  ok(+(await scores())[0] < sc[0], `the open level is played as edited (5 rows: ${(await scores())[0]} < ${sc[0]})`);
  await s.ev((g) => { __studio.level.Grid = JSON.parse(g); __studio.emit('level', { kind: 'edit' }); }, live);

  // ---- options are saved
  await scope('All levels'); await trials(2);
  await page.locator('[data-at=profiles] label', { hasText: 'Random' }).locator('input').uncheck(); await s.settle(80);
  ok(await s.ev((k) => localStorage.getItem(k), KEY).then((j) => { const o = JSON.parse(j); return o.trials === 2 && o.scope === 'all' && o.off.join() === 'random'; }), 'trials, scope and the switched-off types are saved (zombie_hunter.autotest.opts.v1)');
  await page.locator('[data-at=run]').click(); await idle(); await s.settle(150);
  ok((await page.locator('[data-at=result] thead th').allInnerTexts()).join().toLowerCase() === 'level,difficulty,newbie,average,master,perfect','only the ticked types are played and shown (no Random column)');
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__studio && window.__studio.ready); await s.ev(() => __studio.openTemplate('1')); await s.settle(600);
  await reveal();
  ok((await page.locator('[data-at=profiles] input').evaluateAll((l) => l.map((i) => i.checked))).join() === 'false,true,true,true,true' && await page.locator('[data-at=panel] .num input').inputValue() === '2', 'after a reload the options are back (Random off, 2 runs)');
  await page.locator('[data-at=profiles] label', { hasText: 'Random' }).locator('input').check(); await trials(3); await scope('Open level');

  // ---- responsive while a heavy sim runs (each step burns CPU, about 0.1-0.2 ms)
  await s.ev(() => {
    const A = __studio.adapter, o = A.createSim; window.__origSim = o;
    A.createSim = (c, op) => { const sim = o(c, op), st = sim.step; sim.step = (dt) => { let x = 0; for (let i = 0; i < 60000; i++) x += Math.sqrt(i); window.__x = x; st(dt); }; return sim; };
    window.__lt = []; window.__fr = 0;
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch (e) { /* no longtask support */ }
    const f = () => { window.__fr++; requestAnimationFrame(f); }; f();
  });
  await scope('All levels'); await trials(3);
  const t0 = Date.now();
  await page.locator('[data-at=run]').click(); await page.waitForSelector('[data-at=progress]');
  ok(await count('[data-at=stop]') === 1 && await count('[data-at=run]') === 0 && await page.locator('[data-at=profiles] input').first().isDisabled() && /Playing level \d \/ 3/.test(await page.locator('[data-at=progress]').innerText()), 'while it runs: Stop instead of Run, the options are locked, "Playing level k / 3"');
  await idle();
  const ms = Date.now() - t0, heavy = await s.ev(() => ({ lt: window.__lt, fr: window.__fr }));
  const worst = Math.max(0, ...heavy.lt);   // unbatched, one level (a third of the run) would block the page for ms / 3; the shared test machine adds scheduling noise to the 12 ms slices
  ok(worst < ms / 6 && heavy.fr >= ms / 100, `a heavy run (45 runs, ${ms} ms) leaves the page responsive: ${heavy.fr} frames, longest block ${worst} ms (${heavy.lt.length} over 50 ms)`);
  await s.ev(() => { __studio.adapter.createSim = window.__origSim; });

  // ---- Stop: a game with its own (slow) bot
  await s.ev(() => {
    window.__plays = 0; window.__gate = new Promise((r) => { window.__open = r; });   // the 13th play is held until the test lets it go: Stop is clicked while it is under way
    __studio.adapter.autoTest = { profiles: [{ id: 'tap', label: 'Tapper', weight: 1 }, { id: 'hold', label: 'Holder', weight: 1 }],
      play: async (level, p, seed, settings, compiled) => { if (++window.__plays > 12) await window.__gate; else await new Promise((r) => setTimeout(r, 5)); return { won: true, shots: 1, shotsTotal: 4, time: 2, id: compiled.id }; } };
    __studio.emit('autotest', {});
  });
  await s.settle(250);
  ok((await page.locator('[data-at=profiles] label').allInnerTexts()).join() === 'Tapper,Holder', 'adapter.autoTest.profiles: the game\'s own player types are listed (label)');
  await trials(5); await scope('All levels');
  await page.locator('[data-at=run]').click();
  await page.waitForSelector('[data-at=stop]');
  await page.waitForFunction(() => window.__plays >= 13);   // the first level (2 types x 5 runs) is done, the second is under way
  await page.locator('[data-at=stop]').click(); await s.ev(() => window.__open()); await idle(); await s.settle(200);
  const stopped = await s.ev(() => window.__plays);
  await page.waitForTimeout(500);
  ok(await s.ev(() => window.__plays) === stopped && stopped === 13, `Stop: the run ends and no further run is played (${stopped} of 30 plays)`);
  ok(await count('[data-at=run]') === 1 && await count('[data-at=stop]') === 0 && await count('[data-at=progress]') === 0, 'after Stop: Run is back, progress is gone');
  ok(await count('[data-at=result] tbody tr') === 1 && await count('[data-at=result] [data-score]') === 1 && await count('[data-at=result] .spinner') === 0, 'after Stop: the finished level keeps its result, the level in progress is dropped, no spinner stays');

  // ---- the game's own bot, a full run
  await trials(2); await scope('Open level');
  await s.ev(() => { window.__plays = 0; });
  await page.locator('[data-at=run]').click(); await idle(); await s.settle(150);
  ok(await s.ev(() => window.__plays) === 4 && (await cells())[0].includes("wwz02 (bản gốc)") && (await cells())[0].includes('100% 100%'), 'adapter.autoTest.play ran 2 types x 2 runs, both always win: 100 % each');
  ok(/actions/.test(await page.locator('[data-at=result] td.mono').first().getAttribute('data-tip')), 'the cell tooltip shows the actions used when the game reports shots');

  // ---- an error in the game's bot is a row, not a crash
  await s.ev(() => { __studio.adapter.autoTest.play = () => { throw new Error('bot exploded'); }; });
  await page.locator('[data-at=run]').click(); await idle(); await s.settle(150);
  ok(/bot exploded/.test(await page.locator('[data-at=result] .at-err').innerText()) && await count('[data-at=run]') === 1, 'a throwing play: the row shows the message, the panel keeps working');
  await s.ev(() => { delete __studio.adapter.autoTest; __studio.emit('autotest', {}); });
  await s.settle(150);
  ok((await page.locator('[data-at=profiles] label').allInnerTexts()).join() === 'Random,Newbie,Average,Master,Perfect', 'without adapter.autoTest the default player types are back');

  // ---- roles
  await page.click('[data-role-opt="ve"]'); await s.settle(400);
  ok(!(await tabsShown()).includes('autotest') && await count('[data-at=panel]') === 0 && await s.ev(() => __layout.visible('autotest')) === false, 'VE: no Auto Test tab, no panel');
  ok(await s.ev(() => __layout.get().zones.bottom.tabs.includes('autotest')), 'VE: the tab keeps its place in the layout state');
  await page.click('[data-role-opt="ua"]'); await s.settle(400);
  ok(!(await tabsShown()).includes('autotest') && await s.ev(() => __layout.visible('autotest')) === false, 'UA: no Auto Test tab (PLA only)');
  await page.click('[data-role-opt="dev"]'); await s.settle(300);

  // ---- hidden without a bot-capable sim and without autoTest
  await s.ev(() => { const A = __studio.adapter, o = A.createSim; window.__origSim = o; A.createSim = (c, op) => { const sim = o(c, op); delete sim.setBot; return sim; }; });
  ok(await s.ev(() => __layout.visible('autotest') === false && __studio.service('autotest').available() === false && !__studio.registry.commands.get('autotest.open').when(__studio)), 'a sim without setBot and no autoTest: the tab and the command are hidden');
  await s.ev(() => { __studio.adapter.autoTest = { play: () => ({ won: true, time: 1 }) }; });
  ok(await s.ev(() => __layout.visible('autotest') === true), 'adapter.autoTest.play brings it back, whatever the sim offers');
  await s.ev(() => { delete __studio.adapter.autoTest; __studio.adapter.createSim = window.__origSim; });
  ok(await s.ev(() => __layout.visible('autotest') === true), 'the bot-capable sim again: shown');
  ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).join(' | ')})`);
} finally { await s.close(); }
console.log(`autotest_ui_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
