// Extra audio clips for the playable brief (KICHBAN.md), appended to data/unity/audio.json (convert-audio.mjs rebuilds that file from the PLA scene closure
// and does not know them: run this AFTER it). Same tiers as convert-audio.mjs. Idempotent.
//   node pipeline/unity/convert-audio-extra.mjs
// Choice of clips (ASSUMPTION, no WeaponInfo asset exists for the new guns): the shots of the player weapon library `_Game/Sound/Weapon/FP/Shot`.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { ctx, OUT, Manifest, writeJson, relOf } from './lib/context.mjs';

const EXTRA = [
  { tag: 'PLA', rel: 'Assets/_Game/TungGD_Test/HitHouse_3_baseraid.mp3', use: 'm_audioClip', from: 'Assets/_Game/Prefabs/Effects/ExplosionOgreOptimize.prefab' },
  { tag: 'PLA', rel: 'Assets/ManhGV/Map/bot_nor/BotZom_2_3/Sound/Zombie/zom_body_drop.MP3', use: 'fall landing' },
  { tag: 'PLA', rel: 'Assets/_Game/ManhKD/Zom_Crasher/CrasherSoundFinal/Tanker_Roar.mp3', use: 'Ogre roar' },
  { tag: 'PLA', rel: 'Assets/_Game/ManhKD/Zom_Crasher/CrasherSoundFinal/Tanker_rock_light.mp3', use: 'Big Hand ground impact' },
  { rel: 'Assets/_Game/Sound/Weapon/FP/ReupBullet/SN_SCAR_CLIPOUT.wav', use: 'carbine magazine out' },
  { rel: 'Assets/_Game/Sound/Weapon/FP/ReupBullet/SN_SCAR_CLIPIN.wav', use: 'carbine magazine in' },
  { rel: 'Assets/_Game/Sound/Weapon/FP/Reload/SN_SCAR_RELOAD.wav', use: 'carbine reload finish' },
  { rel: 'Assets/_Game/Sound/Weapon/FP/Shot/SN_SCAR_FIRE.wav', use: 'play_carbine shot (assault rifle: SCAR fire)' },
  { rel: 'Assets/_Game/Sound/Weapon/FP/Shot/weapon_M249_new.ogg', use: 'play_lmg shot (M249)' },
  // task4 (2026-12-08): zombie death voices of the original game. WWZ prefabs carry them in the ZombieAudio component, AudioDefines[Name: Die]; SfxDismember = zom_head_explosion.
  { rel: 'Assets/_Game/Sound/Battle/HeartBeat/zombie_woman_die.mp3', use: 'AudioDefines Die[0], female zombies', from: 'Assets/_Game/Prefabs/Bot/Full_Zom_Nurse.prefab (also Full_Zom_Nurse_Mix, Zom_Bikini)' },
  { rel: 'Assets/_Game/Sound/Battle/HeartBeat/zombie_woman_die2.mp3', use: 'AudioDefines Die[1], female zombies', from: 'Assets/_Game/Prefabs/Bot/Full_Zom_Nurse.prefab (also Full_Zom_Nurse_Mix, Zom_Bikini)' },
  { rel: 'Assets/_Game/Sound/Battle/HeartBeat/zombie_normal_die.ogg', use: 'AudioDefines Die[0], male zombies', from: 'Assets/_Game/Prefabs/Bot/Full_Zom_Police.prefab (also Zom_Screamer)' },
  { rel: 'Assets/_Game/Sound/Battle/HeartBeat/zombie_normal_die2.mp3', use: 'AudioDefines Die[1], male zombies', from: 'Assets/_Game/Prefabs/Bot/Full_Zom_Police.prefab (also Zom_Screamer)' },
  { rel: 'Assets/_Game/Sound/Battle/HeartBeat/zombie_normal_die3.mp3', use: 'AudioDefines Die[2], male zombies', from: 'Assets/_Game/Prefabs/Bot/Full_Zom_Police.prefab (also Zom_Screamer)' },
  { rel: 'Assets/_Game/Sound/Battle/HeartBeat/zombie_normal_die4.mp3', use: 'AudioDefines Die[3], male zombies', from: 'Assets/_Game/Prefabs/Bot/Full_Zom_Police.prefab (also Zom_Screamer)' },
  { rel: 'Assets/_Game/Audio/AudioClips/Bot/ZomDog/ZomDog_DieByGun.mp3', use: 'zombie dog shot dead', from: 'Assets/_Game/Resources/Bot/M_Zom_Dog.prefab' },
  { rel: 'Assets/_Game/Sound/Zombie/zom_head_explosion.mp3', use: 'SfxDismember (head blown off)', from: 'Assets/_Game/Prefabs/Bot/Full_Zom_Nurse.prefab / Full_Zom_Police.prefab DismemberParts.SfxDismember' },
];
const file = path.join(OUT, 'audio.json'), j = JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = new Manifest('audio-extra');
const selected = new Set(process.argv.slice(2));
for (const x of EXTRA) {
  if (selected.size && !selected.has(path.basename(x.rel))) continue;
  const c = ctx(x.tag || 'WWZ');
  const src = path.join(c.root, x.rel), name = path.basename(src).replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_'), id = `${name}-${c.project.guidOf(src).slice(0, 6)}`;
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=channels,sample_rate,duration', '-of', 'json', src]).toString()).streams[0];
  const tiers = {};
  const orig = path.join(OUT, 'original/audio', `${id}${path.extname(src).toLowerCase()}`);
  fs.mkdirSync(path.dirname(orig), { recursive: true }); fs.copyFileSync(src, orig);
  manifest.add(orig, { tier: 'original', kind: 'audio', id, source: Manifest.source(c, src) });
  tiers.original = { file: path.relative(OUT, orig), bytes: fs.statSync(orig).size };
  for (const [tier, args] of [['production', ['-ac', '1', '-b:a', '96k']], ['ad', ['-ac', '1', '-b:a', '64k']], ['lite', ['-ac', '1', '-ar', '22050', '-b:a', '48k']]]) {
    const f = path.join(OUT, tier, 'audio', `${id}.mp3`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, ...args, '-codec:a', 'libmp3lame', '-map_metadata', '-1', f]);
    manifest.add(f, { tier, kind: 'audio', id, source: Manifest.source(c, src) });
    tiers[tier] = { file: path.relative(OUT, f), bytes: fs.statSync(f).size };
  }
  const entry = { id, source: relOf(c, src), guid: c.project.guidOf(src), channels: Number(probe.channels), sampleRate: Number(probe.sample_rate), duration: +Number(probe.duration).toFixed(3), importer: {}, usedBy: [{ from: x.from || 'KICHBAN.md (studio choice)', script: null, field: x.use }], tiers, project: c.tag };
  const i = j.clips.findIndex((q) => q.id === id);
  if (i >= 0) j.clips[i] = entry; else j.clips.push(entry);
  console.log(`${id}: ${tiers.original.bytes} B -> ad ${tiers.ad.bytes} B`);
}
writeJson(file, j, true);
manifest.add(file, { tier: 'data', kind: 'audio-index' });
manifest.save();
