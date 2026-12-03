// Extra audio clips for "playable 2" (reference ZH14 op4 tutorial build: medals, boss roar / stun / steps, perfect reload, UI tap), appended to data/unity/audio.json.
// Same tiers and encoders as convert-audio-extra.mjs (original copy, production mono 96k, ad mono 64k, lite mono 22.05 kHz 48k). Idempotent.
// convert-audio.mjs rebuilds audio.json from the PLA scene closure and drops every extra: run it first, then convert-audio-extra.mjs, then this script.
//   node pipeline/unity/convert-playable2-audio.mjs          # core set (~120 KB at the ad tier)
//   node pipeline/unity/convert-playable2-audio.mjs --all    # + optional clips (kill_5/6, boss attack / pain 2 / footstep 2 / die), ~100 KB more
// The bank holds every converted clip but a build only ships the ones that engine/audio.js SOUNDS lists (audioFilesFor), so the bank size is not the ad size.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { ctx, OUT, Manifest, writeJson, relOf } from './lib/context.mjs';

const ALL = process.argv.includes('--all');
const W = 'Assets/_Game/Sound', CR = 'Assets/_Game/ManhKD/Zom_Crasher/CrasherSoundFinal';
// tag: project of the source; core: converted by default; use: what the playable uses it for / where Unity plays it
const EXTRA = [
  { tag: 'WWZ', rel: `${W}/UI/Battle/Medal/kill_1_t.wav`, core: true, script: 'WWZ UI/Battle/Medal', use: 'playable 2: kill medal 1 stinger (sound folder of the WWZ medal HUD)' },
  { tag: 'WWZ', rel: `${W}/UI/Battle/Medal/kill_2_t.wav`, core: true, script: 'WWZ UI/Battle/Medal', use: 'playable 2: kill medal 2 stinger' },
  { tag: 'WWZ', rel: `${W}/UI/Battle/Medal/kill_3_t.wav`, core: true, script: 'WWZ UI/Battle/Medal', use: 'playable 2: kill medal 3 stinger' },
  { tag: 'WWZ', rel: `${W}/UI/Battle/Medal/kill_4_t.wav`, core: true, script: 'WWZ UI/Battle/Medal', use: 'playable 2: kill medal 4 stinger' },
  { tag: 'WWZ', rel: `${W}/UI/Battle/Medal/kill_5_t.wav`, core: false, script: 'WWZ UI/Battle/Medal', use: 'playable 2: kill medal 5 stinger (optional)' },
  { tag: 'WWZ', rel: `${W}/UI/Battle/Medal/kill_6_t.wav`, core: false, script: 'WWZ UI/Battle/Medal', use: 'playable 2: kill medal 6 stinger (optional)' },
  { tag: 'WWZ', rel: `${W}/UI/Battle/Medal/3 Impact Kill.wav`, core: true, script: 'WWZ UI/Battle/Medal', use: 'playable 2: big multi-kill impact hit' },
  { tag: 'PLA', rel: `${CR}/Tanker_Roar.mp3`, core: true, script: 'BossOgreStart', field: 'audioClip', use: 'playable 2: boss intro / cutscene roar (PLA boss_zom_ogre BossOgreStart.audioClip)' },
  { tag: 'PLA', rel: `${CR}/Tanker_Pain1.mp3`, core: true, script: 'BossOgreAttackState', field: 'BotVoice', use: 'playable 2: boss stun / hit-react voice (boss_zom_ogre BossOgreAttackState.BotVoice)' },
  { tag: 'PLA', rel: `${CR}/Tanker_Footstep1.mp3`, core: true, script: 'AnimEventBossOgre', field: 'soundOnStep[0]', use: 'playable 2: boss footstep (stand-in for the swat footstep clip)' },
  { tag: 'WWZ', rel: `${W}/Sound_BH/BossComingAlert_01.ogg`, core: true, script: 'WWZ Sound_BH', use: 'playable 2: boss-incoming alert stinger (cutscene)' },
  { tag: 'WWZ', rel: `${W}/ChestSound/you got.ogg`, core: true, script: 'WWZ ChestSound', use: 'playable 2: perfect-reload cue (ASSUMPTION: the reference clip is not in PLA/WWZ; short reward ding)' },
  { tag: 'PLA', rel: 'Assets/ManhGV/EffectCanvas/Audio/AudioClips/UI/Button/Button All.mp3', core: true, script: 'PLA EffectCanvas UI/Button', use: 'playable 2: UI tap / click' },
  { tag: 'PLA', rel: `${CR}/Tanker_Attack1.mp3`, core: false, script: 'Tanker voice', use: 'playable 2: boss punch voice (optional; zom_attack already in the bank)' },
  { tag: 'PLA', rel: `${CR}/Tanker_Attack2.mp3`, core: false, script: 'Tanker voice', use: 'playable 2: boss punch voice 2 (optional)' },
  { tag: 'PLA', rel: `${CR}/Tanker_Pain2.mp3`, core: false, script: 'BossOgreAttackState', field: 'BotVoice', use: 'playable 2: boss stun voice 2 (optional, boss_zom_ogre_optimize)' },
  { tag: 'PLA', rel: `${CR}/Tanker_Footstep2.mp3`, core: false, script: 'AnimEventBossOgre', field: 'soundOnStep[1]', use: 'playable 2: boss footstep 2 (optional)' },
  { tag: 'PLA', rel: `${CR}/Tanker_Die.mp3`, core: false, script: 'BossOgreDeadState', field: 'listSounDead[0]', use: 'playable 2: boss death voice (optional, 26 KB)' },
].filter((x) => ALL || x.core);

const file = path.join(OUT, 'audio.json'), j = JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = new Manifest('playable2-audio');
let adTotal = 0;
for (const x of EXTRA) {
  const c = ctx(x.tag), src = path.join(c.root, x.rel);
  if (!fs.existsSync(src)) throw new Error(`missing ${src}`);
  const name = path.basename(src).replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_'), id = `${name}-${c.project.guidOf(src).slice(0, 6)}`;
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
  const entry = { id, source: relOf(c, src), guid: c.project.guidOf(src), channels: Number(probe.channels), sampleRate: Number(probe.sample_rate), duration: +Number(probe.duration).toFixed(3), importer: {}, usedBy: [{ from: 'playable 2 brief (studio choice)', script: x.script, field: x.field || x.use }], use: x.use, tiers, project: x.tag };
  const i = j.clips.findIndex((q) => q.id === id);
  if (i >= 0) j.clips[i] = entry; else j.clips.push(entry);
  adTotal += tiers.ad.bytes;
  console.log(`${id}: ${entry.duration}s, orig ${tiers.original.bytes} B -> ad ${tiers.ad.bytes} B`);
}
writeJson(file, j, true);
manifest.add(file, { tier: 'data', kind: 'audio-index' });
manifest.save();
console.log(`ad tier total: ${adTotal} B for ${EXTRA.length} clips`);
