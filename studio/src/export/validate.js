// Validation helpers of the exporter (settings, level, produced HTML). Pure JS. Every finding is { code, message[, severity] }; the codes are stable
// strings (EXPORT_CODES lists them with an English description: the editor translates by code).
import { validateDoc } from '../shared/ui/doc.mjs';

export const EXPORT_CODES = {
  NETWORK_UNKNOWN: 'The requested ad network id is not known (see listNetworks()).',
  RUNTIME_MISSING: 'runtimeJs (the IIFE built by build/runtime.mjs) was not provided.',
  RUNTIME_UNSAFE: 'The runtime code contains "</script" or "<!--" and cannot be inlined into an HTML script element.',
  BANK_MISSING_DOC: 'A data document the game requires (adapter.docPaths, e.g. rules.json, items.json) is not in the asset bank. A missing audio/ document is only a warning: the ad is silent.',
  BANK_MISSING_ASSET: 'A file the level needs (adapter.assetManifest files / missing) is not in the asset bank.',
  LEVEL_PARSE: 'The level could not be parsed.',
  LEVEL_SIM_FAIL: 'The headless simulation could not start / step this level (see the message).',
  LEVEL_INVALID: 'The game adapter validateLevel() reported an error (the code of the original issue is in the message).',
  MODEL_MISSING: 'A model the level needs is not in the bank (a code an adapter may put in assetManifest().missing[].code).',
  SPRITE_MISSING: 'A sprite the level needs is not in the bank (adapter missing[].code).',
  SOUND_MISSING: 'A sound the level can play is not in the bank (adapter missing[] with fatal:false: the sound is skipped).',
  SETTINGS_INVALID: 'settings must be an object.',
  SETTINGS_TYPE: 'A setting has the wrong type or is out of range.',
  SETTINGS_UNKNOWN_KEY: 'Unknown setting key (kept, but nothing reads it).',
  AD_INVALID: 'ad must be an object.',
  AD_STORE_URLS: 'ad.storeUrls is malformed.',
  AD_STORE_URL_INVALID: 'A store URL does not look like a store link.',
  AD_NO_STORE_URL: 'No store URL configured.',
  AD_ORIENTATION: 'ad.orientation must be auto, portrait or landscape.',
  AD_NUMBER: 'A numeric ad option is invalid.',
  AD_BOOLEAN: 'A boolean ad option is invalid.',
  AD_POSTER: 'ad.poster must be a data:image/...;base64 URL.',
  AD_TEXTS: 'ad.texts must map a language to an object of strings (end-card / button texts).',
  AD_IOS_PLACEHOLDER: 'The iOS store link still has the placeholder App Store id (id0000000000): replace it with the real link before running the ad.',
  AD_POSTER_BIG: 'ad.poster is large.',
  AD_TRACKING: 'ad.tracking is malformed or, when enabled, its endpoint / appId / creativeId / client options are invalid.',
  TRACKING_SKIPPED: 'ad.tracking is on but was left out of this export (the network forbids network requests, or no tracking script was built).',
  TRACKING_DISCOURAGED: 'ad.tracking is on and the network does not document network requests as allowed: analytics may be blocked or fail review.',
  AD_TIMECAP_SHORT: 'ad.endCardAfterSeconds is under 5 s: the player barely sees the first cash before the end card.',
  OPTIONS_INVALID: 'An export option is invalid.',
  PROFILER_BUILD: 'The profiler add-on is in this file (options.profiler): a test build to measure the ad on a device, never to upload to a network.',
  AD_PROFILER_CODE: 'The produced HTML contains the profiler add-on (its __plProf global) although the profiler option is off.',
  SIZE_LIMIT: 'The produced file is larger than the network limit.',
  SIZE_NEAR_LIMIT: 'The produced file is within 10 % of the network limit.',
  SIZE_LEVER_APPLIED: 'The file was over its network limit, so the exporter turned a size lever on by itself (info: base85 pack, lite textures, lite audio, music off) and measured the saving.',
  SIZE_LEVERS_EXHAUSTED: 'Every automatic size lever is on and the file is still over the network limit (info; the SIZE_LIMIT error stays).',
  LITE_ASSETS: 'Textures or audio of the pack use the precomputed lite variants (data/tex-lite, data/audio-lite): smaller files, slightly lower image / sound quality.',
  EXTERNAL_URL: 'The produced HTML references an external URL that the network profile does not allow.',
  EXTERNAL_URL_RUNTIME: 'The runtime code contains an http(s) URL string (informational: inert strings of the bundled libraries).',
  COMPRESSED_RUNTIME: 'compressRuntime injects the runtime through a script element created at run time; some networks may reject that.',
  FORBIDDEN_API: 'The produced HTML contains a forbidden API token (localStorage, eval ...).',
  NON_ASCII: 'The produced HTML contains non-ASCII bytes (the exporter itself only writes ASCII; network snippets may not).',
  SETTINGS_ADJUSTED: 'The exporter changed a setting to keep the ad consistent (the message says which).',
  AUTO_CTA_FORBIDDEN: 'An automatic redirect option is set but the network forbids automatic redirects: the adapter refuses them.',
  AUTO_CTA_DISCOURAGED: 'An automatic redirect option is set and the network discourages automatic redirects (review risk).',
  LEVEL_WARNING: 'The game adapter validateLevel() reported a warning (the code of the original issue is in `source`).',
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/**
 * schema of the playable settings: key -> check(value) => problem string | null; nested objects use { _obj: {...} } (`_open: true` inside accepts unknown keys, e.g. quality tiers
 * that the renderer adds). Generic host keys (host.js) + the game knobs of CONTRACTS 10.3 (`game`), 12 (`ui`) and 11 (`quality`). The game may add more with the optional
 * `GameAdapter.settingsSchema` (same format, merged by validateSettings(settings, extra)).
 */
const range = (lo, hi) => (v) => (isNum(v) && v >= lo && v <= hi ? null : `number ${lo}..${hi}`);
const intRange = (lo, hi) => (v) => (Number.isInteger(v) && v >= lo && v <= hi ? null : `integer ${lo}..${hi}`);
const nullable = (fn) => (v) => (v === null ? null : fn(v));
const oneOf = (...a) => (v) => (a.includes(v) ? null : `one of ${a.map((x) => `'${x}'`).join(', ')}`);
export const GAME_SCHEMA = {
  goalCash: nullable(range(1, 1e12)),
  cashMult: range(0.01, 1000),
  chipRateMult: range(0.05, 50),
  startCharges: range(0, 50), maxCharges: range(1, 50),
  startCash: range(0, 1e12), coinRateLevel: intRange(0, 100),
  machineLevels: (v) => (isObj(v) && Object.values(v).every((x) => Number.isInteger(x) && x >= 0 && x <= 20) ? null : 'object of integer levels 0..20'),
  shredderDps: range(0.01, 100),
  gems: nullable(bool),
  streak: bool,
  shake: { _obj: { enabled: nullable(bool), cooldown: range(0, 600) } },
  maxChips: intRange(10, 1000),
  upgrades: { _obj: { coinRate: bool, machines: bool } },
  autoTap: { _obj: { enabled: bool, interval: range(0.02, 10) } },
};
const SETTINGS_SCHEMA = {
  background: (v) => (Number.isInteger(v) && v >= 0 && v <= 0xffffff ? null : 'integer 0..0xffffff (RGB)'),
  seed: (v) => (Number.isInteger(v) ? null : 'integer'),
  autoStart: (v) => (typeof v === 'boolean' ? null : 'boolean'),
  quality: { _obj: { _open: true, maxPixelRatio: (v) => (isNum(v) && v >= 0.5 && v <= 4 ? null : 'number 0.5..4'), antialias: bool, tier: oneOf('low', 'medium', 'high'), post: oneOf('off', 'lite'), profile: oneOf('full', 'lite') } },
  ui: { _obj: { lang: oneOf('vi', 'en'), texts: (v) => (isObj(v) && Object.values(v).every((x) => typeof x === 'string') ? null : 'object of strings'), cta: { _obj: { persistent: bool } }, muteButton: bool, mutePosition: (v) => (['bl', 'br', 'tl', 'tr'].includes(v) ? null : "one of 'bl', 'br', 'tl', 'tr'"), showMission: bool } },
  audio: { _obj: { enabled: bool, bgm: bool, profile: oneOf('full', 'lite'), volume: (v) => (isNum(v) && v >= 0 && v <= 3 ? null : 'number 0..3'),
    masterVolume: range(0, 1), bgmVolume: range(0, 1), sfxVolume: range(0, 1), bgmData: str, bgmName: str,   // Properties module (the game applies them)
    sfx: (v) => (isObj(v) && Object.values(v).every((x) => isNum(x) && x >= 0 && x <= 1) ? null : 'object of volumes 0..1 (one per sound event)') } },
  backgroundMode: oneOf('default', 'image', 'color'),
  camera: { _obj: { projection: oneOf('perspective', 'orthographic'), position: vec3, rotation: vec3, fov: range(1, 179), orthSize: range(0.001, 1e4), near: range(0.0001, 1e5), far: range(0.001, 1e6) } },
  game: { _obj: GAME_SCHEMA },
  uiDoc: (v) => { if (v == null) return null; const r = validateDoc(v); return r.ok ? null : `a studio-ui/1 document (${r.errors.slice(0, 2).map((e) => e.message).join('; ')})`; },
  backgroundImage: (v) => (v == null || typeof v === 'string' ? null : 'string (bank path or data URL, empty = none)'),
  assetGlobal: (v) => (v == null || isObj(v) ? null : 'object { image?: { q, scale }, audio?: { gain, mono, kbps } }'),
  modelDetail: (v) => (v == null || (isObj(v) && Object.values(v).every((x) => isNum(x) && x >= 0.05 && x <= 1)) ? null : 'object of model details { id: 0.05..1 }'),
  modelGlobal: (v) => (v == null || (isObj(v) && (v.fit === 'budget' || (isNum(v.detail) && v.detail >= 0.05 && v.detail <= 1))) ? null : 'object { detail: 0.05..1 } or { fit: "budget" }'),
  assetPrefs: (v) => (v == null || (isObj(v) && Object.values(v).every(isObj)) ? null : 'object of per-file edits { path: { q, scale } | { trim, gain, mono, kbps } }'),
  endCardDelay: (v) => (isNum(v) && v >= 0 && v <= 30 ? null : 'number 0..30'),
  maxRetries: (v) => (Number.isInteger(v) && v >= 0 ? null : 'integer >= 0'),
};
function bool(v) { return typeof v === 'boolean' ? null : 'boolean'; }
function str(v) { return typeof v === 'string' ? null : 'string'; }
function vec3(v) { return Array.isArray(v) && v.length === 3 && v.every(isNum) ? null : 'array of 3 numbers'; }
export const KNOWN_SETTING_KEYS = Object.keys(SETTINGS_SCHEMA);

/** -> [{ code, message, severity }] */
export function validateSettings(settings, extra = null) {
  const SCHEMA = extra ? { ...SETTINGS_SCHEMA, ...extra } : SETTINGS_SCHEMA;
  const out = [];
  if (settings === undefined || settings === null) return out;
  if (!isObj(settings)) return [{ code: 'SETTINGS_INVALID', message: 'settings must be an object', severity: 'error' }];
  const walk = (obj, schema, path) => {
    for (const k of Object.keys(obj)) {
      const rule = schema[k];
      const p = path ? `${path}.${k}` : k;
      if (k === '_open') continue;
      if (rule === undefined) { if (!schema._open) out.push({ code: 'SETTINGS_UNKNOWN_KEY', message: `unknown setting '${p}'`, severity: 'warning' }); continue; }
      if (typeof rule === 'function') {
        const bad = rule(obj[k]);
        if (bad) out.push({ code: 'SETTINGS_TYPE', message: `settings.${p} must be ${bad} (got ${JSON.stringify(obj[k])})`, severity: 'error' });
      } else if (rule._obj) {
        if (!isObj(obj[k])) out.push({ code: 'SETTINGS_TYPE', message: `settings.${p} must be an object`, severity: 'error' });
        else walk(obj[k], rule._obj, p);
      }
    }
  };
  walk(settings, SCHEMA, '');
  return out;
}

/* ------------------------------------------------------------------------------------------------------------------------------ HTML scans */

/** known inert URI strings of web platform namespaces (three.js / DOM code): never requested */
const INERT_URL = /^https?:\/\/(www\.w3\.org\/(1999\/xhtml|2000\/svg|1999\/xlink|XML\/1998\/namespace|2000\/xmlns\/)?|www\.khronos\.org\/registry|registry\.khronos\.org|github\.com\/mrdoob|threejs\.org)/i;

/**
 * External references of an HTML text: <script src>, <link href>, <img/audio/video/source/iframe src>, CSS url()/@import, absolute and
 * protocol-relative URLs in attributes. `allow` = array of RegExp source strings (the network's externalAllow). Returns [{ kind, url }].
 */
export function scanExternalRefs(html, allow = [], extraAllowed = []) {
  const res = allow.map((a) => (a instanceof RegExp ? a : new RegExp(a, 'i')));
  const ok = (u) => res.some((r) => r.test(u)) || extraAllowed.includes(u);
  const found = [];
  const push = (kind, url) => { if (url && !/^(data:|blob:|about:|javascript:|#)/i.test(url) && !ok(url)) found.push({ kind, url }); };
  const attr = /\b(src|href|data|poster|action|formaction|xlink:href)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let m;
  while ((m = attr.exec(html))) {
    const url = m[3] ?? m[4] ?? m[5] ?? '';
    if (/^(https?:)?\/\//i.test(url) || /^(ftp|ws|wss):/i.test(url)) push(m[1].toLowerCase(), url);
    else if (m[1].toLowerCase() === 'src' && url && !/^(data:|blob:|about:)/i.test(url)) push('src(relative)', url);
    else if (m[1].toLowerCase() === 'href' && url && !/^(data:|blob:|about:|#|javascript:)/i.test(url)) push('href(relative)', url);
  }
  const css = /url\(\s*(['"]?)([^'")]+)\1\s*\)|@import\s+(?:url\()?\s*['"]([^'"]+)['"]/gi;
  while ((m = css.exec(html))) push('css-url', m[2] || m[3]);
  return found;
}

/** http(s):// strings inside the runtime code (bundled libraries keep a few namespace / documentation strings) */
export function scanRuntimeUrls(code) {
  const out = new Set();
  const re = /https?:\/\/[^\s"'`)\\<>]+/gi;
  let m;
  while ((m = re.exec(code))) if (!INERT_URL.test(m[0])) out.add(m[0]);
  return [...out];
}

/** forbidden API tokens in a text: [{ token, count }]. Identifier-boundary aware (`retrieval(` is not `eval(`). */
export const FORBIDDEN_TOKENS = {
  localStorage: /(?<![\w$])localStorage(?![\w$])/g, sessionStorage: /(?<![\w$])sessionStorage(?![\w$])/g, indexedDB: /(?<![\w$])indexedDB(?![\w$])/g,
  'document.cookie': /document\.cookie/g, 'alert()': /(?<![\w$.])alert\s*\(/g, 'eval()': /(?<![\w$.])eval\s*\(/g, 'new Function': /new\s+Function\s*\(/g,
  sendBeacon: /sendBeacon/g, WebSocket: /(?<![\w$])WebSocket(?![\w$])/g, importScripts: /importScripts\s*\(/g,
};
export function scanForbidden(text, tokens = Object.keys(FORBIDDEN_TOKENS)) {
  const out = [];
  for (const t of tokens) {
    const re = FORBIDDEN_TOKENS[t];
    if (!re) continue;
    re.lastIndex = 0;
    const n = (text.match(re) || []).length;
    if (n) out.push({ token: t, count: n });
  }
  return out;
}

/** PROFILER (docs/PROFILER.md): the global the profiler add-on defines (build/profiler.mjs PROFILER_MARKER). Only a build exported with options.profiler carries it. */
export const PROFILER_MARKERS = { __plProf: /__plProf/g };
export function scanProfiler(text) {
  const out = [];
  for (const [marker, re] of Object.entries(PROFILER_MARKERS)) { re.lastIndex = 0; const n = (String(text).match(re) || []).length; if (n) out.push({ marker, count: n }); }
  return out;
}
