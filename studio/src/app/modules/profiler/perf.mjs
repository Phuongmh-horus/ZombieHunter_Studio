// Profiler module, the pure part (docs/PROFILER.md section 5): what the "Hiệu năng" card shows from one report of the profiler add-on
// (src/profiler, window.__plProf.report()). No editor, no DOM: node tests
// import it. Grades are a reading aid for a playable on a phone (lower is better unless said): a report from headless Chromium (SwiftShader) or
// from a desktop is graded the same way, so read the device line first.

export const MB = 1048576;
export const SLOTS = Object.freeze(['sim', 'view', 'render', 'hud', 'other']);
/** limits of the grades: [pass up to, warn up to]; fps is higher-is-better */
export const LIMITS = Object.freeze({ firstFrame: [2500, 5000], fps: [50, 30], p95: [33.4, 50], missedPct: [10, 25], ramMB: [150, 300], blockMs: [200, 500] });

/** true for a report of the add-on */
export const isReport = (j) => !!(j && typeof j === 'object' && j.v === 1 && j.tool === 'pl-prof' && j.boot && j.frames && j.memory);
/** the text of a report file (the overlay's "Chép JSON", a saved report) -> the report, or null */
export function parseReport(text) {
  try { const j = JSON.parse(String(text || '')); return isReport(j) ? j : null; } catch (e) { return null; }
}

const num = (v) => (Number.isFinite(v) ? v : null);
const mb = (b) => (Number.isFinite(b) ? Math.round((b / MB) * 10) / 10 : null);
/** pass / warn / fail of a value against LIMITS[key]; 'na' without a value */
export function grade(key, v) {
  const [ok, bad] = LIMITS[key];
  if (!Number.isFinite(v)) return 'na';
  if (key === 'fps') return v >= ok ? 'pass' : v >= bad ? 'warn' : 'fail';
  return v <= ok ? 'pass' : v <= bad ? 'warn' : 'fail';
}
const worst = (list) => (list.includes('fail') ? 'fail' : list.includes('warn') ? 'warn' : list.some((x) => x === 'pass') ? 'pass' : 'na');

/**
 * The card's view of one report:
 *   device   name, dpr, screen, cores, deviceMemory, GPU, network, build name, heap API
 *   boot     first frame ms, the steps (ms, share of the first frame), the init rows, the longest main-thread block, the files read
 *   frames   fps, interval, jank, work and its split by system (avg ms and share), sim step, draw calls / triangles
 *   memory   now, peak, the GPU / CPU parts, the boot samples (series)
 *   markers  user / ad / phase / ui / error / ctx markers (newest 60)
 *   issues   what deserves a look: missing hooks, the loading cap, a lost context, error markers, slow grades
 *   grades   first frame, fps, p95, jank, RAM peak, block (and `verdict`, the worst of them)
 */
export function reportView(r) {
  if (!isReport(r)) return null;
  const env = r.env || {}, B = r.boot, F = r.frames, M = r.memory, self = r.self || {};
  const first = num(B.marks && B.marks.frame);
  const steps = (B.steps || []).map((s) => ({ id: s.id, ms: s.ms, from: s.from, share: first > 0 ? Math.round((s.ms / first) * 1000) / 10 : null }));
  const I = B.init || {}, tx = I.textures || {}, sh = I.shaders || {};
  const init = [
    { id: 'webgl', ms: num(I.webglContext) },
    { id: 'setLevel', ms: num(I.setLevel) },
    { id: 'whenReady', ms: I.whenReady ? num(I.whenReady.ms) : null, flag: I.whenReady && I.whenReady.capped ? 'capped' : '' },
    { id: 'compileAsync', ms: I.compileAsync ? num(I.compileAsync.ms) : null, flag: I.compileAsync ? '' : 'none' },
    { id: 'textures', ms: num(tx.ms), n: tx.n || 0, mb: mb(tx.bytes) },
    { id: 'shaders', ms: ['wait', 'link', 'compile'].reduce((a, k) => a + ((sh[k] && sh[k].ms) || 0), 0), n: (sh.link && sh.link.n) || 0 },
    { id: 'audio', ms: I.audio ? num(I.audio.ms) : null, n: I.audio ? I.audio.clips : 0, mb: I.audio ? mb(I.audio.pcm) : null },
  ];
  const work = (F.work && F.work.avg) || 0;
  const split = SLOTS.map((s) => { const a = (F.split && F.split[s] && F.split[s].avg) || 0; return { id: s, avg: a, share: work > 0 ? Math.round((a / work) * 1000) / 10 : 0 }; });
  const now = M.now || {}, peak = M.peak || {};
  const memory = {
    now: { total: mb(now.total), cpu: mb(now.cpu), cpuSource: now.cpuSource || '', heap: now.heap ? mb(now.heap.used) : null, heapLimit: now.heap ? mb(now.heap.limit) : null,
      gpu: now.gpu ? { total: mb(now.gpu.total), textures: mb(now.gpu.textures), buffers: mb(now.gpu.buffers), renderbuffers: mb(now.gpu.renderbuffers), drawingBuffer: mb(now.gpu.drawingBuffer) } : null,
      unzipped: now.assets ? mb(now.assets.unzipped) : null, packText: now.assets ? mb(now.assets.packChars) : null, audio: mb(now.audio), three: now.three || null },
    peak: { total: mb(peak.total), gpu: mb(peak.gpu), heap: peak.heap ? mb(peak.heap) : null },
    series: [...(B.memory || []), ...(M.samples || [])].map((s) => ({ t: s.t, tag: s.tag, total: mb(s.total), gpu: mb(s.gpu && s.gpu.total) })),
  };
  const grades = {
    firstFrame: grade('firstFrame', first), fps: grade('fps', F.fps), p95: grade('p95', F.interval && F.interval.p95),
    jank: grade('missedPct', F.jank && F.jank.missedPct), ram: grade('ramMB', mb(peak.total)), block: grade('blockMs', B.block && B.block.maxMs),
  };
  const markers = (r.markers || []).filter((m) => m.kind !== 'boot').slice(-60);
  const issues = [];
  const missing = (self.hooks && self.hooks.missing) || [];
  if (missing.length) issues.push({ id: 'hooks', level: 'warn', n: missing.length, detail: missing.join(', ') });
  if (I.whenReady && I.whenReady.capped) issues.push({ id: 'capped', level: 'warn' });
  if (r.render && r.render.contextLost > 0) issues.push({ id: 'ctxLost', level: 'fail', n: r.render.contextLost });
  const errs = (r.markers || []).filter((m) => m.kind === 'error');
  if (errs.length) issues.push({ id: 'errors', level: 'warn', n: errs.length, detail: errs.slice(0, 3).map((m) => m.name).join(' | ') });
  const after = r.render && r.render.afterBoot;
  if (after && ((after.shaders && after.shaders.link && after.shaders.link.n) || 0) > 0) issues.push({ id: 'lateShaders', level: 'warn', n: after.shaders.link.n });
  if (after && after.textures && after.textures.n > 0) issues.push({ id: 'lateUploads', level: 'info', n: after.textures.n, mb: mb(after.textures.bytes) });
  if (r.late) issues.push({ id: 'late', level: 'info' });
  const gl = env.webgl || {}, b = env.build || {};
  return {
    device: { name: deviceName(env.ua), ua: env.ua || '', dpr: env.dpr, screen: env.screen ? `${env.screen.w}×${env.screen.h}` : '', viewport: env.viewport ? `${env.viewport.w}×${env.viewport.h}` : '',
      cores: env.cores, deviceMemory: env.deviceMemory, gpu: gl.renderer || '', webgl: gl.type || '', msaa: gl.antialias ? gl.samples || 0 : 0, heapApi: !!env.heapApi,
      network: b.network || '', build: b.name || '', pack: mb(b.packChars) },
    boot: { first, steps, init, block: B.block || null, files: (B.files || []).length, packReads: (B.pack && B.pack.reads) || [] },
    frames: { recorded: F.recorded, fps: num(F.fps), interval: F.interval || {}, jank: F.jank || {}, work: F.work || {}, split, simStep: F.simStep || {}, stepsMax: F.stepsPerFrame ? F.stepsPerFrame.max : null,
      calls: F.draw && F.draw.calls ? F.draw.calls : {}, tris: F.draw && F.draw.triangles ? F.draw.triangles : {} },
    memory, markers, issues, grades, verdict: worst(Object.values(grades)),
    self: { msPerFrame: num(self.msPerFrame), overlay: self.overlay || null },
  };
}

/** the newest `n` frames that were not paused, as columns (t, dt, work and the split), for the card's chart; null without frame columns */
export function frameSeries(r, n = 600) {
  const raw = r && r.frames && r.frames.raw;
  if (!raw || !Array.isArray(raw.t)) return null;
  const keep = [];
  for (let i = raw.t.length - 1; i >= 0 && keep.length < n; i--) if (raw.paused[i] !== 1) keep.push(i);
  keep.reverse();
  const col = (f) => keep.map((i) => (raw[f] ? raw[f][i] : null));
  const out = { n: keep.length, t: col('t'), dt: col('dt'), work: col('work') };
  for (const s of SLOTS) if (s !== 'other') out[s] = col(s);
  out.other = keep.map((i, k) => Math.max(0, (raw.work[i] || 0) - ['sim', 'view', 'render', 'hud'].reduce((a, s) => a + (out[s][k] || 0), 0)));
  return out;
}

/** a short device name from a User-Agent: "iPhone · Safari 18", "Android 14 · Pixel 7 · Chrome 141", "Windows · Chrome 141" */
export function deviceName(ua) {
  const s = String(ua || '');
  if (!s) return '?';
  let os = '', model = '';
  let m;
  if ((m = /\((iPhone|iPad|iPod)[^)]*OS (\d+)[_\d]*/.exec(s))) { os = `${m[1]} iOS ${m[2]}`; }
  else if ((m = /Android (\d+(?:\.\d+)?)(?:;\s*([^;)]+))?/.exec(s))) { os = `Android ${m[1]}`; model = m[2] && !/^(wv|K|Linux|U)$/.test(m[2].trim()) ? m[2].trim().replace(/\s*Build\/.*$/, '') : ''; }
  else if (/Windows/.test(s)) os = 'Windows';
  else if (/Mac OS X|Macintosh/.test(s)) os = 'macOS';
  else if (/Linux/.test(s)) os = 'Linux';
  let br = '';
  if ((m = /(?:EdgA?|EdgiOS)\/(\d+)/.exec(s))) br = `Edge ${m[1]}`;
  else if ((m = /SamsungBrowser\/(\d+)/.exec(s))) br = `Samsung Internet ${m[1]}`;
  else if ((m = /(?:CriOS|Chrome)\/(\d+)/.exec(s))) br = /; wv\)/.test(s) ? `WebView ${m[1]}` : `Chrome ${m[1]}`;
  else if ((m = /(?:FxiOS|Firefox)\/(\d+)/.exec(s))) br = `Firefox ${m[1]}`;
  else if ((m = /Version\/(\d+)[.\d]* (?:Mobile\/\S+ )?Safari/.exec(s))) br = `Safari ${m[1]}`;
  return [os, model, br].filter(Boolean).join(' · ') || s.slice(0, 40);
}
