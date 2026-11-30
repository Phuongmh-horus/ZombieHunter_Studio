// Profiler add-on: hooks on the browser APIs, installed before the runtime script runs (docs/PROFILER.md section 3). They feed the recorder R
// (src/profiler/entry.js) and never change what a call does or returns:
//   canvas.getContext('webgl2')                                  A8 context creation time, the context for D5 / D8 / G3
//   tex*Image* / texStorage* / copyTexImage2D / generateMipmap   A11 upload time, B3 texture bytes (per texture, face and level; delete* frees them)
//   bufferData / renderbufferStorage*                            B3 buffer and renderbuffer bytes
//   compileShader / linkProgram                                  A12 shader calls (Chromium queues them to the GPU process: ~0 ms on the page)
//   the first blocking query of a linked program                 A12 the time the page WAITS for the link (getProgramParameter except the
//                                                                KHR_parallel_shader_compile poll, getActive*, get*Location, the info log)
//   decodeAudioData                                              B6 decoded PCM bytes, decode time
//   URL.createObjectURL / revokeObjectURL                        B4 object URLs alive and their bytes
//   document.getElementById('pl-assets')                         each moment the runtime reads the pack (A5 + A6; the catalog seam reads it once more
//                                                                while the runtime's modules load, src/engine/embedded.js)
// The bound texture / buffer / renderbuffer is read back with getParameter (client-side state, no GPU round trip) instead of tracking every bind.
import { bytesPerPixel, textureBytes, bufferBytes, isCompressed } from './stats.mjs';

const TEX_BINDING = { 0x0de1: 0x8069, 0x8513: 0x8514, 0x806f: 0x806a, 0x8c1a: 0x8c1d };          // target -> its TEXTURE_BINDING_* query
const BUF_BINDING = { 0x8892: 0x8894, 0x8893: 0x8895, 0x8a11: 0x8a28, 0x8f36: 0x8f36, 0x8f37: 0x8f37, 0x88eb: 0x88ed, 0x88ec: 0x88ef, 0x8c8e: 0x8c8f };
const RB_BINDING = 0x8ca7, COMPLETION_STATUS = 0x91b1;
/** program queries that block until the program is linked (the first one after linkProgram is timed) */
const LINK_QUERIES = ['getProgramParameter', 'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation', 'getProgramInfoLog', 'getUniformBlockIndex'];
const isFace = (t) => t >= 0x8515 && t <= 0x851a;                                                  // TEXTURE_CUBE_MAP_POSITIVE_X .. NEGATIVE_Z
const bindTarget = (t) => (isFace(t) ? 0x8513 : t);
/** width / height of a TexImageSource (image, canvas, video, ImageBitmap, ImageData, VideoFrame) */
const srcW = (s) => (s ? s.naturalWidth || s.videoWidth || s.displayWidth || s.width || 0 : 0);
const srcH = (s) => (s ? s.naturalHeight || s.videoHeight || s.displayHeight || s.height || 0 : 0);

export function installHooks(R, w) {
  const now = R.now;
  const wrap = (obj, name, make, label, optional) => {
    const f = obj && obj[name];
    if (typeof f !== 'function') { if (!optional) R.miss(label || name); return; }
    obj[name] = make(f);
  };

  /* ------------------------------------------------------------------------------------------------------------ context creation */
  const HC = w.HTMLCanvasElement && w.HTMLCanvasElement.prototype;
  wrap(HC, 'getContext', (f) => function (type) {
    if (!/^(webgl2?|experimental-webgl)$/.test(type)) return f.apply(this, arguments);
    const t0 = now(), ctx = f.apply(this, arguments);
    if (ctx) R.onContext(this, ctx, type, t0, now());
    return ctx;
  }, 'canvas.getContext');

  /* ------------------------------------------------------------------------------------------------------------ WebGL bytes and times */
  const texState = new WeakMap();                        // WebGLTexture -> { storage, levels: Map('face:level' -> bytes), mips }
  const bufBytes = new WeakMap(), rbBytes = new WeakMap();
  const linking = new WeakSet();                         // programs linked and not queried yet
  const texTotal = (s) => (s.storage || [...s.levels.values()].reduce((a, b) => a + b, 0)) + s.mips;
  /** apply fn to the state of the texture bound to `target`, keeping R.gpu.textures in step */
  const onBoundTex = (gl, target, fn) => {
    const q = TEX_BINDING[bindTarget(target)];
    const tex = q && gl.getParameter(q);
    if (!tex) return;
    let s = texState.get(tex);
    if (!s) texState.set(tex, (s = { storage: 0, levels: new Map(), mips: 0 }));
    const before = texTotal(s);
    fn(s);
    R.gpu.textures += texTotal(s) - before;
  };
  const level = (target, lv, bytes) => (s) => { s.storage = 0; s.levels.set(target + ':' + lv, bytes); };

  for (const C of [w.WebGL2RenderingContext, w.WebGLRenderingContext]) {
    if (!C) continue;
    const P = C.prototype, gl2 = C === w.WebGL2RenderingContext, tag = gl2 ? 'webgl2.' : 'webgl.';
    // a WebGL 2 method absent from the WebGL 1 prototype is not a missing hook
    const timed = (name, after) => wrap(P, name, (f) => function () {
      const t0 = now(), r = f.apply(this, arguments), ms = now() - t0;
      try { after(this, arguments, ms); } catch (e) { /* bookkeeping only */ }
      return r;
    }, tag + name, !gl2);

    // texImage2D(target, level, ifmt, w, h, border, format, type, pixels) | (target, level, ifmt, format, type, source)
    timed('texImage2D', (gl, a, ms) => {
      const long = a.length >= 8, tw = long ? a[3] : srcW(a[5]), th = long ? a[4] : srcH(a[5]);
      const bytes = tw * th * bytesPerPixel(a[2], long ? a[6] : a[3], long ? a[7] : a[4]);
      onBoundTex(gl, a[0], level(a[0], a[1], bytes));
      R.upload(ms, bytes);
    });
    // texSubImage2D(target, level, x, y, w, h, format, type, pixels) | (target, level, x, y, format, type, source): an upload into an existing allocation
    timed('texSubImage2D', (gl, a, ms) => {
      const long = a.length >= 8, tw = long ? a[4] : srcW(a[6]), th = long ? a[5] : srcH(a[6]);
      R.upload(ms, tw * th * bytesPerPixel(0, long ? a[6] : a[4], long ? a[7] : a[5]));
    });
    timed('texStorage2D', (gl, a, ms) => {
      const kind = bindTarget(a[0]) === 0x8513 ? 'cube' : '2d';
      onBoundTex(gl, a[0], (s) => { s.levels.clear(); s.mips = 0; s.storage = textureBytes(a[3], a[4], bytesPerPixel(a[2]), { levels: a[1], kind }); });
      R.upload(ms, 0);
    });
    timed('texStorage3D', (gl, a, ms) => {
      const kind = a[0] === 0x806f ? '3d' : 'array';
      onBoundTex(gl, a[0], (s) => { s.levels.clear(); s.mips = 0; s.storage = textureBytes(a[3], a[4], bytesPerPixel(a[2]), { levels: a[1], depth: a[5], kind }); });
      R.upload(ms, 0);
    });
    timed('texImage3D', (gl, a, ms) => {
      const bytes = a[3] * a[4] * a[5] * bytesPerPixel(a[2], a[7], a[8]);
      onBoundTex(gl, a[0], level(a[0], a[1], bytes));
      R.upload(ms, bytes);
    });
    timed('texSubImage3D', (gl, a, ms) => R.upload(ms, 0));
    // compressedTexImage2D(target, level, ifmt, w, h, border, data | imageSize, srcOffset?, length?)
    timed('compressedTexImage2D', (gl, a, ms) => {
      const d = a[6];
      const bytes = typeof d === 'number' ? d : d && d.byteLength ? bufferBytes(d, a[7], a[8]) : Math.round(a[3] * a[4] * bytesPerPixel(a[2]));
      onBoundTex(gl, a[0], level(a[0], a[1], bytes));
      R.upload(ms, bytes);
    });
    timed('compressedTexSubImage2D', (gl, a, ms) => R.upload(ms, 0));
    timed('copyTexImage2D', (gl, a, ms) => {
      onBoundTex(gl, a[0], level(a[0], a[1], a[5] * a[6] * (isCompressed(a[2]) ? 1 : bytesPerPixel(a[2]))));
      R.upload(ms, 0);
    });
    // a generated mip chain adds a third of the base level (texImage2D path; texStorage already counted its levels)
    timed('generateMipmap', (gl, a) => onBoundTex(gl, a[0], (s) => {
      if (s.storage) return;
      let base = 0;
      for (const [k, v] of s.levels) if (k.endsWith(':0')) base += v;
      s.mips = Math.round(base / 3);
    }));
    wrap(P, 'deleteTexture', (f) => function (tex) {
      const s = tex && texState.get(tex);
      if (s) { R.gpu.textures -= texTotal(s); texState.delete(tex); }
      return f.apply(this, arguments);
    }, tag + 'deleteTexture');

    timed('bufferData', (gl, a) => {
      const q = BUF_BINDING[a[0]], buf = q && gl.getParameter(q);
      if (!buf) return;
      const bytes = bufferBytes(a[1], a[3], a[4]);
      R.gpu.buffers += bytes - (bufBytes.get(buf) || 0);
      bufBytes.set(buf, bytes);
    });
    wrap(P, 'deleteBuffer', (f) => function (buf) {
      if (buf && bufBytes.has(buf)) { R.gpu.buffers -= bufBytes.get(buf); bufBytes.delete(buf); }
      return f.apply(this, arguments);
    }, tag + 'deleteBuffer');
    const rbStore = (gl, bytes) => {
      const rb = gl.getParameter(RB_BINDING);
      if (!rb) return;
      R.gpu.renderbuffers += bytes - (rbBytes.get(rb) || 0);
      rbBytes.set(rb, bytes);
    };
    timed('renderbufferStorage', (gl, a) => rbStore(gl, a[2] * a[3] * bytesPerPixel(a[1])));
    if (P.renderbufferStorageMultisample) timed('renderbufferStorageMultisample', (gl, a) => rbStore(gl, a[3] * a[4] * bytesPerPixel(a[2]) * Math.max(1, a[1])));
    wrap(P, 'deleteRenderbuffer', (f) => function (rb) {
      if (rb && rbBytes.has(rb)) { R.gpu.renderbuffers -= rbBytes.get(rb); rbBytes.delete(rb); }
      return f.apply(this, arguments);
    }, tag + 'deleteRenderbuffer');

    timed('compileShader', (gl, a, ms) => R.shader('compile', ms));
    timed('linkProgram', (gl, a, ms) => { R.shader('link', ms); if (a[0]) linking.add(a[0]); });
    for (const q of LINK_QUERIES) wrap(P, q, (f) => function (prog, pname) {
      if (!prog || !linking.has(prog) || (q === 'getProgramParameter' && pname === COMPLETION_STATUS)) return f.apply(this, arguments);
      linking.delete(prog);
      const t0 = now(), r = f.apply(this, arguments);
      R.shader('wait', now() - t0);
      return r;
    }, tag + q, !gl2);
  }

  /* ------------------------------------------------------------------------------------------------------------ audio, object URLs, the pack */
  const AC = w.BaseAudioContext || w.AudioContext || w.webkitAudioContext;
  wrap(AC && AC.prototype, 'decodeAudioData', (f) => function (data, ok, fail) {
    const t0 = now();
    const done = (buf) => { try { R.audioDecoded(now() - t0, buf ? buf.length * buf.numberOfChannels * 4 : 0); } catch (e) { /* bookkeeping only */ } };
    const args = [data];
    if (typeof ok === 'function') args.push((buf) => { done(buf); return ok(buf); });
    if (fail !== undefined) args.push(fail);
    const r = f.apply(this, args);
    if (typeof ok !== 'function' && r && typeof r.then === 'function') r.then(done, () => {});
    return r;
  }, 'decodeAudioData');

  const U = w.URL;
  const urls = new Map();                               // object URL -> bytes
  wrap(U, 'createObjectURL', (f) => function (obj) {
    const u = f.apply(this, arguments);
    const n = obj && typeof obj.size === 'number' ? obj.size : 0;
    urls.set(u, n); R.blobs.alive++; R.blobs.bytes += n;
    return u;
  }, 'URL.createObjectURL');
  wrap(U, 'revokeObjectURL', (f) => function (u) {
    if (urls.has(u)) { R.blobs.alive--; R.blobs.bytes -= urls.get(u); urls.delete(u); }
    return f.apply(this, arguments);
  }, 'URL.revokeObjectURL');

  const DP = w.Document && w.Document.prototype;
  if (DP && typeof DP.getElementById === 'function') {
    const byId = DP.getElementById;
    DP.getElementById = function (id) {
      if (id === 'pl-assets') R.packLookup();
      return byId.apply(this, arguments);
    };
  } else R.miss('document.getElementById');
}
