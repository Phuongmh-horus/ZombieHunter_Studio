// Auto Test engine (docs/AUTOTEST.md). Pure ES module (browser + node, no DOM, no editor): bots that imitate player types play a level several times on the
// game's sim, then the level gets a difficulty score 0..100. Deterministic: every run's seed comes from the Core rng (hashSeed of level / profile / run number).
//   default play  sim.setBot({ ...profile, seed, rng }) then sim.step(STEP) until sim.done (or MAX_TIME): the sim decides what the bot does with `skill`
//   own bot       adapter.autoTest = { profiles?, play?(level, profile, seed, settings, compiled) -> { won, shots?, shotsTotal?, time } }   (may be async)
// Runs yield to the UI every `budgetMs` (also inside one long run of the default play) and stop at once when `signal` (AbortSignal) aborts.
import { mulberry32, hashSeed } from '../../../shared/rng.mjs';

export const STEP = 0.02;          // the sim's fixed step (src/shared/game-adapter.mjs)
export const MAX_TIME = 90;        // sim seconds per run: a run that is neither won nor lost by then counts as lost
export const MAX_TRIALS = 10;
/** the default player types: skill 0..1 is what the sim's bot reads; weight = share of the difficulty score */
export const PROFILES = [
  { id: 'random', skill: 0.1, weight: 0.1 },
  { id: 'newbie', skill: 0.3, weight: 0.2 },
  { id: 'average', skill: 0.6, weight: 0.4 },
  { id: 'master', skill: 0.85, weight: 0.2 },
  { id: 'perfect', skill: 1, weight: 0.1 },
];

export const rate = (score) => (score < 25 ? 'easy' : score < 50 ? 'medium' : score < 75 ? 'hard' : 'extreme');
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const tick = () => new Promise((r) => setTimeout(r, 0));

/** the player types of a game: adapter.autoTest.profiles ([{ id, label?, weight?, ...anything the bot reads }]) or the defaults */
export function profilesOf(adapter) {
  const p = adapter && adapter.autoTest && adapter.autoTest.profiles;
  return Array.isArray(p) && p.length && p.every((x) => x && typeof x.id === 'string' && x.id) ? p : PROFILES;
}

/** true when `adapter` can be auto-tested: it has its own bot, or a sim that takes one (sim.setBot, probed on `compiled`) */
export function canAutoTest(adapter, compiled, settings = {}) {
  if (!adapter) return false;
  if (adapter.autoTest && typeof adapter.autoTest.play === 'function') return true;
  try { const sim = adapter.createSim(compiled, { seed: 1, options: { mode: 'playtest', settings } }); return !!sim && typeof sim.setBot === 'function'; } catch (e) { return false; }
}

const slicer = (budgetMs, yieldFn) => { let t0 = performance.now(); return async () => { if (performance.now() - t0 >= budgetMs) { await yieldFn(); t0 = performance.now(); } }; };

/** one run on the Sim contract -> { won, shots: null, shotsTotal: 0, time }; undefined when `pace.signal` aborted it */
export async function playDefault(adapter, compiled, profile, seed, settings = {}, pace = {}) {
  const sim = adapter.createSim(compiled, { seed, options: { mode: 'playtest', settings } });
  if (typeof sim.setBot !== 'function') throw new Error('the sim has no setBot');
  sim.setBot({ ...profile, seed, rng: mulberry32(hashSeed(`bot:${seed}`)) });
  for (let i = 1; !sim.done && sim.time < MAX_TIME; i++) {
    sim.step(STEP);
    if (pace.slice && i % 64 === 0) { await pace.slice(); if (pace.signal && pace.signal.aborted) return undefined; }
  }
  return { won: sim.result === 'won', shots: null, shotsTotal: 0, time: sim.time };
}

function norm(r) {
  if (!r || typeof r !== 'object') throw new Error('autoTest.play returned no result');
  const num = (v) => (Number.isFinite(v) ? v : 0);
  return { won: !!r.won, shots: Number.isFinite(r.shots) ? r.shots : null, shotsTotal: Math.max(0, num(r.shotsTotal)), time: num(r.time) };
}

/** how easy a run was, 0 (lost) .. 1: a win is worth more the less it cost (the share of the shots used, else of MAX_TIME) */
export function easeOf(run) {
  if (!run.won) return 0;
  const used = run.shotsTotal > 0 && run.shots != null ? run.shots / run.shotsTotal : run.time / MAX_TIME;
  return 1 - 0.5 * clamp01(used);
}

/**
 * play one level with the chosen profiles, `trials` seeded runs each. ease of a run = easeOf(); difficulty = 100 * (1 - weighted mean ease).
 * -> { id, score, rating, profiles: { [id]: { winRate, shots|null (mean over wins), shotsTotal, time (mean), ease } } } | null when aborted.
 * onRun(done, total) after each run.
 */
export async function evaluateLevel(adapter, level, { profiles = profilesOf(adapter), trials = 3, settings = {}, signal, budgetMs = 12, yieldFn = tick, onRun } = {}) {
  if (!profiles.length) throw new Error('no player type chosen');
  const compiled = adapter.compileLevel(level, {});
  const own = adapter.autoTest && typeof adapter.autoTest.play === 'function' ? adapter.autoTest.play.bind(adapter.autoTest) : null;
  const slice = slicer(budgetMs, yieldFn), pace = { slice, signal }, total = profiles.length * trials, out = {};
  let wsum = 0, easeSum = 0, done = 0;
  for (const p of profiles) {
    const runs = [];
    for (let k = 0; k < trials; k++) {
      if (signal && signal.aborted) return null;
      const seed = hashSeed(`${compiled.id}:${p.id}:${k}`) || 1;
      const r = own ? await own(level, p, seed, settings, compiled) : await playDefault(adapter, compiled, p, seed, settings, pace);
      if (signal && signal.aborted) return null;
      runs.push(norm(r));
      if (onRun) onRun(++done, total);
      await slice();
    }
    const wins = runs.filter((r) => r.won), ease = runs.reduce((a, r) => a + easeOf(r), 0) / runs.length, w = Number.isFinite(p.weight) ? p.weight : 1;
    out[p.id] = { winRate: wins.length / runs.length, shots: wins.length && wins.every((r) => r.shots != null) ? wins.reduce((a, r) => a + r.shots, 0) / wins.length : null,
      shotsTotal: runs[0].shotsTotal, time: runs.reduce((a, r) => a + r.time, 0) / runs.length, ease };
    wsum += w; easeSum += w * ease;
  }
  const score = Math.round(100 * (1 - easeSum / (wsum || 1)));
  return { id: compiled.id, profiles: out, score, rating: rate(score) };
}
