// test_all: timeout=30
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compileScenario, registerMap, withMap } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { jumpPoint, jumpTime } from '../../src/game/sim/terrain.mjs';
import { addWaypoint, removeWaypoint, routeOf } from '../../src/game/sim/routes.mjs';

const load = (file) => JSON.parse(fs.readFileSync(new URL('../../data/' + file, import.meta.url)));
const catalog = load('gameplay/maps/catalog.json');
for (const entry of catalog) registerMap(entry.id, load(`gameplay/maps/${entry.id}.json`));

for (const stage of [2, 3]) {
  const sample = load(`levels/${stage}.json`);
  for (const map of catalog) {
    const doc = withMap(sample, map);
    const compiled = compileScenario(doc);
    assert.equal(compiled.rounds.length, 2);
    assert.equal(compiled.rounds[1].bots.filter((b) => ['bot_zom_bighand', 'boss_zom_ogre_optimize'].includes(b.zombie)).reduce((n, b) => n + b.quantity, 0), stage === 2 ? 2 : 1);
    assert.equal(compiled.mech.terrain.jump.freeFallAbove, map.mapNo === 7 ? 8 : 0);
    for (const { botType } of compiled.rounds.flatMap((round) => round.bots)) {
      assert.ok(compiled.geo.paths[botType]?.length, `${map.id}: ${botType}`);
      for (const route of compiled.geo.paths[botType]) if (route.kinds) assert.equal(route.kinds.length, route.points.length - 1);
    }
  }
}

const pla = withMap(load('levels/2.json'), catalog.find((m) => m.id === 'wwz02'));
pla.rounds[0].bots.push({ zombie: 'bot_zombie_nor_bikini_Fall', botType: 'zombieNornurse', quantity: 2, wait: 0, interval: 0.5, onKill: null, notCount: false, off: false });   // the only PLA arrival pose left is the roof fall
const scene = compileScenario(pla);
assert.ok(!scene.geo.paths.sewer && !scene.geo.paths.zombieNorCrawl, 'sewer / crawl routes were removed with crawl_bikini');
const idle = createZhSim(scene, { seed: 1 });
const poses = new Set();
for (let i = 0; i < 850; i++) {
  idle.step(0.02);
  for (const z of idle.snapshot().zombies) if (z.pose) poses.add(z.pose);
}
assert.deepEqual([...poses], ['fall']);   // emerge (crawl_bikini) and descend (woman_mixTestClim) were removed 2026-12-07

const switchedOff = structuredClone(pla);
switchedOff.mechanics.terrain.arrival = { fall: false };
const inactive = createZhSim(compileScenario(switchedOff), { seed: 1 });
for (let i = 0; i < 850; i++) {
  inactive.step(0.02);
  assert.ok(inactive.snapshot().zombies.every((z) => !z.pose && z.state !== 'arrive'));
}

const roof = withMap(load('levels/2.json'), catalog.find((m) => m.id === 'wwz07_s1'));
const pool = 'zombieNorwormanmixClim', roofRoute = compileScenario(roof).geo.paths[pool][0].src;
const before = routeOf(roof, pool, roofRoute).kinds.slice();
const i = before.indexOf('jump');
assert.ok(i >= 0);
assert.equal(addWaypoint(roof, pool, roofRoute, i), i + 1);
assert.equal(routeOf(roof, pool, roofRoute).kinds[i + 1], 'jump');
assert.ok(removeWaypoint(roof, pool, roofRoute, i + 1));
assert.deepEqual(routeOf(roof, pool, roofRoute).kinds, before);
const config = compileScenario(roof).mech.terrain.jump;
assert.equal(jumpTime([0, 0, 0], [10, 0, 0], config), 2);
assert.equal(jumpPoint([0, 0, 0], [10, 0, 0], 0.4, config)[1], 1.5);
assert.equal(jumpPoint([0, 10, 0], [10, 0, 0], 0.5, config)[1], 7.5);

console.log('PASS: 34 map/scenario setups, PLA arrival states, edited route kinds and jump profiles');
