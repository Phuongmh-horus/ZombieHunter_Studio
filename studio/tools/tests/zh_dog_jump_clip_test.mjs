// test_all: timeout=30
// The dog's jump clips carry a baked +7 m on their `root` bone (jump_start holds 7, jump_onair falls 7 -> 0); the sim already flies the dog from the jump node to the landing node,
// so the animator must not add that height again (user, 2026-12-09: on wwz07_s1 the dog snapped back up to the old, high jump node when the jump started).
//   node tools/tests/zh_dog_jump_clip_test.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Vector3, Object3D, AnimationMixer } from 'three';
import { UnityAnimator } from '../../src/game/engine/unity-model.js';

const load = (p) => JSON.parse(fs.readFileSync(new URL('../../data/unity/' + p, import.meta.url), 'utf8'));
const model = load('models/bot_zom_dog_suicide.json');
const nodes = model.nodes.map((n, i) => {
  const o = new Object3D();
  o.name = `n${i}`; o.userData.unityName = n.n;
  o.position.fromArray(n.t); o.quaternion.fromArray(n.r); o.scale.fromArray(n.s);
  return o;
});
model.nodes.forEach((n, i) => { if (n.p >= 0) nodes[n.p].add(nodes[i]); });
const assets = { once: (_, make) => make(), clip: async (id) => load(model.clips[id].tiers.production.file) };
const animator = new UnityAnimator(assets, { json: model, nodes, root: nodes[0] }, model.animators[0]);
const byName = (name) => Object.keys(model.clips).find((id) => model.clips[id].name === name);
const rootNode = animator.paths.get('root');
assert.ok(rootNode, 'the dog has a `root` bone');
nodes[0].updateMatrixWorld(true);
const restY = rootNode.getWorldPosition(new Vector3()).y;

let checked = 0;
for (const name of ['bot_zom_dog_jump_start_Fixed', 'bot_zom_dog_jump_onair_Fixed', 'bot_zom_dog_jump_landing_Fixed', 'bot_zom_dog_run_Fixed']) {
  const id = byName(name), clip = await animator.clip(id);
  assert.ok(clip.tracks.length > 0, `${name} still animates the skeleton`);
  const mixer = new AnimationMixer(nodes[0]), action = mixer.clipAction(clip).play();
  for (const t of [0, clip.duration * 0.5, clip.duration - 1e-4]) {
    action.time = t; mixer.update(0); nodes[0].updateMatrixWorld(true);
    const y = rootNode.getWorldPosition(new Vector3()).y;
    assert.ok(Math.abs(y - restY) < 0.5, `${name} at ${t.toFixed(2)} s: root bone ${y.toFixed(2)} m, rest ${restY.toFixed(2)} m (no baked drop height)`);
    checked++;
  }
  mixer.stopAllAction();
}
console.log(`PASS: dog jump clips keep the root bone at its rest height (${checked} samples)`);

// ---- every map with a dog jump route: the sim carries the dog from its jump node to the landing node without a single teleport, so the visible height is the sim's alone
const { compileScenario, registerMap, STEP } = await import('../../src/game/sim/scenario.mjs');
const { createZhSim } = await import('../../src/game/sim/sim.mjs');
const loadData = (p) => JSON.parse(fs.readFileSync(new URL('../../data/' + p, import.meta.url), 'utf8'));
const catalog = loadData('gameplay/maps/catalog.json');
for (const m of catalog) if (m.id !== 'wwz02') registerMap(m.id, loadData(`gameplay/maps/${m.id}.json`));
const level = loadData('levels/3.json');
let jumps = 0;
for (const id of ['wwz05_s1', 'wwz05_s3', 'wwz07_s1', 'wwz07_s3', 'wwz08_s1']) {
  const routeKinds = Object.fromEntries(loadData(`gameplay/maps/${id}.json`).paths.dogJump.map((r, i) => [`dogJump:${i}`, r.kinds]));   // keeps the map's own (high) routes next to the presets
  const doc = { ...level, map: id, layout: { routeKinds }, mechanics: { ...level.mechanics, terrain: { enabled: true, flow: false }, tutorialZombie: { enabled: false } } };
  doc.rounds = [{ ...level.rounds[0], bots: [{ zombie: 'bot_zom_dog_suicide', botType: 'dogJump', quantity: 10, interval: 0.2, wait: 0 }], rewards: [] }];
  const sim = createZhSim(compileScenario(doc), { seed: 3 }), last = new Map(), seen = new Set(), done = new Set();
  for (let i = 0; i < 4000 && !sim.done && done.size < 10; i++) {
    sim.step(STEP);
    for (const z of sim.snapshot().zombies) {
      const p = last.get(z.id);
      if (p) assert.ok(Math.hypot(...z.pos.map((v, k) => v - p[k])) < 0.5, `${id}: dog ${z.id} moved ${Math.hypot(...z.pos.map((v, k) => v - p[k])).toFixed(2)} m in one tick (${z.state}) at ${z.pos.map((v) => v.toFixed(1))}`);
      last.set(z.id, z.pos.slice());
      if (z.state === 'attack') done.add(z.id);
    }
    for (const e of sim.drainEvents()) if (e.type === 'jumpStart') {
      const p = last.get(e.id);
      assert.ok(p && Math.hypot(...e.from.map((v, k) => v - p[k])) < 0.3, `${id}: dog ${e.id} jumps from where it stands`);
      seen.add(e.id); jumps++;
    }
  }
  assert.ok(seen.size >= 2 && done.size === 10, `${id}: the dogs jump (${seen.size}) and all reach the player (${done.size}/10)`);
}
console.log(`PASS: ${jumps} dog jumps on 5 maps stay continuous`);
