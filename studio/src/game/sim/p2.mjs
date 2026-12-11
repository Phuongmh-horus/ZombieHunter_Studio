// Pure helpers of "playable 2" (Playable/KICHBAN.md, ref html_ZH14_op4_Playable_Tutorial_Manh.html, ADR 0013): the medal evaluator, the explosive-prop placement and the boss attack table.
// No DOM, no THREE, no randomness: the sim (sim.mjs) calls these only behind its own mechanic switches (medals / gasProps / bossFight), so a scenario without them runs as before.
// Numbers marked [ref] were read from the reference playable's own objects (live Luna instances: AchievementEvaluator, BotConfigSO, Detector, BossZomSwat_Attack, SpawnBotManager).

/** AchievementEvaluator.medalDetails [ref]: a medal needs `kills` kills worth `points` inside the last `time` seconds. MedalsUI shows five slots, left to right. */
export const MEDAL_TIERS = [
  { name: 'GOOD JOB', kills: 3, points: 3, time: 3 },
  { name: 'WELL DONE', kills: 4, points: 5, time: 3 },
  { name: 'GREAT', kills: 5, points: 6, time: 4 },
  { name: 'EXCELLENT', kills: 6, points: 8, time: 5 },
  { name: 'PERFECT', kills: 7, points: 10, time: 6 },
];

/** AchievementEvaluator [ref]: every kill adds `killPoint` (BotNetwork.Die -> OnBotKilled(1.8)), halved for `debuff` s after a medal; the check runs `delayCheck` s after the
 *  LAST kill (the coroutine restarts on every kill); kills inside `cooldown` s after a medal do not count; a medal below the top one halves the points still cached, the top one clears them.
 *  The check hands out the highest tier whose window holds enough kills and points (points are capped at `maxPoint`). */
export function createMedals(c, tiers = MEDAL_TIERS) {
  const kills = [], counts = tiers.map(() => 0);
  let nextT = 0, debuffT = 0, checkAt = Infinity;
  return {
    counts,
    kill(t, pt = c.killPoint) {
      if (t < nextT) return;
      kills.push({ p: pt * (debuffT > t ? c.reduction : 1), t });
      checkAt = t + c.delayCheck;
    },
    /** -> the tier index granted at time t, or null */
    tick(t) {
      if (t < checkAt) return null;
      checkAt = Infinity;
      for (let i = tiers.length - 1; i >= 0; i--) {
        const T = tiers[i];
        let n = 0, pts = 0;
        for (let k = kills.length - 1; k >= 0; k--) if (kills[k].t >= t - T.time) { n++; pts = Math.min(c.maxPoint, pts + kills[k].p); }
        if (n >= T.kills && pts >= T.points) {
          counts[i]++; debuffT = t + c.debuff; nextT = t + c.cooldown;
          if (i === tiers.length - 1) kills.length = 0; else for (const k of kills) k.p *= c.reduction;
          return i;
        }
      }
      const oldest = t - tiers[tiers.length - 1].time;
      while (kills.length && kills[0].t < oldest) kills.shift();
      return null;
    },
  };
}

// ------------------------------------------------------------------------------------------------ explosive props
/** OxygenTanks (PLA ManhGV/BinhGa, the reference's red gas cylinders): hit volume, blast numbers. Studio values where the prefab gives none (reported in docs/GAMEPLAY.md). */
export const GAS_PROP = { capsule: { a: [0, 0.12, 0], b: [0, 1.05, 0], r: 0.32 } };
// WWZ Barrel1A: BotNetwork.Health, EnemyExplosion.botRadius, and the bounds of its scaled Oil_Low mesh.
export const OIL_BARREL = { hp: 100, radius: 5, hit: { k: 'box', c: [0, 0.477, 0], q: [0, 0, 0, 1], h: [0.29, 0.46, 0.29] } };
/** `barrels` on = every explosive prop is a WWZ oil barrel (Barrel1A) instead of a PLA gas cylinder (a per-prop `layout.explosiveBarrels` entry still wins) */
export const isOilBarrel = (config) => !!config.barrels;

const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]); return [p[0], p[1], p[2]]; };
/** is the point inside a static map collider of `geo.occluders` (box | sphere)? */
export function insideOccluder(p, occluders, pad = 0.25) {
  for (const v of occluders || []) {
    if (v.k === 'sphere') { if (Math.hypot(p[0] - v.c[0], p[1] - v.c[1], p[2] - v.c[2]) <= v.r + pad) return true; continue; }
    if (v.k !== 'box') continue;
    const l = qrot([-v.q[0], -v.q[1], -v.q[2], v.q[3]], [p[0] - v.c[0], p[1] - v.c[1], p[2] - v.c[2]]);
    if (Math.abs(l[0]) <= v.h[0] + pad && Math.abs(l[1]) <= v.h[1] + pad && Math.abs(l[2]) <= v.h[2] + pad) return true;
  }
  return false;
}

/** Place shootable cylinders beside high-traffic waypoints (2–4 on the editor route). */
export function explosivePoints(geo, n, { radius = 3.5, gap = Math.max(radius, OIL_BARREL.radius) + 0.35, minDist = 7, maxDist = 32, yawLimit = 42, bots, occupied = [] } = {}) {
  if (!geo || !(n > 0)) return [];
  const counts = new Map();
  for (const b of bots || []) counts.set(b.botType, (counts.get(b.botType) || 0) + b.quantity);
  const routes = [], candidates = [];
  for (const [type, list] of Object.entries(geo.paths || {})) {
    const count = bots ? counts.get(type) : 1;
    if (!count) continue;
    for (const route of list) {
      const points = route.points;
      const hot = [];
      for (let i = 1; i < points.length; i++) {
        if (route.kinds?.[i - 1] === 'jump') continue;
        const point = points[i], prev = points[i - 1];
        const dx = point[0] - prev[0], dz = point[2] - prev[2], length = Math.hypot(dx, dz);
        if (length < 0.1) continue;
        if (i >= Math.min(2, points.length - 1) && i <= 4) hot.push(point);
        for (const fraction of route.preset && length >= 5 ? [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875] : [0, 0.25, 0.5, 0.75]) {
          const back = fraction * length;
          for (const side of [-2.4, -1.15, 1.15, 2.4]) {
            candidates.push([
              point[0] - (dz * side + dx * back) / length,
              point[1] + (prev[1] - point[1]) * back / length,
              point[2] + (dx * side - dz * back) / length,
            ]);
          }
        }
      }
      if (hot.length) routes.push({ hot, weight: count / list.length });
    }
  }
  const eligible = [];
  for (const p of candidates) {
    const dx = p[0] - geo.eye[0], dz = p[2] - geo.eye[2];
    const dist = Math.hypot(+p[0].toFixed(2) - geo.eye[0], +p[2].toFixed(2) - geo.eye[2]);   // the point is stored rounded to 2 decimals: the 7-32 m range must hold for the stored value (7.0003 m rounded down to 6.997 m)
    const yaw = Math.atan2(dx, dz) * 180 / Math.PI - (geo.forwardYaw || 0);
    if (dist < minDist || dist > maxDist || Math.abs(((yaw + 540) % 360) - 180) > yawLimit) continue;
    if (insideOccluder([p[0], p[1] + 0.6, p[2]], geo.occluders)) continue;
    let score = 0;
    for (const { hot, weight } of routes) {
      const nearest = Math.min(...hot.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])));
      if (nearest <= radius) score += weight * (2 - nearest / radius);
    }
    const [x, y, z] = p.map((v) => +v.toFixed(2));
    eligible.push({ p: [x, y, z], score });
  }
  const out = [];
  for (const { p } of eligible.sort((a, b) => b.score - a.score)) {
    if ([...occupied, ...out].some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < gap)) continue;
    out.push(p);
    if (out.length === n) break;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ boss
/** BossZomSwat_Attack [ref] (DataAttackBoss._dataSkill + the event coroutines): skill 0 is a quick punch; skills 1 (rage) and 2 (swing) are slowed (Animator speed 0.2 between
 *  `slow[0]` and `slow[1]`) and show the weak-point Detector for `weakLife` s. The player damage events (`hits`, seconds after the skill starts) each deal the boss's `damage`;
 *  `time` is when the skill ends. If the Detector loses all its health first, `Stun()` interrupts the skill: no later hit lands. */
export const BOSS_SKILLS = [
  { id: 'punch', time: 2.14, slow: null, hits: [0.9], weak: false },
  { id: 'rage', time: 7, slow: [0.4, 2.7], hits: [2.8, 3.666], weak: true },
  { id: 'swing', time: 5.55, slow: [0.9, 2.85], hits: [2.76], weak: true },
];

// Ogre clip cues are in animation seconds. Ground blasts after the first cue use sim seconds.
export const OGRE_SKILLS = [
  { rate: 0.6, slowUntil: 2.6666667, cue: 3.3, weakEnd: 2.6666667, end: 4.8 },
  { rate: 0.3, slowUntil: 1, cue: 1.3333334, weakEnd: 1, end: 2.8 },
];
export const ogreClipTime = (t, rate, slowUntil = 1) => t < slowUntil / rate ? t * rate : slowUntil + t - slowUntil / rate;
export const OGRE_BLOB = {
  from: [1.01, 3.47, 1.2], targetOffset: [0, -0.64, 3.37], duration: 3, curve: 2, hp: 150,
  hit: { k: 'box', c: [0, 0, 0.1], q: [0, 0, 0, 1], h: [0.9, 0.9, 0.9] },
};
export const OGRE_SLAM = [0, 0, 3];
export const OGRE_SLAM_TARGET = [0, 0, 2.71];

// The Big Hand stand-in has a different rig and clip. Align its contact poses with the reference skill's damage cues.
export function bigHandClipTime(t, skill) {
  const contacts = skill.id === 'rage' ? [0.6667, 1.5333] : [0.6667];
  const clock = (x) => skill.slow ? x - 0.8 * Math.max(0, Math.min(x, skill.slow[1]) - skill.slow[0]) : x;
  const times = [0, ...skill.hits, skill.time].map(clock);
  t = clock(t);
  const frames = [0, ...contacts, 3.8];
  const i = times.findIndex((end, index) => index > 0 && t <= end);
  return i < 1 ? 3.8 : frames[i - 1] + (frames[i] - frames[i - 1]) * (t - times[i - 1]) / (times[i] - times[i - 1]);
}
