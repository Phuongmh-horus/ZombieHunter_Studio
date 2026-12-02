// Fallback when a model has no Unity import artifact in either project's Library: read the FBX with three's FBXLoader
// and reproduce Unity's import of one mesh (found by node/mesh name): pivot reset (as AgeEvolution fbx.mjs resetPivots),
// file/global scale from .meta, handedness flip (x -> -x, winding reversed). Result has the decodeUnityMesh shape.
// Tagged `fallback: 'fbxloader'` so the oracle table lists it separately (no Unity artifact to compare against).
import fs from 'fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

THREE.TextureLoader.prototype.load = function skipTexture() {
  return new THREE.Texture();
};
const cache = new Map();

function load(project, fbxPath) {
  if (cache.has(fbxPath)) return cache.get(fbxPath);
  const imp = project.meta(fbxPath).ModelImporter || {};
  const bytes = fs.readFileSync(fbxPath);
  const warn = console.warn;
  console.warn = () => {};
  const root = new FBXLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  console.warn = warn;
  const fileUnit = Number(root.userData.unitScaleFactor ?? 1);
  const useFileScale = Number(imp.meshes?.useFileScale ?? 1) === 1;
  const scale = Number(imp.meshes?.globalScale ?? 1) * (useFileScale ? fileUnit * 0.01 : 1);
  const r = { root, scale, fileUnit, useFileScale };
  cache.set(fbxPath, r);
  return r;
}

const clean = (s) => String(s).replace(/\s/g, '_').replace(/[[\].:/]/g, '');

/** Mesh by node name (Unity names the mesh after its node). */
export function fbxMeshByName(project, fbxPath, name) {
  const { root, scale } = load(project, fbxPath);
  let found = null;
  root.traverse((o) => {
    if (!found && o.isMesh && (o.name === name || clean(o.name) === clean(name))) found = o;
  });
  if (!found) return null;
  const g = found.geometry.clone();
  const p = found.userData.transformData?.rotationPivot;
  if (p && (p[0] || p[1] || p[2])) g.translate(-p[0], -p[1], -p[2]);
  const ni = g.index ? g.index.array : null;
  const count = ni ? ni.length : g.attributes.position.count;
  const take = (attr, k) => (attr ? Float32Array.from({ length: count * k }, (_, i) => attr.array[(ni ? ni[Math.floor(i / k)] : Math.floor(i / k)) * k + (i % k)]) : null);
  const pos = take(g.attributes.position, 3);
  const nrm = take(g.attributes.normal, 3);
  const uv = take(g.attributes.uv, 2);
  const uv1 = take(g.attributes.uv1, 2);
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = -pos[i] * scale;
    pos[i + 1] *= scale;
    pos[i + 2] *= scale;
    if (nrm) nrm[i] = -nrm[i];
  }
  // Weld identical corners (Unity weldVertices=1) and reverse winding for the handedness flip.
  const key = new Map();
  const P = [], N = [], U = [], U1 = [], I = [];
  const groups = g.groups.length ? g.groups : [{ start: 0, count, materialIndex: 0 }];
  const sub = [];
  for (const gr of groups) {
    const first = I.length;
    for (let c = gr.start; c + 2 < gr.start + gr.count; c += 3) {
      for (const corner of [c, c + 2, c + 1]) {
        const k = [pos[corner * 3], pos[corner * 3 + 1], pos[corner * 3 + 2], nrm?.[corner * 3], nrm?.[corner * 3 + 1], nrm?.[corner * 3 + 2], uv?.[corner * 2], uv?.[corner * 2 + 1]].map((v) => (v === undefined ? '' : v.toFixed(6))).join(',');
        let v = key.get(k);
        if (v === undefined) {
          v = P.length / 3;
          key.set(k, v);
          P.push(pos[corner * 3], pos[corner * 3 + 1], pos[corner * 3 + 2]);
          if (nrm) N.push(nrm[corner * 3], nrm[corner * 3 + 1], nrm[corner * 3 + 2]);
          if (uv) U.push(uv[corner * 2], uv[corner * 2 + 1]);
          if (uv1) U1.push(uv1[corner * 2], uv1[corner * 2 + 1]);
        }
        I.push(v);
      }
    }
    sub.push({ firstByte: first * 4, indexCount: I.length - first, topology: 0, baseVertex: 0 });
  }
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { mn[i % 3] = Math.min(mn[i % 3], P[i]); mx[i % 3] = Math.max(mx[i % 3], P[i]); }
  return {
    name: found.name, fallback: 'fbxloader', compression: 0, vertexCount: P.length / 3,
    positions: Float32Array.from(P), normals: N.length ? Float32Array.from(N) : null, uv0: U.length ? Float32Array.from(U) : null, uv1: U1.length ? Float32Array.from(U1) : null,
    tangents: null, colors: null, indices: Uint32Array.from(I), indexSize: 4, submeshes: sub, bindposes: [], boneNameHashes: [],
    aabb: null,
  };
}
