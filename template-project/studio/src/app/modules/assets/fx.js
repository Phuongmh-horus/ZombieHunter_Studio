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

const originals = new Map();   // path -> original bytes
const cache = new Map();       // key -> processed bytes
let seq = 0, dirty = false;
/** version bumps when the bank changed; errors[path] = why the last edit of a file could not be applied (the file then keeps its original bytes) */
export const fx = { version: 0, errors: {} };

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
export async function processAudio(buf, { trim, gain = 1, mono = false, kbps = 48 } = {}, orig = null) {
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
  const bank = editor.assets && editor.assets.bank;
  if (!bank) return;
  const prefs = editor.settings.assetPrefs || {}, my = ++seq;
  for (const [p, o] of [...originals]) if (!prefs[p]) { bank.set(p, o); originals.delete(p); delete fx.errors[p]; dirty = true; }
  for (const [p, pref] of Object.entries(prefs)) {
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
  editor.on('settings', (e) => { if (!e || e.full || /^assetPrefs/.test(e.path || '')) syncAssetPrefs(); });
  syncAssetPrefs();
}

/** write one entry (pref undefined = reset the file); one undo step per file while it is being dragged */
export function setPref(path, pref, label) {
  const all = { ...(editor.settings.assetPrefs || {}) };
  if (pref) all[path] = pref; else delete all[path];
  editor.patch('settings', 'assetPrefs', Object.keys(all).length ? all : undefined, { label, coalesce: 'ap.' + path });
}
