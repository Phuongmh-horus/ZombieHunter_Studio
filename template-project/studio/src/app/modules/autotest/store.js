// Auto Test state: the options (persisted, key zombie_hunter.autotest.opts.v1), the run in progress and the last result (kept in memory until the next run).
// A change is announced on the editor topic 'autotest'. The run lives here, not in the panel: it goes on while the tab is not shown.
import { editor } from '../../core/editor.js';
import { deepClone } from '../../core/util.js';
import { MAX_TRIALS, canAutoTest, evaluateLevel, profilesOf } from './engine.mjs';

const KEY = 'zombie_hunter.autotest.opts.v1';
/** off: ids of the player types switched OFF (a game's own types, unknown to an old save, start on); trials: runs per type; scope: 'all' = the open level and the shipped stages | 'open' = the open level */
const DEFAULTS = { off: [], trials: 3, scope: 'all' };
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') return { off: Array.isArray(s.off) ? s.off.filter((x) => typeof x === 'string') : [], trials: Math.max(1, Math.min(MAX_TRIALS, s.trials | 0 || DEFAULTS.trials)), scope: s.scope === 'open' ? 'open' : 'all' };
  } catch (e) { /* private mode, or not JSON */ }
  return { ...DEFAULTS, off: [] };
}
export const O = load();
/** the run: rows = [{ name, id, result? | error? }] in play order (null = no run yet); profiles = the player types of those rows */
export const R = { rows: null, profiles: [], trials: 0, running: false, k: 0, n: 0 };
let ctl = null;

export function setO(patch) {
  Object.assign(O, patch);
  try { localStorage.setItem(KEY, JSON.stringify(O)); } catch (e) { /* quota */ }
  editor.emit('autotest', patch);
}
/** the game's player types the user has switched on */
export const chosen = () => profilesOf(editor.adapter).filter((p) => !O.off.includes(p.id));

const probed = new WeakMap();   // createSim function -> can its sim take a bot (one probe per adapter, not per render)
/** the module is shown: a level, and a game with its own bot or a sim with setBot */
export function available() {
  const A = editor.adapter;
  if (!A || !editor.level) return false;
  if (A.autoTest && typeof A.autoTest.play === 'function') return true;
  if (typeof A.createSim !== 'function') return false;
  if (probed.has(A.createSim)) return probed.get(A.createSim);
  const c = editor.compiled;
  if (!c) return false;
  const yes = canAutoTest(A, c, editor.settings);
  if (yes) probed.set(A.createSim, true);   // a failure is not remembered: it may be this level
  return yes;
}

const idOf = (A, json) => (A.levelId ? A.levelId(json) : null);
const nameOf = (A, json) => (A.levelName ? A.levelName(json) : (json && json.DraftName) || 'level');

export const cancel = () => { if (ctl) ctl.abort(); };
export async function run() {
  if (R.running || !available()) return;
  const A = editor.adapter, profiles = chosen();
  if (!profiles.length) return;
  const open = deepClone(editor.level), settings = deepClone(editor.settings || {}), tpl = O.scope === 'all' && editor.assets ? editor.assets.templates() : [];
  ctl = new AbortController();
  const signal = ctl.signal;
  Object.assign(R, { rows: [], profiles: profiles.map((p) => p.id), trials: O.trials, running: true, k: 0, n: 1 });
  editor.emit('autotest', { run: true });
  try {
    // the open level is row 0; a shipped stage with the same id is the copy it was opened from
    const loaded = await Promise.allSettled(tpl.map((x) => editor.assets.templateJson(x.id)));
    const failed = loaded.find((x) => x.status === 'rejected');
    if (failed) editor.toast(String((failed.reason && failed.reason.message) || failed.reason), { kind: 'error' });
    const same = (j) => idOf(A, j) != null && idOf(A, j) === idOf(A, open);
    const levels = [open, ...loaded.filter((x) => x.status === 'fulfilled' && !same(x.value)).map((x) => x.value)];
    R.n = levels.length;
    for (let k = 0; k < levels.length && !signal.aborted; k++) {
      R.k = k;
      const json = levels[k], row = { name: nameOf(A, json), id: idOf(A, json) ?? String(k) };
      R.rows.push(row); editor.emit('autotest', { row: true });
      try {
        const res = await evaluateLevel(A, json, { profiles, trials: O.trials, settings, signal });
        if (res) row.result = res; else R.rows.pop();
      } catch (e) { row.error = String((e && e.message) || e); }
      editor.emit('autotest', { row: true });
    }
  } finally { R.running = false; ctl = null; editor.emit('autotest', { done: true }); }
}
