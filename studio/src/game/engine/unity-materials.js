// Unity material description (pipeline/unity/lib/materials.mjs) -> three.js material(s), one mapping per shader found
// in the PLA closure. The PLA project renders in GAMMA colour space (ProjectSettings m_ActiveColorSpace: 0): textures
// and colours are used without conversion and the renderer must not sRGB-encode (see setupUnityRenderer in unity-model.js),
// so blending/fog happen on the same values as in Unity.
// Each mapping records `userData.unityShader` and `userData.approx` (null when the shader math is reproduced exactly).
import * as THREE from 'three';

const col = (c, d = [1, 1, 1, 1]) => c || d;
const st = (desc, prop) => desc.textures[prop]?.st || [1, 1, 0, 0];

function applyST(tex, s) {
  if (!tex) return tex;
  if (s[0] === 1 && s[1] === 1 && s[2] === 0 && s[3] === 0) return tex;
  const t = tex.clone();
  t.repeat.set(s[0], s[1]);
  t.offset.set(s[2], s[3]);
  t.needsUpdate = true;
  return t;
}

// UnityEngine.Rendering.CullMode: 0 Off, 1 Front (shows back faces), 2 Back (shows front faces).
const CULL = { 0: THREE.DoubleSide, 1: THREE.BackSide, 2: THREE.FrontSide };

/** Planar projected shadow pass of Horus/BakeShadow (vertex projected along _LightDirection onto origin.y + _ShadowHeight). */
export function createBakeShadowMaterial(desc) {
  const c = col(desc.colors._ShadowColor, [0, 0, 0, 0.3]);
  const L = col(desc.colors._LightDirection, [0.15, 0.7, 0.3, 0.3]);
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0], c[1], c[2]), transparent: true, opacity: c[3], depthWrite: false, fog: false });
  // Unity stencil: Comp Equal 0, Pass IncrWrap -> each pixel shadowed once, never over the body (body pass increments).
  Object.assign(m, { stencilWrite: true, stencilRef: 0, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.IncrementWrapStencilOp, stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp });
  const rota = desc.keywords.includes('_SHADOWROTA_ON');
  const height = Number(desc.floats._ShadowHeight || 0);
  m.onBeforeCompile = (sh) => {
    // Light direction is a Unity-space vector; the unity root mirrors z.
    sh.uniforms.uLightDir = { value: new THREE.Vector3(L[0], L[1], -L[2]) };
    sh.uniforms.uShadowHeight = { value: height };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uLightDir; uniform float uShadowHeight;').replace(
      '#include <project_vertex>',
      rota
        ? `vec4 wp = modelMatrix * vec4(transformed.x, 0.0, transformed.z, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(wp.x, wp.y + uShadowHeight, wp.z, 1.0); vec4 mvPosition = viewMatrix * wp;`
        : `float originY = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y + uShadowHeight;
           vec4 wp = modelMatrix * vec4(transformed, 1.0);
           float hyp = (wp.y - originY) / (-uLightDir.y);
           vec3 sp = wp.xyz + uLightDir * hyp;
           vec4 mvPosition = viewMatrix * vec4(sp.x, originY + uShadowHeight, sp.z, 1.0);
           gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  m.userData = { unityShader: 'Horus/BakeShadow#Shadow', approx: null };
  return m;
}

/**
 * desc: material description; tex(prop) -> THREE.Texture|null; opts: { lightMap, lightMapIntensity, skinned }.
 * Returns { material, shadow? } (shadow = extra pass material for Horus/BakeShadow).
 */
export function createUnityMaterial(desc, tex, opts = {}) {
  const name = desc.shader?.name || '';
  const kw = new Set(desc.keywords || []);
  const color = col(desc.colors._Color);
  const map = applyST(tex('_MainTex'), st(desc, '_MainTex'));
  const lm = opts.lightMap ? { lightMap: opts.lightMap, lightMapIntensity: opts.lightMapIntensity ?? 1 } : {};
  let material;
  let shadow = null;
  let approx = null;
  switch (name) {
    case 'PoisonBall': {
      material = new THREE.MeshMatcapMaterial({ matcap: tex('_Matcap') });
      const detail = desc.colors._DetailColor || [0.02, 0.52, 0];
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uPoisonNoiseA = { value: tex('_Noise1') };
        shader.uniforms.uPoisonNoiseB = { value: tex('_Noise2') };
        shader.uniforms.uPoisonColor = { value: new THREE.Vector3(...detail.slice(0, 3)) };
        shader.fragmentShader = 'uniform sampler2D uPoisonNoiseA, uPoisonNoiseB;\nuniform vec3 uPoisonColor;\n' + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace('vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;', `
          float rim = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 5.0);
          vec3 noise = texture2D(uPoisonNoiseA, uv).rgb * texture2D(uPoisonNoiseB, uv * 0.5).rgb;
          vec3 outgoingLight = matcapColor.rgb + uPoisonColor * (noise + rim);
        `);
      };
      approx = 'PoisonBall matcap, two noise maps and Fresnel rim; motion comes from the projectile pose';
      break;
    }
    case 'Horus/BakeShadow': {
      material = new THREE.MeshBasicMaterial({ map, fog: false });
      Object.assign(material, { stencilWrite: true, stencilRef: 0, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.IncrementWrapStencilOp });
      if (kw.has('_ENABLESHADOW_ON')) shadow = createBakeShadowMaterial(desc);
      break;
    }
    case 'Horus/Unlit/Texture Color':
    case 'Unlit/Texture':
    case 'Mobile/Unlit (Supports Lightmap)':
      material = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(color[0], color[1], color[2]), fog: name === 'Mobile/Unlit (Supports Lightmap)', ...lm });
      if (name === 'Horus/Unlit/Texture Color' && color[3] < 1) approx = 'alpha of _Color ignored (shader is opaque)';
      break;
    case 'Unlit/Transparent':
      material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false });
      break;
    case 'Horus/Unlit/Decoration':
      material = new THREE.MeshBasicMaterial({ map, fog: true });
      approx = '_Decor/_Mask layer not composited (no decor texture bound on M_FP_W114)';
      break;
    case 'Mobile/Diffuse':
    case 'Legacy Shaders/Diffuse': {
      // Mobile/Diffuse has no _Color property: a _Color left in the .mat (WWZ03 M_Assets_Z03 = red) is ignored by Unity
      const c = name === 'Mobile/Diffuse' ? [1, 1, 1] : color;
      material = opts.lightMap ? new THREE.MeshBasicMaterial({ map, color: new THREE.Color(c[0], c[1], c[2]), ...lm }) : new THREE.MeshLambertMaterial({ map, color: new THREE.Color(c[0], c[1], c[2]) });
      if (!opts.lightMap) approx = 'Lambert without lightmap: realtime light model of three differs from Unity forward base';
      break;
    }
    case 'Horus/Transparent/Cutout smoothly/Diffuse':
      material = opts.lightMap ? new THREE.MeshBasicMaterial({ map, color: new THREE.Color(color[0], color[1], color[2]), opacity: color[3], ...lm }) : new THREE.MeshLambertMaterial({ map, color: new THREE.Color(color[0], color[1], color[2]), opacity: color[3] });
      Object.assign(material, { transparent: true, depthWrite: false, side: CULL[Number(desc.floats._Cull ?? 0)] ?? THREE.DoubleSide });
      material.userData.queue = 2550;   // CutoutSmooth-Diffuse.shader "Queue"="AlphaTest+100": before every Transparent (3000) object
      break;
    case 'Horus/Unlit/Transparent Modify Opacity': {
      const o = Number(desc.floats._Opacity ?? 1);
      material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: true, opacity: kw.has('_MULORSUB_ON') ? o : 1 });
      if (!kw.has('_MULORSUB_ON') && o !== 0) approx = 'subtractive opacity mode approximated';
      break;
    }
    case 'Horus/Terrain/4 Modifiable Details':
    case 'Horus/Terrain/4 Rotatable Details':   // = Modifiable without _MaskMultiply (default 1)
      material = terrainMaterial(desc, tex, opts);
      break;
    case 'Horus/Terrain/4 Details': {   // WWZ: scalar tiling per layer, no offset / rotation
      const colors = { ...desc.colors };
      for (const k of ['_Tiling', '_Tiling1', '_Tiling2', '_Tiling3', '_Tiling4']) if (desc.floats[k] != null && !colors[k]) colors[k] = [Number(desc.floats[k]), Number(desc.floats[k]), 0, 0];
      material = terrainMaterial({ ...desc, colors, floats: { ...desc.floats, _Rotate: 0, _Rotate1: 0, _Rotate2: 0, _Rotate3: 0, _Rotate4: 0 } }, tex, opts);
      break;
    }
    case 'Horus/GodRay 2':
      material = godRayMaterial(desc);
      break;
    case 'Horus/GodRay 3':   // WWZ "GodRay 2.shader": the |u-0.5| falloff narrows towards uv.y = 1 (remap over (1-uv.y)/2)
      material = godRayMaterial(desc, true);
      break;
    case 'Horus/Unlit/Transparent':   // WWZ THIN/Shaders/Unlit-Transparent.shader: tex, alpha blend, ZWrite off, Cull [_Cull], fog
      material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: true, side: CULL[Number(desc.floats._Cull ?? 0)] ?? THREE.DoubleSide });
      break;
    case 'Horus/UnlitTransparentWithOpacity':   // WWZ TIENTV/ShaderHaveOpacitySlide.shader: alpha *= _Opacity, Cull Off, no fog
      material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, opacity: Number(desc.floats._Opacity ?? 0.5) });
      break;
    case 'Horus/Unlit/Texture - No Fog': {   // tex * _Color, fog mixed in by _Fog (0 = none)
      const fogK = Number(desc.floats._Fog ?? 0);
      material = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(color[0], color[1], color[2]), fog: fogK >= 0.5 });
      if (fogK > 0 && fogK < 1) approx = `_Fog ${fogK} rounded to ${fogK >= 0.5 ? 'full' : 'no'} fog`;
      break;
    }
    case 'Legacy Shaders/Particles/Additive':
    case 'Unlit/S_Fire':
    case 'Unlit/S_Fire_Ver2':
    case 'Unlit/S_Bloom':
    case 'PLCustoms/Fresnel':
      material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: new THREE.Color(...col(desc.colors._TintColor || desc.colors._Color, [0.5, 0.5, 0.5, 0.5]).slice(0, 3)) });
      if (name !== 'Legacy Shaders/Particles/Additive') approx = `effect shader "${name}" drawn as an additive texture (1 object per map at most)`;
      break;
    case 'Unlit/GlowEye':
      material = glowEyeMaterial(desc, tex('_MainTex'));
      break;
    case 'Custom/CutoutShader':
      // ColorMask 0 + stencil write: invisible stencil mask for the sewer hole.
      material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
      approx = 'stencil mask not used by any other material in the scene; drawn as invisible';
      break;
    case 'UI/HealthBarCustomColor':
      material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false });
      approx = 'world health bar: fill/colour logic not reproduced (hidden by default, shown by gameplay)';
      break;
    case 'Mobile/Particles/Additive':
    case 'Particles/Additive':
      material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: new THREE.Color(...col(desc.colors._TintColor, [0.5, 0.5, 0.5, 0.5]).slice(0, 3)).multiplyScalar(2) });
      break;
    case 'Mobile/Particles/Alpha Blended':
    case 'Particles/Alpha Blended':
      material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false });
      break;
    default:
      material = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(color[0], color[1], color[2]), ...lm });
      approx = `shader "${name}" not mapped: unlit texture fallback`;
  }
  material.name = desc.name;
  material.userData = { ...material.userData, unityShader: name, approx: approx ?? material.userData?.approx ?? null, material: desc.path };
  return { material, shadow };
}

function terrainMaterial(desc, tex, opts) {
  const kw = new Set(desc.keywords || []);
  const v4 = (k, d) => new THREE.Vector4(...col(desc.colors[k], d));
  const f = (k) => Number(desc.floats[k] || 0);
  const uniforms = {
    uBase: { value: tex('_Base') }, uMask: { value: tex('_Mask') },
    uTex1: { value: tex('_Tex1') }, uTex2: { value: tex('_Tex2') }, uTex3: { value: tex('_Tex3') }, uTex4: { value: tex('_Tex4') },
    uT0: { value: v4('_Tiling', [50, 50, 0, 0]) }, uT1: { value: v4('_Tiling1', [50, 50, 0, 0]) }, uT2: { value: v4('_Tiling2', [50, 50, 0, 0]) }, uT3: { value: v4('_Tiling3', [50, 50, 0, 0]) }, uT4: { value: v4('_Tiling4', [50, 50, 0, 0]) },
    uR: { value: new THREE.Vector4(f('_Rotate'), f('_Rotate1'), f('_Rotate2'), f('_Rotate3')).multiplyScalar(Math.PI / 180) }, uR4: { value: (f('_Rotate4') * Math.PI) / 180 },
    uMaskMul: { value: v4('_MaskMultiply', [1, 1, 1, 1]) },
    uLightMap: { value: opts.lightMap || null }, uLMScale: { value: opts.lightMapIntensity ?? 1 },
  };
  const defines = {};
  for (let i = 1; i <= 4; i++) if (kw.has(`_TOGGLE${i}_ON`) && desc.textures[`_Tex${i}`]) defines[`TOGGLE${i}`] = 1;
  if (opts.lightMap) defines.USE_LM = 1;
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, uniforms]), defines, fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec2 uv1; varying vec2 vUv; varying vec2 vUv1;
      void main() { vUv = uv; vUv1 = uv1; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform sampler2D uBase, uMask, uTex1, uTex2, uTex3, uTex4, uLightMap; uniform vec4 uT0, uT1, uT2, uT3, uT4, uR, uMaskMul; uniform float uR4, uLMScale;
      varying vec2 vUv; varying vec2 vUv1;
      vec2 rot(vec2 uv, float a) { float s = sin(a), c = cos(a); return vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y); }
      void main() {
        vec4 c = texture2D(uBase, rot(vUv * uT0.xy + uT0.zw, uR.x));
        vec4 mask = texture2D(uMask, vUv);
        #ifdef TOGGLE1
        c = mix(c, texture2D(uTex1, rot(vUv * uT1.xy + uT1.zw, uR.y)), mask.r * uMaskMul.r);
        #endif
        #ifdef TOGGLE2
        c = mix(c, texture2D(uTex2, rot(vUv * uT2.xy + uT2.zw, uR.z)), mask.g * uMaskMul.g);
        #endif
        #ifdef TOGGLE3
        c = mix(c, texture2D(uTex3, rot(vUv * uT3.xy + uT3.zw, uR.w)), mask.b * uMaskMul.b);
        #endif
        #ifdef TOGGLE4
        c = mix(c, texture2D(uTex4, rot(vUv * uT4.xy + uT4.zw, uR4)), mask.a * uMaskMul.a);
        #endif
        vec3 rgb = c.rgb;
        #ifdef USE_LM
        rgb *= texture2D(uLightMap, vUv1).rgb * uLMScale;
        #endif
        gl_FragColor = vec4(rgb, 1.0);
        #include <fog_fragment>
      }`,
  });
  m.userData = { approx: opts.lightMap ? null : 'terrain without lightmap: Lambert lighting omitted' };
  return m;
}

function godRayMaterial(desc, taper = false) {
  const c = col(desc.colors._Color, [1, 1, 1, 0.5]);
  const kw = new Set(desc.keywords || []);
  const additive = Number(desc.floats._DstBlend ?? 1) === 1;
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Vector4(...c) }, uPower: { value: Number(desc.floats._Power ?? 1) }, uFade: { value: new THREE.Vector4(...col(desc.colors._Fade, [0, 1, 0, 1])) } }]),
    defines: { ...(kw.has('_FADEX_ON') ? { FADEX: 1 } : {}), ...(kw.has('_FADEY_ON') ? { FADEY: 1 } : {}) },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    vertexShader: `#include <fog_pars_vertex>
      varying vec2 vUv; void main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `#include <fog_pars_fragment>
      uniform vec4 uColor; uniform float uPower; varying vec2 vUv;
      void main() { vec4 col = uColor; col.a *= vUv.y; col.a *= pow(clamp(1.0 - abs(vUv.x - 0.5) / ${taper ? 'max((1.0 - vUv.y) / 2.0, 1e-4)' : '0.5'}, 0.0, 1.0), uPower);
        gl_FragColor = col;
        #include <fog_fragment>
      }`,
  });
  // MyLib.cginc remap_clamp(|u-0.5|, 0, 0.5, 1, 0); _FADEX/_FADEY keywords select that same falloff in the source we read.
  m.userData = { approx: '_Fade vector not applied beyond the uv.y / |uv.x-0.5| falloff (MyLib.cginc not fully ported)' };
  return m;
}

function glowEyeMaterial(desc, tex) {
  const c = col(desc.colors._Color, [1, 1, 1, 1]);
  return new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: tex }, uTexST: { value: new THREE.Vector4(...st(desc, '_MainTex')) },
      uColor: { value: new THREE.Color(c[0], c[1], c[2]) }, uDissolve: { value: Number(desc.floats._DissolveAmount || 0) },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
    vertexShader: `
      #include <skinning_pars_vertex>
      varying vec2 vUv;
      uniform vec4 uTexST;
      void main() {
        vUv = uv * uTexST.xy + uTexST.zw;
        #include <begin_vertex>
        #include <skinbase_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      uniform vec3 uColor;
      uniform float uDissolve;
      varying vec2 vUv;
      void main() {
        float glow = texture2D(uTex, vUv).r;
        gl_FragColor = vec4(uColor, mix(glow, 0.0, uDissolve));
      }
    `,
  });
}
