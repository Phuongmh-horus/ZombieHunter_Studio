// Model Lab codec for the .zmesh format (src/shared/modelopt contract): decode -> { nTri, nVert, position, index, parts, uv, skinIndex, skinWeight },
// encode(src, tris, partCounts) -> a .zmesh with the kept triangles, unused vertices dropped, every attribute kept in its ORIGINAL quantised type
// (no float inflation; a reduced mesh decodes with the same runtime decoder). Pure JS: studio, node exporter and tests.
import { decodeZMesh, encodeZMesh } from './mesh-codec.js';

const TYPES = { f32: Float32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array, i8: Int8Array, u32: Uint32Array };

/** the stored (quantised) arrays of a .zmesh: decode, then map dequantised floats back to their integer grid */
function raw(u8) {
  const d = decodeZMesh(u8), h = d.header;
  const attrs = h.attrs.map((a) => {
    const v = d.attrs[a.n].array, T = TYPES[a.t];
    let data;
    if (a.min) { data = new T(v.length); for (let i = 0; i < v.length; i++) { const k = i % a.size, span = a.max[k] - a.min[k]; data[i] = span ? Math.round(((v[i] - a.min[k]) / span) * 65535) : 0; } }
    else data = v instanceof T ? v : T.from(v);
    return { n: a.n, t: a.t, size: a.size, norm: a.norm, min: a.min, max: a.max, data };
  });
  return { h, d, attrs };
}

export const zmeshCodec = {
  id: 'zmesh1',
  decode(u8) {
    const d = decodeZMesh(u8), A = d.attrs;
    const sw = A.skinWeight && A.skinWeight.array;
    return {
      nVert: d.header.vc, nTri: d.indices.length / 3,
      position: A.position.array, index: Uint32Array.from(d.indices),
      parts: d.groups.map((g) => ({ tri0: g.start / 3, triCount: g.count / 3 })),
      uv: A.uv ? A.uv.array : undefined,
      skinIndex: A.skinIndex ? A.skinIndex.array : undefined,
      skinWeight: sw ? (sw instanceof Float32Array ? Uint8Array.from(sw, (w) => Math.round(w * 255)) : sw) : undefined,   // modelopt reads weights as 0..255
    };
  },
  encode(src, tris, partCounts) {
    const { h, attrs } = raw(src instanceof Uint8Array ? src : new Uint8Array(src));
    const remap = new Int32Array(h.vc).fill(-1), order = [];
    for (const v of tris) if (remap[v] < 0) { remap[v] = order.length; order.push(v); }
    const out = attrs.map((a) => { const T = TYPES[a.t], data = new T(order.length * a.size); order.forEach((v, i) => { for (let k = 0; k < a.size; k++) data[i * a.size + k] = a.data[v * a.size + k]; }); return { ...a, data }; });
    let start = 0;
    const groups = partCounts.map((c, i) => { const g = { start, count: c * 3, mat: h.groups[i] ? h.groups[i].mat : i }; start += c * 3; return g; });
    const { v: _v, vc: _vc, ic: _ic, idx: _idx, enc: _enc, groups: _g, attrs: _a, ...extra } = h;   // keep any extra header field the pipeline wrote
    const enc = encodeZMesh({ vc: order.length, groups, indices: Uint32Array.from(tris, (v) => remap[v]), attrs: out, extra }, !!h.enc);
    return enc instanceof Uint8Array ? enc : new Uint8Array(enc);
  },
};
