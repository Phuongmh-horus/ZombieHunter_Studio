// Profiler add-on, bundle entry (build/profiler.mjs -> one IIFE string). NOT part of an exported playable by default: the exporter puts it in the
// <head>, before the pack and the runtime, only when the build option is on (docs/PROFILER.md section 3). It records from the first line of
// the page: the boot steps and the memory at each of them, every frame (interval, work split by system, draw calls), a memory sample every second,
// and the ad / phase / error / user markers. Nothing leaves the page: the report is read through the handle, or copied from the overlay.
//   window.__plProf = { version, report({ frames = true, last }), sample(), mark(label), live(), open(), close(), toggle() }
// The button and the overlay inside the ad are src/profiler/overlay.js (step 3).
// Metric ids (A2, B13, C3 ...) are the ones of docs/PROFILER.md section 4. Times are ms from the navigation start, bytes are bytes.
import { r1, r2, summarize, fps, jank, FrameRing, bootTimeline, drawingBufferBytes, memoryTotal, fileKind } from './stats.mjs';
import { installHooks } from './hooks.js';
import { installRuntime } from './runtime.js';
import { installOverlay } from './overlay.js';

const w = window;
const perf = w.performance;
const now = perf && perf.now ? () => perf.now() : () => Date.now();
const T0 = now();

const FRAME_FIELDS = ['t', 'dt', 'work', 'sim', 'view', 'render', 'hud', 'steps', 'calls', 'tris', 'paused'];
const SLOTS = ['sim', 'view', 'render', 'hud'];
const MARKERS_MAX = 500, FILES_MAX = 300, SAMPLES_MAX = 600, TICK_MS = 16;

const frames = new FrameRing(1800, FRAME_FIELDS);         // ~30 s at 60 fps
const steps = new FrameRing(4000, ['ms']);                // E2: one row per sim step
const cur = { ts: 0, t0: 0, sim: 0, view: 0, render: 0, hud: 0, steps: 0 };
const stack = [];                                         // R.enter / R.exit: [start, time of the timed calls inside]
const blank = () => ({ n: 0, ms: 0, bytes: 0, maxMs: 0 });

const R = {
  now, t0: T0, late: false, frames, overlayCost: null,
  marks: {}, spans: {}, missing: [],
  gpu: { textures: 0, buffers: 0, renderbuffers: 0 },
  up: { boot: blank(), play: blank() },
  sh: { boot: { compile: blank(), link: blank(), wait: blank() }, play: { compile: blank(), link: blank(), wait: blank() } },
  audio: { clips: 0, ms: 0, pcm: 0 },
  blobs: { alive: 0, bytes: 0 },
  files: [], markers: [], bootMem: [], mem: [], packReads: [], ownLookup: false, ownBoot: false, isPaused: false,
  ctx: null, canvas: null, ctxType: '', ctxInfo: null, lost: 0,
  handle: null, game: null, bank: null, gl: null,
  first: null, frameHooked: false, selfMs: 0, sampleMs: 0, samples: 0, lastTs: 0, skipNext: false, phase: '',

  miss(what) { if (R.missing.indexOf(what) < 0) R.missing.push(what); },
  marker(kind, name, data) {
    if (R.markers.length >= MARKERS_MAX) R.markers.shift();
    const m = { t: r1(now()), kind, name: String(name).slice(0, 60) };
    if (data) m.data = data;
    R.markers.push(m);
  },
  /** boot (until the first frame is drawn) or play: shader and upload work after the boot is a hitch in a running game */
  stage() { return R.first ? 'play' : 'boot'; },

  /* hooks.js */
  onContext(canvas, ctx, type, t0, t1) {
    if (R.ctx) return;
    R.ctx = ctx; R.canvas = canvas; R.ctxType = type;
    R.span('webglContext', t0, t1);
    try {
      const a = ctx.getContextAttributes() || {};
      R.ctxInfo = { antialias: !!a.antialias, depth: a.depth !== false, stencil: !!a.stencil, samples: ctx.getParameter(ctx.SAMPLES) || 0 };
    } catch (e) { R.ctxInfo = { antialias: false, depth: true, stencil: false, samples: 0 }; }
    canvas.addEventListener('webglcontextlost', () => { R.lost++; R.marker('ctx', 'lost'); });
    canvas.addEventListener('webglcontextrestored', () => R.marker('ctx', 'restored'));
  },
  upload(ms, bytes) { const u = R.up[R.stage()]; u.n++; u.ms += ms; u.bytes += bytes; if (ms > u.maxMs) u.maxMs = ms; },
  shader(kind, ms) { const s = R.sh[R.stage()][kind]; s.n++; s.ms += ms; if (ms > s.maxMs) s.maxMs = ms; },
  audioDecoded(ms, bytes) { R.audio.clips++; R.audio.ms += ms; R.audio.pcm += bytes; },
  /** every read of the pack text: the one after the runtime mark is entry.js (start of the unpack step), earlier ones load modules (the catalog seam) */
  packLookup() {
    if (R.ownLookup) return;
    const t = now();
    if (!R.ownBoot && !R.marks.runtime) R.bootMark('runtime', t);            // no handle.boot (the generic entry): the first read of the pack stands for the runtime mark
    if (R.packReads.length < 8) R.packReads.push({ t: r1(t), stage: R.marks.runtime ? 'entry' : 'modules' });
    if (R.marks.runtime && !R.marks.packStart) R.marks.packStart = t;
  },

  /* runtime.js */
  bootMark(k, v) {
    if (!Number.isFinite(v)) return;
    R.marks[k] = v;
    R.marker('boot', k);
    R.bootSample(k);
    if (k === 'runtime') listenDom();                   // after the network's DOM gate (AppLovin: no DOM access before MRAID ready)
    if (k === 'frame') startSampler();
  },
  bootSample(tag) { if (R.bootMem.length < 40) R.bootMem.push(sample(tag)); },
  span(id, t0, t1) { R.spans[id] = { start: t0, end: t1 }; },
  /** an entry of the runtime's event log (handle.listeners): a marker, and the ad_ready moment from 'ready' */
  adEvent(e) {
    if (!e || !e.type) return;
    if (e.type === 'ready' && !R.marks.adReady) R.marks.adReady = now();
    R.marker('ad', e.type, null);
  },
  fileRead(p) { if (R.files.length < FILES_MAX && !R.files.some((f) => f.path === p)) R.files.push({ path: String(p), t: r1(now()) }); },
  gameStart() { if (!R.marks.start) { R.marks.start = now(); R.marker('boot', 'start'); } },
  paused(p) {
    if (p !== R.isPaused) { R.isPaused = p; R.marker('pause', p ? 'paused' : 'resumed'); }
    if (!p) R.skipNext = true;
  },
  enter() { stack.push(now(), 0); },
  /** closes the innermost enter(): its own time (minus the timed calls inside) goes to the frame's slot; returns its whole time */
  exit(slot) {
    const inner = stack.pop(), t0 = stack.pop(), total = now() - t0;
    if (cur[slot] !== undefined) cur[slot] += total - inner;
    if (stack.length) stack[stack.length - 1] += total;
    return total;
  },
  simStep(ms) { cur.steps++; steps.cols.ms[steps.slot()] = ms; },
  frameBegin(ts) {
    cur.ts = ts; cur.t0 = now(); cur.sim = cur.view = cur.render = cur.hud = 0; cur.steps = 0;
    const info = R.gl && R.gl.info;
    if (info && info.reset) info.reset();
  },
  frameEnd() {
    const t1 = now(), g = R.game, C = frames.cols, i = frames.slot();
    const paused = !!(g && g.paused), work = t1 - cur.t0;
    C.t[i] = cur.ts; C.work[i] = work; C.paused[i] = paused ? 1 : 0; C.steps[i] = cur.steps;
    C.dt[i] = R.lastTs > 0 && !R.skipNext && !paused && cur.ts > R.lastTs ? cur.ts - R.lastTs : NaN;
    R.lastTs = cur.ts; R.skipNext = false;
    for (const s of SLOTS) C[s][i] = cur[s];
    const info = R.gl && R.gl.info && R.gl.info.render;
    if (info) { C.calls[i] = info.calls; C.tris[i] = info.triangles; }
    if (!R.first && !paused) {
      R.first = { at: r1(cur.t0), ms: r2(work) };
      if (!R.ownBoot && R.marks.start && !R.marks.frame) R.bootMark('frame', t1);             // first frame drawn after game.start()
    }
    if (g && g.phase !== R.phase) { R.phase = g.phase; R.marker('phase', g.phase); }
    R.selfMs += now() - t1;
  },
};

/* -------------------------------------------------------------------------------------------------------------- memory (B1 B3 B4 B8 B13) */

let packChars = -1;
/** chars of the pack text the page keeps (B7): the text node lengths of #pl-assets (no copy of the string), else the inline __PLAYABLE__.pack */
function packSize() {
  if (packChars >= 0 || !R.marks.unzip) return Math.max(0, packChars);
  packChars = 0;
  R.ownLookup = true;
  try {
    const el = w.document.getElementById('pl-assets');
    if (el) for (let n = el.firstChild; n; n = n.nextSibling) packChars += n.length || 0;
    else if (w.__PLAYABLE__ && typeof w.__PLAYABLE__.pack === 'string') packChars = w.__PLAYABLE__.pack.length;
  } catch (e) { /* no document */ }
  R.ownLookup = false;
  return packChars;
}
let bankCache = null;
function bankBytes() {
  const b = R.bank;
  if (!b || !b.files) return { unzipped: 0, files: 0, byType: {} };
  if (bankCache && bankCache.files === b.files.size) return bankCache;
  const byType = {};
  let n = 0;
  for (const [p, v] of b.files) { const k = fileKind(p), len = (v && v.length) || 0; byType[k] = (byType[k] || 0) + len; n += len; }
  return (bankCache = { unzipped: n, files: b.files.size, byType });
}
function sample(tag) {
  const t0 = now();
  const pm = perf && perf.memory;
  const heap = pm && pm.usedJSHeapSize ? { used: pm.usedJSHeapSize, total: pm.totalJSHeapSize, limit: pm.jsHeapSizeLimit } : null;
  const c = R.ctx, ci = R.ctxInfo || {};
  const db = c ? drawingBufferBytes({ w: c.drawingBufferWidth, h: c.drawingBufferHeight, antialias: ci.antialias, samples: ci.samples, depth: ci.depth, stencil: ci.stencil }) : 0;
  const G = R.gpu, gpu = { textures: G.textures, buffers: G.buffers, renderbuffers: G.renderbuffers, drawingBuffer: db, total: G.textures + G.buffers + G.renderbuffers + db };
  const bk = bankBytes(), pc = packSize();
  const im = R.gl && R.gl.info && R.gl.info.memory;
  const s = {
    t: r1(t0), tag, heap, gpu,
    assets: { packChars: pc, unzipped: bk.unzipped, files: bk.files, blobs: R.blobs.alive, blobBytes: R.blobs.bytes },
    audio: R.audio.pcm,
    three: im ? { geometries: im.geometries, textures: im.textures } : null,
    ...memoryTotal({ heapUsed: heap ? heap.used : 0, gpu: gpu.total, assets: bk.unzipped + pc, audio: R.audio.pcm }),
  };
  R.sampleMs += now() - t0; R.samples++;
  return s;
}
let sampler = 0;
function startSampler() {
  if (sampler) return;
  sampler = setInterval(() => { if (R.mem.length >= SAMPLES_MAX) R.mem.shift(); R.mem.push(sample('play')); }, 1000);
}

/* -------------------------------------------------------------------------------------------------------------- main thread blocks in the boot (A20) */

const block = { maxMs: 0, at: null, top: [] };
let lastTick = T0;
function tick() {
  const t = now(), gap = t - lastTick - TICK_MS;
  if (gap > 8) {
    block.top.push({ at: r1(lastTick), ms: r1(gap) });
    block.top.sort((a, b) => b.ms - a.ms);
    if (block.top.length > 5) block.top.length = 5;
    if (gap > block.maxMs) { block.maxMs = r1(gap); block.at = r1(lastTick); }
  }
  lastTick = t;
  if (!R.marks.frame && t - T0 < 60000) setTimeout(tick, TICK_MS);       // until the first frame (a boot that fails stops after a minute)
}
setTimeout(tick, TICK_MS);

/* -------------------------------------------------------------------------------------------------------------- markers: ad milestones, errors, visibility (H1 H2) */

w.addEventListener('playable:adevent', (e) => {
  const d = (e && e.detail) || {};
  if (d.name === 'ad_ready' && !R.marks.adReady) R.marks.adReady = now();
  const data = {};
  let k = 0;
  for (const key of Object.keys(d)) {
    const v = d[key];
    if (key === 'name' || k >= 6 || (typeof v !== 'number' && typeof v !== 'boolean' && typeof v !== 'string')) continue;
    data[key] = typeof v === 'string' ? v.slice(0, 40) : v;
    k++;
  }
  R.marker('ad', d.name || '?', k ? data : null);
});
w.addEventListener('error', (e) => R.marker('error', (e && e.message) || 'error'));
w.addEventListener('unhandledrejection', (e) => R.marker('error', 'rejection: ' + String(e && e.reason && (e.reason.message || e.reason))));
let domOn = false;
function listenDom() {
  if (domOn) return;
  domOn = true;
  try { w.document.addEventListener('visibilitychange', () => { R.skipNext = true; R.marker('pause', w.document.hidden ? 'hidden' : 'visible'); }); } catch (e) { R.miss('visibilitychange'); }
  attachUi();
}
/** the button (always on screen in a profiling build) and the overlay; a boot that never reaches the runtime mark still gets them 10 s after load */
function attachUi() { try { if (ui) ui.attach(); } catch (e) { R.miss('overlay: ' + (e && e.message)); } }
w.addEventListener('load', () => setTimeout(() => { if (ui && !ui.attached()) attachUi(); }, 10000));

/* -------------------------------------------------------------------------------------------------------------- environment (G1-G4) */

const EXT = ['KHR_parallel_shader_compile', 'EXT_disjoint_timer_query_webgl2', 'EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear',
  'EXT_texture_filter_anisotropic', 'WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc', 'WEBGL_compressed_texture_s3tc'];
let glCache = null;
/** G3, read once (the GPU does not change; the queries go to the GPU process, so a report sent every few seconds must not repeat them) */
function glEnv() {
  const c = R.ctx;
  if (!c) return null;
  if (glCache) return glCache;
  const o = { type: R.ctxType, ...(R.ctxInfo || {}) };
  try {
    const dbg = c.getExtension('WEBGL_debug_renderer_info');
    o.vendor = String(c.getParameter(dbg ? dbg.UNMASKED_VENDOR_WEBGL : c.VENDOR));
    o.renderer = String(c.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : c.RENDERER));
    o.maxTexture = c.getParameter(c.MAX_TEXTURE_SIZE);
    const sup = c.getSupportedExtensions() || [];
    o.ext = {};
    for (const x of EXT) o.ext[x] = sup.indexOf(x) >= 0;
    glCache = o;
  } catch (e) { /* lost context */ }
  return o;
}
function env() {
  const n = w.navigator || {}, s = w.screen || {}, cfg = w.__PLAYABLE__ || {}, b = cfg.build || {};
  const ua = String(n.userAgent || '');
  const nav = perf && perf.getEntriesByType ? perf.getEntriesByType('navigation')[0] : null;
  return {
    ua, platform: (n.userAgentData && n.userAgentData.platform) || n.platform || '', mobile: n.userAgentData ? !!n.userAgentData.mobile : /Mobi|Android|iPhone|iPad/.test(ua),
    dpr: w.devicePixelRatio || 1, screen: { w: s.width || 0, h: s.height || 0 }, viewport: { w: w.innerWidth || 0, h: w.innerHeight || 0 },
    orientation: (s.orientation && s.orientation.type) || ((w.innerWidth || 0) > (w.innerHeight || 0) ? 'landscape' : 'portrait'),
    cores: n.hardwareConcurrency || null, deviceMemory: n.deviceMemory || null, heapApi: !!(perf && perf.memory),
    webgl: glEnv(),
    build: { network: b.network || null, name: b.name || null, variant: b.variant || null, tag: b.tag || null, levelId: b.levelId || null, exporter: b.exporter || null,
      encoding: b.encoding || null, compressed: !!b.compressed, htmlBytes: (nav && nav.decodedBodySize) || null, packChars: packSize() },
  };
}

/* -------------------------------------------------------------------------------------------------------------- the report */

const spanMs = (s) => (s && s.end != null ? r1(s.end - s.start) : null);
const round = (o) => { const out = {}; for (const k of Object.keys(o)) out[k] = typeof o[k] === 'number' ? r2(o[k]) : o[k]; return out; };
const workOf = (k) => ({ textures: round(R.up[k]), shaders: { compile: round(R.sh[k].compile), link: round(R.sh[k].link), wait: round(R.sh[k].wait) } });

function report(o = {}) {
  const t0 = now();
  const M = R.marks, F = frames;
  const keep = o.last > 0 ? Math.min(o.last, F.n) : F.n;
  const col = (f) => F.column(f, keep);
  const paused = col('paused'), live = (arr) => arr.filter((_, i) => paused[i] !== 1);
  const dt = live(col('dt')), work = live(col('work'));
  const split = {};
  const sums = new Array(work.length).fill(0);
  for (const s of SLOTS) { const a = live(col(s)); a.forEach((v, i) => { sums[i] += v || 0; }); split[s] = summarize(a); }
  split.other = summarize(work.map((v, i) => Math.max(0, v - sums[i])));
  const nSteps = live(col('steps'));
  const ws = R.spans.whenReady;
  const out = {
    v: 1, tool: 'pl-prof', at: r1(now()), late: R.late,
    env: env(),
    boot: {
      marks: round(M),
      steps: bootTimeline(M),
      init: {
        webglContext: spanMs(R.spans.webglContext),
        setLevel: spanMs(R.spans.setLevel),
        whenReady: ws ? { ms: spanMs(ws), resolvedAt: ws.end != null ? r1(ws.end) : null, capped: ws.end == null || (Number.isFinite(M.init) && ws.end > M.init + 1) } : null,
        compileAsync: R.spans.compileAsync ? { ms: spanMs(R.spans.compileAsync) } : null,
        ...workOf('boot'),
        audio: { clips: R.audio.clips, ms: r1(R.audio.ms), pcm: R.audio.pcm },
      },
      firstFrame: R.first,
      block: { maxMs: block.maxMs, at: block.at, top: block.top },
      pack: { reads: R.packReads.slice(), chars: packSize() },
      files: R.files.map((f) => ({ path: f.path, t: f.t, kind: fileKind(f.path) })),
      memory: R.bootMem,
    },
    frames: {
      recorded: F.total, kept: keep, fps: fps(dt), interval: summarize(dt), jank: jank(dt), work: summarize(work), split,
      simStep: summarize(steps.column('ms')), stepsPerFrame: { avg: r2(nSteps.reduce((a, b) => a + b, 0) / (nSteps.length || 1)), max: nSteps.length ? Math.max(...nSteps) : null },
      draw: { calls: summarize(live(col('calls'))), triangles: summarize(live(col('tris'))) },
    },
    memory: { now: sample('report'), samples: R.mem },
    render: { drawingBuffer: R.ctx ? { w: R.ctx.drawingBufferWidth, h: R.ctx.drawingBufferHeight, pixelRatio: R.gl && R.gl.getPixelRatio ? R.gl.getPixelRatio() : null, ...(R.ctxInfo || {}) } : null,
      contextLost: R.lost, afterBoot: workOf('play') },
    markers: R.markers.slice(),
    self: { msPerFrame: F.total ? r2(R.selfMs / F.total) : null, msPerSample: R.samples ? r2(R.sampleMs / R.samples) : null, hooks: { missing: R.missing.slice() },
      overlay: R.overlayCost ? { updates: R.overlayCost.updates, msPerUpdate: R.overlayCost.updates ? r2(R.overlayCost.ms / R.overlayCost.updates) : null } : null },
  };
  out.memory.peak = peakOf([...R.bootMem, ...R.mem, out.memory.now]);
  if (o.frames !== false) {
    out.frames.raw = {};
    for (const f of FRAME_FIELDS) out.frames.raw[f] = col(f).map(r2);
  }
  out.self.reportMs = r1(now() - t0);
  return out;
}
function peakOf(list) {
  const p = { total: 0, gpu: 0, heap: 0 };
  for (const s of list) {
    if (s.total > p.total) p.total = s.total;
    if (s.gpu.total > p.gpu) p.gpu = s.gpu.total;
    if (s.heap && s.heap.used > p.heap) p.heap = s.heap.used;
  }
  return p;
}

/* -------------------------------------------------------------------------------------------------------------- install */

let ui = null;
installHooks(R, w);
installRuntime(R, w);
R.marks.addon = T0;
const api = w.__plProf = {
  version: 1,
  report,
  sample: () => sample('api'),
  /** H3: a marker of the person testing ("stutter here"); the button's hold and the overlay's button call it too */
  mark: (label) => { R.marker('user', label == null ? 'mark' : label); return R.markers[R.markers.length - 1]; },
  /** what the overlay shows: fps, interval p95, average work per slot, the last draw counts and memory sample (light, no report) */
  live: () => (ui ? ui.live() : null),
  open: () => !!(ui && ui.toggle(true)),
  close: () => !!(ui && ui.toggle(false)),
  toggle: () => !!(ui && ui.toggle()),
};
ui = installOverlay(R, w, api);
