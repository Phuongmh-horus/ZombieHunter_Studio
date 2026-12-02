// Presentation logic of the Publish tab, kept pure (no DOM, no editor) so node tests can check it: network rows, preflight rows with stable codes (the UI translates by code),
// measured size parts + limit bar, size tables (CSV + Markdown). Everything is derived from `exportPlayable().report` and the network profiles.
import { EXPORT_CODES } from './validate.js';
import { NETWORK_CODES, getNetwork, listNetworks } from './networks.js';

/** every finding code the exporter or a network profile can emit (the Publish strings must translate each one) */
export const ALL_CODES = Object.freeze({ ...EXPORT_CODES, ...NETWORK_CODES });
export const CODE_LIST = Object.freeze(Object.keys(ALL_CODES).sort());

export const SEVERITY_RANK = { error: 0, warning: 1, info: 2 };

/** bytes -> '1.62 MB' / '812 KB' (decimal, the way the networks write their limits) */
export function formatBytes(n) {
  if (!Number.isFinite(n)) return '-';
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)} KB`;
  return `${n} B`;
}

/** where the network's numbers come from: tier 'official' (vendor page read), 'secondary' (third-party pages only), 'unverified' */
export function verificationTier(profile) {
  const sc = profile && profile.specChecked;
  const conf = profile && profile.confidence;
  const tier = !sc ? 'unverified' : sc.official ? 'official' : 'secondary';
  return { tier, date: (sc && sc.date) || null, source: (sc && sc.source) || null, confidence: conf || 'low' };
}

/**
 * One row per network profile for the picker. `tests` = what THIS project verified (honesty: mocks only): static output rules, adapter mock, e2e with the real runtime on the mocks.
 */
export function networkRows() {
  return listNetworks().map((n) => {
    const p = getNetwork(n.id);
    const v = verificationTier(p);
    return {
      id: p.id, name: p.name, group: p.group || 'generic', output: p.output, limit: p.maxBytes || 0, warnBytes: p.warnBytes || 0, basis: p.limitBasis || (p.output === 'zip' ? 'zip' : 'file'),
      confidence: v.confidence, tier: v.tier, specDate: v.date, specSource: v.source, ctaApi: p.ctaApi || '', autoRedirect: (p.rules && p.rules.autoRedirect) || 'allowed',
      notes: p.notes || [], preview: p.preview || [], lifecycle: p.lifecycle || [], options: p.options || [],
      tests: { static: true, adapterMock: true, e2eMock: true, realNetwork: false },
    };
  });
}

/** preflight rows from a report ({errors, warnings, info}); sorted errors first, then warnings, then info; identical (code, message) pairs merged */
export function preflightRows(report) {
  const rows = [], seen = new Set();
  const add = (sev, f) => {
    if (!f || !f.code) return;
    const key = `${f.code}|${f.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ code: f.code, severity: sev, message: String(f.message || ''), known: f.code in ALL_CODES, english: ALL_CODES[f.code] || '', source: f.source || null });
  };
  for (const f of (report && report.errors) || []) add('error', f);
  for (const f of (report && report.warnings) || []) add('warning', f);
  for (const f of (report && report.info) || []) add('info', f);
  rows.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  return rows;
}
export const countBySeverity = (rows) => rows.reduce((o, r) => { o[r.severity] = (o[r.severity] || 0) + 1; return o; }, { error: 0, warning: 0, info: 0 });

const PART_IDS = ['shell', 'config', 'pack', 'runtime'];
/** the four parts of the produced HTML: shell (head, css, boot, network snippets), config (__PLAYABLE__), asset pack, runtime js -> [{id, bytes, gz, raw?, share}] */
export function sizeParts(report) {
  const b = (report && report.breakdown) || [];
  const total = b.reduce((n, x) => n + (x.bytes || 0), 0) || 1;
  return b.slice(0, 4).map((x, i) => ({ id: PART_IDS[i], label: x.part, bytes: x.bytes, gz: x.gz, raw: x.raw ?? null, share: x.bytes / total }));
}

/**
 * Limit bar numbers. `measured` is on the network's own basis (file | zip | unzipped).
 * level: 'none' (no limit), 'ok' (< 70 %), 'warn' (70..100 %), 'over' (> 100 %).  `advisory` = a stricter documented recommendation (warnBytes) that is exceeded.
 */
export function limitBar(report) {
  const limit = (report && report.limitBytes) || 0;
  const measured = (report && (report.measuredBytes ?? report.totalBytes)) || 0;
  const warn = (report && report.network && report.network.warnBytes) || 0;
  const ratio = limit ? measured / limit : 0;
  const level = !limit ? 'none' : ratio > 1 ? 'over' : ratio >= 0.7 ? 'warn' : 'ok';
  return { measured, limit, ratio, level, basis: (report && report.network && report.network.limitBasis) || 'file', advisory: warn && measured > warn ? warn : 0, headroom: limit ? limit - measured : null };
}

/** biggest assets of the pack (packed bytes) -> [{path, bytes, packed}] */
export function topAssets(report, n = 8) { return ((report && report.assets && report.assets.top) || []).slice(0, n); }
/** asset bytes grouped by kind (models, ui, audio, sprites, data, font, level) -> [{kind, count, bytes, packed}] sorted by packed bytes */
export function assetKinds(report) {
  const k = (report && report.assets && report.assets.byKind) || {};
  return Object.entries(k).map(([kind, v]) => ({ kind, ...v })).sort((a, b) => b.packed - a.packed);
}

/* --------------------------------------------------------------------------------------------------------------------- size tables */

/** rows: [{ network, name?, file, measured, limit, basis, ok, errors, warnings, parts:[{id,bytes}] }] */
export function sizeTableMarkdown(rows, meta = {}) {
  const head = `| network | file | size | limit | basis | % | status |\n|---|---|---:|---:|---|---:|---|`;
  const body = rows.map((r) => {
    const pct = r.limit ? `${Math.round((r.measured / r.limit) * 100)}%` : '-';
    const status = r.error ? `ERROR: ${r.error}` : r.ok ? (r.warnings ? `ok (${r.warnings} warnings)` : 'ok') : `FAIL (${r.errors} errors)`;
    return `| ${r.network} | ${r.file || '-'} | ${formatBytes(r.measured)} | ${r.limit ? formatBytes(r.limit) : '-'} | ${r.basis || '-'} | ${pct} | ${status} |`;
  });
  const title = meta.title ? `${meta.title}\n\n` : '';
  const foot = meta.note ? `\n\n${meta.note}\n` : '\n';
  return `${title}${head}\n${body.join('\n')}${foot}`;
}
export function sizeTableCsv(rows) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = ['network,file,bytes,limit_bytes,basis,percent,ok,errors,warnings,shell_bytes,config_bytes,pack_bytes,runtime_bytes'];
  for (const r of rows) {
    const p = Object.fromEntries((r.parts || []).map((x) => [x.id, x.bytes]));
    lines.push([q(r.network), q(r.file), r.measured ?? '', r.limit || '', q(r.basis), r.limit ? Math.round((r.measured / r.limit) * 1000) / 10 : '', r.ok ? 1 : 0, r.errors ?? '', r.warnings ?? '', p.shell ?? '', p.config ?? '', p.pack ?? '', p.runtime ?? ''].join(','));
  }
  return lines.join('\n') + '\n';
}

/* --------------------------------------------------------------------------------------------------------------------- size levers */

const B64 = 4 / 3, B85 = 5 / 4;
/**
 * The levers that make the file smaller, in the order to try them (docs/PUBLISH.md), with the saving ESTIMATED from the measured report (the next export measures the real number):
 *   prune     always on: the asset manifest only ships what the stage uses                                          (saving 0, active)
 *   encoding  base85 instead of base64 for the asset pack                                                           (-6.25% of the pack part)
 *   bgm       leave the background music out (the biggest single asset of the pack)                                  (the mp3, packed, as encoded)
 *   compress  deflate the runtime inside the file (default OFF: a network may reject a script that unpacks code)     (runtime part -> its gzip size as base64)
 *   textures  settings.quality.profile = 'lite': same-size lossy WebP variants of the HUD / model / vfx / sprite textures (feature 021, data/tex-lite)   (saving = what the pack holds minus the variants, as encoded)
 *   audio     settings.audio.profile = 'lite': the BGM at 24 kbps (data/audio-lite)                                                                    (saving = original minus variant, as encoded)
 * The exporter itself pulls encoding, textures, audio and bgm (in that order, `options.fit`) when the file is over its limit; this list is what the Publish tab shows and applies by hand.
 * @returns {Array<{ id, saving:number, active:boolean, warn:boolean, apply:{options?:object, settings?:[string, any]} }>}
 */
export function sizeLevers(report, { settings = {}, options = {} } = {}) {
  const b = (report && report.breakdown) || [];
  const pack = b[2] || { bytes: 0, raw: 0 }, run = b[3] || { bytes: 0, gz: 0 };
  const enc = options.encoding === 'b85' ? B85 : B64;
  const top = ((report && report.assets && report.assets.top) || []);
  const bgm = top.find((a) => /^audio\/bgm/.test(a.path));
  const audioOn = !(settings.audio && settings.audio.enabled === false), bgmOn = !(settings.audio && settings.audio.bgm === false);
  const lite = (report && report.assets && report.assets.lite) || {};
  const texOn = !!(settings.quality && settings.quality.profile === 'lite') || !!(lite.textures && lite.textures.on);
  const audLiteOn = !!(settings.audio && settings.audio.profile === 'lite') || !!(lite.audio && lite.audio.on);
  const out = [{ id: 'prune', saving: 0, active: true, warn: false, apply: {} }];
  out.push({ id: 'encoding', saving: options.encoding === 'b85' ? 0 : Math.max(0, Math.round(pack.bytes - (pack.raw || 0) * B85)), active: options.encoding === 'b85', warn: false, apply: { options: { encoding: 'b85' } } });
  if (lite.textures && lite.textures.count) out.push({ id: 'textures', saving: texOn ? 0 : Math.round((lite.textures.bytes - lite.textures.liteBytes) * enc), active: texOn, warn: false, apply: { settings: ['quality.profile', 'lite'] } });
  if (audioOn && lite.audio && lite.audio.count) out.push({ id: 'audio', saving: audLiteOn || !bgmOn ? 0 : Math.round((lite.audio.bytes - lite.audio.liteBytes) * enc), active: audLiteOn || !(audioOn && bgmOn), warn: false, apply: { settings: ['audio.profile', 'lite'] } });
  if (bgm) out.push({ id: 'bgm', saving: audioOn && bgmOn ? Math.round((bgm.packed || bgm.bytes || 0) * enc) : 0, active: !(audioOn && bgmOn), warn: false, apply: { settings: ['audio.bgm', false] } });
  out.push({ id: 'compress', saving: options.compressRuntime ? 0 : Math.max(0, Math.round(run.bytes - (run.gz || 0) * B64)), active: !!options.compressRuntime, warn: true, apply: { options: { compressRuntime: true } } });
  return out;
}

/** which levers (in order) bring `measured` under `limit`: -> { ids, fits, remaining } (remaining = measured after the levers, negative = headroom) */
export function leverPlan(levers, measured, limit) {
  const ids = []; let left = measured;
  if (!limit || left <= limit) return { ids, fits: true, remaining: left - (limit || 0) };
  for (const l of levers) { if (l.active || l.saving <= 0) continue; ids.push(l.id); left -= l.saving; if (left <= limit) return { ids, fits: true, remaining: left - limit }; }
  return { ids, fits: false, remaining: left - limit };
}
