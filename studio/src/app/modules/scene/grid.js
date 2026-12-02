// Unity-style infinite-looking scene grid: 1 m lines, every 5 m stronger, the two world axes tinted (x red, z blue / y green), faded with the distance to the camera.
// One plane mesh; setPlane('xz' | 'xy' | 'zy', offset) re-orients it for the 2D views (three coordinates).
import * as THREE from 'three';

const VS = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const FS = `
uniform vec3 uU; uniform vec3 uV; uniform vec3 uCam; uniform float uFade; uniform vec3 uColU; uniform vec3 uColV;
varying vec3 vW;
float grid(vec2 p, float s) { vec2 q = p / s; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); return 1.0 - min(min(g.x, g.y), 1.0); }
float axis(float c) { return 1.0 - min(abs(c) / fwidth(c), 1.0); }
void main() {
  vec2 p = vec2(dot(vW, uU), dot(vW, uV));
  float d = length(vW - uCam), fade = 1.0 - smoothstep(uFade * 0.35, uFade, d);
  float a1 = grid(p, 1.0) * 0.22, a5 = grid(p, 5.0) * 0.5;
  vec3 col = vec3(0.72, 0.76, 0.84); float a = max(a1, a5);
  float au = axis(p.y), av = axis(p.x);
  if (au > 0.01) { col = mix(col, uColU, au); a = max(a, au * 0.85); }
  if (av > 0.01) { col = mix(col, uColV, av); a = max(a, av * 0.85); }
  if (a * fade < 0.004) discard;
  gl_FragColor = vec4(col, a * fade);
}`;

export function createGrid(y = 0.18) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uU: { value: new THREE.Vector3(1, 0, 0) }, uV: { value: new THREE.Vector3(0, 0, 1) }, uCam: { value: new THREE.Vector3() }, uFade: { value: 120 }, uColU: { value: new THREE.Color(0xe0484f) }, uColV: { value: new THREE.Color(0x3d7bff) } },
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.name = 'scene-grid'; mesh.renderOrder = -1; mesh.frustumCulled = false;
  const api = {
    mesh,
    /** 'xz' ground (3D, Top), 'xy' wall behind the stacks (Front), 'zy' side wall (Side); `at` = the plane offset along its normal (three units) */
    setPlane(kind, at = y) {
      const u = mat.uniforms;
      mesh.rotation.set(0, 0, 0); mesh.position.set(0, 0, 0);
      if (kind === 'xy') { mesh.position.z = at; u.uU.value.set(1, 0, 0); u.uV.value.set(0, 1, 0); u.uColU.value.set(0xe0484f); u.uColV.value.set(0x46c25a); }
      else if (kind === 'zy') { mesh.rotation.y = Math.PI / 2; mesh.position.x = at; u.uU.value.set(0, 0, -1); u.uV.value.set(0, 1, 0); u.uColU.value.set(0x3d7bff); u.uColV.value.set(0x46c25a); }
      else { mesh.rotation.x = -Math.PI / 2; mesh.position.y = at; u.uU.value.set(1, 0, 0); u.uV.value.set(0, 0, -1); u.uColU.value.set(0xe0484f); u.uColV.value.set(0x3d7bff); }
    },
    /** follow the camera (the plane is finite: 2 x fade wide around the camera's foot point) */
    update(cam, fade) {
      const u = mat.uniforms; u.uCam.value.copy(cam.position); u.uFade.value = fade;
      const s = fade * 2.2; mesh.scale.set(s, s, 1);
      const p = cam.position;
      if (Math.abs(mesh.rotation.x) > 0.1) { mesh.position.x = Math.round(p.x); mesh.position.z = Math.round(p.z); }
      else if (Math.abs(mesh.rotation.y) > 0.1) { mesh.position.y = Math.round(p.y); mesh.position.z = Math.round(p.z); }
      else { mesh.position.x = Math.round(p.x); mesh.position.y = Math.round(p.y); }
    },
  };
  api.setPlane('xz', y);
  return api;
}
