// node --test tests/ : the game-camera resolver and the Unity <-> three camera conversion
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyUnityCamera, unityCameraOf, resolveGameCamera, fitGameCamera } from '../scripts/unity-camera.mjs';

const near = (a, b, e = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < e);
const level = { pos: [0, 120, -30], rot: [75, 0, 0], size: 18 };

test('no override = the level camera', () => {
  const G = resolveGameCamera({}, level);
  assert.equal(G.projection, 'ortho'); assert.equal(G.size, 18);
  assert.ok(near(G.pos, level.pos) && near(G.rot, level.rot));
});

test('override field by field, bad values fall back or clamp', () => {
  const G = resolveGameCamera({ projection: 'perspective', fov: 35, rot: [60, 10, 0] }, level);
  assert.equal(G.projection, 'perspective'); assert.equal(G.fov, 35);
  assert.ok(near(G.rot, [60, 10, 0]) && near(G.pos, level.pos));
  const bad = resolveGameCamera({ fov: -5, size: 'x', pos: [1, 2], projection: 'fisheye' }, level);
  assert.equal(bad.fov, 1); assert.equal(bad.size, 18); assert.equal(bad.projection, 'ortho'); assert.ok(near(bad.pos, level.pos));
});

test('Unity rx 75 looks down and forward (+z in Unity = -z in three)', () => {
  const cam = new THREE.PerspectiveCamera(), r = 75 * Math.PI / 180;
  applyUnityCamera(THREE, cam, [0, 120, -30], [75, 0, 0]);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
  assert.ok(near(fwd.toArray(), [0, -Math.sin(r), -Math.cos(r)]));
  assert.ok(near(up.toArray(), [0, Math.cos(r), -Math.sin(r)]));
  assert.ok(near(cam.position.toArray(), [0, 120, 30]));
});

test('round trip unity -> three -> unity, including yaw and roll', () => {
  const cam = new THREE.PerspectiveCamera();
  for (const [pos, rot] of [[[3, 40, -12], [50, 25, 5]], [[-7, 9, 4], [10, -120, -30]], [[0, 5, 0], [89, 0, 0]]]) {
    applyUnityCamera(THREE, cam, pos, rot);
    const back = unityCameraOf(THREE, cam);
    assert.ok(near(back.pos, pos, 0.01) && near(back.rot, rot, 0.01), JSON.stringify({ pos, rot, back }));
  }
});

test('ortho keeps the vertical size, width follows the aspect', () => {
  const cam = new THREE.OrthographicCamera();
  fitGameCamera(THREE, cam, resolveGameCamera({}, level), 0.5);
  assert.equal(cam.top, 18); assert.equal(cam.bottom, -18); assert.equal(cam.right, 9);
});
