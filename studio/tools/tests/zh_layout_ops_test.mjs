// Scenario layout edits of the Scene seam (src/game/index.js sceneSeam.remove / duplicate / addReward, scenario.mjs editRoutes): delete and add zombie
// spawn routes and pickups, keys stay valid after a removal, the last route of a type is kept, an untouched scenario compiles exactly as before, the sim runs.
//   node tools/tests/zh_layout_ops_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScenario, editRoutes, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { zhAdapter } from '../../src/game/index.js';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(STUDIO, p), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const S = zhAdapter.scene;
const spawns = (lv) => S.entries(lv).filter((e) => e.kind === 'spawn');
const run = (lv) => { const sim = createZhSim(compileScenario(lv), { seed: 3 }); for (let i = 0; i < 1500 && !sim.done; i++) sim.step(STEP); return sim; };

const base = J('data/levels/2.json');
// untouched: same paths object, same sim digest
const paths = compileScenario(base).geo.paths;
ok(editRoutes(paths, base.layout) === paths, 'no routesAdd / routesOff: paths returned untouched');
ok(run(base).digest() === run(structuredClone(base)).digest(), 'untouched scenario: deterministic digest');

// remove a spawn route
const lv = structuredClone(base), before = spawns(lv);
const victim = before.find((e) => e.removable);
ok(!!victim, `a removable spawn exists (${before.length} spawns)`);
ok(S.remove(lv, `spawn:${victim.id}`) === true, 'remove a spawn: true');
const after = spawns(lv);
ok(after.length === before.length - 1 && !after.some((e) => e.type === victim.type && e.route === victim.route), 'the route is gone from the entries');
ok(lv.layout.routesOff.includes(`${victim.type}:${victim.route}`), 'layout.routesOff records "type:src"');
// keys of the routes after the removed one still point at their map route (src)
const moved = after.find((e) => e.type === victim.type && typeof e.route === 'number' && e.route > victim.route);
if (moved) {
  S.transformEntry(lv, `spawn:${moved.id}`, { pos: [1, 0, 20] });
  ok(JSON.stringify(lv.layout.spawns[`${moved.type}:${moved.route}`]) === '[1,0,20]', 'moving a later route writes its own map index');
  ok(JSON.stringify(compileScenario(lv).geo.paths[moved.type].find((r) => r.src === moved.route).points[0]) === '[1,0,20]', 'the compiled route starts at the moved point');
}
ok(run(lv).time > 0, 'sim runs with a route removed');

// the last route of a type is kept
const one = structuredClone(base);
for (let guard = 0; guard < 50; guard++) { const e = spawns(one).find((x) => x.type === victim.type && x.removable); if (!e) break; S.remove(one, `spawn:${e.id}`); }
const left = spawns(one).filter((e) => e.type === victim.type);
ok(left.length === 1 && !left[0].removable && S.remove(one, `spawn:${left[0].id}`) === false, 'the last route of a type cannot be removed');
ok(run(one).time > 0, 'sim runs with one route left');

// duplicate a spawn route, then move the copy
const dup = structuredClone(base), n0 = spawns(dup).length, src = spawns(dup)[0];
const key = S.duplicate(dup, `spawn:${src.id}`);
const copy = spawns(dup).find((e) => `spawn:${e.id}` === key);
ok(spawns(dup).length === n0 + 1 && copy && copy.route === 'a0' && copy.type === src.type, `duplicate adds route a0 (${key})`);
ok(Math.abs(copy.pos[0] - (src.pos[0] + 1.5)) < 1e-9, 'the copy starts 1.5 m beside the original');
S.transformEntry(dup, key, { pos: [2, 0, 25] });
ok(JSON.stringify(dup.layout.routesAdd[src.type][0].start) === '[2,0,25]', 'moving the copy writes routesAdd.start');
const cr = compileScenario(dup).geo.paths[src.type].find((r) => r.src === 'a0');
ok(cr && JSON.stringify(cr.points[0]) === '[2,0,25]' && cr.points.length === compileScenario(base).geo.paths[src.type].find((r) => (r.src ?? 0) === src.route).points.length, 'the compiled copy = the original route with its own start');
ok(S.remove(dup, key) === true && spawns(dup).length === n0, 'an added route can be removed again');
ok(run(dup).time > 0, 'sim runs with added routes');

// pickups
const rw = structuredClone(base);
const pick = S.entries(rw).find((e) => e.kind === 'reward');
if (pick) {
  ok(S.remove(rw, `reward:${pick.id}`) === true && !S.entries(rw).some((e) => e.kind === 'reward' && e.type === pick.type), 'remove a pickup: the scenario stops spawning that type');
  const add = S.addableRewards(rw).find((a) => a.type === pick.type);
  ok(!!add, 'the removed pickup type is addable again');
  ok(!!S.addReward(rw, add.key) && S.entries(rw).some((e) => e.kind === 'reward' && e.type === pick.type), 'addReward brings it back');
}
const none = structuredClone(base); for (const r of none.rounds) r.rewards = [];
const opts = S.addableRewards(none);
ok(opts.length === 3, `no pickups: 3 addable types (${opts.map((o) => o.type)})`);
const k = S.addReward(none, opts[0].key);
ok(!!k && none.rounds[0].rewards.length === 1 && S.addableRewards(none).length === 2, 'addReward spawns it once in round 1');
ok(run(none).time > 0, 'sim runs with an added pickup');

console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
