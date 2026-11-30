// Unity .anim (generic transform curves) -> baked tracks in UNITY space, evaluated with Unity's Hermite rule.
// Baking grid: every key time + a uniform 120 Hz grid, so linear (position/scale) and slerp (rotation) playback in three.js
// stays within the error reported per clip (maxBakeError, measured at mid-points against the Hermite curve).
// Reduced tiers remove keys whose linear/slerp reconstruction stays within an explicit error bound.
import { parseDoc } from './unity-yaml.mjs';

const BAKE_HZ = 120;
const fin = (v) => (v === 'Infinity' || v === '-Infinity' || v === Infinity || v === -Infinity ? Infinity : Number(v));

function hermite(k0, k1, x, comp) {
  const t0 = Number(k0.time), t1 = Number(k1.time);
  const v0 = Number(k0.value[comp] ?? k0.value), v1 = Number(k1.value[comp] ?? k1.value);
  const o = fin(k0.outSlope[comp] ?? k0.outSlope), i = fin(k1.inSlope[comp] ?? k1.inSlope);
  if (!Number.isFinite(o) || !Number.isFinite(i)) return v0;
  const dt = t1 - t0;
  if (dt <= 0) return v1;
  const t = (x - t0) / dt;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * o * dt + (-2 * t3 + 3 * t2) * v1 + (t3 - t2) * i * dt;
}

function evalCurve(keys, x, comp) {
  if (x <= Number(keys[0].time)) return Number(keys[0].value[comp] ?? keys[0].value);
  const last = keys[keys.length - 1];
  if (x >= Number(last.time)) return Number(last.value[comp] ?? last.value);
  let lo = 0, hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (Number(keys[mid].time) <= x) lo = mid;
    else hi = mid;
  }
  return hermite(keys[lo], keys[hi], x, comp);
}

/** Parse .anim file: returns { name, start, stop, duration, sampleRate, loop, legacy, wrapMode, events, curves:[{path, prop, keys}], weighted } */
export function readAnim(project, file) {
  const doc = project.docs(file).find((d) => d.classId === 74);
  const b = parseDoc(doc, file).body;
  const s = b.m_AnimationClipSettings || {};
  const curves = [];
  let weighted = 0;
  const add = (list, prop) => {
    for (const c of list || []) {
      const keys = c.curve?.m_Curve || [];
      if (!keys.length) continue;
      weighted += keys.filter((k) => Number(k.weightedMode || 0) !== 0).length;
      curves.push({ path: String(c.path ?? ''), prop, keys, pre: Number(c.curve.m_PreInfinity), post: Number(c.curve.m_PostInfinity) });
    }
  };
  add(b.m_RotationCurves, 'quaternion');
  add(b.m_PositionCurves, 'position');
  add(b.m_ScaleCurves, 'scale');
  const euler = (b.m_EulerCurves || []).length;
  const floats = (b.m_FloatCurves || []).map((c) => `${c.path}:${c.attribute}`);
  const start = Number(s.m_StartTime || 0), stop = Number(s.m_StopTime || 0);
  return {
    name: b.m_Name, start, stop, duration: +(stop - start).toFixed(6), sampleRate: Number(b.m_SampleRate || 60), loop: Number(s.m_LoopTime || 0) === 1,
    legacy: Number(b.m_Legacy || 0) === 1, wrapMode: Number(b.m_WrapMode || 0),
    events: (b.m_Events || []).map((e) => ({ time: Number(e.time), functionName: e.functionName, data: e.data, floatParameter: Number(e.floatParameter || 0), intParameter: Number(e.intParameter || 0), objectReferenceParameter: e.objectReferenceParameter?.guid || null })),
    curves, weighted, unsupported: { eulerCurves: euler, floatCurves: floats },
  };
}

const DIM = { quaternion: 4, position: 3, scale: 3 };
const COMPS = { quaternion: ['x', 'y', 'z', 'w'], position: ['x', 'y', 'z'], scale: ['x', 'y', 'z'] };

/** Bake to dense tracks (original tier). Returns { tracks, maxBakeError }. */
export function bake(anim) {
  const tracks = [];
  let maxBakeError = 0;
  for (const c of anim.curves) {
    const set = new Set();
    for (const k of c.keys) set.add(+Number(k.time).toFixed(6));
    for (let t = anim.start; t <= anim.stop + 1e-9; t += 1 / BAKE_HZ) set.add(+t.toFixed(6));
    set.add(anim.stop);
    const times = [...set].filter((t) => t >= anim.start - 1e-9 && t <= anim.stop + 1e-9).sort((a, b) => a - b);
    const dim = DIM[c.prop];
    const sample = (t) => {
      const v = COMPS[c.prop].map((k) => evalCurve(c.keys, t, k));
      if (c.prop === 'quaternion') {
        const l = Math.hypot(...v) || 1;
        for (let i = 0; i < 4; i++) v[i] /= l;
      }
      return v;
    };
    const values = [];
    for (const t of times) values.push(...sample(t));
    // Make quaternion hemispheres continuous for slerp.
    if (c.prop === 'quaternion') for (let i = 4; i < values.length; i += 4) {
      const d = values[i] * values[i - 4] + values[i + 1] * values[i - 3] + values[i + 2] * values[i - 2] + values[i + 3] * values[i - 1];
      if (d < 0) for (let k = 0; k < 4; k++) values[i + k] = -values[i + k];
    }
    for (let i = 0; i + 1 < times.length; i++) {
      const mid = (times[i] + times[i + 1]) / 2;
      const exact = sample(mid);
      const lin = interp(values, i, dim, 0.5, c.prop);
      maxBakeError = Math.max(maxBakeError, err(exact, lin, c.prop));
    }
    tracks.push({ path: c.path, prop: c.prop, times: times.map((t) => +(t - anim.start).toFixed(6)), values: values.map((v) => +v.toFixed(7)) });
  }
  return { tracks, maxBakeError };
}

function interp(values, i, dim, f, prop) {
  const a = values.slice(i * dim, i * dim + dim), b = values.slice((i + 1) * dim, (i + 1) * dim + dim);
  if (prop !== 'quaternion') return a.map((v, k) => v + (b[k] - v) * f);
  return slerp(a, b, f);
}

function slerp(a, b, f) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb = d < 0 ? b.map((v) => -v) : b;
  d = Math.abs(d);
  if (d > 0.9995) {
    const r = a.map((v, k) => v + (bb[k] - v) * f);
    const l = Math.hypot(...r);
    return r.map((v) => v / l);
  }
  const th = Math.acos(d), s = Math.sin(th);
  const wa = Math.sin((1 - f) * th) / s, wb = Math.sin(f * th) / s;
  return a.map((v, k) => v * wa + bb[k] * wb);
}

/** Position/scale: max abs component difference. Rotation: angle (radians). */
function err(a, b, prop) {
  if (prop === 'quaternion') {
    const d = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]));
    return 2 * Math.acos(d);
  }
  return Math.max(...a.map((v, k) => Math.abs(v - b[k])));
}

/** Greedy key reduction of baked tracks with error bounds { position, quaternion, scale }. */
export function reduce(tracks, bounds) {
  return tracks.map((t) => {
    const dim = DIM[t.prop];
    const n = t.times.length;
    const at = (i) => t.values.slice(i * dim, i * dim + dim);
    const keep = [0];
    let anchor = 0;
    for (let i = 1; i < n - 1; i++) {
      // Can we drop key i, i.e. go straight from anchor to i+1?
      const a = at(anchor), b = at(i + 1);
      const ta = t.times[anchor], tb = t.times[i + 1];
      let ok = true;
      for (let j = anchor + 1; j <= i; j++) {
        const f = (t.times[j] - ta) / (tb - ta);
        const r = t.prop === 'quaternion' ? slerp(a, b, f) : a.map((v, k) => v + (b[k] - v) * f);
        if (err(at(j), r, t.prop) > bounds[t.prop]) { ok = false; break; }
      }
      if (!ok) { keep.push(i); anchor = i; }
    }
    if (n > 1) keep.push(n - 1);
    // Constant track -> one key.
    const first = at(0);
    if (keep.every((i) => err(at(i), first, t.prop) <= bounds[t.prop])) return { ...t, times: [0], values: first };
    return { ...t, times: keep.map((i) => t.times[i]), values: keep.flatMap((i) => at(i)) };
  });
}

export const BOUNDS = {
  production: { position: 0.0002, quaternion: 0.001, scale: 0.0005 },
  lite: { position: 0.001, quaternion: 0.004, scale: 0.002 },
};
