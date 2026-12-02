// Movie recorders (recorder.mjs rules, panel Recorder.jsx): START records every enabled recorder at once, one file each, from ONE run of the game.
// WebCodecs path (after the portable video-recorder-4k module): no screen capture. The game loop calls our tap around each frame (src/playable/host.js
// `recorder`: gate / before / after); right after the frame is drawn every recorder copies ITS canvas into a canvas of its output size, adds the HUD
// (hud.js, vector), and encodes a VideoFrame (H.264 MP4, VP8 WebM). Real 4K: while recording, the game (renderSize) and the PlayTest copies (forceSize)
// draw at the output size, the screen shows them scaled down. Constant frame rate: every drawn frame advances the game by exactly 1/fps, so a slow
// 4K frame makes the take slower, never the video. Sound: the game reports its sounds (audio.tap), stamped with the video time, mixed and encoded at STOP.
// Sources: "Game View" = the first PlayTest tab; "Targeted Camera" = the tab that shows camera N (a copy is opened when none does).
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { layout } from '../../shell/layout/store.js';
import { detachedDocs } from '../../shell/layout/windows.jsx';
import { ensureDir, writeToDir } from './outdir.js';
import { instIds, camOf, setCam, cloneInst, hudOf, ROOT } from '../playtest/insts.js';
import { hosts } from '../playtest/host.js';
import { viewers } from '../playtest/viewer.js';
import { ve } from './state.js';
import { resolveSize, bitrate, expandWildcards, loadRecorder, saveRecorder, normalizeRecorder, RES_LABEL } from './recorder.mjs';
import { muxMp4, muxWebm } from './mux.mjs';
import { createHud } from './hud.js';
import { createAudioLog, pickAudio, encodeAudio } from './recaudio.js';

export const COUNTDOWN = 3;                       // seconds
export const rec = { state: 'idle', count: 0 };   // idle | count | rec | save
export const recorder = loadRecorder(globalThis.localStorage);
/** change the recorder settings: fn(recorder), then validate, save, notify ('recorder') */
export function patchRec(fn) {
  fn(recorder);
  Object.assign(recorder, normalizeRecorder(recorder));
  if (!saveRecorder(globalThis.localStorage, recorder)) editor.toast(t('ve.save.fail'), { kind: 'warning' });
  editor.emit('recorder');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const set = (state, count = 0) => { rec.state = state; rec.count = count; editor.emit('ve'); };

/** the names of what this browser lacks for recording ([] = can record) */
export function missingFeatures() {
  const miss = [];
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') miss.push('WebCodecs VideoEncoder');
  return miss;
}

// ---------------------------------------------------------------- encoders
const AVC_LEVELS = ['34', '33', '32', '2a', '28', '1f'];   // 5.2 (4K 60 fps) ... 3.1: the first one this browser takes at this size
/** the first VideoEncoder config this browser runs for the codec at this size / rate, or null */
export async function pickEncoder(codec, w, h, fps, bps) {
  if (typeof VideoEncoder === 'undefined') return null;
  const list = codec === 'webm' ? [{ codec: 'vp8' }] : AVC_LEVELS.map((l) => ({ codec: `avc1.6400${l}`, avc: { format: 'avc' } }));
  for (const c of list) {
    const config = { ...c, width: w, height: h, bitrate: bps, framerate: fps };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch (e) { /* unknown codec string */ }
  }
  return null;
}
// MP4 support of this browser (H.264 at 1080x1920 30 fps), probed once: the panel's warning
let probe = { mp4: true };
if (typeof VideoEncoder !== 'undefined') pickEncoder('mp4', 1080, 1920, 30, 8e6).then((c) => { probe = { mp4: !!c }; editor.emit('recorder'); });
/** the container each codec gets in this browser: { mp4: { ext, fellBack }, webm: ... } */
export const codecSupport = () => ({ mp4: probe.mp4 ? { ext: 'mp4', fellBack: false } : { ext: 'webm', fellBack: true }, webm: { ext: 'webm', fellBack: false } });

// ---------------------------------------------------------------- sources
const projectName = () => { const A = editor.adapter; return (editor.ad && editor.ad.title) || (A.levelId && editor.level ? A.levelId(editor.level) : '') || editor.levelName; };
const camName = (id) => (ve.cams.find((c) => c.id === id) || ve.cams[0]).name;
/** the frame of a PlayTest tab, wherever it shows: the main window or a popup of its own (each has its own document) */
export function screenOf(inst) {
  const sel = `[data-fs="playtest-screen"][data-inst="${inst}"]`;
  for (const d of [document, ...detachedDocs()]) { const el = d.querySelector(sel); if (el) return el; }
  return null;
}

/** the PlayTest tab a recorder looks at (revealed / opened), once its picture is there; null when it never showed */
async function instFor(item) {
  let inst = ROOT;
  if (item.source === 'camera') {
    inst = instIds().find((id) => camOf(id) === item.camId) || null;
    if (!inst) { inst = cloneInst(ROOT); if (inst) { setCam(inst, item.camId); editor.emit('ve'); } }
    if (!inst) inst = ROOT;
  }
  if (!screenOf(inst)) layout.reveal(inst);
  const ready = () => { const root = hosts.get(ROOT); if (!root || !root.game || !screenOf(inst)) return false; return inst === ROOT || !!(viewers.get(inst) && viewers.get(inst).v); };
  for (let i = 0; i < 80 && !ready(); i++) await sleep(100);
  return ready() ? inst : null;
}

const save = (bytes, mime, file) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: mime }));
  a.download = file;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
};

// ---------------------------------------------------------------- the take
let take = null;

/** a finished file to the chosen folder (a new name when it exists), else a download; reports where it actually went. */
async function deliver(dir, bytes, mime, file) {
  if (dir) {
    try { return { name: await writeToDir(dir, bytes, file), inDir: true }; } catch (e) { editor.toast(t('rc.dir.fail', { msg: String((e && e.message) || e) }), { kind: 'warning' }); }
  }
  save(bytes, mime, file);
  return { name: file, inDir: false };
}

/** STOP: unhook, restore the sizes, flush, mix the sound, mux, write to the output folder (asked once, then remembered) or download, Take + 1.
 *  `win` = the window of the click: the folder prompt needs that window's gesture, and the panel may be in a popup. */
export async function stopRecording(win) {
  const k = take;
  if (!k || k.stopping) return;
  k.stopping = true;
  set('save');
  k.unhook();
  try {
    const dir = await ensureDir(win || window);   // first: right after the click, while its gesture is valid
    await k.idle();
    const seconds = k.variable ? (k.startReal < 0 ? 0 : (performance.now() - k.startReal) / 1000) : k.frames / k.fps;
    let pcm = null;
    if (k.audio && k.audio.count) { try { pcm = await k.audio.render(Math.max(0.05, seconds)); } catch (e) { editor.toast(t('rc.audio.fail', { msg: String(e.message || e) }), { kind: 'warning' }); } }
    const coded = new Map(), names = [];
    let allInDir = !!dir;
    for (const r of k.runs) {
      await r.encoder.flush(); r.encoder.close();
      if (r.error) throw r.error;
      if (!r.samples.length) continue;
      for (let i = 0; i < r.samples.length; i++) { const nx = r.samples[i + 1]; r.samples[i].durUs = nx ? nx.tsUs - r.samples[i].tsUs : (r.samples[i - 1] ? r.samples[i - 1].durUs : Math.round(1e6 / k.fps)); }
      let audio = null;
      if (pcm && r.item.audio) {
        const cfg = await pickAudio(r.ext);
        if (cfg) { if (!coded.has(cfg.codec)) coded.set(cfg.codec, await encodeAudio(pcm, cfg)); audio = coded.get(cfg.codec); }
        else editor.toast(t('rc.audio.none'), { kind: 'warning' });
      }
      const file = r.ext === 'webm'
        ? muxWebm({ width: r.w, height: r.h, samples: r.samples, audio })
        : muxMp4({ width: r.w, height: r.h, fps: k.fps, avcC: r.avcC, samples: k.variable ? r.samples : r.samples.map(({ data, key }) => ({ data, key })), audio });
      const delivered = await deliver(dir, file, r.ext === 'webm' ? 'video/webm' : 'video/mp4', r.file);
      names.push(delivered.name); allInDir = allInDir && delivered.inDir;
    }
    patchRec((rr) => { for (const x of k.runs) { const it = rr.items.find((q) => q.id === x.item.id); if (it) it.take++; } });
    editor.toast(names.length ? t(allInDir ? 've.rec.savedTo' : 've.rec.saved', { name: names.join(', '), dir: dir ? dir.name : '' }) : t('rc.empty.take'), { kind: names.length ? 'success' : 'warning' });
  } catch (e) {
    editor.toast(String((e && e.message) || e), { kind: 'error' });
  } finally {
    for (const r of k.runs) if (r.encoder.state !== 'closed') r.encoder.close();
    take = null; set('idle');
  }
}

export async function startRecording() {
  if (rec.state !== 'idle') return;
  const miss = missingFeatures();
  if (miss.length) { editor.toast(t('ve.rec.unsupported', { what: miss.join(', ') }), { kind: 'error' }); return; }
  if (!editor.level) { editor.toast(t('ve.rec.nolevel'), { kind: 'warning' }); return; }
  const items = recorder.items.filter((i) => i.on);
  if (!items.length) { editor.toast(t('rc.none'), { kind: 'warning' }); return; }
  set('count', 0);   // preparing: the button is busy while the tabs open
  let k = null;
  try {
    const insts = [];
    for (const item of items) { const inst = await instFor(item); if (!inst) { set('idle'); editor.toast(t('ve.rec.noframe'), { kind: 'warning' }); return; } insts.push(inst); }
    const root = hosts.get(ROOT), g = root.game, fps = recorder.fps;
    k = { g, fps, variable: recorder.playback === 'variable', runs: [], frames: 0, startReal: -1, busy: null, stopping: false, audio: null, hud: null, sized: [] };
    // output sizes; each PlayTest tab draws at the largest size asked of it
    const want = new Map();
    for (let i = 0; i < items.length; i++) {
      const item = items[i], inst = insts[i], el = screenOf(inst), dpr = (el.ownerDocument.defaultView || window).devicePixelRatio || 1;
      const [w, h] = resolveSize(item.res, Math.round(el.clientWidth * dpr), Math.round(el.clientHeight * dpr));   // dpr of the window that shows the frame
      let ext = item.codec === 'webm' ? 'webm' : 'mp4', config = await pickEncoder(ext, w, h, fps, bitrate(w, h, fps, item.quality));
      if (!config && ext === 'mp4') { ext = 'webm'; config = await pickEncoder('webm', w, h, fps, bitrate(w, h, fps, item.quality)); if (config) editor.toast(t('rc.fallback', { name: item.name }), { kind: 'warning' }); }
      if (!config) throw new Error(t('rc.nocodec', { name: item.name, w, h, fps }));
      const ctxName = { recorder: item.name, take: item.take, project: projectName(), product: (editor.ad && editor.ad.title) || projectName(), scene: editor.levelName || '', resolution: `${w}x${h}`, camera: item.source === 'camera' ? camName(item.camId) : 'GameView', fps };
      const run = { item, inst, w, h, ext, config, file: `${expandWildcards(item.fileName, ctxName)}.${ext}`, samples: [], avcC: null, error: null, out: null, ctx: null, encoder: null,
        hud: !ve.hideUi && (inst === ROOT || hudOf(inst)), fw: Math.max(1, el.clientWidth), fh: Math.max(1, el.clientHeight) };   // fw x fh: the frame the HUD is laid out for
      run.out = document.createElement('canvas'); run.out.width = w; run.out.height = h; run.ctx = run.out.getContext('2d');
      run.encoder = new VideoEncoder({
        output(chunk, meta) {
          if (meta && meta.decoderConfig && meta.decoderConfig.description) { const d = meta.decoderConfig.description; run.avcC = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)) : new Uint8Array(d.slice(0)); }
          const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
          run.samples.push({ data, key: chunk.type === 'key', tsUs: chunk.timestamp, durUs: 0 });
        },
        error(e) { run.error = e; },
      });
      run.encoder.configure(config);
      k.runs.push(run);
      const cur = want.get(inst); if (!cur || w * h > cur.w * cur.h) want.set(inst, { w, h });
    }
    k.unhook = () => {
      if (g.recorder === k.tap) g.recorder = null;
      if (g.audio && typeof g.audio.tap === 'function') g.audio.tap(null);
      for (const inst of k.sized) { if (inst === ROOT) { g.renderSize = null; g.resize(); } else { const v = viewers.get(inst); if (v) { v.forceSize = null; v.hold = false; } } }
      if (k.hud) k.hud.dispose();
    };
    k.idle = async () => { for (let i = 0; i < 200 && k.busy; i++) await k.busy; };
    for (let n = COUNTDOWN; n > 0; n--) { set('count', n); await sleep(1000); }
    if (root.game !== g) throw new Error(t('ve.rec.noframe'));
    for (const [inst, s] of want) {
      k.sized.push(inst);
      if (inst === ROOT) { g.renderSize = s; g.resize(); } else { const v = viewers.get(inst); if (v) { v.forceSize = s; v.hold = true; } }
    }
    if (k.runs.some((r) => r.hud)) k.hud = await createHud(screenOf(ROOT), g.gl && g.gl.domElement, g.docUi && typeof g.docUi.mirror === 'function' ? g.docUi : null);
    k.clock = 0;   // before the audio tap: it reports the music already playing at once
    if (k.runs.some((r) => r.item.audio) && g.audio && typeof g.audio.tap === 'function') {
      k.audio = createAudioLog();
      if (g.audio.unlock) g.audio.unlock();
      g.audio.tap((e) => k.audio.add(e, k.clock));
    }
    const minGap = recorder.capFps ? 1000 / fps : 0;
    let lastDraw = 0;
    const st = globalThis.__recorderStats = { frames: 0, gated: 0, queue: 0, hudMs: 0, drawMs: 0 };   // test / debug probe
    const capture = async (now) => {
      const t0 = performance.now();
      const ts = k.variable ? Math.round((now - k.startReal) * 1000) : Math.round(k.frames * 1e6 / fps);
      // the 3D first, in this task: the WebGL buffer of the game is cleared once the task yields (await)
      const drawn = k.runs.map((r) => {
        if (r.error) return false;
        const src = r.inst === ROOT ? g.gl.domElement : (viewers.get(r.inst) && viewers.get(r.inst).renderNow());
        if (!src) return false;
        const c = r.ctx;
        c.save(); if (r.item.flipY) { c.translate(0, r.h); c.scale(1, -1); }
        c.drawImage(src, 0, 0, r.w, r.h); c.restore();
        return true;
      });
      const huds = new Map();   // one HUD image per frame size: a recorder whose frame has another aspect gets the HUD laid out for it
      if (k.hud) for (let i = 0; i < k.runs.length; i++) { const r = k.runs[i], key = r.fw + 'x' + r.fh; if (drawn[i] && r.hud && !huds.has(key)) huds.set(key, await k.hud.snapshot(r.fw, r.fh)); }
      const t1 = performance.now(); st.hudMs += t1 - t0;
      for (let i = 0; i < k.runs.length; i++) {
        const r = k.runs[i];
        if (!drawn[i]) continue;
        const c = r.ctx, hud = huds.get(r.fw + 'x' + r.fh);
        if (hud && r.hud) { c.save(); if (r.item.flipY) { c.translate(0, r.h); c.scale(1, -1); } c.drawImage(hud, 0, 0, r.w, r.h); c.restore(); }
        const frame = new VideoFrame(r.out, { timestamp: ts, duration: k.variable ? undefined : Math.round(1e6 / fps) });
        r.encoder.encode(frame, { keyFrame: k.frames % Math.max(1, Math.round(2 * fps)) === 0 });
        frame.close();
      }
      k.frames++; st.frames = k.frames; st.drawMs += performance.now() - t1;
      if (k.runs.every((r) => r.error)) throw k.runs[0].error;
    };
    k.tap = {
      fixedStep: k.variable ? 0 : 1 / fps,
      gate(now) {
        if (k.busy || k.stopping) { st.gated++; return true; }
        if (k.runs.some((r) => r.encoder.encodeQueueSize > 4)) { st.queue++; return true; }
        return k.variable && minGap > 0 && lastDraw > 0 && now - lastDraw < minGap - 2;
      },
      before() { k.clock = k.variable ? (k.startReal < 0 ? 0 : (performance.now() - k.startReal) / 1000) : k.frames / fps; },
      after(dt, now) {
        lastDraw = now;
        if (k.stopping) return;
        if (k.startReal < 0) k.startReal = now;
        k.busy = capture(now).catch((e) => { editor.toast(String((e && e.message) || e), { kind: 'error' }); stopRecording(); }).finally(() => { k.busy = null; });
      },
    };
    take = k;
    g.recorder = k.tap;
    set('rec');
  } catch (e) {
    if (k) { try { if (k.unhook) k.unhook(); } catch (x) { /* half built */ } for (const r of k.runs) if (r.encoder && r.encoder.state !== 'closed') r.encoder.close(); }
    take = null; set('idle');
    editor.toast(String((e && e.message) || e), { kind: 'error' });
  }
}
export const resLabel = (r) => RES_LABEL[r] || r;
