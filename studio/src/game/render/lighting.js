// Scenario lighting in the renderer (doc.lighting, sim/scenario.mjs lightingOf). Three parts, all read from the compiled level and re-applied on every setLevel:
//   lightmap    strength of the map's baked lightmap (the map's materials only: MeshBasic lightMapIntensity, the terrain shader's uLMScale); 1 = the Unity look
//   brightness  one full-screen pass drawn after everything 3D (the gun and the effects included): the framebuffer is multiplied (<1) or scaled by 1 + k (>1, up to x2) with the
//               blend unit, so it works for every material of the map (the baked lightmap look, the terrain shader, the sky) without touching a material
//   ambient     multiplies the lights the game adds for what is not baked (assets.lights: the sky / ambient light that falls on zombies, the gun and pickups)
//   lights      movable point lights (Scene view entries `light:<n>`); they light the same dynamic objects only, the map's own lights are baked
// No `lighting` in the level = nothing is added: the scene is exactly what it was.
const NIL = Object.freeze({ lightmap: 1, brightness: 1, ambient: 1, lights: [] });

export function createLighting({ THREE, root, useExposure }) {
  let quad = null, mat = null, own = [];
  const unity = (p) => new THREE.Vector3(p[0], p[1], -p[2]);   // Unity -> three: z flips

  function ensureQuad() {
    if (quad) return;
    mat = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 1 } },
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.0,1.0);}',
      fragmentShader: 'uniform float uK;void main(){gl_FragColor=vec4(vec3(uK),1.0);}',
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.name = 'lighting-exposure'; quad.frustumCulled = false; quad.renderOrder = 5000;
    root.add(quad);
  }

  /** lightmap strength on every material of the map; the base value is kept in userData, so applying twice never compounds */
  function lightmaps(world, k) {
    if (!world) return;
    world.traverse((o) => {
      for (const m of [].concat(o.material || [])) {
        if (m.uniforms && m.uniforms.uLMScale) { if (m.userData.zhLm === undefined) m.userData.zhLm = m.uniforms.uLMScale.value; m.uniforms.uLMScale.value = m.userData.zhLm * k; }
        else if (m.lightMap) { if (m.userData.zhLm === undefined) m.userData.zhLm = m.lightMapIntensity; m.lightMapIntensity = m.userData.zhLm * k; }
      }
    });
  }

  /** @param L compiled `lighting` (or undefined), @param baseLights assets.lights, @param world assets.world (the map) */
  function apply(L, baseLights, world) {
    const l = L || NIL;
    lightmaps(world, l.lightmap);
    // brightness: > 1 adds the picture to itself (dst * (1 + k - 1)); < 1 multiplies it (dst * k); 1 draws nothing
    if (useExposure && l.brightness !== 1) {
      ensureQuad();
      const k = l.brightness;
      mat.uniforms.uK.value = k > 1 ? k - 1 : k;
      mat.blendDst = k > 1 ? THREE.OneFactor : THREE.ZeroFactor;
      quad.visible = true;
    } else if (quad) quad.visible = false;
    // ambient: relative to the intensity the game gave the light (kept in userData, so applying twice never compounds)
    for (const b of baseLights || []) { if (b.userData.zhBase === undefined) b.userData.zhBase = b.intensity; b.intensity = b.userData.zhBase * l.ambient; }
    // movable lights
    for (const o of own) { root.remove(o); o.dispose && o.dispose(); }
    own = [];
    (l.lights || []).forEach((d, i) => {
      const p = new THREE.PointLight(new THREE.Color(d.color), d.intensity * 4, d.range, 2);   // candela-ish: 3 = a lamp that clearly lights a zombie 3 m away
      p.name = `light:${i + 1}`; p.position.copy(unity(d.pos));
      root.add(p); own.push(p);
    });
  }
  function dispose() {
    for (const o of own) root.remove(o);
    own = [];
    if (quad) { root.remove(quad); quad.geometry.dispose(); mat.dispose(); quad = null; }
  }
  return { apply, dispose, get lights() { return own; } };
}
