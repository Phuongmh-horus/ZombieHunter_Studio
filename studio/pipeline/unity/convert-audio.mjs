// Audio closure of the shipped PLA scene -> data/unity/{original,production,lite}/audio + data/unity/audio.json.
// Closure: follow GUID references from the scene through .prefab/.asset/.controller/.mat/.anim/.unity (like the
// phase-1 analysis). Usage: for every clip, every (file, script, field) that references it.
// original = byte copy; production = MP3 mono 96 kbps (source rate); ad = MP3 mono 64 kbps (Luna rule of the shipped PLA ad); lite = MP3 mono 48 kbps 22.05 kHz (ffmpeg).
// Usage: node pipeline/unity/convert-audio.mjs
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { ctx, OUT, Manifest, writeJson, relOf } from './lib/context.mjs';

const c = ctx('PLA');
const SCENE = path.join(c.root, 'Assets/GameplayScenes/scene_wwz02_section1.unity');
const FOLLOW = /\.(unity|prefab|asset|controller|mat|anim|overrideController|mixer)$/i;
const AUDIO = /\.(mp3|ogg|wav|aif|aiff)$/i;

const seen = new Set();
const audio = new Map(); // abs -> [{from, script, field}]
const queue = [SCENE];
while (queue.length) {
  const f = queue.pop();
  if (seen.has(f)) continue;
  seen.add(f);
  const text = fs.readFileSync(f, 'utf8');
  const lines = text.split('\n');
  let script = null;
  const keyStack = [];
  for (const line of lines) {
    if (line.startsWith('--- ')) { script = null; keyStack.length = 0; continue; }
    const sm = line.match(/m_Script: \{fileID: \d+, guid: ([0-9a-f]{32})/);
    if (sm) script = c.project.scriptNameOf(sm[1]);
    const km = line.match(/^(\s*)(?:- )?([A-Za-z_][\w ]*):/);
    if (km) {
      const ind = km[1].length;
      while (keyStack.length && keyStack[keyStack.length - 1].ind >= ind) keyStack.pop();
      keyStack.push({ ind, key: km[2] });
    }
    for (const m of line.matchAll(/guid: ([0-9a-f]{32})/g)) {
      const p = c.project.pathOf(m[1]);
      if (!p) continue;
      if (AUDIO.test(p)) {
        const list = audio.get(p) || [];
        const field = keyStack.filter((k) => !/^m_(Modification|Modifications)$/.test(k.key)).map((k) => k.key).slice(-2).join('.');
        list.push({ from: relOf(c, f), script: script || (line.includes('m_audioClip') ? 'AudioSource' : null), field });
        audio.set(p, list);
      } else if (FOLLOW.test(p) && fs.existsSync(p)) queue.push(p);
    }
  }
}

const manifest = new Manifest('audio');
const out = [];
for (const [src, uses] of [...audio].sort((a, b) => a[0].localeCompare(b[0]))) {
  const name = path.basename(src).replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_');
  const id = `${name}-${c.project.guidOf(src).slice(0, 6)}`;
  const meta = c.project.meta(src).AudioImporter || {};
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=channels,sample_rate,duration', '-of', 'json', src]).toString()).streams[0];
  const tiers = {};
  const orig = path.join(OUT, 'original', 'audio', `${id}${path.extname(src).toLowerCase()}`);
  fs.mkdirSync(path.dirname(orig), { recursive: true });
  fs.copyFileSync(src, orig);
  manifest.add(orig, { tier: 'original', kind: 'audio', id, source: Manifest.source(c, src) });
  tiers.original = { file: path.relative(OUT, orig), bytes: fs.statSync(orig).size };
  // ad = the rule Luna used for the shipped PLA ad (luna.json assets.rules.sound.default: mono, 64 kbps), source sample rate
  for (const [tier, args] of [['production', ['-ac', '1', '-b:a', '96k']], ['ad', ['-ac', '1', '-b:a', '64k']], ['lite', ['-ac', '1', '-ar', '22050', '-b:a', '48k']]]) {
    const f = path.join(OUT, tier, 'audio', `${id}.mp3`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, ...args, '-codec:a', 'libmp3lame', '-map_metadata', '-1', f]);
    manifest.add(f, { tier, kind: 'audio', id, source: Manifest.source(c, src) });
    tiers[tier] = { file: path.relative(OUT, f), bytes: fs.statSync(f).size };
  }
  const dedup = [...new Map(uses.map((u) => [`${u.from}|${u.script}|${u.field}`, u])).values()];
  out.push({
    id, source: relOf(c, src), guid: c.project.guidOf(src), channels: Number(probe.channels), sampleRate: Number(probe.sample_rate), duration: +Number(probe.duration).toFixed(3),
    importer: { forceToMono: Number(meta.forceToMono ?? 0), loadType: Number(meta.defaultSettings?.loadType ?? 0), quality: Number(meta.defaultSettings?.quality ?? 1), preloadAudioData: Number(meta.defaultSettings?.preloadAudioData ?? 1) },
    usedBy: dedup, tiers,
  });
}
const file = writeJson(path.join(OUT, 'audio.json'), { format: 'zh-unity-audio', version: 1, closureFrom: relOf(c, SCENE), filesWalked: seen.size, clips: out }, true);
manifest.add(file, { tier: 'data', kind: 'audio-index' });
manifest.save();
const sum = (t) => out.reduce((s, a) => s + a.tiers[t].bytes, 0);
console.log(`${out.length} clips from ${seen.size} files; bytes original ${sum('original')}, production ${sum('production')}, lite ${sum('lite')}`);
