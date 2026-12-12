// End flow + tutorial + store hand-off + rocket HUD (user, 2026-12-04):
//   - the end card does not come on the very frame of the last kill: the world plays on for `endDelay` s (phase 'ending'), forceEnd still ends at once
//   - playable 1: taking the round gift asks the host for the store (sim.storeRequest) and shows no "claim your gift" button
//   - playable 2: the tutorial zombie stands still on the map from the first frame; the rest of the round waits until it is dead
//   - the rocket button of the original playable: disc + tilted rocket + count, clock sweep + seconds while it cools down, golden GET MORE disc
//   node tools/tests/zh_endflow_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScenario, plaBaseScenario, registerMap, STEP, END_DELAY } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { zhUiDoc, hudScope } from '../../src/game/hud.mjs';
import { validateDoc } from '../../src/shared/ui/doc.mjs';
import { compileLevel, createSim } from '../../src/game/index.js';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const level = (n) => JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/levels', `${n}.json`), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

function play(doc, { seed = 5, maxT = 200, onStep } = {}) {
  const C = compileScenario(doc), sim = createZhSim(C, { seed });
  sim.setBot({ skill: 1, weak: true, missile: true, seed });
  const out = { C, sim, endingAt: null, doneAt: null, store: [], events: [] };
  while (!sim.done && sim.time < maxT) {
    sim.step(STEP);
    if (sim.phase === 'ending' && out.endingAt == null) out.endingAt = sim.time;
    if (sim.storeRequest) { out.store.push({ t: sim.time, src: sim.storeRequest, giftCta: sim.snapshot().giftCta }); sim.storeRequest = null; }
    out.events.push(...sim.drainEvents());
    if (onStep) onStep(sim);
  }
  out.doneAt = sim.time;
  return out;
}

// ---- end delay
{
  const base = plaBaseScenario();
  const r = play(base);
  ok(r.sim.result === 'won' && r.endingAt != null, 'the shipped PLA round is won through the ending phase');
  ok(Math.abs((r.doneAt - r.endingAt) - END_DELAY) < 0.05, `the end card waits ${END_DELAY} s after the last kill (waited ${(r.doneAt - r.endingAt).toFixed(2)} s)`);
  ok(r.events.some((e) => e.type === 'lastZombie') && r.events.filter((e) => e.type === 'win').length === 1, 'win is emitted once, at the end of the delay');
  const win = r.events.find((e) => e.type === 'win'), last = r.events.find((e) => e.type === 'lastZombie');
  ok(win && last && win.t - last.t >= END_DELAY - 0.05, 'the win event comes at least the delay after the last zombie');
  const quick = play({ ...base, endDelay: 0 });
  ok(quick.endingAt == null && quick.sim.result === 'won', 'endDelay 0 = the old behaviour (no ending phase)');
  const C = compileScenario(base), sim = createZhSim(C, { seed: 1 });
  sim.step(STEP); sim.forceEnd(true);
  ok(sim.done && sim.result === 'won' && sim.phase === 'end', 'forceEnd ends at once (tests, bots, host)');
  const p2 = compileScenario({ ...base, endDelay: 3 });
  ok(p2.endDelay === 3 && compileScenario(base).endDelay === END_DELAY, 'a scenario can set its own endDelay');
  // the player dies: lose also waits, nothing hurts the player any more while it waits
  const lose = play(base, { onStep: () => {} });
  ok(lose.sim.result === 'won', 'sanity: the bot wins');
  const idleC = compileScenario(base), idle = createZhSim(idleC, { seed: 3 });
  let endingT = null, hpAtEnding = null;
  while (!idle.done && idle.time < 400) {
    idle.step(STEP);
    if (idle.phase === 'ending' && endingT == null) { endingT = idle.time; hpAtEnding = idle.snapshot().hp; }
  }
  ok(idle.result === 'lost' && endingT != null && Math.abs(idle.time - endingT - END_DELAY) < 0.05, `an idle player loses after the same pause (${endingT && (idle.time - endingT).toFixed(2)} s)`);
}

// ---- playable 1: the gift opens the store, no button
{
  const L1 = level(2);
  ok(L1.mechanics.roundGift.openStore === true, 'level 2 (playable 1) asks for the store when the gun is taken');
  const r = play(L1);
  ok(r.store.length === 1 && r.store[0].src === 'gift', `the store is requested exactly once, by the gift (${r.store.length})`);
  ok(r.store[0] && r.store[0].giftCta === false, 'no "claim your gift" button is ever raised for it');
  ok(r.events.some((e) => e.type === 'giftTaken'), 'the gun is still taken (giftTaken)');
  const other = play({ ...L1, mechanics: { ...L1.mechanics, roundGift: { ...L1.mechanics.roundGift, openStore: false } } });
  ok(other.store.length === 0, 'without openStore nothing asks the host for the store (the old gift button flow)');
}

// ---- playable 2: the stationary tutorial zombie
{
  const L3 = level(3), C = compileLevel(L3), sim = createSim(C, { seed: 4 });   // the game's own sim (index.js) adds the director: the ring
  ok(L3.mechanics.tutorialZombie.enabled, 'level 3 (playable 2) has the tutorial zombie');
  for (let i = 0; i < 50; i++) sim.step(STEP);
  let s = sim.snapshot();
  ok(s.zombies.length === 1 && !s.zombies[0].frozen && s.zombies[0].state === 'idle', 'one zombie stands still on the map from the first frame');
  const z0 = s.zombies[0], dist = Math.hypot(z0.pos[0] - s.eye[0], z0.pos[2] - s.eye[2]);
  ok(dist <= C.mech.tutorialZombie.dist + 0.5, `it is within ${C.mech.tutorialZombie.dist} m of the camera (${dist.toFixed(1)} m)`);
  ok(s.dir.target === z0.id, 'the red ring is on it');
  for (let i = 0; i < 1500; i++) sim.step(STEP);   // 30 s without a shot
  s = sim.snapshot();
  ok(s.zombies.length === 1 && s.zombies[0].id === z0.id && !s.zombies[0].frozen && s.zombies[0].pos.every((v, i) => v === z0.pos[i]), 'nothing else spawns and it does not move while it is alive');
  ok(s.time > 30 && s.phase === 'play', 'the round is simply waiting (no end, no damage)');
  let sawDeath = false;
  const r = play(L3, { onStep(sim) {
    const z = sim.snapshot().zombies.find((z) => z.id === z0.id);
    sawDeath ||= z?.state === 'dead' && !z.frozen && z.deadT > 0;
  } }), spawns = r.events.filter((e) => e.type === 'spawn'), firstDeath = r.events.find((e) => e.type === 'death');
  ok(sawDeath && r.events.some((e) => e.type === 'hit' && e.id === z0.id), 'tutorial zombie receives a hit and advances its unfrozen death state');
  const after = spawns.filter((e) => e.t > firstDeath.t);
  ok(spawns[0].t < 0.1 && spawns.filter((e) => e.t < firstDeath.t).length === 1, 'before the first kill the tutorial zombie is the only spawn');
  ok(after.length > 0 && after[0].t - firstDeath.t < 1, `the other zombies start right after it dies (${after[0] && (after[0].t - firstDeath.t).toFixed(2)} s)`);
  ok(r.sim.result === 'won' && r.sim.totalKills === 18, `the stage is still won with all 18 kills (17 walkers + the boss) (${r.sim.result}, ${r.sim.totalKills})`);
  // user, 2026-12-08: in the middle of the start view, a little to one side of the crosshair, on every map (a small phone must see it)
  const cat = JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/gameplay/maps/catalog.json'), 'utf8')), D2R = Math.PI / 180, narrow = 412 / 915;
  for (const m of cat) if (m.id !== 'wwz02') registerMap(m.id, JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/gameplay/maps', `${m.id}.json`), 'utf8')));
  for (const m of cat) {
    const Cm = compileScenario({ ...L3, map: m.id }), sm = createZhSim(Cm, { seed: 4 });
    for (let i = 0; i < 5; i++) sm.step(STEP);
    const q = sm.snapshot().zombies[0], G = Cm.geo, dx = q.pos[0] - G.head[0], dz = q.pos[2] - G.head[2];
    let dyaw = Math.atan2(dx, dz) / D2R - G.forwardYaw; dyaw = ((dyaw + 540) % 360) - 180;
    const half = Math.atan(Math.tan((Cm.presentation?.camera?.fov || G.fov || 37) * D2R / 2) * narrow) / D2R;
    ok(Math.abs(dyaw) <= half * 0.6 && Math.abs(dyaw) >= 0.5, `${m.id}: tutorial zombie ${Math.abs(dyaw).toFixed(1)}° off the crosshair, inside the narrow phone view (half ${half.toFixed(1)}°)`);
  }
  const off = createZhSim(compileScenario(plaBaseScenario()), { seed: 4 }); for (let i = 0; i < 50; i++) off.step(STEP);
  ok(off.snapshot().zombies.every((q) => !q.frozen), 'a scenario without the switch has no frozen zombie');
}

// ---- the round gift floats well back from the camera, inside the view the player has when it drops (user, 2026-12-08)
{
  const cat = JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/gameplay/maps/catalog.json'), 'utf8')), D2R = Math.PI / 180, narrow = 412 / 915;
  for (const m of cat) {
    const Cm = compileScenario({ ...level(2), map: m.id }), sm = createZhSim(Cm, { seed: 5 });
    sm.setBot({ skill: 1, weak: true, missile: true, seed: 5 });
    let at = null;
    while (!sm.done && sm.time < 200 && !at) { sm.step(STEP); if (sm.drainEvents().some((e) => e.type === 'giftDrop')) at = sm.snapshot(); }
    const r = at?.rewards.find((q) => q.type === 'ChangeMachineGun');
    if (!r) { ok(false, `${m.id}: the gift drops`); continue; }
    const dx = r.pos[0] - at.eye[0], dz = r.pos[2] - at.eye[2], dist = Math.hypot(dx, dz);
    let dyaw = Math.atan2(dx, dz) / D2R - at.camYaw; dyaw = ((dyaw + 540) % 360) - 180;
    const fov = Cm.presentation?.camera?.fov || Cm.geo.fov || 37, half = Math.atan(Math.tan(fov * D2R / 2) * narrow) / D2R, dp = Math.atan2(r.pos[1] - at.eye[1], dist) / D2R - at.pitch;
    ok(dist >= 8 && Math.abs(dyaw) <= half * 0.6 && Math.abs(dp) <= fov / 2 * 0.9, `${m.id}: gift ${dist.toFixed(1)} m away, ${dyaw.toFixed(1)}° / ${dp.toFixed(1)}° off the view axis (narrow half ${half.toFixed(1)}°)`);
  }
  const L = level(2), moved = compileScenario({ ...L, layout: { ...(L.layout || {}), rewardPoints: { ChangeMachineGun: [0.5, 1.2, 4] } } }), sm = createZhSim(moved, { seed: 5 });
  sm.setBot({ skill: 1, weak: true, missile: true, seed: 5 });
  let at = null;
  while (!sm.done && sm.time < 200 && !at) { sm.step(STEP); if (sm.drainEvents().some((e) => e.type === 'giftDrop')) at = sm.snapshot(); }
  ok(at?.rewards.find((q) => q.type === 'ChangeMachineGun')?.pos.every((v, i) => v === [0.5, 1.2, 4][i]), 'a gift point placed by hand in the Scene view is kept');
}

// ---- rocket HUD
{
  const doc = zhUiDoc(level(2)), hud = doc.screens.hud, by = Object.fromEntries(hud.map((e) => [e.id, e]));
  const v = validateDoc(doc);
  ok(!(v.errors || []).length, `the HUD document validates ${JSON.stringify(v.errors || [])}`);
  ok(by.missileBtn.action === 'missile' && by.missileBtn.fill === 'rocketBg' && by.missileBtnIcon.fill === 'rocketIcon' && by.missileBtnIcon.rot < 0, 'a disc button with the tilted white rocket');
  ok(by.missileBtnCd.type === 'progress' && by.missileBtnCd.radial === true && by.missileBtnCd.bind === 'missileCdPct' && by.missileBtnCdText.text === '{missileCdText}', 'a radial cooldown sweep with the seconds on it');
  ok(by.missileBtnMore.action === 'cta' && by.missileBtnMore.fill === 'getMoreBg' && /GET\nMORE/.test(by.missileBtnMore.text), 'GET MORE is the golden disc that opens the store');
  ok(by.missileBtnCount.text === '{missileLeft}', 'the rockets left sit on the button');
  ok(!by.giftBtn || !by.giftBtn.when || by.giftBtn.when === 'giftCta', 'the gift button (other scenarios) still hides behind giftCta');
  for (const k of ['rocketBg', 'rocketIcon', 'getMoreBg']) ok(doc.assets[k] && fs.existsSync(path.join(STUDIO, 'data', doc.assets[k])), `sprite ${k} exists`);
  // scope while the rocket cools down
  const C = compileScenario(level(2)), sim = createZhSim(C, { seed: 2 });
  sim.setBot({ skill: 1, weak: true, missile: true, seed: 2 });
  let cool = null, ready = null, more = null;
  while (!sim.done && sim.time < 120) {
    sim.step(STEP);
    const s = sim.snapshot(), sc = hudScope(s, s.dir, C, {});
    if (sc.missileCool && !cool) cool = sc;
    if (sc.missileOn && !sc.missileCool && s.missilesLeft === 1 && !ready) ready = sc;
    if (sc.missileMore && !more) more = sc;
  }
  ok(cool && cool.missileCdPct > 0.9 && cool.missileCdPct <= 1 && /^\d+(\.\d)? s$/.test(cool.missileCdText) && cool.missileLeft === '1', `cooling: sweep ${cool && cool.missileCdPct.toFixed(2)}, text "${cool && cool.missileCdText}", ${cool && cool.missileLeft} left`);
  ok(ready && ready.missileLeft === '1', 'ready again with the count on the button');
  ok(more && !more.missileOn, 'out of rockets: GET MORE replaces the button');
}

console.log(`zh_endflow_test ${pass}/${pass + fail}`);
process.exitCode = fail ? 1 : 0;
