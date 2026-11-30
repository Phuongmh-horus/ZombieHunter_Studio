// Camera math of the Properties module (pure, no DOM): the normalized `Cam` the UI edits, and the mapping to and from the game's settings.
//   Cam = { projection:'perspective'|'orthographic', position:[x,y,z] (m), rotation:[x,y,z] (Unity Euler, degrees, order Z X Y), fov (deg), orthSize (half height, m), near, far }
//   adapter.camera (optional, src/shared/game-adapter.mjs) = { defaults?: Cam, fromSettings?(settings) -> Cam (may be partial) | null, toSettings?(cam, settings) -> { settingsPath: value } }
//   Without fromSettings / toSettings the Cam lives in settings.camera as it is.
export const PROJECTIONS = Object.freeze(['perspective', 'orthographic']);
export const DEFAULT_CAM = Object.freeze({ projection: 'perspective', position: [0, 5, -10], rotation: [15, 0, 0], fov: 60, orthSize: 8, near: 0.1, far: 200 });
export const LIMITS = Object.freeze({ fov: [10, 120], orthSize: [0.1, 200], near: [0.001, 1000], far: [0.01, 100000], position: [-10000, 10000] });

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const R = 1e6;
const round = (v) => Math.round(v * R) / R + 0;                    // + 0: no negative zero
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** an angle in degrees brought to (-180, 180] */
export function wrapDeg(d) {
  const r = (((d + 180) % 360) + 360) % 360 - 180;
  return r === -180 ? 180 : r;
}

const vec3 = (v, fallback, lo, hi, wrap) => {
  const a = Array.isArray(v) ? v : [];                                  // component by component: a missing or invalid one comes from the fallback
  return fallback.map((f, i) => { const x = finite(a[i]) ? a[i] : f; return round(wrap ? wrapDeg(x) : clamp(x, lo, hi)); });
};

/** a complete, clamped Cam: every field of `raw` that is valid wins, the rest comes from `base`; never mutates its inputs */
export function normalizeCam(raw, base = DEFAULT_CAM) {
  const b = isObj(base) ? base : DEFAULT_CAM, r = isObj(raw) ? raw : {};
  const pick = (k, lim) => round(clamp(finite(r[k]) ? r[k] : finite(b[k]) ? b[k] : DEFAULT_CAM[k], lim[0], lim[1]));
  const near = pick('near', LIMITS.near);
  const far = Math.max(pick('far', LIMITS.far), round(near * 2));        // far stays beyond near
  return {
    projection: PROJECTIONS.includes(r.projection) ? r.projection : PROJECTIONS.includes(b.projection) ? b.projection : DEFAULT_CAM.projection,
    position: vec3(r.position, vec3(b.position, DEFAULT_CAM.position, ...LIMITS.position), ...LIMITS.position),
    rotation: vec3(r.rotation, vec3(b.rotation, DEFAULT_CAM.rotation, 0, 0, true), 0, 0, true),
    fov: pick('fov', LIMITS.fov), orthSize: pick('orthSize', LIMITS.orthSize), near, far,
  };
}
export const sameCam = (a, b) => JSON.stringify(normalizeCam(a)) === JSON.stringify(normalizeCam(b));

/** the Cam a project stands for: the game's mapping (or settings.camera) over the game's defaults over DEFAULT_CAM */
export function camFromSettings(settings, hook, live) {
  const base = normalizeCam((hook && hook.defaults) || live);       // the game's declared defaults first; the live camera only when it declares none
  const raw = hook && typeof hook.fromSettings === 'function' ? hook.fromSettings(settings || {}) : settings && settings.camera;
  return normalizeCam(raw, base);
}
/** the settings paths that store `cam` ({ path: value }, applied as ONE undo step) */
export function camToSettings(cam, hook, settings) {
  const map = hook && typeof hook.toSettings === 'function' ? hook.toSettings(normalizeCam(cam), settings || {}) : { camera: normalizeCam(cam) };
  return isObj(map) ? map : {};
}
/** the paths that put the camera back to the game's own: settings.camera removed, or the game's defaults written through its mapping */
export function camResetMap(hook, settings) {
  if (hook && typeof hook.toSettings === 'function') return camToSettings(normalizeCam(hook.defaults), hook, settings);
  return { camera: undefined };
}

/** Unity Euler (degrees, rotation order Z, X, Y) -> quaternion [x, y, z, w] */
export function eulerToQuat([x, y, z]) {
  const h = Math.PI / 360, [sx, sy, sz] = [Math.sin(x * h), Math.sin(y * h), Math.sin(z * h)], [cx, cy, cz] = [Math.cos(x * h), Math.cos(y * h), Math.cos(z * h)];
  return [sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz];
}
/** quaternion [x, y, z, w] -> Unity Euler degrees (x in [-90, 90], y and z in (-180, 180]; at the poles z = 0) */
export function quatToEuler([x, y, z, w]) {
  const m13 = 2 * (x * z + y * w), m21 = 2 * (x * y + z * w), m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w), m31 = 2 * (x * z - y * w), m33 = 1 - 2 * (x * x + y * y), m11 = 1 - 2 * (y * y + z * z);
  const ex = Math.asin(-clamp(m23, -1, 1));
  const d = 180 / Math.PI;
  const [ey, ez] = Math.abs(m23) < 0.9999999 ? [Math.atan2(m13, m33), Math.atan2(m21, m22)] : [Math.atan2(-m31, m11), 0];
  return [ex * d, ey * d, ez * d].map((a) => round(wrapDeg(a) + 0));
}
