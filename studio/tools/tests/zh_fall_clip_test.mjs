// test_all: timeout=30
// The fall zombie's arrival clip ("Nhay") falls from +6.3 m by itself (root bone +5 m, animator node +1.3 m, both 0 at the landing). That is right for the arrival state (the clip IS the fall),
// but on a roof route the sim already moves the zombie down its jump leg: the provider then plays the clip in place (UnityAnimator.clip(id, true)), or the zombie is lifted up to 6.3 m
// above its own position when it leaves the roof (user, 2026-12-09).
//   node tools/tests/zh_fall_clip_test.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Vector3, Object3D, AnimationMixer } from 'three';
import { UnityAnimator } from '../../src/game/engine/unity-model.js';
import { compileScenario, registerMap, STEP } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';

const loadData = (p) => JSON.parse(fs.readFileSync(new URL('../../data/' + p, import.meta.url), 'utf8'));
const model = loadData('unity/models/bot_zombie_nor_bikini_Fall.json');
const nodes = model.nodes.map((n, i) => {
  const o = new Object3D();
  o.name = `n${i}`; o.userData.unityName = n.n;
  o.position.fromArray(n.t); o.quaternion.fromArray(n.r); o.scale.fromArray(n.s);
  return o;
});
model.nodes.forEach((n, i) => { if (n.p >= 0) nodes[n.p].add(nodes[i]); });
const assets = { once: (_, make) => make(), clip: async (id) => loadData(`unity/${model.clips[id].tiers.production.file}`) };
const animator = new UnityAnimator(assets, { json: model, nodes, root: nodes[0] }, model.animators[0]);
const nhay = Object.keys(model.clips).find((id) => model.clips[id].name === 'Nhay');
const hip = animator.paths.get('root/hip');
assert.ok(nhay && hip, 'the fall zombie has the Nhay clip and a hip');

const heightAt = async (inPlace, t) => {
  const mixer = new AnimationMixer(nodes[0]), action = mixer.clipAction(await animator.clip(nhay, inPlace)).play();
  action.time = t; mixer.update(0); nodes[0].updateMatrixWorld(true);
  const y = hip.getWorldPosition(new Vector3()).y;
  mixer.stopAllAction(); mixer.uncacheRoot(nodes[0]);
  return y;
};
const late = await heightAt(false, 1.3), restHeight = await heightAt(true, 1.3);
for (const t of [0, 0.3, 0.68]) {
  const full = await heightAt(false, t), flat = await heightAt(true, t);
  assert.ok(Math.abs(flat - restHeight) < 0.9, `in place at ${t} s the hip is ${flat.toFixed(2)} m, never lifted (landing pose ${restHeight.toFixed(2)} m)`);
  if (t === 0) assert.ok(full - late > 5, `the arrival clip itself still falls from height (${full.toFixed(2)} m -> ${late.toFixed(2)} m)`);
}

// the sim side: the fall zombie leaves a roof with a plain, continuous drop on every map that has the route
const catalog = loadData('gameplay/maps/catalog.json');
for (const m of catalog) if (m.id !== 'wwz02') registerMap(m.id, loadData(`gameplay/maps/${m.id}.json`));
const level = loadData('levels/3.json');
let drops = 0;
for (const id of ['wwz08_s1']) {
  const doc = { ...level, map: id, mechanics: { ...level.mechanics, terrain: { enabled: true, flow: false }, tutorialZombie: { enabled: false } } };
  doc.rounds = [{ ...level.rounds[0], bots: [{ zombie: 'bot_zombie_nor_bikini_Fall', botType: 'fall', quantity: 4, interval: 0.3, wait: 0 }], rewards: [] }];
  const sim = createZhSim(compileScenario(doc), { seed: 3 }), last = new Map();
  for (let i = 0; i < 2500 && !sim.done; i++) {
    sim.step(STEP);
    for (const z of sim.snapshot().zombies) {
      const p = last.get(z.id);
      if (p) assert.ok(Math.hypot(...z.pos.map((v, k) => v - p[k])) < 0.5, `${id}: zombie ${z.id} moved ${Math.hypot(...z.pos.map((v, k) => v - p[k])).toFixed(2)} m in one tick (${z.state})`);
      last.set(z.id, z.pos.slice());
    }
    drops += sim.drainEvents().filter((e) => e.type === 'jumpStart').length;
  }
}
assert.ok(drops >= 2, `fall zombies jump off the roof (${drops})`);
console.log(`PASS: fall clip plays in place on jump legs, still falls as the arrival (${drops} sim drops continuous)`);
