// test_all: timeout=30
// Auto Test engine (node, no browser, docs/AUTOTEST.md): the Sim-contract default play (sim.setBot, stepped until done), deterministic seeds from the Core rng, the difficulty
// score, the adapter.autoTest hook, availability, batching (yields) and cancel.   node tools/tests/autotest_test.mjs
import fs from 'node:fs';
import { mockAdapter } from '../../src/game-mock/index.js';
import { PROFILES, MAX_TIME, STEP, rate, easeOf, profilesOf, canAutoTest, playDefault, evaluateLevel } from '../../src/app/modules/autotest/engine.mjs';

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) n++; else process.exitCode = 1; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const lvl = (i) => JSON.parse(fs.readFileSync(new URL(`../fixtures/mock-levels/${i}.json`, import.meta.url), 'utf8'));
const rej = async (f) => { try { await f(); return null; } catch (e) { return String(e.message || e); } };
const compiledOf = (A, L) => A.compileLevel(L, {});

// a game whose sim never ends (until forceEnd) and records what the host handed to its bot
const probeAdapter = (extra = {}) => {
  const seen = { bots: [], steps: [], sims: [] };
  const A = {
    compileLevel: (j) => ({ id: j.StageId, cols: 1, rows: 1, cell: 1 }),
    createSim(c, o) {
      const sim = { time: 0, done: false, result: null, step(dt) { seen.steps.push(dt); sim.time += dt; if (sim.ends && sim.time >= sim.ends) { sim.done = true; sim.result = sim.win ? 'won' : 'lost'; } }, setBot(p) { seen.bots.push(p); sim.bot = p; }, ...extra.sim };
      seen.sims.push({ c, o }); return sim;
    },
    ...extra.adapter,
  };
  return { A, seen };
};

// ---- the defaults
ok(PROFILES.map((p) => p.id).join() === 'random,newbie,average,master,perfect', 'five default profiles: random, newbie, average, master, perfect');
ok(Math.abs(PROFILES.reduce((a, p) => a + p.weight, 0) - 1) < 1e-9 && PROFILES.every((p, i) => p.skill >= 0 && p.skill <= 1 && (!i || p.skill > PROFILES[i - 1].skill)), 'weights sum to 1, skill rises from random to perfect');
ok(rate(0) === 'easy' && rate(24) === 'easy' && rate(25) === 'medium' && rate(49) === 'medium' && rate(50) === 'hard' && rate(74) === 'hard' && rate(75) === 'extreme' && rate(100) === 'extreme', 'rating bands: easy < 25 <= medium < 50 <= hard < 75 <= extreme');
ok(STEP === 0.02 && MAX_TIME === 90, 'fixed step 0.02 s, 90 s per run at most');

// ---- ease of one run
ok(easeOf({ won: false, shots: 1, shotsTotal: 10, time: 1 }) === 0, 'a lost run is worth 0');
ok(easeOf({ won: true, shots: 0, shotsTotal: 10, time: 5 }) === 1 && easeOf({ won: true, shots: 10, shotsTotal: 10, time: 5 }) === 0.5, 'a win with shots: 1 - 0.5 * shots / shotsTotal');
ok(Math.abs(easeOf({ won: true, shots: null, shotsTotal: 0, time: 45 }) - 0.75) < 1e-9 && easeOf({ won: true, shots: null, shotsTotal: 0, time: 500 }) === 0.5, 'a win without shots: 1 - 0.5 * time / MAX_TIME, clamped');

// ---- profilesOf
ok(profilesOf(mockAdapter) === PROFILES, 'no autoTest: the default profiles');
{
  const mine = [{ id: 'a', label: 'A', weight: 2 }, { id: 'b' }];
  ok(profilesOf({ autoTest: { profiles: mine } }) === mine, 'adapter.autoTest.profiles replaces the defaults');
  ok(profilesOf({ autoTest: { profiles: [] } }) === PROFILES && profilesOf({ autoTest: { profiles: [{ label: 'x' }] } }) === PROFILES && profilesOf({ autoTest: {} }) === PROFILES, 'an empty or id-less list falls back to the defaults');
}

// ---- availability
ok(canAutoTest(mockAdapter, compiledOf(mockAdapter, lvl(1))), 'the mock sim has setBot: available');
ok(!canAutoTest(probeAdapter({ sim: { setBot: undefined } }).A, { id: 1 }), 'a sim without setBot, no autoTest: not available');
ok(canAutoTest(probeAdapter({ sim: { setBot: undefined }, adapter: { autoTest: { play: () => ({}) } } }).A, { id: 1 }), 'autoTest.play: available whatever the sim offers');
ok(!canAutoTest({ createSim() { throw new Error('boom'); } }, { id: 1 }) && !canAutoTest(null), 'a throwing createSim, or no adapter: not available');

// ---- the Sim contract, verified on a recording sim
{
  const { A, seen } = probeAdapter({ sim: { ends: 1, win: true } });
  const r = await playDefault(A, { id: 7 }, { id: 'newbie', skill: 0.3, weight: 0.2 }, 1234, { x: 1 });
  const bot = seen.bots[0];
  ok(seen.sims[0].o.seed === 1234 && seen.sims[0].o.options.mode === 'playtest' && seen.sims[0].o.options.settings.x === 1, 'createSim(compiled, { seed, options: { mode: playtest, settings } })');
  ok(seen.bots.length === 1 && bot.id === 'newbie' && bot.skill === 0.3 && bot.seed === 1234 && typeof bot.rng === 'function', 'sim.setBot({ ...profile, seed, rng }) once, before the first step');
  ok(seen.steps.length === 50 && seen.steps.every((d) => d === STEP) && r.won === true && Math.abs(r.time - 1) < 1e-6 && r.shots === null && r.shotsTotal === 0, `stepped by 0.02 until done: 50 steps, won, time 1 s (${seen.steps.length})`);
  const p1 = probeAdapter(), p2 = probeAdapter();
  await playDefault(p1.A, { id: 7 }, { id: 'x' }, 99); await playDefault(p2.A, { id: 7 }, { id: 'x' }, 99);
  const d1 = [...Array(3)].map(() => p1.seen.bots[0].rng()), d2 = [...Array(3)].map(() => p2.seen.bots[0].rng());
  ok(d1.join() === d2.join() && d1.every((x) => x >= 0 && x < 1) && new Set(d1).size === 3, 'the bot rng is the Core rng: same seed, same stream');
  const lost = await playDefault(probeAdapter({ sim: { ends: 2, win: false } }).A, { id: 7 }, { id: 'x' }, 1);
  ok(lost.won === false, 'sim.result lost -> not won');
  const stuck = await playDefault(probeAdapter().A, { id: 7 }, { id: 'x' }, 1);
  ok(stuck.won === false && stuck.time >= MAX_TIME && stuck.time < MAX_TIME + 0.1, `a sim that never ends stops at ${MAX_TIME} s and counts as lost (${stuck.time.toFixed(2)})`);
  ok((await rej(() => playDefault(probeAdapter({ sim: { setBot: undefined } }).A, { id: 7 }, { id: 'x' }, 1))) === 'the sim has no setBot', 'no setBot: a clear error');
}

// ---- stable per seed (mock sim)
{
  const L1 = lvl(1), a = await evaluateLevel(mockAdapter, L1, { trials: 4 }), b = await evaluateLevel(mockAdapter, L1, { trials: 4 });
  ok(JSON.stringify(a) === JSON.stringify(b), 'the same level, profiles and trials give the identical result twice');
  const c = await evaluateLevel(mockAdapter, L1, { trials: 4, budgetMs: 0 }), d = await evaluateLevel(mockAdapter, L1, { trials: 4, budgetMs: 1e9 });
  ok(JSON.stringify(c) === JSON.stringify(a) && JSON.stringify(d) === JSON.stringify(a), 'yielding more or less often does not change the result');
  const seeds = [];
  const A2 = probeAdapter({ sim: { ends: 0.1, win: true } }).A, spy = { ...A2, createSim(c, o) { seeds.push(o.seed); return A2.createSim(c, o); } };
  await evaluateLevel(spy, lvl(1), { trials: 3, profiles: PROFILES.slice(0, 2) });
  const first = seeds.slice();
  seeds.length = 0; await evaluateLevel(spy, lvl(1), { trials: 3, profiles: PROFILES.slice(0, 2) });
  ok(seeds.join() === first.join() && new Set(first).size === 6, 'six runs, six different seeds, the same six again');
  seeds.length = 0; await evaluateLevel(spy, lvl(2), { trials: 3, profiles: PROFILES.slice(0, 2) });
  ok(seeds.join() !== first.join(), 'another level, other seeds');
  ok(a.id === 1 && Object.keys(a.profiles).join() === PROFILES.map((p) => p.id).join() && Object.values(a.profiles).every((p) => p.winRate >= 0 && p.winRate <= 1 && p.time > 5.9 && p.time < 6.1), 'result: id, one entry per profile, win rate 0..1, mean time about the 6 s of the mock sim');
  ok(a.profiles.perfect.winRate === 1 && a.profiles.random.winRate === 0 && a.profiles.master.winRate >= a.profiles.newbie.winRate, `the mock bot wins in proportion to its skill (perfect ${a.profiles.perfect.winRate}, random ${a.profiles.random.winRate})`);
  const res = [];
  for (const i of [1, 2, 3]) res.push(await evaluateLevel(mockAdapter, lvl(i), { trials: 5 }));
  ok(res[0].score < res[1].score && res[1].score < res[2].score, `taller stages rate harder on the mock (${res.map((r) => `${r.score} ${r.rating}`).join(' / ')})`);
  ok(res.every((r) => r.score >= 0 && r.score <= 100 && r.rating === rate(r.score)), 'scores are integers 0..100 with their rating');
}

// ---- the difficulty score
{
  const level = { StageId: 1 };
  const own = (f, profiles) => ({ compileLevel: (j) => ({ id: j.StageId }), createSim() { throw new Error('unused'); }, autoTest: { profiles, play: f } });
  const rows = async (f, profiles, o) => evaluateLevel(own(f, profiles), level, { trials: 2, ...o });
  ok((await rows(() => ({ won: false, shots: 3, shotsTotal: 5, time: 4 }))).score === 100, 'every run lost: 100');
  ok((await rows(() => ({ won: true, shots: 0, shotsTotal: 5, time: 0 }))).score === 0, 'every run won at no cost: 0');
  const half = await rows(() => ({ won: true, shots: 5, shotsTotal: 5, time: 4 }));
  ok(half.score === 50 && half.rating === 'hard' && half.profiles.perfect.shots === 5 && half.profiles.perfect.shotsTotal === 5, 'every win used all the shots: ease 0.5, score 50 (hard)');
  const mix = await rows((l, p) => ({ won: p.id === 'a', shots: 1, shotsTotal: 4, time: 2 }), [{ id: 'a', weight: 1 }, { id: 'b', weight: 3 }]);
  ok(mix.score === Math.round(100 * (1 - 0.875 / 4)) && mix.profiles.a.winRate === 1 && mix.profiles.b.winRate === 0 && mix.profiles.b.shots === null, `weights count: a wins (ease 0.875, weight 1), b loses (weight 3) -> ${mix.score}`);
  const noW = await rows((l, p) => ({ won: p.id === 'a', shots: 0, shotsTotal: 4, time: 2 }), [{ id: 'a' }, { id: 'b' }]);
  ok(noW.score === 50, 'profiles without a weight count equally');
  const part = await rows(() => ({ won: false, time: 1 }), undefined, { profiles: PROFILES.slice(2, 3) });
  ok(Object.keys(part.profiles).join() === 'average', 'only the chosen profiles are played');
  ok((await rej(() => evaluateLevel(mockAdapter, lvl(1), { profiles: [] }))) === 'no player type chosen', 'no profile chosen: a clear error');
}

// ---- adapter.autoTest.play
{
  const calls = [], level = { StageId: 3, tag: 'live' }, settings = { s: 1 };
  const A = { compileLevel: (j) => ({ id: j.StageId, cols: 2 }), createSim() { throw new Error('the sim must stay untouched'); },
    autoTest: { profiles: [{ id: 'bot1', label: 'Bot 1', weight: 1, aim: 0.5 }], async play(lv, p, seed, st, compiled) { calls.push({ lv, p, seed, st, compiled }); return { won: seed % 2 === 0, shots: 2, shotsTotal: 4, time: 3.5 }; } } };
  const r = await evaluateLevel(A, level, { trials: 4, settings });
  ok(calls.length === 4 && calls.every((c) => c.lv === level && c.p === A.autoTest.profiles[0] && c.st === settings && c.compiled.id === 3 && c.compiled.cols === 2 && Number.isInteger(c.seed) && c.seed > 0), 'play(level, profile, seed, settings, compiled): four runs, level / profile / settings as given, compiled once per level');
  ok(Object.keys(r.profiles).join() === 'bot1' && r.profiles.bot1.shotsTotal === 4 && Math.abs(r.profiles.bot1.time - 3.5) < 1e-9, 'the game\'s own profiles are played, the async result is awaited');
  ok(r.profiles.bot1.winRate === calls.filter((c) => c.seed % 2 === 0).length / 4, 'won comes from the game\'s result');
  ok((await rej(() => evaluateLevel({ ...A, autoTest: { ...A.autoTest, play: () => null } }, level))) === 'autoTest.play returned no result', 'a play that returns nothing is an error, not a silent loss');
  const odd = await evaluateLevel({ ...A, autoTest: { ...A.autoTest, play: () => ({ won: 1, shots: 'x', shotsTotal: -3, time: NaN }) } }, level, { trials: 1 });
  ok(odd.profiles.bot1.winRate === 1 && odd.profiles.bot1.shots === null && odd.profiles.bot1.shotsTotal === 0 && odd.profiles.bot1.time === 0, 'a sloppy result is normalised (won -> boolean, bad numbers -> null / 0)');
}

// ---- batches and cancel
{
  let yields = 0;
  const yieldFn = async () => { yields++; await new Promise((r) => setImmediate(r)); };
  await evaluateLevel(mockAdapter, lvl(1), { trials: 3, budgetMs: 0, yieldFn });
  ok(yields >= 15, `with a zero budget the engine yields after every run and inside the long runs (${yields} yields for 15 runs)`);
  yields = 0;
  await evaluateLevel(mockAdapter, lvl(1), { trials: 3, budgetMs: 1e9, yieldFn });
  ok(yields === 0, 'with a huge budget it never yields');

  const ctl = new AbortController(), done = [];
  const r = await evaluateLevel(mockAdapter, lvl(1), { trials: 3, budgetMs: 0, signal: ctl.signal, onRun: (k, total) => { done.push([k, total]); if (k === 4) ctl.abort(); } });
  ok(r === null && done.length === 4 && done[3].join() === '4,15', `cancel after the 4th of 15 runs: null, no further run (${JSON.stringify(done.at(-1))})`);

  const ctl2 = new AbortController();
  const slow = probeAdapter().A;   // never done: one run = 4500 steps
  const t0 = performance.now();
  const p = evaluateLevel(slow, { StageId: 1 }, { trials: 5, budgetMs: 0, signal: ctl2.signal, yieldFn: async () => { await new Promise((r) => setImmediate(r)); ctl2.abort(); } });
  ok((await p) === null && performance.now() - t0 < 2000, 'cancel inside a long run of the default play: stops at the next batch');

  const pre = new AbortController(); pre.abort();
  let called = 0;
  const A = { ...probeAdapter().A, autoTest: { play: () => { called++; return { won: true, time: 1 }; } } };
  ok((await evaluateLevel(A, { StageId: 1 }, { signal: pre.signal })) === null && called === 0, 'an already aborted signal plays nothing');
}
console.log(`autotest_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
