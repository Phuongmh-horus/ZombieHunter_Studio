// Unity Shuriken player for the systems pipeline/unity exported to data/unity/vfx/<id>.json (approximation, see docs/ASSETS_UNITY.md).
// Covered: startDelay / duration / looping, rate + bursts, Sphere(0) / Hemisphere(2) / Cone(4) shapes, start lifetime / speed / size / rotation / colour,
// gravity, Velocity / Force / ClampVelocity (dampen), Size / Color / Rotation over lifetime, texture sheet (UVModule), Billboard + Stretch renderers,
// alpha-blended and additive particle shaders. Mesh renderers whose mesh is missing in the Unity project draw nothing (as in Unity).
// Particles are simulated in the effect's Unity space; the effect group sits under a z-mirrored root (three.z = -unity.z).
import * as THREE from 'three';

const rnd = Math.random;   // presentation only: never read by the sim
const lerp = (a, b, k) => a + (b - a) * k;
function keys(c, t) {   // [[time, value], ...] linear
  if (!c || !c.length) return 1;
  if (t <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) if (t <= c[i][0]) { const [t0, v0] = c[i - 1], [t1, v1] = c[i]; return lerp(v0, v1, (t - t0) / Math.max(1e-6, t1 - t0)); }
  return c[c.length - 1][1];
}
/** MinMaxCurve: constant | twoConstants | curve | twoCurves; r = the particle's random 0..1 */
function curve(m, t = 0, r = 0.5) {
  if (!m) return 0;
  switch (m.mode) {
    case 'constant': return m.scalar;
    case 'twoConstants': return lerp(m.min ?? 0, m.scalar, r);
    case 'curve': return m.scalar * keys(m.curve, t);
    case 'twoCurves': return m.scalar * lerp(keys(m.minCurve, t), keys(m.curve, t), r);
    default: return m.scalar ?? 0;
  }
}
function grad(g, t) {   // gradient {colors:[[t,r,g,b]], alphas:[[t,a]]}
  const c = g.colors || [[0, 1, 1, 1]], a = g.alphas || [[0, 1]];
  const pick = (arr, n) => { if (t <= arr[0][0]) return arr[0].slice(1, 1 + n); for (let i = 1; i < arr.length; i++) if (t <= arr[i][0]) { const k = (t - arr[i - 1][0]) / Math.max(1e-6, arr[i][0] - arr[i - 1][0]); return arr[i].slice(1, 1 + n).map((v, j) => lerp(arr[i - 1][1 + j], v, k)); } return arr[arr.length - 1].slice(1, 1 + n); };
  return [...pick(c, 3), pick(a, 1)[0]];
}
/** MinMaxGradient: color | twoColors | gradient | twoGradients */
function color(m, t, r) {
  if (!m) return [1, 1, 1, 1];
  if (m.mode === 'color') return m.color;
  if (m.mode === 'twoColors') { const a = m.minColor || m.min || [1, 1, 1, 1], b = m.maxColor || m.color || m.max || [1, 1, 1, 1]; return a.map((v, i) => lerp(v, b[i], r)); }
  if (m.mode === 'gradient') return grad(m.gradient, t);
  if (m.mode === 'twoGradients') { const a = grad(m.gradientMin || m.gradient, t), b = grad(m.gradientMax || m.gradient, t); return a.map((v, i) => lerp(v, b[i], r)); }
  return [1, 1, 1, 1];
}

const VS = `attribute vec3 iPos; attribute vec2 iSize; attribute float iRot; attribute vec4 iColor; attribute vec4 iUv; attribute vec3 iVel;
uniform float uMesh; uniform float uTumble; uniform float uStretch; uniform float uLength; uniform float uVelScale; varying vec2 vUv; varying vec4 vColor;
void main(){ vec4 mv = modelViewMatrix * vec4(iPos, 1.0); vec2 c = position.xy;
 if (uMesh > 0.5) {
   float s = sin(iRot), k = cos(iRot);
   vec3 p = position;
   if (uTumble > 0.5) {
     float a = iRot * 0.7 + 1.0;
     p.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.yz;
   }
   p.xy = mat2(k, s, -s, k) * p.xy;
   mv = modelViewMatrix * vec4(iPos + p * iSize.x, 1.0);
 }
 else if (uStretch > 0.5) { vec3 vv = (modelViewMatrix * vec4(iVel, 0.0)).xyz; float sp = length(vv.xy); vec2 d = sp > 1e-5 ? vv.xy / sp : vec2(0.0, 1.0); vec2 n = vec2(-d.y, d.x);
   float len = iSize.x * uLength + sp * uVelScale; mv.xy += d * (c.y * len - len * 0.5) + n * c.x * iSize.x; }
 else { float s = sin(iRot), k = cos(iRot); mv.xy += vec2(c.x * k - c.y * s, c.x * s + c.y * k) * iSize; }
 gl_Position = projectionMatrix * mv; vUv = iUv.xy + uv * iUv.zw; vColor = iColor; }`;
const FS = `uniform sampler2D uTex; uniform float uHasTex; varying vec2 vUv; varying vec4 vColor;
void main(){ vec4 t = uHasTex > 0.5 ? texture2D(uTex, vUv) : vec4(1.0); gl_FragColor = t * vColor; if (gl_FragColor.a < 0.004) discard; }`;

function nodeMatrices(nodes) {
  const m = nodes.map((n) => new THREE.Matrix4().compose(new THREE.Vector3(...n.t), new THREE.Quaternion(...n.r), new THREE.Vector3(...n.s)));
  const world = [], off = [];
  nodes.forEach((n, i) => { world[i] = n.p >= 0 ? world[n.p].clone().multiply(m[i]) : new THREE.Matrix4(); off[i] = !!n.off || (n.p >= 0 && off[n.p]); });   // the effect root itself is placed by the caller
  return { world, off };
}

/** library of effects read from the bank (unity/vfx/<id>.json), textures through the UnityAssets of the game */
export function createVfxLibrary({ bank, assets }) {
  const defs = new Map();
  async function load(id) {
    if (defs.has(id)) return defs.get(id);
    const p = (async () => {
      const path = `unity/vfx/${id}.json`;
      if (!bank || !bank.has(path)) return null;
      const j = await bank.json(path), { world, off } = nodeMatrices(j.nodes);
      const systems = [];
      for (const s of j.systems) {
        if (off[s.node] || !s.renderer || !s.renderer.enabled) continue;
        const meshMode = s.renderer.renderModeName === 'Mesh';
        const mesh = meshMode && s.renderer.mesh?.id
          ? await assets.geometry(s.renderer.mesh.id).catch(() => null)
          : null;
        if (meshMode && !mesh) continue;
        const matId = (s.renderer.materials || [])[0], mat = matId && j.materials[matId];
        const texRef = mat && mat.textures && mat.textures._MainTex, texInfo = texRef && j.textures[texRef.tex];
        let tex = null;
        if (texInfo) { try { tex = await assets.texture(texRef.tex, texInfo); } catch { tex = null; } }
        const shader = mat ? mat.shader.name : '';
        const tint = mat && mat.colors && (mat.colors._TintColor || mat.colors._Color);
        systems.push({ s, M: world[s.node], mesh, tex, additive: /Additive/.test(shader), tint: /Legacy Shaders\/Particles/.test(shader) && tint ? tint.map((v, i) => (i < 3 ? v * 2 : v * 2)) : null });
      }
      return { id, systems };
    })();
    defs.set(id, p);
    return p;
  }

  /** start an effect at a Unity-space pose under `parent` (a z-mirrored root). Returns { group, update(dt) -> alive, dispose } */
  async function spawn(id, parent, pos = [0, 0, 0], quat = [0, 0, 0, 1], scale = 1, include = () => true, { manual = false, atOrigin = false } = {}) {
    const def = await load(id);
    if (!def) return null;
    const group = new THREE.Group(); group.position.set(...pos); group.quaternion.set(...quat); group.scale.setScalar(scale);
    parent.add(group);
    const runs = def.systems.filter(({ s }) => include(s)).map((d) => makeRun(d, group, manual, atOrigin));
    return {
      group,
      emit(n) { for (const r of runs) r.emit(n); },
      update(dt) { let alive = false; for (const r of runs) alive = r.update(dt) || alive; if (!alive) this.dispose(); return alive; },
      stop() { for (const r of runs) r.stopEmit = true; },
      dispose() { if (group.parent) group.parent.remove(group); for (const r of runs) r.dispose(); runs.length = 0; },
    };
  }
  return { load, spawn };
}

function makeRun({ s, M, mesh: modelGeometry, tex, additive, tint }, group, manual, atOrigin) {
  if (atOrigin) M = M.clone().setPosition(0, 0, 0);
  const I = s.modules.InitialModule || {}, Sh = s.modules.ShapeModule, E = s.modules.EmissionModule, Col = s.modules.ColorModule, Sz = s.modules.SizeModule,
    Rot = s.modules.RotationModule, Vel = s.modules.VelocityModule, Frc = s.modules.ForceModule, Clamp = s.modules.ClampVelocityModule, UV = s.modules.UVModule;
  const on = (m) => m && m.enabled;
  const max = Math.min(256, I.maxNumParticles || 64);
  const geo = new THREE.InstancedBufferGeometry();
  const base = modelGeometry || new THREE.PlaneGeometry(1, 1);
  geo.setIndex(base.index?.clone() || null);
  const pos = base.getAttribute('position');
  geo.setAttribute('position', pos.clone());
  geo.setAttribute('uv', base.getAttribute('uv')?.clone() || new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  if (!modelGeometry) base.dispose();
  const A = { iPos: new Float32Array(max * 3), iSize: new Float32Array(max * 2), iRot: new Float32Array(max), iColor: new Float32Array(max * 4), iUv: new Float32Array(max * 4), iVel: new Float32Array(max * 3) };
  const sizes = { iPos: 3, iSize: 2, iRot: 1, iColor: 4, iUv: 4, iVel: 3 };
  for (const [k, arr] of Object.entries(A)) geo.setAttribute(k, new THREE.InstancedBufferAttribute(arr, sizes[k]).setUsage(THREE.DynamicDrawUsage));
  const stretch = s.renderer.renderModeName === 'Stretch';
  const mat = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uMesh: { value: modelGeometry ? 1 : 0 }, uTumble: { value: s.name === 'DropShells' ? 1 : 0 }, uTex: { value: tex }, uHasTex: { value: tex ? 1 : 0 }, uStretch: { value: stretch ? 1 : 0 }, uLength: { value: s.renderer.lengthScale || 1 }, uVelScale: { value: s.renderer.velocityScale || 0 } },
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 10; group.add(mesh);
  const P = [];
  const delay = curve(I.startDelay ?? s.startDelay, 0, rnd()), dur = s.duration || 1;
  let triggerLeft = s.triggerDelay || 0;
  let t = 0, acc = 0; const burstDone = new Map();
  const nodeQ = new THREE.Quaternion(), nodeP = new THREE.Vector3(), nodeS = new THREE.Vector3(); M.decompose(nodeP, nodeQ, nodeS);
  const shapeQ = Sh ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...(Sh.m_Rotation || [0, 0, 0]).map((d) => d * Math.PI / 180), 'YXZ')) : new THREE.Quaternion();
  const g = 9.81, tilesX = on(UV) ? UV.tilesX || 1 : 1, tilesY = on(UV) ? UV.tilesY || 1 : 1;
  const run = { stopEmit: false, emit };
  const vel = new THREE.Vector3(), add = new THREE.Vector3();
  const shapeOffset = new THREE.Vector3(...(Sh?.m_Position || [0, 0, 0]));

  function emit(n) {
    for (let i = 0; i < n && P.length < max; i++) {
      const r = [rnd(), rnd(), rnd(), rnd(), rnd()];
      let pos = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, 1);
      if (on(Sh)) {
        const rad = (Sh.radius && Sh.radius.value) || 0.0001, thick = Sh.radiusThickness ?? 1;
        if (Sh.type === 0 || Sh.type === 2) {   // Sphere, Hemisphere
          dir.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1); dir.normalize();
          if (Sh.type === 2 && dir.z < 0) dir.z = -dir.z;
          pos.copy(dir).multiplyScalar(rad * (1 - thick * rnd()));
        } else if (Sh.type === 4) {   // Cone: base disc, direction opens with the distance from the axis
          const ang = (Sh.angle || 0) * Math.PI / 180, phi = rnd() * Math.PI * 2, rho = Math.sqrt(1 - thick * rnd());
          pos.set(Math.cos(phi) * rho * rad, Math.sin(phi) * rho * rad, 0);
          const tilt = ang * rho; dir.set(Math.sin(tilt) * Math.cos(phi), Math.sin(tilt) * Math.sin(phi), Math.cos(tilt));
        }
        pos.applyQuaternion(shapeQ).add(shapeOffset); dir.applyQuaternion(shapeQ);
      }
      pos.applyMatrix4(M); dir.applyQuaternion(nodeQ);
      const speed = curve(I.startSpeed, 0, r[0]), life = Math.max(0.01, curve(I.startLifetime, 0, r[1]));
      const sz = curve(I.startSize, 0, r[2]) * nodeS.x;
      P.push({ p: pos, v: dir.multiplyScalar(speed * nodeS.x), age: 0, life, size: sz, rot: curve(I.startRotation, 0, r[3]), rv: on(Rot) ? curve(Rot.curve, 0, r[4]) : 0, c0: color(I.startColor, 0, r[0]), r });
    }
  }

  run.update = (dt) => {
    if (triggerLeft > 0) {
      triggerLeft -= dt;
      if (triggerLeft >= 0) return !run.stopEmit;
      dt = -triggerLeft;
    }
    dt *= s.simulationSpeed ?? 1;
    t += dt;
    const tt = t - delay;
    const emitting = !manual && !run.stopEmit && tt >= 0 && (s.looping || tt <= dur);
    if (emitting && on(E)) {
      const lt = s.looping ? tt % dur : tt;
      acc += curve(E.rateOverTime, lt / dur) * dt;
      const n = Math.floor(acc); acc -= n; if (n) emit(n);
      (E.m_Bursts || []).forEach((b, i) => {
        const cycles = b.cycleCount || 1, cyc = Math.floor(tt / dur);
        for (let k = 0; k < cycles; k++) {
          const key = `${i}:${s.looping ? cyc : 0}:${k}`, at = b.time + k * (b.repeatInterval || 0);
          if (!burstDone.has(key) && lt >= at) { burstDone.set(key, 1); if (rnd() <= (b.probability ?? 1)) emit(Math.round(curve(b.countCurve, 0, rnd()))); }
        }
      });
    }
    const gm = curve(I.gravityModifier, 0, 0.5);
    let live = 0;
    for (let i = P.length - 1; i >= 0; i--) {
      const q = P[i]; q.age += dt;
      if (q.age >= q.life) { P.splice(i, 1); continue; }
      const k = q.age / q.life;
      q.v.y -= g * gm * dt;
      if (on(Frc)) q.v.addScaledVector(add.set(curve(Frc.x, k), curve(Frc.y, k), curve(Frc.z, k)), dt);
      vel.copy(q.v);
      if (on(Vel)) { add.set(curve(Vel.x, k, q.r[1]), curve(Vel.y, k, q.r[2]), curve(Vel.z, k, q.r[3])); if (!Vel.inWorldSpace) add.applyQuaternion(nodeQ); vel.add(add); }
      if (on(Clamp)) { const lim = curve(Clamp.magnitude, k), sp = q.v.length(); if (sp > lim) q.v.multiplyScalar(lerp(sp, lim, Clamp.dampen ?? 1) / sp); }
      q.p.addScaledVector(vel, dt);
      q.rot += (s.name === 'DropShells' ? 7 : q.rv) * dt;
      const sz = q.size * (on(Sz) ? curve(Sz.curve, k, q.r[4]) : 1);
      let c = q.c0; if (on(Col)) { const cc = color(Col.gradient, k, q.r[0]); c = c.map((v, j) => v * cc[j]); }
      if (tint) c = c.map((v, j) => v * tint[j]);
      let fu = 0, fv = 0;
      if (on(UV)) { const total = tilesX * tilesY, f = Math.floor(Math.min(0.9999, curve(UV.frameOverTime, k)) * (UV.cycles || 1) * total) % total; fu = f % tilesX; fv = Math.floor(f / tilesX); }
      const o = live++;
      A.iPos.set([q.p.x, q.p.y, q.p.z], o * 3); A.iSize.set([sz, sz], o * 2); A.iRot[o] = q.rot; A.iColor.set(c, o * 4);
      A.iUv.set([fu / tilesX, 1 - (fv + 1) / tilesY, 1 / tilesX, 1 / tilesY], o * 4); A.iVel.set([vel.x, vel.y, vel.z], o * 3);
    }
    geo.instanceCount = live;
    for (const k of Object.keys(A)) geo.getAttribute(k).needsUpdate = true;
    return P.length > 0 || (manual || s.looping ? !run.stopEmit : tt <= dur);
  };
  run.dispose = () => { group.remove(mesh); geo.dispose(); mat.dispose(); };
  return run;
}
