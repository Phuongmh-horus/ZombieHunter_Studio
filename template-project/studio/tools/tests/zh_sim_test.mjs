// Zombie Hunter sim: determinism, the shipped PLA flow, weapon timings from WeaponController.cs, inert switches.
//   node tools/tests/zh_sim_test.mjs
import { compileScenario, plaBaseScenario, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

function run(doc, { seed = 7, bot = null, maxT = 180, onStep } = {}) {
  const C = compileScenario(doc);
  const sim = createZhSim(C, { seed });
  if (bot) sim.setBot(bot);
  const log = [];
  while (!sim.done && sim.time < maxT) { onStep && onStep(sim); sim.step(STEP); log.push(...sim.drainEvents()); }
  return { sim, C, log, snap: sim.snapshot() };
}

// 1. shipped scenario: bot wins, deterministic
const base = plaBaseScenario();
const a = run(base, { bot: { skill: 1 } }), b = run(base, { bot: { skill: 1 } });
ok(a.sim.result === 'won', `perfect bot wins the shipped PLA round (got ${a.sim.result} at ${a.sim.time.toFixed(1)} s, kills ${a.sim.totalKills})`);
ok(a.sim.totalKills === 18, `18 kills to win (BotConfigGameZombie 1), got ${a.sim.totalKills}`);
ok(a.sim.digest() === b.sim.digest(), 'same seed -> same digest');
ok(run(base, { seed: 8, bot: { skill: 1 } }).sim.digest() !== a.sim.digest(), 'other seed -> other digest (recoil, paths)');

// 2. nobody shoots: zombies walk in and kill the player
const idle = run(base, { maxT: 400 });
ok(idle.sim.result === 'lost', `idle player loses (got ${idle.sim.result})`);
ok(idle.log.some((e) => e.type === 'explode'), 'a suicide zombie exploded on the player');

// 3. minigun timings (Weapon50: WaitToShoot 0.5, FireRate 0.1, 80 rounds, reload 2 s in thirds)
{
  const C = compileScenario(base); const sim = createZhSim(C, { seed: 1 });
  sim.input({ type: 'down', x: 0.5, y: 0.5 });
  const shots = [];
  while (sim.time < 12) { sim.step(STEP); for (const e of sim.drainEvents()) if (e.type === 'shot') shots.push(e.t); else if (e.type === 'reload') shots.push(`r:${e.phase}@${e.t.toFixed(2)}`); }
  const first = shots.find((s) => typeof s === 'number');
  ok(first >= 0.5 - 1e-6 && first < 0.56, `first minigun shot after the 0.5 s spin-up (got ${first})`);
  const nums = shots.filter((s) => typeof s === 'number');
  ok(Math.abs((nums[10] - nums[0]) / 10 - 0.1) < 0.011, `fire interval ~0.1 s (got ${((nums[10] - nums[0]) / 10).toFixed(3)})`);
  ok(shots.includes(`r:in@${shots[shots.indexOf(nums[79]) + 0] !== undefined ? '' : ''}`) || shots.some((s) => String(s).startsWith('r:in')), 'auto reload after 80 rounds');
  const rin = shots.findIndex((s) => String(s).startsWith('r:in')), rdone = shots.findIndex((s) => String(s).startsWith('r:done'));
  ok(rin === 80 && rdone > rin, `exactly 80 shots before reload (got ${rin})`);
  const tin = +String(shots[rin]).split('@')[1], tdone = +String(shots[rdone]).split('@')[1];
  ok(Math.abs(tdone - tin - 2) < 0.05, `reload takes 2 s (got ${(tdone - tin).toFixed(2)})`);
}

// 4. switches off are inert: an explicit all-off mechanics block gives the same digest as none
{
  const noMech = { ...base }; delete noMech.mechanics;
  ok(run(noMech, { bot: { skill: 1 } }).sim.digest() === a.sim.digest(), 'mechanics omitted == mechanics all off');
}

// 5. soft lose (sample): HP 0 -> gift weapon, zombies frozen, result lost with giftReady
{
  const doc = plaBaseScenario(); doc.mechanics.softLose.enabled = true;
  const r = run(doc, { maxT: 400 });
  ok(r.sim.result === 'lost' && r.sim.giftReady === true, 'soft lose ends with the gift ready');
  ok(r.snap.weapon === 'w87', `gift weapon equipped (got ${r.snap.weapon})`);
  ok(r.log.some((e) => e.type === 'softLose'), 'softLose event');
}

// 6. RapidFire booster: shooting the pickup sets FireRate 0.05 for good
{
  const r = run(base, { bot: { skill: 1 } });
  const boost = r.log.find((e) => e.type === 'booster' && e.kind === 'rapidFire');
  ok(boost && boost.fireRate === 0.05, 'RapidFire collected -> FireRate 0.05');
  ok(r.log.some((e) => e.type === 'booster' && e.kind === 'changeGun'), 'laser pickup -> change to Weapon87');
}

// 7. respawn (WWZ): two revives at 80 % HP before the real loss
{
  const doc = plaBaseScenario(); doc.mechanics.respawn.enabled = true;
  const r = run(doc, { maxT: 600 });
  ok(r.log.filter((e) => e.type === 'respawn').length === 2, `two respawns (got ${r.log.filter((e) => e.type === 'respawn').length})`);
  const first = r.log.find((e) => e.type === 'respawn');
  ok(first && Math.abs(first.hp - 800) < 1e-6, 'respawn at 80 % of 1000 HP');
}

// 8. low HP warning crosses 30 %
{
  const doc = plaBaseScenario(); doc.mechanics.lowHp.enabled = true;
  const r = run(doc, { maxT: 400 });
  ok(r.log.some((e) => e.type === 'hpLow'), 'hpLow event at <= 30 %');
}

console.log(`zh_sim_test ${pass}/${pass + fail}`);
process.exitCode = fail ? 1 : 0;
