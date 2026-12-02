// Video editor state (pure, no DOM): what the VE changes while recording. It lives in localStorage (key zombie_hunter.ve.v1), never in the project, so it never reaches the exported ad.
//   { hideUi, hand: { on, size, normal, clicked, pn, pc }, cams: [{ id, name, cam }] }   cams[0] = 'c1' "Camera 1" (always there, cannot be removed); cam = {} (follows the project camera) or a complete Cam
//   (properties/camera.mjs) that replaces the project camera in a PlayTest tab showing that camera. An older stored `cam` becomes cams[0].cam.
import { normalizeCam, camToSettings } from '../properties/camera.mjs';
import { setPath, deepClone } from '../../core/util.js';

export const VE_KEY = 'zombie_hunter.ve.v1';
export const HAND_LIMITS = Object.freeze({ size: [24, 400] });
export const HAND_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M22 6c3 0 5 2 5 5v17l2-1c3-1 6 0 7 3l1 1c3-1 6 0 7 3 3-1 6 1 7 4l2 11c1 7-4 13-11 13H33c-5 0-9-3-11-7l-9-15c-2-3 0-6 3-6 2 0 4 1 5 3l1 2V11c0-3 2-5 5-5z" fill="#fff" stroke="#222" stroke-width="3" stroke-linejoin="round"/></svg>');

export const defaultVe = () => ({ hideUi: false, hand: { on: false, size: 96, normal: '', clicked: '', pn: [0.2, 0.1], pc: [0.2, 0.1] }, cams: [{ id: 'c1', name: 'Camera 1', cam: {} }] });
export const MAX_CAMS = 8;
export const CAM1 = 'c1';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clamp01 = (v, f) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : f);
const pivot = (v, f) => [clamp01(Array.isArray(v) ? v[0] : undefined, f[0]), clamp01(Array.isArray(v) ? v[1] : undefined, f[1])];
const image = (v) => (typeof v === 'string' && /^(data:|blob:|https?:)/.test(v) ? v : '');

/** a complete, valid VE state from anything (a stored value of an older or broken build): invalid fields fall back to the defaults */
export function normalizeVe(raw) {
  const d = defaultVe(), r = isObj(raw) ? raw : {}, h = isObj(r.hand) ? r.hand : {};
  const [lo, hi] = HAND_LIMITS.size;
  return {
    hideUi: r.hideUi === true,
    hand: {
      on: h.on === true, size: typeof h.size === 'number' && Number.isFinite(h.size) ? Math.min(hi, Math.max(lo, Math.round(h.size))) : d.hand.size,
      normal: image(h.normal), clicked: image(h.clicked), pn: pivot(h.pn, d.hand.pn), pc: pivot(h.pc, d.hand.pc),
    },
    cams: normalizeCams(Array.isArray(r.cams) ? r.cams : [{ id: CAM1, cam: r.cam }]),
  };
}
function normalizeCams(list) {
  const seen = new Set(), out = [];
  for (const c of list.slice(0, MAX_CAMS)) {
    const id = isObj(c) && typeof c.id === 'string' && /^c\d{1,3}$/.test(c.id) && !seen.has(c.id) ? c.id : null;
    if (!id) continue;
    seen.add(id);
    out.push({ id, name: typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 40) : '', cam: hasCamOverride(c.cam) ? normalizeCam(c.cam) : {} });
  }
  if (!seen.has(CAM1)) out.unshift({ id: CAM1, name: '', cam: {} });
  else out.unshift(...out.splice(out.findIndex((c) => c.id === CAM1), 1));
  out.forEach((c, i) => { if (!c.name) c.name = `Camera ${i + 1}`; });
  return out;
}
export const camById = (ve, id) => (ve.cams.find((c) => c.id === id) || ve.cams[0]);
/** a new camera after the last one (a copy of `fromCam` when given); null at MAX_CAMS. Pure: returns the new state */
export function addCam(ve, fromCam) {
  if (ve.cams.length >= MAX_CAMS) return null;
  let n = 2; while (ve.cams.some((c) => c.id === 'c' + n)) n++;
  return { ...ve, cams: [...ve.cams, { id: 'c' + n, name: `Camera ${ve.cams.length + 1}`, cam: hasCamOverride(fromCam) ? normalizeCam(fromCam) : {} }] };
}
/** without Camera 1 (it cannot be removed) */
export const removeCam = (ve, id) => (id === CAM1 ? ve : { ...ve, cams: ve.cams.filter((c) => c.id !== id) });
export const renameCam = (ve, id, name) => ({ ...ve, cams: ve.cams.map((c) => (c.id === id && String(name).trim() ? { ...c, name: String(name).trim().slice(0, 40) } : c)) });
export const hasCamOverride = (cam) => isObj(cam) && Object.keys(cam).length > 0;

export function loadVe(storage) {
  try { return normalizeVe(JSON.parse(storage.getItem(VE_KEY) || 'null')); } catch (e) { return defaultVe(); }
}
/** true when saved (false: private mode or over the quota, the state stays in memory) */
export function saveVe(storage, ve) {
  try { storage.setItem(VE_KEY, JSON.stringify(ve)); return true; } catch (e) { return false; }
}

/** the PlayTest settings with the VE camera on top: the paths GameAdapter.camera maps the Cam to are written into a COPY (undefined values skipped); no override, no camera hook -> the same object */
export function withVeCamera(settings, ve, hook, camId = CAM1) {
  const cam = ve && ve.cams ? camById(ve, camId).cam : ve && ve.cam;
  if (!hook || !hasCamOverride(cam)) return settings;
  const map = camToSettings(cam, hook, settings), out = deepClone(settings || {});
  for (const [p, v] of Object.entries(map)) if (v !== undefined) setPath(out, p, deepClone(v));
  return out;
}
/** the settings paths the VE camera writes (what the PlayTest tab checks against adapter.liveSettingPaths) */
export const veCameraPaths = (ve, hook, settings, camId = CAM1) => {
  const cam = ve && ve.cams ? camById(ve, camId).cam : ve && ve.cam;
  return hook && hasCamOverride(cam) ? Object.keys(camToSettings(cam, hook, settings)) : [];
};

/** `<project>-<yyyy-mm-ddThh-mm-ss>.webm`: the project name reduced to a file-name alphabet (accents dropped), "studiocore" when nothing is left */
export function recordName(project, date = new Date()) {
  const slug = String(project || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'studiocore';
  return `${slug}-${date.toISOString().replace(/[:.]/g, '-').slice(0, 19)}.webm`;
}
