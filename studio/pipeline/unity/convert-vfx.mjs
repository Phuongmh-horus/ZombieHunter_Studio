// Gameplay VFX prefabs -> data/unity/vfx/<id>.json : node tree + every ParticleSystem's key parameters (enabled modules,
// MinMaxCurve / MinMaxGradient summarised), renderer material (shader + textures in 3 tiers), Line/Trail renderers.
// These are DATA for an approximate runtime particle player: Unity's particle simulation is not reproduced exactly.
// Usage: node pipeline/unity/convert-vfx.mjs
import fs from 'node:fs';
import path from 'path';
import sharp from 'sharp';
import * as THREE from 'three';
import { ctx, OUT, Manifest, writeJson, relOf } from './lib/context.mjs';
import { computeWorld, decompose, allNodes, r6a } from './lib/xform.mjs';
import { localTRS, num, idOf } from './lib/prefab.mjs';
import { AssetRegistry } from './lib/assets.mjs';
import { ready } from './lib/mesh-tiers.mjs';

const c = ctx('PLA');
const pickupPrefabs = ['powerup_reward_hitable', 'Powerup_Lazer', 'Powerup_MachineGun']
  .map((id) => `Assets/Resources/RewardPrefab/${id}.prefab`);
const VFX = [
  'Assets/ManhGV/Effects/Effect_Bool/BloodEffectZom.prefab',
  'Assets/Prefabs/MetalImpact.prefab',
  'Assets/ManhGV/Effects/Effect_ConcreteImpact/Prefabs/ConcreteImpact.prefab',
  'Assets/_Game/ManhKD/Zom_Bomber/BomberExplotion 1.prefab',
  'Assets/_Game/ManhKD/Zom_Bomber/BomberExplotion 2.prefab',
  'Assets/ManhGV/Effects/Electric/Electric.prefab',
  'Assets/ManhGV/Effects/Electric/LightningBeam.prefab',
  'Assets/_Game/Prefabs/Effects/Particles/BulletImpact/BloodExplotionHead.prefab',
  'Assets/ManhGV/BinhGa/Oxygen_tanks_02.prefab',
  'Assets/_Game/Resources/Bot/bot_zom_bighand.prefab',
  'Assets/SONTH/Prefabs/BigExplosion_Rocket.prefab', // Rocket._explosion
  'Assets/_Game/Prefabs/Effects/ExplosionOgreOptimize.prefab',
  ...pickupPrefabs,
  // Muzzle flash systems of the main gun live inside the weapon prefab (MuzzleEffect subtree).
  'Assets/Resources/Gun/Weapon50.prefab',
];
const MODULES = ['InitialModule', 'ShapeModule', 'EmissionModule', 'SizeModule', 'RotationModule', 'ColorModule', 'UVModule', 'VelocityModule', 'InheritVelocityModule', 'ForceModule', 'ExternalForcesModule', 'ClampVelocityModule', 'NoiseModule', 'SizeBySpeedModule', 'RotationBySpeedModule', 'ColorBySpeedModule', 'CollisionModule', 'TriggerModule', 'SubModule', 'LightsModule', 'TrailModule', 'CustomDataModule', 'LifetimeByEmitterSpeedModule'];
const STATE = { 0: 'constant', 1: 'curve', 2: 'twoCurves', 3: 'twoConstants' };
const GSTATE = { 0: 'color', 1: 'gradient', 2: 'twoColors', 3: 'twoGradients', 4: 'randomColor' };

function curveKeys(cv) {
  return (cv?.m_Curve || []).map((k) => [+Number(k.time).toFixed(4), +Number(k.value).toFixed(4)]);
}
function gradient(g) {
  if (!g) return null;
  const nc = num(g.m_NumColorKeys), na = num(g.m_NumAlphaKeys);
  const colors = [], alphas = [];
  for (let i = 0; i < nc; i++) colors.push([+(num(g[`ctime${i}`]) / 65535).toFixed(4), ...['r', 'g', 'b'].map((k) => +num(g[`key${i}`]?.[k]).toFixed(4))]);
  for (let i = 0; i < na; i++) alphas.push([+(num(g[`atime${i}`]) / 65535).toFixed(4), +num(g[`key${i}`]?.a).toFixed(4)]);
  return { mode: num(g.m_Mode), colors, alphas };
}
const rgba = (v) => (v ? [num(v.r), num(v.g), num(v.b), num(v.a, 1)].map((x) => +x.toFixed(4)) : null);

/** Summarise MinMaxCurve / MinMaxGradient objects, keep plain values, drop editor noise. */
function simplify(v) {
  if (Array.isArray(v)) return v.map(simplify);
  if (v && typeof v === 'object') {
    if ('minMaxState' in v && ('scalar' in v || 'maxCurve' in v)) {
      const st = num(v.minMaxState);
      const o = { mode: STATE[st] ?? st, scalar: +num(v.scalar).toFixed(4) };
      if (st === 3) o.min = +num(v.minScalar).toFixed(4);
      if (st === 1 || st === 2) o.curve = curveKeys(v.maxCurve);
      if (st === 2) o.minCurve = curveKeys(v.minCurve);
      return o;
    }
    if ('maxGradient' in v || 'maxColor' in v) {
      const st = num(v.minMaxState);
      const o = { mode: GSTATE[st] ?? st };
      if (st === 0 || st === 2) o.color = rgba(v.maxColor);
      if (st === 2) o.minColor = rgba(v.minColor);
      if (st === 1 || st === 3 || st === 4) o.gradient = gradient(v.maxGradient);
      if (st === 3) o.minGradient = gradient(v.minGradient);
      return o;
    }
    if ('r' in v && 'g' in v && 'b' in v && Object.keys(v).length <= 4) return rgba(v);
    if ('x' in v && 'y' in v && Object.keys(v).length <= 4) return Object.values(v).map((x) => +num(x).toFixed(4));
    const o = {};
    for (const [k, x] of Object.entries(v)) if (k !== 'serializedVersion') o[k] = simplify(x);
    return o;
  }
  return typeof v === 'number' ? +v.toFixed(5) : v;
}

await ready;
const manifest = new Manifest('vfx');
const reg = new AssetRegistry(c, manifest);
// BulletAndEffect (WeaponController.bulletAndEffect of Weapon50/87) lists bullet trails and impact effects.
const bae = c.project.readScriptable(c.project.pathOf('3a9d6d991a3e15343b94109ef7ec8e66'));
const refs = JSON.stringify(bae).match(/[0-9a-f]{32}/g) || [];
for (const g of refs) {
  const p = c.project.pathOf(g);
  if (p && p.endsWith('.prefab') && !VFX.includes(relOf(c, p))) VFX.push(relOf(c, p));
}
const outs = [];
const selected = new Set(process.argv.slice(2));
for (const rel of VFX) {
  if (selected.size && !selected.has(path.basename(rel, '.prefab'))) continue;
  const abs = path.join(c.root, rel);
  const tree = c.loader.load(abs);
  computeWorld(tree.root, new THREE.Matrix4());
  const list = allNodes(tree.root);
  const scriptsOnPrefab = list.flatMap((n) => n.comps);
  const gas = scriptsOnPrefab.find((c) => c.script === 'BinhGa');
  const slam = scriptsOnPrefab.find((c) => c.script === 'AnimEvent' && c.body.explosionEffect && c.body.aoe1);
  const emitterRef = gas?.body._explosion || slam?.body.explosionEffect;
  const emitter = emitterRef && tree.index.get(idOf(emitterRef))?.node;
  if (emitterRef && !emitter) throw new Error(`ParticleSystem reference missing in ${rel}`);
  const emitterNodes = emitter && new Set(allNodes(emitter));
  let collectionPass = null;
  if (pickupPrefabs.includes(rel)) {
    const display = list.flatMap((n) => n.comps).find((c) => Array.isArray(c.body.CollectedEffect));
    if (!display || display.body.CollectedEffect.length < 2) throw new Error(`PowerUpDisplay.CollectedEffect missing in ${rel}`);
    collectionPass = new Map();
    // PowerUpDisplay starts two particle subtrees, at collection and 0.2 s later. A third reference, if set, is stopped by Unity.
    display.body.CollectedEffect.slice(0, 2).forEach((ref, pass) => {
      const emitter = tree.index.get(idOf(ref))?.node;
      if (!emitter) throw new Error(`CollectedEffect[${pass}] missing in ${rel}`);
      for (const n of allNodes(emitter)) collectionPass.set(n, pass);
    });
  }
  const idx = new Map(list.map((n, i) => [n, i]));
  const nodes = list.map((n) => { const t = localTRS(n); return { n: n.name, p: (slam && n === emitter) || !n.parentRef ? -1 : idx.get(n.parentRef), t: r6a(t.pos), r: r6a(t.rot), s: r6a(t.scl), ...(n.go?.m_IsActive === 0 ? { off: 1 } : {}) }; });
  const systems = [];
  const lines = [];
  for (const n of list) {
    if ((collectionPass && !collectionPass.has(n)) || (emitterNodes && !emitterNodes.has(n))) continue;
    const ps = n.comps.find((x) => x.classId === 198);
    const pr = n.comps.find((x) => x.classId === 199);
    if (ps) {
      const b = ps.body;
      const modules = {};
      for (const m of MODULES) if (b[m] && (m === 'InitialModule' || num(b[m].enabled) === 1)) modules[m] = simplify(b[m]);
      if (modules.SubModule) modules.SubModule.subEmitters = (b.SubModule.subEmitters || []).map((s) => ({ emitter: list[idx.get(tree.index.get(idOf(s.emitter))?.node)]?.name ?? null, type: num(s.type) }));
      const sys = {
        node: idx.get(n), name: n.name, duration: num(b.lengthInSec), looping: num(b.looping) === 1, prewarm: num(b.prewarm) === 1, playOnAwake: num(b.playOnAwake) === 1,
        startDelay: simplify(b.startDelay), simulationSpace: num(b.moveWithTransform), simulationSpeed: num(b.simulationSpeed, 1), scalingMode: num(b.scalingMode), autoRandomSeed: num(b.autoRandomSeed), randomSeed: num(b.randomSeed),
        modules,
        ...(collectionPass?.get(n) === 1 ? { triggerDelay: 0.2 } : {}),
      };
      if (pr) {
        const rb = pr.body;
        sys.renderer = { enabled: num(rb.m_Enabled, 1) === 1, renderMode: num(rb.m_RenderMode), renderModeName: ['Billboard', 'Stretch', 'HorizontalBillboard', 'VerticalBillboard', 'Mesh', 'None'][num(rb.m_RenderMode)], sortingFudge: num(rb.m_SortingFudge), lengthScale: num(rb.m_LengthScale), velocityScale: num(rb.m_VelocityScale), minParticleSize: num(rb.m_MinParticleSize), maxParticleSize: num(rb.m_MaxParticleSize, 0.5), materials: (rb.m_Materials || []).map((m) => reg.material(m)), trailMaterial: reg.material(rb.m_Materials?.[1]), mesh: rb.m_Mesh && idOf(rb.m_Mesh) !== '0' ? reg.mesh(rb.m_Mesh, 1, n.name) : null, pivot: simplify(rb.m_Pivot) };
      }
      systems.push(sys);
    }
    for (const lr of n.comps.filter((x) => x.classId === 120 || x.classId === 96)) {
      lines.push({ node: idx.get(n), type: lr.classId === 120 ? 'LineRenderer' : 'TrailRenderer', enabled: num(lr.body.m_Enabled, 1) === 1, materials: (lr.body.m_Materials || []).map((m) => reg.material(m)), params: simplify(lr.body.m_Parameters), time: num(lr.body.m_Time), positions: simplify(lr.body.m_Positions), useWorldSpace: num(lr.body.m_UseWorldSpace) });
    }
  }
  const scripts = list.flatMap((n) => n.comps.filter((x) => x.classId === 114).map((x) => ({ node: idx.get(n), script: x.script })));
  const id = path.basename(rel, '.prefab').replace(/[^\w.-]+/g, '_') + (outs.some((o) => o.id.startsWith(path.basename(rel, '.prefab').replace(/[^\w.-]+/g, '_'))) ? `-${c.project.guidOf(abs).slice(0, 6)}` : '');
  outs.push({ format: 'zh-unity-vfx', version: 1, id, source: Manifest.source(c, abs), approximation: 'Unity ParticleSystem parameters only; runtime playback is an approximation', nodes, systems, lines, scripts });
}
const textures = await reg.finish();
// PS_Add_Default uses Unity's built-in _MainTex; the project GUID resolver cannot see this archive.
const particleMaterial = Object.values(reg.materials).find((m) => m.path === 'Assets/Material/PS_Add_Default.mat');
const id = 'unity-default-particle';
const { source, width, height } = JSON.parse(fs.readFileSync(new URL(`./vendor/${id}.json`, import.meta.url), 'utf8'));
const original = fs.readFileSync(new URL(`./vendor/${id}.png`, import.meta.url));
const tiers = {};
for (const [tier, ext] of [['original', 'png'], ['production', 'webp'], ['lite', 'webp']]) {
  const file = `${tier}/textures/${id}.${ext}`;
  const dest = path.join(OUT, file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (ext === 'png') fs.writeFileSync(dest, original);
  else await sharp(original).webp({ lossless: true }).toFile(dest);
  tiers[tier] = { file, width, height, bytes: fs.statSync(dest).size };
  manifest.add(dest, { tier, kind: 'texture', id, source });
}
textures[id] = { source: source.path, fileID: source.fileID, srcWidth: width, srcHeight: height, alpha: true, sRGB: true, wrap: 0, filter: 1, mipmaps: true, tiers };
if (particleMaterial) particleMaterial.textures._MainTex = { tex: id, scale: [1, 1], offset: [0, 0] };
for (const o of outs) {
  const matIds = new Set(o.systems.flatMap((s) => [...(s.renderer?.materials || []), s.renderer?.trailMaterial]).concat(o.lines.flatMap((l) => l.materials)).filter(Boolean));
  o.materials = Object.fromEntries([...matIds].map((m) => [m, reg.materials[m]]));
  const texIds = new Set(Object.values(o.materials).flatMap((m) => Object.values(m.textures).map((t) => t.tex)));
  o.textures = Object.fromEntries([...texIds].map((t) => [t, textures[t]]));
  const meshIds = new Set(o.systems.map((s) => s.renderer?.mesh?.id).filter(Boolean));
  o.meshes = Object.fromEntries([...meshIds].map((m) => [m, reg.meshes[m]]));
  const file = writeJson(path.join(OUT, 'vfx', `${o.id}.json`), o);
  manifest.add(file, { tier: 'data', kind: 'vfx', id: o.id, source: o.source, systems: o.systems.length });
  console.log(`${o.id}: ${o.systems.length} particle systems, ${o.lines.length} line/trail, ${Object.keys(o.textures).length} textures`);
}
manifest.save();
