// Scene -> data/unity/scenes/<id>.json : gameplay anchors (paths, spawns, reward points, player rig, weapons)
// and render data (static objects, cameras, lights, fog, ambient, skybox, lightmaps). Values in UNITY space.
// Usage: node pipeline/unity/convert-scene.mjs [--only gameplay]
import fs from 'fs';
import path from 'path';
import { ctx, OUT, Manifest, writeJson, relOf } from './lib/context.mjs';
import { ready } from './lib/mesh-tiers.mjs';
import { computeWorld, decompose, worldPos, allNodes, r6a } from './lib/xform.mjs';
import { parseDoc } from './lib/unity-yaml.mjs';
import { idOf, num } from './lib/prefab.mjs';
import { exportStaticScene } from './lib/scene-render.mjs';

export const SCENES = [
  { id: 'wwz02_section1', tag: 'PLA', file: 'Assets/GameplayScenes/scene_wwz02_section1.unity' },
];

const BOT_TYPES = ['None', 'Infantry', 'Parachutist', 'AirForce', 'AirForceDetector', 'FighterF15', 'Mech_Robot', 'Tank', 'zombieNorsuit', 'zombieNornurse', 'zombieNornursemix', 'zombieNorwormanmix', 'zombieNorwormanmixClim', 'BossChainsaw', 'zombieNorCrawl', 'BossOgre', 'ZombieSuicide'];
const REWARD_TYPES = ['None', 'RapidFire', 'ChangeMachineGun', 'ChangeRocket'];

const strip = (b) => {
  const o = { ...b };
  for (const k of ['m_ObjectHideFlags', 'm_CorrespondingSourceObject', 'm_PrefabInstance', 'm_PrefabAsset', 'm_GameObject', 'm_EditorHideFlags', 'm_EditorClassIdentifier', 'm_Script', 'm_Name']) delete o[k];
  return o;
};

export async function convertScene(def, { only, manifest } = {}) {
  const c = ctx(def.tag);
  const abs = path.join(c.root, def.file);
  const scene = c.loader.load(abs);
  computeWorld(scene.root);
  const nodes = allNodes(scene.root);
  const nodeOf = (ref) => scene.index.get(idOf(ref))?.node || null;
  const assetPath = (ref) => (ref?.guid ? c.project.pathOf(ref.guid) : null);
  const relAsset = (ref) => { const p = assetPath(ref); return p ? relOf(c, p) : null; };
  const pose = (n) => (n ? { node: n.path, active: n.activeInHierarchy, ...decompose(n.world) } : null);
  const comps = (script) => nodes.flatMap((n) => n.comps.filter((x) => x.script === script).map((x) => ({ n, body: x.body, fileId: x.fileId })));
  const one = (script) => comps(script)[0] || null;

  const gameplay = {};
  const pm = one('PathManager');
  gameplay.paths = (pm?.body.Listwaypoint || []).map((entry, listIndex) => ({
    listIndex,
    botType: num(entry.botType),
    botTypeName: BOT_TYPES[num(entry.botType)] ?? null,
    samplePrefab: relAsset(entry.SamplePrefab),
    wayPointTotal: num(entry.WayPointTotal),
    wayPoints: (entry._wayPointlist || []).map((wp, i) => ({
      index: i,
      isUse: num(wp.IsUse),
      points: (wp.WayPoints || []).map((r) => worldPos(nodeOf(r))),
      attackPoints: (wp.AttackWayPoints || []).map((r) => worldPos(nodeOf(r))),
      names: (wp.WayPoints || []).map((r) => nodeOf(r)?.path ?? null),
    })),
    limitWayPoints: (entry.listLimitWayPoint || []).map((l) => (l.LimitWayPoint || []).map((lw) => (lw.Limited || []).map((r) => worldPos(nodeOf(r))))),
  }));
  const srm = one('SpawnRewardManager');
  gameplay.rewardPoints = (srm?.body.spawnRewardList || []).map((e) => ({
    rewardType: num(e.rewardType),
    rewardTypeName: REWARD_TYPES[num(e.rewardType)] ?? null,
    spawnPoints: (e.spawnPointPoint || []).map((sp) => ({ isUse: num(sp.IsUse), points: (sp.SpawnPoint || []).map((r) => worldPos(nodeOf(r))) })),
  }));
  const gpm = one('GamePlayManager');
  const spawnOrder = (gpm?.body.spawns || []).map((r) => idOf(r));
  gameplay.spawns = spawnOrder.map((fid, order) => {
    const t = scene.index.get(fid);
    const n = t?.node;
    const comp = t?.comp?.body || n?.comps.find((x) => x.script === 'Spawn')?.body || {};
    return { order, name: n?.name, botType: num(comp.botType), botTypeName: BOT_TYPES[num(comp.botType)], rewardType: num(comp.rewardType), rewardTypeName: REWARD_TYPES[num(comp.rewardType)], isSpawnBotKill: num(comp.isSpawnBotKill), isNotUse: num(comp.isNotUse ?? 0), ...pose(n) };
  });
  gameplay.gamePlayManager = gpm && {
    configBotInGame: relAsset(gpm.body.configBotInGame), configBotInGameGuid: gpm.body.configBotInGame?.guid,
    gameResultData: relAsset(gpm.body.gameResultData), gameResultDataGuid: gpm.body.gameResultData?.guid,
    CanPlayEffectGiatDien: num(gpm.body.CanPlayEffectGiatDien), Turn: num(gpm.body.Turn),
  };
  const lp = one('LocalPlayer');
  const pv = one('PlayerView');
  const pvb = pv?.body || {};
  gameplay.player = {
    localPlayer: pose(nodeOf(lp?.body._localPlayer)),
    posExplosion: pose(nodeOf(lp?.body._posExplosion)),
    playerViewNode: pose(pv?.n),
    mainRoot: pose(nodeOf(pvb._mainRoot)),
    head: pose(nodeOf(pvb._head)),
    cameraTrans: pose(nodeOf(pvb.CameraTrans)),
    crossHair: nodeOf(pvb.CrossHair)?.path ?? null,
    playerView: strip(Object.fromEntries(Object.entries(pvb).filter(([k]) => !['_mainRoot', '_head', 'CameraTrans', 'CrossHair', 'WeaponTrans', 'ListWeaponTrans'].includes(k)))),
    weaponTrans: pose(nodeOf(pvb.WeaponTrans)),
    listWeaponTrans: (pvb.ListWeaponTrans || []).map((r) => pose(nodeOf(r))),
  };
  gameplay.weapons = comps('WeaponController').map(({ n, body }) => ({
    node: n.path, active: n.activeInHierarchy, ...decompose(n.world), local: decompose(n.local),
    weaponInfo: relAsset(body.weaponInfo), bulletAndEffect: relAsset(body.bulletAndEffect),
    muzzle: pose(nodeOf(body._muzzleTrans)), muzzle2: pose(nodeOf(body._muzzleTrans2)),
    gunBarrels: (body.Gunbarrel || []).map((r) => pose(nodeOf(r))),
    fireEffects: (body._fireEffect || []).map((r) => nodeOf(r)?.path ?? null),
    animationNode: nodeOf(body._animation)?.path ?? null,
    shakeCam: nodeOf(body.shakeCam)?.path ?? null, shakeCamMin: num(body.shakeCamMin), shakeCamMax: num(body.shakeCamMax),
    distance: num(body.distance), radius: num(body.radius), volume: num(body.volume),
    shootBasedOnGunDirection: num(body.shootBasedOnGunDirection), isDoubleMuzzle: num(body.isDoubleMuzzle),
    layerMasks: Object.fromEntries(['botLayerMask', 'botTankLayerMask', 'rewardLayerMask', 'gasLayerMask', 'concreteLayer', 'boxLayer'].map((k) => [k, num(body[k]?.m_Bits)])),
  }));
  gameplay.plasmaGun = comps('PlasmaGun_Controller').map(({ n, body }) => ({ node: n.path, active: n.activeInHierarchy, ...decompose(n.world), body: refsToPaths(strip(body), nodeOf, relAsset) }));
  gameplay.playerHP = comps('PlayerHP').map(({ body }) => ({ HPMax: num(body.HPMax), thresholdTakeDame: num(body._thresholdTakeDame), HPState: body.HPState }))[0] || null;
  gameplay.uiManager = comps('UIManager').map(({ body }) => ({ timeEndConfig: num(body.timeEndConfig), timeDelayShowHUD: num(body._timeDelayShowHUD), timeEnd: num(body._timeEnd) }))[0] || null;
  gameplay.gasTanks = comps('BinhGa').map(({ n }) => pose(n));
  gameplay.sewers = comps('SewerController').map(({ n }) => pose(n));

  // Render settings + lighting live outside the GameObject tree.
  const docs = c.project.docs(abs);
  const docBody = (cls) => { const d = docs.find((x) => x.classId === cls); return d ? parseDoc(d, abs).body : null; };
  const rs = docBody(104) || {};
  const lms = docBody(157) || {};
  const render = {
    fog: { enabled: num(rs.m_Fog), color: rgba(rs.m_FogColor), mode: num(rs.m_FogMode), modeName: ['', 'Linear', 'Exponential', 'ExponentialSquared'][num(rs.m_FogMode)], density: num(rs.m_FogDensity), start: num(rs.m_LinearFogStart), end: num(rs.m_LinearFogEnd) },
    ambient: { mode: num(rs.m_AmbientMode), modeName: ['Skybox', 'Trilight', '', 'Flat(Color)', 'Custom'][num(rs.m_AmbientMode)], sky: rgba(rs.m_AmbientSkyColor), equator: rgba(rs.m_AmbientEquatorColor), ground: rgba(rs.m_AmbientGroundColor), intensity: num(rs.m_AmbientIntensity) },
    skyboxMaterial: relAsset(rs.m_SkyboxMaterial),
    reflectionIntensity: num(rs.m_ReflectionIntensity),
    sun: nodeOf(rs.m_Sun)?.path ?? null,
    lightingDataAsset: relAsset(lms.m_LightingDataAsset),
    cameras: nodes.flatMap((n) => n.comps.filter((x) => x.classId === 20).map((x) => ({
      node: n.path, active: n.activeInHierarchy, enabled: num(x.body.m_Enabled, 1), ...decompose(n.world),
      fov: num(x.body['field of view']), near: num(x.body['near clip plane']), far: num(x.body['far clip plane']), depth: num(x.body.m_Depth),
      clearFlags: num(x.body.m_ClearFlags), background: rgba(x.body.m_BackGroundColor), cullingMask: num(x.body.m_CullingMask?.m_Bits), orthographic: num(x.body.orthographic),
    }))),
    lights: nodes.flatMap((n) => n.comps.filter((x) => x.classId === 108).map((x) => ({
      node: n.path, active: n.activeInHierarchy, enabled: num(x.body.m_Enabled, 1), ...decompose(n.world),
      type: num(x.body.m_Type), typeName: ['Spot', 'Directional', 'Point', 'Area(Rect)', 'Disc'][num(x.body.m_Type)], color: rgba(x.body.m_Color), intensity: num(x.body.m_Intensity), range: num(x.body.m_Range), spotAngle: num(x.body.m_SpotAngle),
      shadows: num(x.body.m_Shadows?.m_Type), lightmapBakeType: num(x.body.m_Lightmapping), bakeTypeName: ({ 1: 'Mixed', 2: 'Baked', 4: 'Realtime' })[num(x.body.m_Lightmapping)] ?? String(x.body.m_Lightmapping), cullingMask: num(x.body.m_CullingMask?.m_Bits), bounceIntensity: num(x.body.m_BounceIntensity),
    }))),
  };
  const out = { format: 'zh-unity-scene', version: 1, id: def.id, source: Manifest.source(c, abs), coords: 'unity (left-handed, Y up); runtime converts three.z = -unity.z', gameplay, render };
  if (only !== 'gameplay') Object.assign(render, await exportStaticScene(c, def, scene, def.skip ? nodes.filter((n) => !def.skip(n)) : nodes, manifest, def.liteRatio));   // def.skip: nodes left out of the render export (WWZ: MapConfig gizmos)
  const file = writeJson(path.join(OUT, 'scenes', `${def.id}.json`), out, true);
  return { file, out, c, abs };
}

function rgba(v) {
  return v ? r6a([num(v.r), num(v.g), num(v.b), num(v.a, 1)]) : null;
}

/** Replace {fileID} refs inside a body by node paths / asset paths (readable data for the sim). */
function refsToPaths(v, nodeOf, relAsset) {
  if (Array.isArray(v)) return v.map((x) => refsToPaths(x, nodeOf, relAsset));
  if (v && typeof v === 'object') {
    if ('fileID' in v && Object.keys(v).length <= 3) return v.guid ? relAsset(v) : nodeOf(v)?.path ?? null;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, refsToPaths(x, nodeOf, relAsset)]));
  }
  return v;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
  await ready;
  const manifest = new Manifest('scenes');
  for (const def of SCENES) {
    const t = Date.now();
    const { file, out, c, abs } = await convertScene(def, { only, manifest });
    manifest.add(file, { tier: 'data', kind: 'scene', source: Manifest.source(c, abs) });
    console.log(`${def.id}: ${out.gameplay.paths.length} path lists, ${out.gameplay.spawns.length} spawns, ${out.render.cameras.length} cameras, ${out.render.lights.length} lights, ${(out.render.objects || []).length} objects (${Date.now() - t} ms)`);
  }
  manifest.save();
  for (const [tag] of [['PLA']]) for (const [k, v] of ctx(tag).loader.warnings) console.log('warn', k, v.count, v.samples[0]);
}
