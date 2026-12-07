// Extract the gameplay data of the shipped PLA playable straight from Unity YAML (read-only).
//   node pipeline/gameplay/extract-pla.mjs            -> data/gameplay/pla.json + an oracle check against docs/analysis/data/pla_config.json
// Env: ZH_PLA_ROOT (default /mnt/DULIEU/PLAYABLE/PLA_ZombieHunter). Never writes under the Unity project.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readDocs, readSO, guidMap } from './unity-yaml-lite.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STUDIO = path.resolve(HERE, '../..');
const PLA = process.env.ZH_PLA_ROOT || '/mnt/DULIEU/PLAYABLE/PLA_ZombieHunter';
const SCENE = process.env.ZH_PLA_SCENE || 'Assets/GameplayScenes/scene_wwz02_section1.unity';   // the Unity project moved it to Assets/Map/Map WWZombie2/Scene/ (set ZH_PLA_SCENE)

const g = guidMap(PLA);
const abs = (rel) => path.join(PLA, rel);
const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(abs(rel))).digest('hex');
const ref = (r) => (r && r.guid ? g.get(r.guid) || `missing:${r.guid}` : null);
const scriptGuid = new Map();   // class name -> guid
for (const [guid, p] of g) if (p.endsWith('.cs')) scriptGuid.set(path.basename(p, '.cs'), guid);
const isScript = (body, cls) => body?.m_Script?.guid === scriptGuid.get(cls);
const comps = (docs, cls) => docs.filter((d) => d.type === 'MonoBehaviour' && isScript(d.body, cls)).map((d) => d.body);
const int32s = (hex) => (typeof hex === 'string' ? hex.match(/.{8}/g).map((h) => Buffer.from(h, 'hex').readInt32LE(0)) : []);
const sources = new Map();
const src = (rel) => { if (rel && !sources.has(rel)) sources.set(rel, sha(rel)); return rel; };

const BOT_TYPE = ['None', 'Infantry', 'Parachutist', 'AirForce', 'AirForceDetector', 'FighterF15', 'Mech_Robot', 'Tank', 'zombieNorsuit', 'zombieNornurse', 'zombieNornursemix', 'zombieNorwormanmix', 'zombieNorwormanmixClim', 'BossChainsaw', 'zombieNorCrawl', 'BossOgre', 'ZombieSuicide'];
const REWARD_TYPE = ['None', 'RapidFire', 'ChangeMachineGun', 'ChangeRocket'];

// ---------- weapons
const WEAPON_FIELDS = ['damage', 'FireRate', 'inaccuracy', 'recoilAmount', 'bulletCount', 'reloadTime', 'infiniteBullet', 'WaitToShoot', 'MaxSpeedRotaBarrel', 'TimeMinSpeed', 'MinSpeedRotaBarrel', 'isGatlingGun'];
const WEAPON_REFS = ['audioClip', 'AudioStartBarrel', 'AudioEndBarrel', 'AudioReloadIn', 'AudioReloadOut', 'Fire', 'Idle', '_reloadAnimIn', '_reloadAnimOn', '_reloadAnimOut'];
function weapon(rel) {
  const b = readSO(abs(src(rel)));
  const w = { source: rel };
  for (const f of WEAPON_FIELDS) w[f] = b[f];
  w.refs = {};
  for (const f of WEAPON_REFS) { const r = ref(b[f]); if (r) w.refs[f] = r; }
  return w;
}
const weapons = {};
for (const id of [50, 87, 114, 26]) weapons[`w${id}`] = weapon(`Assets/MINHDEV/ScriptableObject/Weapon/Weapon${id}.asset`);

// ---------- zombie prefabs and their BotConfigSO
const SO_FIELDS = ['BotName', 'health', 'HealthThreshold', 'isCanImmortal', 'attackDuration', 'damage', 'fireRate', 'timeAttack', 'timeReload', 'botType', 'moveSpeed'];
// zombie prefabs the studio no longer carries (model, anim, route and numbers were deleted on request)
const REMOVED = ['bot_zombie_nor_woman_mixTestClim', 'bot_zombie_nor_crawl_bikini', 'bot_zombie_nor_nurse_eat'];
const zombies = {};
function zombie(prefabRel) {
  const key = path.basename(prefabRel, '.prefab');
  if (zombies[key]) return key;
  const docs = readDocs(abs(src(prefabRel)));
  const net = comps(docs, 'BotNetwork')[0];
  const soRel = ref(net.botConfigSO);
  const so = readSO(abs(src(soRel)));
  const z = { prefab: prefabRel, configSO: soRel, isBoss: !!net.isBoss };
  for (const f of SO_FIELDS) z[f] = so[f];
  z.damageScales = Object.fromEntries((so.damageScales || []).map((d) => [d.DamageType === 1 ? 'weakness' : d.DamageType === 0 ? 'normal' : `t${d.DamageType}`, d.ScaleValue]));
  const move = comps(docs, 'HumanMoveBase')[0];
  z.delayMove = move?.delayMove;
  if (comps(docs, 'botZomNorsuit').length) {
    const sm = comps(docs, 'botZomNorsuit')[0], mv = comps(docs, 'botZomNorsuitMoveState')[0], st = comps(docs, 'botZomNorsuitStart')[0];
    z.behaviour = 'walker';
    z.haveStart = !!sm.haveStart;
    z.moveIndexList = int32s(mv.moveIndexList);
    z.isMoveStyle = !!mv.isMoveStyle;
    if (st) z.start = { timeDelay: st.timeDelay, batTuKhiStart: !!st.batTuKhiStart };
  } else if (comps(docs, 'BotBomberStateMachine').length) {
    const mv = comps(docs, 'BotBomberMoveState')[0], at = comps(docs, 'BotBomberAttackState')[0];
    z.behaviour = 'suicide';
    z.rotationSpeed = mv.rotationSpeed; z.rotationThreshold = mv.rotationThreshold; z.moveIndexStart = mv.moveIndex;
    z.attack = { hideAfter: at.delay, lookRotationSpeed: at.rotationSpeed };
  } else if (comps(docs, 'BotBigHandState').length) {
    const sm = comps(docs, 'BotBigHandState')[0], mv = comps(docs, 'BotBigHandMoveState')[0], at = comps(docs, 'BotBigHandAttackState')[0], st = comps(docs, 'BotBigHandStart')[0], wk = comps(docs, 'WeaknessExplosionController')[0];
    z.behaviour = 'bighand';
    z.haveStart = !!sm.haveStart;
    z.moveIndexList = int32s(mv.moveIndexList);
    if (st) z.start = { timeDelay: st.timeDelay, batTuKhiStart: !!st.batTuKhiStart };
    z.attackDelay = [at.minDelay, at.maxDelay];   // BotBigHandAttackState: Random.Range(minDelay, maxDelay) before each hit
    if (wk) z.weakness = { threshold: wk.explosionThreshold, instantKill: !!wk.instantKillOnExplosion, maxScale: wk.maxScale };
  } else z.behaviour = 'unknown';
  zombies[key] = z;
  return key;
}

// ---------- rewards
const rewards = {};
function reward(prefabRel) {
  const key = path.basename(prefabRel, '.prefab');
  if (rewards[key]) return key;
  const docs = readDocs(abs(src(prefabRel)));
  const net = comps(docs, 'RewardNetwork')[0], pud = comps(docs, 'PowerUpDisplay')[0];
  rewards[key] = { prefab: prefabRel, maxHealth: net._maxHealth, rewardType: REWARD_TYPE[pud.rewardType], weaponType: pud.weaponType, rewardValue: pud.rewardValue, rotationSpeed: pud.rotationSpeed, moveDuration: pud.moveDuration, displayDuration: pud.displayDuration };
  return key;
}

// ---------- ConfigGame assets (the playable "scripts")
const configs = {};
const cfgDir = 'Assets/MINHDEV/ScriptableObject/BotConfig';
for (const f of fs.readdirSync(abs(cfgDir)).filter((n) => n.endsWith('.asset'))) {
  const rel = `${cfgDir}/${f}`;
  const b = readSO(abs(rel));
  if (!b || !isScript(b, 'ConfigGame')) continue;
  const rounds = [];
  let ok = true;
  for (const r of b.fightRound || []) {
    const bots = [];
    for (const c of r.botConfigs || []) {
      const p = ref(c.botPrefab);
      if (!p || p.startsWith('missing:')) { ok = false; bots.push({ missing: c.botPrefab?.guid, botType: BOT_TYPE[c.botType] }); continue; }
      if (REMOVED.some((n) => p.endsWith(`/${n}.prefab`))) continue;   // models dropped from the studio (2026-12-07)
      bots.push({ zombie: zombie(p), botType: BOT_TYPE[c.botType], isNotUse: !!c.isNotUse, isNotCount: !!c.isNotCount, quantity: c.botQuantity, interval: c.botDelaySpawn, wait: c.WaitToSpawn, onKill: c.IsSpawmOnBotKill ? c.BotkillSpawn : null });
    }
    const rw = [];
    for (const c of r.rewardConfig || []) {
      const p = ref(c.rewardPrefab);
      if (!p || p.startsWith('missing:')) { ok = false; rw.push({ missing: c.rewardPrefab?.guid }); continue; }
      rw.push({ reward: reward(p), rewardType: REWARD_TYPE[c.rewardType], isNotUse: !!c.isNotUse, quantity: c.rewardQuantity, interval: c.RewardDelaySpawn, wait: c.WaitToSpawn, onKill: c.IsSpawmOnBotKill ? c.BotkillSpawn : null });
    }
    rounds.push({ bots, rewards: rw });
  }
  src(rel);
  configs[path.basename(f, '.asset')] = { source: rel, complete: ok, rounds };
}

// Walkers no shipped ConfigGame spawns, but which have a route sample in the PLA scenes (zombieNorsuit / zombieNorwormanmix): the studio lets a scenario pick them.
for (const rel of ['Assets/ManhGV/Bot/bot_zombie_nor_suit.prefab', 'Assets/ManhGV/Bot/bot_zombie_nor_woman_mix.prefab']) zombie(src(rel));

// ---------- the shipped scene
const sdocs = readDocs(abs(src(SCENE)));
const one = (cls) => comps(sdocs, cls)[0];
const gpm = one('GamePlayManager'), hp = one('PlayerHP'), view = one('PlayerView'), ui = one('UIManager'), wev = one('WeaponEvent');
const wcs = comps(sdocs, 'WeaponController');
const resultRel = ref(gpm.gameResultData);
const result = readSO(abs(src(resultRel)));
const v2 = (v) => (v ? [v.x, v.y] : null);
const scene = {
  source: SCENE,
  config: path.basename(ref(gpm.configBotInGame), '.asset'),
  gameResult: { source: resultRel, TurnEnd: result.TurnEnd, IsCountTurn: !!result.IsCountTurn, IsCountBotKill: !!result.IsCountBotKill },
  canPlayEffectGiatDien: !!gpm.CanPlayEffectGiatDien,
  player: { HPMax: hp.HPMax, thresholdTakeDame: hp._thresholdTakeDame },
  view: { sensitivity: view._sensitivity, slerpFactor: view._slerpFactor, horizontal: v2(view._viewHorizontalThreshold), vertical: v2(view._viewVerticalThreshold), initRotate: v2(view._initRotate), weaponView: !!view.WeaponView, isLimitRotate: !!view.IsLimitRotate, crossHairPos: view.CrossHairPos },
  weaponControllers: wcs.map((w) => ({ weaponInfo: path.basename(ref(w.weaponInfo) || '', '.asset'), shootBasedOnGunDirection: !!w.shootBasedOnGunDirection, isDoubleMuzzle: !!w.isDoubleMuzzle, volume: w.volume, shakeCam: [w.shakeCamMin, w.shakeCamMax], distance: w.distance })),
  ui: { timeEndConfig: ui?.timeEndConfig, tapToPlay: ui?.tapToPlay != null ? !!ui.tapToPlay : null, timeDelayShowHUD: ui?._timeDelayShowHUD },
  weaponEvent: wev ? { posWeaponDefaultEnd: wev.PosWeaponDefaultEnd, posWeaponChangeEnd: wev.PosWeaponChangeEnd, transitionTime: wev.transitionTime } : null,   // WeaponEvent.OnChangeWeapon lerps
  inputAxisSensitivity: 0.1,   // ProjectSettings/InputManager.asset "Mouse X"/"Mouse Y" sensitivity (read once, see docs/GAMEPLAY.md)
};

const out = {
  format: 'zh-gameplay-pla', version: 1,
  note: 'Extracted from PLA_ZombieHunter Unity YAML by pipeline/gameplay/extract-pla.mjs. Values are Unity values, untouched.',
  enums: { botType: BOT_TYPE, rewardType: REWARD_TYPE },
  weapons, zombies, rewards, configs, scene,
  sources: Object.fromEntries([...sources].sort()),
};
const dest = path.join(STUDIO, 'data/gameplay/pla.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out, null, 1) + '\n');

// ---------- oracle: the independent Phase 1 extraction (docs/analysis/data/pla_config.json)
const oraclePath = path.resolve(STUDIO, '../../docs/analysis/data/pla_config.json');
let pass = 0, fail = 0;
const eq = (label, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) pass++; else { fail++; console.log(`MISMATCH ${label}: ours ${JSON.stringify(a)} vs phase1 ${JSON.stringify(b)}`); } };
if (fs.existsSync(oraclePath)) {
  const o = JSON.parse(fs.readFileSync(oraclePath, 'utf8'));
  for (const [id, w] of Object.entries(weapons)) {
    const ow = o.weapons[`Weapon${id.slice(1)}.asset`];
    if (ow) for (const f of WEAPON_FIELDS) eq(`${id}.${f}`, w[f], ow[f]);
  }
  for (const z of Object.values(zombies)) {
    const oz = o.botStats[path.basename(z.configSO)];
    if (oz) for (const f of ['health', 'damage', 'moveSpeed', 'timeReload', 'HealthThreshold']) eq(`${z.configSO}.${f}`, z[f], oz[f]);
  }
  eq('player.HPMax', scene.player.HPMax, o.activeScene.player.HPMax);
  eq('view.horizontal', scene.view.horizontal, o.activeScene.player.view.horizontal);
  eq('view.vertical', scene.view.vertical, o.activeScene.player.view.vertical);
}
const c = configs[scene.config];
const total = c.rounds[0].bots.filter((b) => !b.isNotUse && !b.isNotCount).reduce((s, b) => s + b.quantity, 0);
eq('shipped config bots to win (phase 1: 18)', total, 18);
console.log(`wrote ${path.relative(STUDIO, dest)}: ${Object.keys(weapons).length} weapons, ${Object.keys(zombies).length} zombies, ${Object.keys(rewards).length} rewards, ${Object.keys(configs).length} configs, ${sources.size} sources`);
console.log(`oracle vs phase-1 extraction: ${pass} equal, ${fail} different`);
process.exitCode = fail ? 1 : 0;
