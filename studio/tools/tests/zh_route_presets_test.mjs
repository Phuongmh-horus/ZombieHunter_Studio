import fs from 'node:fs';
import assert from 'node:assert/strict';
import { compileScenario, registerMap, withMap, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { exportLevel } from '../../src/game/index.js';

const read = (file) => JSON.parse(fs.readFileSync(new URL(`../../data/${file}`, import.meta.url)));
const maps = read('gameplay/maps/catalog.json');
const presets = new Set(['wwz01_s1', 'wwz03_s3', 'wwz07_s1', 'wwz05_s3', 'wwz08_s1']);
const samples = [read('levels/2.json'), read('levels/3.json')];
const distanceToPlayer = (point, eye) => Math.hypot(point[0] - eye[0], point[2] - eye[2]);

for (const map of maps) {
  const geometry = read(`gameplay/maps/${map.id}.json`);
  registerMap(map.id, geometry);
  for (const sample of samples) {
    const level = withMap(sample, map);
    const compiled = compileScenario(level);
    const exported = compileScenario(await exportLevel(structuredClone(level)));
    for (const { botType } of compiled.rounds.flatMap((round) => round.bots)) {
      const routes = compiled.geo.paths[botType];
      assert.ok(routes.length, `${map.id} ${botType}`);
      const runtimeRoute = ({ points, kinds, spawn, attackPoints, src, drop }) => ({ points, kinds, spawn, attackPoints, src, drop });
      assert.deepEqual(routes.map(runtimeRoute), exported.geo.paths[botType].map(runtimeRoute));
      for (const route of routes) {
        if (presets.has(map.id)) {
          assert.ok(route.preset, `${map.id} ${botType} should use a preset`);
          for (const [i, next] of route.points.slice(1).entries()) {
            assert.ok(distanceToPlayer(next, compiled.geo.eye) <= distanceToPlayer(route.points[i], compiled.geo.eye) + 0.9,
              `${map.id} ${botType} #${route.src} backs away from the player at leg ${i + 1}`);
          }
        } else if (route.playable) {
          const source = geometry.paths[botType][route.src];
          assert.deepEqual(route.points[0], (source.terrain || source).points[0], `${map.id} interpolated a spawn`);
        }
      }
    }
  }
}

for (const [id, type, height] of [
  ['wwz05_s3', 'dogJump', 6],
  ['wwz08_s1', 'fall', 1.8],
  ['wwz08_s1', 'zombieNorwormanmixClim', 1.8],
]) {
  const level = withMap(samples[0], maps.find((map) => map.id === id));
  level.mechanics = { terrain: { enabled: true, flow: false } };
  level.rounds = [{ ...level.rounds[0], bots: [{ zombie: 'bot_zombie_nor_nurse', botType: type, quantity: 1 }], rewards: [] }];
  const sim = createZhSim(compileScenario(level), { seed: 1 });
  let spawned, landed, zombie;
  for (let i = 0; i < 1800 && !sim.done; i++) {
    sim.step(STEP);
    zombie = sim.snapshot().zombies[0] || zombie;
    for (const event of sim.drainEvents()) {
      if (event.type === 'spawn') spawned = zombie.pos.slice();
      if (event.type === 'land') landed = event.pos;
    }
    if (landed && zombie.state === 'attack') break;
  }
  assert.ok(spawned?.[1] > height, `${id} ${type} must start off the ground`);
  assert.ok(landed?.[1] < 0.3, `${id} ${type} must land at street level`);
  assert.equal(zombie?.state, 'attack');
}
console.log('PASS route/export parity for 34 map/order pairs, authored starts, and train/hospital arrivals');
