// Ad length presets for the Publish tab: short 20 s / standard 35 s / long 60 s of play to the goal, applied to `settings.game` (CONTRACTS 10.3, 14). Pure logic: the UI passes in
// the editor service `analysis.autoTune` (AN) when it exists; without it a deterministic fallback scales the ad preset of the game (R2 `adPreset`).
export const AD_LENGTHS = Object.freeze([
  { id: 'short', seconds: 20, key: 'pub.len.short' },
  { id: 'standard', seconds: 35, key: 'pub.len.standard' },
  { id: 'long', seconds: 60, key: 'pub.len.long' },
]);
export const STANDARD_SECONDS = 35;

/** Store links the Ad tab starts from (user decision: the Android package is known; the iOS id is NOT, so it stays a placeholder that is flagged red until the designer sets it) */
export const STORE_DEFAULTS = Object.freeze({
  android: 'https://play.google.com/store/apps/details?id=com.example.templateproject',
  ios: 'https://apps.apple.com/app/template-project/id0000000000',
  default: 'https://play.google.com/store/apps/details?id=com.example.templateproject',
});
export const IOS_PLACEHOLDER_ID = 'id0000000000';
/** true while a store link still carries the placeholder App Store id */
export const isIosPlaceholder = (url) => typeof url === 'string' && url.includes(IOS_PLACEHOLDER_ID);

/** the knobs the Ad tab edits (key paths below settings.game), with ranges for the UI and the schema */
export const GAME_KNOBS = Object.freeze([
  { key: 'cashMult', min: 0.1, max: 200, step: 0.1, def: 1, label: 'pub.knob.cashMult', tip: 'pub.knob.cashMult.tip' },
  { key: 'chipRateMult', min: 0.25, max: 8, step: 0.05, def: 1, label: 'pub.knob.chipRateMult', tip: 'pub.knob.chipRateMult.tip' },
  { key: 'startCharges', min: 0, max: 20, step: 1, def: 1, label: 'pub.knob.startCharges', tip: 'pub.knob.startCharges.tip' },
  { key: 'goalCash', min: 10, max: 1e9, step: 10, def: null, label: 'pub.knob.goalCash', tip: 'pub.knob.goalCash.tip', nullable: true },
  { key: 'maxChips', min: 20, max: 400, step: 10, def: 250, label: 'pub.knob.maxChips', tip: 'pub.knob.maxChips.tip' },
]);

import { resolveAd } from '../playable/adcfg.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** recursive merge of plain objects (arrays and scalars of `b` replace those of `a`); never mutates its inputs */
export function deepMerge(a, b) {
  if (!isObj(a) || !isObj(b)) return b === undefined ? a : b;
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = isObj(a[k]) && isObj(b[k]) ? deepMerge(a[k], b[k]) : b[k];
  return out;
}

/**
 * The settings the ad is exported with: the game's defaults under the designer's settings, and `game` = the game's ad preset (adapter.adPreset, R2) under the designer's overrides.
 * The studio (Publish store) and the command line call this one function, so an export from the dialog and `build/export-cli.mjs` agree byte for byte.
 */
export function exportSettingsFor({ adapter, compiled, settings, length } = {}) {
  const base = adapter && typeof adapter.defaultSettings === 'function' ? adapter.defaultSettings() : {};
  const user = JSON.parse(JSON.stringify(settings || {}));
  const bgMode = user.backgroundMode; delete user.backgroundMode;      // editor-only (properties module, src/shared/background.mjs): resolved into the two keys the host knows
  if (bgMode === 'default') { delete user.background; delete user.backgroundImage; }
  const s = deepMerge(JSON.parse(JSON.stringify(base || {})), user);
  if (bgMode === 'color') delete s.backgroundImage;
  // `length` (20 | 35 | 60 s of play, feature 019): the adapter picks the table row of that length (or its formula); an adapter that does not know lengths ignores the third argument
  const preset = compiled && adapter && typeof adapter.adPreset === 'function' ? adapter.adPreset(compiled, s.game, length ? { length } : undefined) : {};
  const game = { ...preset, ...(s.game || {}) };
  if (Object.keys(game).length) s.game = game;
  delete s.modelDetail; delete s.modelGlobal;            // editor-only (model-optimize): applied to the bank before the export, the ad never reads it
  delete s.assetPrefs; delete s.assetGlobal;                                   // editor-only (assets module): the edited bytes are already in the studio's bank; the command line packs the originals
  return s;
}

/**
 * The ad config for a chosen ad length (feature 022, docs/AD_PACING.md "Time cap"): `endCardAfterSeconds` follows the length (20 / 35 / 60 s of play at most) unless the config already sets a cap.
 * Pure, never mutates its input. The command line (`--length`) calls it; the studio writes the same value when a length button of the Ad tab is pressed (an explicit click replaces an older cap).
 */
export function adForLength(ad, length) {
  const a = ad && typeof ad === 'object' && !Array.isArray(ad) ? { ...ad } : {};
  const L = Number(length);
  if (Number.isFinite(L) && L > 0 && !(Number(a.endCardAfterSeconds) > 0)) a.endCardAfterSeconds = L;
  return a;
}

/** the ad config as exported: `ad` with the default store links filled where a link is empty (the document itself is never touched) */
export function effectiveAd(ad) {
  const a = resolveAd(ad), su = { ...a.storeUrls };
  for (const k of ['android', 'ios', 'default']) if (!su[k]) su[k] = STORE_DEFAULTS[k];
  return { ...a, storeUrls: su };
}

const num = (v, d) => (Number.isFinite(v) ? v : d);
const round = (v, p = 2) => { const m = 10 ** p; return Math.round(v * m) / m; };

/**
 * Settings.game for `targetSeconds` when AN's autoTune is not available: the ad preset (R2) with `cashMult` scaled by standard / target (more cash per chip = a shorter ad).
 * Deterministic, never claims a measured time: `measured:false`.
 */
export function fallbackLength({ preset = {}, targetSeconds = STANDARD_SECONDS } = {}) {
  const base = num(preset.cashMult, 1);
  const game = { ...preset, cashMult: round(Math.max(0.1, base * (STANDARD_SECONDS / targetSeconds)), 2) };
  return { game, measured: false, seconds: targetSeconds, tier: null, note: 'fallback' };
}

/**
 * @param a { autoTune?: Function, compiled, targetSeconds, tier='regular', preset?: object (adapter.adPreset(compiled)), current?: object (settings.game now), onProgress?: Function,
 *            lookup?: (compiled, seconds) => { source, game, seconds, ok, why } (adapter.adPresetInfo: the measured table row, feature 019) }
 * @returns {Promise<{ game: object, measured: boolean, seconds: number, tier: string|null, note: string, error?: string }>}
 *   autoTune result shapes accepted: GameSettings | { settings, seconds|time, tier } (AN: "returns the settings plus the measured time for the chosen tier")
 */
export async function applyLength({ autoTune, compiled, targetSeconds, tier = 'regular', preset = {}, current = {}, onProgress, lookup } = {}) {
  // feature 019: a shipped stage has a MEASURED row in data/adpreset.json for 20 / 35 / 60 s (adapter.adPresetInfo): instant, no autoTune. An edited stage (hash not in the table) falls through.
  if (typeof lookup === 'function' && compiled) {
    try {
      const hit = lookup(compiled, targetSeconds);
      if (hit && hit.source === 'table' && hit.game && typeof hit.game === 'object') return { game: { ...preset, ...hit.game }, measured: true, seconds: num(hit.seconds, targetSeconds), tier: 'regular', note: 'table', ok: hit.ok !== false, why: hit.why || null };
    } catch (e) { /* no table row: autoTune below */ }
  }
  if (typeof autoTune === 'function' && compiled) {
    try {
      // the measured ad starts from the same warm start the player gets (a cold measurement would be ~10-30 s too long)
      const r = await autoTune({ compiled, targetSeconds, tier, onProgress, ...(preset && preset.warmStart && preset.warmStart.seconds > 0 ? { base: { warmStart: preset.warmStart } } : {}) });
      const settings = r && (r.settings || r.game || r);
      if (settings && typeof settings === 'object') {
        const game = { ...preset, ...(settings.game && typeof settings.game === 'object' ? settings.game : settings) };
        return { game, measured: true, seconds: num(r.seconds ?? r.time ?? r.measured, targetSeconds), tier: r.tier || tier, note: 'autoTune' };
      }
    } catch (e) {
      const fb = fallbackLength({ preset, targetSeconds });
      return { ...fb, error: String(e && e.message || e), note: 'fallback after autoTune error' };
    }
  }
  void current;
  return fallbackLength({ preset, targetSeconds });
}

/** which preset id matches settings.game.cashMult/target closest (for the highlighted button); null when `game` has a hand-tuned value */
export function presetOf(meta) { return meta && meta.preset ? meta.preset : null; }
