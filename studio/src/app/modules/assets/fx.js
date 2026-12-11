// Asset quality: image edits follow the project. Zombie Hunter audio edits follow the clip across projects and tiers. The viewport, playtest and
// Publish export all read the edited bytes. The original bytes stay in `originals` (every edit starts from them; removing an entry puts them back).
//   image: { q: 1..100 WebP quality, scale: 0.1..1 }     audio: { trim: [startSec, endSec], gain, mono, kbps }  (output: Ogg Opus, never bigger than the original)
// An edited image keeps its bank path (a .png path holds WebP bytes: <img>, createImageBitmap and the loaders sniff the content); an edited audio file is Ogg Opus under its path.
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { imageSourcePath, isRasterAsset } from '../../../shared/image-source.mjs';
import { collectAssets } from '../../../export/game-hooks.js';
import { oggOpus, FRAME } from './ogg.mjs';
import { audioVariants } from '../../../game/engine/audio-variants.mjs';
import studioConfig from '../../../../studio.config.json';
import { setStudio } from '../../core/studio-settings.js';

const AUDIO_URL = '/api/shared-audio';
const AUDIO_KEY = studioConfig.flat + '.sharedAudio';
const PENDING_KEY = AUDIO_KEY + '.pending';
const readPrefs = (key) => {
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
};
let audioPrefs = readPrefs(AUDIO_KEY), audioPaths = new Map();
let pendingAudio = readPrefs(PENDING_KEY), audioWrites = Promise.resolve(), sharedReady = Promise.resolve();
const serverAudio = () => globalThis.__ZH_SAMPLE_FILES__ === true;

function saveAudioLocally() {
  try {
    localStorage.setItem(AUDIO_KEY, JSON.stringify(audioPrefs));
    if (serverAudio()) localStorage.setItem(PENDING_KEY, JSON.stringify(pendingAudio));
    return true;
  } catch { return false; }
}

function queueAudioWrite(path, pref, savedLocally) {
  audioWrites = audioWrites.then(async () => {
    const res = await fetch(AUDIO_URL, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, pref }) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (pendingAudio[path] === pref) {
      delete pendingAudio[path];
      saveAudioLocally();
    }
  }).catch((error) => {
    console.warn('Shared audio sync', path, error);
    editor.toast(t(savedLocally ? 'al.sharedSyncPending' : 'al.sharedSaveFail'), { kind: savedLocally ? 'warning' : 'error' });
  });
}

export function ownPrefs() {
  const prefs = { ...editor.settings.assetPrefs, ...audioPrefs };
  for (const [path, key] of audioPaths) {
    if (Object.hasOwn(audioPrefs, key)) prefs[path] = audioPrefs[key];
  }
  return prefs;
}
export const audioAssetKey = (path) => audioPaths.get(path) || path;
export const sharedAudioEnabled = () => editor.adapter?.id === 'zombie-hunter';

export const isImage = isRasterAsset;
export const isAudio = (p) => /\.(ogg|mp3|wav|m4a)$/i.test(p);
/** normal / mask / lookup maps: lossy compression changes what they mean. A game overrides it with GameAdapter.isDataAsset(path). */
const DATA_ASSET = /normal|nrm|mask|spec|matcap|rough|metal|height|_orm|lut|distort|_ems/i;
export function isDataAsset(path) {
  const a = editor.adapter;
  if (a && typeof a.isDataAsset === 'function') { try { return !!a.isDataAsset(path); } catch (e) { console.warn('GameAdapter.isDataAsset', e); } }
  return DATA_ASSET.test(path);
}

// Global settings (studio-wide, core/studio-settings.js: settings.assetGlobal = { image?: { q, scale }, imageRules?: [{ path, pref }], audio?: { gain, mono, kbps } }):
// applied to every image / audio file the open scenario uses (GameAdapter.assetManifest) that has no edit of its own; data maps (normal, mask ...) never get the
// global image setting. A rule (path prefix of a folder) replaces the global image level for the files under it (pref null = keep the original bytes). A per-file edit wins.
export const IMAGE_PRESETS = { orig: null, balanced: { q: 82, scale: 1 }, small: { q: 70, scale: 0.75 }, tiny: { q: 55, scale: 0.5 } };
export const AUDIO_PRESETS = { orig: null, balanced: { gain: 1, mono: false, kbps: 64 }, small: { gain: 1, mono: true, kbps: 32 }, tiny: { gain: 1, mono: true, kbps: 16 } };
export const globalOf = (kind) => ((editor.settings.assetGlobal || {})[kind]) || null;
/** the global image setting of one file: the first rule whose folder prefix matches, else the global level (`g` = an assetGlobal value, default the open one).
 *  Always absolute: the size is a share of the ORIGINAL (the full-resolution source when the pack kept one), not of the shipped file. */
export function globalImagePref(path, g = editor.settings.assetGlobal || {}) {
  const rule = (g.imageRules || []).find((r) => path.startsWith(r.path));
  const pref = rule ? rule.pref || null : g.image || null;
  return pref && { ...pref, absolute: true };
}
/** the setting that applies to a file: its own edit, else the global one of its kind (null = original bytes) */
export function effectivePref(path, used, prefs = ownPrefs()) {
  if (editor.adapter?.isFullQualityAsset?.(path)) return null;
  const own = prefs[path];
  if (own) return own;
  if (!used || !used.has(path)) return null;
  if (isImage(path)) return isDataAsset(path) ? null : globalImagePref(path);
  if (isAudio(path)) { const a = globalOf('audio'); return a ? { trim: null, ...a } : null; }
  return null;
}
export const assetUsageKey = () => JSON.stringify([
  editor.rev, editor.level?.map, editor.settings.quality?.assetTier,
  editor.settings.audio?.enabled, editor.settings.audio?.bgm, editor.settings.backgroundImage,
]);
let usedCache = {};
/** Images and audio the export actually packs, including the UI document. */
export async function usedFiles() {
  const bank = editor.assets?.bank, level = editor.level, settings = editor.settings;
  const key = assetUsageKey(), uiDoc = settings.uiDoc;
  if (usedCache.key === key && usedCache.uiDoc === uiDoc && usedCache.bank === bank) return usedCache.files;
  let files = [];
  if (bank && level) {
    try { files = (await collectAssets({ level, settings, bank, prune: false })).paths; }
    catch (e) { console.warn('assetManifest', e); }
  }
  const result = new Set(files.filter((p) => isImage(p) || isAudio(p)));
  usedCache = { key, uiDoc, bank, files: result };
  return result;
}

const originals = new Map();   // path -> original bytes
const cache = new Map();       // key -> processed bytes
let seq = 0, dirty = false;
/** version bumps when the bank changed; errors[path] = why the last edit of a file could not be applied (the file then keeps its original bytes) */
export const fx = { version: 0, errors: {}, pick: null, busy: 0 };
/** another panel (Optimize) asks the Assets panel to open one file: kept in fx.pick until the panel mounts / reads it, and announced as the topic 'assets.pick' */
export function selectAsset(path) { fx.pick = path; editor.emit('assets.pick', { path }); }

/** original bytes of a bank file (before any edit) */
export async function originalOf(path) {
  if (originals.has(path)) return originals.get(path);
  return editor.assets.bank.bytes(path);
}

export function hasEditableImageSource(path) {
  const bank = editor.assets?.bank;
  return !!bank && !editor.adapter?.isFullQualityAsset?.(path) &&
    (bank.has(imageSourcePath(path)) || (serverAudio() && bank.index?.has(path)));
}

export const editableImageSource = (path) => hasEditableImageSource(path)
  ? editor.assets.bank.bytes(imageSourcePath(path)) : originalOf(path);

export async function processImage(src, { q = 100, scale = 1, absolute = false } = {}) {
  const bmp = await createImageBitmap(new Blob([src]));
  if (absolute && q === 100 && scale === 1) {
    const { width: w, height: h } = bmp;
    bmp.close();
    return { bytes: src, w, h };
  }
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * scale)); cv.height = Math.max(1, Math.round(bmp.height * scale));
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); if (bmp.close) bmp.close();
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/webp', Math.min(1, Math.max(0.01, q / 100))));
  if (!blob || blob.type !== 'image/webp') throw new Error('this browser cannot encode WebP');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: cv.width, h: cv.height };
}

export async function decodeAudio(src) {
  const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
  return ctx.decodeAudioData(src.slice().buffer);
}

/** Ogg Opus needs the WebCodecs AudioEncoder (Chromium: Chrome, Edge; not Firefox / Safari) */
let opusProbe = null;
export function opusSupported() {
  if (!opusProbe) opusProbe = typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined' ? Promise.resolve(false)
    : AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 48000 }).then((r) => !!(r && r.supported), () => false);
  return opusProbe;
}

async function encodeOpus(pcm, ch, kbps) {   // pcm: [Float32Array] per channel, 48 kHz
  if (!(await opusSupported())) throw new Error('this browser has no WebCodecs Opus encoder (use Chrome or Edge)');
  const packets = []; let preSkip = 312, err = null;
  const enc = new AudioEncoder({ output: (c, meta) => {
    const d = meta && meta.decoderConfig && meta.decoderConfig.description;
    if (d && packets.length === 0) { const h = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d); if (h.length >= 12) preSkip = h[10] | (h[11] << 8); }
    const u = new Uint8Array(c.byteLength); c.copyTo(u); packets.push(u);
  }, error: (e) => { err = e; } });
  enc.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: ch, bitrate: kbps * 1000 });
  const N = pcm[0].length;
  for (let s = 0; s < N && !err; s += FRAME) {
    const data = new Float32Array(FRAME * ch);   // planar, zero padded after the end
    for (let c = 0; c < ch; c++) data.set(pcm[c].subarray(s, Math.min(N, s + FRAME)), c * FRAME);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: FRAME, numberOfChannels: ch, timestamp: Math.round(s / 48000 * 1e6), data });
    enc.encode(ad); ad.close();
  }
  await enc.flush(); enc.close();
  if (err) throw err;
  return oggOpus(packets, ch, preSkip);
}
/** 16-bit PCM WAV of planar float channels (the Opus-less fallback of processAudio) */
function encodeWav(pcm, rate) {
  const ch = pcm.length, N = pcm[0].length, out = new Uint8Array(44 + N * ch * 2), dv = new DataView(out.buffer);
  const tag = (o, t) => { for (let i = 0; i < 4; i++) out[o + i] = t.charCodeAt(i); };
  tag(0, 'RIFF'); dv.setUint32(4, 36 + N * ch * 2, true); tag(8, 'WAVE'); tag(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
  dv.setUint16(22, ch, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  tag(36, 'data'); dv.setUint32(40, N * ch * 2, true);
  let o = 44;
  for (let i = 0; i < N; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, pcm[c][i])); dv.setInt16(o, v < 0 ? v * 32768 : v * 32767, true); o += 2; }
  return out;
}
export const KBPS = [96, 64, 48, 32, 24, 16, 12, 8];

/**
 * trim / mono / gain, then Ogg Opus at `kbps`. The result is smaller than `orig` (the original bytes): the bitrate steps down until it is,
 * and if even the lowest does not fit the original is kept ({ kept: true }).
 */
export async function processAudio(buf, { trim, gain = 1, mono = false, kbps = 48 } = {}, orig = null) {   // trim null = the whole clip
  const s = Math.max(0, trim ? trim[0] : 0), e = Math.min(buf.duration, trim ? trim[1] : buf.duration);
  if (!(e > s)) throw new Error('Trim is outside the clip');
  const dur = e - s;
  const ch = mono ? 1 : Math.min(2, buf.numberOfChannels);
  // No WebCodecs Opus (plain-HTTP page = no secure context, Firefox, Safari): trim / gain / mono still work, written as a 16-bit WAV at 22.05 kHz
  // (bigger than Opus, but never blocks an export; the Ogg/Opus path below is used whenever the browser can encode it).
  const wav = !(await opusSupported()), rate = wav ? 22050 : 48000, n = Math.max(1, Math.round(dur * rate));
  const oc = new OfflineAudioContext(ch, n, rate), src = oc.createBufferSource(), g = oc.createGain();
  src.buffer = buf; g.gain.value = gain; src.connect(g); g.connect(oc.destination); src.start(0, s, dur);
  const out = await oc.startRendering(), pcm = []; for (let c = 0; c < ch; c++) pcm.push(out.getChannelData(c));
  if (wav) {
    const bytes = encodeWav(pcm, rate);
    return orig && bytes.length >= orig.length ? { bytes: orig, duration: buf.duration, kbps: 0, kept: true } : { bytes, duration: dur, kbps: 0, wav: true };
  }
  for (const k of KBPS.filter((x) => x <= kbps)) {
    const bytes = await encodeOpus(pcm, ch, k);
    if (!orig || bytes.length < orig.length) return { bytes, duration: dur, kbps: k };
  }
  return { bytes: orig, duration: buf.duration, kbps: 0, kept: true };
}

/**
 * The bytes a file gets under `pref` (the one function behind the bank, the Assets panel numbers and the Optimize estimates, so they agree).
 * `fit` = the setting comes from a global level / preset, not from the file's own edit: it must never make the file bigger (an image or sound the
 * project already ships small stays as it is). A file's own edit is applied as asked; a shared-audio edit keeps the bitrate asked for.
 */
export async function make(path, orig, pref, fit = false) {
  const key = `${path}|${orig.length}|${JSON.stringify(pref)}|${fit ? 1 : 0}`;
  if (cache.has(key)) return cache.get(key);
  let out = orig;
  try {
    if (isImage(path)) {
      out = (await processImage(pref.absolute ? await editableImageSource(path) : orig, pref)).bytes;
      if (fit && out.length >= orig.length) out = orig;
    } else if (isAudio(path)) out = (await processAudio(await decodeAudio(orig), pref, pref.trim || (sharedAudioEnabled() && !fit) ? null : orig)).bytes;   // shared audio edit: the bitrate asked for, never stepped down to fit the source
    delete fx.errors[path];
  } catch (err) { console.warn('asset edit failed', path, err); fx.errors[path] = String((err && err.message) || err); return orig; }
  cache.set(key, out);
  if (cache.size > 64) cache.delete(cache.keys().next().value);
  return out;
}

/** put the edited bytes of every settings.assetPrefs entry into the bank (and the originals back for entries that were removed) */
export async function syncAssetPrefs() {
  fx.busy++; editor.emit('assetfx.busy', { busy: fx.busy });      // fx.busy > 0 while the bank is being rewritten: a size measured now would mix old and new bytes (Optimize waits)
  try { await sharedReady; await syncRun(); } finally { fx.busy--; editor.emit('assetfx.busy', { busy: fx.busy }); }
}
async function syncRun() {
  const bank = editor.assets && editor.assets.bank;
  if (!bank) return;
  const my = ++seq, used = await usedFiles();
  if (my !== seq) return;
  const want = new Map(), own = ownPrefs();
  for (const p of new Set([...Object.keys(own), ...used])) {
    if (!bank.has(p)) continue;
    const pref = effectivePref(p, used, own);
    if (pref) want.set(p, pref);
  }
  for (const [p, o] of [...originals]) if (!want.has(p)) { bank.set(p, o); originals.delete(p); delete fx.errors[p]; dirty = true; }
  for (const [p, pref] of want) {
    if (!bank.has(p) && !bank.baseUrl) continue;
    if (!originals.has(p)) { try { originals.set(p, await bank.bytes(p)); } catch (e) { fx.errors[p] = String(e.message || e); continue; } }
    const out = await make(p, originals.get(p), pref, !own[p]);
    if (my !== seq) return;   // a newer sync started: it applies the final state and announces it
    if (bank.files.get(p) !== out) { bank.set(p, out); dirty = true; }
  }
  if (dirty) { dirty = false; fx.version++; editor.emit('assetfx', { version: fx.version }); }
}

export async function prepareSharedAudio() {
  if (!sharedAudioEnabled()) return;
  await syncAssetPrefs();
  await audioWrites;
  const paths = Object.entries(ownPrefs()).filter(([p, pref]) => pref?.trim && isAudio(p) && fx.errors[p]);
  if (paths.length) throw new Error(paths.map(([p]) => `${p}: ${fx.errors[p]}`).join('; '));
}

/** follow settings.assetPrefs: a document load (full) or an edit / undo of the key re-applies the bank */
export function startAssetFx() {
  const bank = editor.assets?.bank;
  if (sharedAudioEnabled() && bank) {
    sharedReady = (async () => {
      if (bank.has('unity/audio.json')) audioPaths = audioVariants(await bank.json('unity/audio.json'));
      if (!serverAudio()) {
        if (bank.has('shared-audio.json')) audioPrefs = { ...await bank.json('shared-audio.json'), ...audioPrefs };
        return;
      }
      const res = await fetch(AUDIO_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const disk = await res.json();
      // Recover edits made before the running server supported the shared-audio API.
      for (const [path, pref] of Object.entries(audioPrefs)) {
        if (!Object.hasOwn(disk, path) && !Object.hasOwn(pendingAudio, path)) pendingAudio[path] = pref;
      }
      audioPrefs = { ...disk, ...pendingAudio };
      const saved = saveAudioLocally();
      for (const [path, pref] of Object.entries(pendingAudio)) queueAudioWrite(path, pref, saved);
    })().catch((err) => console.warn('Could not load shared audio settings', err));
  }
  editor.on('settings', (e) => { if (!e || e.full || /^(assetPrefs|assetGlobal|quality|audio|uiDoc|backgroundImage)/.test(e.path || '')) syncAssetPrefs(); });
  editor.on('level', () => { if (globalOf('image') || globalOf('audio')) syncAssetPrefs(); });   // another map / scenario uses other files
  syncAssetPrefs();
}

/** set the global image / audio setting (null = originals): studio-wide, kept across scenarios and presets (one undo step) */
export function setGlobal(kind, pref, label) {
  const g = { ...(editor.settings.assetGlobal || {}) };
  if (pref) g[kind] = pref; else delete g[kind];
  setStudio('assetGlobal', Object.keys(g).length ? g : undefined, label);
}

/** sizes before / after the global setting over the used files of a kind (own edits count as they are); onProgress(done, total) */
export async function measureGlobal(kind, pref, onProgress = () => {}) {
  const used = [...(await usedFiles())].filter(kind === 'image' ? isImage : isAudio), own = ownPrefs();
  let before = 0, after = 0, n = 0, skipped = 0;
  for (const p of used) {
    const orig = await originalOf(p);
    before += orig.length;
    const g = { ...(editor.settings.assetGlobal || {}), [kind]: pref };   // the draft level, the rules of the folders still apply
    const pr = editor.adapter?.isFullQualityAsset?.(p) ? null : own[p] || (kind === 'image' && isDataAsset(p) ? null : kind === 'image' ? globalImagePref(p, g) : pref ? { trim: null, ...pref } : null);
    if (!own[p] && kind === 'image' && isDataAsset(p)) skipped++;
    after += pr ? (await make(p, orig, pr, !own[p])).length : orig.length;
    onProgress(++n, used.length);
  }
  return { files: used.length, before, after, skipped };
}

/** write one entry (pref undefined = reset the file); one undo step per file while it is being dragged */
export function setPref(path, pref, label) {
  if (isAudio(path) && sharedAudioEnabled()) {
    const key = audioAssetKey(path);
    const previous = ownPrefs()[path] ?? null, value = pref ?? null;
    if (JSON.stringify(previous) === JSON.stringify(value)) return;
    const write = (next) => {
      audioPrefs = { ...audioPrefs, [key]: next };
      if (serverAudio()) pendingAudio[key] = next;
      const saved = saveAudioLocally();
      if (serverAudio()) queueAudioWrite(key, next, saved);
      else if (!saved) editor.toast(t('al.sharedSaveFail'), { kind: 'error' });
      editor.emit('settings', { path: 'assetPrefs', kind: 'patch' });
    };
    editor.exec(label, () => write(value), () => write(previous));
    return;
  }
  const all = { ...(editor.settings.assetPrefs || {}) };
  if (pref) all[path] = pref; else delete all[path];
  editor.patch('settings', 'assetPrefs', Object.keys(all).length ? all : undefined, { label, coalesce: 'ap.' + path });
}
