// World transforms of a flattened node tree in UNITY space (same TRS matrix math as Unity; no axis change).
import * as THREE from 'three';
import { localTRS, isActive } from './prefab.mjs';

const r6 = (v) => +(+v).toFixed(6);
export const r6a = (a) => a.map(r6);

/** Annotate every node with .parentRef, .world (Matrix4), .activeInHierarchy, .path. */
export function computeWorld(root, base = new THREE.Matrix4()) {
  const visit = (n, parent, parentMatrix, parentActive, parentPath) => {
    const { pos, rot, scl } = localTRS(n);
    n.parentRef = parent;
    n.local = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion(...rot), new THREE.Vector3(...scl));
    n.world = parentMatrix.clone().multiply(n.local);
    n.activeInHierarchy = parentActive && isActive(n);
    n.path = parentPath ? `${parentPath}/${n.name}` : n.name;
    for (const c of n.children) visit(c, n, n.world, n.activeInHierarchy, n.path);
  };
  visit(root, null, base, true, root.sceneRoot ? '' : null);
}

/** {pos, rot(quat xyzw), scl, euler(deg, Unity ZXY order)} of a world matrix. */
export function decompose(m) {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  m.decompose(p, q, s);
  return { pos: r6a(p.toArray()), rot: r6a([q.x, q.y, q.z, q.w]), scl: r6a(s.toArray()), euler: r6a(unityEuler(q)) };
}

/** Unity eulerAngles (degrees; rotation order Z, X, Y applied as Y*X*Z) of a quaternion. */
export function unityEuler(q) {
  const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
  const d = (v) => { let x = THREE.MathUtils.radToDeg(v); x = ((x % 360) + 360) % 360; return x; };
  return [d(e.x), d(e.y), d(e.z)];
}

export function worldPos(n) {
  if (!n?.world) return null;
  return r6a(new THREE.Vector3().setFromMatrixPosition(n.world).toArray());
}

/** Walk helper. */
export function allNodes(root) {
  const out = [];
  const w = (n) => { if (n.removed) return; out.push(n); n.children.forEach(w); };
  w(root);
  return out;
}
