// SPIKE (T1): tiny deterministic first-person shooter sim used only to test the studio seam without a grid. Not the game.
// Unity space: x right, y up, z forward; the player stands at (0, 1.6, 0) and looks along +z.
import { mulberry32 } from '../../src/shared/rng.mjs';

export const STEP = 0.02;
export const EYE = [0, 1.6, 0];
export const MAG = 30, RESERVE = 480, FIRE_RATE = 0.1, RELOAD = 1.7, DAMAGE = 30;
export const YAW_LIMIT = 35, PITCH_LIMIT = 20;
const D2R = Math.PI / 180;

export const DEFAULT_ZOMBIES = [
  { id: 0, pos: [-3, 0, 16], speed: 1.1, hp: 90 },
  { id: 1, pos: [2.5, 0, 20], speed: 1.3, hp: 120 },
  { id: 2, pos: [0.5, 0, 24], speed: 1.0, hp: 90 },
  { id: 3, pos: [-1.5, 0, 28], speed: 1.4, hp: 120 },
];

export function createSpikeSim(compiled, { seed = 1 } = {}) {
  const rng = mulberry32(seed);
  const P = { hp: compiled.player.hp, yaw: 0, pitch: 0, ammo: MAG, reserve: RESERVE, reload: 0, cool: 0, firing: false, pulse: false };
  const Z = compiled.zombies.map((z) => ({ id: z.id, x: z.pos[0], z: z.pos[2], hp: z.hp, maxHp: z.hp, speed: z.speed * (0.9 + 0.2 * rng()), atk: 0, dead: false, deadT: 0 }));
  const sim = { time: 0, done: false, result: null, bot: null, kills: 0, hitId: -1, hitT: -1, shots: 0 };

  const dir = () => { const cy = Math.cos(P.pitch * D2R); return [Math.sin(P.yaw * D2R) * cy, Math.sin(P.pitch * D2R), Math.cos(P.yaw * D2R) * cy]; };
  const aim = (x, y) => { P.yaw = (Math.max(0, Math.min(1, x)) - 0.5) * 2 * YAW_LIMIT; P.pitch = (0.5 - Math.max(0, Math.min(1, y))) * 2 * PITCH_LIMIT; };
  const startReload = () => { if (P.reload <= 0 && P.ammo < MAG && P.reserve > 0) P.reload = RELOAD; };

  function fire() {
    P.ammo--; P.cool = FIRE_RATE; sim.shots++;
    const d = dir();
    let best = null, bestT = Infinity;
    for (const z of Z) {
      if (z.dead) continue;
      const p = [z.x - EYE[0], 0.9 - EYE[1], z.z - EYE[2]], t = p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
      if (t <= 0) continue;
      const q = [p[0] - d[0] * t, p[1] - d[1] * t, p[2] - d[2] * t];
      if (Math.hypot(q[0], q[1], q[2]) < 0.6 && t < bestT) { best = z; bestT = t; }
    }
    if (best) {
      best.hp -= DAMAGE; sim.hitId = best.id; sim.hitT = sim.time;
      if (best.hp <= 0) { best.dead = true; sim.kills++; }
    }
    if (P.ammo === 0) startReload();
  }

  function botAim() {
    const b = sim.bot; let t = null, td = Infinity;
    for (const z of Z) if (!z.dead && z.z < td) { t = z; td = z.z; }
    if (!t) { P.firing = false; return; }
    const err = (1 - (b.skill ?? 1)) * 6, jitter = typeof b.rng === 'function' ? (b.rng() - 0.5) * 2 * err : 0;
    P.yaw = Math.atan2(t.x, t.z) / D2R + jitter; P.pitch = Math.atan2(0.9 - EYE[1], Math.hypot(t.x, t.z)) / D2R;
    P.firing = true;
  }

  sim.step = (dt) => {
    if (sim.done) return;
    sim.time += dt;
    if (sim.bot) botAim();
    if (P.cool > 0) P.cool -= dt;
    if (P.reload > 0) { P.reload -= dt; if (P.reload <= 0) { const n = Math.min(MAG - P.ammo, P.reserve); P.ammo += n; P.reserve -= n; } }
    if ((P.firing || P.pulse) && P.cool <= 0 && P.reload <= 0 && P.ammo > 0) fire();
    P.pulse = false;
    for (const z of Z) {
      if (z.dead) { z.deadT += dt; continue; }
      const dist = Math.hypot(z.x, z.z);
      if (dist > 1.3) { z.x -= z.x / dist * z.speed * dt; z.z -= z.z / dist * z.speed * dt; }
      else { z.atk += dt; if (z.atk >= 1) { z.atk = 0; P.hp -= 10; } }
    }
    if (P.hp <= 0) { P.hp = 0; sim.done = true; sim.result = 'lost'; }
    else if (Z.every((z) => z.dead)) { sim.done = true; sim.result = 'won'; }
  };
  sim.input = (e) => {
    if (!e) return;
    if (e.type === 'down') { aim(e.x, e.y); P.firing = true; }
    else if (e.type === 'move') aim(e.x, e.y);
    else if (e.type === 'up') P.firing = false;
    else if (e.type === 'ui') { if (e.action === 'fire') P.pulse = true; else if (e.action === 'reload') startReload(); }
  };
  sim.setBot = (p) => { sim.bot = p; };
  sim.forceEnd = (win) => { sim.done = true; sim.result = win ? 'won' : 'lost'; };
  sim.snapshot = () => ({
    time: sim.time, hp: P.hp, hpMax: compiled.player.hp, hpPct: P.hp / compiled.player.hp, ammo: P.ammo, reserve: P.reserve, reloading: P.reload > 0, kills: sim.kills, total: Z.length,
    yaw: P.yaw, pitch: P.pitch, firing: P.firing, muzzle: P.cool > FIRE_RATE * 0.6, hitId: sim.hitId, hitAge: sim.hitT < 0 ? 99 : sim.time - sim.hitT,
    zombies: Z.map((z) => ({ id: z.id, x: z.x, z: z.z, hp: z.hp, maxHp: z.maxHp, dead: z.dead, deadT: z.deadT })),
  });
  sim.digest = () => `${compiled.id}:${sim.time.toFixed(2)}:${P.hp}:${P.ammo}:${P.reserve}:${sim.kills}:${sim.shots}:${Z.map((z) => `${z.x.toFixed(2)},${z.z.toFixed(2)},${z.hp}`).join(';')}:${sim.result}`;
  return sim;
}
