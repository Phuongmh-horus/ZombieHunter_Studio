// Decoded Unity mesh -> three .zmesh tiers.
//  original:   float32 attributes, all vertices/triangles as Unity imported them (incl. tangents, uv1 lightmap UVs).
//  production: positions/UVs u16 quantised over their box, normals i8, colours u8, skin u8; delta coded. No tangents
//              (no material in the PLA closure uses a normal map at runtime; see docs/ASSETS_UNITY.md).
//  lite:       production + meshoptimizer simplification (ratio per asset class), locking material-group borders and,
//              for skinned meshes, the borders between dominant-bone regions (AgeEvolution model-opt.mjs approach).
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js';
import { encodeZMesh } from '../../../src/game/engine/mesh-codec.js';
import { trianglesBySubmesh } from './mesh.mjs';

export const ready = MeshoptSimplifier.ready;

function bounds(arr, size) {
  const min = new Array(size).fill(Infinity);
  const max = new Array(size).fill(-Infinity);
  for (let i = 0; i < arr.length; i++) {
    const k = i % size;
    if (arr[i] < min[k]) min[k] = arr[i];
    if (arr[i] > max[k]) max[k] = arr[i];
  }
  return { min: min.map((v) => +v.toFixed(7)), max: max.map((v) => +v.toFixed(7)) };
}

function quantU16(arr, size) {
  const { min, max } = bounds(arr, size);
  const q = new Uint16Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const k = i % size;
    const span = max[k] - min[k] || 1;
    q[i] = Math.round(((arr[i] - min[k]) / span) * 65535);
  }
  return { data: q, min, max };
}

/** Source arrays of a decoded mesh restricted to triangle topology. */
export function meshSource(d) {
  const { indices, groups } = trianglesBySubmesh(d);
  return { vc: d.vertexCount, indices, groups: groups.map((g, i) => ({ ...g, mat: i })), d };
}

export function originalTier(src) {
  const { d } = src;
  const attrs = [{ n: 'position', t: 'f32', size: 3, data: d.positions }];
  if (d.normals) attrs.push({ n: 'normal', t: 'f32', size: 3, data: d.normals });
  if (d.tangents) attrs.push({ n: 'tangent', t: 'f32', size: 4, data: d.tangents });
  if (d.colors) attrs.push({ n: 'color', t: 'f32', size: d.colors.dim, data: d.colors.arr });
  if (d.uv0) attrs.push({ n: 'uv', t: 'f32', size: 2, data: d.uv0 });
  if (d.uv1) attrs.push({ n: 'uv1', t: 'f32', size: 2, data: d.uv1 });
  if (d.skinIndex) {
    attrs.push({ n: 'skinIndex', t: 'u16', size: 4, data: d.skinIndex });
    attrs.push({ n: 'skinWeight', t: 'f32', size: 4, data: d.skinWeight });
  }
  return encodeZMesh({ vc: src.vc, indices: src.indices, groups: src.groups, attrs }, false);
}

function quantAttrs(d, keep) {
  const n = d.vertexCount;
  const pick = (arr, size) => {
    const out = new arr.constructor((keep ? keep.length : n) * size);
    if (!keep) return arr;
    keep.forEach((v, i) => { for (let k = 0; k < size; k++) out[i * size + k] = arr[v * size + k]; });
    return out;
  };
  const attrs = [];
  const p = quantU16(pick(d.positions, 3), 3);
  attrs.push({ n: 'position', t: 'u16', size: 3, min: p.min, max: p.max, data: p.data });
  if (d.normals) attrs.push({ n: 'normal', t: 'i8', size: 3, norm: true, data: Int8Array.from(pick(d.normals, 3), (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127)) });
  if (d.colors) attrs.push({ n: 'color', t: 'u8', size: d.colors.dim, norm: true, data: Uint8Array.from(pick(d.colors.arr, d.colors.dim), (v) => Math.round(Math.max(0, Math.min(1, v)) * 255)) });
  if (d.uv0) {
    const u = quantU16(pick(d.uv0, 2), 2);
    attrs.push({ n: 'uv', t: 'u16', size: 2, min: u.min, max: u.max, data: u.data });
  }
  if (d.uv1) {
    const u = quantU16(pick(d.uv1, 2), 2);
    attrs.push({ n: 'uv1', t: 'u16', size: 2, min: u.min, max: u.max, data: u.data });
  }
  if (d.skinIndex) {
    const si = pick(d.skinIndex, 4);
    const sw = pick(d.skinWeight, 4);
    const w8 = new Uint8Array(sw.length);
    for (let v = 0; v < sw.length / 4; v++) {
      // Round so the four weights still sum to exactly 255 (largest remainder on the biggest weight).
      let sum = 0, big = 0;
      for (let k = 0; k < 4; k++) {
        w8[v * 4 + k] = Math.round(sw[v * 4 + k] * 255);
        sum += w8[v * 4 + k];
        if (sw[v * 4 + k] > sw[v * 4 + big]) big = k;
      }
      w8[v * 4 + big] += 255 - sum;
    }
    attrs.push({ n: 'skinIndex', t: Math.max(...si) > 255 ? 'u16' : 'u8', size: 4, data: Math.max(...si) > 255 ? Uint16Array.from(si) : Uint8Array.from(si) });
    attrs.push({ n: 'skinWeight', t: 'u8', size: 4, norm: true, data: w8 });
  }
  return attrs;
}

export function productionTier(src) {
  return encodeZMesh({ vc: src.vc, indices: src.indices, groups: src.groups, attrs: quantAttrs(src.d, null) }, true);
}

/**
 * Lite tier: simplify each material group towards `ratio` of its triangles with max relative error `maxError`.
 * Returns { bytes, tris } (tris actually reached; meshoptimizer stops early when the error bound is hit).
 */
export function liteTier(src, ratio, maxError = 0.02) {
  const { d } = src;
  const n = d.vertexCount;
  if (ratio >= 0.999) return { bytes: productionTier(src), tris: src.indices.length / 3 };
  const STRIDE = 9;
  const at = new Float32Array(n * STRIDE);
  for (let v = 0; v < n; v++) {
    if (d.normals) for (let c = 0; c < 3; c++) at[v * STRIDE + c] = d.normals[v * 3 + c];
    if (d.uv0) for (let c = 0; c < 2; c++) at[v * STRIDE + 3 + c] = d.uv0[v * 2 + c];
    if (d.skinWeight) for (let c = 0; c < 4; c++) at[v * STRIDE + 5 + c] = d.skinWeight[v * 4 + c];
  }
  const key = (v) => `${d.positions[v * 3]},${d.positions[v * 3 + 1]},${d.positions[v * 3 + 2]}`;
  const lock = new Uint8Array(n);
  const owner = new Map();
  src.groups.forEach((g, gi) => {
    for (let j = g.start; j < g.start + g.count; j++) {
      const k = key(src.indices[j]);
      const o = owner.get(k);
      if (o === undefined) owner.set(k, gi);
      else if (o !== gi) owner.set(k, -1);
    }
  });
  for (let v = 0; v < n; v++) if (owner.get(key(v)) === -1) lock[v] = 1;
  if (d.skinIndex) {
    const major = new Uint16Array(n);
    for (let v = 0; v < n; v++) {
      let b = 0;
      for (let c = 1; c < 4; c++) if (d.skinWeight[v * 4 + c] > d.skinWeight[v * 4 + b]) b = c;
      major[v] = d.skinIndex[v * 4 + b];
    }
    const locked = new Set();
    for (let j = 0; j < src.indices.length; j += 3) {
      const [a, b, c] = [src.indices[j], src.indices[j + 1], src.indices[j + 2]];
      if (major[a] !== major[b] || major[b] !== major[c]) for (const v of [a, b, c]) locked.add(key(v));
    }
    for (let v = 0; v < n; v++) if (locked.has(key(v))) lock[v] = 1;
  }
  const out = [];
  const groups = [];
  for (const g of src.groups) {
    const idx = src.indices.subarray(g.start, g.start + g.count);
    const target = Math.max(36, Math.floor((g.count / 3) * ratio) * 3);
    let r = idx;
    if (target < g.count) {
      r = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(idx), d.positions, 3, at, STRIDE, [1, 1, 1, 3, 3, 1, 1, 1, 1], lock, target, maxError, [])[0];
    }
    groups.push({ ...g, start: out.length, count: r.length });
    for (const v of r) out.push(v);
  }
  // Drop unreferenced vertices.
  const remap = new Int32Array(n).fill(-1);
  const keep = [];
  for (const v of out) if (remap[v] < 0) { remap[v] = keep.length; keep.push(v); }
  const indices = Uint32Array.from(out, (v) => remap[v]);
  const bytes = encodeZMesh({ vc: keep.length, indices, groups, attrs: quantAttrs(d, keep) }, true);
  return { bytes, tris: indices.length / 3, verts: keep.length };
}
