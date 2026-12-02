// Lite asset variants for size-bound ad networks (feature 021, agent X1). Node only (sharp + ffmpeg); the browser export just copies the committed variants.
//
//   node pipeline/export/build_lite.mjs            build data/tex-lite/** (images) and data/audio-lite/** (audio) + their manifests
//   node pipeline/export/build_lite.mjs --check    verify the committed variants against the manifests (sha256 of source and variant, decode, same size); exit 1 on any problem
//   node pipeline/export/build_lite.mjs --report   print the per-file table of the committed manifests
//
// IMAGES (models/tex, ui, sprites, vfx/tex): same pixel size as the original (the HUD nine-slice borders and every UV are in source pixels), lossy WebP re-encode at the LOWEST
//   quality whose PSNR against the original (colour, alpha premultiplied) stays >= PSNR_FLOOR; a file that does not save at least MIN_SAVING keeps its original (no variant written).
//   The ALPHA channel is always lossless (alphaQuality 100): libwebp's lossy alpha keeps only 16 levels at alphaQuality 70, which showed as concentric bands in the soft rays / glows /
//   shadows of the UI (ui/fx2.webp = the sunburst of the stage-complete popup) while the PSNR hardly moved. --check verifies that every variant has the exact alpha of its source.
//   Encoder effort 4: with a lossless alpha, effort 6 takes 27 s for one 512x512 file (measured) against 0.8 s at effort 4, for about 4 % fewer bytes.
// AUDIO (data/audio): the background music loops are re-encoded with libmp3lame, mono, 22.05 kHz, 40 -> LITE_BGM_KBPS kbps (the loop is NOT periodic: autocorrelation of the PCM peaks at 0.39,
//   so no shorter loop is cut); the short sfx are left alone.
// Deterministic: same sources + same sharp / ffmpeg build -> the same bytes (the manifest records the versions). The variants are COMMITTED data: exports never run an encoder.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = path.join(ROOT, 'data');
export const TEX_DIR = 'tex-lite', AUDIO_DIR = 'audio-lite';
export const IMAGE_DIRS = ['models/tex', 'ui', 'sprites', 'vfx/tex'];
export const PSNR_FLOOR = 38;
export const MIN_SAVING = 0.10;
export const LITE_BGM_KBPS = 24;
/** (quality, alphaQuality) ladder, lowest first; the alpha is lossless on every rung (see the header) */
const LADDER = [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90].map((q) => [q, 100]);

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const read = (p) => fs.readFileSync(path.join(DATA, p));
const exists = (p) => fs.existsSync(path.join(DATA, p));
const listWebp = () => IMAGE_DIRS.flatMap((d) => (exists(d) ? fs.readdirSync(path.join(DATA, d)).filter((f) => f.endsWith('.webp')).sort().map((f) => `${d}/${f}`) : []));
const listAudio = () => (exists('audio') ? fs.readdirSync(path.join(DATA, 'audio')).filter((f) => f.endsWith('.mp3')).sort() : []);

/** decode to premultiplied RGBA (8 bit) so that invisible pixels do not count */
async function premul(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    out[i] = Math.round(data[i] * a); out[i + 1] = Math.round(data[i + 1] * a); out[i + 2] = Math.round(data[i + 2] * a); out[i + 3] = data[i + 3];
  }
  return { px: out, w: info.width, h: info.height };
}
/** PSNR of the premultiplied colour channels (the alpha is lossless and compared exactly by sameAlpha) */
function psnr(a, b) {
  let se = 0, n = 0;
  for (let i = 0; i < a.length; i++) { if ((i & 3) === 3) continue; const d = a[i] - b[i]; se += d * d; n++; }
  const mse = se / n;
  return mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse);
}
function sameAlpha(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 3; i < a.length; i += 4) if (a[i] !== b[i]) return false;
  return true;
}

async function liteImage(rel) {
  const src = read(rel);
  const ref = await premul(src);
  const enc = (q, aq) => sharp(src).webp({ quality: q, alphaQuality: aq, effort: 4, smartSubsample: true }).toBuffer();
  // binary search over the ladder: PSNR grows with quality, the first rung that passes the floor is the smallest file that does
  let lo = 0, hi = LADDER.length - 1, best = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, [q, aq] = LADDER[mid];
    const out = await enc(q, aq);
    const dec = await premul(out);
    const p = dec.w === ref.w && dec.h === ref.h && sameAlpha(ref.px, dec.px) ? psnr(ref.px, dec.px) : 0;
    if (p >= PSNR_FLOOR) { best = { out, q, aq, psnr: p }; hi = mid - 1; } else lo = mid + 1;
  }
  const m = await sharp(src).metadata();
  const base = { src: sha(src), bytes: src.length, w: m.width, h: m.height };
  if (!best) return { rel, skipped: `no quality up to ${LADDER[LADDER.length - 1][0]} reaches PSNR ${PSNR_FLOOR} dB`, ...base };
  if (best.out.length > src.length * (1 - MIN_SAVING)) return { rel, skipped: `saves only ${Math.round((1 - best.out.length / src.length) * 100)} % (< ${MIN_SAVING * 100} %)`, ...base };
  return { rel, buf: best.out, entry: { ...base, lite: sha(best.out), liteBytes: best.out.length, q: best.q, aq: best.aq, psnr: Math.round(best.psnr * 100) / 100 } };
}

const ff = (args) => spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { encoding: 'utf8' });
function probe(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=sample_rate,channels:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const j = JSON.parse(r.stdout);
  return { sr: +j.streams[0].sample_rate, ch: j.streams[0].channels, duration: +j.format.duration };
}
function asdr(a, b) {
  // audio signal-to-distortion ratio (dB) of the variant against the original, ffmpeg asdr filter (informational: lossy codecs shift phase / delay, so only the trend is meaningful)
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', a, '-i', b, '-filter_complex', '[0:a][1:a]asdr', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /SDR ch0: ([-\d.]+) dB/.exec(r.stderr || '');
  return m ? Math.round(parseFloat(m[1]) * 10) / 10 : null;
}
function liteAudio(file, tmp) {
  const srcPath = path.join(DATA, 'audio', file), src = fs.readFileSync(srcPath);
  const info = probe(srcPath);
  // only the music loops: the sfx are 1.5-6.7 kB transients (a lower bitrate costs them clarity for ~1 kB each), they are never re-encoded
  if (!/^bgm/.test(file)) return { rel: file, skipped: 'sfx: kept as is (a lossy re-encode of a short transient saves ~1 kB and costs clarity)', src: sha(src), bytes: src.length };
  const kbps = LITE_BGM_KBPS;
  const sr = 22050;
  const out = path.join(tmp, file);
  // -ac 1 mono, libmp3lame CBR, no metadata, bitexact (no encoder version string / timestamps in the file); the LAME tag (gapless delay / padding) stays: BGM loops gaplessly
  const r = ff(['-i', srcPath, '-vn', '-map_metadata', '-1', '-ac', '1', '-ar', String(sr), '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-fflags', '+bitexact', '-flags:a', '+bitexact', '-write_xing', '1', '-id3v2_version', '0', out]);
  if (r.status !== 0) return { rel: file, skipped: 'ffmpeg failed: ' + String(r.stderr).slice(0, 200), src: sha(src), bytes: src.length };
  const buf = fs.readFileSync(out), ni = probe(out);
  const base = { src: sha(src), bytes: src.length, sr: info.sr, ch: info.ch, duration: Math.round(info.duration * 1000) / 1000 };
  if (!ni || Math.abs(ni.duration - info.duration) > 0.06) return { rel: file, skipped: `duration drift ${ni && ni.duration} vs ${info.duration}`, ...base };
  if (buf.length > src.length * (1 - MIN_SAVING)) return { rel: file, skipped: `saves only ${Math.round((1 - buf.length / src.length) * 100)} % (< ${MIN_SAVING * 100} %)`, ...base };
  return { rel: file, buf, entry: { ...base, lite: sha(buf), liteBytes: buf.length, kbps, liteSr: ni.sr, liteDuration: Math.round(ni.duration * 1000) / 1000, asdrDb: asdr(srcPath, out) } };
}

const manifestPath = (dir) => `${dir}/manifest.json`;
function ffmpegVersion() { const r = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }); return (r.stdout || '').split('\n')[0].replace(/ Copyright.*/, ''); }

async function build() {
  const t0 = Date.now();
  // everything is written into a staging folder and swapped into data/ at the end: an export running in another process never sees a half-built tex-lite / audio-lite
  const stage = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'sc-litebuild-'));
  const writeData = (p, buf) => { const f = path.join(stage, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); };
  const files = {}, skipped = {};
  let n = 0;
  for (const rel of listWebp()) {
    const r = await liteImage(rel);
    if (r.buf) { writeData(`${TEX_DIR}/${rel}`, r.buf); files[rel] = r.entry; } else skipped[rel] = r.skipped;
    if (++n % 20 === 0) console.log(`  images ${n}`);
  }
  const tot = (o, k) => Object.values(o).reduce((s, e) => s + e[k], 0);
  const keptBytes = tot(files, 'bytes'), liteBytes = tot(files, 'liteBytes');
  const allBytes = listWebp().reduce((s, p) => s + read(p).length, 0);
  writeData(manifestPath(TEX_DIR), JSON.stringify({
    schema: 1, tool: 'pipeline/export/build_lite.mjs', sharp: sharp.versions.sharp, libwebp: sharp.versions.webp, psnrFloorDb: PSNR_FLOOR, minSaving: MIN_SAVING, ladder: LADDER,
    about: 'Same-size lossy WebP variants of data/{models/tex,ui,sprites,vfx/tex}: the exporter swaps them in under the ORIGINAL path when the quality profile is lite.',
    totals: { sourceBytes: allBytes, variantFilesSourceBytes: keptBytes, variantBytes: liteBytes, files: Object.keys(files).length, skipped: Object.keys(skipped).length },
    files, skipped,
  }, null, 1) + '\n');
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'sc-lite-'));
  const afiles = {}, askipped = {};
  try {
    for (const f of listAudio()) {
      const r = liteAudio(f, tmp);
      if (r.buf) { writeData(`${AUDIO_DIR}/${f}`, r.buf); afiles[f] = r.entry; } else askipped[f] = r.skipped;
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  writeData(manifestPath(AUDIO_DIR), JSON.stringify({
    schema: 1, tool: 'pipeline/export/build_lite.mjs', ffmpeg: ffmpegVersion(), bgmKbps: LITE_BGM_KBPS, minSaving: MIN_SAVING,
    about: 'Mono mp3 variants of data/audio: the exporter swaps them in under the ORIGINAL path when settings.audio.profile is lite.',
    totals: { variantFilesSourceBytes: tot(afiles, 'bytes'), variantBytes: tot(afiles, 'liteBytes'), files: Object.keys(afiles).length, skipped: Object.keys(askipped).length },
    files: afiles, skipped: askipped,
  }, null, 1) + '\n');
  for (const dir of [TEX_DIR, AUDIO_DIR]) {
    fs.rmSync(path.join(DATA, dir), { recursive: true, force: true });
    if (fs.existsSync(path.join(stage, dir))) fs.cpSync(path.join(stage, dir), path.join(DATA, dir), { recursive: true });
  }
  fs.rmSync(stage, { recursive: true, force: true });
  console.log(`built in ${((Date.now() - t0) / 1000).toFixed(1)} s: images ${Object.keys(files).length} variants (${keptBytes} -> ${liteBytes} B, ${Object.keys(skipped).length} kept as is), audio ${Object.keys(afiles).length} variants (${tot(afiles, 'bytes')} -> ${tot(afiles, 'liteBytes')} B)`);
}

function decodeAudio(file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-f', 'null', '-'], { encoding: 'utf8' });
  return r.status === 0 && !(r.stderr || '').trim();
}

/** -> { problems: string[], images: n, audio: n, uncovered: string[], notes: string[] } ; exported for tools/tests/export_size_test.mjs. `uncovered` = assets on disk that the manifests list neither as a variant nor as kept-as-is (added after the last build: not an error, they just do not shrink) */
export async function check() {
  const problems = [], notes = [];
  let images = 0, audio = 0;
  const haveFfmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0;
  if (!haveFfmpeg) notes.push('ffmpeg is not installed: the audio variants were not decoded');
  const tm = exists(manifestPath(TEX_DIR)) ? JSON.parse(read(manifestPath(TEX_DIR)).toString()) : null;
  const am = exists(manifestPath(AUDIO_DIR)) ? JSON.parse(read(manifestPath(AUDIO_DIR)).toString()) : null;
  if (!tm) problems.push(`data/${manifestPath(TEX_DIR)} is missing: run node pipeline/export/build_lite.mjs`);
  if (!am) problems.push(`data/${manifestPath(AUDIO_DIR)} is missing: run node pipeline/export/build_lite.mjs`);
  for (const [rel, e] of Object.entries((tm && tm.files) || {})) {
    images++;
    const vp = `${TEX_DIR}/${rel}`;
    if (!exists(rel)) { problems.push(`${rel}: source is gone`); continue; }
    if (!exists(vp)) { problems.push(`${vp}: variant missing`); continue; }
    if (sha(read(rel)) !== e.src) problems.push(`${rel}: the source changed after the variant was built (stale): rebuild`);
    const v = read(vp);
    if (sha(v) !== e.lite) problems.push(`${vp}: sha256 differs from the manifest`);
    if (v.length !== e.liteBytes || v.length >= e.bytes) problems.push(`${vp}: ${v.length} B is not smaller than the source ${e.bytes} B / manifest ${e.liteBytes} B`);
    try { const m = await sharp(v).metadata(); if (m.format !== 'webp' || m.width !== e.w || m.height !== e.h) problems.push(`${vp}: decodes as ${m.format} ${m.width}x${m.height}, expected webp ${e.w}x${e.h}`); await sharp(v).raw().toBuffer(); }
    catch (err) { problems.push(`${vp}: does not decode (${String(err.message).slice(0, 80)})`); }
    if (!(e.psnr >= PSNR_FLOOR)) problems.push(`${vp}: PSNR ${e.psnr} below the floor ${PSNR_FLOOR}`);
    try { if (!sameAlpha((await premul(read(rel))).px, (await premul(v)).px)) problems.push(`${vp}: the alpha channel differs from the source (lossy alpha bands soft rays / shadows: it must be lossless)`); }
    catch (err) { problems.push(`${vp}: alpha comparison failed (${String(err.message).slice(0, 80)})`); }
  }
  for (const [file, e] of Object.entries((am && am.files) || {})) {
    audio++;
    const vp = `${AUDIO_DIR}/${file}`, rel = `audio/${file}`;
    if (!exists(rel)) { problems.push(`${rel}: source is gone`); continue; }
    if (!exists(vp)) { problems.push(`${vp}: variant missing`); continue; }
    if (sha(read(rel)) !== e.src) problems.push(`${rel}: the source changed after the variant was built (stale): rebuild`);
    const v = read(vp);
    if (sha(v) !== e.lite) problems.push(`${vp}: sha256 differs from the manifest`);
    if (v.length >= e.bytes) problems.push(`${vp}: not smaller than the source`);
    if (!haveFfmpeg) continue;
    const abs = path.join(DATA, vp), pi = probe(abs);
    if (!decodeAudio(abs) || !pi) problems.push(`${vp}: ffmpeg cannot decode it cleanly`);
    else if (Math.abs(pi.duration - e.duration) > 0.06 || pi.ch !== 1) problems.push(`${vp}: duration ${pi.duration} (source ${e.duration}) / channels ${pi.ch}`);
  }
  const uncovered = [...listWebp().filter((p) => !(tm && (p in tm.files || p in tm.skipped))), ...listAudio().filter((f) => !(am && (f in am.files || f in am.skipped))).map((f) => `audio/${f}`)];
  return { problems, images, audio, uncovered, notes };
}

function report() {
  for (const dir of [TEX_DIR, AUDIO_DIR]) {
    if (!exists(manifestPath(dir))) { console.log(`${dir}: no manifest`); continue; }
    const m = JSON.parse(read(manifestPath(dir)).toString());
    console.log(`\n${dir}: ${JSON.stringify(m.totals)}`);
    for (const [k, e] of Object.entries(m.files)) console.log(`  ${k.padEnd(34)} ${String(e.bytes).padStart(7)} -> ${String(e.liteBytes).padStart(7)} B  ${e.q !== undefined ? `q${e.q}/${e.aq} PSNR ${e.psnr} dB` : `${e.kbps} kbps asdr ${e.asdrDb} dB`}`);
    for (const [k, why] of Object.entries(m.skipped)) console.log(`  ${k.padEnd(34)} kept as is: ${why}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  if (a.includes('--report')) report();
  else if (a.includes('--check')) {
    const r = await check();
    for (const p of r.problems) console.log('PROBLEM ' + p);
    for (const n of r.notes) console.log('NOTE ' + n);
    if (r.uncovered.length) console.log(`NOTE ${r.uncovered.length} asset(s) are not covered by the manifests (added after the last build, no lite variant): ${r.uncovered.slice(0, 5).join(', ')}${r.uncovered.length > 5 ? ' ...' : ''}`);
    console.log(`build_lite --check: ${r.images} image variants, ${r.audio} audio variants, ${r.problems.length} problems`);
    process.exit(r.problems.length ? 1 : 0);
  } else await build();
}
