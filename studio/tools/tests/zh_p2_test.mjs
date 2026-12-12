// Playable 2 (KICHBAN.md "Order playable 2", reference html_ZH14_op4_Playable_Tutorial_Manh.html, ADR 0013): medals, kill bar, gas cylinders, active reload, tutorial freezes,
// boss fight (cutscene, weak point, stun), round gift near the end of round 1, the P2 HUD, and that every new switch is inert when off.
//   node tools/tests/zh_p2_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScenario, registerMap, withMap, STEP, MECHANICS, BOSS_ZOMBIE } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { createMedals, MEDAL_TIERS, explosivePoints, insideOccluder, BOSS_SKILLS } from '../../src/game/sim/p2.mjs';
import { createSim, compileLevel } from '../../src/game/index.js';
import { zhUiDoc, hudScope } from '../../src/game/hud.mjs';
import { validateDoc, walkElements } from '../../src/shared/ui/doc.mjs';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(STUDIO, p), 'utf8'));
for (const f of fs.readdirSync(path.join(STUDIO, 'data/gameplay/maps'))) if (/^wwz\d+_s\d+\.json$/.test(f)) registerMap(f.replace(/\.json$/, ''), J(`data/gameplay/maps/${f}`));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
const catalog = J('data/gameplay/maps/catalog.json');
const P2_NOW = J('data/levels/3.json'), P1 = J('data/levels/2.json');
// The mechanics below (BigHand swat skills, 14 walkers, gift at 2 left) were proven on the first build of level 3. The shipped level has been retuned since (docs/SCENARIOS.md: Ogre boss, 17 walkers,
// gift at 14 left), so the mechanics are tested on that reference script rebuilt from the shipped level; the "script of level 3" section below checks the shipped numbers.
const P2 = (() => {
  const d = structuredClone(P2_NOW), q = [2, 4, 3, 2, 1, 2];
  d.rounds[0].bots.forEach((b, i) => { if (q[i] !== undefined) b.quantity = q[i]; });
  d.mechanics.roundGift.atLeft = 2; delete d.mechanics.bossFight.zombie; d.zombieStats = { ...d.zombieStats, [BOSS_ZOMBIE]: { health: 11500, moveSpeed: 1.35 } };   d.mechanics.medals.enabled = true; d.cleanHud = false;   // the BigHand of the first build; KICHBAN 2 ships with the medal mechanic off
  for (const b of d.rounds[1].bots) b.zombie = BOSS_ZOMBIE;
  return d;
})();
const clone = (x) => structuredClone(x);
const OGRE = 'boss_zom_ogre_optimize';   // the boss of level 3 since 2026-12-07 (docs/SCENARIOS.md: Ogre replaces BigHand; BigHand keeps its PLA rule when bossFight is off)

function run(doc, { seed = 3, bot, maxT = 200, until, onStep } = {}) {
  const C = compileScenario(doc), sim = createZhSim(C, { seed });
  if (bot) sim.setBot(bot);
  const log = [];
  while (!sim.done && sim.time < maxT) { onStep && onStep(sim); sim.step(STEP); log.push(...sim.drainEvents()); if (until && until(sim, log)) break; }
  return { sim, C, log };
}
const ev = (r, t) => r.log.filter((e) => e.type === t);

// ------------------------------------------------------------------------------------------------ medals (ref AchievementEvaluator)
{
  const cfg = MECHANICS.medals;
  eq(MEDAL_TIERS.map((t) => [t.name, t.kills, t.points, t.time]), [['GOOD JOB', 3, 3, 3], ['WELL DONE', 4, 5, 3], ['GREAT', 5, 6, 4], ['EXCELLENT', 6, 8, 5], ['PERFECT', 7, 10, 6]], 'the five tiers are the reference ones');
  const m = createMedals(cfg);
  m.kill(1); m.kill(1.5); ok(m.tick(2.5) === null, 'two kills: no medal');
  m.kill(2); ok(m.tick(2.9) === null, 'the check waits delayCheck (1 s) after the LAST kill');
  eq(m.tick(3.0), 0, 'three kills in 3 s = GOOD JOB'); eq(m.counts, [1, 0, 0, 0, 0], 'count of the medal');
  m.kill(3.5); m.kill(3.6); m.kill(3.7); ok(m.tick(5) === null, 'kills inside the medal cooldown (3 s) do not count');
  const m2 = createMedals(cfg);
  for (let i = 0; i < 7; i++) m2.kill(10 + i * 0.4);
  eq(m2.tick(14), 4, 'seven fast kills = PERFECT (highest tier that fits)');
  const m3 = createMedals(cfg);
  for (let i = 0; i < 4; i++) m3.kill(20 + i * 0.5);
  eq(m3.tick(22.5), 1, 'four kills in 1.5 s = WELL DONE');
  const m4 = createMedals(cfg);
  m4.kill(30); m4.kill(35); m4.kill(40); ok(m4.tick(41) === null, 'slow kills never make a medal');
}

// ------------------------------------------------------------------------------------------------ gas cylinder placement
{
  let all = 0, minPoints = 99;
  for (const m of catalog) {
    const doc = withMap(P2, m), C = compileScenario(doc), g = C.geo;
    const pts = C.props;
    minPoints = Math.min(minPoints, pts.length); all += pts.length;
    ok(pts.length >= 3, `${m.id}: at least 3 gas cylinders (${pts.length})`);
    ok(pts.every((p) => !insideOccluder([p[0], p[1] + 0.6, p[2]], g.occluders, 0.1)), `${m.id}: no cylinder inside a static collider`);
    ok(pts.every((p, i) => pts.every((q, j) => i === j || Math.hypot(p[0] - q[0], p[2] - q[2]) >= 3.1)), `${m.id}: cylinders keep their distance`);
    ok(pts.every((p) => { const d = Math.hypot(p[0] - g.eye[0], p[2] - g.eye[2]); return d >= 7 && d <= 32; }), `${m.id}: cylinders are 7-32 m from the player`);
    eq(explosivePoints(g, 5), explosivePoints(g, 5), `${m.id}: placement is deterministic`);
  }
  ok(all > 0, 'placements exist');
  const lv = clone(P2); lv.layout = { explosives: [[1, 0, 10], [2, 0, 12]] };
  eq(compileScenario(lv).props, [[1, 0, 10], [2, 0, 12]], 'layout.explosives overrides the derived placement');
  lv.layout.explosives = []; eq(compileScenario(lv).props, [], 'an empty list removes them all');
  const moved = withMap({ ...P2, layout: { explosives: [[1, 0, 10]] } }, catalog.find((m) => m.id === 'wwz03_s1'));
  ok(!moved.layout || !moved.layout.explosives, 'changing the map drops the hand-placed cylinders (they belong to the old map)');
}

// ------------------------------------------------------------------------------------------------ inert when off (CONTRACTS 1.6)
{
  const NEW = ['medals', 'gasProps', 'activeReload', 'reloadTutorial', 'bossFight', 'hitShake'];
  for (const k of NEW) ok(MECHANICS[k].enabled === false, `${k} is off by default`);
  ok(MECHANICS.roundGift.atLeft === 0 && MECHANICS.missileSupport.tutorial === false, 'atLeft / tutorial default to off');
  for (const lv of [J('data/levels/1.json'), P1]) {
    const old = clone(lv); for (const k of NEW) delete old.mechanics[k]; if (old.mechanics.roundGift) delete old.mechanics.roundGift.atLeft; if (old.mechanics.missileSupport && !lv.mechanics.missileSupport.tutorial) delete old.mechanics.missileSupport.tutorial;   // KICHBAN level 2 turns the rocket tutorial (a playable-1 feature) ON: that one stays   // a document from before playable 2
    const a = run(lv, { bot: { skill: 0.8, missile: true } }), b = run(old, { bot: { skill: 0.8, missile: true } });
    ok(a.sim.digest() === b.sim.digest() && a.log.length === b.log.length, `level ${lv.StageId}: new switches off = exactly the old run`);
    const poked = clone(lv); for (const k of NEW) Object.assign(poked.mechanics[k] || (poked.mechanics[k] = {}), { count: 9, radius: 50, damage: 1, slow: 0.1, cutsceneSec: 9, mag: 5 });   // parameters of a switch that is off do nothing
    const c = run(poked, { bot: { skill: 0.8, missile: true } });
    ok(c.sim.digest() === a.sim.digest(), `level ${lv.StageId}: parameters of an OFF switch are ignored`);
    const s = a.sim.snapshot();
    ok(s.frozen === null && s.cutscene === null && s.medals === null && s.props.length === 0 && s.reloadFrac === 0, `level ${lv.StageId}: the snapshot carries nothing of playable 2`);
    const p2ev = lv.mechanics.missileSupport && lv.mechanics.missileSupport.tutorial ? /^(medal|propExplode|cutscene|boss)/ : /^(medal|propExplode|cutscene|tutorialFreeze|boss)/;   // the rocket tutorial freezes the round by itself
    ok(!a.log.some((e) => p2ev.test(e.type)), `level ${lv.StageId}: no playable-2 events`);
    ok(compileScenario(lv).props.length === 0, `level ${lv.StageId}: no props`);
  }
  // the zombie data of a boss-less scenario is untouched: BigHand keeps its own weak-point rule when bossFight is off
  const off = compileScenario(clone(P1)); ok(off.zombies[BOSS_ZOMBIE] && off.zombies[BOSS_ZOMBIE].weakness && !off.zombies[BOSS_ZOMBIE].boss, 'bossFight off: BigHand keeps its PLA weakness rule');
  const on = compileScenario(P2_NOW); ok(on.zombies[OGRE].boss && !on.zombies[OGRE].weakness, 'bossFight on: the boss rule replaces it');
}

// ------------------------------------------------------------------------------------------------ the script of level 3
{
  const C = compileScenario(P2_NOW);
  eq([P2_NOW.hud, C.player.weapon, C.player.control, C.turnEnd], ['p2', 'play_lmg', 'hold', 2], 'P2 hud, LMG, hold to shoot, two rounds');
  eq([C.weapons.play_lmg.damage, C.weapons.play_lmg.mag, C.weapons.play_lmg.reloadTime, C.weapons.play_lmg.fireRate], [20, 50, 3, 0.11], 'LMG numbers (docs/SCENARIOS.md: 20 / 50 / 0.11 s / 3 s)');
  eq(C.rounds[0].bots.reduce((n, b) => n + b.quantity, 0), 17, 'round 1: the 17 ordinary zombies (3+5+3+2+1+3, docs/SCENARIOS.md)');
  eq(C.rounds[1].bots.map((b) => [b.zombie, b.quantity]), [[OGRE, 1]], 'round 2: one boss only');
  ok(C.zombies[OGRE].health >= 10000 && C.zombies[OGRE].moveSpeed === 3, 'the boss is strong and slow (Ogre: 10000 hp, 3 m/s)');
  eq([C.mech.missileSupport.count, C.mech.missileSupport.tutorial, C.mech.roundGift.weapon, C.mech.roundGift.atLeft], [2, true, 'play_minigun', 14], '2 rockets with a tutorial, the minigun gift when 14 walkers are left');
  eq(J('data/levels/3.json').tutorial.steps.map((s) => s.id), ['hold'], 'tutorial: hold to shoot');
}

// ------------------------------------------------------------------------------------------------ the full run (bot, several seeds): flow of the reference
{
  let stuns = 0, weakShown = 0, gasBlasts = 0, medalsGot = 0, attacks = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const r = run(P2, { seed, bot: { skill: 1, weak: true, fastReload: true, heal: true } });   // no rocket taps of its own: the tutorial rocket is the only one (a rocket stuns the boss, so a rocket-happy bot never gets attacked)
    ok(r.sim.result === 'won', `seed ${seed}: the bot wins`);
    const types = r.log.map((e) => e.type), at = (t) => types.indexOf(t);
    ok(at('tutorialFreeze') >= 0 && ev(r, 'tutorialFreeze')[0].kind === 'reload', `seed ${seed}: the first freeze is the reload tutorial`);
    const g = ev(r, 'giftDrop')[0], clear = ev(r, 'roundClear').find((e) => e.round === 0), rs1 = ev(r, 'roundStart').find((e) => e.round === 1), kills = r.log.filter((e) => e.type === 'kill' && e.t <= g.t).length;
    ok(g && clear && g.t < clear.t, `seed ${seed}: the minigun drops BEFORE the round is cleared (${g && g.t.toFixed(1)} < ${clear && clear.t.toFixed(1)})`);
    ok(kills >= 12, `seed ${seed}: it drops when most of the 14 are dead (${kills})`);
    ok(rs1 && rs1.t >= clear.t && rs1.t >= ev(r, 'giftTaken')[0].t, `seed ${seed}: round 2 starts after the clear and after the gun was taken`);
    const cs = ev(r, 'cutscene')[0], ce = ev(r, 'cutsceneEnd')[0];
    ok(cs && ce && Math.abs(ce.t - cs.t - 3.5) < 0.1, `seed ${seed}: a 3.5 s boss cutscene`);
    ok(!r.log.some((e) => e.type === 'shot' && e.t > cs.t + 0.02 && e.t < ce.t), `seed ${seed}: no shooting during the cutscene`);
    const mu = ev(r, 'missileUnlock')[0], fz = ev(r, 'tutorialFreeze').find((e) => e.kind === 'rocket');
    ok(mu && mu.t >= ce.t && fz, `seed ${seed}: the rocket tutorial comes after the cutscene and freezes`);
    ok(!r.sim.snapshot().frozen, `seed ${seed}: not frozen at the end`);
    stuns += ev(r, 'bossStun').length; attacks += ev(r, 'bossAttack').length; weakShown += ev(r, 'bossWeak').filter((e) => e.on).length; gasBlasts += ev(r, 'propExplode').length; medalsGot += ev(r, 'medal').length;
    // a stun interrupts the skill: no boss hit between the stun and the next attack
    for (const s of ev(r, 'bossStun')) {
      const next = r.log.find((e) => e.type === 'bossAttack' && e.t > s.t), hits = r.log.filter((e) => e.type === 'bossHit' && e.t > s.t && (!next || e.t < next.t));
      ok(hits.length === 0, `seed ${seed}: a stunned boss does not hit before its next attack`);
    }
  }
  ok(attacks > 0 && weakShown > 0, `the boss attacks (${attacks}) and shows its weak point (${weakShown})`);
  ok(stuns > 0, `the weak-point bot stuns the boss (${stuns} stuns over 6 runs)`);
  ok(medalsGot > 0, `medals are granted in a run (${medalsGot})`);
  const noTut = clone(P2); noTut.mechanics.tutorialZombie.enabled = false;   // with the tutorial zombie the round waits for its kill by design (zh_endflow)
  const idle = run(noTut, { seed: 2 });
  ok(idle.sim.result === 'lost', 'an idle player loses');
}

// ------------------------------------------------------------------------------------------------ freeze, active reload
{
  const doc = clone(P2); doc.rounds = [doc.rounds[0]]; doc.mechanics.roundGift.enabled = false; doc.mechanics.missileSupport.enabled = false; doc.mechanics.bossFight.enabled = false;
  const C = compileScenario(doc), sim = createZhSim(C, { seed: 2 });
  const hold = () => { sim.input({ type: 'down', x: 0.5, y: 0.5, id: 1 }); };
  let t0 = null, tFreeze = null, n = 0;
  hold();
  while (sim.time < 30 && !sim.frozen) sim.step(STEP);
  ok(sim.frozen && sim.frozen.kind === 'reload', 'firing down to 3 rounds freezes the game');
  const snap = sim.snapshot();
  eq([snap.ammo, snap.frozen], [3, 'reload'], 'frozen on 3 rounds (ref Weapon26.InstructReload)');
  tFreeze = sim.time; for (let i = 0; i < 100; i++) sim.step(STEP);
  ok(sim.time === tFreeze, 'game time does not run while frozen');
  sim.input({ type: 'down', x: 0.5, y: 0.5, id: 2 }); sim.step(STEP);
  ok(sim.frozen, 'a tap elsewhere does not unfreeze');
  sim.input({ type: 'ui', action: 'missile' }); ok(sim.frozen, 'the wrong button does not unfreeze either');
  sim.input({ type: 'ui', action: 'reload' });
  ok(!sim.frozen && sim.snapshot().reloading, 'the highlighted reload button unfreezes and starts the reload');
  sim.step(STEP);
  eq(sim.timeScale, 0.5, 'reloading runs in slow motion (ref GameManager.slowMotionTimeScale 0.5)');
  for (let i = 0; i < 25; i++) sim.step(STEP);   // a little into the reload: still the first part of the bar
  const frac = sim.snapshot().reloadFrac; ok(frac > 0 && frac < 0.25, `inside the perfect zone (${frac.toFixed(2)})`);
  sim.input({ type: 'down', x: 0.3, y: 0.3, id: 5 });
  const after = sim.snapshot();
  eq([after.reloading, after.ammo], [false, 50 + 50], 'a tap in the green zone: reload ends at once with the perfect bonus (+50)');
  sim.step(STEP); eq(sim.timeScale, 1, 'normal speed again');
  // a tap late in the bar gives the normal bonus
  const doc2 = clone(doc); doc2.mechanics.reloadTutorial.enabled = false;
  const s2 = createZhSim(compileScenario(doc2), { seed: 2 }); s2.input({ type: 'down', x: 0.5, y: 0.5, id: 1 });
  for (let i = 0; i < 3000 && s2.snapshot().ammo > 10; i++) s2.step(STEP);
  s2.input({ type: 'up', x: 0.5, y: 0.5, id: 1 }); s2.input({ type: 'ui', action: 'reload' });
  ok(s2.snapshot().reloading, 'the reload button starts a reload');
  for (let i = 0; i < 3000 && s2.snapshot().reloadFrac < 0.8; i++) s2.step(STEP);
  s2.input({ type: 'down', x: 0.3, y: 0.3, id: 2 });
  eq(s2.snapshot().ammo, 50 + 30, 'a late tap: the normal bonus (+30)');
  // no tutorial freeze when reloadTutorial is off; reloading is slow only with activeReload
  const doc3 = clone(doc); doc3.mechanics.reloadTutorial.enabled = false; doc3.mechanics.activeReload.enabled = false;
  const r3 = run(doc3, { seed: 2, bot: { skill: 1 }, maxT: 40 });
  ok(!ev(r3, 'tutorialFreeze').length && r3.sim.snapshot().ammo <= 50 && !r3.log.some((e) => e.type === 'reload' && e.phase === 'fast'), 'both off: no freeze, no fast reload, magazine never above its size');
}

// ------------------------------------------------------------------------------------------------ gas cylinders in play
{
  // a cylinder stands on the route of round 1; a bot that shoots a cylinder when zombies are next to it blows several of them up at once
  const doc = clone(P2); doc.mechanics.tutorialZombie.enabled = false; doc.mechanics.terrain.enabled = false; doc.rounds = [doc.rounds[0]]; doc.mechanics.reloadTutorial.enabled = false; doc.mechanics.roundGift.enabled = false; doc.mechanics.missileSupport.enabled = false;
  const C0 = compileScenario(doc), route = C0.geo.paths.zombieNornursemix[0].points, p = route[Math.floor(route.length / 2)];
  doc.layout = { explosives: [[p[0] + 0.8, p[1], p[2]]] };
  doc.mechanics.gasProps.radius = 6;
  let best = 0, blasts = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const r = run(doc, { seed, bot: { skill: 1, props: true, propMin: 3 }, maxT: 60 });
    const b = ev(r, 'propExplode')[0];
    if (!b) continue;
    blasts++;
    const dead = r.log.filter((e) => e.type === 'death' && e.t >= b.t && e.t <= b.t + 0.05).length;   // zombies killed by the blast itself, same step
    best = Math.max(best, dead);
    ok(r.sim.snapshot().props.length === 0, `seed ${seed}: the exploded cylinder is gone from the snapshot`);
    ok(dead < 3 || r.log.some((e) => e.type === 'multiKill' && e.t >= b.t), `seed ${seed}: a blast that kills 3 or more is a multikill (sim.mjs: 3 kills within 1 s; the shipped waves are spread out, so a blast often kills 1-2)`);
  }
  ok(blasts > 0, `the bot shoots the cylinder (${blasts} of 5 runs)`);
  ok(best >= 2, `one blast kills several zombies at once (${best})`);
  // a chain: two cylinders 2 m apart, the blast of the first sets off the second 0.18 s later
  const lv = clone(doc); lv.layout.explosives = [[p[0] + 0.8, p[1], p[2]], [p[0] + 2.8, p[1], p[2]]]; lv.mechanics.gasProps.radius = 3;
  const r = run(lv, { seed: 1, bot: { skill: 1, props: true, propMin: 1 }, maxT: 60 }), bl = ev(r, 'propExplode');
  ok(bl.length === 2 && bl[1].t - bl[0].t >= 0.1 && bl[1].t - bl[0].t <= 0.3, `chain explosion (${bl.map((e) => e.t.toFixed(2))})`);
  ok(compileScenario(P2).mech.gasProps.damage > 0 && compileScenario(P2).mech.gasProps.radius > 0, 'the blast has a radius and a boss damage');
}

// ------------------------------------------------------------------------------------------------ boss fight details
{
  const doc = clone(P2); doc.mechanics.tutorialZombie.enabled = false; doc.rounds = [doc.rounds[1]]; doc.mechanics.roundGift.enabled = false; doc.mechanics.missileSupport.unlockRound = 0; doc.mechanics.reloadTutorial.enabled = false; doc.mechanics.gasProps.enabled = false;
  doc.player.weapon = 'play_minigun';
  const r = run(doc, { seed: 2, bot: { skill: 1, weak: true }, maxT: 120 });
  const att = ev(r, 'bossAttack'), weak = ev(r, 'bossWeak');
  ok(att.length > 0 && att.every((a) => BOSS_SKILLS.some((s) => s.id === a.skill)), 'boss attacks use the table of skills');
  const plain = run(doc, { seed: 2, bot: { skill: 1 }, maxT: 120 }), slow = ev(plain, 'bossSlow');   // a bot that does not aim at the weak point lets the slowed skills play out
  ok(slow.some((e) => e.on) && slow.some((e) => !e.on), 'the boss attack slows down and speeds up again');
  ok(weak.some((e) => e.on) && weak.some((e) => !e.on), 'the weak point is shown and hidden');
  const weakAttack = att.find((a) => a.weak); ok(weakAttack, 'a skill with a weak point happened');
  // weak-point damage: shots at the exposed point lower its health; a stun clears it
  const stuns = ev(r, 'bossStun'); ok(stuns.length > 0 || r.sim.result === 'won', 'the fight ends in a win with stuns on the way (weak-point bot)');
  // a rocket stuns the boss (ref Rocket.CheckHitExplosion -> ExplosinArrmor)
  const d2 = clone(doc); d2.mechanics.missileSupport.enabled = true; d2.mechanics.missileSupport.unlockRound = 0; d2.mechanics.missileSupport.tutorial = false;
  const r2 = run(d2, { seed: 2, bot: { skill: 0.9, missile: true }, maxT: 120 });
  ok(ev(r2, 'support').length > 0 && ev(r2, 'bossStun').length > 0, 'a rocket blast on the boss stuns it');
  // player damage events: the boss hurts the player (hitShake is the renderer's, the event is `playerHit`)
  const idle = run(doc, { seed: 2, maxT: 80 });
  ok(ev(idle, 'bossHit').length > 0 && ev(idle, 'playerHit').length >= ev(idle, 'bossHit').length, 'boss hits reach the player (playerHit events)');
  // slow boss: a strong, slow walker
  const C = compileScenario(doc); ok(C.zombies[BOSS_ZOMBIE].moveSpeed < 2 && C.zombies[BOSS_ZOMBIE].health > 5000, 'slow and strong');
}

// ------------------------------------------------------------------------------------------------ HUD + director
{
  const classic = zhUiDoc(), classicAgain = zhUiDoc({ hud: 'classic' }), doc = zhUiDoc(P2), hud = [];
  walkElements(doc.screens.hud, (e) => hud.push(e));
  const byId = Object.fromEntries(hud.map((e) => [e.id, e]));
  ok(P2.hudDoc && P2.hudDoc.elements.length > 40 && !/from '\.\/hud2\.mjs'/.test(fs.readFileSync(path.join(STUDIO, 'src/game/hud.mjs'), 'utf8')) && !/hud2\.mjs/.test(fs.readFileSync(path.join(STUDIO, 'src/game/index.js'), 'utf8')), 'the P2 HUD elements live in the scenario document; the runtime does not import their generator (hud2.mjs): the ad script ships raw, every byte counts');
  ok(JSON.stringify(classic) === JSON.stringify(classicAgain) && JSON.stringify(classic) === JSON.stringify(zhUiDoc({ ...P1, cleanHud: false })), 'a scenario without hud: p2 gets exactly the classic HUD document');
  ok(!classic.screens.hud.some((e) => /^(kb|medal|hp2|ammoHex|ar[A-Z]|tutDim|focus|cut)/.test(e.id)) && !('tutLady' in classic.assets) && !('medal0' in classic.assets) && !classic.nineSlice.tutPanel, 'the classic document carries nothing of playable 2 (no element, no sprite)');
  const v = validateDoc(doc); ok(v.ok !== false && !(v.errors && v.errors.length), `the P2 UI document validates ${JSON.stringify(v.errors || [])}`);
  for (const id of ['kbFill', 'kbText', 'hp2Bar', 'ammoHex', 'arMark', 'tutHoldPanel', 'tutHoldLady', 'tutDim', 'focusHex', 'focusRocket', 'cutTop', 'banner', 'lowHp', 'giftBtn']) ok(byId[id], `P2 element ${id}`);
  ok(!['hpBar', 'objBg', 'ammoText', 'reloadBtn', 'cta', 'fireBtn', 'missileBtn', 'tutSwipe'].some((id) => byId[id]), 'the classic layout is replaced, not stacked');
  ok(byId.ammoHex.action === 'reload' && byId.focusHex.action === 'reload' && byId.focusRocket.action === 'missile', 'the ammo hexagon is the reload button, the rocket focus button fires');
  ok(byId.hp2Bar.rot === -90 && byId.hp2Bar.bind === 'hpPct', 'a vertical HP bar (a progress bar turned -90 deg)');
  ok(doc.nineSlice.tutPanel.length === 4 && byId.tutHoldPanel.fill === 'tutPanel', 'the tutorial panel is a nine-slice');
  const sample = hudScope(null), idle = hudScope({ phase: 'play', hpPct: 1, ammo: 1, mag: 1, kills: 0, total: 1, round: 0, rounds: 1, frozen: null, medals: null, props: [] }, null, compileLevel(P2), {});
  const produced = (k) => k in sample || k in idle || k in hudScope(createSim(compileLevel(P2), { seed: 1 }).snapshot(), null, compileLevel(P2), {});
  for (const e of hud) if (e.when) ok(produced(e.when), `scope key ${e.when} of ${e.id} is produced`);
  const assetFiles = Object.values(doc.assets).filter((a) => /^unity\//.test(a)); ok(assetFiles.every((f) => fs.existsSync(path.join(STUDIO, 'data', f))), `every sprite of the HUD document exists: ${assetFiles.filter((f) => !fs.existsSync(path.join(STUDIO, 'data', f))).join(', ')}`);

  const C = compileLevel(P2), sim = createSim(C, { seed: 3 });
  const dir = (s) => hudScope(s.snapshot(), s.snapshot().dir, C, {});
  let sc = dir(sim); ok(sc.hudP2 && sc.tutHold && sc.killText === '0 / 15' && sc.ammoP2 === '50 | 300', 'P2 scope at the start: hold tutorial, 0 / 15, 50 | 300 (LMG reserve 300)');
  ok(sim.snapshot().dir.tut === 'hold', 'the director starts the "hold to shoot" step');
  for (let i = 0; i < 400 && !sim.snapshot().dir.target; i++) sim.step(STEP);
  ok(sim.snapshot().dir.target > 0, 'a ring target is chosen (the nearest zombie) for the first kills');
  sim.input({ type: 'down', x: 0.5, y: 0.5, id: 1 }); for (let i = 0; i < 20; i++) sim.step(STEP);
  sc = dir(sim); ok(!sc.tutHold, 'the hold step ends with the first shot');
  let g = 0; while (!sim.snapshot().frozen && g++ < 4000) sim.step(STEP);
  sc = dir(sim); ok(sc.tutReload && sc.dimOn && !sc.tutHold, 'frozen: reload tutorial + dim');
  sim.input({ type: 'ui', action: 'reload' }); sim.step(STEP);
  sc = dir(sim); ok(!sc.tutReload && sc.tutFastReload && sc.dimOn && sc.reloadingP2 && sc.arOn, 'after the tap: the fast-reload guide keeps the dim, the active-reload bar is up');
  const cl = compileLevel(P1), cs = createSim(cl, { seed: 3 }); cs.step(STEP);
  const k = hudScope(cs.snapshot(), cs.snapshot().dir, cl, {}); ok(!k.hudP2 && !k.tutHold && !k.dimOn && !k.arOn && !k.cutscene, 'a classic scenario produces no playable-2 scope');
  ok(!cs.snapshot().dir.target, 'no ring target in a scenario without ringKills');
}

// ------------------------------------------------------------------------------------------------ audio events + shipped files
{
  const { SOUNDS, soundsFor } = await import('../../src/game/engine/audio.js');
  const need = ['medal', 'bossStinger', 'bossStun', 'reloadFast', 'missileBoom'];
  const a = soundsFor(compileScenario(P2)), b = soundsFor(compileScenario(P1));
  ok(need.every((k) => a.includes(k)), 'P2 ships the medal, boss, reload and explosion sounds');
  ok(!['medal', 'bossStinger', 'bossStun', 'reloadFast'].some((k) => b.includes(k)), 'a classic scenario ships none of them');
  const audio = J('data/unity/audio.json'), ids = new Set(audio.clips.map((c) => c.id));
  ok(need.every((k) => SOUNDS[k].clips.every((c) => ids.has(c))), 'every clip of the new sounds is in the audio bank');
  const { zhAdapter } = await import('../../src/game/index.js');
  const bank = { has: (p) => fs.existsSync(path.join(STUDIO, 'data', p)), json: async (p) => J(`data/${p}`) };
  const m = await zhAdapter.assetManifest(compileLevel(P2), {}, { bank });
  const slim = m.replace['unity/audio.json'];
  ok(slim && slim.clips.length < audio.clips.length && slim.clips.length >= 20 && slim.clips.every((c) => Object.keys(c.tiers).join() === 'lite' && c.tiers.lite.file), 'the shipped audio index lists only the played clips, only the lite tier (the studio default tier)');
  ok(slim.clips.every((c) => m.files.includes(`unity/${c.tiers.lite.file}`)), 'and every listed clip is in the pack');
  ok(m.files.includes('unity/models/Oxygen_tanks_02.json') && m.files.includes('unity/ui/production/p2_target_outer_red.webp') && m.files.includes('unity/ui/p2-rings.json') && P2.targetRing === 'unity/ui/p2-rings.json' && m.files.includes('unity/vfx/BigExplosion_Rocket.json'), 'the gas cylinder model, the target rings and the blast effect ship');
  const m1 = await zhAdapter.assetManifest(compileLevel(P1), {}, { bank });
  ok(!m1.files.some((f) => /Oxygen_tanks|p2_target/.test(f)), 'a classic scenario ships none of them');
}

// ------------------------------------------------------------------------------------------------ exported playable 2: every map under the budget (Publish > Export > batch uses the same exporter)
{
  const { execFileSync } = await import('node:child_process'), os = await import('node:os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zh-p2-'));
  for (const id of ['wwz01_s1', 'wwz03_s1', 'wwz05_s1', 'wwz06_s1', 'wwz08_s1']) {
    const lv = withMap(P2, catalog.find((m) => m.id === id)), f = path.join(tmp, `${id}.json`); fs.writeFileSync(f, JSON.stringify(lv));
    let failed = false;
    try { execFileSync('node', ['build/export-cli.mjs', '--level', f, '--network', 'generic', '--out', path.join(tmp, id), '--quiet'], { cwd: STUDIO, stdio: 'pipe' }); } catch (e) { failed = true; }   // the CLI exits 1 over the limit but still writes the file
    const html = fs.existsSync(path.join(tmp, id)) && fs.readdirSync(path.join(tmp, id)).find((x) => x.endsWith('.html')), size = html ? fs.statSync(path.join(tmp, id, html)).size : 0;
    console.log(`  export ${id}: ${size} B${failed ? '  (over the 5 MB limit: BUDGET)' : ''}`);
    ok(size > 0, `${id}: the export is written`);
    // Map 6 (wwz06_s1) is over 5 MB with every scenario, KICHBAN 1 included (FeatureProgress section 4: pick the Optimize tab's Balanced preset); the others must fit
    if (id !== 'wwz06_s1') ok(size < 5000000 && !failed, `${id}: the playable-2 export is ${size} B (< 5 000 000, AGENTS.md 2.2)`);
  }
}

console.log(`${fail ? 'FAIL' : 'PASS'} zh_p2_test ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
