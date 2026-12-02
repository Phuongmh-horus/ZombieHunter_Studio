// Origin: AgeEvolution_Studio/pipeline/unity/geometry.mjs (copied 2026-11-30, unchanged).
// Xử lý geometry thô của FBXLoader (thường không có index) thành mesh indexed gọn:
// weld đỉnh trùng, tùy chọn tính lại pháp tuyến theo góc làm mượt giống bước import của Unity.

const POSITION_QUANT = 1e5;
const NORMAL_QUANT = 1e3;
const UV_QUANT = 1e4;

/** Mở rộng index (nếu có) thành mảng thuộc tính theo từng góc tam giác. */
function expandAttribute(attribute, index, itemSize, ArrayType) {
  if (!attribute) {
    return null;
  }
  const count = index ? index.length : attribute.count;
  const out = new ArrayType(count * itemSize);
  for (let i = 0; i < count; i++) {
    const source = index ? index[i] : i;
    for (let k = 0; k < itemSize; k++) {
      out[i * itemSize + k] = attribute.array[source * itemSize + k];
    }
  }
  return out;
}

/** Tính lại pháp tuyến: trung bình pháp tuyến mặt (trọng số góc) của các mặt trong ngưỡng smoothAngle. */
function computeSmoothNormals(positions, cornerCount, groupsOfCorner, smoothAngleDeg) {
  const faceCount = cornerCount / 3;
  const faceNormals = new Float32Array(faceCount * 3);
  const cornerAngles = new Float32Array(cornerCount);
  for (let f = 0; f < faceCount; f++) {
    const [a, b, c] = [f * 3, f * 3 + 1, f * 3 + 2];
    const p = [a, b, c].map((i) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]);
    const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    faceNormals.set([n[0] / len, n[1] / len, n[2] / len], f * 3);
    for (let k = 0; k < 3; k++) {
      const v0 = p[k];
      const v1 = p[(k + 1) % 3];
      const v2 = p[(k + 2) % 3];
      const d1 = [v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]];
      const d2 = [v2[0] - v0[0], v2[1] - v0[1], v2[2] - v0[2]];
      const l1 = Math.hypot(...d1) || 1;
      const l2 = Math.hypot(...d2) || 1;
      const cos = Math.min(1, Math.max(-1, (d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2]) / (l1 * l2)));
      cornerAngles[f * 3 + k] = Math.acos(cos);
    }
  }
  const cosLimit = Math.cos((smoothAngleDeg * Math.PI) / 180);
  const normals = new Float32Array(cornerCount * 3);
  for (const corners of groupsOfCorner.values()) {
    for (const corner of corners) {
      const face = Math.floor(corner / 3);
      const nx = faceNormals[face * 3];
      const ny = faceNormals[face * 3 + 1];
      const nz = faceNormals[face * 3 + 2];
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const other of corners) {
        const of = Math.floor(other / 3);
        const dot = nx * faceNormals[of * 3] + ny * faceNormals[of * 3 + 1] + nz * faceNormals[of * 3 + 2];
        if (dot >= cosLimit - 1e-6) {
          const w = cornerAngles[other];
          sx += faceNormals[of * 3] * w;
          sy += faceNormals[of * 3 + 1] * w;
          sz += faceNormals[of * 3 + 2] * w;
        }
      }
      const len = Math.hypot(sx, sy, sz) || 1;
      normals.set([sx / len, sy / len, sz / len], corner * 3);
    }
  }
  return normals;
}

/** Nhóm các góc tam giác có cùng vị trí (để tính pháp tuyến mượt). */
function groupCornersByPosition(positions, cornerCount) {
  const groups = new Map();
  for (let i = 0; i < cornerCount; i++) {
    const key = `${Math.round(positions[i * 3] * POSITION_QUANT)},${Math.round(positions[i * 3 + 1] * POSITION_QUANT)},${Math.round(positions[i * 3 + 2] * POSITION_QUANT)}`;
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    list.push(i);
  }
  return groups;
}

/**
 * Dựng geometry indexed từ BufferGeometry của three.
 * options: scale (đổi sang mét), weld, recomputeNormals, smoothAngle (độ), skinned.
 */
export function buildIndexedGeometry(source, options) {
  const index = source.index ? source.index.array : null;
  const cornerCount = index ? index.length : source.attributes.position.count;
  const positions = expandAttribute(source.attributes.position, index, 3, Float32Array);
  for (let i = 0; i < positions.length; i++) {
    positions[i] *= options.scale;
  }
  let normals = expandAttribute(source.attributes.normal, index, 3, Float32Array);
  if (options.recomputeNormals || !normals) {
    normals = computeSmoothNormals(positions, cornerCount, groupCornersByPosition(positions, cornerCount), options.smoothAngle);
  }
  const uv = expandAttribute(source.attributes.uv, index, 2, Float32Array);
  const uv1 = expandAttribute(source.attributes.uv1, index, 2, Float32Array);
  const color = expandAttribute(source.attributes.color, index, source.attributes.color?.itemSize ?? 3, Float32Array);
  const skinIndex = options.skinned ? expandAttribute(source.attributes.skinIndex, index, 4, Uint16Array) : null;
  const skinWeight = options.skinned ? expandAttribute(source.attributes.skinWeight, index, 4, Float32Array) : null;

  const groups = source.groups.length ? source.groups : [{ start: 0, count: cornerCount, materialIndex: 0 }];
  const lookup = new Map();
  const outPositions = [];
  const outNormals = [];
  const outUv = [];
  const outUv1 = [];
  const outColor = [];
  const outSkinIndex = [];
  const outSkinWeight = [];
  const outIndices = [];
  const outGroups = [];

  const vertexFor = (corner) => {
    const keyParts = [
      Math.round(positions[corner * 3] * POSITION_QUANT),
      Math.round(positions[corner * 3 + 1] * POSITION_QUANT),
      Math.round(positions[corner * 3 + 2] * POSITION_QUANT),
      Math.round(normals[corner * 3] * NORMAL_QUANT),
      Math.round(normals[corner * 3 + 1] * NORMAL_QUANT),
      Math.round(normals[corner * 3 + 2] * NORMAL_QUANT),
    ];
    if (uv) {
      keyParts.push(Math.round(uv[corner * 2] * UV_QUANT), Math.round(uv[corner * 2 + 1] * UV_QUANT));
    }
    if (uv1) {
      keyParts.push(Math.round(uv1[corner * 2] * UV_QUANT), Math.round(uv1[corner * 2 + 1] * UV_QUANT));
    }
    if (color) {
      for (let k = 0; k < color.length / cornerCount; k++) {
        keyParts.push(Math.round(color[corner * (color.length / cornerCount) + k] * 255));
      }
    }
    if (skinIndex) {
      for (let k = 0; k < 4; k++) {
        keyParts.push(skinIndex[corner * 4 + k], Math.round(skinWeight[corner * 4 + k] * 1000));
      }
    }
    const key = options.weld ? keyParts.join(',') : `${corner}`;
    let vertex = lookup.get(key);
    if (vertex === undefined) {
      vertex = outPositions.length / 3;
      lookup.set(key, vertex);
      outPositions.push(positions[corner * 3], positions[corner * 3 + 1], positions[corner * 3 + 2]);
      outNormals.push(normals[corner * 3], normals[corner * 3 + 1], normals[corner * 3 + 2]);
      if (uv) {
        outUv.push(uv[corner * 2], uv[corner * 2 + 1]);
      }
      if (uv1) {
        outUv1.push(uv1[corner * 2], uv1[corner * 2 + 1]);
      }
      if (color) {
        const size = color.length / cornerCount;
        for (let k = 0; k < size; k++) {
          outColor.push(color[corner * size + k]);
        }
      }
      if (skinIndex) {
        for (let k = 0; k < 4; k++) {
          outSkinIndex.push(skinIndex[corner * 4 + k]);
          outSkinWeight.push(skinWeight[corner * 4 + k]);
        }
      }
    }
    return vertex;
  };

  for (const group of groups) {
    const start = outIndices.length;
    for (let c = group.start; c + 2 < group.start + group.count; c += 3) {
      const a = vertexFor(c);
      const b = vertexFor(c + 1);
      const d = vertexFor(c + 2);
      if (a === b || b === d || a === d) {
        continue;
      }
      outIndices.push(a, b, d);
    }
    if (outIndices.length > start) {
      outGroups.push({ start, count: outIndices.length - start, materialIndex: group.materialIndex ?? 0 });
    }
  }

  return {
    positions: Float32Array.from(outPositions),
    normals: Float32Array.from(outNormals),
    uv: uv ? Float32Array.from(outUv) : null,
    uv1: uv1 ? Float32Array.from(outUv1) : null,
    color: color ? { itemSize: color.length / cornerCount, data: Float32Array.from(outColor) } : null,
    skinIndex: skinIndex ? Uint16Array.from(outSkinIndex) : null,
    skinWeight: skinWeight ? Float32Array.from(outSkinWeight) : null,
    indices: Uint32Array.from(outIndices),
    groups: outGroups,
  };
}
