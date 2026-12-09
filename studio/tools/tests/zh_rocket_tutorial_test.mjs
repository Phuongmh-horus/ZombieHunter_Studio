// test_all: timeout=20
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileScenario } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { hudScope } from '../../src/game/hud.mjs';

const load = (n) => JSON.parse(readFileSync(new URL(`../../data/levels/${n}.json`, import.meta.url)));

function scenario(n, points) {
  const doc = load(n);
  doc.rounds[0] = { bots: [], rewards: [] };
  doc.player.view.init = [0, 0];
  doc.mechanics.roundGift.enabled = false;
  doc.mechanics.tutorialZombie.enabled = false;
  doc.mechanics.terrain.flow = false;
  const C = compileScenario(doc);
  const [bot] = C.rounds[1].bots;
  C.rounds[1].bots = [{ ...bot, quantity: 1, startFrac: 0 }];
  const zombie = C.zombies[bot.zombie];
  zombie.haveStart = false;
  zombie.moveSpeed = 2;
  if (zombie.boss) Object.assign(zombie.boss, { startFrac: 0, cutsceneSec: 0.5 });
  C.geo.paths[bot.botType] = [{ points }];
  return C;
}

function stepUntil(sim, predicate) {
  for (let i = 0; i < 1200; i++) {
    sim.step(0.02);
    const snap = sim.snapshot();
    if (predicate(snap)) return snap;
  }
  assert.fail('Timed out waiting for the expected game state');
}

{
  const point2 = [0, 0, 8];
  const C = scenario(2, [[0, 0, 14], [0, 0, 11], point2, [0, 0, 5]]);
  C.mech.missileSupport.damage = 0;
  const sim = createZhSim(C);
  const hud = (snap) => hudScope(snap, null, C, {});
  stepUntil(sim, (snap) => snap.zombies.length);
  assert.equal(sim.snapshot().missileUnlocked, false);
  sim.input({ type: 'ui', action: 'missile' });
  assert.equal(sim.snapshot().missilesLeft, 2);
  const firstWaypoint = stepUntil(sim, (snap) => snap.zombies[0].pos[2] <= 11.1);
  assert.equal(firstWaypoint.missileUnlocked, false);
  const guide = stepUntil(sim, (snap) => snap.frozen === 'rocket');
  assert.equal(guide.missileUnlocked, true);
  assert.ok(Math.abs(guide.zombies[0].pos[2] - point2[2]) < 0.1);
  sim.input({ type: 'ui', action: 'missile' });
  assert.equal(sim.snapshot().frozen, null);
  assert.equal(sim.snapshot().missilesLeft, 1);
  assert.equal(hud(sim.snapshot()).missileCool, true);
  const ready = stepUntil(sim, (snap) => snap.missileCd === 0);
  assert.equal(hud(ready).missileOn, true);
  assert.equal(hud(ready).missileCool, false);
  sim.input({ type: 'ui', action: 'missile' });
  const more = stepUntil(sim, (snap) => snap.missileMore);
  assert.equal(hud(more).missileOn, false);
  assert.equal(hud(more).missileMore, true);
}

{
  const point2 = [0, 0, 8];
  const C = scenario(3, [[4, 0, 20], [0, 0, 11], point2, [0, 0, 5]]);
  C.geo.occluders = [{ k: 'box', c: [1.5, 2, 9], h: [2, 2, 0.5], q: [0, 0, 0, 1] }];
  const sim = createZhSim(C, {
    getAspect: () => 1,
    worldOccludes: (_, target) => target[2] > 8.8,
  });
  const spawn = stepUntil(sim, (snap) => snap.zombies.length);
  assert.equal(spawn.cutscene, null);
  assert.equal(spawn.missileUnlocked, false);
  const warning = stepUntil(sim, (snap) => snap.cutscene);
  assert.equal(warning.cutscene.id, spawn.zombies[0].id);
  assert.ok(warning.zombies[0].pos[2] <= 8.8);
  sim.step(0.02);
  assert.deepEqual(sim.snapshot().zombies[0].pos, warning.zombies[0].pos);
  assert.equal(warning.missileUnlocked, false);
  const guide = stepUntil(sim, (snap) => snap.frozen === 'rocket');
  assert.ok(guide.zombies[0].pos[2] <= point2[2] + 0.1);
  assert.equal(guide.cutscene, null);
  sim.input({ type: 'ui', action: 'missile' });
  for (let i = 0; i < 100; i++) sim.step(0.02);
  assert.equal(sim.drainEvents().filter((e) => e.type === 'cutscene').length, 1);
}

{
  const C = scenario(3, [[8, 0, 20], [0, 0, 10], [0, 0, 5]]);
  const sim = createZhSim(C);
  assert.equal(stepUntil(sim, (snap) => snap.zombies.length).cutscene, null);
  const warning = stepUntil(sim, (snap) => snap.cutscene);
  assert.ok(warning.zombies[0].pos[0] < 8);
  assert.equal(warning.missileUnlocked, false);
}

{
  const C = scenario(2, [[0, 0, 20], [0, 0, 18], [0, 0, 17], [0, 0, 5]]);
  C.rounds[1].bots[0].startFrac = 0.8;
  const sim = createZhSim(C);
  const spawn = stepUntil(sim, (snap) => snap.zombies.length);
  assert.equal(spawn.zombies[0].pos[2], 18);
  assert.equal(spawn.missileUnlocked, false);
  const guide = stepUntil(sim, (snap) => snap.frozen === 'rocket');
  assert.ok(Math.abs(guide.zombies[0].pos[2] - 17) < 0.1);
}

{
  const point1 = [17, 0, 16], point2 = [16, 0, 12];
  const C = scenario(3, [[18, 0, 19], point1, point2, [15, 0, 8]]);
  const sim = createZhSim(C, { getAspect: () => 0.5 });
  const spawn = stepUntil(sim, (snap) => snap.zombies.length);
  assert.equal(spawn.cutscene, null);
  const warning = stepUntil(sim, (snap) => snap.cutscene);
  assert.ok(Math.hypot(...warning.zombies[0].pos.map((v, i) => v - point1[i])) < 0.1);
  assert.equal(warning.missileUnlocked, false);
  const guide = stepUntil(sim, (snap) => snap.frozen === 'rocket');
  assert.equal(guide.cutscene, null);
  assert.ok(Math.hypot(...guide.zombies[0].pos.map((v, i) => v - point2[i])) < 0.1);
  assert.ok(Math.abs(guide.camYaw - warning.camYaw) > 30);
  assert.equal(guide.hp, spawn.hp);
}

{
  const C = scenario(3, [[18, 0, 19], [17, 0, 16], [16, 0, 12]]);
  C.mech.missileSupport.enabled = false;
  let behindWall = true;
  const sim = createZhSim(C, { worldOccludes: () => behindWall });
  const spawn = stepUntil(sim, (snap) => snap.zombies.length);
  for (let i = 0; i < 600; i++) sim.step(0.02);
  assert.equal(sim.snapshot().cutscene, null);
  assert.equal(sim.snapshot().hp, spawn.hp);
  assert.equal(sim.drainEvents().some((e) => e.type === 'bossSkill' || e.type === 'ogreRoar'), false);
  behindWall = false;
  stepUntil(sim, (snap) => snap.cutscene);
  stepUntil(sim, (snap) => !snap.cutscene);
  assert.equal(sim.snapshot().frozen, null);
}

console.log('Rocket and boss introduction: 6/6 regression cases passed');
