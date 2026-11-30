// Recorder state and rules (pure, no DOM), like Unity's Recorder window with Movie recorders only. Kept in localStorage (zombie_hunter.recorder.v1), never in the project.
//   { fps, playback, capFps, items: [{ id, name, on, source, camId, res, flipY, codec, quality, audio, fileName, take }] }
// source: 'game' (the first PlayTest tab) | 'camera' (the PlayTest tab showing camId); res: 'game' (the frame as it is) | '240' | '480' | '720' | '1080' | '1440' | '2160' (short side, px)
// codec: 'mp4' (H.264, falls back to WebM when the browser cannot) | 'webm'; quality: 'low' | 'med' | 'high'

export const REC_KEY = 'zombie_hunter.recorder.v1';
export const FPS = Object.freeze([24, 30, 60, 90]);
export const RES = Object.freeze(['game', '240', '480', '720', '1080', '1440', '2160']);
export const RES_LABEL = Object.freeze({ game: 'Use Game View', 240: '240p', 480: '480p', 720: '720p (HD)', 1080: '1080p (FHD)', 1440: '1440p (QHD)', 2160: '2160p (4K UHD)' });
export const QUALITY = Object.freeze(['low', 'med', 'high']);
export const WILDCARDS = Object.freeze(['<Recorder>', '<Take>', '<Date>', '<Time>', '<Project>', '<Product>', '<Scene>', '<Resolution>', '<Camera>', '<Frame Rate>']);
export const DEFAULT_FILE = '<Recorder>_<Take>';
export const MAX_ITEMS = 6;                 // one VideoEncoder + one canvas each
const BPP = { low: 0.05, med: 0.1, high: 0.2 };   // bits per pixel per frame
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pick = (v, list, f) => (list.includes(v) ? v : f);

export const newItem = (id, name) => ({ id, name, on: true, source: 'game', camId: 'c1', res: 'game', flipY: false, codec: 'mp4', quality: 'med', audio: true, fileName: DEFAULT_FILE, take: 1 });
export const defaultRecorder = () => ({ fps: 30, playback: 'constant', capFps: true, items: [newItem('r1', 'Movie')] });

/** the first free `Movie`, `Movie (1)`, `Movie (2)` ... */
export function uniqueName(items, base = 'Movie') {
  const used = new Set(items.map((i) => i.name));
  if (!used.has(base)) return base;
  let n = 1; while (used.has(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}
export function addItem(rec, from) {
  if (rec.items.length >= MAX_ITEMS) return null;
  let n = 1; while (rec.items.some((i) => i.id === 'r' + n)) n++;
  const item = { ...(from || newItem('', '')), id: 'r' + n, name: uniqueName(rec.items, from ? from.name.replace(/ \(\d+\)$/, '') : 'Movie'), take: 1 };
  return { ...rec, items: [...rec.items, item] };
}
export const removeItem = (rec, id) => ({ ...rec, items: rec.items.filter((i) => i.id !== id) });

/** a complete, valid recorder state from anything (a stored value of an older or broken build) */
export function normalizeRecorder(raw) {
  const d = defaultRecorder(), r = isObj(raw) ? raw : {}, seen = new Set(), items = [];
  for (const it of (Array.isArray(r.items) ? r.items : []).slice(0, MAX_ITEMS)) {
    if (!isObj(it) || typeof it.id !== 'string' || !/^r\d{1,3}$/.test(it.id) || seen.has(it.id)) continue;
    seen.add(it.id);
    const take = Number.isFinite(it.take) ? Math.min(9999, Math.max(1, Math.floor(it.take))) : 1;
    items.push({
      id: it.id, name: typeof it.name === 'string' && it.name.trim() ? it.name.trim().slice(0, 40) : 'Movie', on: it.on !== false,
      source: pick(it.source, ['game', 'camera'], 'game'), camId: typeof it.camId === 'string' && /^c\d{1,3}$/.test(it.camId) ? it.camId : 'c1',
      res: pick(String(it.res), RES, 'game'), flipY: it.flipY === true, codec: pick(it.codec, ['mp4', 'webm'], 'mp4'), quality: pick(it.quality, QUALITY, 'med'),
      audio: it.audio !== false, fileName: typeof it.fileName === 'string' && it.fileName.trim() ? it.fileName.slice(0, 120) : DEFAULT_FILE, take,
    });
  }
  return {
    fps: FPS.includes(r.fps) ? r.fps : d.fps, playback: pick(r.playback, ['constant', 'variable'], d.playback), capFps: r.capFps !== false,
    items: items.length ? items : (Array.isArray(r.items) && r.items.length === 0 ? [] : d.items),
  };
}
export function loadRecorder(storage) {
  try { return normalizeRecorder(JSON.parse(storage.getItem(REC_KEY) || 'null')); } catch (e) { return defaultRecorder(); }
}
export function saveRecorder(storage, rec) {
  try { storage.setItem(REC_KEY, JSON.stringify(rec)); return true; } catch (e) { return false; }
}

/** the output size: 'game' keeps the frame (even numbers: H.264 needs them); a number is the SHORT side in px, the frame's aspect is kept,
 *  snapped to 16:9 / 4:3 / 1:1 / 19.5:9 when the frame is within 1 % of it (a 9:16 frame on screen is a pixel off: 2160 gives exactly 2160x3840) */
export function resolveSize(res, gameW, gameH) {
  const even = (v) => Math.max(2, Math.round(v / 2) * 2);
  const gw = Math.max(1, gameW || 1), gh = Math.max(1, gameH || 1), p = Number(res);
  if (!(p > 0)) return [even(gw), even(gh)];
  let k = Math.max(gw, gh) / Math.min(gw, gh);
  for (const std of [16 / 9, 4 / 3, 1, 19.5 / 9]) if (Math.abs(k / std - 1) < 0.01) k = std;
  return gw <= gh ? [even(p), even(p * k)] : [even(p * k), even(p)];
}
/** the first free `name`, `name (1)`, `name (2)` ... (before the extension) for which the async `taken(candidate)` is false: a file is never written over another */
export async function freeName(taken, name) {
  const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  let out = name;
  for (let n = 1; await taken(out); n++) out = `${base} (${n})${ext}`;
  return out;
}
/** bits per second: pixels x fps x a factor of the quality, within 1..80 Mbps (4K 60 fps H.264 needs ~50-70) */
export const bitrate = (w, h, fps, quality) => Math.round(Math.min(80e6, Math.max(1e6, w * h * fps * (BPP[quality] || BPP.med))));

/** reduced to a file-name alphabet: accents dropped, path characters removed, spaces -> _, no leading / trailing - _ . */
const fileSafe = (v) => v.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').replace(/[\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, '_').replace(/^[-_.]+|[-_.]+$/g, '').slice(0, 100);
const pad = (n, w = 2) => String(n).padStart(w, '0');
/** the file name (no extension) of a template: `<Recorder>_<Take>` ... Unknown wildcards vanish, path characters are removed, nothing left -> the recorder name */
export function expandWildcards(tpl, ctx) {
  const d = ctx.date || new Date(), iso = d.toISOString();
  const v = {
    recorder: ctx.recorder, take: pad(ctx.take, 3), date: iso.slice(0, 10), time: iso.slice(11, 19).replace(/:/g, '-'), project: ctx.project, product: ctx.product,
    scene: ctx.scene, resolution: ctx.resolution, camera: ctx.camera, 'frame rate': String(ctx.fps),
  };
  const out = String(tpl).replace(/<\s*([a-z ]+?)\s*>/gi, (m, k) => (v[k.toLowerCase()] ?? ''));
  return fileSafe(out) || fileSafe(String(ctx.recorder || '')) || 'Movie';
}
