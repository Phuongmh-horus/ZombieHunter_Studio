// Pure math of the Scene Editor (no DOM, no THREE): Unity <-> three conversions, the 3D / 2D view state and its navigation (look, orbit, pan, zoom, fly, frame),
// snapping, the patches a transform gizmo produces, the oriented bounds of an entry, and the view <-> game-camera mapping. Tested in node (tools/tests/scene_math_test.mjs).
//   Unity world: x right, y up, z forward, left handed, Euler degrees in order Z X Y. three world = (x, y, -z).
//   view state:  s3 = { pivot:[x,y,z] (three), yaw, pitch, dist } (radians; the eye sits `dist` behind the pivot), s2 = { pivot:[x,y,z] (three), half } (half = visible half height)
//   Entry (adapter.scene.entries): { kind, id, label, group?, pos:[x,y,z], rot?:[x,y,z], scale?:[x,y,z], size?:[w,h,d] (local box), offset?:[x,y,z] (box centre from pos), scalable? }
import { eulerToQuat, quatToEuler, wrapDeg } from '../properties/camera.mjs';

export const D2R = Math.PI / 180;
const R4 = 1e4;
export const round4 = (v) => Math.round(v * R4) / R4 + 0;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a); return l ? mul(a, 1 / l) : [0, 0, 0]; };

// ---------------------------------------------------------------------------------------------------------------- Unity <-> three
/** a Unity position <-> a three position (the same mirror both ways) */
export const u2t = (p) => [p[0], p[1], -p[2]];
export const t2u = u2t;
/** a Unity quaternion [x,y,z,w] <-> a three quaternion (a rotation seen through the z mirror; the same formula both ways) */
export const qu2t = (q) => [-q[0], -q[1], q[2], q[3]];
export const qt2u = qu2t;
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];                              // unit quaternions
export const qrot = (q, v) => { const r = qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q)); return [r[0], r[1], r[2]]; };
export { eulerToQuat, quatToEuler, wrapDeg };

// ---------------------------------------------------------------------------------------------------------------- view axes
/** forward / right / up of a camera with this yaw and pitch (three space; pitch > 0 looks up) */
export const fwdOf = (yaw, pitch) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
export const rightOf = (yaw) => [Math.cos(yaw), 0, -Math.sin(yaw)];
export const upOf = (yaw, pitch) => cross(rightOf(yaw), fwdOf(yaw, pitch));
export const eyeOf = (s3) => sub(s3.pivot, mul(fwdOf(s3.yaw, s3.pitch), s3.dist));

/** 2D planes: camera orientation + the axes the gizmo shows + the grid plane (docs/SCENE.md) */
export const PLANES = {
  front: { yaw: 0, pitch: 0, show: [1, 1, 0], grid: 'xy' },
  top: { yaw: 0, pitch: -Math.PI / 2, show: [1, 0, 1], grid: 'xz' },
  side: { yaw: Math.PI / 2, pitch: 0, show: [0, 1, 1], grid: 'zy' },
};
export const PLANE_IDS = ['front', 'top', 'side'];
/** view-cube targets: [yaw, pitch, name] (the camera on that side looking at the pivot) */
export const VIEWS = {
  px: [Math.PI / 2, 0, 'right'], nx: [-Math.PI / 2, 0, 'left'], py: [0, -Math.PI / 2 + 1e-4, 'top'], ny: [0, Math.PI / 2 - 1e-4, 'bottom'], pz: [Math.PI, 0, 'back'], nz: [0, 0, 'front'],
};
export const PITCH_LIMIT = 1.55;
export const DEFAULT_S3 = Object.freeze({ pivot: [0, 0, 0], yaw: 0.45, pitch: -0.32, dist: 22 });
export const DEFAULT_S2 = Object.freeze({ pivot: [0, 0, 0], half: 9 });

// ---------------------------------------------------------------------------------------------------------------- navigation
/** world units per screen pixel at the pivot */
export const unitsPerPx3 = (dist, fovDeg, h) => dist * Math.tan(fovDeg * D2R / 2) * 2 / h;
export const unitsPerPx2 = (half, h) => half * 2 / h;
/** right-drag: the eye stays, the view turns (Unity "look") */
export function look(s3, dx, dy, k = 0.005) {
  const eye = eyeOf(s3), yaw = s3.yaw - dx * k, pitch = clamp(s3.pitch - dy * k, -PITCH_LIMIT, PITCH_LIMIT);
  return { ...s3, yaw, pitch, pivot: add(eye, mul(fwdOf(yaw, pitch), s3.dist)) };
}
/** Alt + left drag: the pivot stays, the eye turns around it */
export function orbit(s3, dx, dy, k = 0.006) { return { ...s3, yaw: s3.yaw - dx * k, pitch: clamp(s3.pitch - dy * k, -PITCH_LIMIT, PITCH_LIMIT) }; }
/** middle drag: slide the pivot in the view plane (`k` = units per pixel) */
export function pan(pivot, yaw, pitch, dx, dy, k) { return add(add(pivot, mul(rightOf(yaw), -dx * k)), mul(upOf(yaw, pitch), dy * k)); }
export const zoom3 = (dist, k) => clamp(dist * k, 0.3, 800);
/** wheel in a 2D view: scale `half` and keep the point under the cursor (ndc = its normalized device position, asp = width / height) */
export function zoom2(s2, k, ndc, asp, yaw, pitch) {
  const half = clamp(s2.half * k, 0.5, 400), dh = s2.half - half;
  return { half, pivot: add(add(s2.pivot, mul(rightOf(yaw), ndc[0] * dh * asp)), mul(upOf(yaw, pitch), ndc[1] * dh)) };
}
export const wheelFactor = (deltaY, deltaMode = 0) => Math.exp(clamp(deltaMode === 1 ? deltaY * 16 : deltaY, -240, 240) * 0.0012);
/** WASD + Q / E while the right button is held; keys = a Set of 'w' 'a' 's' 'd' 'q' 'e'; fast = Shift */
export function fly(s3, keys, dt, fast = false) {
  const f = fwdOf(s3.yaw, s3.pitch), r = rightOf(s3.yaw);
  let m = [0, 0, 0];
  if (keys.has('w')) m = add(m, f); if (keys.has('s')) m = sub(m, f); if (keys.has('d')) m = add(m, r); if (keys.has('a')) m = sub(m, r);
  if (keys.has('e')) m[1] += 1; if (keys.has('q')) m[1] -= 1;
  if (!len(m)) return s3;
  return { ...s3, pivot: add(s3.pivot, mul(norm(m), (fast ? 18 : 6) * dt)) };
}
/** shortest-way yaw: `to` expressed next to `from` */
export const nearYaw = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

// ---------------------------------------------------------------------------------------------------------------- entries: bounds, framing
const entryRot = (e) => e.rot || [0, 0, 0];
const entryScale = (e) => e.scale || [1, 1, 1];
/** the oriented box of an entry (Unity space): centre, full extents, rotation quaternion */
export function boxOf(e) {
  const sz = e.size || [1, 1, 1], sc = entryScale(e), q = eulerToQuat(entryRot(e)), off = e.offset || [0, 0, 0];
  const size = [Math.abs(sz[0] * sc[0]), Math.abs(sz[1] * sc[1]), Math.abs(sz[2] * sc[2])];
  return { c: add(e.pos, qrot(q, [off[0] * sc[0], off[1] * sc[1], off[2] * sc[2]])), size, q };
}
/** the 8 corners of an entry's box (Unity space) */
export function cornersOf(e) {
  const b = boxOf(e), out = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) out.push(add(b.c, qrot(b.q, [sx * b.size[0] / 2, sy * b.size[1] / 2, sz * b.size[2] / 2])));
  return out;
}
/** axis aligned bounds of entries (Unity space): { min, max } | null */
export function rectOf(entries) {
  let min = null, max = null;
  for (const e of entries) for (const c of cornersOf(e)) {
    if (!min) { min = c.slice(); max = c.slice(); continue; }
    for (let i = 0; i < 3; i++) { if (c[i] < min[i]) min[i] = c[i]; if (c[i] > max[i]) max[i] = c[i]; }
  }
  return min ? { min, max } : null;
}
export const centreOf = (r) => [(r.min[0] + r.max[0]) / 2, (r.min[1] + r.max[1]) / 2, (r.min[2] + r.max[2]) / 2];
/** where the 3D and the 2D views go to frame `r` (rect in Unity space): { pivot (three), dist, half }; k = air around it */
export function frameRect(r, fovDeg, k = 1.15) {
  const c = centreOf(r), rad = Math.max(0.6, len(sub(r.max, r.min)) / 2);
  return { pivot: u2t(c), dist: rad / Math.sin(fovDeg * D2R / 2) * k, half: rad * 1.1 * k };
}
export const inRect = (p, r) => p[0] >= r.x0 && p[0] <= r.x1 && p[1] >= r.y0 && p[1] <= r.y1;

// ---------------------------------------------------------------------------------------------------------------- snapping + transform patches
export const snap = (v, step) => (step > 0 ? Math.round(v / step) * step : v);
/** snap the moved position (anchor + du) to the grid, return the snapped delta; lockY keeps the height */
export function snapDelta(anchor, du, step, lockY = false) { return du.map((v, i) => (lockY && i === 1 ? 0 : round4(snap(anchor[i] + v, step) - anchor[i]))); }
/** move: [{ key, patch:{ pos } }] for every start entry */
export const translatePatches = (starts, du) => starts.map((e) => ({ key: `${e.kind}:${e.id}`, patch: { pos: add(e.pos, du).map(round4) } }));
/** rotate by the Unity quaternion dq: each entry turns; with `around` (the centre) the positions turn around it */
export function rotatePatches(starts, dq, around) {
  return starts.map((e) => {
    const patch = { rot: quatToEuler(qmul(dq, eulerToQuat(entryRot(e)))) };
    if (around) patch.pos = add(around, qrot(dq, sub(e.pos, around))).map(round4);
    return { key: `${e.kind}:${e.id}`, patch };
  });
}
/** scale by the factors f (the proxy scale since the press); entries with scalable === false are left out */
export function scalePatches(starts, f, min = 0.01) {
  return starts.filter((e) => e.scalable !== false).map((e) => ({ key: `${e.kind}:${e.id}`, patch: { scale: entryScale(e).map((v, i) => round4(Math.max(min, v * f[i]))) } }));
}
/** the three-space delta of a gizmo proxy since the press, as the Unity move / rotation: { du, dq } */
export function proxyDelta(p0, q0, p1, q1) { return { du: t2u(sub(p1, p0)), dq: qt2u(qmul(q1, qinv(q0))) }; }

// ---------------------------------------------------------------------------------------------------------------- view <-> game camera (Cam of the Properties module)
/** the Cam position / rotation of the 3D perspective view (Unity space; no roll) */
export function viewToCam(s3) {
  return { position: u2t(eyeOf(s3)).map(round4), rotation: [round4(wrapDeg(-s3.pitch / D2R)), round4(wrapDeg(-s3.yaw / D2R)), 0] };
}
/** the 3D view that looks through a Cam: yaw / pitch from its rotation, the pivot `dist` in front of the eye */
export function camToView(cam, dist = 12) {
  const yaw = -cam.rotation[1] * D2R, pitch = -cam.rotation[0] * D2R, eye = u2t(cam.position);
  return { pivot: add(eye, mul(fwdOf(yaw, pitch), dist)), yaw, pitch, dist };
}
/** the Cam when the Unity forward of its rotation is rotated to three: used to check the mapping against the Euler convention */
export const camForward = (rotation) => u2t(qrot(eulerToQuat(rotation), [0, 0, 1]));
