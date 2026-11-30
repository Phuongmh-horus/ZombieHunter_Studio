// Decode a Unity Mesh object (artifact via type tree, or YAML .asset) into plain arrays in UNITY space.
// Handles uncompressed VertexData (channels/streams) and CompressedMesh (PackedBitVector; ModelImporter
// meshCompression > 0). Decoding follows the public format as implemented by AssetStudio (MIT).

const CH = { position: 0, normal: 1, tangent: 2, color: 3, uv0: 4, uv1: 5, weights: 12, indices: 13 };
// VertexFormat (2019+): byte sizes.
const FMT_SIZE = [4, 2, 1, 1, 2, 2, 1, 1, 2, 2, 4, 4];

function hexBytes(s) {
  if (s instanceof Uint8Array) return s;
  const str = String(s || '');
  const out = new Uint8Array(str.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(str.substr(i * 2, 2), 16);
  return out;
}

function half(h) {
  const s = (h & 0x8000) >> 15, e = (h & 0x7c00) >> 10, f = h & 0x03ff;
  if (e === 0) return (s ? -1 : 1) * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? NaN : (s ? -1 : 1) * Infinity;
  return (s ? -1 : 1) * 2 ** (e - 15) * (1 + f / 1024);
}

function readComp(dv, off, fmt) {
  switch (fmt) {
    case 0: return dv.getFloat32(off, true);
    case 1: return half(dv.getUint16(off, true));
    case 2: return dv.getUint8(off) / 255;
    case 3: return Math.max(dv.getInt8(off) / 127, -1);
    case 4: return dv.getUint16(off, true) / 65535;
    case 5: return Math.max(dv.getInt16(off, true) / 32767, -1);
    case 6: return dv.getUint8(off);
    case 7: return dv.getInt8(off);
    case 8: return dv.getUint16(off, true);
    case 9: return dv.getInt16(off, true);
    case 10: return dv.getUint32(off, true);
    case 11: return dv.getInt32(off, true);
    default: throw new Error(`vertex format ${fmt}`);
  }
}

function unpackBits(pbv) {
  const n = Number(pbv.m_NumItems);
  const bits = Number(pbv.m_BitSize ?? 0);
  const data = hexBytes(pbv.m_Data);
  const out = new Uint32Array(n);
  let idx = 0, bit = 0;
  for (let i = 0; i < n; i++) {
    let x = 0, got = 0;
    while (got < bits) {
      x |= ((data[idx] >> bit) << got) >>> 0;
      const take = Math.min(bits - got, 8 - bit);
      bit += take;
      got += take;
      if (bit === 8) { idx++; bit = 0; }
    }
    out[i] = bits >= 32 ? x >>> 0 : (x & ((1 << bits) - 1)) >>> 0;
  }
  return out;
}

function unpackFloats(pbv) {
  const ints = unpackBits(pbv);
  const bits = Number(pbv.m_BitSize ?? 0);
  const scale = bits ? Number(pbv.m_Range) / (2 ** bits - 1) : 0;
  const start = Number(pbv.m_Start);
  return Float32Array.from(ints, (x) => x * scale + start);
}

/** Returns { name, vertexCount, positions, normals, tangents?, colors?, uv0?, uv1?, skinIndex?, skinWeight?, indices(Uint32), submeshes, bindposes, boneNameHashes, aabb, compression } */
export function decodeUnityMesh(m) {
  const sub = (m.m_SubMeshes || []).map((s) => ({ firstByte: Number(s.firstByte), indexCount: Number(s.indexCount), topology: Number(s.topology), baseVertex: Number(s.baseVertex), firstVertex: Number(s.firstVertex), vertexCount: Number(s.vertexCount), aabb: s.localAABB }));
  const vd = m.m_VertexData || {};
  const vcount = Number(vd.m_VertexCount || 0);
  const out = { name: m.m_Name, compression: Number(m.m_MeshCompression || 0), submeshes: sub, aabb: m.m_LocalAABB };
  out.bindposes = (m.m_BindPose || []).map((b) => [b.e00, b.e10, b.e20, b.e30, b.e01, b.e11, b.e21, b.e31, b.e02, b.e12, b.e22, b.e32, b.e03, b.e13, b.e23, b.e33].map(Number)); // column-major (three Matrix4.fromArray)
  out.boneNameHashes = (m.m_BoneNameHashes || []).map(Number);
  const idxBytes = hexBytes(m.m_IndexBuffer);
  const wide = Number(m.m_IndexFormat || 0) === 1;
  if (vcount > 0) {
    const data = hexBytes(vd._typelessdata ?? vd.m_DataSize);
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const chans = (vd.m_Channels || []).map((c) => ({ stream: Number(c.stream), offset: Number(c.offset), format: Number(c.format), dim: Number(c.dimension) & 0xf }));
    // Stream layout: streams back to back, each aligned to 16 bytes; stride = sum of its channels.
    const nStreams = Math.max(0, ...chans.filter((c) => c.dim).map((c) => c.stream)) + 1;
    const strides = new Array(nStreams).fill(0);
    for (const c of chans) if (c.dim) strides[c.stream] = Math.max(strides[c.stream], c.offset + c.dim * FMT_SIZE[c.format]);
    const starts = [];
    let off = 0;
    for (let s = 0; s < nStreams; s++) {
      starts[s] = off;
      off += strides[s] * vcount;
      off = (off + 15) & ~15;
    }
    const read = (ch, Type = Float32Array) => {
      const c = chans[ch];
      if (!c || !c.dim) return null;
      const arr = new Type(vcount * c.dim);
      const sz = FMT_SIZE[c.format];
      for (let v = 0; v < vcount; v++) {
        const base = starts[c.stream] + v * strides[c.stream] + c.offset;
        for (let k = 0; k < c.dim; k++) arr[v * c.dim + k] = readComp(dv, base + k * sz, c.format);
      }
      return { arr, dim: c.dim };
    };
    out.vertexCount = vcount;
    out.positions = read(CH.position)?.arr;
    out.normals = read(CH.normal)?.arr || null;
    const tg = read(CH.tangent);
    out.tangents = tg?.arr || null;
    const col = read(CH.color);
    out.colors = col ? { arr: col.arr, dim: col.dim } : null;
    const u0 = read(CH.uv0);
    out.uv0 = u0 ? to2(u0) : null;
    const u1 = read(CH.uv1);
    out.uv1 = u1 ? to2(u1) : null;
    const w = read(CH.weights);
    const bi = read(CH.indices, Uint32Array);
    if (bi) {
      // Up to 4 influences; 1-3 weights channel dims are completed so they sum to 1.
      out.skinIndex = new Uint16Array(vcount * 4);
      out.skinWeight = new Float32Array(vcount * 4);
      for (let v = 0; v < vcount; v++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          const wi = w && k < w.dim ? w.arr[v * w.dim + k] : k < bi.dim ? (w ? 1 - sum : k === 0 ? 1 : 0) : 0;
          if (k < bi.dim) out.skinIndex[v * 4 + k] = bi.arr[v * bi.dim + k];
          out.skinWeight[v * 4 + k] = k < bi.dim ? wi : 0;
          sum += k < bi.dim ? wi : 0;
        }
      }
    }
    out.indices = new Uint32Array(wide ? idxBytes.byteLength / 4 : idxBytes.byteLength / 2);
    const idv = new DataView(idxBytes.buffer, idxBytes.byteOffset, idxBytes.byteLength);
    for (let i = 0; i < out.indices.length; i++) out.indices[i] = wide ? idv.getUint32(i * 4, true) : idv.getUint16(i * 2, true);
    out.indexSize = wide ? 4 : 2;
  } else {
    decodeCompressed(m.m_CompressedMesh, out);
    out.indexSize = wide ? 4 : 2;
  }
  return out;
}

function to2(u) {
  if (u.dim === 2) return u.arr;
  const n = u.arr.length / u.dim;
  const a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { a[i * 2] = u.arr[i * u.dim]; a[i * 2 + 1] = u.arr[i * u.dim + 1]; }
  return a;
}

function decodeCompressed(cm, out) {
  const pos = unpackFloats(cm.m_Vertices);
  const n = pos.length / 3;
  out.vertexCount = n;
  out.positions = pos;
  // UVs: m_UVInfo packs per channel (4 bits): dimension-1 (2 bits) + exists (bit 2).
  const uvInfo = Number(cm.m_UVInfo || 0);
  if (Number(cm.m_UV?.m_NumItems || 0) > 0) {
    const uv = unpackFloats(cm.m_UV);
    if (uvInfo) {
      let src = 0;
      for (let ch = 0; ch < 8; ch++) {
        const bits = (uvInfo >> (ch * 4)) & 15;
        if (!(bits & 4)) continue;
        const dim = 1 + (bits & 3);
        const a = new Float32Array(n * 2);
        for (let v = 0; v < n; v++) for (let k = 0; k < Math.min(dim, 2); k++) a[v * 2 + k] = uv[src + v * dim + k];
        if (ch === 0) out.uv0 = a;
        if (ch === 1) out.uv1 = a;
        src += n * dim;
      }
    } else {
      out.uv0 = uv.slice(0, n * 2);
      if (uv.length >= n * 4) out.uv1 = uv.slice(n * 2, n * 4);
    }
  }
  if (Number(cm.m_Normals?.m_NumItems || 0) > 0) {
    const nd = unpackFloats(cm.m_Normals);
    const signs = unpackBits(cm.m_NormalSigns);
    out.normals = new Float32Array(n * 3);
    for (let v = 0; v < nd.length / 2; v++) {
      let x = nd[v * 2], y = nd[v * 2 + 1];
      const zz = 1 - x * x - y * y;
      let z;
      if (zz >= 0) z = Math.sqrt(zz);
      else { z = 0; const l = Math.hypot(x, y); x /= l; y /= l; }
      if (signs[v] === 0) z = -z;
      out.normals.set([x, y, z], v * 3);
    }
  }
  if (Number(cm.m_Tangents?.m_NumItems || 0) > 0) {
    const td = unpackFloats(cm.m_Tangents);
    const signs = unpackBits(cm.m_TangentSigns);
    out.tangents = new Float32Array(n * 4);
    for (let v = 0; v < td.length / 2; v++) {
      let x = td[v * 2], y = td[v * 2 + 1];
      const zz = 1 - x * x - y * y;
      let z;
      if (zz >= 0) z = Math.sqrt(zz);
      else { z = 0; const l = Math.hypot(x, y); x /= l; y /= l; }
      if (signs[v * 2] === 0) z = -z;
      out.tangents.set([x, y, z, signs[v * 2 + 1] > 0 ? 1 : -1], v * 4);
    }
  }
  if (Number(cm.m_FloatColors?.m_NumItems || 0) > 0) {
    out.colors = { arr: unpackFloats(cm.m_FloatColors), dim: 4 };
  } else if (Number(cm.m_Colors?.m_NumItems || 0) > 0) {
    const c = unpackBits({ ...cm.m_Colors, m_NumItems: Number(cm.m_Colors.m_NumItems) * 4, m_BitSize: 8 });
    out.colors = { arr: Float32Array.from(c, (x) => x / 255), dim: 4 };
  }
  if (Number(cm.m_Weights?.m_NumItems || 0) > 0) {
    const w = unpackBits(cm.m_Weights);
    const bi = unpackBits(cm.m_BoneIndices);
    out.skinIndex = new Uint16Array(n * 4);
    out.skinWeight = new Float32Array(n * 4);
    let vert = 0, j = 0, sum = 0, bp = 0;
    for (let i = 0; i < w.length; i++) {
      out.skinWeight[vert * 4 + j] = w[i] / 31;
      out.skinIndex[vert * 4 + j] = bi[bp++];
      j++;
      sum += w[i];
      if (sum >= 31) {
        vert++; j = 0; sum = 0;
      } else if (j === 3) {
        out.skinWeight[vert * 4 + 3] = (31 - sum) / 31;
        out.skinIndex[vert * 4 + 3] = bi[bp++];
        vert++; j = 0; sum = 0;
      }
    }
  }
  out.indices = Uint32Array.from(unpackBits(cm.m_Triangles));
}

/** Triangle groups per submesh (index ranges into out.indices, base vertex applied). */
export function trianglesBySubmesh(mesh) {
  const groups = [];
  const flat = [];
  for (const s of mesh.submeshes) {
    if (s.topology !== 0) continue;
    const first = s.firstByte / mesh.indexSize;
    const start = flat.length;
    for (let i = 0; i < s.indexCount; i++) flat.push(mesh.indices[first + i] + s.baseVertex);
    groups.push({ start, count: flat.length - start });
  }
  return { indices: Uint32Array.from(flat), groups };
}
