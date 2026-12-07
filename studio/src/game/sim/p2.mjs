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

/** Where the gas cylinders stand on a map: deterministic, derived from the zombie routes of the map (no map data to regenerate, so one scenario works on every map and the batch export
 *  needs nothing per map). Candidates sit 1.4 m beside a route, between 30 and 70 % of its length, 7-32 m from the player and inside the aiming cone; they alternate sides, keep
 *  `gap` m between each other and stay out of static colliders. `n` points at most (a map with few routes may give fewer). */
export function explosivePoints(geo, n, { gap = 3.2, minDist = 7, maxDist = 32, yawLimit = 36 } = {}) {
  if (!geo || !(n > 0)) return [];
  const routes = [];
  for (const type of Object.keys(geo.paths || {}).sort()) for (const r of geo.paths[type]) if (r.points && r.points.length > 1) routes.push(r.points);
  if (!routes.length) return [];
  const eye = geo.eye, out = [];
  for (let k = 0; out.length < n && k < n * 24; k++) {
    const pts = routes[(k * 3 + (k >> 3)) % routes.length];
    const seg = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]); seg.push(d); total += d; }
    if (total < 1) continue;
    let want = (0.3 + ((k * 0.2113) % 0.4)) * total, i = 0;
    while (i < seg.length - 1 && want > seg[i]) { want -= seg[i]; i++; }
    const a = pts[i], b = pts[i + 1], f = seg[i] > 0 ? Math.min(1, want / seg[i]) : 0;
    const tx = (b[0] - a[0]) / (seg[i] || 1), tz = (b[2] - a[2]) / (seg[i] || 1), side = (k % 2 ? 1 : -1) * 1.4;
    const p = [a[0] + (b[0] - a[0]) * f - tz * side, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f + tx * side];
    const dx = p[0] - eye[0], dz = p[2] - eye[2], dist = Math.hypot(dx, dz);
    if (dist < minDist || dist > maxDist) continue;
    const yaw = (Math.atan2(dx, dz) * 180) / Math.PI - (geo.forwardYaw || 0);
    if (Math.abs(((yaw + 540) % 360) - 180) > yawLimit) continue;
    if (insideOccluder([p[0], p[1] + 0.6, p[2]], geo.occluders)) continue;   // probed at the height of the cylinder's middle: floor slabs and curbs do not count
    if (out.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < gap)) continue;
    out.push(p.map((v) => +v.toFixed(2)));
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
  { rate: 0.6, cue: 3.3, weakEnd: 2.6666667, end: 4.8 },
  { rate: 0.3, cue: 1.3333334, weakEnd: 1, end: 2.8 },
];
export const ogreClipTime = (t, rate) => t < 1 / rate ? t * rate : 1 + t - 1 / rate;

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
