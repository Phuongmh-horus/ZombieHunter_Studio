// Asset quality (images, audio): per-file edits kept in settings.assetPrefs[path] and applied to the studio's asset bank itself, so the viewport, the playtest and the
// Publish export all read the edited bytes. The original bytes stay in `originals` (every edit starts from them; removing an entry puts them back).
//   image: { q: 1..100 WebP quality, scale: 0.1..1 }     audio: { trim: [startSec, endSec], gain, mono, kbps }  (output: Ogg Opus, never bigger than the original)
// An edited image keeps its bank path (a .png path holds WebP bytes: <img>, createImageBitmap and the loaders sniff the content); an edited audio file is Ogg Opus under its path.
// shortcut: the command line exporter (node: no canvas, no WebCodecs) packs the original bytes and drops assetPrefs from the ad's settings; upgrade by a node encoder (sharp, libopus) when the CLI has to match the studio.
import { editor } from '../../core/editor.js';
import { oggOpus, FRAME } from './ogg.mjs';

export const isImage = (p) => /\.(webp|png|jpe?g)$/i.test(p);
export const isAudio = (p) => /\.(ogg|mp3|wav|m4a)$/i.test(p);
/** normal / mask / lookup maps: lossy compression changes what they mean. A game overrides it with GameAdapter.isDataAsset(path). */
const DATA_ASSET = /normal|nrm|mask|spec|matcap|rough|metal|height|_orm|lut|distort|_ems/i;
export function isDataAsset(path) {
  const a = editor.adapter;
  if (a && typeof a.isDataAsset === 'function') { try { return !!a.isDataAsset(path); } catch (e) { console.warn('GameAdapter.isDataAsset', e); } }
  return DATA_ASSET.test(path);
}

// Global settings (settings.assetGlobal = { image?: { q, scale }, audio?: { gain, mono, kbps } }): applied to every image / audio file the open scenario
// uses (GameAdapter.assetManifest) that has no edit of its own; data maps (normal, mask ...) never get the global image setting. A per-file edit wins.
export const IMAGE_PRESETS = { orig: null, balanced: { q: 82, scale: 1 }, small: { q: 70, scale: 0.75 }, tiny: { q: 55, scale: 0.5 } };
export const AUDIO_PRESETS = { orig: null, balanced: { gain: 1, mono: false, kbps: 64 }, small: { gain: 1, mono: true, kbps: 32 }, tiny: { gain: 1, mono: true, kbps: 16 } };
export const globalOf = (kind) => ((editor.settings.assetGlobal || {})[kind]) || null;
/** the setting that applies to a file: its own edit, else the global one of its kind (null = original bytes) */
export function effectivePref(path, used) {
  const own = (editor.settings.assetPrefs || {})[path];
  if (own) return own;
  if (!used || !used.has(path)) return null;
  if (isImage(path)) return isDataAsset(path) ? null : globalOf('image');
  if (isAudio(path)) { const a = globalOf('audio'); return a ? { trim: null, ...a } : null; }
  return null;
}
let usedCache = { key: '', files: new Set() };
/** image + audio files the open scenario ships (what the global setting may touch); cached per level revision and asset tier */
export async function usedFiles() {
  const bank = editor.assets && editor.assets.bank, c = editor.compiled, A = editor.adapter;
  const key = `${editor.rev}|${JSON.stringify((editor.settings.quality || {}).assetTier || '')}|${editor.level && editor.level.map}`;
  if (usedCache.key === key) return usedCache.files;
  let files = [];
  if (bank && c && A && typeof A.assetManifest === 'function') { try { files = (await A.assetManifest(c, editor.settings || {}, { bank })).files || []; } catch (e) { console.warn('assetManifest', e); } }
  usedCache = { key, files: new Set(files.filter((p) => isImage(p) || isAudio(p))) };
  return usedCache.files;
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

export async function processImage(src, { q = 100, scale = 1 } = {}) {
  const bmp = await createImageBitmap(new Blob([src]));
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
export const KBPS = [96, 64, 48, 32, 24, 16, 12, 8];

/**
 * trim / mono / gain, then Ogg Opus at `kbps`. The result is smaller than `orig` (the original bytes): the bitrate steps down until it is,
 * and if even the lowest does not fit the original is kept ({ kept: true }).
 */
export async function processAudio(buf, { trim, gain = 1, mono = false, kbps = 48 } = {}, orig = null) {   // trim null = the whole clip
  const s = Math.max(0, trim ? trim[0] : 0), e = Math.min(buf.duration, trim ? trim[1] : buf.duration), dur = Math.max(0.02, e - s);
  const ch = mono ? 1 : Math.min(2, buf.numberOfChannels), n = Math.max(1, Math.round(dur * 48000));
  const oc = new OfflineAudioContext(ch, n, 48000), src = oc.createBufferSource(), g = oc.createGain();
  src.buffer = buf; g.gain.value = gain; src.connect(g); g.connect(oc.destination); src.start(0, s, dur);
  const out = await oc.startRendering(), pcm = []; for (let c = 0; c < ch; c++) pcm.push(out.getChannelData(c));
  for (const k of KBPS.filter((x) => x <= kbps)) {
    const bytes = await encodeOpus(pcm, ch, k);
    if (!orig || bytes.length < orig.length) return { bytes, duration: dur, kbps: k };
  }
  return { bytes: orig, duration: buf.duration, kbps: 0, kept: true };
}

async function make(path, orig, pref) {
  const key = `${path}|${orig.length}|${JSON.stringify(pref)}`;
  if (cache.has(key)) return cache.get(key);
  let out = orig;
  try {
    if (isImage(path)) out = (await processImage(orig, pref)).bytes;
    else if (isAudio(path)) out = (await processAudio(await decodeAudio(orig), pref, orig)).bytes;
    delete fx.errors[path];
  } catch (err) { console.warn('asset edit failed', path, err); fx.errors[path] = String((err && err.message) || err); out = orig; }
  cache.set(key, out);
  if (cache.size > 64) cache.delete(cache.keys().next().value);
  return out;
}

/** put the edited bytes of every settings.assetPrefs entry into the bank (and the originals back for entries that were removed) */
export async function syncAssetPrefs() {
  fx.busy++; editor.emit('assetfx.busy', { busy: fx.busy });      // fx.busy > 0 while the bank is being rewritten: a size measured now would mix old and new bytes (Optimize waits)
  try { await syncRun(); } finally { fx.busy--; editor.emit('assetfx.busy', { busy: fx.busy }); }
}
async function syncRun() {
  const bank = editor.assets && editor.assets.bank;
  if (!bank) return;
  const my = ++seq, used = await usedFiles();
  if (my !== seq) return;
  const want = new Map();
  for (const p of new Set([...Object.keys(editor.settings.assetPrefs || {}), ...used])) { const pref = effectivePref(p, used); if (pref) want.set(p, pref); }
  for (const [p, o] of [...originals]) if (!want.has(p)) { bank.set(p, o); originals.delete(p); delete fx.errors[p]; dirty = true; }
  for (const [p, pref] of want) {
    if (!bank.has(p) && !bank.baseUrl) continue;
    if (!originals.has(p)) { try { originals.set(p, await bank.bytes(p)); } catch (e) { fx.errors[p] = String(e.message || e); continue; } }
    const out = await make(p, originals.get(p), pref);
    if (my !== seq) return;   // a newer sync started: it applies the final state and announces it
    if (bank.files.get(p) !== out) { bank.set(p, out); dirty = true; }
  }
  if (dirty) { dirty = false; fx.version++; editor.emit('assetfx', { version: fx.version }); }
}

/** follow settings.assetPrefs: a document load (full) or an edit / undo of the key re-applies the bank */
export function startAssetFx() {
  editor.on('settings', (e) => { if (!e || e.full || /^(assetPrefs|assetGlobal|quality)/.test(e.path || '')) syncAssetPrefs(); });
  editor.on('level', () => { if (globalOf('image') || globalOf('audio')) syncAssetPrefs(); });   // another map / scenario uses other files
  syncAssetPrefs();
}

/** set the global image / audio setting (null = originals): one undo step */
export function setGlobal(kind, pref, label) {
  const g = { ...(editor.settings.assetGlobal || {}) };
  if (pref) g[kind] = pref; else delete g[kind];
  editor.patch('settings', 'assetGlobal', Object.keys(g).length ? g : undefined, { label });
}

/** sizes before / after the global setting over the used files of a kind (own edits count as they are); onProgress(done, total) */
export async function measureGlobal(kind, pref, onProgress = () => {}) {
  const used = [...(await usedFiles())].filter(kind === 'image' ? isImage : isAudio), own = editor.settings.assetPrefs || {};
  let before = 0, after = 0, n = 0, skipped = 0;
  for (const p of used) {
    const orig = await originalOf(p);
    before += orig.length;
    const pr = own[p] || (kind === 'image' && isDataAsset(p) ? null : pref ? (kind === 'audio' ? { trim: null, ...pref } : pref) : null);
    if (!own[p] && kind === 'image' && isDataAsset(p)) skipped++;
    after += pr ? (await make(p, orig, pr)).length : orig.length;
    onProgress(++n, used.length);
  }
  return { files: used.length, before, after, skipped };
}

/** write one entry (pref undefined = reset the file); one undo step per file while it is being dragged */
export function setPref(path, pref, label) {
  const all = { ...(editor.settings.assetPrefs || {}) };
  if (pref) all[path] = pref; else delete all[path];
  editor.patch('settings', 'assetPrefs', Object.keys(all).length ? all : undefined, { label, coalesce: 'ap.' + path });
}
