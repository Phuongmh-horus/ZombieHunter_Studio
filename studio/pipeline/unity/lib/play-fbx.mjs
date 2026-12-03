// FBX of a first-person weapon pack (arms + gun, Cinema 4D export) -> Unity-space node tree + mesh parts, via three's FBXLoader.
// Unity's FBX import for these files (ModelImporter useFileScale 1, globalScale 1, unit = cm, weld on, no pivots/pre-rotations/offsets):
//   position (x, y, z) cm -> (-x, y, z) * 0.01 m, quaternion (x, y, z, w) -> (x, -y, -z, w), scale unchanged, vertex winding reversed,
//   normals (x, y, z) -> (-x, y, z). This was checked against the Unity-baked clips: FBX take evaluated at the clip frames matches the
//   clip's positions to <= 1e-6 m (see docs/PLAYABLE_GUNS.md). Differs from lib/fbx-fallback.mjs in that it keeps the whole hierarchy and the skin.
import fs from 'fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

const CM = 0.01;
const MIRROR = new THREE.Matrix4().makeScale(-CM, CM, CM);   // FBX (right handed, cm) -> Unity (left handed, m)
const MIRROR_INV = MIRROR.clone().invert();

const r7 = (v) => +(+v).toFixed(7);

export function parseFbx(file) {
  const bytes = fs.readFileSync(file);
  const warn = console.warn;
  console.warn = () => {};
  THREE.TextureLoader.prototype.load = function skipTexture() { return new THREE.Texture(); };
  let root;
  try { root = new FBXLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''); } finally { console.warn = warn; }
  return { root, unit: Number(root.userData.unitScaleFactor ?? 1) };
}

/**
 * Returns { nodes, parts, fbxRoot }.
 *  nodes[i] = { n, p, t:[x,y,z] m, r:[x,y,z,w], s:[x,y,z], kind } ; nodes[0] is the prefab root (named after the file, identity), the
 *    FBX scene's top level nodes are its children (so Unity binding paths like "Null/Joint/L_arm" resolve from nodes[0]).
 *  parts[i] = { node, name, material, positions, normals, uv, skinIndex?, skinWeight?, indices (Uint32), bones?, bindposes? }
 *    welded (position+normal+uv+skin identical), Unity handedness, winding reversed.
 */
export function readPlayFbx(file, rootName) {
  const { root, unit } = parseFbx(file);
  if (Math.abs(unit - 1) > 1e-9) throw new Error(`${file}: unitScaleFactor ${unit}, converter assumes centimetres (1)`);
  const nodes = [{ n: rootName, p: -1, t: [0, 0, 0], r: [0, 0, 0, 1], s: [1, 1, 1], kind: 'root' }];
  const index = new Map([[root, 0]]);
  const list = [root];
  const walk = (o, parent) => {
    for (const c of o.children) {
      const i = nodes.length;
      index.set(c, i);
      list.push(c);
      nodes.push({
        n: c.name, p: parent,
        t: [-c.position.x * CM, c.position.y * CM, c.position.z * CM].map(r7),
        r: [c.quaternion.x, -c.quaternion.y, -c.quaternion.z, c.quaternion.w].map(r7),
        s: [c.scale.x, c.scale.y, c.scale.z].map(r7),
        kind: c.isBone ? 'bone' : c.isMesh ? 'mesh' : 'group',
      });
      walk(c, i);
    }
  };
  walk(root, 0);
  // duplicate sibling names would break Unity binding paths
  const seen = new Set();
  for (const n of nodes) {
    const k = `${n.p}/${n.n}`;
    if (seen.has(k)) throw new Error(`duplicate sibling name ${k}`);
    seen.add(k);
  }
  const parts = [];
  for (const o of list) {
    if (!o.isMesh) continue;
    parts.push(readMesh(o, index));
  }
  return { nodes, parts, fbxRoot: root, index };
}

function readMesh(o, index) {
  const g = o.geometry;
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  const count = g.index ? g.index.count : P.count;
  const idx = g.index ? g.index.array : null;
  const skinned = !!(o.isSkinnedMesh && SI && SW);
  const matName = [].concat(o.material)[0]?.name ?? '';
  if (g.groups.length > 1) throw new Error(`${o.name}: ${g.groups.length} material groups, converter handles one per mesh`);
  const out = { P: [], N: [], U: [], SI: [], SW: [], I: [] };
  const key = new Map();
  for (let c = 0; c < count; c += 3) {
    for (const corner of [c, c + 2, c + 1]) {   // reversed winding (handedness flip)
      const v = idx ? idx[corner] : corner;
      const px = -P.getX(v) * CM, py = P.getY(v) * CM, pz = P.getZ(v) * CM;
      const nx = N ? -N.getX(v) : 0, ny = N ? N.getY(v) : 0, nz = N ? N.getZ(v) : 0;
      const u0 = U ? U.getX(v) : 0, u1 = U ? U.getY(v) : 0;
      const parts = [px, py, pz, nx, ny, nz, u0, u1];
      if (skinned) for (let k = 0; k < 4; k++) parts.push(SI.getComponent(v, k), SW.getComponent(v, k));
      const kk = parts.map((x) => Math.round(x * 1e6)).join(',');
      let w = key.get(kk);
      if (w === undefined) {
        w = out.P.length / 3;
        key.set(kk, w);
        out.P.push(px, py, pz);
        if (N) out.N.push(nx, ny, nz);
        if (U) out.U.push(u0, u1);
        if (skinned) for (let k = 0; k < 4; k++) { out.SI.push(SI.getComponent(v, k)); out.SW.push(SW.getComponent(v, k)); }
      }
      out.I.push(w);
    }
  }
  const part = {
    node: index.get(o), name: o.name, material: matName, sourceVerts: P.count, sourceTris: count / 3,
    positions: Float32Array.from(out.P), normals: N ? Float32Array.from(out.N) : null, uv: U ? Float32Array.from(out.U) : null,
    indices: Uint32Array.from(out.I),
  };
  if (skinned) {
    part.skinIndex = Uint16Array.from(out.SI);
    part.skinWeight = Float32Array.from(out.SW);
    // vertex normalisation: weights as stored in the FBX sum to 1 (checked by the converter report)
    part.bones = o.skeleton.bones.map((b) => {
      if (!index.has(b)) throw new Error(`bone ${b.name} not in the scene hierarchy`);
      return index.get(b);
    });
    // Unity bindpose = bone.worldToLocal * mesh.localToWorld (at bind); three: boneInverse * bindMatrix. Conjugate FBX -> Unity space.
    part.bindposes = o.skeleton.boneInverses.map((bi) => {
      const m = MIRROR.clone().multiply(bi.clone().multiply(o.bindMatrix)).multiply(MIRROR_INV);
      return m.elements.map(r7);
    });
  }
  return part;
}

export function boundsOf(positions) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) { const k = i % 3; if (positions[i] < mn[k]) mn[k] = positions[i]; if (positions[i] > mx[k]) mx[k] = positions[i]; }
  return { min: mn.map(r7), max: mx.map(r7) };
}
