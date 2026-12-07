// test_all: timeout=20
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Vector3, Object3D, AnimationMixer, AnimationClip, VectorKeyframeTrack, QuaternionKeyframeTrack } from 'three';

const cases = [
  ['bot_zombie_nor_bikini_Fall', [[0, 6.47], [0.41, 2.28], [0.68, 0.48]]],
  ['bot_zombie_nor_woman_mixTestClim', [[0, 5.13], [1.87, 3.89]]],
  ['bot_zombie_nor_crawl_bikini', [[0, -0.98], [0.76, -0.21], [1.52, 0.18], [5.07, 0.95]]],
];
const load = (path) => JSON.parse(fs.readFileSync(new URL('../../data/unity/' + path, import.meta.url), 'utf8'));

// Match provider.holder and UnityAnimator's bindings without loading mesh buffers or WebGL.
for (const [id, samples] of cases) {
  const model = load(`models/${id}.json`);
  const animator = model.animators[0];
  const state = animator.controller.layers[0].states.find((s) => s.name === 'zom_nhayxuong');
  const clip = load(model.clips[state.motion].tiers.production.file);
  const nodes = model.nodes.map((n, i) => {
    const object = new Object3D();
    object.name = `node${i}`;
    object.position.fromArray(n.t);
    object.quaternion.fromArray(n.r);
    object.scale.fromArray(n.s);
    return object;
  });
  model.nodes.forEach((n, i) => { if (n.p >= 0) nodes[n.p].add(nodes[i]); });
  nodes[0].position.set(0, 0, 0);
  nodes[0].quaternion.identity();

  const paths = new Map();
  function bind(i, path) {
    paths.set(path, nodes[i]);
    model.nodes.forEach((n, j) => { if (n.p === i) bind(j, path ? `${path}/${n.n}` : n.n); });
  }
  bind(animator.node, '');
  const tracks = clip.tracks.flatMap((track) => {
    const node = paths.get(track.path);
    const Track = track.prop === 'quaternion' ? QuaternionKeyframeTrack : VectorKeyframeTrack;
    return node ? [new Track(`${node.name}.${track.prop}`, track.times, track.values)] : [];
  });
  const mixer = new AnimationMixer(nodes[0]);
  const action = mixer.clipAction(new AnimationClip(clip.name, clip.duration, tracks)).play();
  const [, hip] = [...paths].find(([path]) => /(?:^|\/)(Hips|hip)$/i.test(path));
  for (const [time, expected] of samples) {
    action.time = Math.min(time, clip.duration - 1e-5);
    mixer.update(0);
    nodes[0].updateMatrixWorld(true);
    const height = hip.getWorldPosition(new Vector3()).y;
    assert.ok(Math.abs(height - expected) <= 0.15, `${id} ${clip.name} at ${time}s: ${height}m, expected ${expected}m`);
  }
}
console.log('PASS: 9 Unity hip-height samples within 0.15 m');
