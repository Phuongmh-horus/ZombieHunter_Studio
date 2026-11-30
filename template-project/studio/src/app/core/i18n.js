// Tiny i18n: flat dictionaries per language, `{name}` placeholders. Vietnamese is the primary language, English the fallback.
// Modules call registerStrings('vi', {...}) / registerStrings('en', {...}) from their own strings file (never edit another module's file).
import { Emitter } from './events.js';

const dict = { vi: {}, en: {} };
export const i18n = new Emitter();
export let lang = 'vi';

export function registerStrings(l, obj, prefix = '') {
  const d = (dict[l] ||= {});
  for (const [k, v] of Object.entries(obj)) d[prefix + k] = v;
}
export function setLang(l) {
  if (l === lang || !dict[l]) return;
  lang = l;
  try { document.documentElement.lang = l; } catch (e) { /* node */ }
  i18n.emit('lang', l);
}
export const getLang = () => lang;
/** translate; unknown keys return the key itself (so a missing string is visible, never a crash) */
export function t(key, params) {
  let s = dict[lang]?.[key] ?? dict.en[key] ?? dict.vi[key] ?? key;
  if (params && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? String(params[k]) : m));
  return s;
}
/** the string of a specific language (no fallback to the current one): palette search looks through both languages */
export const tIn = (l, key) => dict[l]?.[key] ?? '';
/** true when the key exists in the current language or in English */
export const hasString = (key) => key in (dict[lang] || {}) || key in dict.en;
export const dictOf = (l) => dict[l];
