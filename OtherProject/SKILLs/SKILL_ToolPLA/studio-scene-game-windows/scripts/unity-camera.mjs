// Unity camera <-> three.js camera, plus the game-camera resolver shared by the studio, the Game window and the export.
// Convention: three = Unity mirrored on Z (x, y, -z). Unity is left-handed and looks down +z, three is right-handed and
// looks down -z; one Z mirror fixes both, so a camera needs no extra 180 deg turn.
export const toThree = (p) => [p[0], p[1], -p[2]];

/** Unity transform (pos, euler degrees) -> three camera. Unity applies Z, X, Y = three Euler order 'YXZ'. */
export function applyUnityCamera(THREE, cam, pos, rot) {
  const d = Math.PI / 180, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * d, rot[1] * d, rot[2] * d, 'YXZ'));
  cam.position.set(...toThree(pos)); cam.up.set(0, 1, 0); cam.quaternion.set(-q.x, -q.y, q.z, q.w);   // Z mirror of a rotation
}

/** inverse of applyUnityCamera -> { pos, rot } in Unity space, rounded to `digits` (the "Align with scene view" button) */
export function unityCameraOf(THREE, cam, digits = 2) {
  const q = cam.quaternion, e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(-q.x, -q.y, q.z, q.w), 'YXZ');
  const k = 10 ** digits, r = (v) => Math.round(v * k) / k + 0;   // + 0 turns -0 into 0
  return { pos: toThree([cam.position.x, cam.position.y, cam.position.z]).map(r), rot: [e.x, e.y, e.z].map((v) => r(v * 180 / Math.PI)) };
}

/**
 * Effective game camera: the user override (settings.<game>.camera) field by field over the level's own camera.
 * Bad values fall back or clamp, because the override comes from a hand-editable project file.
 */
export function resolveGameCamera(override = {}, level = {}, defaults = { pos: [0, 120, -30], rot: [75, 0, 0], size: 20, fov: 20 }) {
  const o = override || {}, l = level || {};
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const vec = (v, d) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v.slice() : d.slice());
  return {
    projection: (o.projection || l.projection) === 'perspective' ? 'perspective' : 'ortho',
    pos: vec(o.pos, vec(l.pos, defaults.pos)),
    rot: vec(o.rot, vec(l.rot, defaults.rot)),
    size: Math.max(0.5, num(o.size, num(l.size, defaults.size))),
    fov: Math.min(170, Math.max(1, num(o.fov, num(l.fov, defaults.fov)))),
  };
}

/** apply a resolved camera + the view aspect to a three camera (ortho keeps the vertical size like Unity, width follows the screen) */
export function fitGameCamera(THREE, cam, G, aspect) {
  applyUnityCamera(THREE, cam, G.pos, G.rot);
  if (cam.isPerspectiveCamera) { cam.fov = G.fov; cam.aspect = aspect; }
  else { cam.left = -G.size * aspect; cam.right = G.size * aspect; cam.top = G.size; cam.bottom = -G.size; }
  cam.updateProjectionMatrix();
}
