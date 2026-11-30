// test_all: timeout=90
// Profiler add-on (docs/PROFILER.md), node only (~2 s, no browser):
//   1. the pure part src/profiler/stats.mjs: percentiles, fps / jank, the frame ring, the boot timeline, the byte estimates of the memory model
//   2. the bundle (build/profiler.mjs): size, ASCII, the __plProf marker, nothing the exporter's scans refuse
//   3. the bundle in a node vm with a fake WebGL context: texture / buffer / renderbuffer bytes, upload and shader counts, object URLs
//   4. the bundle in a node vm with a fake runtime that boots and plays like src/playable/entry.js + host.js (no handle.boot: the boot marks are derived),
//      and one that sets handle.boot itself (a game with its own entry): boot steps, frames split by system, pauses kept out, draw calls per frame, markers,
//      the memory sample; and the add-on loaded AFTER the runtime (late)
//   5. src/app/modules/profiler/perf.mjs: report -> the card's view, grades, frame series, parseReport (a real report: fixtures/profiler_report.json)
//   node tools/tests/profiler_test.mjs
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as S from '../../src/profiler/stats.mjs';
import { buildProfiler, PROFILER_MARKER } from '../../build/profiler.mjs';
import { scanForbidden, scanProfiler } from '../../src/export/validate.js';
import * as PF from '../../src/app/modules/profiler/perf.mjs';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let n = 0, all = 0;
const keepAlive = setInterval(() => {}, 1000);                     // the vm's timers are unref'd: keep the loop up while the fake runtime awaits
const ok = (c, m) => { all++; if (c) n++; else console.log('FAIL ' + m); };

// ------------------------------------------------------------------------------------------------------------------------ 1. stats.mjs
ok(S.quantile([], 0.5) === null && S.quantile([1, 2, 3, 4], 0.5) === 2 && S.quantile([1, 2, 3, 4], 0.95) === 4 && S.quantile([5], 0.99) === 5, 'quantile: nearest rank');
const sm = S.summarize([3, NaN, 1, 2, undefined, 4]);
ok(sm.n === 4 && sm.avg === 2.5 && sm.p50 === 2 && sm.max === 4, `summarize skips non-numbers (${JSON.stringify(sm)})`);
ok(S.summarize([]).n === 0 && S.summarize([]).p95 === null, 'summarize of nothing');
ok(S.fps([16.67, 16.67, 16.66]) === 60 && S.fps([NaN]) === null && S.fps([33.3, 33.4]) === 30, 'fps from intervals');
const jk = S.jank([16, 17, 34, 51, 120, NaN]);
ok(jk.frames === 5 && jk.over33 === 3 && jk.over50 === 2 && jk.over100 === 1 && jk.missed === 3 && jk.missedPct === 60, `jank (${JSON.stringify(jk)})`);
const ring = new S.FrameRing(3, ['a', 'b']);
ok(ring.last() === -1 && ring.column('a').length === 0, 'an empty ring');
for (let i = 1; i <= 5; i++) ring.cols.a[ring.slot()] = i;
ok(ring.n === 3 && ring.total === 5 && ring.column('a').join() === '3,4,5' && ring.column('a', 2).join() === '4,5' && Number.isNaN(ring.column('b')[0]) && ring.cols.a[ring.last()] === 5,
  'the ring keeps the newest rows, oldest first, NaN where nothing was written');
const tl = S.bootTimeline({ script: 100, runtime: 150, packStart: 180, unzip: 400, level: 410, init: 1500, start: 1520, frame: 1600 });
ok(tl.map((s) => s.id).join() === 'html,sdk,paint,unpack,level,init,wait,frame' && tl[0].ms === 100 && tl[3].ms === 220 && tl[5].ms === 1090, `the boot steps (${JSON.stringify(tl.map((s) => s.id + ':' + s.ms))})`);
ok(S.bootTimeline({ script: 100, unzip: 400 }).map((s) => s.id).join() === 'html', 'a step needs both ends');
ok(S.bytesPerPixel(0x8058) === 4 && S.bytesPerPixel(0x1908, 0x1908, 0x1401) === 4 && S.bytesPerPixel(0x1907, 0x1907, 0x1401) === 4 && S.bytesPerPixel(0x1908, 0x1908, 0x140b) === 8
  && S.bytesPerPixel(0x1909, 0x1909, 0x1401) === 1 && S.bytesPerPixel(0x1908, 0x1908, 0x8033) === 2 && S.bytesPerPixel(0x88f0) === 4 && S.bytesPerPixel(0x881a) === 8, 'bytes per pixel: sized, unsized, packed, depth');
ok(S.bytesPerPixel(0x83f3) === 1 && S.bytesPerPixel(0x83f0) === 0.5 && S.bytesPerPixel(0x93b7) === 0.25 && S.bytesPerPixel(0x93d0) === 1 && S.isCompressed(0x93b7) && !S.isCompressed(0x8058), 'bytes per pixel: compressed (S3TC, ASTC 8x8, sRGB ASTC 4x4)');
ok(S.textureBytes(256, 256, 4, { levels: 9 }) === 349524 && S.textureBytes(16, 16, 4, { kind: 'cube' }) === 6144 && S.textureBytes(8, 8, 4, { levels: 2, depth: 4, kind: '3d' }) === 1024 + 128
  && S.textureBytes(8, 8, 4, { levels: 2, depth: 4, kind: 'array' }) === 1024 + 256 && S.textureBytes(0, 8, 4) === 0, 'texture bytes: mip chain, cube, 3D, array');
ok(S.bufferBytes(64) === 64 && S.bufferBytes(new Float32Array(10)) === 40 && S.bufferBytes(new Float32Array(10), 2) === 32 && S.bufferBytes(new Uint16Array(10), 0, 3) === 6 && S.bufferBytes(null) === 0, 'buffer bytes');
ok(S.drawingBufferBytes({ w: 100, h: 100 }) === 120000 && S.drawingBufferBytes({ w: 100, h: 100, antialias: true, samples: 4 }) === 80000 + 4 * 80000 && S.drawingBufferBytes({}) === 0, 'drawing buffer bytes, with MSAA');
const mt = S.memoryTotal({ heapUsed: 0, gpu: 10, assets: 5, audio: 1 }), mh = S.memoryTotal({ heapUsed: 100, gpu: 10, assets: 5, audio: 1 });
ok(mt.total === 16 && mt.cpuSource === 'assets' && mh.total === 110 && mh.cpuSource === 'heap', 'estimated RAM: the heap when reported, else the ad\'s own bytes, plus the GPU');
ok(S.fileKind('models/a.GLB') === 'glb' && S.fileKind('a/b') === 'other' && S.fileKind('x.') === 'other', 'file kinds');

// ------------------------------------------------------------------------------------------------------------------------ 2. the bundle
const { code, bytes, warnings } = await buildProfiler();
ok(bytes > 4000 && bytes < 32 * 1024, `the add-on stays small (${bytes} B)`);
ok(!warnings.length, `no build warning (${warnings.join('; ')})`);
ok(!/[^\x00-\x7f]/.test(code) && !code.includes('${') && !/<\/script/i.test(code), 'ASCII, no "${", no "</script"');
ok(code.includes(PROFILER_MARKER), 'the bundle carries the __plProf marker');
ok(!scanForbidden(code).length, `nothing the exporter refuses (${JSON.stringify(scanForbidden(code))})`);
ok(scanProfiler(code).length === 1 && scanProfiler('plain ad').length === 0, 'scanProfiler finds the add-on and nothing else');

/** a vm "window" with the few APIs the add-on touches; extra globals (fake WebGL, canvas, document) come in `more` */
function makeWindow(more = {}) {
  const et = new EventTarget();
  const tm = (fn) => (f, ms) => { const t = fn(f, ms); if (t && t.unref) t.unref(); return t; };
  const g = {
    performance, Promise, Proxy, WeakMap, WeakSet, Map, Set, Math, JSON, Object, Array, String, Number, Date, Uint8Array, Float64Array, Error, CustomEvent,
    setTimeout: tm(setTimeout), setInterval: tm(setInterval), clearInterval, clearTimeout,
    addEventListener: et.addEventListener.bind(et), removeEventListener: et.removeEventListener.bind(et), dispatchEvent: et.dispatchEvent.bind(et),
    navigator: { userAgent: 'node-test', hardwareConcurrency: 4 }, screen: { width: 390, height: 844 }, innerWidth: 390, innerHeight: 844, devicePixelRatio: 3,
    ...more,
  };
  g.window = g;
  return vm.createContext(g);
}
const busy = (ms) => { const e = performance.now() + ms; while (performance.now() < e); };

// ------------------------------------------------------------------------------------------------------------------------ 3. fake WebGL
{
  const BIND = { 0x0de1: 0x8069, 0x8513: 0x8514, 0x8892: 0x8894, 0x8893: 0x8895, 0x8d41: 0x8ca7 };
  class FakeGL {
    constructor(canvas) { this.canvas = canvas; this.bound = {}; this.drawingBufferWidth = 100; this.drawingBufferHeight = 50; this.SAMPLES = 0x80a9; this.VENDOR = 1; this.RENDERER = 2; this.MAX_TEXTURE_SIZE = 3; }
    bindTexture(t, x) { this.bound[BIND[t]] = x; } bindBuffer(t, x) { this.bound[BIND[t]] = x; } bindRenderbuffer(t, x) { this.bound[BIND[t]] = x; }
    getParameter(q) { return q === this.SAMPLES ? 4 : q === 1 ? 'FakeVendor' : q === 2 ? 'FakeGPU' : q === 3 ? 4096 : this.bound[q] || null; }
    getContextAttributes() { return { antialias: true, depth: true, stencil: false }; }
    getExtension() { return null; } getSupportedExtensions() { return ['KHR_parallel_shader_compile']; }
    texImage2D() { busy(0.3); } texSubImage2D() {} texStorage2D() {} texStorage3D() {} texImage3D() {} texSubImage3D() {} compressedTexImage2D() {} compressedTexSubImage2D() {}
    copyTexImage2D() {} generateMipmap() {} deleteTexture() {} bufferData() {} deleteBuffer() {} renderbufferStorage() {} renderbufferStorageMultisample() {} deleteRenderbuffer() {}
    compileShader() { busy(0.2); } linkProgram() { busy(0.2); } getProgramParameter() { return true; } getUniformLocation() { busy(0.3); return {}; }
  }
  class FakeCanvas { constructor() { this.ls = {}; } getContext(type) { return type === 'webgl2' ? (this.gl = this.gl || new FakeGL(this)) : null; } addEventListener(t, f) { this.ls[t] = f; } }
  const urls = { createObjectURL: (b) => 'blob:' + b.size, revokeObjectURL() {} };
  const ctx = makeWindow({ WebGL2RenderingContext: FakeGL, HTMLCanvasElement: FakeCanvas, URL: urls });
  vm.runInContext(code, ctx);
  const r = vm.runInContext(`(() => {
    const c = new HTMLCanvasElement(), gl = c.getContext('webgl2'), T = {}, B = {}, RB = {};
    gl.bindTexture(0x0de1, T); gl.texStorage2D(0x0de1, 9, 0x8058, 256, 256);                 // RGBA8 256x256, full mip chain
    gl.texSubImage2D(0x0de1, 0, 0, 0, 0x1908, 0x1401, { width: 256, height: 256 });
    const t1 = window.__plProf.sample().gpu;
    const T2 = {}; gl.bindTexture(0x0de1, T2); gl.texImage2D(0x0de1, 0, 0x1908, 0x1908, 0x1401, { naturalWidth: 64, naturalHeight: 32 }); gl.generateMipmap(0x0de1);
    gl.bindBuffer(0x8892, B); gl.bufferData(0x8892, new Float32Array(250), 0x88e4); gl.bufferData(0x8892, 2000, 0x88e4);
    gl.bindRenderbuffer(0x8d41, RB); gl.renderbufferStorageMultisample(0x8d41, 4, 0x88f0, 100, 100);
    const P1 = {}, P2 = {};
    gl.compileShader({}); gl.compileShader({}); gl.linkProgram(P1); gl.getProgramParameter(P1, 0x8b82); gl.getProgramParameter(P1, 0x8b82);
    gl.linkProgram(P2); gl.getProgramParameter(P2, 0x91b1); gl.getUniformLocation(P2, 'u'); gl.getUniformLocation(P2, 'v');
    const t2 = window.__plProf.sample().gpu;
    gl.deleteTexture(T); gl.deleteBuffer(B); gl.deleteRenderbuffer(RB);
    const t3 = window.__plProf.sample().gpu;
    const u = URL.createObjectURL({ size: 300 }); URL.createObjectURL({ size: 50 }); URL.revokeObjectURL(u);
    c.ls.webglcontextlost();
    return { t1, t2, t3, rep: window.__plProf.report() };
  })()`, ctx);
  ok(r.t1.textures === 349524, `texStorage2D: bytes of the whole mip chain (${r.t1.textures})`);
  ok(r.t2.textures === 349524 + 8192 + 2731 && r.t2.buffers === 2000 && r.t2.renderbuffers === 160000, `texImage2D + generateMipmap, bufferData re-sized, MSAA renderbuffer (${JSON.stringify(r.t2)})`);
  ok(r.t3.textures === 10923 && r.t3.buffers === 0 && r.t3.renderbuffers === 0, `delete* gives the bytes back (${JSON.stringify(r.t3)})`);
  ok(r.t2.drawingBuffer === 100 * 50 * 4 * 2 + 4 * (20000 + 20000) && r.t2.total === r.t2.textures + r.t2.buffers + r.t2.renderbuffers + r.t2.drawingBuffer, `the drawing buffer with 4x MSAA (${r.t2.drawingBuffer})`);
  const bi = r.rep.boot.init;
  ok(bi.textures.n === 3 && bi.textures.ms > 0.2 && bi.textures.bytes === 65536 * 4 + 8192, `boot uploads: count, time, bytes (${JSON.stringify(bi.textures)})`);
  ok(bi.shaders.compile.n === 2 && bi.shaders.link.n === 2 && bi.shaders.compile.ms >= 0.4, `shader compile / link (${JSON.stringify(bi.shaders)})`);
  ok(bi.shaders.wait.n === 2 && bi.shaders.wait.ms >= 0.3, `the first blocking query of each linked program is the link wait; the parallel-compile poll is not (${JSON.stringify(bi.shaders.wait)})`);
  ok(bi.webglContext !== null && r.rep.env.webgl.renderer === 'FakeGPU' && r.rep.env.webgl.samples === 4 && r.rep.env.webgl.ext.KHR_parallel_shader_compile === true, `context: time, GPU name, samples, extensions (${JSON.stringify(r.rep.env.webgl)})`);
  ok(r.rep.memory.now.assets.blobs === 1 && r.rep.memory.now.assets.blobBytes === 50, 'object URLs alive and their bytes');
  ok(r.rep.render.contextLost === 1 && r.rep.markers.some((m) => m.kind === 'ctx' && m.name === 'lost'), 'a lost context is counted and marked');
}

// ------------------------------------------------------------------------------------------------------------------------ 4. fake runtimes
function fakeDocument() {
  class Document { getElementById(id) { return id === 'pl-assets' ? { firstChild: { length: 4000, nextSibling: { length: 96, nextSibling: null } } } : null; } }
  return { Document, document: new Document() };
}
/** the part both runtimes share: a game object like host.js GenericPlayable (sim / view / gl created in init, _frame, start, setPaused) and 120 frames */
const PLAY = `
  const makeGame = (h) => {
    const g = { phase: 'loading', paused: false, hudSystems: ['_syncHud', '_juice'], _syncHud() { busy(0.05); }, _juice() {}, setPaused(p) { this.paused = !!p; }, start() { this.started = true; } };
    g._frame = (ts) => { if (!g.paused) { g.sim.step(); g.sim.step(); g.view.update(); g.gl.render(); g.docUi.update(); g._syncHud(); g._juice(); } };
    g.init = async function () {
      g.gl = { info: { autoReset: true, render: { calls: 0, triangles: 0 }, memory: { geometries: 7, textures: 3 }, reset() { this.render.calls = 0; this.render.triangles = 0; } },
        render() { this.info.render.calls += 5; this.info.render.triangles += 1000; busy(0.1); }, getPixelRatio: () => 2 };
      g.view = { update() { busy(0.1); }, async setLevel() { h.bank.requested.add('models/a.glb'); busy(1); }, whenReady: () => new Promise((r) => setTimeout(r, 5)) };
      g.sim = { step() { busy(0.05); } };
      g.docUi = { update() { busy(0.05); } };
      await g.view.setLevel();
      await Promise.race([g.view.whenReady(), new Promise((r) => setTimeout(r, CAP))]);
      g.phase = 'ready';
    };
    return g;
  };
  const play = (g) => {
    let ts = 1000;
    for (let i = 0; i < 120; i++) { if (i === 10) g.phase = 'running'; ts += i === 60 ? 70 : 16.7; g._frame(ts); }
    g.setPaused(true); for (let i = 0; i < 10; i++) { ts += 16.7; g._frame(ts); }
    g.setPaused(false); ts += 500; g._frame(ts);
    window.__plProf.mark('stutter here');
    return window.__plProf.report();
  };
`;
/** boots and plays like entry.js + host.js: handle created first, the pack read after the DOM gate, handle.bank, handle.game BEFORE game.init(), the event log listeners */
const GENERIC = `(async () => {${PLAY}
  const h = window.__playable = { game: null, bank: null, events: [], listeners: [] };
  const log = (type) => { const e = { t: 1, type }; h.events.push(e); for (const f of h.listeners) f(e); };
  await new Promise((r) => setTimeout(r, 3));                // the network's DOM gate and the two frames that paint the loading state
  document.getElementById('pl-assets'); busy(2);
  h.bank = { files: new Map([['models/a.glb', new Uint8Array(1000)], ['sprites/b.webp', new Uint8Array(500)], ['level.json', new Uint8Array(20)]]), requested: null };
  h.bank.requested.add('level.json');
  const g = makeGame(h);
  h.game = g;
  await g.init();
  log('ready');
  g.start(); g.setPaused(false);                            // entry.js applyPause() after start: not a pause change
  log('start');
  return play(g);
})()`;
/** a game with its own entry: it sets handle.boot itself (script, runtime, unzip, level, init, frame) */
const OWNBOOT = `(async () => {${PLAY}
  const mark = (k) => { h.boot[k] = Math.round(performance.now()); };
  const h = window.__playable = { boot: {}, game: null, bank: null, events: [], listeners: [] };
  document.getElementById('pl-assets');                      // a module reads the pack while it loads
  mark('script'); mark('runtime');
  document.getElementById('pl-assets');
  busy(2);
  h.bank = { files: new Map([['models/a.glb', new Uint8Array(1000)], ['sprites/b.webp', new Uint8Array(500)], ['level.json', new Uint8Array(20)]]), requested: null };
  mark('unzip');
  h.bank.requested.add('level.json'); mark('level');
  const g = makeGame(h);
  h.game = g;
  await g.init(); mark('init');
  g.start(); g.setPaused(false);
  mark('frame');
  return play(g);
})()`;
const kinds = (rep, k) => rep.markers.filter((m) => m.kind === k).map((m) => m.name);
{
  const ctx = makeWindow({ ...fakeDocument(), busy, CAP: 1000 });
  vm.runInContext(code, ctx);
  const rep = await vm.runInContext(GENERIC, ctx);
  const miss = rep.self.hooks.missing;
  ok(!miss.some((m) => /^(game\.|sim\.|view\.|gl\.|handle|window\.__playable|docUi)/.test(m)), `every runtime hook attached (missing: ${miss.join(', ')})`);
  ok(miss.includes('canvas.getContext'), 'a missing browser API is reported, not thrown');
  const ids = rep.boot.steps.map((s) => s.id).join();
  ok(ids === 'html,sdk,paint,unpack,level,init,wait,frame', `no handle.boot: the boot steps are derived (${ids})`);
  ok(rep.boot.steps.find((s) => s.id === 'sdk').ms >= 2 && rep.boot.steps.find((s) => s.id === 'unpack').ms >= 1, 'sdk = the gate wait before the pack is read; unpack = pack read -> handle.bank');
  ok(rep.boot.pack.reads.map((x) => x.stage).join() === 'entry' && rep.boot.pack.chars === 4096 && rep.boot.marks.packStart === rep.boot.marks.runtime,
    `the one read of the pack is the runtime mark and the unpack start (${JSON.stringify(rep.boot.pack)})`);
  ok(rep.boot.init.setLevel >= 1 && rep.boot.init.whenReady && rep.boot.init.whenReady.capped === false && rep.boot.init.whenReady.ms >= 4, `setLevel time, whenReady in time (${JSON.stringify(rep.boot.init.whenReady)})`);
  ok(rep.boot.firstFrame && rep.boot.firstFrame.ms > 0, 'the first frame and its work');
  ok(rep.boot.memory.map((s) => s.tag).join() === 'runtime,bank,init,frame', `a memory sample at the boot marks (${rep.boot.memory.map((s) => s.tag).join()})`);
  ok(rep.boot.files.map((f) => f.path).join() === 'level.json,models/a.glb' && rep.boot.files[1].kind === 'glb', 'the first read of each bank file, in order');
  const F = rep.frames;
  ok(F.recorded === 131 && F.kept === 131, `every frame recorded (${F.recorded})`);
  ok(F.interval.n === 119 && Math.abs(F.interval.p50 - 16.7) < 0.01 && F.interval.max === 70 && F.jank.over50 === 1, `intervals: paused frames and the resume gap left out (${JSON.stringify(F.interval)})`);
  ok(F.fps > 55 && F.fps < 60, `fps (${F.fps})`);
  ok(F.split.sim.avg >= 0.1 && F.split.view.avg >= 0.1 && F.split.render.avg >= 0.1 && F.split.hud.avg >= 0.1 && F.split.other.n === F.work.n, `the work split by system: docUi.update and the game's hudSystems count as hud (${JSON.stringify(F.split)})`);
  ok(F.simStep.n === 242 && F.stepsPerFrame.max === 2, `E2: every sim step timed (${F.simStep.n})`);
  ok(F.draw.calls.avg === 5 && F.draw.calls.max === 5 && F.draw.triangles.avg === 1000, `draw calls per frame: the add-on resets gl.info (${JSON.stringify(F.draw.calls)})`);
  ok(F.raw && F.raw.dt.length === 131 && F.raw.paused.filter((p) => p === 1).length === 10, 'raw frame columns for the timeline');
  const mn = rep.memory.now;
  ok(mn.assets.unzipped === 1520 && mn.assets.packChars === 4096 && mn.cpuSource === 'assets' && mn.total === 1520 + 4096 && mn.three.geometries === 7, `memory now: bank bytes, pack text, three counts (${JSON.stringify(mn)})`);
  ok(kinds(rep, 'ad').join() === 'ready,start' && kinds(rep, 'phase').join() === 'ready,running' && kinds(rep, 'pause').join() === 'paused,resumed' && kinds(rep, 'user').join() === 'stutter here',
    `markers: the runtime's event log becomes ad markers (${JSON.stringify(rep.markers.map((m) => m.kind + ':' + m.name))})`);
  ok(rep.boot.marks.adReady > 0 && rep.boot.marks.start >= rep.boot.marks.adReady, 'the network gate: ready then game.start()');
  ok(rep.self.msPerFrame !== null && rep.self.msPerFrame < 0.5, `the add-on's own cost per frame (${rep.self.msPerFrame} ms)`);
  ok(rep.env.cores === 4 && rep.env.dpr === 3 && rep.env.build.packChars === 4096, 'environment');
  ok(JSON.parse(JSON.stringify(rep)).v === 1, 'the report is plain JSON');
  const lean = vm.runInContext('window.__plProf.report({ frames: false, last: 30 })', ctx);
  ok(!lean.frames.raw && lean.frames.kept === 30, 'report({ frames: false, last }) for a light read');
}
{
  const ctx = makeWindow({ ...fakeDocument(), busy, CAP: 1000 });
  vm.runInContext(code, ctx);
  const rep = await vm.runInContext(OWNBOOT, ctx);
  const ids = rep.boot.steps.map((s) => s.id).join();
  ok(ids === 'html,sdk,paint,unpack,level,init,wait,frame', `a handle.boot of the runtime is used as it is (${ids})`);
  ok(rep.boot.pack.reads.map((x) => x.stage).join() === 'modules,entry', `with the runtime's own marks the first read is a module's, the second the entry's (${JSON.stringify(rep.boot.pack.reads)})`);
  ok(rep.frames.recorded === 131 && !rep.self.hooks.missing.some((m) => /^(game\.|handle)/.test(m)), `frames and hooks as with the generic entry (${rep.self.hooks.missing.join(', ')})`);
}
{
  // whenReady slower than the loading cap: the game started without its models
  const ctx = makeWindow({ ...fakeDocument(), busy, CAP: 1 });
  vm.runInContext(code, ctx);
  const rep = await vm.runInContext(GENERIC, ctx);
  ok(rep.boot.init.whenReady.capped === true, `the loading cap cut the wait for the models (${JSON.stringify(rep.boot.init.whenReady)})`);
}
{
  // the add-on loaded after the runtime started: the marks so far are replayed, the game is still hooked
  const ctx = makeWindow({ ...fakeDocument(), busy, CAP: 1000 });
  vm.runInContext(`window.__playable = { boot: { script: 5, runtime: 6 }, game: null, bank: null, listeners: [] }`, ctx);
  vm.runInContext(code, ctx);
  const rep = vm.runInContext(`(() => { const h = window.__playable; h.boot.unzip = 9; const g = { _frame() {}, start() {}, setPaused() {} }; h.game = g;
    g._frame(10); g._frame(26.7); return window.__plProf.report(); })()`, ctx);
  ok(rep.late === true && rep.boot.marks.script === 5 && rep.boot.marks.unzip === 9 && rep.frames.recorded === 2, `late install (${JSON.stringify(rep.boot.marks)})`);
}

// ------------------------------------------------------------------------------------------------------------------------ 5. perf.mjs (the card's view)
{
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'tests', 'fixtures', 'profiler_report.json'), 'utf8'));
  ok(PF.isReport(fx) && !PF.isReport({}) && !PF.isReport(null) && !PF.isReport({ v: 2, tool: 'pl-prof' }), 'isReport: the add-on report only');
  ok(PF.parseReport(JSON.stringify(fx)) !== null && PF.parseReport('{') === null && PF.parseReport('{"a":1}') === null && PF.parseReport('') === null, 'parseReport: a file text, never throws');
  const v = PF.reportView(fx);
  ok(v && v.device.name && v.boot.steps.length >= 6 && v.frames.recorded > 0 && v.memory.now.total > 0, `reportView of a real report (${v && v.device.name}, ${v && v.boot.steps.length} steps)`);
  ok(['pass', 'warn', 'fail', 'na'].includes(v.verdict) && Object.values(v.grades).every((g) => ['pass', 'warn', 'fail', 'na'].includes(g)), `grades (${JSON.stringify(v.grades)}, verdict ${v.verdict})`);
  ok(PF.grade('fps', 60) === 'pass' && PF.grade('fps', 40) === 'warn' && PF.grade('fps', 20) === 'fail' && PF.grade('p95', 30) === 'pass' && PF.grade('p95', 60) === 'fail' && PF.grade('ramMB', NaN) === 'na', 'grade: fps is higher-is-better, the rest lower');
  const fs2 = PF.frameSeries(fx, 50);
  ok(fs2 && fs2.n > 0 && fs2.n <= 50 && fs2.dt.length === fs2.n && fs2.other.every((x) => x >= 0), 'frameSeries: the newest unpaused frames as columns');
  ok(PF.frameSeries({ frames: {} }) === null && PF.reportView({ v: 1 }) === null, 'frameSeries / reportView without data are null');
  ok(PF.deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1') === 'iPhone iOS 17 · Safari 17'
    && PF.deviceName('Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UP1A) AppleWebKit/537.36 Chrome/141.0.0.0 Mobile Safari/537.36') === 'Android 14 · Pixel 7 · Chrome 141' && PF.deviceName('') === '?', 'deviceName from a user agent');
}

clearInterval(keepAlive);
console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} profiler checks`);
process.exit(n === all ? 0 : 1);
