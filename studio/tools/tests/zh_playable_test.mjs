// KICHBAN.md playable (WWZ/_Game/Playable): five maps share one script. Round 1 -> a gun drops -> round 2 with bosses and a limited rocket support.
//   node tools/tests/zh_playable_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScenario, registerMap, withMap, STEP, PLAYABLE_WEAPONS } from '../../src/game/sim/scenario.mjs';
import { createZhSim } from '../../src/game/sim/sim.mjs';
import { createDirector } from '../../src/game/director.mjs';
import { FPS_VIEW_DEFAULT } from '../../src/game/engine/fps-views.mjs';
import { vfxFor, unityFilesFor } from '../../src/game/engine/provider.js';
import { findElement } from '../../src/shared/ui/doc.mjs';
import { HUD_ASSETS, zhUiDoc } from '../../src/game/hud.mjs';
import { SOUNDS, SHOT_SOUND, NO_BARREL } from '../../src/game/engine/audio.js';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const J = (p) => JSON.parse(fs.readFileSync(path.join(STUDIO, p), 'utf8'));
for (const f of fs.readdirSync(path.join(STUDIO, 'data/gameplay/maps'))) if (/^wwz\d+_s\d+\.json$/.test(f)) registerMap(f.replace(/\.json$/, ''), J(`data/gameplay/maps/${f}`));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

function play(doc, opts = {}) {
  const { seed = 5, bot, maxT = 150, onStep } = opts;
  const C = compileScenario(doc), sim = createZhSim(C, { seed }), dir = createDirector(C.presentation || { tutorial: doc.tutorial, fx: doc.fx, objective: doc.objective });
  if (bot) sim.setBot(bot);
  const log = [], tuts = [];
  const swipe = !(opts && opts.noSwipe);
  while (!sim.done && sim.time < maxT) { if (swipe && sim.time > 0.4 && sim.time < 0.45) { sim.input({ type: 'down', x: 0.5, y: 0.5, id: 1 }); sim.input({ type: 'move', x: 0.52, y: 0.5, id: 1 }); sim.input({ type: 'up', x: 0.52, y: 0.5, id: 1 }); } onStep && onStep(sim); sim.step(STEP); dir.update(sim, STEP); if (dir.tut && tuts[tuts.length - 1] !== dir.tut) tuts.push(dir.tut); log.push(...sim.drainEvents()); }
  return { sim, C, log, dir, tuts };
}
const ev = (r, t) => r.log.filter((e) => e.type === t);

// the shipped sample is ONE KICHBAN level (data/levels/2.json); the other four maps are the same script switched with withMap, as the batch export does (batch.js)
const sample = J('data/levels/2.json'), catalog = J('data/gameplay/maps/catalog.json');
const levels = ['wwz01_s1', 'wwz03_s1', 'wwz05_s1', 'wwz06_s1', 'wwz08_s1'].map((id) => withMap(sample, catalog.find((m) => m.id === id)));
ok(sample.map === 'wwz01_s1' && fs.readdirSync(path.join(STUDIO, 'data/levels')).filter((f) => /^\d+\.json$/.test(f)).length === 3, 'three shipped levels: 1 = PLA original, 2 = the KICHBAN sample, 3 = KICHBAN 2 (ADR 0013)');
ok(new Set(levels.map((l) => l.map)).size === 5, `five different maps: ${levels.map((l) => l.map).join(', ')}`);
const strip = (l) => JSON.stringify({ ...l, map: 0, camera: 0 });
ok(levels.every((l) => strip(l) === strip(sample)), 'one shared script: switching the map changes only the map and the camera FOV');
for (const l of levels) {
  const C = compileScenario(l);
  ok(!C.geo.placeholder, `${l.map}: real map geometry (not the placeholder lanes)`);
  ok(C.player.weapon === 'play_carbine' && C.player.control === 'button' && C.turnEnd === 2, `${l.map}: carbine, swipe + FIRE button, 2 rounds`);
  ok(C.weapons.play_carbine.damage === 30 && C.weapons.play_carbine.mag === 30 && C.weapons.play_carbine.reloadTime === 2.5 && C.weapons.play_carbine.fireRate === 0.15 && C.weapons.play_carbine.reserve === 180, `${l.map}: carbine 30 dmg / 30 rounds / 0.15 s / 2.5 s reload / 180 reserve`);
}
const PW = PLAYABLE_WEAPONS;   // Playable/Zombie_Weapon_Value.md (2026-12-03)
ok(PW.play_minigun.damage === 30 && PW.play_minigun.bulletCount === 100 && PW.play_minigun.FireRate === 0.08 && PW.play_minigun.reloadTime === 2.5 && PW.play_minigun.reserve === null, 'minigun 30 dmg / 100 / 0.08 s / 2.5 s / infinite reserve');
ok(PW.play_lmg.damage === 20 && PW.play_lmg.bulletCount === 50 && PW.play_lmg.FireRate === 0.11 && PW.play_lmg.reloadTime === 3 && PW.play_lmg.reserve === 300, 'LMG 20 dmg / 50 / 0.11 s / 3 s / 300 reserve');

// the full script, a bot that also taps the rocket button
const L = levels[0];
const r = play(L, { bot: { skill: 1, weak: true, missile: true } });
const bank = { has: (p) => fs.existsSync(path.join(STUDIO, 'data', p)), json: (p) => J(`data/${p}`) };
const rocketFile = 'unity/vfx/BigExplosion_Rocket.json';
const rocket = await bank.json(rocketFile);
const rocketFiles = await unityFilesFor(bank, r.C.map, 'ad', [], vfxFor(r.C));
const rocketTexture = Object.values(rocket.textures)[0].tiers.lite.file;
ok(rocket.source.project === 'PLA' && rocket.source.guid === 'ddf5b48ba1da5964eb1420d449f4492a' &&
  rocketFiles.includes(rocketFile) && rocketFiles.includes(`unity/${rocketTexture}`), 'rocket scenarios pack the referenced PLA explosion prefab and its particle texture');
ok(SOUNDS[SHOT_SOUND.play_carbine].clips[0] === 'SN_SCAR_FIRE-58a42f' && SOUNDS[SHOT_SOUND.play_lmg].clips[0] === 'weapon_M249_new-0bde0f' && SOUNDS[SHOT_SOUND.play_minigun].clips[0] === 'Firing_loop_w50_Userper-669afa', 'assault rifle = SN_SCAR, LMG and minigun keep their shots');
ok(NO_BARREL.has('play_carbine') && NO_BARREL.has('play_lmg') && !NO_BARREL.has('play_minigun') && !NO_BARREL.has('w50'), 'the minigun barrel whirr is silent for the starting guns only');
const noRockets = structuredClone(L); noRockets.mechanics.missileSupport.enabled = false;
ok(!vfxFor(compileScenario(noRockets)).includes(rocket.id), 'scenarios with rockets disabled omit the explosion');
const hand = findElement(zhUiDoc(), 'tutHand').el;
ok(hand.fill === 'pointingHand' && bank.has(HUD_ASSETS[hand.fill]) && bank.has(HUD_ASSETS.hand), 'tutorial uses the supplied pointing hand while saved documents can load the old sprite');
for (const [id, first] of [['powerup_reward_hitable', 'VFX_Sparks'], ['Powerup_Lazer', 'VFX_Harvest_Old'], ['Powerup_MachineGun', 'VFX_Sparks']]) {
  const fx = await bank.json(`unity/vfx/${id}.json`);
  ok(fx.source.path === `Assets/Resources/RewardPrefab/${id}.prefab` &&
    fx.systems.length === 4 && fx.systems.every((s) => !s.looping) &&
    fx.systems.find((s) => s.name === first).triggerDelay === undefined &&
    fx.systems.some((s) => s.triggerDelay === 0.2), `${id}: convert the two PowerUpDisplay collection particle subtrees in order`);
}
ok(vfxFor(r.C).includes('powerup_reward_hitable') && vfxFor(r.C).includes('Powerup_MachineGun') &&
  !vfxFor(r.C).includes('Powerup_Lazer'), 'export includes only pickup effects used in the scenario (the gift is the minigun pickup, not the laser)');
const pickup = await bank.json('unity/vfx/powerup_reward_hitable.json');
const sparkMaterial = Object.values(pickup.materials).find((m) => m.name === 'PS_Add_Default');
const defaultParticle = pickup.textures[sparkMaterial.textures._MainTex.tex];
ok(defaultParticle.fileID === '10300' && rocketFiles.includes(`unity/${defaultParticle.tiers.lite.file}`),
  'pickup sparks pack the sourced Unity built-in Default-Particle texture');
const giftCollect = ev(r, 'rewardCollect').find((e) => e.reward === 'Powerup_MachineGun');
const giftApply = ev(r, 'rewardApply').find((e) => e.id === giftCollect?.id);
ok(giftCollect?.pos.length === 3 && giftApply && Math.abs(giftApply.t - giftCollect.t - 0.2) <= STEP &&
  SOUNDS.rewardCollect.clips[0] === 'AirDrop_1-f41055', 'gift uses its PLA collection sound (AirDrop for the minigun pickup) when applied, 0.2 s after pickup');
ok(r.sim.result === 'won', `bot wins (${r.sim.result} at ${r.sim.time.toFixed(1)} s)`);
const clear = ev(r, 'roundClear')[0], drop = ev(r, 'giftDrop')[0], taken = ev(r, 'giftTaken')[0], start2 = ev(r, 'roundStart')[1], unlock = ev(r, 'missileUnlock')[0];
ok(clear && drop && taken && start2 && unlock, 'events: roundClear, giftDrop, giftTaken, roundStart(2), missileUnlock');
ok(drop.seq > clear.seq && taken.seq > drop.seq && start2.seq > taken.seq, 'order: round 1 clear -> gun drops -> gun taken -> round 2 starts');
ok(taken.weapon === 'play_minigun', 'the gun that drops is the minigun');
ok(ev(r, 'weapon').map((e) => e.id).join() === 'play_carbine,play_minigun', `weapon switches carbine -> minigun (${ev(r, 'weapon').map((e) => e.id)})`);
ok(unlock.seq > start2.seq, 'the rocket unlocks when round 2 starts');
const rockets = ev(r, 'support').filter((e) => e.kind === 'missile');
ok(rockets.length === 2 && rockets.every((e) => e.t > start2.t), `exactly 2 rockets, none before round 2 (${rockets.length})`);
ok(r.tuts.join() === 'swipe,rocket', `tutorial: swipe hand first, rocket guide when it unlocks (${r.tuts})`);

// a third press after both rockets: GET MORE, no rocket
const fast = structuredClone(L); fast.mechanics.missileSupport.cooldown = 1;   // short cooldown: the test presses the button every 0.5 s
const r2 = play(fast, { bot: { skill: 0.3 }, maxT: 150, onStep(sim) { const s = sim.snapshot(); if (s.round === 1 && s.time % 0.5 < 0.02) { sim.input({ type: 'ui', action: 'missile' }); } } });
const used = ev(r2, 'support').filter((e) => e.kind === 'missile').length;
ok(used === 2, `only 2 rockets exist (${used})`);
ok(ev(r2, 'getMore').length >= 1, 'pressing again with none left emits getMore (the HUD button is a store button then)');
let moreSeen = false;
play(L, { bot: { skill: 1, weak: true, missile: true }, onStep(sim) { if (sim.snapshot().missileMore) moreSeen = true; } });
ok(moreSeen, 'snapshot.missileMore turns on after the second rocket has landed');

// before the unlock the button does nothing
const early = play(L, { bot: { skill: 1 }, maxT: 5, onStep(sim) { sim.input({ type: 'ui', action: 'missile' }); } });
ok(!ev(early, 'support').length, 'round 1: a rocket press does nothing');

// nobody shoots the gift: it is taken after `timeout`, the game goes on
const idleGift = play(L, { bot: { skill: 1, rewards: false } });
const g1 = ev(idleGift, 'giftDrop')[0], g2 = ev(idleGift, 'giftTaken')[0];
ok(g1 && g2 && g2.t - g1.t <= 6.6 && g2.t - g1.t >= 5.9, `an ignored gift is taken after 6 s (${g1 && g2 ? (g2.t - g1.t).toFixed(2) : 'never'})`);

// idle player loses (lose end card), deterministic
const idle = play(L, { maxT: 400 });
ok(idle.sim.result === 'lost', `idle player loses (${idle.sim.result})`);
ok(play(L, { seed: 9, bot: { skill: 1, missile: true } }).sim.digest() === play(L, { seed: 9, bot: { skill: 1, missile: true } }).sim.digest(), 'same seed -> same digest');

// a scenario without the new switches is untouched: roundGift off, rockets unlimited
const base = structuredClone(L); base.mechanics.roundGift.enabled = false; Object.assign(base.mechanics.missileSupport, { count: null, unlockRound: 0 });
const rb = play(base, { bot: { skill: 1, weak: true, missile: true } });
ok(!ev(rb, 'giftDrop').length && ev(rb, 'support').filter((e) => e.kind === 'missile').length > 2, 'switches off: no gift, unlimited rockets');

// gun pose: the studio's constant equals the model json, a scenario override reaches the compiled level
for (const [id, v] of Object.entries(FPS_VIEW_DEFAULT)) { const j = J(`data/unity/models/${id}.json`).view; ok(JSON.stringify([j.pos, j.eulerDeg, j.scale]) === JSON.stringify([v.pos, v.eulerDeg, v.scale]), `${id}: fps-views.mjs equals the model json view`); }
const wv = structuredClone(L); wv.weaponView = { play_carbine: { pos: [0, -0.1, 0.4] } };
ok(JSON.stringify(compileScenario(wv).weaponView.play_carbine.pos) === '[0,-0.1,0.4]' && Object.keys(compileScenario(L).weaponView).length === 0, 'level.weaponView reaches the compiled level (empty by default)');

console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
