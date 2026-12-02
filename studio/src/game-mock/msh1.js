// MSH1: a plain mesh format of the MOCK game, the second codec of src/shared/modelopt (foreign-shape proof: nothing like DieLoop's quantised DLM1).
//   'MSH1' | u32 nVert | u32 nTri | u32 nParts | nParts x (u32 tri0, u32 triCount) | f32 position[nVert*3] | f32 uv[nVert*2] | u32 index[nTri*3]
// encode() keeps the vertices the new index list uses (in first-use order) with their exact floats.  sphere() makes test / demo models.
const MAGIC = 'MSH1';

function write(position, uv, index, parts) {
  const nVert = position.length / 3, nTri = index.length / 3;
  const head = 16 + parts.length * 8;
  const out = new Uint8Array(head + nVert * 20 + nTri * 12);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = MAGIC.charCodeAt(i);
  dv.setUint32(4, nVert, true); dv.setUint32(8, nTri, true); dv.setUint32(12, parts.length, true);
  parts.forEach((p, i) => { dv.setUint32(16 + i * 8, p.tri0, true); dv.setUint32(20 + i * 8, p.triCount, true); });
  new Float32Array(out.buffer, head, nVert * 3).set(position);
  new Float32Array(out.buffer, head + nVert * 12, nVert * 2).set(uv);
  new Uint32Array(out.buffer, head + nVert * 20, nTri * 3).set(index);
  return out;
}

export const msh1 = {
  id: 'msh1',
  decode(u8) {
    if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== MAGIC) throw new Error('not an MSH1 model');
    const b = u8.slice().buffer, dv = new DataView(b);                // copy: aligned typed views whatever the input offset
    const nVert = dv.getUint32(4, true), nTri = dv.getUint32(8, true), nParts = dv.getUint32(12, true);
    const parts = Array.from({ length: nParts }, (_, i) => ({ tri0: dv.getUint32(16 + i * 8, true), triCount: dv.getUint32(20 + i * 8, true) }));
    const head = 16 + nParts * 8;
    return { nVert, nTri, parts, position: new Float32Array(b, head, nVert * 3), uv: new Float32Array(b, head + nVert * 12, nVert * 2), index: new Uint32Array(b, head + nVert * 20, nTri * 3) };
  },
  encode(u8, tris, partCounts) {
    const m = msh1.decode(u8);
    const map = new Int32Array(m.nVert).fill(-1), order = [];
    for (const v of tris) if (map[v] < 0) { map[v] = order.length; order.push(v); }
    const position = new Float32Array(order.length * 3), uv = new Float32Array(order.length * 2);
    order.forEach((v, n) => { position.set(m.position.subarray(v * 3, v * 3 + 3), n * 3); uv.set(m.uv.subarray(v * 2, v * 2 + 2), n * 2); });
    let t0 = 0;
    const parts = partCounts.map((n) => { const p = { tri0: t0, triCount: n }; t0 += n; return p; });
    return write(position, uv, Uint32Array.from(tris, (v) => map[v]), parts);
  },
};

/** UV sphere, one part per hemisphere: (seg+1)^2 vertices, 2*seg*seg - 2*seg triangles */
export function sphere(seg = 32) {
  const pos = [], uv = [], top = [], bottom = [];
  for (let y = 0; y <= seg; y++) for (let x = 0; x <= seg; x++) {
    const u = x / seg, v = y / seg, th = u * Math.PI * 2, ph = v * Math.PI;
    pos.push(Math.cos(th) * Math.sin(ph), Math.cos(ph), Math.sin(th) * Math.sin(ph)); uv.push(u, v);
  }
  for (let y = 0; y < seg; y++) for (let x = 0; x < seg; x++) {
    const a = y * (seg + 1) + x, b = a + seg + 1, L = y < seg / 2 ? top : bottom;
    if (y !== 0) L.push(a, b, a + 1);
    if (y !== seg - 1) L.push(a + 1, b, b + 1);
  }
  return write(Float32Array.from(pos), Float32Array.from(uv), Uint32Array.from([...top, ...bottom]), [{ tri0: 0, triCount: top.length / 3 }, { tri0: top.length / 3, triCount: bottom.length / 3 }]);
}
