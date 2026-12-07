// Zombie numbers per scenario (Kịch bản › Người chơi › Zombie): doc.zombieStats[kind] = { health, damage, moveSpeed, timeReload } next to doc.weapons.
// A scenario without the key compiles exactly as before, bad values are ignored, an edit reaches the sim.   node tools/tests/zh_zombie_stats_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScenario, zombieType, ZOMBIE_TUNABLE, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(STUDIO, p), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const NURSE = 'bot_zombie_nor_nurse';

ok(ZOMBIE_TUNABLE.join() === 'health,damage,moveSpeed,timeReload', 'the tunable fields');
const base = zombieType(NURSE);
ok(base.health === 200 && base.damage === 15 && base.moveSpeed === 2.5 && base.timeReload === 3, `studio default numbers of the nurse (Zombie_Weapon_Value.md) (${base.health}/${base.damage}/${base.moveSpeed}/${base.timeReload})`);
ok(JSON.stringify(zombieType(NURSE, undefined)) === JSON.stringify(base) && JSON.stringify(zombieType(NURSE, {})) === JSON.stringify(base) && JSON.stringify(zombieType(NURSE, { other: { health: 1 } })) === JSON.stringify(base), 'no / empty / other-kind stats: identical to the PLA zombie');
const bad = zombieType(NURSE, { [NURSE]: { health: 0, damage: -3, moveSpeed: 'fast', timeReload: NaN, unknown: 9 } });
ok(JSON.stringify(bad) === JSON.stringify(base), 'zero, negative, text, NaN and unknown fields are ignored');
const tuned = zombieType(NURSE, { [NURSE]: { health: 250, damage: 40, moveSpeed: 1.2, timeReload: 5 } });
ok(tuned.health === 250 && tuned.damage === 40 && tuned.moveSpeed === 1.2 && tuned.timeReload === 5 && tuned.behaviour === base.behaviour && tuned.key === NURSE, 'every tunable field is applied, the rest of the type is untouched');
ok(zombieType(NURSE, { [NURSE]: { health: 250 } }).damage === 15, 'a partial override keeps the other numbers');
ok(zombieType('bot_zom_bighand').health === 1000 && zombieType('bot_zom_bighand', { [NURSE]: { health: 1 } }).health === 1000, 'the stats of one kind never leak into another');

// compile: a scenario without the key is byte for byte the old compile
const lv = J('data/levels/2.json');
ok(lv.zombieStats === undefined, 'a shipped scenario has no zombieStats');
const A = compileScenario(lv), B = compileScenario({ ...lv, zombieStats: {} });
ok(JSON.stringify(A.zombies) === JSON.stringify(B.zombies), 'empty zombieStats compiles like no key');
const edited = compileScenario({ ...lv, zombieStats: { [NURSE]: { health: 400, moveSpeed: 1 } } });
ok(edited.zombies[NURSE].health === 400 && edited.zombies[NURSE].moveSpeed === 1 && A.zombies[NURSE].health === 200, 'compile applies the edit and does not mutate the input');

// sim: stronger zombies cost the bot more health / time; the digest of the untouched scenario is stable
const run = (doc, n = 2400) => { const sim = createZhSim(compileScenario(doc), { seed: 5 }); sim.setBot({ skill: 1, heal: true }); for (let i = 0; i < n && !sim.done; i++) sim.step(STEP); return sim; };
ok(run(lv).digest() === run(structuredClone(lv)).digest(), 'untouched scenario: deterministic digest');
const strong = run({ ...lv, zombieStats: { [NURSE]: { health: 1500 }, bot_zombie_nor_nurse_mix: { health: 1500 } } });
const norm = run(lv);
ok(strong.digest() !== norm.digest(), 'the edit changes the run');
ok(norm.done && norm.result === 'won', `the shipped scenario is won by the bot (${norm.result} at ${norm.time.toFixed(1)} s)`);
ok(strong.time > norm.time, `tougher zombies take longer (${strong.time.toFixed(1)} s vs ${norm.time.toFixed(1)} s)`);

console.log(`${fail ? 'FAIL' : 'PASS'} zh_zombie_stats_test: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
