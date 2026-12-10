import { effectValue, lowHealthActive } from '../effects.mjs';
import { changeGun } from '../sim/scenario.mjs';
// Game audio: sim events -> the Unity clips the same component plays in PLA (data/unity/audio.json `usedBy`), WebAudio, unlocked on the first gesture.
// Rate limit: `rate` = most plays per second of a sound (1 / rate = the shortest gap between two plays; `group` = sounds that share one gap), so a multi-kill does not stack the same voice 5 times in a second (task4; Effects tab: maxPerSecond, 0 = unlimited).
// Volumes: settings.audio { bgm, masterVolume, bgmVolume, sfxVolume, sfx: { <id>: 0..1 } } (Properties > Audio); WeaponController.volume 0.4 for W50 shots.
const C = (id) => id;   // clip ids of data/unity/audio.json
export const SOUNDS = {
  bgm: { clips: [C('Background_BH1-064124')], loop: true, vol: 0.5, music: true, src: 'AudioEndGame.gameThemeClip' },
  shot: { clips: [C('Firing_loop_w50_Userper-669afa')], vol: 0.4, src: 'WeaponInfo.audioClip (Weapon50/87), WeaponController.volume 0.4' },
  // KICHBAN.md ("hear the gunfire loud and clear"): the first-person packs are louder than PLA's 0.4. Clips: the player weapon library (WWZ _Game/Sound/Weapon/FP/Shot), see pipeline/unity/convert-audio-extra.mjs
  // 2026-12-10 (user): gun shots drowned the other sounds. Round 1: vol 0.85 -> 0.55. Round 2: vol 0.38, rate limit 5 / 6 / 6 per second (carbine / LMG / minigun), barrel spin 0.4 -> 0.2,
  // and the rocket / explosion sounds below raised (explode 0.5 -> 0.75, missile 0.7 -> 0.95, missileFlight 0.5 -> 0.75). WeaponInfo `shot` above stays 0.4.
  shotCarbine: { clips: [C('SN_SCAR_FIRE-58a42f')], vol: 0.38, rate: 5, src: 'KICHBAN: assault rifle shot (WWZ Weapon/FP/Shot/SN_SCAR_FIRE; no WeaponInfo asset for the pack)' },
  shotLmg: { clips: [C('weapon_M249_new-0bde0f')], vol: 0.38, rate: 6, src: 'KICHBAN: LMG shot (WWZ Weapon/FP/Shot/weapon_M249_new)' },
  shotMinigun: { clips: [C('Firing_loop_w50_Userper-669afa')], vol: 0.38, rate: 6, src: 'PLA Weapon50 firing clip, louder than WeaponController.volume 0.4 (KICHBAN)' },
  spinOn: { clips: [C('MiniGunStart-06e4ee')], vol: 0.2, rate: 2, src: 'WeaponInfo.AudioStartBarrel' },
  spinOff: { clips: [C('MinigunEnd-140e68')], vol: 0.2, rate: 2, src: 'WeaponInfo.AudioEndBarrel' },
  scarOut: { clips: [C('SN_SCAR_CLIPOUT-fb1f45')], vol: 0.8 },
  scarIn: { clips: [C('SN_SCAR_CLIPIN-10b74a')], vol: 0.8 },
  scarReload: { clips: [C('SN_SCAR_RELOAD-416733')], vol: 0.8 },
  reloadIn: { clips: [C('Clip_in_reload_w_50_user-93c690')], vol: 0.8, src: 'WeaponInfo.AudioReloadIn' },
  reloadOut: { clips: [C('Close_reload_w_50_user-c6d6b9')], vol: 0.8, src: 'WeaponInfo.AudioReloadOut' },
  rewardHit: { clips: [C('Vehicle-Hit-1-6ee388'), C('Vehicle-Hit-2-3a87f2'), C('Vehicle-Hit-3-7a2610')], vol: 0.5, rate: 6, src: 'AudioManager.AttackSounds' },
  rewardSpawn: { clips: [C('KilledOccultBoss-5e4b2f')], vol: 1, rate: 4, src: 'PowerUpDisplay.Start: audioClips[0] (every pickup prefab: KilledOccultBoss)' },
  rewardCollect: { clips: [C('AirDrop_1-f41055'), C('SFX_PopupPowerUP-89be2c')], vol: 1, rate: 4, src: 'PowerUpDisplay collect coroutine, 0.2 s after the hit: audioClips[1] (AirDrop 1; Powerup_Lazer: SFX_PopupPowerUP)' },
  zombieAttack: { clips: [C('zom_attack-d003c0'), C('zom_dead_woman2-24212d')], vol: 0.7, rate: 2, src: 'botZomNorsuitAttackState.listSoundAttack' },
  // death voices (task4): PLA botZomNorsuitDeadState.listSounDead + the WWZ ZombieAudio component AudioDefines[Die] of the female / male prefabs (convert-audio-extra.mjs)
  zombieDeath: { clips: [C('zombie_woman_die-8dc904'), C('zombie_woman_die2-7115a4'), C('zom_dead_woman2-24212d')], vol: 0.5, rate: 2, group: 'deathVoice', src: 'WWZ Full_Zom_Nurse / Nurse_Mix / Zom_Bikini AudioDefines Die (zombie_woman_die, zombie_woman_die2) + PLA botZomNorsuitDeadState.listSounDead' },
  zombieDeathMan: { clips: [C('zombie_normal_die-910989'), C('zombie_normal_die2-20f491'), C('zom_dead_man2-07fa8e')], vol: 0.5, rate: 2, group: 'deathVoice', src: 'WWZ Full_Zom_Police / Zom_Screamer AudioDefines Die (zombie_normal_die 1–2) + zom_dead_man2' },
  dogDeath: { clips: [C('ZomDog_DieByGun-ed228f')], vol: 0.6, rate: 2, group: 'deathVoice', src: 'WWZ M_Zom_Dog ZomDog_DieByGun' },
  headBurst: { clips: [C('zom_head_explosion-97f072')], vol: 0.5, rate: 2, src: 'WWZ DismemberParts.SfxDismember (zom_head_explosion): a normal zombie killed by a weak-point hit' },
  explode: { clips: [C('Tanker_WeaknessExplode-79077c')], vol: 0.75, rate: 3, src: 'BomberExplotion AudioSource' },
  weakBurst: { clips: [C('Tanker_WeaknessExplode-79077c')], vol: 0.9, rate: 3, src: 'WeaknessExplosionController.explosionSound (bighand)' },
  missile: { clips: [C('At4_Explosion-4a4be0')], vol: 0.95, rate: 3, src: 'BigExplosion_Rocket AudioSource' },
  missileFlight: { clips: [C('S_SW_Rocket__fly-c34267')], vol: 0.75, src: 'PLA Rocket prefab flight' },
  missileBoom: { clips: [C('M320_Explosion_1-a7d626')], vol: 1, rate: 3, src: 'Rocket.Explosion -> RocketController.PlayAudioExplosion (explosionAudio, Map6_Zombie)' },
  bighandDeath: { clips: [C('zom_dead_man1-5414d0')], vol: 0.1, rate: 2, group: 'deathVoice', src: 'BotBigHandDeadExplosion: listSounDead[0], volume 0.1 (weak point broken); the plain dead state plays nothing' },
  multiKill: { clips: [C('multikill-3d0dfc'), C('megakill-73e851'), C('Monsters_kill-974dcf')], vol: 0.9, rate: 0.8, src: 'MedalsUI._medalAudioClips (scene_wwz02_section1: 3 clips; medals 3 / 4 throw in Unity and play nothing)' },
  // playable 2 (ADR 0013): three shared medal sounds, the boss cutscene / stun, the perfect reload
  medal: { clips: [C('multikill-3d0dfc'), C('megakill-73e851'), C('Monsters_kill-974dcf')], vol: 0.9, rate: 1.5, src: 'PLA MedalsUI._medalAudioClips (the upper medal tiers reuse Monsters_kill)' },
  lowHealth: { clips: [C('you_got-6efaa3')], vol: 0.6, enabled: false },
  bossStinger: { clips: [C('BossComingAlert_01-284332')], vol: 0.72, src: 'WWZ Sound_BH BossComingAlert_01 (the reference plays its own cutscene sounds, not in PLA / WWZ)' },
  slam: { clips: [C('Tanker_rock_light-05da8a')], vol: 0.5, rate: 2 },
  bodyDrop: { clips: [C('zom_body_drop-1a7237')], vol: 0.6, rate: 3 },
  ogreRoar: { clips: [C('Tanker_Roar-6f4bc5')], vol: 0.8 },
  ogreStep: { clips: [C('Tanker_Footstep1-425744')], vol: 0.28, rate: 3, src: 'AnimEventBossOgre.soundOnStep[0]' },
  ogreBlast: { clips: [C('HitHouse_3_baseraid-d224e8')], vol: 0.58, rate: 3, src: 'ExplosionOgreOptimize AudioSource' },
  ogreBlob: { clips: [C('Tanker_WeaknessExplode-79077c')], vol: 0.42, rate: 4, src: 'PLA BloodBlobBullet impact AudioSource' },
  bossStun: { clips: [C('Tanker_Pain1-cc22d3')], vol: 1, src: 'PLA Zom_Crasher Tanker_Pain1 (stun cry stand-in)' },
  reloadFast: { clips: [C('you_got-6efaa3')], vol: 0.8, src: 'WWZ UI chime (the reference _reloadFastAudio is in neither project: stand-in)' },
  win: { clips: [C('Victory-c60c91')], vol: 1, src: 'ScreenImpactEffect.audioClips[2] on isWinGame (AudioSource volume 1)' },
  lose: { clips: [C('Glass_break-c61cba')], vol: 1, src: 'ScreenImpactEffect.ImpactEffect: audioClips[0] at once' },
  gameOver: { clips: [C('Game_Over_s-9a6838')], vol: 1, src: 'ScreenImpactEffect.ImpactEffect: audioClips[1] after 5 x 0.02 s + delayTime 0.75 s' },
  endWin: { clips: [C('1_2.End_Win-c84e2a')], loop: true, vol: 0.75, music: true, src: 'AudioEndGame.endGameClip on the music AudioSource (volume 0.75, loop)' },
  endLose: { clips: [C('1_3.End_Loss-2fa016')], loop: true, vol: 0.75, music: true, src: 'AudioEndGame.gameOverClip on the music AudioSource (volume 0.75, loop)' },
};
export const SOUND_CLIPS = [...new Set(Object.values(SOUNDS).flatMap((s) => s.clips))];
export function studioAudioCatalog(meta) {
  return { ...meta, clips: meta.clips.filter(({ id }) => SOUND_CLIPS.includes(id)) };
}
export function soundClips(key, overrides) {
  const clip = overrides?.[key]?.clip;
  return SOUND_CLIPS.includes(clip) ? [clip] : SOUNDS[key].clips;
}
/** most plays per second of a sound: the scenario's `maxPerSecond` (Effects tab), else the default `rate`; 0 = unlimited */
export const soundRate = (key, overrides) => effectValue(overrides?.[key]?.maxPerSecond, SOUNDS[key]?.rate ?? 0, 0, 30);
/** the rate gate: allow(id, rate, now) is true when the last play of `id` was at least 1 / rate seconds ago (and records this one); rate <= 0 = unlimited */
export function createRateGate() {
  const last = new Map();
  return {
    allow(id, rate, now) {
      if (!(rate > 0)) return true;
      if (now - (last.get(id) ?? -Infinity) < 1 / rate) return false;
      last.set(id, now); return true;
    },
    clear() { last.clear(); },
  };
}
export const soundAssets = (keys, overrides) => [...new Set(keys.flatMap((key) => soundClips(key, overrides)))];

/** which death voice a zombie plays (WWZ prefab AudioDefines Die): women / men / dogs; bombers, Big Hand and bosses have their own sounds */
export const FEMALE_ZOMBIE = /nurse|bikini|woman/;
export function deathSound(zombie) {
  if (/dog/.test(zombie)) return 'dogDeath';
  if (!/^bot_zombie_nor_/.test(zombie)) return null;
  return FEMALE_ZOMBIE.test(zombie) ? 'zombieDeath' : 'zombieDeathMan';
}

/** which SOUNDS key a weapon's shots play (PLA guns: the one WeaponInfo clip) */
/** guns without a rotating barrel: the barrel start / end clips (the minigun's) are not played for them (user, 2026-12-03: the starting gun must not whirr) */
export const NO_BARREL = new Set(['play_carbine', 'play_lmg']);
export const SHOT_SOUND = { w50: 'shot', w87: 'shot', w114: 'shot', w26: 'shot', play_carbine: 'shotCarbine', play_lmg: 'shotLmg', play_minigun: 'shotMinigun' };
export const AUDIO_EVENTS = Object.keys(SOUNDS).map((id) => ({ id, label: id }));
const TIER = { ad: 'ad', production: 'production', lite: 'lite' };   // ad: MP3 mono 64 kbps = luna.json sound rule of the shipped PLA ad

/** sound keys a compiled scenario can trigger (null C = every sound: the studio) */
export function soundsFor(C) {
  if (!C) return Object.keys(SOUNDS);
  const z = Object.values(C.zombies), skip = new Set();
  if (C.presentation?.effects?.sounds?.lowHealth?.enabled !== true) skip.add('lowHealth');
  if (!C.mech.terrain.enabled || !C.zombies.bot_zom_bighand) skip.add('slam');
  if (!C.mech.terrain.enabled || !C.zombies.bot_zombie_nor_bikini_Fall) skip.add('bodyDrop');
  if (!C.zombies.boss_zom_ogre_optimize?.boss) { skip.add('ogreRoar'); skip.add('ogreStep'); skip.add('ogreBlast'); skip.add('ogreBlob'); }
  if (!z.some((q) => q.behaviour === 'suicide')) skip.add('explode');
  if (!z.some((q) => q.weakness)) { skip.add('weakBurst'); skip.add('bighandDeath'); }
  const voices = new Set(z.map((q) => deathSound(q.key)));
  if (!z.some((q) => /^bot_zombie_nor_/.test(q.key))) { skip.add('zombieAttack'); skip.add('headBurst'); }
  for (const k of ['zombieDeath', 'zombieDeathMan', 'dogDeath']) if (!voices.has(k)) skip.add(k);
  if (!Object.keys(C.rewards).length) { skip.add('rewardSpawn'); skip.add('rewardCollect'); }
  const guns = new Set([C.player.weapon, ...(C.mech.roundGift && C.mech.roundGift.enabled ? [C.mech.roundGift.weapon] : []), ...(C.mech.softLose && C.mech.softLose.enabled ? [C.mech.softLose.gift] : []), ...Object.values(C.rewards).filter((r) => r.type === 'ChangeMachineGun').map((r) => changeGun(r.key))]);
  if (![...guns].some((g) => SHOT_SOUND[g] === 'shot')) skip.add('shot');   // PLA weapons only
  for (const k of ['shotCarbine', 'shotLmg', 'shotMinigun']) if (![...guns].some((g) => SHOT_SOUND[g] === k)) skip.add(k);
  if (!guns.has('play_carbine')) for (const k of ['scarOut', 'scarIn', 'scarReload']) skip.add(k);
  if (guns.size === 1 && guns.has('play_carbine')) for (const k of ['reloadIn', 'reloadOut', 'reloadFast']) skip.add(k);
  if (!guns.has('w50') && !guns.has('play_minigun')) { skip.add('spinOn'); skip.add('spinOff'); }
  if (!(C.mech.missileSupport && C.mech.missileSupport.enabled)) { skip.add('missile'); skip.add('missileFlight'); }
  if (!(C.mech.missileSupport && C.mech.missileSupport.enabled) && !(C.props && C.props.length)) skip.add('missileBoom');   // the gas cylinders blow up with the same M320 explosion
  if (C.mech.medals?.enabled) skip.add('multiKill');
  else skip.add('medal');
  if (!(C.mech.bossFight && C.mech.bossFight.enabled)) { skip.add('bossStinger'); skip.add('bossStun'); }
  if (!(C.mech.activeReload && C.mech.activeReload.enabled)) skip.add('reloadFast');
  return Object.keys(SOUNDS).filter((k) => !skip.has(k));
}
export function activeSoundKeys(compiled, settings = {}, overrides) {
  if (settings.audio?.enabled === false) return [];
  return soundsFor(compiled).filter((key) =>
    (overrides?.[key]?.enabled ?? SOUNDS[key].enabled) !== false &&
    (!SOUNDS[key].music || settings.audio?.bgm !== false));
}

export async function audioFilesFor(bank, tierName = 'ad', keys = Object.keys(SOUNDS), overrides) {
  if (!keys.length || !bank.has('unity/audio.json')) return [];
  const meta = await bank.json('unity/audio.json'), tier = TIER[tierName] || 'ad', want = new Set(soundAssets(keys, overrides));
  return ['unity/audio.json', ...meta.clips.filter((c) => want.has(c.id)).map((c) => `unity/${(c.tiers[tier] || c.tiers.production).file}`)].filter((p) => bank.has(p)).sort();
}

export function createGameAudio({ bank, settings = {}, overrides = {}, compiled, tier = 'ad' }) {
  const S = settings.audio || {}, master = S.masterVolume ?? 1, musicOn = S.bgm !== false;
  let ctx = null, ready = false, bgmNode = null, rocketNode = null, lastSeq = 0, n = 0, gun = null, gameOverT = null, wasLow = false;
  let warning = null;
  const burst = new Set();   // ids whose weak point broke: their death is BotBigHandDeadExplosion
  const buffers = new Map(), gate = createRateGate();   // gate: rate-limit group -> audio-clock time of its last play
  const Ctx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Ctx || S.enabled === false || !bank || !bank.has('unity/audio.json')) return { update() {}, reset() {}, dispose() {} };
  ctx = new Ctx();
  const unlock = () => { if (ctx.state !== 'running') ctx.resume(); };
  window.addEventListener('pointerdown', unlock, true); window.addEventListener('touchend', unlock, true); window.addEventListener('keydown', unlock, true);
  (async () => {
    const meta = await bank.json('unity/audio.json'), t = TIER[tier] || 'production';
    await Promise.all(soundAssets(activeSoundKeys(compiled, settings, overrides), overrides).map(async (id) => {
      const c = meta.clips.find((x) => x.id === id), p = c && `unity/${(c.tiers[t] || c.tiers.production).file}`;
      if (!p || !bank.has(p) || buffers.has(id)) return;
      try { const u = await bank.bytes(p); buffers.set(id, await ctx.decodeAudioData(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength))); } catch { /* undecodable clip: silent */ }
    }));
    ready = true;
  })();
  const vol = (key) => { const s = SOUNDS[key]; return master * effectValue(overrides?.[key]?.volume, s.vol, 0, 2) * (s.music ? (S.bgmVolume ?? 1) : (S.sfxVolume ?? 1)) * ((S.sfx && S.sfx[key]) ?? 1); };
  function play(key, pick = 0, loop = !!(SOUNDS[key] && SOUNDS[key].loop)) {
    const s = SOUNDS[key]; if (!ready || !s || (overrides?.[key]?.enabled ?? s.enabled) === false || (s.music && !musicOn)) return null;
    const clips = soundClips(key, overrides);
    const b = buffers.get(clips[pick % clips.length]); if (!b) return null;
    if (!gate.allow(s.group || key, soundRate(key, overrides), ctx.currentTime)) return null;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; src.loop = loop; src.playbackRate.value = effectValue(overrides?.[key]?.pitch, 1, 0.5, 2); g.gain.value = vol(key); src.connect(g).connect(ctx.destination); src.start();
    return src;
  }
  /** WeaponController: ONE AudioSource takes shot / barrel start / barrel end (`clip = ...; Play()`), so each one cuts the one before.
   *  A sound starts the moment its event is read; scheduling it ahead or fading the old one out layers two shots at full fire rate. */
  function weapon(key) { const node = play(key); if (node) { if (gun) try { gun.stop(); } catch { /* ended */ } gun = node; } }
  function stopWeapon() { try { gun?.stop(); } catch { /* ended */ } gun = null; }
  /** AudioEndGame swaps the clip of the music AudioSource (theme -> end clip, still looping) */
  function music(key) { if (bgmNode) { bgmNode.stop(); bgmNode = null; } bgmNode = play(key); }
  function updateWarning(cut) {
    if (!cut) {
      warning?.source?.stop();
      warning = null;
      return;
    }
    if (warning?.id !== cut.id) warning = { id: cut.id, index: -1, source: null };
    const buffer = buffers.get(soundClips('bossStinger', overrides)[0]);
    if (!buffer) return;
    const clip = buffer.duration / effectValue(overrides?.bossStinger?.pitch, 1, 0.5, 2);
    const count = Math.max(1, Math.min(3, Math.floor((cut.dur + 0.15) / (clip + 0.15))));
    const interval = count > 1 ? Math.min(clip + 0.3, (cut.dur - clip) / (count - 1)) : cut.dur;
    const index = Math.min(count - 1, Math.floor(cut.t / interval));
    if (index > warning.index && (index === 0 || cut.t + clip <= cut.dur + 0.05)) {
      warning.index = index;
      warning.source = play('bossStinger');
    }
  }
  return {
    /** snap.events = recent sim events (with seq); phase = host phase */
    update(snap) {
      if (!ready || !snap) return;
      if (!bgmNode && musicOn && snap.phase === 'play') bgmNode = play('bgm', 0, true);
      const low = snap.phase === 'play' && overrides?.lowHealth?.enabled === true && lowHealthActive(snap, compiled, true);
      if (low && !wasLow) play('lowHealth');
      wasLow = low;
      updateWarning(snap.cutscene);
      for (const e of snap.events || []) {
        if (e.seq <= lastSeq) continue;
        n++;
        switch (e.type) {
          case 'shot': weapon(SHOT_SOUND[e.weapon || snap.weapon] || 'shot'); if (e.hit === 'reward' || e.hit === 'metal') play('rewardHit', n); break;   // PlayRandomAttackSound on reward / tank-layer hits
          case 'spin': if (!NO_BARREL.has(e.weapon || snap.weapon)) weapon(e.on ? 'spinOn' : 'spinOff'); break;
          case 'reload':
            if (snap.weapon === 'play_carbine') { const key = { in: 'scarOut', on: 'scarIn', out: 'scarReload' }[e.phase]; if (key) play(key); break; }
            if (e.phase === 'in') play('reloadIn'); else if (e.phase === 'out') play('reloadOut'); else if (e.phase === 'fast') { play('reloadFast'); play('reloadOut'); } break;
          case 'rewardSpawn': play('rewardSpawn'); break;
          case 'rewardApply': play('rewardCollect', e.reward === 'Powerup_Lazer' ? 1 : 0); break;
          case 'zombieAttack': if (n % 2 === 0) play('zombieAttack', n >> 1); break;   // AttackState: 50 % chance of a voice
          case 'death': {
            const voice = deathSound(e.zombie);
            if (voice) { play(voice, n); if (e.weak && voice !== 'dogDeath') play('headBurst'); } else if (burst.has(e.id)) play('bighandDeath');
            break;
          }
          case 'weakBurst': burst.add(e.id); play('weakBurst'); break;   // BotBomberDeadState plays no voice
          case 'explode': play('explode'); break;
          case 'support': if (e.kind === 'missile') { rocketNode?.stop(); rocketNode = play('missileFlight'); } break;
          case 'missileBlast': rocketNode?.stop(); rocketNode = null; play('missile')?.stop(ctx.currentTime + 0.5); play('missileBoom'); break;   // the explosion prefab and RocketController both sound
          case 'multiKill': if (!snap.medals && e.n <= 5) play('multiKill', e.n - 3); break;   // playable 2 plays the medal sounds instead   // medals 0..2; 3 / 4 index past the scene's 3 clips (Unity throws, no sound)
          case 'medal': play('medal', Math.min(e.tier, SOUNDS.medal.clips.length - 1)); break;
          case 'slam': play('slam'); break;
          case 'land': if (e.sound === 'zom_body_drop') play('bodyDrop'); break;
          case 'ogreRoar': play('ogreRoar'); break;
          case 'ogreStep': play('ogreStep'); break;
          case 'ogreBlast': play('ogreBlast'); break;
          case 'ogreBlobEnd': play('ogreBlob'); break;
          case 'bossStun': play('bossStun'); break;
          case 'propExplode': play('missileBoom'); break;
          case 'win': music('endWin'); play('win'); break;
          case 'lose': music('endLose'); play('lose'); gameOverT = setTimeout(() => play('gameOver'), 850); break;
          default:
        }
      }
      const evs = snap.events || []; if (evs.length) lastSeq = Math.max(lastSeq, evs[evs.length - 1].seq);
    },
    /** a new run (retry): the end music stops (the theme starts again on play, AudioEndGame OnGameLost(false)), event numbering restarts */
    reset() {
      updateWarning(null);
      stopWeapon();
      clearTimeout(gameOverT); wasLow = false; rocketNode?.stop(); rocketNode = null; lastSeq = 0; burst.clear(); gate.clear();
      if (bgmNode) { try { bgmNode.stop(); } catch { /* ended */ } bgmNode = null; }
    },
    dispose() {
      stopWeapon();
      clearTimeout(gameOverT);
      window.removeEventListener('pointerdown', unlock, true); window.removeEventListener('touchend', unlock, true); window.removeEventListener('keydown', unlock, true);
      try { if (bgmNode) bgmNode.stop(); ctx.close(); } catch { /* closed */ }
    },
  };
}
