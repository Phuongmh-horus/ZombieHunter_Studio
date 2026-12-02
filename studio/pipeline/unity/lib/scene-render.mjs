// Static render content of a scene: every MeshRenderer (+MeshFilter) with world matrix, materials, lightmap index +
// scaleOffset (from LightingData.asset), skybox material, lightmap textures (original EXR copy + 8-bit tiers).
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { OUT, Manifest } from './context.mjs';
import { AssetRegistry } from './assets.mjs';
import { decompose, r6a } from './xform.mjs';
import { num, nestedFileId } from './prefab.mjs';
import { parseDoc } from './unity-yaml.mjs';
import { openSerialized, readObject } from './typetree.mjs';

// PLA renders in Gamma colour space: the shader multiplies albedo by the gamma-encoded lightmap value.
// Production/lite lightmaps store srgb(linear bake) / LM_SCALE in 8 bits (no colour-space tag); runtime lightMapIntensity = LM_SCALE.
export const LM_SCALE = 3;

export async function exportStaticScene(c, def, scene, nodes, manifest, liteRatio = 0.7) {
  const reg = new AssetRegistry(c, manifest);
  const compKey = new Map();
  for (const [key, t] of scene.index) if (t.comp && !compKey.has(t.comp)) compKey.set(t.comp, key);
  for (const n of nodes) for (const comp of n.comps) if (!compKey.has(comp)) compKey.set(comp, comp.fileId);
  const abs = path.join(c.root, def.file);
  const docs = c.project.docs(abs);
  const lmsDoc = docs.find((d) => d.classId === 157);
  const lms = lmsDoc ? parseDoc(lmsDoc, abs).body : {};
  const ldPath = lms.m_LightingDataAsset?.guid ? c.project.pathOf(lms.m_LightingDataAsset.guid) : null;
  const lmByKey = new Map();
  const lightmaps = [];
  let ld = null;
  if (ldPath) {
    const sf = openSerialized(ldPath);
    ld = readObject(sf, sf.objects.find((o) => o.classId === 1120));
    ld.m_LightmappedRendererDataIDs.forEach((idp, i) => {
      const key = idp.targetPrefab === '0' ? idp.targetObject : nestedFileId(idp.targetPrefab, idp.targetObject);
      const d = ld.m_LightmappedRendererData[i];
      lmByKey.set(key, { index: d.lightmapIndex, st: r6a([d.lightmapST.x, d.lightmapST.y, d.lightmapST.z, d.lightmapST.w]) });
    });
    for (const [i, lm] of ld.m_Lightmaps.entries()) {
      const ext = sf.externals[lm.m_Lightmap.m_FileID - 1];
      const src = ext && c.project.pathOf(ext.guid);
      lightmaps.push(src ? await writeLightmap(c, src, i, manifest) : { missing: ext?.guid });
    }
  }
  const objects = [];
  const counts = { meshRenderers: 0, activeEnabled: 0, exported: 0, lightmapped: 0, lightingDataEntries: lmByKey.size, missingMesh: 0 };
  const matched = new Set();
  for (const n of nodes) {
    const mr = n.comps.find((x) => x.classId === 23);
    if (!mr) continue;
    counts.meshRenderers++;
    if (!n.activeInHierarchy || num(mr.body.m_Enabled, 1) !== 1) continue;
    counts.activeEnabled++;
    const mf = n.comps.find((x) => x.classId === 33);
    const mesh = mf ? reg.mesh(mf.body.m_Mesh, liteRatio, n.name) : null;
    if (!mesh || mesh.missing) {
      counts.missingMesh++;
      if (mesh?.missing) objects.push({ name: n.name, path: n.path, missing: mesh.missing });
      continue;
    }
    const key = compKey.get(mr);
    const lm = lmByKey.get(key) || null;
    if (lm) { counts.lightmapped++; matched.add(key); }
    counts.exported++;
    objects.push({
      name: n.name, path: n.path, ...mesh, matrix: r6a(Array.from(n.world.elements)), ...decompose(n.world), layer: num(n.go?.m_Layer), static: num(n.go?.m_StaticEditorFlags),
      mats: (mr.body.m_Materials || []).map((x) => reg.material(x)), castShadows: num(mr.body.m_CastShadows), receiveShadows: num(mr.body.m_ReceiveShadows),
      lightmap: lm && lm.index !== 65535 && lm.index !== -1 ? lm : null, lightProbeUsage: num(mr.body.m_LightProbeUsage),
    });
  }
  counts.lightingDataUnmatched = [...lmByKey.keys()].filter((k) => !matched.has(k)).length;
  const rsDoc = docs.find((d) => d.classId === 104);
  const skybox = rsDoc ? reg.material(parseDoc(rsDoc, abs).body.m_SkyboxMaterial) : null;
  const textures = await reg.finish();
  return {
    objects, counts, lightmaps, lightmapScale: LM_SCALE, lightmapsMode: ld?.m_LightmapsMode ?? null,
    skyboxMaterialId: skybox, materials: reg.materials, meshes: reg.meshes, textures,
    unityColorSpace: 'Gamma (ProjectSettings m_ActiveColorSpace: 0)',
  };
}

async function writeLightmap(c, src, index, manifest) {
  const id = `${c.tag.toLowerCase()}-lm-${c.project.guidOf(src).slice(0, 12)}`;
  const tiers = {};
  const origFile = path.join(OUT, 'original', 'lightmaps', `${id}.exr`);
  fs.mkdirSync(path.dirname(origFile), { recursive: true });
  fs.copyFileSync(src, origFile);
  manifest.add(origFile, { tier: 'original', kind: 'lightmap', id, source: Manifest.source(c, src) });
  tiers.original = { file: path.relative(OUT, origFile), bytes: fs.statSync(origFile).size, encoding: 'exr-float-linear (unchanged copy)' };
  const bytes = fs.readFileSync(src);
  const loader = new EXRLoader();
  loader.setDataType(THREE.FloatType);
  const img = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const W = img.width, H = img.height;
  const rgb = Buffer.alloc(W * H * 3);
  let clipped = 0, max = 0;
  const enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // EXRLoader rows are bottom-up (GL texture order); image files are top-down.
    const si = ((H - 1 - y) * W + x) * 4, di = (y * W + x) * 3;
    for (let k = 0; k < 3; k++) {
      const v = img.data[si + k];
      max = Math.max(max, v);
      if (enc(v) > LM_SCALE) clipped++;
      rgb[di + k] = Math.round(Math.max(0, Math.min(1, enc(Math.max(0, v)) / LM_SCALE)) * 255);
    }
  }
  for (const [tier, size] of [['production', 1024], ['lite', 512]]) {
    const buf = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } }).resize(Math.min(W, size), Math.min(H, size), { kernel: 'lanczos3' }).webp({ quality: 90, effort: 6 }).toBuffer();
    const f = path.join(OUT, tier, 'lightmaps', `${id}.webp`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
    manifest.add(f, { tier, kind: 'lightmap', id, source: Manifest.source(c, src) });
    tiers[tier] = { file: path.relative(OUT, f), bytes: buf.length, encoding: `8-bit srgb(linear)/${LM_SCALE}`, size: Math.min(W, size) };
  }
  return { id, index, source: c.project.rel(src), width: W, height: H, maxValue: +max.toFixed(4), clippedChannels: clipped, tiers };
}
