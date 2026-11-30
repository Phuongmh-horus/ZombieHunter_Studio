// test_all: timeout=30
// Scene Editor math (node, no browser): Unity <-> three, the view axes, navigation, framing, snapping, transform patches, bounds, the view <-> game camera mapping.
//   node tools/tests/scene_math_test.mjs
import * as M from '../../src/app/modules/scene/scene_math.mjs';

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) n++; else process.exitCode = 1; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const near = (a, b, e = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e);

// ---- Unity <-> three
ok(near(M.u2t([1, 2, 3]), [1, 2, -3]) && near(M.t2u(M.u2t([1, 2, 3])), [1, 2, 3]), 'u2t mirrors z and is its own inverse');
{
  const q = M.eulerToQuat([30, 40, 50]);
  ok(near(M.qt2u(M.qu2t(q)), q), 'the quaternion mirror is its own inverse');
  // a Unity rotation applied to a Unity vector equals the mirrored rotation applied to the mirrored vector
  const v = [1, 2, 3], a = M.u2t(M.qrot(q, v)), b = M.qrot(M.qu2t(q), M.u2t(v));
  ok(near(a, b), `rotation commutes with the mirror (${a.map((x) => x.toFixed(3))})`);
  ok(near(M.qmul(q, M.qinv(q)), [0, 0, 0, 1]), 'q * q^-1 = identity');
}

// ---- view axes: the camera basis is orthonormal and matches the Unity Euler convention
for (const [yaw, pitch] of [[0, 0], [0.45, -0.32], [-2, 0.7], [Math.PI / 2, 0]]) {
  const f = M.fwdOf(yaw, pitch), r = M.rightOf(yaw), u = M.upOf(yaw, pitch);
  ok(Math.abs(M.len(f) - 1) < 1e-9 && Math.abs(M.len(u) - 1) < 1e-9 && Math.abs(M.dot(f, r)) < 1e-9 && Math.abs(M.dot(f, u)) < 1e-9, `orthonormal basis at yaw ${yaw} pitch ${pitch}`);
}
ok(near(M.fwdOf(0, 0), [0, 0, -1]) && near(M.fwdOf(0, -Math.PI / 2), [0, -1, 0]), 'yaw 0 looks down three -z (Unity +z); pitch -90 looks straight down');
{
  const s3 = { pivot: [1, 2, 3], yaw: 0.6, pitch: -0.4, dist: 10 };
  ok(near(M.add(M.eyeOf(s3), M.mul(M.fwdOf(0.6, -0.4), 10)), s3.pivot), 'eye + forward * dist = pivot');
}

// ---- navigation
{
  const s3 = { pivot: [0, 4, -19], yaw: 0.45, pitch: -0.32, dist: 22 }, eye0 = M.eyeOf(s3);
  const l = M.look(s3, 40, -25);
  ok(near(M.eyeOf(l), eye0, 1e-9) && l.yaw < s3.yaw && l.pitch > s3.pitch, 'look: the eye stays, the view turns (drag right = turn right, drag up = look up)');
  const o = M.orbit(s3, 40, -25);
  ok(near(o.pivot, s3.pivot) && M.len(M.sub(M.eyeOf(o), s3.pivot)) - 22 < 1e-9, 'orbit: the pivot stays, the eye keeps its distance');
  ok(M.look(s3, 0, -1e6).pitch === M.PITCH_LIMIT && M.orbit(s3, 0, 1e6).pitch === -M.PITCH_LIMIT, 'pitch is clamped to +-1.55 rad');
  const p = M.pan(s3.pivot, s3.yaw, s3.pitch, 10, 0, 0.1);
  ok(near(M.sub(p, s3.pivot), M.mul(M.rightOf(s3.yaw), -1), 1e-9), 'pan: dragging right moves the scene right (the pivot goes left)');
  ok(M.zoom3(22, Math.exp(0.0012 * 100)) > 22 && M.zoom3(0.31, 0.1) === 0.3 && M.zoom3(790, 10) === 800, 'zoom3 grows with the wheel and is clamped 0.3 .. 800');
  ok(M.wheelFactor(100) > 1 && M.wheelFactor(-100) < 1 && M.wheelFactor(1e6) === M.wheelFactor(240), 'wheelFactor is clamped');
  const cam = M.PLANES.top, s2 = { pivot: [0, 0, 0], half: 9 };
  const z = M.zoom2(s2, 0.5, [0.5, 0.25], 2, cam.yaw, cam.pitch);
  ok(z.half === 4.5, 'zoom2 scales half');
  // the point under the cursor stays: world = pivot + right * ndc.x * half * asp + up * ndc.y * half
  const at = (s) => M.add(M.add(s.pivot, M.mul(M.rightOf(cam.yaw), 0.5 * s.half * 2)), M.mul(M.upOf(cam.yaw, cam.pitch), 0.25 * s.half));
  ok(near(at(s2), at(z), 1e-9), 'zoom2 keeps the point under the cursor');
  const keys = new Set(['w']);
  const f1 = M.fly(s3, keys, 0.5), f2 = M.fly(s3, keys, 0.5, true);
  ok(Math.abs(M.len(M.sub(f1.pivot, s3.pivot)) - 3) < 1e-9 && Math.abs(M.len(M.sub(f2.pivot, s3.pivot)) - 9) < 1e-9, 'fly: 6 m/s, Shift 18 m/s');
  ok(M.fly(s3, new Set(), 1) === s3 && M.fly(s3, new Set(['w', 's']), 1) === s3, 'fly: no key (or opposite keys) = no move');
  ok(near(M.fly(s3, new Set(['e']), 1).pivot, [0, 10, -19]) && near(M.fly(s3, new Set(['q']), 1).pivot, [0, -2, -19]), 'fly: E goes up, Q goes down');
  ok(Math.abs(M.nearYaw(3, -3) - (2 * Math.PI - 3)) < 1e-9, 'nearYaw takes the short way round');
  ok(M.unitsPerPx3(10, 60, 600) > 0 && M.unitsPerPx2(9, 600) === 0.03, 'units per pixel');
}

// ---- entries: oriented bounds, framing
{
  const e = { kind: 'obj', id: 1, pos: [1, 2, 3], size: [2, 1, 4] };
  const r = M.rectOf([e]);
  ok(near(r.min, [0, 1.5, 1]) && near(r.max, [2, 2.5, 5]), 'rectOf an unrotated box');
  const turned = M.rectOf([{ ...e, rot: [0, 90, 0] }]);
  ok(near(turned.min, [-1, 1.5, 2], 1e-9) && near(turned.max, [3, 2.5, 4], 1e-9), `rectOf follows the rotation (${turned.min.map((x) => x.toFixed(2))})`);
  const sc = M.rectOf([{ ...e, scale: [2, 1, 0.5] }]);
  ok(near(sc.max, M.add(e.pos, [2, 0.5, 1]), 1e-9), 'rectOf follows the scale');
  const off = M.boxOf({ kind: 'o', id: 0, pos: [0, 0, 0], offset: [0, 1, 0], rot: [0, 0, 90] });
  ok(near(off.c, [-1, 0, 0], 1e-9), 'the box offset turns with the entry (roll 90: +y -> -x)');
  ok(M.rectOf([]) === null && M.rectOf([{ kind: 'o', id: 0, pos: [1, 1, 1] }]).min[0] === 0.5, 'no entries = null; a default box is 1 m');
  const fr = M.frameRect({ min: [-5, 0, 0], max: [5, 2, 4] }, 60, 1);
  ok(near(fr.pivot, [0, 1, -2]) && fr.dist > 0 && fr.half > 0, 'frameRect: the pivot is the centre in three space');
  ok(M.frameRect({ min: [0, 0, 0], max: [0, 0, 0] }, 60).dist > 0, 'frameRect of a point still has a distance (radius >= 0.6)');
  ok(M.inRect([5, 5], { x0: 0, x1: 10, y0: 0, y1: 10 }) && !M.inRect([11, 5], { x0: 0, x1: 10, y0: 0, y1: 10 }), 'inRect');
}

// ---- snapping + patches
ok(M.snap(0.74, 0.5) === 0.5 && M.snap(0.76, 0.5) === 1 && M.snap(3, 0) === 3, 'snap rounds to the step; step 0 = off');
{
  const d = M.snapDelta([0.3, 2, 1], [0.4, 0.4, 0.4], 0.5);
  ok(near(d, [0.2, 0.5, 0.5], 1e-9), `snapDelta: anchor + delta lands on the grid (${d})`);
  const l = M.snapDelta([0.3, 2.2, 1], [0.4, 0.4, 0.4], 0.5, true);
  ok(l[1] === 0, 'snapDelta with lockY keeps the height');
}
{
  const starts = [{ kind: 'o', id: 0, pos: [0, 0, 0] }, { kind: 'o', id: 1, pos: [2, 0, 0], scalable: false }];
  const t = M.translatePatches(starts, [1, 2, 3]);
  ok(t[0].key === 'o:0' && near(t[0].patch.pos, [1, 2, 3]) && near(t[1].patch.pos, [3, 2, 3]), 'translatePatches');
  const dq = M.eulerToQuat([0, 90, 0]);
  const r = M.rotatePatches(starts, dq, [1, 0, 0]);
  ok(near(r[0].patch.rot, [0, 90, 0]) && near(r[0].patch.pos, [1, 0, 1], 1e-3) && near(r[1].patch.pos, [1, 0, -1], 1e-3), `rotatePatches around a centre turns positions and angles (${r.map((p) => p.patch.pos)})`);
  const one = M.rotatePatches(starts.slice(0, 1), dq, null);
  ok(near(one[0].patch.rot, [0, 90, 0]) && one[0].patch.pos === undefined, 'rotatePatches without a centre keeps the position');
  const s = M.scalePatches(starts, [2, 1, 0.5]);
  ok(s.length === 1 && near(s[0].patch.scale, [2, 1, 0.5]), 'scalePatches skips entries with scalable === false');
  ok(near(M.scalePatches([{ kind: 'o', id: 0, pos: [0, 0, 0], scale: [1, 1, 1] }], [0, 0, 0])[0].patch.scale, [0.01, 0.01, 0.01]), 'scalePatches never goes below 0.01');
  // composition: rotating by dq twice equals rotating by dq*dq
  const a = M.rotatePatches([{ kind: 'o', id: 0, pos: [0, 0, 0], rot: [0, 90, 0] }], dq, null)[0].patch.rot;
  ok(near(a, [0, 180, 0], 1e-3), 'rotatePatches composes with the entry rotation');
  const pd = M.proxyDelta([0, 0, 0], [0, 0, 0, 1], [1, 2, 3], [0, 0, 0, 1]);
  ok(near(pd.du, [1, 2, -3]) && near(pd.dq, [0, 0, 0, 1]), 'proxyDelta: a three move is the mirrored Unity move');
  // a three-space yaw of +90 deg about y is a Unity yaw of -90 deg about y ... check through the mirror
  const half = Math.SQRT1_2, pr = M.proxyDelta([0, 0, 0], [0, 0, 0, 1], [0, 0, 0], [0, half, 0, half]);
  ok(near(M.quatToEuler(pr.dq), [0, -90, 0], 1e-3), `proxyDelta turns a three +90 deg yaw into Unity -90 deg (${M.quatToEuler(pr.dq)})`);
}

// ---- view <-> game camera
{
  for (const [yaw, pitch] of [[0, 0], [0.45, -0.32], [-1.2, 0.5], [3, -0.9]]) {
    const s3 = { pivot: [1, 3, -5], yaw, pitch, dist: 12 }, cam = M.viewToCam(s3), back = M.camToView({ ...cam }, 12);
    ok(near([back.yaw, back.pitch], [yaw, pitch], 1e-3) && near(back.pivot, s3.pivot, 1e-2), `viewToCam / camToView round trip (yaw ${yaw}, pitch ${pitch})`);
    // the Unity Euler of the Cam looks where the three camera looks
    ok(near(M.camForward(cam.rotation), M.fwdOf(yaw, pitch), 1e-3), `the Cam rotation looks along the view direction (${M.camForward(cam.rotation).map((x) => x.toFixed(3))})`);
    ok(near(cam.position, M.u2t(M.eyeOf(s3)), 1e-3), 'the Cam position is the eye in Unity space');
  }
  const c = M.viewToCam({ pivot: [0, 0, 0], yaw: 0.5, pitch: -0.2, dist: 10 });
  ok(c.rotation[2] === 0 && c.rotation[0] > 0 && c.rotation[1] < 0, 'looking down gives a positive Unity pitch; turning left of three gives a negative Unity yaw');
}

console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} checks`);
