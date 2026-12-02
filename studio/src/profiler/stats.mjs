// Profiler add-on, the pure part (docs/PROFILER.md): percentiles, frame and jank summaries, the fixed-size frame ring, the boot timeline and
// the byte estimates of the memory model (WebGL textures / buffers / renderbuffers / drawing buffer, B3 and B13). No DOM, no WebGL: node tests import it.
// Every byte figure here is an ESTIMATE of what the driver allocates (3-channel formats are counted padded to 4, compressed formats per pixel, no
// driver overhead): good to compare two builds or two moments of one run, not a reading of the real GPU memory.

export const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
export const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

/** q-quantile (nearest rank) of an ascending array; null when empty */
export function quantile(sorted, q) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

/** n / avg / p50 / p95 / p99 / max of the finite values of a list (ms) */
export function summarize(list) {
  const a = [];
  for (const v of list) if (Number.isFinite(v)) a.push(v);
  if (!a.length) return { n: 0, avg: null, p50: null, p95: null, p99: null, max: null };
  a.sort((x, y) => x - y);
  let s = 0;
  for (const v of a) s += v;
  return { n: a.length, avg: r2(s / a.length), p50: r2(quantile(a, 0.5)), p95: r2(quantile(a, 0.95)), p99: r2(quantile(a, 0.99)), max: r2(a[a.length - 1]) };
}

export const BUDGET_MS = 1000 / 60;
/** C1: frames per second over a list of frame intervals (ms); null without a valid interval */
export function fps(intervals) {
  let n = 0, s = 0;
  for (const v of intervals) if (Number.isFinite(v) && v > 0) { n++; s += v; }
  return s > 0 ? r1((n * 1000) / s) : null;
}
/** C2: intervals over 33 / 50 / 100 ms, and the frames that missed the 60 fps budget (an interval over 1.5 budgets lost at least one vsync) */
export function jank(intervals, budgetMs = BUDGET_MS) {
  let n = 0, o33 = 0, o50 = 0, o100 = 0, missed = 0;
  for (const v of intervals) {
    if (!Number.isFinite(v)) continue;
    n++;
    if (v > 33) o33++;
    if (v > 50) o50++;
    if (v > 100) o100++;
    if (v > budgetMs * 1.5) missed++;
  }
  return { frames: n, over33: o33, over50: o50, over100: o100, missed, missedPct: n ? r1((missed * 100) / n) : null };
}

/** fixed-size ring of rows, one Float64Array per field: the profiler writes a frame without allocating (slot() then cols[field][i] = v) */
export class FrameRing {
  constructor(cap, fields) {
    this.cap = cap; this.fields = fields; this.cols = {}; this.n = 0; this.total = 0;
    for (const f of fields) this.cols[f] = new Float64Array(cap);
  }
  /** index of a new row (NaN in every field), overwriting the oldest one when full */
  slot() {
    const i = this.total % this.cap;
    this.total++;
    if (this.n < this.cap) this.n++;
    for (const f of this.fields) this.cols[f][i] = NaN;
    return i;
  }
  /** index of the newest row, -1 when empty */
  last() { return this.n ? (this.total - 1) % this.cap : -1; }
  /** one field as a plain array, oldest first; `count` keeps only the newest rows */
  column(f, count = this.n) {
    const c = this.cols[f], k = Math.min(count, this.n), out = new Array(k), start = this.total - k;
    for (let j = 0; j < k; j++) out[j] = c[(start + j) % this.cap];
    return out;
  }
}

/* ---------------------------------------------------------------------------------------------------------------- boot timeline (A2-A16) */

/**
 * The boot steps between the marks of one page load (ms from the navigation start): the runtime's own marks (handle.boot: script, runtime, unzip,
 * level, init, frame) plus the add-on's (packStart = the runtime looked the pack up, adReady = the ad_ready milestone, start = game.start() after the
 * network gate). A step is listed when both of its ends are known.
 *   html     page start -> the runtime script runs (HTML parse of the shell, the pack and the runtime; A2)
 *   sdk      the runtime script runs -> the runtime starts (the network's DOM gate, e.g. AppLovin's MRAID ready; A3)
 *   paint    the runtime starts -> it reads the pack (two frames that paint the loading screen)
 *   unpack   decode the pack text + unzip it (A5 + A6, one statement in the runtime: one step here)
 *   level    parse the level document (A7)
 *   init     the game's init: WebGL context, scene, models, shaders, sounds (A8-A15; the init block of the report splits it)
 *   wait     init done -> the network gate let the game start (the ad_ready milestone is in between; A3)
 *   frame    game.start() -> the first frame is on screen (A16)
 */
export const BOOT_STEPS = Object.freeze([
  ['html', 'nav', 'script'], ['sdk', 'script', 'runtime'], ['paint', 'runtime', 'packStart'], ['unpack', 'packStart', 'unzip'],
  ['level', 'unzip', 'level'], ['init', 'level', 'init'], ['wait', 'init', 'start'], ['frame', 'start', 'frame'],
]);
export function bootTimeline(marks) {
  const m = Object.assign({ nav: 0 }, marks || {});
  const out = [];
  for (const [id, a, b] of BOOT_STEPS) {
    if (!Number.isFinite(m[a]) || !Number.isFinite(m[b])) continue;
    out.push({ id, from: r1(m[a]), to: r1(m[b]), ms: r1(Math.max(0, m[b] - m[a])) });
  }
  return out;
}

/* ---------------------------------------------------------------------------------------------------------------- WebGL byte estimates (B3) */

/** bytes per pixel of the sized internal formats (3-channel ones padded to 4, as drivers store them) */
const SIZED = {
  0x8229: 1, 0x8f94: 1, 0x822d: 2, 0x822e: 4, 0x8232: 1, 0x8231: 1, 0x8234: 2, 0x8233: 2, 0x8236: 4, 0x8235: 4,              // R8 .. R32I
  0x822b: 2, 0x8f95: 2, 0x822f: 4, 0x8230: 8, 0x8238: 2, 0x8237: 2, 0x823a: 4, 0x8239: 4, 0x823c: 8, 0x823b: 8,              // RG8 .. RG32I
  0x8051: 4, 0x8c41: 4, 0x8d62: 2, 0x8f96: 4, 0x8c3a: 4, 0x8c3d: 4, 0x881b: 8, 0x8815: 16,                                  // RGB8 SRGB8 RGB565 RGB8_SNORM R11G11B10F RGB9E5 RGB16F RGB32F
  0x8d7d: 4, 0x8d8f: 4, 0x8d77: 8, 0x8d89: 8, 0x8d71: 16, 0x8d83: 16,                                                       // RGB8UI .. RGB32I
  0x8058: 4, 0x8c43: 4, 0x8f97: 4, 0x8057: 2, 0x8056: 2, 0x8059: 4, 0x881a: 8, 0x8814: 16,                                  // RGBA8 SRGB8_ALPHA8 RGBA8_SNORM RGB5_A1 RGBA4 RGB10_A2 RGBA16F RGBA32F
  0x8d7c: 4, 0x8d8e: 4, 0x906f: 4, 0x8d76: 8, 0x8d88: 8, 0x8d82: 16, 0x8d70: 16,                                            // RGBA8UI .. RGBA32UI
  0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x8cad: 8, 0x8d48: 1,                                                         // DEPTH16 DEPTH24 DEPTH32F DEPTH24_STENCIL8 DEPTH32F_STENCIL8 STENCIL8
};
/** bytes per pixel of the compressed formats (S3TC, RGTC, BPTC, ETC1/2, PVRTC; ASTC is computed from its block size) */
const COMPRESSED = {
  0x83f0: 0.5, 0x83f1: 0.5, 0x83f2: 1, 0x83f3: 1, 0x8c4c: 0.5, 0x8c4d: 0.5, 0x8c4e: 1, 0x8c4f: 1,
  0x8dbb: 0.5, 0x8dbc: 0.5, 0x8dbd: 1, 0x8dbe: 1, 0x8e8c: 1, 0x8e8d: 1, 0x8e8e: 1, 0x8e8f: 1, 0x8d64: 0.5,
  0x9270: 0.5, 0x9271: 0.5, 0x9272: 1, 0x9273: 1, 0x9274: 0.5, 0x9275: 0.5, 0x9276: 0.5, 0x9277: 0.5, 0x9278: 1, 0x9279: 1,
  0x8c00: 0.5, 0x8c01: 0.25, 0x8c02: 0.5, 0x8c03: 0.25,
};
const ASTC_BLOCKS = [[4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [8, 5], [8, 6], [8, 8], [10, 5], [10, 6], [10, 8], [10, 10], [12, 10], [12, 12]];
const COMPONENTS = { 0x1908: 4, 0x8d99: 4, 0x1907: 3, 0x8d98: 3, 0x8227: 2, 0x8228: 2, 0x190a: 2, 0x1903: 1, 0x8d94: 1, 0x1906: 1, 0x1909: 1, 0x1902: 1, 0x84f9: 1 };
const TYPE_BYTES = { 0x1401: 1, 0x1400: 1, 0x1403: 2, 0x1402: 2, 0x140b: 2, 0x8d61: 2, 0x1405: 4, 0x1404: 4, 0x1406: 4 };
const PACKED = { 0x8033: 2, 0x8034: 2, 0x8363: 2, 0x8368: 4, 0x8c3b: 4, 0x8c3e: 4, 0x84fa: 4, 0x8dad: 8 };

/** index into ASTC_BLOCKS of an ASTC format (linear 0x93b0.., sRGB 0x93d0..), -1 otherwise */
const astcIndex = (f) => (f >= 0x93b0 && f <= 0x93bd ? f - 0x93b0 : f >= 0x93d0 && f <= 0x93dd ? f - 0x93d0 : -1);
/** true for a compressed internal format (its upload carries its own byte count) */
export function isCompressed(internalformat) { return COMPRESSED[internalformat] !== undefined || astcIndex(internalformat) >= 0; }
/** bytes per pixel of a texture or renderbuffer format: a sized / compressed internal format, else the unsized format x type (4 when unknown) */
export function bytesPerPixel(internalformat, format, type) {
  if (SIZED[internalformat] !== undefined) return SIZED[internalformat];
  if (COMPRESSED[internalformat] !== undefined) return COMPRESSED[internalformat];
  const a = astcIndex(internalformat);
  if (a >= 0) return 16 / (ASTC_BLOCKS[a][0] * ASTC_BLOCKS[a][1]);
  if (PACKED[type] !== undefined) return PACKED[type];
  const comps = COMPONENTS[format !== undefined ? format : internalformat];
  const tb = TYPE_BYTES[type !== undefined ? type : 0x1401];
  if (!comps || !tb) return 4;
  return (comps === 3 ? 4 : comps) * tb;
}

/** bytes of a texture allocation: `levels` mip levels from w x h (x depth: a 3D texture halves it per level, an array keeps it), x 6 for a cube */
export function textureBytes(w, h, bpp, { levels = 1, depth = 1, kind = '2d' } = {}) {
  if (!(w > 0) || !(h > 0) || !(bpp > 0)) return 0;
  let s = 0;
  for (let i = 0; i < Math.max(1, levels); i++) {
    const lw = Math.max(1, w >> i), lh = Math.max(1, h >> i), ld = kind === '3d' ? Math.max(1, depth >> i) : Math.max(1, depth);
    s += lw * lh * ld * bpp;
  }
  return Math.round(s * (kind === 'cube' ? 6 : 1));
}

/** bytes a bufferData(target, sizeOrData, usage, srcOffset?, length?) call allocates */
export function bufferBytes(sizeOrData, srcOffset, length) {
  if (typeof sizeOrData === 'number') return Math.max(0, sizeOrData);
  if (!sizeOrData || typeof sizeOrData !== 'object') return 0;
  const bpe = sizeOrData.BYTES_PER_ELEMENT || 1;
  if (length > 0) return length * bpe;
  return Math.max(0, (sizeOrData.byteLength || 0) - (srcOffset > 0 ? srcOffset * bpe : 0));
}

/**
 * D5 / B3: the canvas' default framebuffer: the colour buffer twice (the frame shown and the one drawn), a depth (+ stencil) buffer, and with
 * antialias a multisampled colour + depth buffer of `samples` samples per pixel that replaces the plain depth buffer.
 */
export function drawingBufferBytes({ w = 0, h = 0, antialias = false, samples = 0, depth = true, stencil = false } = {}) {
  if (!(w > 0) || !(h > 0)) return 0;
  const color = w * h * 4, ds = depth || stencil ? w * h * 4 : 0;
  const msaa = antialias && samples > 1;
  return color * 2 + (msaa ? samples * (color + ds) : ds);
}

/**
 * B13: one "estimated RAM" figure. The CPU side is the JS heap where the browser reports one (Chromium), else the bytes the ad holds itself
 * (the unzipped pack, its text in the page, the decoded sounds); the GPU side is the WebGL estimate. On Chromium the heap may already count the
 * pack's ArrayBuffers, which is why the two CPU sources are never added.
 */
export function memoryTotal({ heapUsed = 0, gpu = 0, assets = 0, audio = 0 } = {}) {
  const useHeap = heapUsed > 0;
  const cpu = useHeap ? heapUsed : assets + audio;
  return { total: Math.round(cpu + gpu), cpu: Math.round(cpu), cpuSource: useHeap ? 'heap' : 'assets' };
}

/** the extension of a bank path ('models/a.glb' -> 'glb'); files without one -> 'other' */
export function fileKind(path) {
  const s = String(path || ''), i = s.lastIndexOf('.'), j = s.lastIndexOf('/');
  return i > j && i < s.length - 1 ? s.slice(i + 1).toLowerCase() : 'other';
}
