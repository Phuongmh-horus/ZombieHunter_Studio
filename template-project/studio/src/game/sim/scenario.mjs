// Scenario document `zh-scenario/1` (docs/CONTRACTS.md section 3) -> compiled level the sim and the renderer read.
// Pure: no DOM, no THREE. Unity values are kept as they are (Unity coordinates, seconds, degrees).
import PLA from '../../../data/gameplay/pla.json' with { type: 'json' };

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
  return { placeholder: true, eye: [0, 1.6, 0], forwardYaw: 0, paths, rewardPoints: { RapidFire: [[[-2.5, 1.2, 12]]], ChangeMachineGun: [[[2.5, 1.2, 14]]], ChangeRocket: [[[0, 1.2, 14]]] } };
}

/** Load the scene data the extraction pipeline wrote (injected by the adapter; null -> placeholder). */
export function mapGeometry(mapData) {
  if (!mapData || !mapData.gameplay) return placeholderMap();
  const gp = mapData.gameplay, paths = {};
  for (const p of gp.paths || []) (paths[PLA.enums.botType[p.botType] || p.botType] ||= []).push({ points: p.points });
  const rewardPoints = {};
  for (const r of gp.rewardPoints || []) (rewardPoints[PLA.enums.rewardType[r.rewardType] || r.rewardType] ||= []).push(r.points);
  return { placeholder: false, eye: gp.eye, forwardYaw: gp.forwardYaw || 0, paths, rewardPoints };
}

function zombieType(key) {
  const z = PLA.zombies[key];
  if (!z) throw new Error(`unknown zombie ${key}`);
  return { key, behaviour: z.behaviour, health: z.health, damage: z.damage, moveSpeed: z.moveSpeed, timeReload: z.timeReload, weakScale: z.damageScales.weakness ?? 1, normalScale: z.damageScales.normal ?? 1,
    healthThreshold: z.HealthThreshold, canImmortal: !!z.isCanImmortal, moveStart: z.moveIndexList ? z.moveIndexList[1] : (z.moveIndexStart || 0), haveStart: !!z.haveStart, start: z.start || null,
    rotationSpeed: z.rotationSpeed ?? 10, rotationThreshold: z.rotationThreshold ?? 5, hideAfter: z.attack?.hideAfter ?? 2, lookRotationSpeed: z.attack?.lookRotationSpeed ?? 5,
    // shortcut: anim-event time of TakeDamageToPlayer is read from the attack clip by pipeline/unity; 1 s until that data is wired.
    explodeAt: z.attack?.explodeAt ?? 1.0, isBoss: z.isBoss };
}

function weapon(id) {
  const w = PLA.weapons[id];
  if (!w) throw new Error(`unknown weapon ${id}`);
  return { id, damage: w.damage, fireRate: w.FireRate, inaccuracy: w.inaccuracy, recoil: w.recoilAmount, mag: w.bulletCount, reloadTime: w.reloadTime, infinite: !!w.infiniteBullet, waitToShoot: w.WaitToShoot, gatling: !!w.isGatlingGun, maxSpin: w.MaxSpeedRotaBarrel, spinDown: w.TimeMinSpeed || 1 };
}

/** Resolve a scenario document (+ optional extracted map data) into the compiled level. Deterministic, never mutates its input. */
export function compileScenario(doc, mapData = null) {
  const d = doc && doc.format === 'zh-scenario' ? doc : plaBaseScenario();
  const mech = { ...clone(MECHANICS) };
  for (const [k, v] of Object.entries(d.mechanics || {})) if (mech[k]) mech[k] = { ...mech[k], ...v };
  const geo = mapGeometry(mapData);
  const zombies = {}, rewards = {};
  const rounds = (d.rounds || []).map((r) => ({
    bots: (r.bots || []).filter((b) => !b.off).map((b) => { zombies[b.zombie] ||= zombieType(b.zombie); return { zombie: b.zombie, botType: b.botType || PLA.enums.botType[PLA.zombies[b.zombie].botType], quantity: b.quantity | 0, interval: +b.interval || 0, wait: +b.wait || 0, onKill: b.onKill ?? null, notCount: !!b.notCount }; }),
    rewards: (r.rewards || []).filter((b) => !b.off).map((b) => { const R = PLA.rewards[b.reward]; rewards[b.reward] ||= { key: b.reward, type: R.rewardType, maxHealth: R.maxHealth, value: R.rewardValue, spin: R.rotationSpeed }; return { reward: b.reward, quantity: b.quantity | 0, interval: +b.interval || 0, wait: +b.wait || 0, onKill: b.onKill ?? null }; }),
    lookAt: r.lookAt || null,
  }));
  const p = d.player || {}, v = p.view || {};
  const weapons = { w50: weapon('w50'), w87: weapon('w87'), w114: weapon('w114'), w26: weapon('w26') };
  return {
    id: d.id || 'scenario', name: d.name || d.id, cols: 1, rows: 1, cell: 1, bounds: { minX: -0.5, maxX: 0.5, minY: -1, maxY: 0 },
    map: d.map || 'wwz02', geo,
    player: { hp: p.hp ?? PLA.scene.player.HPMax, weapon: p.weapon || 'w50', reserve: p.reserve ?? null, control: p.control || 'hold',
      fireZone: { x: -205, y: -186, r: 190, ...(p.fireZone || {}) },   // design px from the bottom-right corner (HUD fireBtn: sample 412x915 frame centre 334,844, r 66 -> x2.62)
      view: { sensitivity: v.sensitivity ?? 1, slerp: v.slerp ?? 20, yaw: v.yaw || [-37, 37], pitch: v.pitch || [-30, 30], init: v.init || [0, 0], axis: PLA.scene.inputAxisSensitivity, refWidth: 1080 } },
    weapons, zombies, rewards, rounds, mech,
    turnEnd: rounds.length,
    damageTick: 0.1, roundGap: 1,   // PlayerHP queue 0.1 s; GamePlayManager.TurnDelay 1 s (ClearPreviousBots 1 s runs in parallel)
  };
}
