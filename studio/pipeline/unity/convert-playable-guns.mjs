// WWZ Assets/_Game/Playable first-person weapon packs (carbine / lmg / minigun: arms@<gun>.fbx + Unity-baked .anim + PBR PNGs)
//  -> data/unity/models/play_<gun>.json (+ meshes / textures / clips in original | production | lite) + data/unity/playable-guns.json.
// Output ids: play_carbine, play_lmg, play_minigun (role weapon-fps). Runtime: src/game/engine/fps-weapon.js. Notes: docs/PLAYABLE_GUNS.md.
// Usage: node pipeline/unity/convert-playable-guns.mjs [id ...]        (deterministic: two runs give the same bytes, see --check)
//        node pipeline/unity/convert-playable-guns.mjs --check          (runs twice into a temp copy of the output list and compares sha256)
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import sharp from 'sharp';
import { OUT, ROOTS, Manifest, writeJson, sha256File } from './lib/context.mjs';
import { UnityProject } from './lib/unity-yaml.mjs';
import { readAnim, bake, reduce, BOUNDS } from './lib/anim.mjs';
import { ready, originalTier, productionTier, liteTier } from './lib/mesh-tiers.mjs';
import { readPlayFbx, boundsOf } from './lib/play-fbx.mjs';

const PLAYABLE = 'Assets/_Game/Playable';
const TEX_MAX = 512;                       // production + lite texture cap (long side)
const LITE_MESH_RATIO = 0.6;               // same ratio as the other weapons (convert-models.mjs)
const Q = { production: { color: 85, orm: 85, normal: 90 }, lite: { color: 70, orm: 70, normal: 80 } };   // WebP quality
const CLIPS = ['Idle', 'Fire', 'Reload', 'Inspect'];                 // Inspect: original tier only (the ad never plays it)
const SHIPPED_CLIPS = ['Idle', 'Fire', 'Reload'];
const LOOPING = { Idle: true };            // the Unity baked clips carry loop=false; the game loops Idle (and Fire while the trigger is held)

// Material -> texture set. smooth: Unity "smoothness" map (roughness = 1 - smooth) or rough: a roughness map. No .mat exists in the packs
// (no references to these texture GUIDs anywhere in the WWZ project), so this assignment is by file name.
export const GUNS = [
  {
    id: 'play_carbine', dir: 'fps-animated-carbine', fbx: 'arms@carbine.fbx', clipPrefix: 'arms@carbine_carbine_', gun: 'carbine',
    materials: {
      carbine: { color: 'carbineColor', ao: 'carbineAo', metal: 'carbineMetallic', smooth: 'carbinespecular', normal: 'carbineNormal', assumption: 'smoothness taken from carbinespecular.png (the pack has no smoothness map for the gun)' },
      arms: { color: 'armColor', ao: 'armAO', metal: 'armmetallic', smooth: 'armsmoothness', normal: 'armNormal' },
      lens: { color: 'redDot', alpha: true },
    },
  },
  {
    id: 'play_lmg', dir: 'lmg-animated', fbx: 'arms@lmg.fbx', clipPrefix: 'arms@lmg_lmg_', gun: 'lmg',
    materials: {
      lmg: { color: 'lmgcolor', ao: 'lmgAo', metal: 'lmgMetallic', smooth: 'lmgsmoothness', normal: 'lmgNormal' },
      arms: { color: 'armcolor', ao: 'armsAo', smooth: 'armssmoothness', normal: 'armNormal', assumption: 'no metallic map for the arms: metallic 0' },
    },
  },
  {
    id: 'play_minigun', dir: 'minigun-animated', fbx: 'arms@minigun.fbx', clipPrefix: 'arms@minigun_minigun_', gun: 'minigun',
    materials: {
      minigun: { color: 'minigunColor', ao: 'minigunAO', metal: 'minigunMetallic', rough: 'minigunRoughness', normal: 'minigunNormal' },
      arms: { color: 'armColor', ao: 'armAO', metal: 'armMetallic', rough: 'armRoughness', normal: 'armNormal' },
    },
  },
];

// Where the gun sits in the weapon layer: Unity camera-local pose of the FBX origin (camera at the origin looking +Z, Y up, metres), tuned by
// eye against the reference screenshot (Screenshot from 2026-11-30 11-28-50.png: hands at the lower right, barrel towards the centre) at fov 37.
// ASSUMPTION: not read from Unity (the pack has no prefab / scene); runtime and docs state this.
const VIEW = {
  // 2026-12-03: set by the user from the studio's Player camera inspector (Playable/AssaultRifle-FPP.png, Minigun-FPP.png; LMG = rifle with sideways 0.035 and pitch -5):
  // sideways / height / distance (m), pitch / yaw (deg), size. src/game/engine/fps-views.mjs must equal these
  play_carbine: { pos: [0.02, -0.12, 0.15], eulerDeg: [-3.5, -2.5, 0], scale: 0.45 },
  play_lmg: { pos: [0.035, -0.12, 0.15], eulerDeg: [-5, -2.5, 0], scale: 0.45 },
  play_minigun: { pos: [0.035, -0.15, 0.4], eulerDeg: [-7, -2, 0], scale: 0.45 },
};

const r5 = (v) => +(+v).toFixed(5);
const rel = (abs) => path.relative(OUT, abs).split(path.sep).join('/');
const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;
const ctxOf = () => {
  const root = ROOTS.WWZ;
  const project = new UnityProject(path.join(root, 'Assets'), [path.join(root, PLAYABLE)]);
  return { tag: 'WWZ', root, project };
};

/** records written files (path, bytes, gzip size, sha256) */
class Files {
  constructor() { this.rows = []; }
  put(abs, buf, info) {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, buf);
    const row = { file: rel(abs), bytes: buf.length, gzip: gz(buf), sha256: crypto.createHash('sha256').update(buf).digest('hex'), ...info };
    this.rows.push(row);
    return row;
  }
}

// ---------------------------------------------------------------------------------------------------- textures
async function gray(file, size) {
  let p = sharp(file).extractChannel(0);
  if (size) p = p.resize(size.w, size.h, { kernel: 'lanczos3' });
  const { data, info } = await p.raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 1) throw new Error(`${file}: expected 1 channel, got ${info.channels}`);
  return { data, w: info.width, h: info.height };
}

/** Packed R = ambient occlusion, G = roughness, B = metallic (raw RGB buffer) at `max` px (Infinity = source size). */
async function packOrm(spec, dir, max) {
  const tex = (n) => path.join(dir, 'textures', `${n}.png`);
  const meta = await sharp(tex(spec.ao)).metadata();
  const s = Math.min(1, max / Math.max(meta.width, meta.height));
  const size = s < 1 ? { w: Math.round(meta.width * s), h: Math.round(meta.height * s) } : null;
  const W = size ? size.w : meta.width, H = size ? size.h : meta.height;
  const ao = await gray(tex(spec.ao), size);
  const sm = spec.smooth ? await gray(tex(spec.smooth), size) : null;
  const ro = spec.rough ? await gray(tex(spec.rough), size) : null;
  const me = spec.metal ? await gray(tex(spec.metal), size) : null;
  if (!sm && !ro) throw new Error('material without smoothness/roughness map');
  const out = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    out[i * 3] = ao.data[i];
    out[i * 3 + 1] = ro ? ro.data[i] : 255 - sm.data[i];
    out[i * 3 + 2] = me ? me.data[i] : 0;
  }
  return { data: out, w: W, h: H };
}

function fit(w, h, max) {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

async function writeTextures(g, c, files) {
  const dir = path.join(c.root, PLAYABLE, g.dir);
  const textures = {}, materials = {};
  const src = (n) => Manifest.source(c, path.join(dir, 'textures', `${n}.png`));
  for (const [mname, spec] of Object.entries(g.materials)) {
    const mid = `${g.id}-${mname}`;
    const mat = { name: mname, shader: { name: spec.alpha ? 'zh/fps-lens' : 'zh/fps-pbr' }, textures: {} };
    if (spec.assumption) mat.assumption = spec.assumption;
    const add = async (role, kind, sources, makeTier) => {
      const id = `${mid}-${role}`;
      const tiers = {};
      for (const tier of ['original', 'production', 'lite']) {
        const { buf, w, h, ext } = await makeTier(tier);
        const abs = path.join(OUT, tier, 'textures', `${id}.${ext}`);
        files.put(abs, buf, { tier, kind: 'texture', id });
        tiers[tier] = { file: rel(abs), bytes: buf.length, width: w, height: h };
      }
      textures[id] = { source: sources.map((n) => src(n)), role, kind, data: role !== 'color', srcWidth: tiers.original.width, srcHeight: tiers.original.height, wrap: 0, filter: 1, mipmaps: true, tiers };
      mat.textures[role] = { tex: id };
    };
    // colour (sRGB as stored: the PLA/WWZ projects render in Gamma, values are used unconverted)
    await add('color', 'albedo', [spec.color], async (tier) => {
      const file = path.join(dir, 'textures', `${spec.color}.png`);
      if (tier === 'original') return { buf: fs.readFileSync(file), ...(await dims(file)), ext: 'png' };
      const m = await sharp(file).metadata();
      const { w, h } = fit(m.width, m.height, spec.alpha ? 256 : TEX_MAX);
      let p = sharp(file).resize(w, h, { kernel: 'lanczos3' });
      if (!spec.alpha) p = p.removeAlpha();
      return { buf: await p.webp({ quality: Q[tier].color, alphaQuality: 90, effort: 6 }).toBuffer(), w, h, ext: 'webp' };
    });
    if (spec.alpha) { materials[mid] = mat; continue; }
    await add('normal', 'normal', [spec.normal], async (tier) => {
      const file = path.join(dir, 'textures', `${spec.normal}.png`);
      if (tier === 'original') return { buf: fs.readFileSync(file), ...(await dims(file)), ext: 'png' };
      const m = await sharp(file).metadata();
      const { w, h } = fit(m.width, m.height, TEX_MAX);
      return { buf: await sharp(file).resize(w, h, { kernel: 'lanczos3' }).removeAlpha().webp({ quality: Q[tier].normal, effort: 6 }).toBuffer(), w, h, ext: 'webp' };
    });
    const ormSources = [spec.ao, spec.smooth || spec.rough, spec.metal].filter(Boolean);
    await add('orm', 'packed R=ao G=roughness B=metallic', ormSources, async (tier) => {
      const px = await packOrm(spec, dir, tier === 'original' ? Infinity : TEX_MAX);
      const img = sharp(px.data, { raw: { width: px.w, height: px.h, channels: 3 } });
      return { buf: tier === 'original' ? await img.png({ compressionLevel: 9 }).toBuffer() : await img.webp({ quality: Q[tier].orm, effort: 6 }).toBuffer(), w: px.w, h: px.h, ext: tier === 'original' ? 'png' : 'webp' };
    });
    materials[mid] = mat;
  }
  return { textures, materials };
}
async function dims(file) { const m = await sharp(file).metadata(); return { w: m.width, h: m.height }; }

// ---------------------------------------------------------------------------------------------------- meshes
function meshSourceOf(p) {
  const d = { vertexCount: p.positions.length / 3, positions: p.positions, normals: p.normals, tangents: null, colors: null, uv0: p.uv, uv1: null, skinIndex: p.skinIndex || null, skinWeight: p.skinWeight || null };
  return { vc: d.vertexCount, indices: p.indices, groups: [{ start: 0, count: p.indices.length, mat: 0 }], d };
}

function writeMeshes(g, model, files) {
  const meshes = {}, parts = [];
  const used = new Set();
  for (const p of model.parts) {
    let id = `${g.id}-${p.name.replace(/[^A-Za-z0-9_]/g, '_')}`;
    while (used.has(id)) id += '_';
    used.add(id);
    const s = meshSourceOf(p);
    const tiers = {};
    const put = (tier, bytes, extra = {}) => {
      const abs = path.join(OUT, tier, 'meshes', `${id}.zmesh`);
      files.put(abs, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), { tier, kind: 'mesh', id });
      tiers[tier] = { file: rel(abs), bytes: bytes.length, ...extra };
    };
    put('original', originalTier(s));
    put('production', productionTier(s));
    const lite = liteTier(s, LITE_MESH_RATIO);
    put('lite', lite.bytes, { tris: lite.tris, verts: lite.verts, ratioTarget: LITE_MESH_RATIO });
    meshes[id] = { name: p.name, fbxVerts: p.sourceVerts, fbxTris: p.sourceTris, verts: s.vc, tris: p.indices.length / 3, submeshes: 1, bones: p.bones ? p.bones.length : 0, bindposes: p.bindposes || [], attrs: { normal: !!p.normals, uv: !!p.uv, skin: !!p.skinIndex }, aabb: boundsOf(p.positions), tiers };
    parts.push({ node: p.node, id, mats: [`${g.id}-${p.material}`], enabled: true, ...(p.bones ? { skin: { bones: p.bones, rootBone: -1 } } : {}) });
  }
  return { meshes, parts };
}

// ---------------------------------------------------------------------------------------------------- clips
const PROP = { quaternion: 'q', position: 'p', scale: 's' };
const DIM = { q: 4, p: 3, s: 3 };

function angle(a, b) {
  const d = Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) / (Math.hypot(...a) * Math.hypot(...b)));
  return 2 * Math.acos(d);
}
const diffMax = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
function restOf(node, p) { return p === 'q' ? node.r : p === 'p' ? node.t : node.s; }
const errOf = (p, a, b) => (p === 'q' ? angle(a, b) : diffMax(a, b));

/** value of a packed track at time t (linear / slerp, as three.js plays it) */
function evalTrack(t, time) {
  const dim = DIM[t.p], n = t.t.length;
  const at = (i) => t.v.slice(i * dim, i * dim + dim);
  if (n === 1 || time <= t.t[0]) return at(0);
  if (time >= t.t[n - 1]) return at(n - 1);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t.t[m] <= time) lo = m; else hi = m; }
  const a = at(lo), b = at(hi), f = (time - t.t[lo]) / (t.t[hi] - t.t[lo]);
  if (t.p !== 'q') return a.map((v, k) => v + (b[k] - v) * f);
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const bb = d < 0 ? b.map((v) => -v) : b;
  d = Math.abs(d);
  if (d > 0.9995) { const r = a.map((v, k) => v + (bb[k] - v) * f); const l = Math.hypot(...r); return r.map((v) => v / l); }
  const th = Math.acos(d), sn = Math.sin(th), wa = Math.sin((1 - f) * th) / sn, wb = Math.sin(f * th) / sn;
  return a.map((v, k) => v * wa + bb[k] * wb);
}

function pathIndex(nodes) {
  const full = nodes.map((n, i) => {
    const parts = [];
    for (let k = i; k > 0; k = nodes[k].p) parts.unshift(nodes[k].n);
    return parts.join('/');
  });
  return new Map(full.map((p, i) => [p, i]));
}

function writeClips(g, c, project, model, files) {
  const dir = path.join(c.root, PLAYABLE, g.dir, 'source');
  const byPath = pathIndex(model.nodes);
  const clips = {}, named = {};
  for (const name of CLIPS) {
    const abs = path.join(dir, `${g.clipPrefix}${name}_Baked.anim`);
    const a = readAnim(project, abs);
    if (a.unsupported.eulerCurves || a.unsupported.floatCurves.length) throw new Error(`${abs}: euler/float curves not handled`);
    const baked = bake(a);
    const id = `${g.id}-${name}`;
    const dense = baked.tracks.map((t) => {
      const node = byPath.get(t.path);
      if (node === undefined) throw new Error(`${abs}: curve path ${t.path} not in the FBX hierarchy`);
      return { n: node, p: PROP[t.prop], t: t.times, v: t.values };
    });
    // loop seam of the source clip: largest jump (rad / m) between the first and the last key of any track; matters for Idle, which the game loops
    let seam = 0;
    for (const t of dense) { const dim = DIM[t.p]; seam = Math.max(seam, errOf(t.p, t.v.slice(0, dim), t.v.slice(-dim))); }
    const head = { format: 'zh-fps-clip', version: 1, id, gun: g.id, name, duration: a.duration, fps: a.sampleRate, loop: !!LOOPING[name], sourceLoop: a.loop, loopSeam: +seam.toFixed(4) };
    const info = { name, duration: a.duration, loop: !!LOOPING[name], fps: a.sampleRate, source: Manifest.source(c, abs), maxBakeError: { value: r5(baked.maxBakeError), note: 'dense 120 Hz bake vs Hermite at mid points (rad for rotation, m for position)' }, denseKeys: dense.reduce((s, t) => s + t.t.length, 0), tiers: {} };
    const stats = {};
    for (const tier of ['original', 'production', 'lite']) {
      if (tier !== 'original' && !SHIPPED_CLIPS.includes(name)) continue;
      let tracks, bounds = null;
      if (tier === 'original') tracks = dense.map((t) => ({ ...t, t: t.t.map((x) => +x.toFixed(6)), v: t.v.map((x) => +x.toFixed(7)) }));
      else {
        bounds = BOUNDS[tier];
        const bk = { quaternion: bounds.quaternion, position: bounds.position, scale: bounds.scale };
        const red = reduce(baked.tracks.map((t) => ({ ...t })), bk);
        const vd = tier === 'production' ? 5 : 4;
        tracks = [];
        red.forEach((t, i) => {
          const p = PROP[t.prop];
          const rounded = { n: dense[i].n, p, t: t.times.map((x) => +x.toFixed(5)), v: t.values.map((x) => +x.toFixed(vd)) };   // times to 10 us: 4 digits cost up to 3.5e-3 rad on the fastest finger motion
          const rest = restOf(model.nodes[rounded.n], p);
          // single-key track equal to the node's rest pose: Unity and three both leave the node there, nothing to store
          if (rounded.t.length === 1 && errOf(p, rounded.v, rest) <= bk[t.prop]) return;
          tracks.push(rounded);
        });
        // error of the stored data against the dense bake (dropped tracks = rest pose), at every dense sample
        const err = { position: 0, rotation: 0, scale: 0 };
        dense.forEach((dtr, i) => {
          const st = tracks.find((x) => x.n === dtr.n && x.p === dtr.p);
          const dim = DIM[dtr.p];
          for (let k = 0; k < dtr.t.length; k++) {
            const exact = dtr.v.slice(k * dim, k * dim + dim);
            const got = st ? evalTrack(st, dtr.t[k]) : restOf(model.nodes[dtr.n], dtr.p);
            const e = errOf(dtr.p, exact, got);
            const key = dtr.p === 'q' ? 'rotation' : dtr.p === 'p' ? 'position' : 'scale';
            if (e > err[key]) err[key] = e;
          }
        });
        stats[tier] = { position_m: +err.position.toExponential(2), rotation_rad: +err.rotation.toExponential(2), rotation_deg: +(err.rotation * 180 / Math.PI).toFixed(3), scale: +err.scale.toExponential(2), bounds };
      }
      const json = JSON.stringify({ ...head, tier, bounds, tracks: tracks.map((t) => [t.n, t.p, t.t, t.v]) });
      const abs = path.join(OUT, tier, 'clips', `${id}.json`);
      const row = files.put(abs, Buffer.from(json), { tier, kind: 'clip', id });
      info.tiers[tier] = { file: rel(abs), bytes: row.bytes, gzip: row.gzip, tracks: tracks.length, keys: tracks.reduce((s, t) => s + t.t.length, 0), ...(stats[tier] ? { error: stats[tier] } : {}) };
    }
    info.loopSeam = head.loopSeam;
    clips[id] = info;
    if (SHIPPED_CLIPS.includes(name)) named[name] = id;
  }
  return { clips, named };
}

// ---------------------------------------------------------------------------------------------------- one gun
async function convertGun(g, c, project, files) {
  const fbxAbs = path.join(c.root, PLAYABLE, g.dir, 'source', g.fbx);
  const model = readPlayFbx(fbxAbs, path.basename(g.fbx, '.fbx'));
  const { meshes, parts } = writeMeshes(g, model, files);
  const { textures, materials } = await writeTextures(g, c, files);
  for (const p of parts) for (const m of p.mats) if (!materials[m]) throw new Error(`${g.id}: material ${m} has no texture set`);
  const { clips, named } = writeClips(g, c, project, model, files);
  const warnings = [];
  const unusedBones = new Set(model.nodes.map((n, i) => (n.kind === 'bone' ? i : -1)).filter((i) => i >= 0));
  for (const p of parts) if (p.skin) for (const b of p.skin.bones) unusedBones.delete(b);
  if (unusedBones.size) warnings.push(`${unusedBones.size} bone node(s) not referenced by the skin: ${[...unusedBones].map((i) => model.nodes[i].n).join(', ')}`);
  const out = {
    format: 'zh-unity-model', version: 1, id: g.id, role: 'weapon-fps', source: Manifest.source(c, fbxAbs),
    coords: 'unity local TRS (left-handed, Y up, metres); quaternions xyzw; runtime converts three.z = -unity.z (createUnityRoot)',
    importer: { unit: 'cm -> m (x0.01)', handedness: 'x negated, winding reversed', note: 'FBX read with three FBXLoader; verified against the Unity-baked clips (docs/PLAYABLE_GUNS.md)' },
    view: { note: 'Camera-local pose of the FBX origin in the weapon layer (camera at the origin looking +Z). Scale 0.507 = the arms node scale of the Beachhead prefabs (Weapon_*.prefab, Render/arms@*). ASSUMPTION: position and angles tuned by eye against Playable/Screenshot (map camera fov 60), not read from Unity; override per scenario with level.weaponView[id].', ...VIEW[g.id] },
    nodes: model.nodes.map((n) => ({ n: n.n, p: n.p, t: n.t, r: n.r, s: n.s, ...(n.kind === 'bone' ? { bone: 1 } : {}) })),
    parts, meshes, materials, textures, clips, named,
    warnings,
  };
  const file = writeJson(path.join(OUT, 'models', `${g.id}.json`), out);
  const buf = fs.readFileSync(file);
  files.rows.push({ file: rel(file), bytes: buf.length, gzip: gz(buf), sha256: crypto.createHash('sha256').update(buf).digest('hex'), tier: 'data', kind: 'model', id: g.id });
  return out;
}

export function summarize(outs, files) {
  const tierBytes = (id, tier, kinds) => files.rows.filter((r) => r.id && (r.id === id || r.id.startsWith(`${id}-`)) && r.tier === tier && (!kinds || kinds.includes(r.kind)));
  const sum = (rows) => ({ files: rows.length, bytes: rows.reduce((s, r) => s + r.bytes, 0), gzip: rows.reduce((s, r) => s + r.gzip, 0) });
  const guns = {};
  for (const o of outs) {
    const model = files.rows.find((r) => r.kind === 'model' && r.id === o.id);
    const t = {};
    for (const tier of ['original', 'production', 'lite']) {
      const rows = tierBytes(o.id, tier);
      t[tier] = { all: sum([...rows, model]), meshes: sum(rows.filter((r) => r.kind === 'mesh')), textures: sum(rows.filter((r) => r.kind === 'texture')), clips: sum(rows.filter((r) => r.kind === 'clip')), modelJson: { bytes: model.bytes, gzip: model.gzip } };   // 'all' includes the model json
    }
    // the studio default tier 'ad' = production geometry + clips, lite textures (src/game/engine/provider.js TIERS)
    t.ad = sum([...tierBytes(o.id, 'production', ['mesh', 'clip']), ...tierBytes(o.id, 'lite', ['texture']), model]);
    guns[o.id] = { source: o.source, modelJson: { file: model.file, bytes: model.bytes, gzip: model.gzip, sha256: model.sha256 }, tiers: t, nodes: o.nodes.length, bones: Math.max(0, ...o.parts.map((p) => p.skin?.bones.length || 0)), meshes: Object.keys(o.meshes).length, verts: Object.values(o.meshes).reduce((s, m) => s + m.verts, 0), tris: Object.values(o.meshes).reduce((s, m) => s + m.tris, 0), named: o.named, clips: o.clips, warnings: o.warnings };
  }
  return guns;
}

export async function run(want = []) {
  await ready;
  const c = ctxOf();
  const files = new Files();
  const outs = [];
  for (const g of GUNS.filter((x) => !want.length || want.includes(x.id))) {
    const t = Date.now();
    const out = await convertGun(g, c, c.project, files);
    outs.push(out);
    console.log(`${g.id}: ${out.nodes.length} nodes, ${out.parts.length} parts, ${Object.keys(out.textures).length} textures, ${Object.keys(out.clips).length} clips (${Date.now() - t} ms)${out.warnings.length ? ' WARN ' + out.warnings.join('; ') : ''}`);
  }
  const guns = summarize(outs, files);
  const doc = { format: 'zh-playable-guns', version: 1, generator: 'pipeline/unity/convert-playable-guns.mjs', textureMax: TEX_MAX, textureQuality: Q, liteMeshRatio: LITE_MESH_RATIO, clipBounds: BOUNDS, guns, files: files.rows.sort((a, b) => a.file.localeCompare(b.file)) };
  writeJson(path.join(OUT, 'playable-guns.json'), doc, true);
  return doc;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const want = args.filter((a) => !a.startsWith('--'));
  const doc = await run(want);
  if (args.includes('--check')) {
    const first = Object.fromEntries(doc.files.map((f) => [f.file, f.sha256]));
    const doc2 = await run(want);
    const bad = doc2.files.filter((f) => first[f.file] !== f.sha256).map((f) => f.file);
    console.log(bad.length ? `NOT deterministic: ${bad.length} file(s) differ, e.g. ${bad.slice(0, 3).join(', ')}` : `deterministic: ${doc2.files.length} files identical on the second run (sha256)`);
    process.exitCode = bad.length ? 1 : 0;
  }
  for (const [id, gun] of Object.entries(doc.guns)) {
    const t = gun.tiers;
    console.log(`${id}: production ${t.production.all.bytes} B (gzip ${t.production.all.gzip}); ad-mix ${t.ad.bytes} B (gzip ${t.ad.gzip}); lite ${t.lite.all.bytes} B; original ${t.original.all.bytes} B`);
  }
  void sha256File;
}
