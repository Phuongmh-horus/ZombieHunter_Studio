// Deterministic sim of the PLA playable (scene wwz02) + switchable mechanics from WWZ and the sample ad.
// Fixed step (host calls step(0.02)); seeded RNG only; no DOM, no THREE (runs in workers and node tests).
// Every rule cites its C# source (PLA_ZombieHunter, read-only). Unity coordinates: x right, y up, z forward.
import { mulberry32 } from '../../shared/rng.mjs';
import { CHANGE_GUN } from './scenario.mjs';
import { createMedals, MEDAL_TIERS, BOSS_SKILLS, GAS_PROP } from './p2.mjs';

const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const angleDiff = (a, b) => { let d = (b - a) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };

// Fallback hit volumes (prefab-root space) for a zombie or reward without exported colliders (data/gameplay/hitboxes.json has the real ones).
const HUMAN_VOLS = [{ k: 'capsule', kind: 'body', a: [0, 0.4, 0], b: [0, 1.45, 0], r: 0.3 }];
const DOG_VOLS = [{ k: 'box', kind: 'body', c: [0, 0.77, 0], q: [0, 0, 0, 1], h: [0.2, 0.7, 0.75] }];
const ZERO = [0, 0, 0];
const REWARD_VOLS = [{ k: 'sphere', kind: 'body', c: [0, 0.4, 0], r: 0.5 }];

export function createZhSim(C, { seed = 1 } = {}) {
  const rng = mulberry32(seed >>> 0);
  const rand = (a, b) => a + (b - a) * rng();
  const events = [];   // ring of the last 400 events, each with a sequence number (renderer, FX rules and tests read by seq)
  let seq = 0, drained = 0;
  const emit = (type, data) => { events.push({ seq: ++seq, t: sim.time, type, ...(data || {}) }); if (events.length > 400) events.shift(); };
  const M = C.mech, V = C.player.view;
  const medals = M.medals.enabled ? createMedals(M.medals) : null;   // playable 2 (sim/p2.mjs): off = never created
  const totalAll = C.rounds.reduce((n, r) => n + r.bots.filter((b) => !b.notCount).reduce((q, b) => q + b.quantity, 0), 0);   // kill bar of the whole match

  // ---------------- player (PlayerHP.cs, PlayerView.cs)
  const P = {
    hp: C.player.hp * (C.player.startHpPct ?? 100) / 100, hpMax: C.player.hp, queue: [], qT: 0, immortalT: 0,
    total: [V.init[0], V.init[1]], cur: [V.init[0], V.init[1]], held: false, fireHeld: false, lastX: 0, lastY: 0,
    respawns: 0, undyingRound: -1, down: false, lowHp: false,
    healCd: 0, missileCd: 0, rtDone: false, missilesLeft: C.mech.missileSupport.count == null ? null : C.mech.missileSupport.count, giftCtaT: 0, rapid: null, electric: false, swapT: -1, swapTo: null,
  };
  // ---------------- weapon (WeaponController.cs)
  const W = { id: null, w: null, mag: 0, reserve: C.player.reserve, tsls: 0, shooting: false, canShoot: false, waitT: -1, reloadT: -1, reloadPhase: 0, spin: 0, shots: 0, spinning: false };
  function equip(id) {
    W.id = id; W.w = C.weapons[id]; W.mag = W.w.mag; W.tsls = 0; W.shooting = false; W.canShoot = false; W.waitT = -1; W.reloadT = -1;
    emit('weapon', { id });
  }
  const fireRate = () => (P.rapid != null ? P.rapid : W.w.fireRate);   // WeaponEvent.OnUpgradeFireRate sets FireRate of every weapon

  // ---------------- world
  const Z = [];       // zombies
  const R = [];       // rewards
  const pathsUsed = new Map();
  let nextId = 1;
  const X = (C.props || []).map((q) => ({ id: nextId++, pos: q.slice(), done: false, fuse: -1 }));   // gas cylinders (mechanics.gasProps)
  let cut = null, pendingUnlock = false;   // boss cutscene, rocket tutorial waiting for it
  const sim = { time: 0, done: false, result: null, bot: null, frozen: null, kills: 0, totalKills: 0, round: -1, phase: 'play', timeScale: 1, slowT: 0, missiles: [], events };
  equip(C.player.weapon);
  const recentKills = [];
  let roundTotal = 0, roundT = 0, pending = [], betweenT = -1, fewLeftShown = false, giftT = -1, reviveT = -1;

  // Camera rig (scene wwz02): MainRoot yaws, Head pitches, MainCamera sits at camOffset from the head and is tilted pitch0 more; the ray starts at the camera.
  const G = C.geo, eye = G.eye;
  const camYaw = () => G.forwardYaw + P.cur[0];
  const camPitch = () => G.pitch0 + P.cur[1];
  const camPos = () => rotY(rotUp(G.camOffset, P.cur[1]), camYaw()).map((v, i) => v + G.head[i]);
  const camDir = (yawDeg = camYaw(), pitchDeg = camPitch()) => { const y = yawDeg * D2R, p = pitchDeg * D2R; return [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)]; };

  function pickPath(botType) {
    const list = C.geo.paths[botType] || C.geo.paths.zombieNornurse || Object.values(C.geo.paths)[0];
    if (!pathsUsed.has(botType)) pathsUsed.set(botType, list.map(() => false));
    const used = pathsUsed.get(botType);
    const free = used.map((u, i) => (u ? -1 : i)).filter((i) => i >= 0);
    if (free.length) { const i = free[Math.floor(rng() * free.length)]; used[i] = true; return { list, i }; }   // PathManager.GetWayPoint
    return { list, i: Math.floor(rng() * list.length), shared: true };
  }
  const freePath = (z) => { const u = pathsUsed.get(z.botType); if (u && !z.pathShared) u[z.pathIdx] = false; };

  function routeFrom(pts, frac) {   // the route from `frac` of its length on (the first point becomes the interpolated start)
    const seg = pts.slice(1).map((q, i) => len(sub(q, pts[i]))), total = seg.reduce((x, y) => x + y, 0);
    let want = total * frac, i = 0;
    while (i < seg.length - 1 && want > seg[i]) { want -= seg[i]; i++; }
    const f = seg[i] > 0 ? want / seg[i] : 0, a = pts[i], b = pts[i + 1];
    return [[a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], ...pts.slice(i + 1)];
  }
  function spawnZombie(cfg) {
    const T = C.zombies[cfg.zombie];
    const { list, i, shared } = pickPath(cfg.botType);
    let pts = list[i].points;
    if (T.boss && T.boss.startFrac > 0) pts = routeFrom(pts, T.boss.startFrac);   // playable 2: the boss shows up part way along its route
    const pos = pts[0].slice();
    const toP = sub(eye, pos);
    const z = { id: nextId++, key: T.key, T, botType: cfg.botType, pathIdx: i, pathShared: !!shared, pts, pos, yaw: Math.atan2(toP[0], toP[2]) * R2D,
      hp: T.health, maxHp: T.health, state: T.haveStart ? 'start' : 'move', t: 0, moveIndex: T.behaviour !== 'suicide' ? T.moveStart : 0, initT: T.behaviour !== 'suicide' ? 0.1 : 0, weakDmg: 0, atkWait: -1, atkPh: 0,
      bs: T.boss ? { phase: 'intro', t: 0, skill: -1, hitIdx: 0, wp: null } : null, slow: false,
      rotating: false, atk: 0, exploded: false, deadT: 0, counted: !cfg.notCount, batTu: T.haveStart && T.start ? T.start.batTuKhiStart : false, immortal: false, frozen: false, lastHit: -9, hitBy: null };
    Z.push(z);
    emit('spawn', { id: z.id, zombie: z.key });
    if (T.boss && T.boss.cutsceneSec > 0 && !cut) {   // playable 2: a short cutscene on the boss (ref SpawnBotManager.IECallBossZomSwat -> CutSceneCam)
      cut = { t: 0, dur: T.boss.cutsceneSec, id: z.id, target: [pos[0], pos[1] + 1.4, pos[2]] };
      sim.phase = 'cutscene'; P.fireHeld = false; P.held = false;
      emit('cutscene', { id: z.id, dur: cut.dur, target: cut.target.slice() });
    }
    return z;
  }

  function spawnReward(cfg) {
    const Rw = C.rewards[cfg.reward];
    const lists = C.geo.rewardPoints[Rw.type] || [[[0, 1.2, 12]]];
    const pos = lists[Math.floor(rng() * lists.length)][0].slice();   // SpawnRewardManager.GetSpawnPoint -> SpawnPoint[0]
    const r = { id: nextId++, key: Rw.key, type: Rw.type, value: Rw.value, pos, hit: Rw.hit, hp: Rw.maxHealth, maxHp: Rw.maxHealth, collected: false, applyT: -1, goneT: -1, spin: 0, spinSpeed: Rw.spin };
    R.push(r);
    emit('rewardSpawn', { id: r.id, reward: r.key });
  }

  // ---------------- rounds (GamePlayManager.cs, Spawn.cs)
  function startRound(idx) {
    sim.round = idx; sim.kills = 0; roundT = 0; pending = []; fewLeftShown = false; P.undyingRound = -1;
    const r = C.rounds[idx];
    roundTotal = r.bots.filter((b) => !b.notCount).reduce((s, b) => s + b.quantity, 0);
    for (const b of r.bots) if (b.onKill == null) for (let i = 0; i < b.quantity; i++) pending.push({ at: b.wait + i * b.interval, bot: b });
    for (const w of r.rewards) if (w.onKill == null) for (let i = 0; i < w.quantity; i++) pending.push({ at: w.wait * (i + 1) + w.interval * i, reward: w });   // OnSpawnReward waits WaitToSpawn inside the loop
    pending.sort((a, b) => a.at - b.at);
    if (r.lookAt) emit('lookAt', { yaw: r.lookAt[0], pitch: r.lookAt[1] || 0 });
    emit('roundStart', { round: idx, total: roundTotal });
    if (M.missileSupport.enabled && idx === M.missileSupport.unlockRound && M.missileSupport.unlockRound > 0) {
      if (r.bots.some((b) => { const q = C.zombies[b.zombie]; return q && q.boss && q.boss.cutsceneSec > 0; })) pendingUnlock = true;   // the boss cutscene comes first
      else unlockMissile();
    }
  }
  function unlockMissile() {   // the rocket button appears (tutorial cue); playable 2: the game freezes on it (ref RocketController.InstructRocket)
    emit('missileUnlock', { left: P.missilesLeft });
    if (M.missileSupport.tutorial) freeze('rocket');
  }
  function freeze(kind) { sim.frozen = { kind, t: 0 }; emit('tutorialFreeze', { kind }); }
  function onKillCount(n) {   // Spawn.BotKillOnSpawnReward: spawn configs whose BotkillSpawn equals the new kill count
    const r = C.rounds[sim.round];
    for (const b of r.bots) if (b.onKill === n) for (let i = 0; i < b.quantity; i++) pending.push({ at: roundT + i * b.interval, bot: b });
    for (const w of r.rewards) if (w.onKill === n) for (let i = 0; i < w.quantity; i++) pending.push({ at: roundT + i * w.interval, reward: w });
    pending.sort((a, b) => a.at - b.at);
  }
  function countKill(z) {   // BotDeath.GetBotDeath
    if (!z.counted) return;
    z.counted = false; sim.kills++; sim.totalKills++;
    emit('kill', { id: z.id, zombie: z.key, kills: sim.kills, total: roundTotal });
    if (medals) medals.kill(sim.time);
    recentKills.push(sim.time); while (recentKills.length && sim.time - recentKills[0] > 1) recentKills.shift();   // presentation only: no state reads it
    if (recentKills.length >= 3) emit('multiKill', { n: recentKills.length });
    onKillCount(sim.kills);
    const left = roundTotal - sim.kills;
    if (M.fewLeft.enabled && !fewLeftShown && left > 0 && left <= M.fewLeft.threshold) { fewLeftShown = true; emit('fewLeft', { left }); }
    if (left === 0) {
      emit('lastZombie', { id: z.id });
      if (M.slowMoKill.enabled) { sim.timeScale = M.slowMoKill.timeScale; sim.slowT = M.slowMoKill.seconds; emit('slowMo', { seconds: M.slowMoKill.seconds }); }
    }
  }

  // ---------------- damage to zombies (BotNetwork.TakeDamage / CacularHealth)
  function damageZombie(z, dmg, weak, chain = false) {
    if (z.state === 'dead' || z.state === 'gone' || z.batTu || z.dead) return;
    let d = dmg;
    const scale = weak ? z.T.weakScale : z.T.normalScale;
    if (z.immortal && scale > 0) d = Math.ceil(dmg * scale);
    if (z.immortal && z.T.canImmortal) return;
    if (weak) d = Math.ceil(dmg * scale);
    z.hp -= d; z.lastHit = sim.time;
    if (weak && z.T.weakness && !z.weakBroken) {   // WeaknessExplosionController: weak-point damage adds up; at the threshold the point bursts and kills
      z.weakDmg += d;
      if (z.weakDmg >= z.T.weakness.threshold) { z.weakBroken = true; emit('weakBurst', { id: z.id, pos: z.pos.slice() }); if (z.T.weakness.instantKill) z.hp -= 99999; }   // KillBotInstantly: 99999 normal damage
    }
    z.immortal = z.hp <= z.T.health * (z.T.healthThreshold / 100);
    emit('hit', { id: z.id, dmg: d, weak, chain });
    if (!chain && M.chainLightning.enabled) {
      const c = [z.pos[0], z.pos[1] + 1, z.pos[2]];
      for (const o of Z) if (o !== z && !o.dead && len(sub([o.pos[0], o.pos[1] + 1, o.pos[2]], c)) <= M.chainLightning.radius) damageZombie(o, Math.floor(dmg * M.chainLightning.pct / 100), false, true);
    }
    if (z.hp <= 0) {
      z.hp = 0; z.dead = true;
      if (z.state === 'attack' && z.T.behaviour === 'suicide') return;   // BotBomberAttackState never leaves Attack: the explosion anim event still fires
      die(z);
    }
  }
  function die(z) {
    z.state = 'dead'; z.t = 0; freePath(z); countKill(z);
    emit('death', { id: z.id, zombie: z.key });
  }

  // ---------------- player damage (PlayerHP queue, 0.1 s per entry)
  function hurtPlayer(dmg, from) {
    if (P.immortalT > 0 || P.down || sim.phase !== 'play') return;
    let d = dmg;
    if (M.nearDeath.enabled) {   // WWZ NearDeath formula, studio values
      const pct = (P.hp / P.hpMax) * 100, nd = M.nearDeath;
      d = dmg * (pct > nd.maxPct ? 1 : pct < nd.minPct ? nd.minDamagePct / 100 : 1 - (1 - nd.minDamagePct / 100) * (nd.maxPct - pct) / (nd.maxPct - nd.minPct));
    }
    P.queue.push(d);
    emit('playerHit', { dmg: d, from });
  }
  function tickPlayer(dt) {
    if (P.immortalT > 0) P.immortalT -= dt;
    P.qT -= dt;
    while (P.qT <= 0 && P.queue.length) {
      const d = P.queue.shift();
      P.qT += C.damageTick;
      if (P.hp <= 0) continue;
      P.hp = Math.max(0, P.hp - d);
      const pct = (P.hp / P.hpMax) * 100;
      if (M.undying.enabled && P.hp > 0 && pct <= M.undying.atPct && P.undyingRound !== sim.round) { P.undyingRound = sim.round; P.hp = Math.min(P.hpMax, P.hp + P.hpMax * M.undying.healPct / 100); emit('undying', { hp: P.hp }); }
      if (P.hp <= 0) { playerDown(); break; }
    }
    if (P.qT < 0 && !P.queue.length) P.qT = 0;
    const low = M.lowHp.enabled && P.hp > 0 && (P.hp / P.hpMax) * 100 <= M.lowHp.pct;
    if (low !== P.lowHp) { P.lowHp = low; emit(low ? 'hpLow' : 'hpOk', { pct: P.hp / P.hpMax }); }
  }
  function playerDown() {
    P.queue.length = 0; P.fireHeld = false;
    emit('playerDown', {});
    if (M.respawn.enabled && P.respawns < M.respawn.max) { P.down = true; reviveT = 1.5; sim.phase = 'revive'; emit('reviveCountdown', { seconds: 1.5 }); return; }
    if (M.softLose.enabled) { sim.phase = 'gift'; giftT = 0; for (const z of Z) z.frozen = true; emit('softLose', { gift: M.softLose.gift }); return; }
    end('lost');
  }
  function end(result) { if (sim.done) return; sim.done = true; sim.result = result; sim.phase = 'end'; emit(result === 'won' ? 'win' : 'lose', {}); }

  // ---------------- shooting (WeaponController.OnShooting / Shoot / FireFromMuzzle)
  function raycast(o, d) {
    let best = null;
    const consider = (t, hitInfo) => { if (t != null && (!best || t < best.t - 1e-9)) best = { t, ...hitInfo }; };
    for (const z of Z) {
      if (z.state === 'dead' || z.state === 'gone' || z.hidden) continue;
      const vols = z.T.hit || (z.key.includes('dog') ? DOG_VOLS : HUMAN_VOLS);
      for (const v of vols) consider(rayVolume(o, d, v, z.pos, z.yaw), { z, weak: v.kind === 'weak' });
    }
    for (const r of R) {
      if (r.collected) continue;
      const vols = r.hit || REWARD_VOLS;
      for (const v of vols) consider(rayVolume(o, d, v, r.pos, r.spin), { reward: r });
    }
    for (const q of X) if (!q.done) consider(rayVolume(o, d, { k: 'capsule', ...GAS_PROP.capsule }, q.pos, 0), { prop: q });
    // static map colliders on the concrete / "tank" layers stop the ray (WeaponController raycast mask)
    for (const v of G.occluders || []) consider(rayVolume(o, d, v, ZERO, 0), { wall: v.kind });
    return best;
  }
  function shoot() {
    let d = camDir();
    const rc = W.w.recoil;
    d = [d[0] + rand(-rc, rc), d[1] + rand(-rc, rc), d[2] + rand(-rc, rc)];
    // Quaternion.Euler(Random.insideUnitCircle * inaccuracy) * forward
    let ux, uy; do { ux = rand(-1, 1); uy = rand(-1, 1); } while (ux * ux + uy * uy > 1);
    d = rotXY(d, ux * W.w.inaccuracy, uy * W.w.inaccuracy);
    const l = len(d); d = [d[0] / l, d[1] / l, d[2] / l];
    W.shots++;
    const hit = raycast(camPos(), d);
    emit('shot', { from: camPos(), dir: d, hit: hit ? (hit.z ? 'zombie' : hit.reward ? 'reward' : hit.prop ? 'prop' : hit.wall) : 'world', dist: hit ? hit.t : 65, weak: !!(hit && hit.weak), electric: P.electric });
    if (hit && hit.z) { damageZombie(hit.z, W.w.damage, hit.weak); if (hit.z.bs) bossWeakHit(hit.z, hit.weak, W.w.damage); }
    else if (hit && hit.reward) collectHit(hit.reward, W.w.damage);
    else if (hit && hit.prop) explodeProp(hit.prop);
  }
  function collectHit(r, dmg) {   // RewardNetwork.TakeCollect
    if (r.collected) return;
    r.hp -= dmg;
    if (r.hp <= 0) collectReward(r);
  }
  function collectReward(r) {
    r.collected = true; r.applyT = 0.2; r.goneT = 0.4;
    emit('rewardCollect', { id: r.id, reward: r.key, rewardType: r.type, pos: r.pos });
  }
  // KICHBAN roundGift: the gun that drops after a round (see MECHANICS.roundGift); `gift` is null until the round clears
  let gift = null;
  function takeGift() {
    const g = M.roundGift;
    if (W.id !== g.weapon && P.swapTo == null) { P.swapT = C.swap.transitionTime; P.swapTo = g.weapon; }
    P.giftCtaT = g.ctaSec; emit('giftTaken', { weapon: g.weapon });
    if (!gift.early || gift.cleared) betweenT = C.roundGap + 1.5;   // the next round starts once the new gun is up and the store button has been seen (an early gift waits for the clear)
  }
  function dropGift(early) {   // the pickup that swaps in the round gift gun; leftover boosters go, the gift is the only pickup
    for (const q of R) q.collected = true;
    spawnReward({ reward: M.roundGift.reward });
    gift = { state: 'drop', rewardId: R[R.length - 1].id, t: 0, early: !!early, cleared: false };
    emit('giftDrop', { weapon: M.roundGift.weapon });
  }
  function applyReward(r) {   // PowerUpDisplay.OnSetEventPerRewardType after 0.2 s
    emit('rewardApply', { id: r.id, reward: r.key });
    if (r.type === 'RapidFire') { P.rapid = r.value; P.electric = true; emit('booster', { kind: 'rapidFire', fireRate: r.value }); }
    else if (r.type === 'ChangeMachineGun' && gift && gift.state === 'drop' && r.id === gift.rewardId) { gift.state = 'taken'; takeGift(); }   // KICHBAN roundGift
    else if (r.type === 'ChangeMachineGun' && W.id !== CHANGE_GUN.weapon && P.swapTo == null) { P.swapT = C.swap.transitionTime; P.swapTo = CHANGE_GUN.weapon; /* WeaponEvent: lower the default gun over transitionTime, then switch */ emit('booster', { kind: 'changeGun', weapon: CHANGE_GUN.weapon }); }
  }
  function startReload() {
    if (W.reloadT >= 0) return;
    if (W.reserve != null && W.reserve <= 0) return;
    W.reloadT = 0; W.reloadPhase = 0; emit('reload', { phase: 'in' });
  }
  function tickWeapon(dt) {
    if (W.w.gatling) {   // HandleGatlingGunRotation
      if (W.shooting) W.spin = Math.min(W.w.maxSpin, W.spin + (W.w.maxSpin / Math.max(1, W.w.waitToShoot)) * dt);
      else W.spin = Math.max(0, W.spin - (W.w.maxSpin / W.w.spinDown) * dt);
    }
    if (W.reloadT >= 0) {   // Reload coroutine: three thirds
      const third = W.w.reloadTime / 3;
      W.reloadT += dt;
      const ph = Math.min(3, Math.floor(W.reloadT / third + 1e-9));
      if (ph > W.reloadPhase) {
        W.reloadPhase = ph;
        if (ph === 1) emit('reload', { phase: 'on' });
        else if (ph === 2) emit('reload', { phase: 'out' });
        else {
          const need = W.w.mag - W.mag, n = W.reserve == null ? need : Math.min(need, W.reserve);
          W.mag += n; if (W.reserve != null) W.reserve -= n;
          W.reloadT = -1; emit('reload', { phase: 'done', mag: W.mag });
          if (W.spinning) { W.spinning = false; emit('spin', { on: false }); }
        }
      }
      return;
    }
    W.tsls += dt;
    if (P.fireHeld) {
      if (!W.shooting) {
        W.shooting = true;
        if (W.waitT < 0 && !W.canShoot) W.waitT = W.w.waitToShoot;
        if (!W.spinning) { W.spinning = true; emit('spin', { on: true }); }
      }
      if (W.canShoot && W.tsls >= fireRate()) {
        if (W.mag <= 0 && !W.w.infinite) startReload();
        else {
          shoot(); W.tsls = 0; if (!W.w.infinite) W.mag--;
          if (M.reloadTutorial.enabled && !P.rtDone && !W.w.infinite && W.mag <= M.reloadTutorial.atAmmo) { P.rtDone = true; W.mag = M.reloadTutorial.atAmmo; freeze('reload'); }   // ref Weapon26.InstructReload
        }
      }
    } else if (W.shooting) {
      W.shooting = false; W.canShoot = false; W.waitT = -1;
      if (W.spinning) { W.spinning = false; emit('spin', { on: false }); }
    }
    if (W.waitT >= 0) { W.waitT -= dt; if (W.waitT <= 1e-9) { W.waitT = -1; W.canShoot = true; } }
  }

  // ---------------- zombies
  function tickZombie(z, dt) {
    z.t += dt;
    if (z.state === 'gone') return;
    if (z.state === 'dead') { z.deadT += dt; if (z.deadT >= (z.T.behaviour === 'suicide' ? 5 : 2)) z.state = 'gone'; return; }
    if (z.frozen) return;
    const T = z.T;
    if (z.state === 'start') {   // botZomNorsuitStart
      if (z.t >= (T.start ? T.start.timeDelay : 0)) { z.state = 'move'; z.batTu = false; z.t = 0; }
      return;
    }
    if (z.state === 'move') {
      if (z.bs && z.bs.phase === 'stun') { z.bs.t += dt; if (z.bs.t >= z.T.boss.stunSec) { z.bs.phase = 'intro'; z.bs.t = 0; emit('bossStunEnd', { id: z.id }); } return; }   // stunned on the way in: stands still, then walks on
      if (z.initT > 0) { z.initT -= dt; return; }   // Move.EnterState: Invoke(Init, 0.1)
      if (T.behaviour === 'suicide') moveSuicide(z, dt); else moveWalker(z, dt);
      return;
    }
    if (z.state === 'attack') {
      faceTowards(z, eye, T.behaviour === 'suicide' ? T.lookRotationSpeed : 1e9, dt);
      if (T.behaviour === 'suicide') {
        if (!z.exploded && z.t >= T.explodeAt) {   // AnimEventBomber.TakeDamageToPlayer + HideBody
          z.exploded = true; z.hidden = true;
          hurtPlayer(T.damage, z.key);
          emit('explode', { id: z.id, pos: z.pos.slice() });
          countKill(z);   // once: counted=false already if it was shot dead while walking
        }
        if (z.t >= T.hideAfter) z.state = 'gone';
      } else if (T.boss) tickBoss(z, dt);
      else {
        // AttackRoutine (botZomNorsuit / BotBigHand): wait <delay> -> damage -> wait 1 -> reload timeReload -> repeat;
        // delay = 1 s for walkers, Random.Range(minDelay, maxDelay) for BigHand (seeded rng, one draw per cycle)
        if (z.atkWait < 0) { z.atkPh = 0; z.atkWait = T.attackDelay ? rand(T.attackDelay[0], T.attackDelay[1]) : 1; emit('zombieAttack', { id: z.id }); }
        z.atkWait -= dt;
        if (z.atkWait <= 1e-9) {
          if (z.atkPh === 0) { hurtPlayer(T.damage, z.key); z.atkPh = 1; z.atkWait += 1; }
          else if (z.atkPh === 1) { z.atkPh = 2; z.atkWait += T.timeReload; z.reloading = true; }
          else { z.reloading = false; z.atkWait = -1; }
        }
      }
    }
  }
  function faceTowards(z, target, speedDegFactor, dt) {
    const d = sub(target, z.pos), want = Math.atan2(d[0], d[2]) * R2D;
    const k = Math.min(1, speedDegFactor * dt);
    z.yaw += angleDiff(z.yaw, want) * k;
  }
  function moveTowards(z, target, maxDelta) {
    const d = sub(target, z.pos), l = len(d);
    if (l <= maxDelta || l === 0) { z.pos = target.slice(); return; }
    z.pos = [z.pos[0] + d[0] / l * maxDelta, z.pos[1] + d[1] / l * maxDelta, z.pos[2] + d[2] / l * maxDelta];
  }
  function moveWalker(z, dt) {   // botZomNorsuitMoveState + HumanMoveBase.SetBotMove
    const pts = z.pts;
    if (z.moveIndex < pts.length) {
      const tgt = pts[z.moveIndex];
      faceTowards(z, tgt, 10, dt);
      moveTowards(z, tgt, z.T.moveSpeed * dt);
      if (len(sub(z.pos, tgt)) < 0.1) z.moveIndex++;
    }
    if (z.moveIndex >= pts.length) { z.state = 'attack'; z.t = 0; }
  }
  function moveSuicide(z, dt) {   // BotBomberMoveState.ZombieMove
    const pts = z.pts;
    if (z.moveIndex >= pts.length) { z.state = 'attack'; z.t = 0; emit('zombieAttack', { id: z.id }); return; }
    const tgt = pts[z.moveIndex], flat = [tgt[0] - z.pos[0], 0, tgt[2] - z.pos[2]];
    if (flat[0] * flat[0] + flat[2] * flat[2] < 0.01) { z.moveIndex++; z.rotating = false; return; }
    const want = Math.atan2(flat[0], flat[2]) * R2D;
    if (!z.rotating) z.rotating = Math.abs(angleDiff(z.yaw, want)) > z.T.rotationThreshold;
    if (z.rotating) {
      z.yaw += angleDiff(z.yaw, want) * Math.min(1, z.T.rotationSpeed * dt);
      if (Math.abs(angleDiff(z.yaw, want)) <= z.T.rotationThreshold) z.rotating = false;
    } else { faceTowards(z, tgt, 10, dt); moveTowards(z, tgt, z.T.moveSpeed * dt); }
  }

  // ---------------- view (PlayerView.Update: only while the pointer is held)
  function tickView(dt) {
    if (!P.held) return;
    const k = Math.min(1, V.slerp * dt);
    P.cur[0] += (P.total[0] - P.cur[0]) * k;
    P.cur[1] += (P.total[1] - P.cur[1]) * k;
  }
  function addLook(dxNorm, dyNorm) {
    const px = V.refWidth;   // shortcut: Unity Mouse X/Y delta is in device pixels; normalised deltas scaled to a 1080 px wide phone
    P.total[0] = clamp(P.total[0] + dxNorm * px * V.axis * V.sensitivity * (sim.slowT > 0 ? sim.timeScale : 1), V.yaw[0], V.yaw[1]);
    P.total[1] = clamp(P.total[1] - dyNorm * px * V.axis * V.sensitivity * (sim.slowT > 0 ? sim.timeScale : 1), V.pitch[0], V.pitch[1]);
  }

  // ---------------- bot (tests, analysis, video): aims at the most urgent target
  function tickBot(dt) {
    const b = sim.bot;
    if (b.fastReload && M.activeReload.enabled && W.reloadT >= 0 && W.reloadT / W.w.reloadTime > 0.2) fastReload();   // a player taps early for the perfect bonus
    let target = null, best = Infinity;
    for (const z of Z) {
      if (z.state === 'dead' || z.state === 'gone' || z.hidden || z.batTu) continue;
      const dist = len(sub(z.pos, eye)) - (z.T.behaviour === 'suicide' ? 6 : 0);
      if (dist >= best || occluded([z.pos[0], z.pos[1] + 1.1, z.pos[2]])) continue;
      if (dist < best) {
        best = dist;
        const wv = b.weak && z.T.hit && z.T.hit.find((v) => v.kind === 'weak');   // aim at the weak point (rest pose), e.g. BigHand's Weakness sphere
        target = wv ? rotY(wv.c || wv.a, z.yaw).map((v, i) => v + z.pos[i]) : [z.pos[0], z.pos[1] + (b.head ? 1.62 : 1.1), z.pos[2]];
      }
    }
    if (b.props) for (const q of X) {   // playable 2: a player shoots a gas cylinder when zombies stand next to it
      if (q.done) continue;
      const near = Z.filter((z) => !z.dead && z.state !== 'gone' && !z.hidden && len(sub([z.pos[0], z.pos[1] + 0.9, z.pos[2]], [q.pos[0], q.pos[1] + 0.5, q.pos[2]])) <= M.gasProps.radius).length;
      const pt = [q.pos[0], q.pos[1] + 0.6, q.pos[2]];
      if (near >= (b.propMin ?? 2) && !occluded(pt)) { target = pt; best = 0; break; }
    }
    if (b.rewards !== false) for (const r of R) {   // aim at a visible part of the pickup (wwz02: RapidFire is half hidden behind a crate collider)
      if (r.collected || len(sub(r.pos, eye)) >= best + 8) continue;
      const pt = [0.41, 0.8, 1.1].map((dy) => [r.pos[0], r.pos[1] + dy, r.pos[2]]).find((q) => !occluded(q));
      if (pt) { target = pt; break; }
    }
    if (!target) { P.fireHeld = false; P.held = false; return; }
    // human-like aim: turn speed and reaction time from skill (bot only; the rules are untouched)
    const skill = b.skill ?? 1, turn = (90 + 270 * skill) * dt, d = sub(target, camPos());
    const wantYaw = clamp(Math.atan2(d[0], d[2]) * R2D - G.forwardYaw, V.yaw[0], V.yaw[1]);
    const wantPitch = clamp(Math.atan2(d[1], Math.hypot(d[0], d[2])) * R2D - G.pitch0, V.pitch[0], V.pitch[1]);
    const key = target.join(',');
    if (b._key !== key) { b._key = key; b._react = 0.12 + 0.5 * (1 - skill); b._jt = 0; }
    b._jt -= dt;
    if (b._jt <= 0) { b._jt = 0.6; b._jx = rand(-1, 1) * (1 - skill) * 3; b._jy = rand(-1, 1) * (1 - skill) * 2; }   // a player re-aims: the aim error is drawn again every 0.6 s
    if (b._react > 0) b._react -= dt;
    const ty = wantYaw + b._jx, tp = wantPitch + b._jy;
    P.total[0] += clamp(ty - P.total[0], -turn, turn);
    P.total[1] += clamp(tp - P.total[1], -turn, turn);
    P.held = true;
    if (b._react <= 0 && Math.abs(ty - P.cur[0]) < 2.5 && Math.abs(tp - P.cur[1]) < 2.5) b._engaged = true;   // a player keeps the trigger held while sweeping
    P.fireHeld = !!b._engaged;
    if (b.heal && M.healSupport.enabled && P.hp / P.hpMax < 0.4) useSupport('heal');
    if (b.missile && M.missileSupport.enabled && target) useSupport('missile');   // a player taps the rocket button whenever it is ready
  }

  function occluded(p) {
    const o = camPos(), d = sub(p, o), l = len(d); if (l < 1e-6) return false;
    const u = [d[0] / l, d[1] / l, d[2] / l];
    for (const v of G.occluders || []) { const t = rayVolume(o, u, v, ZERO, 0); if (t != null && t < l - 0.3) return true; }
    return false;
  }

  function useSupport(kind) {
    if (sim.phase !== 'play') return false;
    if (kind === 'heal' && M.healSupport.enabled && P.healCd <= 0 && P.hp < P.hpMax) {   // RepairKitSupport: blocked at full health
      P.hp = Math.min(P.hpMax, P.hp + P.hpMax * M.healSupport.healPct / 100); P.healCd = M.healSupport.cooldown; emit('support', { kind, hp: P.hp }); return true;
    }
    if (kind === 'missile' && M.missileSupport.enabled && sim.round >= M.missileSupport.unlockRound) {
      if (P.missilesLeft != null && P.missilesLeft <= 0) { if (M.missileSupport.getMore) emit('getMore', {}); return false; }   // out of rockets: the HUD button became GET MORE (store)
      if (P.missileCd > 0) return false;
      let tz = null, bd = Infinity;
      for (const z of Z) { if (z.dead || z.state === 'gone' || z.hidden) continue; const dd = len(sub(z.pos, eye)); if (dd < bd && dd <= M.missileSupport.findRadius) { bd = dd; tz = z; } }
      if (!tz) return false;
      P.missileCd = M.missileSupport.cooldown; if (P.missilesLeft != null) P.missilesLeft--; sim.missiles.push({ at: tz.pos.slice(), t: 0.6 }); emit('support', { kind, at: tz.pos.slice(), left: P.missilesLeft }); return true;
    }
    return false;
  }

  // ---------------- playable 2: gas cylinders, active reload, boss (ADR 0013; every function is only reached behind its mechanic switch)
  function explodeProp(q) {   // ref OxygenTanks.Explosion / CheckHitExplosion: every non-boss zombie in the radius dies, the boss takes `damage`
    if (q.done) return;
    q.done = true; emit('propExplode', { id: q.id, pos: q.pos.slice() });
    const G = M.gasProps, c = [q.pos[0], q.pos[1] + 0.5, q.pos[2]];
    for (const z of Z) {
      if (z.dead || z.state === 'gone' || z.hidden) continue;
      if (len(sub([z.pos[0], z.pos[1] + 0.9, z.pos[2]], c)) <= G.radius) damageZombie(z, z.bs ? G.damage : 999999, false, true);
    }
    for (const o of X) if (!o.done && o.fuse < 0 && len(sub(o.pos, q.pos)) <= G.radius) o.fuse = 0.18;   // a neighbouring cylinder goes with it
  }
  function fastReload() {   // ref Canvas_GamePlay.IEAnimActiveReloadFast / WeaponBase.OnReloadFast: ends the reload now with extra rounds
    const AR = M.activeReload, perfect = W.reloadT / W.w.reloadTime <= AR.perfectFrac;
    W.mag = W.w.mag + (perfect ? AR.perfectBonus : AR.goodBonus); W.reloadT = -1; W.reloadPhase = 0;
    emit('reload', { phase: 'fast', perfect, mag: W.mag });
    if (W.spinning) { W.spinning = false; emit('spin', { on: false }); }
  }
  const bossSkill = (z) => BOSS_SKILLS[z.bs.skill];
  const bossView = (z) => { const S = z.bs, wv = S.wp && z.T.hit && z.T.hit.find((v) => v.kind === 'weak'); return { phase: S.phase, skill: S.skill >= 0 ? BOSS_SKILLS[S.skill].id : null, slow: z.slow, weak: S.wp ? { pct: Math.max(0, S.wp.hp / S.wp.max), pos: wv ? rotY(wv.c || wv.a, z.yaw).map((v, i) => v + z.pos[i]) : [z.pos[0], z.pos[1] + 1.3, z.pos[2]] } : null }; };
  function stunBoss(z) {   // ref Detector.SetHealthImage -> BossZomSwat_Attack.Stun(): the attack is interrupted
    const S = z.bs; if (!S || S.phase === 'stun' || z.state === 'start' || z.state === 'dead' || z.state === 'gone') return;
    const hadWeak = !!S.wp, wasSlow = z.slow;
    S.phase = 'stun'; S.t = 0; S.wp = null; z.slow = false;   // a boss still walking in stops too (ref: Stun_2 from any state)
    emit('bossStun', { id: z.id }); if (hadWeak) emit('bossWeak', { id: z.id, on: false }); if (wasSlow) emit('bossSlow', { id: z.id, on: false });
  }
  function bossWeakHit(z, weak, dmg) {
    const S = z.bs; if (!S || !S.wp || !weak) return;
    S.wp.hp -= dmg; emit('bossWeakHit', { id: z.id, pct: Math.max(0, S.wp.hp / S.wp.max) });
    if (S.wp.hp <= 0) stunBoss(z);
  }
  function tickBoss(z, dt) {   // BossZomSwat_Attack: cool-down, a random skill, its slowed window + weak point, its damage events, back to cool-down
    const S = z.bs, B = z.T.boss;
    S.t += dt;
    if (S.phase === 'intro') { S.phase = 'cool'; S.t = 0; }
    if (S.phase === 'cool') {
      if (S.t < B.cooldown) return;
      S.skill = Math.floor(rng() * BOSS_SKILLS.length); S.phase = 'skill'; S.t = 0; S.hitIdx = 0;
      const sk = bossSkill(z); S.wp = sk.weak ? { hp: B.weakHp, max: B.weakHp } : null;
      emit('bossAttack', { id: z.id, skill: sk.id, weak: sk.weak });
      if (S.wp) emit('bossWeak', { id: z.id, on: true });
      return;
    }
    if (S.phase === 'stun') { if (S.t >= B.stunSec) { S.phase = 'cool'; S.t = 0; emit('bossStunEnd', { id: z.id }); } return; }
    const sk = bossSkill(z), slow = !!sk.slow && S.t >= sk.slow[0] && S.t < sk.slow[1];
    if (slow !== z.slow) { z.slow = slow; emit('bossSlow', { id: z.id, on: slow }); }
    if (S.wp && S.t >= B.weakLife) { S.wp = null; emit('bossWeak', { id: z.id, on: false }); }
    while (S.hitIdx < sk.hits.length && S.t >= sk.hits[S.hitIdx]) { S.hitIdx++; hurtPlayer(z.T.damage, z.key); emit('bossHit', { id: z.id, n: S.hitIdx, skill: sk.id }); }
    if (S.t >= sk.time) { S.phase = 'cool'; S.t = 0; z.slow = false; if (S.wp) { S.wp = null; emit('bossWeak', { id: z.id, on: false }); } }
  }

  // ---------------- step
  sim.step = (hostDt) => {
    if (sim.done) return;
    if (sim.frozen) {   // tutorial freeze: nothing moves until the highlighted button is pressed (the bot presses it)
      sim.frozen.t += hostDt;
      if (sim.bot) sim.input({ type: 'ui', action: sim.frozen.kind === 'reload' ? 'reload' : 'missile' });
      return;
    }
    if (M.activeReload.enabled) sim.timeScale = Math.min(sim.slowT > 0 ? M.slowMoKill.timeScale : 1, W.reloadT >= 0 ? M.activeReload.slow : 1);   // ref: reloading runs in slow motion
    const dt = hostDt * sim.timeScale;
    sim.time += dt;
    if (sim.slowT > 0) { sim.slowT -= hostDt; if (sim.slowT <= 0) { sim.timeScale = 1; emit('slowMoEnd', {}); } }
    if (sim.round < 0) startRound(0);
    if (sim.bot && sim.phase !== 'cutscene') tickBot(dt);
    tickView(dt);
    if (P.healCd > 0) P.healCd -= dt;
    if (P.missileCd > 0) P.missileCd -= dt;
    if (P.giftCtaT > 0) P.giftCtaT -= dt;
    if (P.swapT > 0) { P.swapT -= dt; if (P.swapT <= 0) { equip(P.swapTo); P.swapTo = null; } }   // WeaponEvent.OnChangeWeapon: 1 s lower, then raise
    if (sim.phase === 'play') tickWeapon(dt);
    // spawning
    roundT += dt;
    if (sim.phase === 'play') while (pending.length && pending[0].at <= roundT + 1e-9) { const p = pending.shift(); if (p.bot) spawnZombie(p.bot); else spawnReward(p.reward); }
    for (const z of Z) { if (sim.phase === 'cutscene' && !z.bs) continue; tickZombie(z, dt); }
    for (const q of X) if (q.fuse >= 0 && !q.done) { q.fuse -= dt; if (q.fuse <= 0) explodeProp(q); }
    if (medals) { const m = medals.tick(sim.time); if (m != null) emit('medal', { tier: m, name: MEDAL_TIERS[m].name, count: medals.counts[m] }); }
    for (const r of R) {
      r.spin += r.spinSpeed * dt;
      if (r.applyT > 0) { r.applyT -= dt; if (r.applyT <= 0) applyReward(r); }
      if (r.goneT > 0) r.goneT -= dt;
    }
    for (let i = sim.missiles.length - 1; i >= 0; i--) {
      const m = sim.missiles[i]; m.t -= dt;
      if (m.t <= 0) { sim.missiles.splice(i, 1); emit('missileBlast', { at: m.at }); for (const z of Z) if (!z.dead && z.state !== 'gone' && len(sub(z.pos, m.at)) <= M.missileSupport.radius) { damageZombie(z, M.missileSupport.damage, false, true); if (z.bs) stunBoss(z); } }   // ref Rocket.CheckHitExplosion -> ExplosinArrmor -> Stun_2
    }
    tickPlayer(dt);
    // phases
    if (sim.phase === 'cutscene') {
      cut.t += dt;
      if (cut.t >= cut.dur) { sim.phase = 'play'; emit('cutsceneEnd', { id: cut.id }); cut = null; if (pendingUnlock) { pendingUnlock = false; unlockMissile(); } }
    } else if (sim.phase === 'revive') {
      reviveT -= dt;
      if (reviveT <= 0) { P.respawns++; P.down = false; P.hp = P.hpMax * M.respawn.hpPct / 100; P.immortalT = M.respawn.protectSec; sim.phase = 'play'; emit('respawn', { hp: P.hp, left: M.respawn.max - P.respawns }); }
    } else if (sim.phase === 'gift') {
      giftT += dt;   // sample PA46Player: gift falls ~1 s, delayedPickupGun 1 s, SwitchWeapon, 0.5 s, CTA
      if (giftT >= 2 && W.id !== M.softLose.gift) equip(M.softLose.gift);
      if (giftT >= 2.5) { sim.giftReady = true; end('lost'); }
    } else if (sim.phase === 'play' && sim.round >= 0 && roundTotal >= 0) {
      const RG = M.roundGift;
      if (RG.enabled && RG.atLeft > 0 && !gift && sim.round === RG.afterRound && sim.round + 1 < C.turnEnd && sim.kills > 0 && roundTotal - sim.kills <= RG.atLeft && sim.kills < roundTotal) dropGift(true);   // playable 2: the gun drops while the last zombies are still alive
      const cleared = sim.kills >= roundTotal && betweenT < 0 && (roundTotal > 0 || !pending.length);
      if (cleared && !gift) {
        if (sim.round + 1 >= C.turnEnd) end('won');                // GameResultManager: TurnCount == TurnEnd
        else if (RG.enabled && sim.round === RG.afterRound) {   // the gun drops; the next round waits for it (or `timeout`)
          emit('roundClear', { round: sim.round });
          dropGift(false);
        }
        else { betweenT = C.roundGap; emit('roundClear', { round: sim.round }); }
      } else if (cleared && gift && gift.early && !gift.cleared) {   // early gift: the round is cleared now; the next one starts once the gun was taken
        gift.cleared = true; emit('roundClear', { round: sim.round });
        if (gift.state === 'taken') betweenT = C.roundGap + 1.5;
      }
      if (gift && gift.state === 'drop') { gift.t += dt; if (gift.t >= M.roundGift.timeout) { const r = R.find((q) => q.id === gift.rewardId); if (r && !r.collected) collectReward(r); } }
      if (betweenT >= 0) { betweenT -= dt; if (betweenT < 0) { for (const r of R) r.collected = true; pathsUsed.clear(); gift = null; startRound(sim.round + 1); } }
    }
  };

  // ---------------- host seam
  // Pointers: 'hold' (PLA: Input.GetMouseButton(0) aims AND fires) or 'button' (sample: drag anywhere aims, the HUD fire circle holds fire; two fingers work).
  let aimId = null, fireId = null;
  const inFireZone = (e) => {   // the fire button circle of the HUD document: anchor br, design canvas 1080 x 1920, u = min(w/1080, h/1920)
    const fz = C.player.fireZone, aspect = e.aspect || 9 / 16, H = 1 / aspect, u = Math.min(1 / 1080, H / 1920);
    const cx = 1 + fz.x * u, cy = H + fz.y * u;
    return Math.hypot(e.x - cx, e.y * H - cy) <= fz.r * u;
  };
  sim.input = (e) => {
    if (!e) return;
    const id = e.id ?? 0;
    if (sim.frozen || sim.phase === 'cutscene') {   // tutorial freeze / boss cutscene: only the highlighted button works; a lifted finger is still tracked
      if (e.type === 'up') { if (id === aimId) { aimId = null; P.held = false; if (C.player.control === 'hold') P.fireHeld = false; } if (id === fireId) { fireId = null; P.fireHeld = false; } return; }
      if (!(e.type === 'ui' && sim.frozen && ((sim.frozen.kind === 'reload' && e.action === 'reload') || (sim.frozen.kind === 'rocket' && e.action === 'missile')))) return;
    }
    if (e.type === 'down') {
      emit('touch', {});
      if (M.activeReload.enabled && W.reloadT >= 0) { fastReload(); return; }   // ref Btn_ReloadFast: a tap anywhere while reloading ends it (the tap does not start aiming)
      if (C.player.control === 'button' && inFireZone(e)) { fireId = id; P.fireHeld = true; emit('fireButton', { on: true }); return; }
      aimId = id; P.held = true; P.lastX = e.x; P.lastY = e.y; if (C.player.control === 'hold') P.fireHeld = true;
      emit('aimStart', {});
    } else if (e.type === 'move') { if (P.held && id === aimId) { addLook(e.x - P.lastX, e.y - P.lastY); P.lastX = e.x; P.lastY = e.y; emit('aimMove', {}); } }
    else if (e.type === 'up') {
      if (id === fireId) { fireId = null; P.fireHeld = false; emit('fireButton', { on: false }); return; }
      if (id === aimId) { aimId = null; P.held = false; if (C.player.control === 'hold') P.fireHeld = false; }
    }
    else if (e.type === 'ui') {
      if (e.action === 'fire') P.fireHeld = e.phase ? e.phase === 'down' : !P.fireHeld;
      else if (e.action === 'fireDown') P.fireHeld = true;
      else if (e.action === 'fireUp') P.fireHeld = false;
      else if (e.action === 'reload') {
        if (sim.frozen && sim.frozen.kind === 'reload') { sim.frozen = null; emit('tutorialDone', { kind: 'reload' }); startReload(); }   // the tutorial's button
        else if (M.activeReload.enabled && W.reloadT >= 0) fastReload();   // ref Canvas_GamePlay.Btn_ReloadFast: tap anywhere while reloading
        else if (W.mag < W.w.mag && !W.w.infinite) startReload();   // RealoadWeapon: ignored when the magazine is full
      }
      else if (e.action === 'heal' || e.action === 'missile') {
        if (sim.frozen && sim.frozen.kind === 'rocket') { sim.frozen = null; emit('tutorialDone', { kind: 'rocket' }); }
        useSupport(e.action);
      }
    }
  };
  sim.setBot = (b) => { sim.bot = b; };
  sim.forceEnd = (win) => end(win ? 'won' : 'lost');
  sim.drainEvents = () => { const out = events.filter((e) => e.seq > drained); drained = seq; return out; };
  sim.eventsSince = (n) => events.filter((e) => e.seq > n);
  sim.snapshot = () => ({
    time: sim.time, evSeq: seq, phase: sim.phase, round: sim.round, rounds: C.turnEnd, kills: sim.kills, total: roundTotal, totalKills: sim.totalKills,
    hp: P.hp, hpMax: P.hpMax, hpPct: P.hp / P.hpMax, lowHp: P.lowHp, immortal: P.immortalT > 0, respawnsLeft: M.respawn.enabled ? M.respawn.max - P.respawns : 0,
    yaw: P.cur[0], pitch: camPitch(), camYaw: camYaw(), eye: camPos(),
    weapon: W.id, reloadDuration: W.w.reloadTime, ammo: W.mag, mag: W.w.mag, reserve: W.reserve, infinite: W.w.infinite, reloading: W.reloadT >= 0, reloadPhase: W.reloadPhase, firing: W.shooting && W.canShoot, spin: W.spin, shots: W.shots,
    swapping: P.swapT > 0, swapT: P.swapT, rapid: P.rapid != null, electric: P.electric, healCd: Math.max(0, P.healCd), missileCd: Math.max(0, P.missileCd), missilesLeft: P.missilesLeft, missileUnlocked: M.missileSupport.enabled && sim.round >= M.missileSupport.unlockRound && !pendingUnlock, missileMore: M.missileSupport.enabled && M.missileSupport.getMore && P.missilesLeft != null && P.missilesLeft <= 0 && sim.missiles.length === 0, giftCta: P.giftCtaT > 0, giftDrop: !!gift && gift.state === 'drop', timeScale: sim.timeScale,
    // playable 2 (null / 0 / [] when its switches are off)
    frozen: sim.frozen ? sim.frozen.kind : null, cutscene: cut ? { t: cut.t, dur: cut.dur, target: cut.target } : null, killsAll: sim.totalKills, totalAll,
    medals: medals ? medals.counts.slice() : null, reloadFrac: W.reloadT >= 0 ? Math.min(1, W.reloadT / W.w.reloadTime) : 0, perfectFrac: M.activeReload.enabled ? M.activeReload.perfectFrac : 0,
    props: X.filter((q) => !q.done).map((q) => ({ id: q.id, pos: q.pos })),
    zombies: Z.filter((z) => z.state !== 'gone').map((z) => ({ id: z.id, key: z.key, state: z.state, pos: z.pos, yaw: z.yaw, hp: z.hp, maxHp: z.maxHp, t: z.t, deadT: z.deadT, reloading: !!z.reloading, weakPct: z.T.weakness ? Math.min(1, z.weakDmg / z.T.weakness.threshold) : 0, hidden: !!z.hidden, frozen: z.frozen, hitAge: sim.time - z.lastHit, rotating: z.rotating, ...(z.bs ? { boss: bossView(z) } : {}) })),
    rewards: R.filter((r) => !(r.collected && r.goneT <= 0)).map((r) => ({ id: r.id, key: r.key, type: r.type, pos: r.pos, spin: r.spin, collected: r.collected, hpPct: r.hp / r.maxHp })),
    missiles: sim.missiles.map((m) => ({ at: m.at, t: m.t })),
  });
  sim.digest = () => [C.id, sim.time.toFixed(2), sim.result, sim.round, sim.totalKills, P.hp.toFixed(1), W.id, W.mag, W.shots, Z.map((z) => `${z.id}:${z.state}:${z.hp}:${z.pos.map((v) => v.toFixed(2)).join(',')}`).join(';'), R.map((r) => `${r.id}:${r.collected}`).join(';')].join('|');
  return sim;
}

function raySphere(o, d, c, r) {
  const oc = sub(o, c), b = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2], cc = oc[0] * oc[0] + oc[1] * oc[1] + oc[2] * oc[2] - r * r, h = b * b - cc;
  if (h < 0) return null;
  const t = -b - Math.sqrt(h);
  return t > 0 ? t : null;
}
function rayCapsule(o, d, a, b, r) {   // closest approach between the ray and the segment, then a sphere test at that point
  const u = d, v = sub(b, a), w = sub(o, a);
  const A = 1, B = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], Cc = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], D = u[0] * w[0] + u[1] * w[1] + u[2] * w[2], E = v[0] * w[0] + v[1] * w[1] + v[2] * w[2];
  const den = A * Cc - B * B;
  let s = den > 1e-9 ? clamp((A * E - B * D) / den, 0, 1) : 0;
  const p = [a[0] + v[0] * s, a[1] + v[1] * s, a[2] + v[2] * s];
  return raySphere(o, d, p, r);
}
function rotXY(d, ax, ay) {   // Quaternion.Euler(ax, ay, 0) * d (degrees, Unity applies Y then X)
  const x = ax * D2R, y = ay * D2R;
  let [dx, dy, dz] = d;
  const cy = Math.cos(x), sy = Math.sin(x);
  [dy, dz] = [dy * cy - dz * sy, dy * sy + dz * cy];
  const c2 = Math.cos(y), s2 = Math.sin(y);
  [dx, dz] = [dx * c2 + dz * s2, -dx * s2 + dz * c2];
  return [dx, dy, dz];
}

// ---------- geometry helpers (Unity: left-handed, y up)
function rotY(v, deg) { const a = deg * D2R, c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; }
function rotUp(v, deg) { const a = deg * D2R, c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c + v[2] * s, -v[1] * s + v[2] * c]; }
const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => { const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), qconj(q)); return [p[0], p[1], p[2]]; };
const qYaw = (deg) => { const a = deg * D2R / 2; return [0, Math.sin(a), 0, Math.cos(a)]; };
/** ray (o, unit d) against one volume of an object at `pos` turned `yaw` degrees about Unity Y; returns the hit distance or null */
function rayVolume(o, d, v, pos, yaw) {
  const W = (p) => { const r = rotY(p, yaw); return [r[0] + pos[0], r[1] + pos[1], r[2] + pos[2]]; };
  if (v.k === 'sphere') return raySphere(o, d, W(v.c), v.r);
  if (v.k === 'capsule') return rayCapsule(o, d, W(v.a), W(v.b), v.r);
  const q = qmul(qYaw(yaw), v.q), inv = qconj(q), c = W(v.c);
  const lo = qrot(inv, sub(o, c)), ld = qrot(inv, d);
  let t0 = -Infinity, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ld[i]) < 1e-12) { if (Math.abs(lo[i]) > v.h[i]) return null; continue; }
    let a = (-v.h[i] - lo[i]) / ld[i], b = (v.h[i] - lo[i]) / ld[i];
    if (a > b) [a, b] = [b, a];
    if (a > t0) t0 = a; if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  if (t1 < 0) return null;
  return t0 > 0 ? t0 : 0;
}
