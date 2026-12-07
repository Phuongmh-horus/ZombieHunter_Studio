// Props of the "playable 2" brief (reference ZH14 op4 tutorial), converted with the same pipeline and tiers as convert-models.mjs
// (models/<id>.json + mesh/texture in original|production|lite):
//   Oxygen_tanks_02  = PLA ManhGV/BinhGa gas tank (BinhGa.cs: explodes after countExplosion+1 hits, radius 3.2, damage 900)
//   Oil_Barrel_Red   = WWZ _Game/Resources/Bot/Barrel1A.prefab, only the barrel body `Oil_Low` (44 triangles, 512 px red barrel texture); the prefab also
//                      carries 10 debris pieces, an Animator, particles and AI scripts that the playable does not need (dropped on purpose).
// Separate manifest section ('playable2-models') so convert-models.mjs and this script never overwrite each other's manifest rows.
//   node pipeline/unity/convert-playable2-models.mjs [id ...]
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { ctx, OUT, Manifest, writeJson } from './lib/context.mjs';
import { AssetRegistry } from './lib/assets.mjs';
import { ready } from './lib/mesh-tiers.mjs';
import { convertModel, clipsOfController } from './convert-models.mjs';

export const MODELS2 = [
  { id: 'Powerup_MachineGun', tag: 'PLA', prefab: 'Assets/Resources/RewardPrefab/Powerup_MachineGun.prefab', role: 'reward', lite: 0.6, noAnim: true },
  { id: 'SupportRocket', tag: 'PLA', prefab: 'Assets/SONTH/Prefabs/Rocket.prefab', role: 'prop', lite: 1, only: ['Rocket'], noAnim: true },
  { id: 'Oxygen_tanks_02', tag: 'PLA', prefab: 'Assets/ManhGV/BinhGa/Oxygen_tanks_02.prefab', role: 'prop', lite: 0.5 },
  // `only`: renderer node names kept (everything else of the prefab is skipped, nothing written for it); lite 1 = keep all 44 triangles
  // Boss with weak points (BossWeakPointManager + Detector indicators on head / legs / arm), clips Roar / Hit / Attack1 / Attack2 / Walk / Dead: the closest PLA asset to the
  // reference's boss_zom_swat, which exists in neither project. 12000 HP, damage 55 (data/gameplay/pla.json).
  { id: 'boss_zom_ogre_optimize', tag: 'PLA', prefab: 'Assets/_Game/Resources/Bot/boss_zom_ogre_optimize.prefab', role: 'zombie', lite: 0.5, only: ['Zom_Normal_Ogre1_LOD1'] },   // body only: the prefab's `BlobMesh` (poison blob attack) drags in 90 KB of noise textures
  { id: 'Oil_Barrel_Red', tag: 'WWZ', prefab: 'Assets/_Game/Resources/Bot/Barrel1A.prefab', role: 'prop', lite: 1, only: ['Oil_Low'], noAnim: true },
];

await ready;
const want = process.argv.slice(2);
const manifest = new Manifest('playable2-models');
const regs = {};
const outs = [];
for (const def of MODELS2.filter((m) => !want.length || want.includes(m.id))) {
  const reg = regs[def.tag] || (regs[def.tag] = new AssetRegistry(ctx(def.tag), manifest));
  const t = Date.now();
  // Skip renderers / clips we do not want before the registry writes anything for them.
  const mesh = reg.mesh.bind(reg), clip = reg.clip.bind(reg);
  if (def.only) reg.mesh = (ref, lite, name) => (name && !def.only.includes(name) ? null : mesh(ref, lite, name));
  if (def.noAnim) reg.clip = () => null;
  const out = convertModel(def, reg);
  reg.mesh = mesh; reg.clip = clip;
  if (def.noAnim) { out.animators = []; out.legacyAnimation = []; }
  out.reg = def.tag;
  outs.push(out);
  console.log(`${def.id}: ${out.nodes.length} nodes, ${out.parts.length} parts, ${out.colliders.length} colliders (${Date.now() - t} ms)${out.warnings.length ? ' WARN ' + out.warnings.join('; ') : ''}`);
}
const textures = {};
for (const reg of Object.values(regs)) Object.assign(textures, await reg.finish());
// The barrel is a 44-triangle prop seen at ~10 px per cm: its lite texture goes down to 256 px (the shared writer stops at the 512 px Luna cap).
for (const [id, size] of [['wwz-a364e203de9b', 256]]) {
  const t = textures[id];
  if (!t) continue;
  const orig = path.join(OUT, t.tiers.original.file), lite = path.join(OUT, t.tiers.lite.file);
  await sharp(orig).resize(size, size, { kernel: 'lanczos3' }).removeAlpha().webp({ quality: 80, effort: 6 }).toFile(lite);
  Object.assign(t.tiers.lite, { bytes: fs.statSync(lite).size, width: size, height: size });
  const row = manifest.rows.find((r) => r.file === t.tiers.lite.file);
  if (row) Object.assign(row, { bytes: t.tiers.lite.bytes, width: size, height: size, sha256: crypto.createHash('sha256').update(fs.readFileSync(lite)).digest('hex') });
}
for (const out of outs) {
  const reg = regs[out.reg]; delete out.reg;
  const used = (ids) => Object.fromEntries(ids.filter(Boolean).map((id) => [id, reg.materials[id]]));
  out.materials = used([...new Set(out.parts.flatMap((p) => p.mats))]);
  const texIds = new Set(Object.values(out.materials).flatMap((m) => Object.values(m.textures).map((t) => t.tex)));
  out.textures = Object.fromEntries([...texIds].map((id) => [id, textures[id]]));
  const meshIds = new Set([...out.parts.map((p) => p.id), ...out.colliders.map((c) => c.mesh?.id)].filter(Boolean));
  out.meshes = Object.fromEntries([...meshIds].map((id) => [id, reg.meshes[id]]));
  const clipIds = new Set([...out.animators.flatMap((a) => clipsOfController(a.controller)), ...out.legacyAnimation.flatMap((l) => [l.defaultClip, ...l.clips])].filter((x) => typeof x === 'string'));
  out.clips = Object.fromEntries([...clipIds].map((id) => [id, reg.clips[id]]));
  const file = writeJson(path.join(OUT, 'models', `${out.id}.json`), out);
  manifest.add(file, { tier: 'data', kind: 'model', id: out.id, source: out.source, verts: Object.values(out.meshes).reduce((s, m) => s + m.verts, 0), tris: Object.values(out.meshes).reduce((s, m) => s + m.tris, 0), bones: Math.max(0, ...out.parts.map((p) => p.skin?.bones.length || 0)), clips: Object.keys(out.clips).length });
}
manifest.save();
