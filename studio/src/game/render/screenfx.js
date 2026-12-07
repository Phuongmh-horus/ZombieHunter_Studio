import { effectValue } from '../effects.mjs';
// PLA screen-space effects as camera-space quads drawn after the gun (data/unity/fxui.json, pipeline/unity/convert-fx-ui.mjs; ADR 0005):
//   hit()   EffectUI.Play: one of Saw / claw (red), random position in the band of the orientation, rotation +-45 deg, and the full-screen hitBg; both fade with
//           t += dt / duration, a = lerp(1, 0, t * lerp(1, 0.2, t)) until a <= 0.01; a new hit while one plays is ignored (_isPlay)
//   lose()  ScreenImpactEffect.ImpactEffect: Broken_glass (black) stretched over the screen + 400 units, 5 x 0.02 s of +-20 unit jitter, then it stays
// Units are the canvas of the scene (CanvasScaler 1080 x 1920, match height): 1920 units = the screen height. Randomness comes from the event seq (repeatable).
const D = 1;                  // quad distance in front of the camera (beyond every near plane)
const lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
const rnd = (seed, k) => { const x = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };   // 0..1

export function createScreenFx({ THREE, camera, bank }) {
  const group = new THREE.Group(); group.name = 'screenfx'; camera.add(group);
  const quads = {}, own = [];
  let cfg = null, hitAnim = null, glass = null;
  const quad = (tint) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint[0], tint[1], tint[2]), transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
    m.renderOrder = 2000; m.frustumCulled = false; m.visible = false; group.add(m); own.push(m); return m;
  };
  (async () => {
    if (!bank || !bank.has('unity/fxui.json')) return;
    const doc = await bank.json('unity/fxui.json'), tex = async (id) => new THREE.TextureLoader().loadAsync(await bank.url(`unity/${doc.files[id].file}`));
    for (const id of doc.hit.images) quads[id] = quad(doc.hit.tint);
    quads[doc.hit.background] = quad([1, 1, 1]);
    quads[doc.lose.image] = quad(doc.lose.tint);
    await Promise.all(Object.keys(quads).map(async (id) => { try { quads[id].material.map = await tex(id); quads[id].material.needsUpdate = true; } catch { delete quads[id]; } }));
    cfg = doc;
  })();

  /** canvas unit in world size at D and the canvas width in units */
  function frame() {
    const h = 2 * D * Math.tan((camera.fov * Math.PI) / 360), u = h / cfg.canvas.h;
    return { u, w: h * camera.aspect, h };
  }
  return {
    group,
    hit(seed, options) {
      if (!cfg || hitAnim) return;
      const H = cfg.hit, land = camera.aspect > 1, R = land ? H.landscape : H.portrait;
      const id = H.images[Math.floor(rnd(seed, 1) * H.images.length)], q = quads[id], bg = quads[H.background];
      if (!q) return;
      hitAnim = { t: 0, q, bg, duration: effectValue(options?.duration, H.duration, 0.05, 5), opacity: effectValue(options?.opacity, 1, 0, 1), x: lerp(R.x[0], R.x[1], rnd(seed, 2)), y: lerp(R.y[0], R.y[1], rnd(seed, 3)), rot: (rnd(seed, 4) * 2 - 1) * H.rot };
    },
    lose(seed, options) { if (cfg && quads[cfg.lose.image]) glass = { t: 0, seed, opacity: effectValue(options?.opacity, 1, 0, 1) }; },
    reset() { hitAnim = null; glass = null; for (const m of own) m.visible = false; },
    update(dt) {
      if (!cfg) return;
      const f = frame();
      if (hitAnim) {
        const A = hitAnim, H = cfg.hit;
        A.t += dt / A.duration;
        const a = lerp(1, 0, A.t * lerp(1, 0.2, A.t));
        A.q.visible = true; A.q.material.opacity = a * A.opacity;
        A.q.position.set(A.x * f.u, A.y * f.u, -D); A.q.rotation.set(0, 0, (A.rot * Math.PI) / 180); A.q.scale.set(H.size * f.u, H.size * f.u, 1);
        if (A.bg) { A.bg.visible = true; A.bg.material.opacity = a * A.opacity; A.bg.position.set(0, 0, -D); A.bg.scale.set(f.w, f.h, 1); }
        if (a <= 0.01) { A.q.visible = false; if (A.bg) A.bg.visible = false; hitAnim = null; }
      }
      if (glass) {
        const L = cfg.lose, g = quads[L.image], step = Math.floor(glass.t / L.shakeStep);
        glass.t += dt;
        const j = step < L.shakeSteps ? [(rnd(glass.seed, 10 + step) * 2 - 1) * L.shake, (rnd(glass.seed, 20 + step) * 2 - 1) * L.shake] : [0, 0];
        g.visible = true; g.material.opacity = glass.opacity;
        g.position.set(j[0] * f.u, j[1] * f.u, -D); g.scale.set(f.w + L.extra * f.u, f.h + L.extra * f.u, 1);
      }
    },
    dispose() { camera.remove(group); for (const m of own) { m.geometry.dispose(); if (m.material.map) m.material.map.dispose(); m.material.dispose(); } },
  };
}
