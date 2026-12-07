// Shared asset registry for one converter run: meshes (3 tiers), materials, textures (3 tiers), clips (3 tiers).
import fs from 'fs';
import path from 'path';
import { OUT, Manifest, writeJson, ctx, sha256File } from './context.mjs';
import { fbxMeshByName } from './fbx-fallback.mjs';
import { decodeUnityMesh, trianglesBySubmesh } from './mesh.mjs';
import { meshSource, originalTier, productionTier, liteTier } from './mesh-tiers.mjs';
import { readMaterial } from './materials.mjs';
import { TextureLibrary, lunaTextureRules } from './textures.mjs';
import { readAnim, bake, reduce, BOUNDS } from './anim.mjs';
import { parseDoc } from './unity-yaml.mjs';

export const BUILTIN_GUID = '0000000000000000e000000000000000';
// Unity built-in meshes (Library/unity default resources): fileID -> primitive (Unity sizes).
export const BUILTIN_MESH = { 10202: 'Cube', 10206: 'Cylinder', 10207: 'Sphere', 10208: 'Capsule', 10209: 'Plane', 10210: 'Quad' };
const r = (v, d = 6) => +(+v).toFixed(d);

export class AssetRegistry {
  constructor(c, manifest) {
    this.c = c;
    this.manifest = manifest;
    this.meshes = {};
    this.materials = {};
    this.clips = {};
    this.textures = new TextureLibrary(c, OUT, lunaTextureRules(c.root));
  }

  /** Mesh ref {fileID, guid} -> mesh id (writes 3 tiers once). liteRatio: target triangle ratio for lite. */
  mesh(ref, liteRatio = 0.5, nodeName = null) {
    if (!ref?.guid || String(ref.fileID) === '0') return null;
    if (ref.guid === BUILTIN_GUID) return { prim: BUILTIN_MESH[Number(ref.fileID)] || `builtin:${ref.fileID}` };
    const id = `${this.c.tag.toLowerCase()}-${ref.guid.slice(0, 12)}-${String(ref.fileID).replace('-', 'n')}`;
    if (this.meshes[id]) return { id };
    const src = this.c.project.pathOf(ref.guid);
    if (!src) return { missing: ref.guid };
    let m;
    if (/\.asset$/i.test(src)) m = this.yamlMesh(src, ref.fileID);
    else m = this.c.artifacts.mesh(src, ref.fileID);
    let via = m ? `artifact:${this.c.tag}` : null;
    if (!m) {
      // Same FBX bytes imported by the other project (identical .meta importer) -> use that Unity artifact.
      const other = this.c.tag === 'PLA' ? 'WWZ' : 'PLA';
      const oc = ctx(other);
      const twin = findTwin(this.c, oc, src);
      if (twin) { m = oc.artifacts.mesh(twin, ref.fileID); if (m) via = `artifact:${other}`; }
    }
    let d = m ? decodeUnityMesh(m) : null;
    if (!d && /\.fbx$/i.test(src)) {
      // Name of the mesh behind this fileID: from a same-GUID/same-bytes import in the other project when available.
      const other = this.c.tag === 'PLA' ? 'WWZ' : 'PLA';
      const oc = ctx(other);
      const loose = findTwin(this.c, oc, src, true);
      const twinMesh = loose ? oc.artifacts.mesh(loose, ref.fileID) : null;
      const name = twinMesh?.m_Name || MESH_NAME_ASSUMPTIONS[`${ref.guid}:${ref.fileID}`] || nodeName;
      d = name ? fbxMeshByName(this.c.project, src, name) : null;
      if (d) via = twinMesh ? `fbxloader-fallback (fileID->name from ${other} artifact)` : MESH_NAME_ASSUMPTIONS[`${ref.guid}:${ref.fileID}`] ? 'fbxloader-fallback (ASSUMPTION: fileID->name by shape)' : 'fbxloader-fallback (by node name)';
    }
    if (!d) return { missing: `${this.c.project.rel(src)}#${ref.fileID}` };
    const s = meshSource(d);
    const files = {};
    const put = (tier, bytes, extra = {}) => {
      const file = path.join(OUT, tier, 'meshes', `${id}.zmesh`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes);
      this.manifest.add(file, { tier, kind: 'mesh', id, source: { ...Manifest.source(this.c, src), fileID: String(ref.fileID), meshName: d.name }, verts: extra.verts ?? d.vertexCount, tris: extra.tris ?? s.indices.length / 3, bones: d.bindposes.length });
      files[tier] = { file: path.relative(OUT, file).split(path.sep).join('/'), bytes: bytes.length, ...extra };
    };
    put('original', originalTier(s));
    put('production', productionTier(s));
    const lite = liteTier(s, liteRatio);
    put('lite', lite.bytes, { tris: lite.tris, verts: lite.verts, ratioTarget: liteRatio });
    const box = aabbOf(d.positions);
    this.meshes[id] = {
      name: d.name, source: this.c.project.rel(src), fileID: String(ref.fileID), compression: d.compression, via,
      verts: d.vertexCount, tris: s.indices.length / 3, submeshes: s.groups.length, bones: d.bindposes.length,
      bindposes: d.bindposes.map((b) => b.map((v) => r(v, 7))), boneNameHashes: d.boneNameHashes,
      attrs: { normal: !!d.normals, tangent: !!d.tangents, color: !!d.colors, uv: !!d.uv0, uv1: !!d.uv1, skin: !!d.skinIndex },
      aabbUnity: d.aabb ? { center: vec(d.aabb.m_Center), extent: vec(d.aabb.m_Extent) } : null, aabbDecoded: box,
      tiers: files,
    };
    return { id };
  }

  /** Mesh stored as YAML .asset; hex blobs are read from raw text (YAML may coerce digit-only hex to numbers). */
  yamlMesh(src, fileID) {
    const doc = this.c.project.docs(src).find((x) => x.classId === 43 && (String(x.fileId) === String(fileID) || true));
    if (!doc) return null;
    const b = parseDoc(doc, src).body;
    const hex = (key) => doc.raw.match(new RegExp(`\\b${key}: ([0-9a-f]*)\\s*$`, 'm'))?.[1] ?? '';
    b.m_IndexBuffer = hex('m_IndexBuffer');
    b.m_VertexData._typelessdata = hex('_typelessdata');
    return b;
  }

  material(ref) {
    if (!ref?.guid) return null;
    const p = this.c.project.pathOf(ref.guid);
    if (!p || !p.endsWith('.mat')) return null;
    const id = `${this.c.tag.toLowerCase()}-${ref.guid.slice(0, 12)}`;
    if (!this.materials[id]) this.materials[id] = readMaterial(this.c.project, p, (g, role) => this.textures.idFor(g, role));
    return id;
  }

  /** .anim -> clip id (3 tiers). */
  clip(ref) {
    if (!ref?.guid) return null;
    const p = this.c.project.pathOf(ref.guid);
    if (!p || !p.endsWith('.anim')) return p ? { unsupported: this.c.project.rel(p) } : null;
    const id = `${this.c.tag.toLowerCase()}-${ref.guid.slice(0, 12)}`;
    if (this.clips[id]) return id;
    const a = readAnim(this.c.project, p);
    return this.storeClip(id, p, a, bake(a));
  }

  storeClip(id, p, a, { tracks, maxBakeError }) {
    const head = { name: a.name, duration: a.duration, loop: a.loop, legacy: a.legacy, wrapMode: a.wrapMode, sampleRate: a.sampleRate, events: a.events };
    const tiers = {};
    const keys = (t) => t.reduce((s, x) => s + x.times.length, 0);
    // Reduced tiers also round stored decimals (values 5 / 4 digits, times 4): <= 1e-4 extra error, far below the bounds.
    const rnd = (list, vd) => list.map((t) => ({ ...t, times: t.times.map((v) => +v.toFixed(4)), values: t.values.map((v) => +v.toFixed(vd)) }));
    for (const [tier, tr] of [['original', tracks], ['production', rnd(reduce(tracks, BOUNDS.production), 5)], ['lite', rnd(reduce(tracks, BOUNDS.lite), 4)]]) {
      const file = writeJson(path.join(OUT, tier, 'clips', `${id}.json`), { format: 'zh-unity-clip', version: 1, id, ...head, tier, bounds: BOUNDS[tier] || null, tracks: tr });
      this.manifest.add(file, { tier, kind: 'clip', id, source: Manifest.source(this.c, p), keys: keys(tr), tracks: tr.length });
      tiers[tier] = { file: path.relative(OUT, file).split(path.sep).join('/'), bytes: fs.statSync(file).size, keys: keys(tr) };
    }
    this.clips[id] = { ...head, source: this.c.project.rel(p), guid: this.c.project.guidOf(p), tracks: tracks.length, paths: [...new Set(tracks.map((t) => t.path))].length, weightedKeys: a.weighted, unsupported: a.unsupported, maxBakeError: r(maxBakeError, 7), tiers };
    return id;
  }

  async finish() {
    const tex = await this.textures.writeAll(this.manifest, Manifest);
    return tex;
  }
}

function vec(v) {
  return [r(v.x), r(v.y), r(v.z)];
}

function aabbOf(p) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    mn[i % 3] = Math.min(mn[i % 3], p[i]);
    mx[i % 3] = Math.max(mx[i % 3], p[i]);
  }
  return { center: mn.map((v, k) => r((v + mx[k]) / 2)), extent: mn.map((v, k) => r((mx[k] - v) / 2)) };
}

export { trianglesBySubmesh };

// ASSUMPTION (no Unity artifact in either Library, fileID hash not reproducible): Headbullet.fbx has two meshes;
// HeadBullet_2 spans -454..7 cm along x (a streak) -> node "Trail"; HeadBullet_1 is the 17 cm head -> node "Norman".
const MESH_NAME_ASSUMPTIONS = {
  // NapalmBomb1.fbx has one mesh, referenced by the PLA support Rocket prefab.
  '3c882eb0ac75f7e41a8d93e172e6d3cd:2772557922477405789': 'M_JDAM_D',
  // WWZ Assets/SkyBox/Skybox.fbx: no artifact in either Library; legacy fileID 4300000 = the first mesh and the file holds one mesh, 'Skybox' (sky dome of the WWZ map scenes)
  '576fe7c07509fdc40a5e12d8b3536649:4300000': 'Skybox',
  '4899ee58926c5c64780081d6f46e0326:3382162276442254864': 'HeadBullet_2',
  '4899ee58926c5c64780081d6f46e0326:7265780553078131329': 'HeadBullet_1',
};
const twinCache = new Map();
/** Same-named model in the other project with identical bytes and identical ModelImporter settings. */
function findTwin(c, oc, src, loose = false) {
  const ck = `${src}|${loose}`;
  if (twinCache.has(ck)) return twinCache.get(ck);
  let hit = null;
  try {
    const base = path.basename(src);
    const sha = sha256File(src);
    const meta = fs.readFileSync(`${src}.meta`, 'utf8').replace(/^guid:.*$/m, '');
    for (const p of oc.project.guidMap.values()) {
      if (path.basename(p) !== base) continue;
      if (sha256File(p) !== sha) continue;
      if (!loose && fs.readFileSync(`${p}.meta`, 'utf8').replace(/^guid:.*$/m, '') !== meta) continue;
      if (oc.artifacts.fileFor(p).file) { hit = p; break; }
    }
  } catch {}
  twinCache.set(ck, hit);
  return hit;
}
