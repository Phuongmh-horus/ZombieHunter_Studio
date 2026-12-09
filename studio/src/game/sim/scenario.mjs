// Scenario document `zh-scenario/1` (docs/CONTRACTS.md section 3) -> compiled level the sim and the renderer read.
// Pure: no DOM, no THREE. Unity values are kept as they are (Unity coordinates, seconds, degrees).
import PLA from '../../../data/gameplay/pla.json' with { type: 'json' };
import HIT from '../../../data/gameplay/hitboxes.json' with { type: 'json' };
import WWZ02 from '../../../data/gameplay/maps/wwz02.json' with { type: 'json' };
import { explosivePoints, isOilBarrel } from './p2.mjs';
import { ARRIVALS } from './terrain.mjs';
import { playablePaths, ROUTE_ZOMBIES } from './playable-routes.mjs';

import ROUTE_PRESETS from './route-presets.json' with { type: 'json' };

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
  missileSupport: { enabled: false, damage: 1000, radius: 8, findRadius: 50, cooldown: 6, count: null, unlockRound: 0, getMore: false, tutorial: false, origin: 'WWZ support ticket 2 Ballistic Missile; count / unlockRound / getMore: KICHBAN.md (2 rockets from round 2, then a GET MORE store button); tutorial: ref RocketController.InstructRocket' },
  chainLightning: { enabled: false, pct: 70, radius: 1, origin: 'PLA GamePlayManager.CanPlayEffectGiatDien (0 in wwz02)' },
  // KICHBAN.md (2026-12-02): clearing round `afterRound` drops a gun pickup (`reward`, a ChangeMachineGun pickup); taking it (shot, or `timeout` s later) equips `weapon`
  // and shows the store button for `ctaSec`. Plain pickups of the same type keep switching to `changeGun.weapon`.
  // atLeft (playable 2, "when most zombies are dead a minigun swap item drops"): > 0 drops the gun as soon as that many (or fewer) zombies of the round are left alive, instead of at the clear; the next round still waits for the clear.
  // openStore (playable 1: "taking the new gun opens the store, no button; back from the store = play on"): the host opens the store the moment the gun is taken and pauses the game until the player returns.
  roundGift: { enabled: false, afterRound: 0, reward: 'Powerup_MachineGun', weapon: 'play_minigun', timeout: 6, ctaSec: 5, atLeft: 0, openStore: false, origin: 'KICHBAN.md (playable brief): round 1 clear -> new gun drops -> store' },
  // playable 2 tutorial: the first zombie of round 1 stands still on the map `dist` m from the camera (the red ring is on it); the other spawns start once it is dead
  tutorialZombie: { enabled: false, dist: 13, offsetDeg: 4, origin: 'KICHBAN playable 2 (user, 2026-12-04): a stationary zombie with the tutorial ring placed on the map; the round starts when it dies. Stands in the middle of the start view, offsetDeg to the left/right of the crosshair (user, 2026-12-08; capped to 45% of the narrow-phone half width)' },
  // ---- playable 2 (KICHBAN.md "Order playable 2", reference html_ZH14_op4_Playable_Tutorial_Manh.html, ADR 0013). Every switch is off and inert by default.
  medals: { enabled: false, killPoint: 1.8, cooldown: 3, delayCheck: 1, debuff: 3, reduction: 0.5, maxPoint: 10, origin: 'ref AchievementEvaluator' },
  gasProps: { enabled: false, count: 4, radius: 3.5, damage: 1500, barrels: true, origin: 'ref OxygenTanks (radius, damage: studio)' },
  activeReload: { enabled: false, slow: 0.5, goodBonus: 30, perfectBonus: 50, perfectFrac: 0.25, origin: 'studio tuning (ref 40 / 80, zones 2:2)' },
  reloadTutorial: { enabled: false, atAmmo: 3, origin: 'ref Weapon26.InstructReload' },
  bossFight: { enabled: false, cutsceneSec: 3.5, introSec: 2.5, cooldown: 2, weakHp: 800, weakLife: 5, stunSec: 3.5, startFrac: 0.8, origin: 'ref BossZomSwat (startFrac: studio)' },
  terrain: { enabled: false, flow: false, jump: {}, arrival: {}, origin: 'WWZ BFMoveJump + PLA botZomNorsuitStart (docs/maps)' },
  hitShake: { enabled: false, dur: 0.3, mag: 0.06, origin: 'ref EventAnim_BossZomSwat' },
};
/** the zombie that plays the boss of `bossFight` (the reference's boss_zom_swat is not in WWZ / PLA: BigHand stands in, ADR 0013) */
export const BOSS_ZOMBIE = 'bot_zom_bighand';
/** the pause between "the stage is won / lost" and the end card (user, 2026-12-04: 1-2 s, the card used to pop up on the very frame of the last kill); a scenario's own `endDelay` wins */
export const END_DELAY = 1.5;
/** player max health of every scenario (Playable/Zombie_Weapon_Value.md; PLA's own is 500) */
export const PLAYER_HP = 1000;
/** the gun a plain ChangeMachineGun pickup switches to (WeaponEvent.OnChangeWeapon: Weapon87) */
export const changeGun = (reward) => reward === 'Powerup_MachineGun' ? 'w50' : 'w87';

const clone = (v) => JSON.parse(JSON.stringify(v));

/** The shipped PLA playable (scene wwz02, BotConfigGameZombie 1) as a scenario document. */
export function plaBaseScenario() {
  const s = PLA.scene, cfg = PLA.configs[s.config];
  return {
    format: 'zh-scenario', version: 1, id: 'pla-wwz02', name: 'ww(bản gốc)',
    map: 'wwz02',
    player: {
      hp: PLAYER_HP, weapon: 'w50', reserve: null, control: 'hold',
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

/** per-scenario zombie numbers, same shape as the weapon overrides: doc.zombieStats[zombieKey] = { health, damage, moveSpeed, timeReload } (Kịch bản › Người chơi › Zombie).
 *  Shared by every zombie of that kind; a missing / invalid / non-positive value keeps the PLA number, so a scenario without the key compiles byte for byte as before. */
export const ZOMBIE_TUNABLE = ['health', 'damage', 'moveSpeed', 'timeReload'];
export const zombieSource = (key) => PLA.zombies[key];
export function zombieType(key, stats) {
  const z = PLA.zombies[key] || (ARRIVALS[key]?.pose === 'sleep' ? PLA.zombies.bot_zombie_nor_nurse : null);
  if (!z) throw new Error(`unknown zombie ${key}`);
  const out = zombieBase(key, z), o = stats && stats[key];
  for (const k of ZOMBIE_TUNABLE) if (o && Number.isFinite(o[k]) && o[k] > 0) out[k] = o[k];
  return out;
}
/** Studio default numbers per zombie kind (Playable/Zombie_Weapon_Value.md, 2026-12-03), shared by EVERY scenario: they replace the PLA numbers of the zombie; a scenario's own
 *  doc.zombieStats still wins. Normal walkers (nurse / patient / bikini...) 200 hp, 15 dmg, 2.5 m/s, 3 s between attacks (2 m/s for the fall arrival); suicide dog 150 hp, 40 explosion dmg, 4.5 m/s
 *  (the plain dog of the sheet, 20 dmg / 5 m/s / 2 s, has no zombie in the data); bomber 3000 hp, 100 dmg, 3 m/s; Big Hand 1000 / 50 / 3 / 3 s; Ogre 12000 / 55 / 3 / 3 s. */
export const STUDIO_ZOMBIES = {
  walker: { health: 200, damage: 15, moveSpeed: 2.5, timeReload: 3 },
  arrival: { health: 200, damage: 15, moveSpeed: 2, timeReload: 3 },   // walkers that fall from a roof (terrain ARRIVALS pose fall)
  bot_zom_dog_suicide: { health: 150, damage: 40, moveSpeed: 4.5, timeReload: 2 },
  bot_zom_bomber: { health: 3000, damage: 100, moveSpeed: 3 },
  bot_zom_bighand: { health: 1000, damage: 50, moveSpeed: 3, timeReload: 3 },
  boss_zom_ogre_optimize: { health: 12000, damage: 55, moveSpeed: 3, timeReload: 3 },
};
const ARRIVAL_SLOW = new Set(['fall']);
export const studioZombie = (key, z) => STUDIO_ZOMBIES[key] || (/^bot_zombie_nor_/.test(key) && z && z.behaviour === 'walker' ? (ARRIVAL_SLOW.has(ARRIVALS[key]?.pose) ? STUDIO_ZOMBIES.arrival : STUDIO_ZOMBIES.walker) : null);
function zombieBase(key, z) {
  const S = studioZombie(key, z) || {};
  return {
    key, behaviour: z.behaviour, health: S.health ?? z.health, damage: S.damage ?? z.damage, moveSpeed: S.moveSpeed ?? z.moveSpeed, timeReload: S.timeReload ?? z.timeReload, weakScale: z.damageScales.weakness ?? 1, normalScale: z.damageScales.normal ?? 1,
    healthThreshold: z.HealthThreshold, canImmortal: !!z.isCanImmortal, moveStart: z.moveIndexList ? z.moveIndexList[1] : (z.moveIndexStart || 0), haveStart: !!z.haveStart, start: z.start || null,
    rotationSpeed: z.rotationSpeed ?? 10, rotationThreshold: z.rotationThreshold ?? 5, hideAfter: z.attack?.hideAfter ?? 2, lookRotationSpeed: z.attack?.lookRotationSpeed ?? 5,
    explodeAt: HIT[key]?.events?.TakeDamageToPlayer?.[0]?.time ?? 1.0,   // AnimEventBomber.TakeDamageToPlayer clip event (bomber 0.783 s, dog 0 s)
    attackDelay: z.attackDelay || null, weakness: z.weakness || null,
    hit: HIT[key]?.volumes?.length ? HIT[key].volumes : null, isBoss: z.isBoss
  };
}

/** zombie models removed from the studio (2026-12-07): a saved scenario that still names one plays the closest kept model */
export const LEGACY_ZOMBIES = { bot_zombie_nor_nurse_eat: 'bot_zombie_nor_woman_eat', bot_zombie_nor_woman_mixTestClim: 'bot_zombie_nor_woman_mix', bot_zombie_nor_crawl_bikini: 'bot_zombie_nor_bikini' };

export const REWARD_TUNABLE = ['maxHealth', 'value', 'spin'];   // shared by every pickup of a kind: doc.rewardStats[key] (object inspector)
export function rewardOf(key, stats) {
  const R = PLA.rewards[key];
  if (!R) throw new Error(`unknown reward ${key}`);
  const out = { key, type: R.rewardType, maxHealth: R.maxHealth, value: R.rewardValue, spin: R.rotationSpeed, hit: HIT[key]?.volumes || null };
  const o = stats && stats[key];
  for (const k of REWARD_TUNABLE) if (o && Number.isFinite(o[k]) && o[k] >= 0) out[k] = o[k];
  return out;
}
/** Weapons that only exist as first-person packs of `WWZ/_Game/Playable` (KICHBAN.md): no ScriptableObject ships with them, so the numbers are
 *  studio values (typical assault rifle / LMG values, KICHBAN: "set values suited to the weapon type"); the minigun is the PLA Weapon50 SO.
 *  Same field names as PLA.weapons. Editable per scenario like any weapon (Kịch bản › Nhịp độ › Vũ khí). */
export const PLAYABLE_WEAPONS = {
  play_carbine: { source: 'Playable/Zombie_Weapon_Value.md (assault rifle)', damage: 30, FireRate: 0.15, inaccuracy: 0.012, recoilAmount: 0.008, bulletCount: 30, reloadTime: 2.5, reserve: 180, infiniteBullet: 0, WaitToShoot: 0, MaxSpeedRotaBarrel: 0, TimeMinSpeed: 0, MinSpeedRotaBarrel: 0, isGatlingGun: 0 },
  play_lmg: { source: 'Playable/Zombie_Weapon_Value.md (light machine gun)', damage: 20, FireRate: 0.11, inaccuracy: 0.015, recoilAmount: 0.01, bulletCount: 50, reloadTime: 3, reserve: 300, infiniteBullet: 0, WaitToShoot: 0, MaxSpeedRotaBarrel: 0, TimeMinSpeed: 0, MinSpeedRotaBarrel: 0, isGatlingGun: 0 },
  play_minigun: { source: 'Playable/Zombie_Weapon_Value.md (minigun; PLA Weapon50 gun, reserve infinite)', damage: 30, FireRate: 0.08, inaccuracy: 0.01, recoilAmount: 0.008, bulletCount: 100, reloadTime: 2.5, reserve: null, infiniteBullet: 0, WaitToShoot: 0.5, MaxSpeedRotaBarrel: 850, TimeMinSpeed: 1, MinSpeedRotaBarrel: 0, isGatlingGun: 1 },
};
export const WEAPON_IDS = ['w50', 'w87', 'w114', 'w26', ...Object.keys(PLAYABLE_WEAPONS)];
export const weaponSource = (id) => PLA.weapons[id] || PLAYABLE_WEAPONS[id];
export const WEAPON_TUNABLE = ['damage', 'mag', 'fireRate', 'reloadTime'];   // + reserve (number, or null = infinite)   // per-scenario overrides: doc.weapons[id] (Kịch bản › Nhịp độ › Vũ khí)
export function weapon(id, over) {
  const w = weaponSource(id);
  if (!w) throw new Error(`unknown weapon ${id}`);
  const base = { id, damage: w.damage, fireRate: w.FireRate, inaccuracy: w.inaccuracy, recoil: w.recoilAmount, mag: w.bulletCount, reloadTime: w.reloadTime, infinite: !!w.infiniteBullet, reserve: w.reserve ?? null, waitToShoot: w.WaitToShoot, gatling: !!w.isGatlingGun, maxSpin: w.MaxSpeedRotaBarrel, spinDown: w.TimeMinSpeed || 1 };
  for (const k of WEAPON_TUNABLE) if (over && Number.isFinite(over[k]) && over[k] > 0) base[k] = k === 'mag' ? Math.round(over[k]) : over[k];
  if (over && typeof over.infinite === 'boolean') base.infinite = over.infinite;
  if (over && (over.reserve === null || (Number.isFinite(over.reserve) && over.reserve >= 0))) base.reserve = over.reserve === null ? null : Math.round(over.reserve);
  return base;
}

/** scenario lighting `doc.lighting` = { lightmap, brightness, ambient, lights: [{ pos, color, intensity, range }] } (Kịch bản › Bản đồ › Ánh sáng, render/lighting.js).
 *  lightmap: strength of the map's baked lightmap (1 = the Unity look; the first thing to raise when a map is too dark: it brightens the map only, not the sky, gun or effects);
 *  brightness: exposure of the whole picture (1 = the Unity look); ambient: the light that falls on what is not baked into the map (zombies, gun, pickups);
 *  lights: movable realtime point lights that light only those same dynamic objects (the map's own lights are baked into its lightmaps and cannot move).
 *  Never read by the sim. A scenario without the key compiles exactly as before (no `lighting` in the compiled level). */
export const LIGHTING_DEFAULT = Object.freeze({ lightmap: 1, brightness: 1, ambient: 1 });
export const MAX_LIGHTS = 8;
export const LIGHT_DEFAULT = Object.freeze({ color: '#ffffff', intensity: 3, range: 12 });
const clampNum = (v, d, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
export function lightingOf(l) {
  const lights = (Array.isArray(l && l.lights) ? l.lights : []).filter((x) => x && Array.isArray(x.pos) && x.pos.length === 3 && x.pos.every(Number.isFinite)).slice(0, MAX_LIGHTS)
    .map((x) => ({ pos: x.pos.slice(), color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color.toLowerCase() : LIGHT_DEFAULT.color, intensity: clampNum(x.intensity, LIGHT_DEFAULT.intensity, 0, 20), range: clampNum(x.range, LIGHT_DEFAULT.range, 1, 200) }));
  return { lightmap: clampNum(l && l.lightmap, 1, 0.25, 4), brightness: clampNum(l && l.brightness, 1, 0.5, 2), ambient: clampNum(l && l.ambient, 1, 0, 3), lights };
}

/** the scenario switched to another map (pure; the input is not touched): the map's camera FOV, and what was placed on the old map dropped (moved pickup / spawn points, added
 *  or removed routes, route points, movable lights). Same map = the same document. Used by the Map picker and by the batch export (one scenario x many maps). */
export function withMap(doc, m) {
  const cur = doc || {}, next = { ...cur, map: m.id };
  if (m.id !== (cur.map || 'wwz02')) {
    if (next.layout) {
      next.layout = { ...next.layout };
      for (const key of ['rewardPoints', 'spawns', 'routesAdd', 'routesOff', 'routePoints', 'routeKinds', 'routeStarts', 'explosives', 'explosiveBarrels']) delete next.layout[key];
      if (!Object.keys(next.layout).length) delete next.layout;
    }
    if (next.lighting && next.lighting.lights) { const { lights, ...rest } = next.lighting; if (Object.keys(rest).length) next.lighting = rest; else delete next.lighting; }
  }
  if (m.camera && m.camera.fov) next.camera = { ...(cur.camera || {}), fov: m.camera.fov };
  return next;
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
      const base = e && all.find((r) => r.src === (e.from | 0));
      if (base && Array.isArray(e.start) && e.start.length === 3) all.push({ ...base, points: [e.start.slice(), ...base.points.slice(1)], src: `a${j}` });
    });
    const kept = all.filter((r) => !off.has(`${type}:${r.src}`));
    out[type] = kept.length ? kept : all;
  }
  return out;
}

const isPoint = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
/** scenario layout: the waypoints a zombie walks after its first point. `routePoints["type:src"] = [[x,y,z], ...]` replaces points[1..] of that route
 *  (the first point stays the spawn point of `spawns` / `routesAdd`). An entry that is empty or has a bad point is ignored; without the key the paths are
 *  returned untouched (an old scenario compiles byte for byte as before). */
export function applyRoutePoints(paths, layout) {
  const rp = layout?.routePoints || {}, rk = layout?.routeKinds || {};
  if (!Object.keys(rp).length && !Object.keys(rk).length) return paths;
  const out = {};
  for (const [type, list] of Object.entries(paths)) {
    out[type] = list.map((r, i) => {
      const key = `${type}:${r.src ?? i}`, tail = rp[key];
      const savedStart = layout.routeStarts?.[key];
      const spawn = Number.isInteger(r.src ?? i) &&
        !isPoint(layout.spawns?.[key]) && isPoint(savedStart) ? savedStart : r.points[0];
      const points = Array.isArray(tail) && tail.length && tail.every(isPoint) ? [spawn.slice(), ...tail.map((p) => p.slice())] : r.points;
      const kinds = rk[key] ?? r.kinds;
      return { ...r, points, ...(kinds ? { kinds: points.slice(1).map((_, j) => kinds[j] || 'walk') } : {}) };
    });
  }
  return out;
}

function automaticExplosives(geo, mech, rounds, count, occupied) {
  return explosivePoints(geo, count, {
    bots: rounds.flatMap((r) => r.bots),
    radius: mech.gasProps.radius,
    occupied,
  });
}

export function setExplosivesCount(level, count) {
  const C = compileScenario(level);
  const n = Math.max(0, Math.trunc(count));
  level.mechanics ||= {};
  level.mechanics.gasProps = { ...level.mechanics.gasProps, count: n };
  if (!Array.isArray(level.layout?.explosives)) return;
  const kept = level.layout.explosives.slice(0, n);
  const extra = automaticExplosives(C.geo, C.mech, C.rounds, n - kept.length, kept);
  level.layout.explosives = [...kept, ...extra];
  level.layout.explosiveBarrels = level.layout.explosives.map((_, i) => C.propBarrels[i] ?? isOilBarrel(C.mech.gasProps));
}

/** Resolve a scenario document (+ optional extracted map data) into the compiled level. Deterministic, never mutates its input. */
export function compileScenario(doc) {
  const d = doc && doc.format === 'zh-scenario' ? doc : plaBaseScenario();
  const mech = { ...clone(MECHANICS) };
  for (const [k, v] of Object.entries(d.mechanics || {})) if (mech[k]) mech[k] = { ...mech[k], ...v };
  const map = d.map || 'wwz02';
  const inline = d.mapGeo && (!d.mapGeo.map || d.mapGeo.map === map) ? d.mapGeo : null;
  const geo = mapGeometry(map, inline);
  if (!mech.terrain.enabled) for (const pool of ['eat', 'dogJump', 'bomber']) {
    if (geo.paths[pool]) { geo.paths = { ...geo.paths }; delete geo.paths[pool]; }
  }
  const flow = mech.terrain.enabled && mech.terrain.flow ? (inline || MAPS[map])?.flow : null;
  const preset = mech.terrain.enabled ? ROUTE_PRESETS[map] : null;
  if (mech.terrain.enabled) {
    geo.paths = Object.fromEntries(Object.entries(geo.paths).map(([type, routes]) => [
      type, routes.map((r) => r.terrain ? { ...r, ...r.terrain } : r),
    ]));
    if (preset) {
      const curated = { ...preset, zombieNorsuit: preset.zombieNornurse, zombieNornursemix: preset.zombieNornurse };
      for (const type of new Set([...Object.keys(geo.paths), ...Object.keys(curated)])) {
        const legacy = (geo.paths[type] || []).flatMap((route, src) => {
          const key = `${type}:${src}`;
          return d.layout?.routePoints?.[key] || d.layout?.routeKinds?.[key] || d.layout?.spawns?.[key] ||
            d.layout?.routesAdd?.[type]?.some((entry) => entry.from === src) ? [{ ...route, src }] : [];
        });
        const routes = (curated[type] || []).map((route, i) => ({ ...route, src: 1000 + i, preset: true, playable: true }));
        if (routes.length || legacy.length) geo.paths[type] = [...routes, ...legacy];
        else delete geo.paths[type];
      }
    }
    const j = { ...flow?.jump, ...mech.terrain.jump };
    mech.terrain.jump = {
      speed: clampNum(j.speed, 5, 0.1, 100), apex: clampNum(j.apex, 1.5, 0, 30),
      apexAt: clampNum(j.apexAt, 0.4, 0.01, 0.99), hold: clampNum(j.hold, 1.75, 0, 10),
      freeFallAbove: clampNum(j.freeFallAbove, 0, 0, 100),
    };
    mech.terrain.arrival ||= {};
  }
  for (const [type, pt] of Object.entries((d.layout && d.layout.rewardPoints) || {})) if (Array.isArray(pt) && pt.length === 3) { geo.rewardPoints = { ...geo.rewardPoints, [type]: [[pt.slice()]] }; geo.rewardPointsMoved = [...(geo.rewardPointsMoved || []), type]; }   // scenario layout: a moved pickup point (the sim then keeps it, e.g. the round gift is not re-placed)
  const zombies = {}, rewards = {};
  const rounds = (d.rounds || []).map((r) => ({
    bots: (r.bots || []).filter((b) => !b.off).map((b) => {
      const route = flow?.[b.terrainRole];
      const mapped = route && b.zombie === 'bot_zombie_nor_nurse' ? { ...b, ...route, ...Object.fromEntries(['lane', 'startFrac'].filter((key) => b[key] != null).map((key) => [key, b[key]])) } : b;
      const chosenZombie = preset?.[mapped.botType] && ROUTE_ZOMBIES[mapped.botType] || mapped.zombie;
      const zombie = LEGACY_ZOMBIES[chosenZombie] || chosenZombie;
      let { botType, startFrac } = mapped;
      if (flow && b.terrainRole === 'boss') {
        if (zombie === 'boss_zom_ogre_optimize') {
          botType = flow.ogre || (geo.paths.BossOgre ? 'BossOgre' : botType);
          startFrac ??= flow.bossStartFrac;
        } else if (zombie === BOSS_ZOMBIE) botType = 'BossChainsaw';
      }
      zombies[zombie] ||= zombieType(zombie, d.zombieStats);
      botType ||= PLA.enums.botType[(PLA.zombies[zombie] || PLA.zombies.bot_zombie_nor_nurse).botType];
      if (!geo.paths[botType]?.length) botType = geo.paths.zombieNornurse?.length ? 'zombieNornurse' : Object.keys(geo.paths)[0];
      return { zombie, botType,
        quantity: b.quantity | 0, interval: +b.interval || 0, wait: +b.wait || 0, onKill: b.onKill ?? null, notCount: !!b.notCount,
        ...(mech.terrain.enabled ? { lane: mapped.lane, startFrac: clampNum(startFrac, 0, 0, 0.9) } : {}) };
    }),
    rewards: (r.rewards || []).filter((b) => !b.off).map((b) => { const R = PLA.rewards[b.reward]; rewards[b.reward] ||= rewardOf(b.reward, d.rewardStats); return { reward: b.reward, quantity: b.quantity | 0, interval: +b.interval || 0, wait: +b.wait || 0, onKill: b.onKill ?? null }; }),
    lookAt: r.lookAt || null,
  }));
  if (flow || preset) geo.paths = playablePaths(geo, rounds.flatMap((r) => r.bots), d.layout);
  for (const [k, pt] of Object.entries(d.layout?.spawns || {})) {
    const [type, id] = k.split(':');
    if (!geo.paths[type] || !isPoint(pt)) continue;
    geo.paths = { ...geo.paths, [type]: geo.paths[type].map((r, j) =>
      (r.src ?? j) === +id ? { ...r, points: [pt.slice(), ...r.points.slice(1)] } : r) };
  }
  geo.paths = applyRoutePoints(editRoutes(geo.paths, d.layout), d.layout);
  if (mech.roundGift.enabled) rewards[mech.roundGift.reward] ||= rewardOf(mech.roundGift.reward, d.rewardStats);   // the dropped gun pickup is not in any round's list
  const boss = zombies[mech.bossFight.zombie || BOSS_ZOMBIE];
  if (mech.bossFight.enabled && boss && flow && boss.key === BOSS_ZOMBIE && !d.zombieStats?.[boss.key]?.health) boss.health = 6000;
  if (mech.bossFight.enabled && boss) Object.assign(boss, { boss: { ...mech.bossFight }, weakness: null, haveStart: true, start: { timeDelay: mech.bossFight.introSec, batTuKhiStart: false } });   // playable 2: sim.mjs tickBoss replaces BigHand's own weak-point rule
  const ex = d.layout && d.layout.explosives;   // gas cylinders: placed by the scenario (Scene view), else derived from the routes of the map
  const props = !mech.gasProps.enabled ? [] : Array.isArray(ex) && ex.every(isPoint) ? ex.map((q) => q.slice()) : automaticExplosives(geo, mech, rounds, mech.gasProps.count | 0);
  const p = d.player || {}, v = p.view || {};
  const yaw = !v.yaw || (v.yaw[0] === -37 && v.yaw[1] === 37) ? flow?.viewYaw || v.yaw : v.yaw;
  const wo = d.weapons || {}, weapons = Object.fromEntries(WEAPON_IDS.map((id) => [id, weapon(id, wo[id])]));
  return {
    id: d.id || 'scenario', name: d.name || d.id, cols: 1, rows: 1, cell: 1, bounds: { minX: -0.5, maxX: 0.5, minY: -1, maxY: 0 },
    map: d.map || 'wwz02', geo,
    player: {
      hp: p.hp ?? PLAYER_HP, startHpPct: p.startHpPct ?? 100, weapon: p.weapon || 'w50', reserve: p.reserve ?? null, control: p.control || 'hold',
      fireZone: { x: -205, y: -186, r: 190, ...(p.fireZone || {}) },   // design px from the bottom-right corner (HUD fireBtn: sample 412x915 frame centre 334,844, r 66 -> x2.62)
      view: { sensitivity: v.sensitivity ?? 1, slerp: v.slerp ?? 20, yaw: yaw || [-37, 37], pitch: v.pitch || [-30, 30], init: v.init || [0, 0], axis: PLA.scene.inputAxisSensitivity, refWidth: 1080 }
    },
    weapons, zombies, rewards, rounds, mech, weaponView: d.weaponView || {}, ...(d.lighting || flow?.lightmap ? { lighting: lightingOf({ lightmap: flow?.lightmap, ...d.lighting }) } : {}),   // per weapon id { pos:[x,y,z], eulerDeg:[x,y,z], scale }: first-person pack pose override (Player camera inspector)
    turnEnd: rounds.length, props,
    propBarrels: props.map((_, i) => (Array.isArray(ex) ? d.layout.explosiveBarrels?.[i] : undefined) ?? isOilBarrel(mech.gasProps)),
    swap: PLA.scene.weaponEvent || { posWeaponDefaultEnd: -0.306, posWeaponChangeEnd: -0.24, transitionTime: 0.25 },
    endDelay: Number.isFinite(d.endDelay) ? Math.max(0, d.endDelay) : END_DELAY,   // seconds the world plays on after the last kill / the fatal hit before the end card (sim.mjs end)
    damageTick: 0.1, roundGap: 1,   // PlayerHP queue 0.1 s; GamePlayManager.TurnDelay 1 s (ClearPreviousBots 1 s runs in parallel)
  };
}
