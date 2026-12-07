// test_all: timeout=20
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compileScenario, registerMap } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { BOSS_SKILLS, OGRE_SKILLS, bigHandClipTime, ogreClipTime } from '../../src/game/sim/p2.mjs';

for (const skill of BOSS_SKILLS) {
  for (const [i, hit] of skill.hits.entries()) {
    assert.ok(Math.abs(bigHandClipTime(hit, skill) - [0.6667, 1.5333][i]) < 1e-6);
  }
}
for (const skill of OGRE_SKILLS) {
  assert.ok(Math.abs(ogreClipTime(1 / skill.rate + skill.cue - 1, skill.rate) - skill.cue) < 1e-6);
}

const load = (file) => JSON.parse(fs.readFileSync(new URL('../../data/' + file, import.meta.url)));
for (const map of ['wwz01_s1', 'wwz02']) {
  registerMap(map, load(`gameplay/maps/${map}.json`));
  const doc = { ...load('levels/3.json'), map };
  doc.rounds = [doc.rounds[1]];
  doc.mechanics.tutorialZombie.enabled = false;
  doc.mechanics.bossFight.cutsceneSec = 0;
  doc.mechanics.roundGift.enabled = false;
  const sim = createZhSim(compileScenario(doc), { seed: 2 });
  const events = [];
  for (let i = 0; i < 2700; i++) {
    sim.step(0.02);
    for (const event of sim.drainEvents()) events.push(event);
  }
  assert.ok(events.some((e) => e.type === 'bossWeak' && e.on), map);
  assert.ok(events.some((e) => e.type === 'bossSlow' && e.on), map);
  for (const hit of events.filter((e) => e.type === 'bossHit')) {
    assert.ok(events.some((e) => e.type === 'playerHit' && e.t === hit.t), map);
  }
  assert.ok(events.some((e) => e.type === 'bossHit'), map);
  if (map === 'wwz02') {
    const swing = events.find((e) => e.type === 'bossAttack' && e.skill === 'swing');
    const hits = events.filter((e) => e.type === 'ogreBlast' && e.t > swing.t).slice(0, 3);
    assert.equal(hits.length, 3);
    for (const [i, hit] of hits.entries()) {
      assert.ok(Math.abs(hit.t - swing.t - (1 / 0.3 + 0.3333334 + i * 0.6)) <= 0.020001);
    }
  }
}
console.log('PASS: Big Hand contact frames, Ogre blast cues, weak points, slow-mo and damage events');
