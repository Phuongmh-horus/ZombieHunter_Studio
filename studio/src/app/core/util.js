// Small helpers shared by the whole editor (pure, no DOM unless noted).
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const noop = () => {};
let _uid = 0;
export const uid = (p = 'id') => `${p}${(++_uid).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** JSON-style deep clone (typed arrays are copied too). */
export function deepClone(v) {
  if (v === null || typeof v !== 'object') return v;
  if (ArrayBuffer.isView(v)) return v.slice();
  if (Array.isArray(v)) return v.map(deepClone);
  const o = {};
  for (const k of Object.keys(v)) o[k] = deepClone(v[k]);
  return o;
}
export function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!deepEqual(a[k], b[k])) return false;
  return true;
}

/** 'a.b.0.c' -> value (undefined when a segment is missing) */
export function getPath(obj, path) {
  if (path === '' || path == null) return obj;
  let o = obj;
  for (const k of String(path).split('.')) { if (o == null) return undefined; o = o[k]; }
  return o;
}
/** sets obj['a']['b'][0]['c'] = value (missing containers are created: numeric segment -> array) */
export function setPath(obj, path, value) {
  const keys = String(path).split('.');
  let o = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    if (o[k] == null || typeof o[k] !== 'object') o[k] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    o = o[k];
  }
  o[keys[keys.length - 1]] = value;
  return obj;
}

export function debounce(fn, ms) {
  let h = 0, lastArgs = null;
  const d = (...a) => { lastArgs = a; clearTimeout(h); h = setTimeout(() => { h = 0; fn(...lastArgs); }, typeof ms === 'function' ? ms() : ms); };
  d.cancel = () => { clearTimeout(h); h = 0; };
  d.flush = () => { if (h) { clearTimeout(h); h = 0; fn(...lastArgs); } };
  return d;
}
export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function fmtBytes(n) {
  if (!(n >= 0)) return '-';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}
/** seconds -> '1:05.5' */
export function fmtTime(s, dec = 1) {
  if (!Number.isFinite(s)) return '-';
  const neg = s < 0; s = Math.abs(s);
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${neg ? '-' : ''}${m}:${r.toFixed(dec).padStart(dec ? 3 + dec : 2, '0')}`;
}
export const fmtNum = (n, d = 0) => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) : '-');
export const pct = (v, d = 0) => (Number.isFinite(v) ? `${(v * 100).toFixed(d)}%` : '-');

export function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
export const downloadText = (text, name, mime = 'text/plain') => downloadBlob(new Blob([text], { type: mime + ';charset=utf-8' }), name);

export const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'untitled';

/** [r,g,b,a] 0..1  <->  '#rrggbb' */
export const rgbaToHex = (c) => '#' + [0, 1, 2].map((i) => Math.round(clamp(c?.[i] ?? 0, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
export const hexToRgba = (h, a = 1) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return [1, 1, 1, a]; const n = parseInt(m[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a]; };

export const isTyping = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !(el.type === 'range' || el.type === 'checkbox' || el.type === 'button'));
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

/** 'ctrl+shift+z' style shortcut -> display text ('Ctrl+Shift+Z') */
export function shortcutLabel(sc) {
  if (!sc) return '';
  return String(sc).split('+').map((p) => ({ ctrl: isMac ? '⌘' : 'Ctrl', shift: 'Shift', alt: isMac ? '⌥' : 'Alt', space: 'Space', del: 'Del', esc: 'Esc', enter: 'Enter', backspace: '⌫', plus: '+', minus: '−' }[p.toLowerCase()] || (p.length === 1 || /^f\d{1,2}$/i.test(p) ? p.toUpperCase() : p))).join(isMac ? '' : '+');
}
