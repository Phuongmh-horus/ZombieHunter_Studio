// .zmesh codec shared by the Unity pipeline (Node) and the runtime (browser). Pure JS, no WASM, no DOM.
// Layout: [u32 headerLength][header JSON, zero padded to 4][attribute blocks..., index block], every block 4-aligned.
// header: { v:1, vc, ic, idx:'u16'|'u32', enc:0|1, groups:[{start,count,mat}], attrs:[{n, t, size, norm?, min?, max?}] }
//   t: f32 | u16 | i16 | u8 | i8 ; min/max present => value = min + q/65535*(max-min) (u16 quantised over the box).
//   enc 1: each block is delta (per component, wrap-around) + zigzag + byte planes; indices are stored as
//   (highest vertex seen so far - index). Delta/zigzag/planes scheme adapted from AgeEvolution_Studio
//   src/shared/model-opt.mjs (encodeMesh) and src/runtime/engine/mesh-decoder.js.
const TYPES = { f32: Float32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array, i8: Int8Array, u32: Uint32Array };
const pad4 = (n) => (n + 3) & ~3;

function zigzagPlanes(s) {
  const w = s.BYTES_PER_ELEMENT;
  const n = s.length;
  const shift = 32 - 8 * w;
  const out = new Uint8Array(n * w);
  for (let i = 0; i < n; i++) {
    const v = (s[i] << shift) >> shift;
    const z = (v << 1) ^ (v >> 31);
    for (let k = 0; k < w; k++) out[k * n + i] = (z >>> (8 * k)) & 255;
  }
  return out;
}

function unplane(bytes, Type, items, size) {
  const w = Type.BYTES_PER_ELEMENT;
  const out = new Type(items);
  for (let i = 0; i < items; i++) {
    let z = 0;
    for (let k = 0; k < w; k++) z |= bytes[k * items + i] << (8 * k);
    out[i] = (z >>> 1) ^ -(z & 1);
  }
  if (size) for (let i = size; i < items; i++) out[i] += out[i - size];
  return out;
}

/**
 * Encode. mesh = { vc, groups, indices(Uint32Array), attrs:[{n, t, size, norm?, min?, max?, data(TypedArray of t)}] }.
 * enc=true applies delta coding (integer types only; f32 blocks are stored raw).
 */
export function encodeZMesh(mesh, enc = false) {
  const idxType = mesh.vc > 65535 ? 'u32' : 'u16';
  const blocks = [];
  const attrs = [];
  for (const a of mesh.attrs) {
    const { data, ...meta } = a;
    let block = data;
    if (enc && a.t !== 'f32') {
      const d = data.slice();
      for (let i = d.length - 1; i >= a.size; i--) d[i] -= d[i - a.size];
      block = zigzagPlanes(d);
    }
    attrs.push(meta);
    blocks.push(new Uint8Array(block.buffer, block.byteOffset, block.byteLength));
  }
  let idx = TYPES[idxType].from(mesh.indices);
  if (enc) {
    const o = new TYPES[idxType](idx.length);
    let high = 0;
    for (let j = 0; j < idx.length; j++) {
      const v = idx[j];
      o[j] = high - v;
      if (v === high) high++;
    }
    idx = zigzagPlanes(o);
  }
  blocks.push(new Uint8Array(idx.buffer, idx.byteOffset, idx.byteLength));
  const header = { v: 1, vc: mesh.vc, ic: mesh.indices.length, idx: idxType, enc: enc ? 1 : 0, groups: mesh.groups, attrs, ...(mesh.extra || {}) };
  const hj = new TextEncoder().encode(JSON.stringify(header));
  const hl = pad4(4 + hj.length) - 4;
  let len = 4 + hl;
  for (const b of blocks) len += pad4(b.byteLength);
  const out = new Uint8Array(len);
  new DataView(out.buffer).setUint32(0, hl, true);
  out.set(hj, 4);
  let p = 4 + hl;
  for (const b of blocks) {
    out.set(b, p);
    p += pad4(b.byteLength);
  }
  return out;
}

/** Decode to { header, attrs: {name: {array(Float32Array or int typed), size, normalized}}, indices, groups }. */
export function decodeZMesh(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const hl = dv.getUint32(0, true);
  let hs = new TextDecoder().decode(u8.subarray(4, 4 + hl));
  hs = hs.replace(/\0+$/, '');
  const header = JSON.parse(hs);
  let off = 4 + hl;
  const take = (Type, items, size) => {
    const bytes = items * Type.BYTES_PER_ELEMENT;
    const src = u8.slice(off, off + bytes);
    off += pad4(bytes);
    if (header.enc && Type !== Float32Array) return unplane(src, Type, items, size);
    return new Type(src.buffer, 0, items);
  };
  const attrs = {};
  for (const a of header.attrs) {
    const raw = take(TYPES[a.t], header.vc * a.size, a.size);
    if (a.min) {
      const f = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) {
        const k = i % a.size;
        f[i] = a.min[k] + (raw[i] / 65535) * (a.max[k] - a.min[k]);
      }
      attrs[a.n] = { array: f, size: a.size, normalized: false };
    } else attrs[a.n] = { array: raw, size: a.size, normalized: !!a.norm };
  }
  const indices = take(TYPES[header.idx], header.ic, 0);
  if (header.enc) {
    let high = 0;
    for (let j = 0; j < indices.length; j++) {
      const v = high - indices[j];
      indices[j] = v;
      if (v === high) high++;
    }
  }
  return { header, attrs, indices, groups: header.groups };
}
