// Unity-like free Scene view: its own WebGL canvas laid over the editor viewport, an orbit camera, and the game camera drawn as a frustum gizmo.
//   RMB or Alt+LMB drag: orbit · LMB / MMB drag: pan · wheel (or Alt+RMB drag): zoom · hold RMB + W A S D Q E: fly (Shift x3) · F: frame
// The caller owns the content: it fills `scene` (its game renderer in world-space mode, no background) and advances it in `update(dt)`.
export function createSceneView({
  THREE, host, scene,
  update = () => {},                 // advance the game renderer's animations
  gameCamera = () => null,           // the game's THREE camera (null: no gizmo)
  clearColor = () => 0x9cc8f2,
  skipInBounds = (o) => false,       // e.g. (o) => o.name === 'background' : keep a huge background out of F / frame
}) {
  const div = document.createElement('div');
  div.style.cssText = 'position:absolute;inset:0;z-index:2';
  host.appendChild(div);
  const gl = new THREE.WebGLRenderer({ antialias: true }); gl.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  gl.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  div.appendChild(gl.domElement);
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 5000);
  const grid = new THREE.GridHelper(200, 100, 0x8899bb, 0x8899bb); grid.material.transparent = true; grid.material.opacity = 0.18; grid.position.y = -0.02; scene.add(grid);
  const orbit = { target: new THREE.Vector3(), yaw: 0, pitch: 0.9, dist: 60 };
  let helper = null, gizmoCam = null, gizmoSrc = null, raf = 0, last = performance.now(), dead = false, drag = null;
  const keys = new Set();

  const place = () => {
    const cp = Math.cos(orbit.pitch);
    cam.position.set(orbit.target.x + orbit.dist * cp * Math.sin(orbit.yaw), orbit.target.y + orbit.dist * Math.sin(orbit.pitch), orbit.target.z + orbit.dist * cp * Math.cos(orbit.yaw));
    cam.lookAt(orbit.target);
  };
  const bounds = () => { const b = new THREE.Box3(); scene.traverse((o) => { if (o.isMesh && !skipInBounds(o)) b.expandByObject(o); }); return b; };
  /** orbit angles that look along a camera's forward vector */
  const aim = (c) => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion); orbit.pitch = Math.asin(Math.min(0.999, -f.y)); orbit.yaw = Math.atan2(-f.x, -f.z); return f; };

  function frame(fromGame = false) {
    const b = bounds(); if (b.isEmpty()) return;
    orbit.target.copy(b.getCenter(new THREE.Vector3()));
    orbit.dist = b.getSize(new THREE.Vector3()).length() / 2 / Math.tan(cam.fov * Math.PI / 360) * 1.05;
    const g = gameCamera(); if (fromGame && g) aim(g);
    place();
  }
  function lookThroughGame() {
    const g = gameCamera(); if (!g) return;
    orbit.dist = Math.max(5, g.position.distanceTo(bounds().getCenter(new THREE.Vector3())));
    orbit.target.copy(g.position).addScaledVector(aim(g), orbit.dist);
    place();
  }
  function syncGizmo() {
    const g = gameCamera();
    if (g !== gizmoSrc) {   // the game swaps its camera object when the projection changes (ortho <-> perspective)
      if (helper) { scene.remove(helper); helper.dispose(); helper = null; }
      gizmoSrc = g; if (g) { gizmoCam = g.clone(); helper = new THREE.CameraHelper(gizmoCam); scene.add(helper); }
    }
    if (!g) return;
    gizmoCam.copy(g);
    gizmoCam.far = Math.max(1, g.position.distanceTo(orbit.target) * 1.05);   // the real far plane (1000 m) would hide the board under a giant frustum
    gizmoCam.updateProjectionMatrix(); helper.update();
  }
  function resize() { const r = div.getBoundingClientRect(); gl.setSize(Math.max(1, r.width), Math.max(1, r.height), false); cam.aspect = r.width / Math.max(1, r.height); cam.updateProjectionMatrix(); }
  function loop(now) {
    if (dead) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (keys.size && drag && drag.fly) {
      const sp = (keys.has('shift') ? 3 : 1) * orbit.dist * 0.9 * dt, f = new THREE.Vector3(), r = new THREE.Vector3(), m = new THREE.Vector3();
      cam.getWorldDirection(f); r.crossVectors(f, cam.up).normalize();
      if (keys.has('w')) m.add(f); if (keys.has('s')) m.sub(f); if (keys.has('d')) m.add(r); if (keys.has('a')) m.sub(r); if (keys.has('e')) m.y += 1; if (keys.has('q')) m.y -= 1;
      if (m.lengthSq()) { orbit.target.addScaledVector(m.normalize(), sp); place(); }
    }
    gl.setClearColor(new THREE.Color(clearColor()), 1);
    update(dt); syncGizmo(); gl.render(scene, cam);
    raf = requestAnimationFrame(loop);
  }

  // ---- input ----
  const el = gl.domElement;
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic events in tests */ }
    const kind = e.button === 2 ? (e.altKey ? 'zoom' : 'orbit') : e.button === 0 && e.altKey ? 'orbit' : 'pan';
    drag = { kind, x: e.clientX, y: e.clientY, fly: e.button === 2 };
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (drag.kind === 'orbit') { orbit.yaw -= dx * 0.006; orbit.pitch = Math.max(-1.55, Math.min(1.55, orbit.pitch + dy * 0.006)); }
    else if (drag.kind === 'zoom') orbit.dist = Math.max(1, orbit.dist * Math.exp(dy * 0.005));
    else {   // pan: one pixel = the world size of a pixel at the target distance, so the board sticks to the cursor
      const k = 2 * orbit.dist * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, el.clientHeight), r = new THREE.Vector3(), u = new THREE.Vector3();
      r.setFromMatrixColumn(cam.matrix, 0); u.setFromMatrixColumn(cam.matrix, 1);
      orbit.target.addScaledVector(r, -dx * k).addScaledVector(u, dy * k);
    }
    place();
  });
  const up = () => { drag = null; keys.clear(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); orbit.dist = Math.max(1, orbit.dist * Math.exp(e.deltaY * 0.001)); place(); }, { passive: false });
  // capture phase: while RMB is held, W A S D Q E belong to the scene, not to the editor's global shortcuts
  const key = (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (drag && drag.fly && ('wasdqe'.includes(k) || k === 'shift')) {
      if (e.type === 'keydown') keys.add(k); else keys.delete(k);
      e.preventDefault(); e.stopPropagation(); return;
    }
    if (e.type === 'keydown' && k === 'f' && !e.ctrlKey && !e.metaKey) { frame(false); e.preventDefault(); e.stopPropagation(); }
  };
  addEventListener('keydown', key, true); addEventListener('keyup', key, true);
  const ro = new ResizeObserver(resize); ro.observe(div);
  resize(); place(); raf = requestAnimationFrame(loop);

  return {
    camera: cam, frame, lookThroughGame,
    dispose() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect();
      removeEventListener('keydown', key, true); removeEventListener('keyup', key, true);
      scene.remove(grid); if (helper) { scene.remove(helper); helper.dispose(); }
      gl.dispose(); div.remove();
    },
  };
}
