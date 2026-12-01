// Scenario document `zh-scenario/1` (docs/CONTRACTS.md section 3) -> compiled level the sim and the renderer read.
// Pure: no DOM, no THREE. Unity values are kept as they are (Unity coordinates, seconds, degrees).
import PLA from '../../../data/gameplay/pla.json' with { type: 'json' };
import HIT from '../../../data/gameplay/hitboxes.json' with { type: 'json' };
import WWZ02 from '../../../data/gameplay/maps/wwz02.json' with { type: 'json' };

const MAPS = { wwz02: WWZ02 };   // pipeline/gameplay/map-geometry.mjs; other maps (pipeline/gameplay/wwz-map-geometry.mjs) are registered at run time
/** Make a `zh-map-gameplay` json (data/gameplay/maps/<id>.json) known to mapGeometry; the studio registers every map of catalog.json at startup. */
export function registerMap(id, json) { if (id && json && json.paths) MAPS[id] = json; }
export const mapIds = () => Object.keys(MAPS);
export const registeredMap = (id) => MAPS[id] || null;

export const STEP = 0.02;

// Mechanics: every switch is OFF and inert by default (CONTRACTS 1.6). `origin` says where the numbers come from.
export const MECHANICS = {
  softLose: { enabled: false, gift: 'w87', freezeZombies: true, origin: 'sample ad (Zombie Fire 3D): HP 0 -> weapon gift, zombies idle, CTA' },
  lowHp: { enabled: false, pct: 30, origin: 'WWZ lowHpWarningThreshold 0.3' },
  undying: { enabled: false, atPct: 20, healPct: 30, origin: 'WWZ UndyingRound (0 in every campaign level, -1 in the tutorial)' },
  respawn: { enabled: false, max: 2, protectSec: 2, hpPct: 80, countdownSec: 15, origin: 'WWZ Respawn: MaxRespawn 2, ProtectTime 2, Health 0.8, countdown 15 s' },
  nearDeath: { enabled: false, maxPct: 50, minPct: 10, minDamagePct: 30, origin: 'studio values: WWZ NearDeath formula exists but is null in all 72 levels' },
  fewLeft: { enabled: false, threshold: 6, origin: 'WWZ fewEnemiesWarning threshold 6' },
  slowMoKill: { enabled: false, timeScale: 0.3, seconds: 5, origin: 'WWZ slowmotion timeScale 0.3, 5 s' },
  healSupport: { enabled: false, healPct: 50, cooldown: 5, origin: 'WWZ support ticket 1 Healing' },
  missileSupport: { enabled: false, damage: 50, radius: 5, findRadius: 15, cooldown: 5, origin: 'WWZ support ticket 2 Ballistic Missile' },
  chainLightning: { enabled: false, pct: 70, radius: 1, origin: 'PLA GamePlayManager.CanPlayEffectGiatDien (0 in wwz02)' },
};

const clone = (v) => JSON.parse(JSON.stringify(v));

/** The shipped PLA playable (scene wwz02, BotConfigGameZombie 1) as a scenario document. */
export function plaBaseScenario() {
  const s = PLA.scene, cfg = PLA.configs[s.config];
  return {
    format: 'zh-scenario', version: 1, id: 'pla-wwz02', name: 'PLA wwz02 (bản gốc)',
    map: 'wwz02',
    player: {
      hp: s.player.HPMax, weapon: 'w50', reserve: null, control: 'hold',
      view: { sensitivity: s.view.sensitivity, slerp: s.view.slerpFactor, yaw: s.view.horizontal, pitch: s.view.vertical, init: s.view.initRotate },
    },
    rounds: cfg.rounds.map((r) => ({
      bots: r.bots.filter((b) => !b.missing).map((b) => ({ zombie: b.zombie, botType: b.botType, quantity: b.quantity, interval: b.interval, wait: b.wait, onKill: b.onKill, notCount: b.isNotCount, off: b.isNotUse })),
      rewards: r.rewards.filter((b) => !b.missing).map((b) => ({ reward: b.reward, quantity: b.quantity, interval: b.interval, wait: b.wait, onKill: b.onKill, off: b.isNotUse })),
    })),
    mechanics: clone(MECHANICS),
  };
}

// Placeholder geometry used until data/unity/scenes/<map>.json exists (pipeline/unity). Marked `placeholder: true` in the compiled level.
function placeholderMap() {
  const lane = (x0, x1, n) => Array.from({ length: n }, (_, i) => { const x = x0 + (x1 - x0) * (n > 1 ? i / (n - 1) : 0.5); return [[x, 0, 32 + (i % 3) * 3], [x * 0.7, 0, 18], [x * 0.35, 0, 6], [x * 0.25, 0, 3.2]]; });
  const paths = {};
  for (const t of PLA.enums.botType) paths[t] = lane(-6, 6, 5).map((points) => ({ points }));
  return { placeholder: true, head: [0, 1.6, 0], camOffset: [0, 0, 0], pitch0: 0, eye: [0, 1.6, 0], forwardYaw: 0, spawnCount: {}, paths, rewardPoints: { RapidFire: [[[-2.5, 1.2, 12]]], ChangeMachineGun: [[[2.5, 1.2, 14]]], ChangeRocket: [[[0, 1.2, 14]]] } };
}

/** Gameplay geometry of a map (paths, reward points, camera rig); an unknown map falls back to the placeholder lanes. */
export function mapGeometry(map, inline = null) {
  const m = (inline && inline.paths ? inline : null) || MAPS[map];   // an exported level carries its map inline (doc.mapGeo): the ad has no registry
  if (!m) return placeholderMap();
  const rp = {};
  for (const [k, lists] of Object.entries(m.rewardPoints)) rp[k] = lists;
  return { placeholder: false, head: m.head, camOffset: m.camOffset, pitch0: m.camPitch0, forwardYaw: m.camYaw0, eye: [m.head[0] + m.camOffset[0], m.head[1] + m.camOffset[1], m.head[2] + m.camOffset[2]], paths: m.paths, rewardPoints: rp, spawnCount: m.spawnCount, occluders: m.occluders || [], fov: m.fov || null, near: m.near || (m.camera && m.camera.near) || null };
}

function zombieType(key) {
  const z = PLA.zombies[key];
  if (!z) throw new Error(`unknown zombie ${key}`);
  return { key, behaviour: z.behaviour, health: z.health, damage: z.damage, moveSpeed: z.moveSpeed, timeReload: z.timeReload, weakScale: z.damageScales.weakness ?? 1, normalScale: z.damageScales.normal ?? 1,
    healthThreshold: z.HealthThreshold, canImmortal: !!z.isCanImmortal, moveStart: z.moveIndexList ? z.moveIndexList[1] : (z.moveIndexStart || 0), haveStart: !!z.haveStart, start: z.start || null,
    rotationSpeed: z.rotationSpeed ?? 10, rotationThreshold: z.rotationThreshold ?? 5, hideAfter: z.attack?.hideAfter ?? 2, lookRotationSpeed: z.attack?.lookRotationSpeed ?? 5,
    explodeAt: HIT[key]?.events?.TakeDamageToPlayer?.[0]?.time ?? 1.0,   // AnimEventBomber.TakeDamageToPlayer clip event (bomber 0.783 s, dog 0 s)
    attackDelay: z.attackDelay || null, weakness: z.weakness || null,
    hit: HIT[key]?.volumes?.length ? HIT[key].volumes : null, isBoss: z.isBoss };
}

export const REWARD_TUNABLE = ['maxHealth', 'value', 'spin'];   // shared by every pickup of a kind: doc.rewardStats[key] (object inspector)
export function rewardOf(key, stats) {
  const R = PLA.rewards[key];
  if (!R) throw new Error(`unknown reward ${key}`);
  const out = { key, type: R.rewardType, maxHealth: R.maxHealth, value: R.rewardValue, spin: R.rotationSpeed, hit: HIT[key]?.volumes || null };
  const o = stats && stats[key];
  for (const k of REWARD_TUNABLE) if (o && Number.isFinite(o[k]) && o[k] >= 0) out[k] = o[k];
  return out;
}
export const WEAPON_TUNABLE = ['damage', 'mag', 'fireRate', 'reloadTime'];   // per-scenario overrides: doc.weapons[id] (Kịch bản › Nhịp độ › Vũ khí)
export function weapon(id, over) {
  const w = PLA.weapons[id];
  if (!w) throw new Error(`unknown weapon ${id}`);
  const base = { id, damage: w.damage, fireRate: w.FireRate, inaccuracy: w.inaccuracy, recoil: w.recoilAmount, mag: w.bulletCount, reloadTime: w.reloadTime, infinite: !!w.infiniteBullet, waitToShoot: w.WaitToShoot, gatling: !!w.isGatlingGun, maxSpin: w.MaxSpeedRotaBarrel, spinDown: w.TimeMinSpeed || 1 };
  for (const k of WEAPON_TUNABLE) if (over && Number.isFinite(over[k]) && over[k] > 0) base[k] = k === 'mag' ? Math.round(over[k]) : over[k];
  if (over && typeof over.infinite === 'boolean') base.infinite = over.infinite;
  return base;
}

/** scenario layout: added spawn routes `routesAdd{type:[{from, start}]}` (a copy of route `from` that starts at `start`) and removed ones `routesOff["type:src"]`.
 *  Every route keeps `src` (its map index, or "a<n>" for an added one) so layout keys stay valid after a removal. Without either key the paths are returned
 *  untouched (an old scenario compiles byte for byte as before); a type never loses its last route (the sim needs one). */
export function editRoutes(paths, layout) {
  const add = (layout && layout.routesAdd) || {}, off = new Set((layout && layout.routesOff) || []);
  if (!Object.keys(add).length && !off.size) return paths;
  const out = {};
  for (const [type, list] of Object.entries(paths)) {
    const all = list.map((r, i) => ({ ...r, src: r.src ?? i }));
    (Array.isArray(add[type]) ? add[type] : []).forEach((e, j) => {
      const base = e && all[e.from | 0];
      if (base && Array.isArray(e.start) && e.start.length === 3) all.push({ ...base, points: [e.start.slice(), ...base.points.slice(1)], src: `a${j}` });
    });
    const kept = all.filter((r) => !off.has(`${type}:${r.src}`));
    out[type] = kept.length ? kept : all;
  }
  return out;
}

/** Resolve a scenario document (+ optional extracted map data) into the compiled level. Deterministic, never mutates its input. */
export function compileScenario(doc) {
  const d = doc && doc.format === 'zh-scenario' ? doc : plaBaseScenario();
  const mech = { ...clone(MECHANICS) };
  for (const [k, v] of Object.entries(d.mechanics || {})) if (mech[k]) mech[k] = { ...mech[k], ...v };
  const geo = mapGeometry(d.map || 'wwz02', d.mapGeo && (!d.mapGeo.map || d.mapGeo.map === (d.map || 'wwz02')) ? d.mapGeo : null);
  for (const [type, pt] of Object.entries((d.layout && d.layout.rewardPoints) || {})) if (Array.isArray(pt) && pt.length === 3) geo.rewardPoints = { ...geo.rewardPoints, [type]: [[pt.slice()]] };   // scenario layout: a moved pickup point
  // scenario layout: a moved zombie spawn point, key `<botType>:<route index>` -> the first point of that route
  for (const [k, pt] of Object.entries((d.layout && d.layout.spawns) || {})) {
    const [type, i] = k.split(':'), route = geo.paths[type] && geo.paths[type][+i];
    if (!route || !Array.isArray(pt) || pt.length !== 3) continue;
    geo.paths = { ...geo.paths, [type]: geo.paths[type].map((r, j) => (j === +i ? { ...r, points: [pt.slice(), ...r.points.slice(1)] } : r)) };
  }
  geo.paths = editRoutes(geo.paths, d.layout);
  const zombies = {}, rewards = {};
  const rounds = (d.rounds || []).map((r) => ({
    bots: (r.bots || []).filter((b) => !b.off).map((b) => { zombies[b.zombie] ||= zombieType(b.zombie); return { zombie: b.zombie, botType: b.botType || PLA.enums.botType[PLA.zombies[b.zombie].botType], quantity: b.quantity | 0, interval: +b.interval || 0, wait: +b.wait || 0, onKill: b.onKill ?? null, notCount: !!b.notCount }; }),
    rewards: (r.rewards || []).filter((b) => !b.off).map((b) => { const R = PLA.rewards[b.reward]; rewards[b.reward] ||= rewardOf(b.reward, d.rewardStats); return { reward: b.reward, quantity: b.quantity | 0, interval: +b.interval || 0, wait: +b.wait || 0, onKill: b.onKill ?? null }; }),
    lookAt: r.lookAt || null,
  }));
  const p = d.player || {}, v = p.view || {};
  const wo = d.weapons || {}, weapons = { w50: weapon('w50', wo.w50), w87: weapon('w87', wo.w87), w114: weapon('w114', wo.w114), w26: weapon('w26', wo.w26) };
  return {
    id: d.id || 'scenario', name: d.name || d.id, cols: 1, rows: 1, cell: 1, bounds: { minX: -0.5, maxX: 0.5, minY: -1, maxY: 0 },
    map: d.map || 'wwz02', geo,
    player: { hp: p.hp ?? PLA.scene.player.HPMax, startHpPct: p.startHpPct ?? 100, weapon: p.weapon || 'w50', reserve: p.reserve ?? null, control: p.control || 'hold',
      fireZone: { x: -205, y: -186, r: 190, ...(p.fireZone || {}) },   // design px from the bottom-right corner (HUD fireBtn: sample 412x915 frame centre 334,844, r 66 -> x2.62)
      view: { sensitivity: v.sensitivity ?? 1, slerp: v.slerp ?? 20, yaw: v.yaw || [-37, 37], pitch: v.pitch || [-30, 30], init: v.init || [0, 0], axis: PLA.scene.inputAxisSensitivity, refWidth: 1080 } },
    weapons, zombies, rewards, rounds, mech,
    turnEnd: rounds.length,
    swap: PLA.scene.weaponEvent || { posWeaponDefaultEnd: -0.306, posWeaponChangeEnd: -0.24, transitionTime: 0.25 },
    damageTick: 0.1, roundGap: 1,   // PlayerHP queue 0.1 s; GamePlayManager.TurnDelay 1 s (ClearPreviousBots 1 s runs in parallel)
  };
}
