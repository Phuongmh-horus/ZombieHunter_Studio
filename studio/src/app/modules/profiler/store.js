// Profiler module, the state outside Preact (docs/PROFILER.md section 5):
//   attach   the build option "Gắn profiler": while on, the data slot publish.export.options gives { profiler, profilerJs } to every export of the Publish
//            module (publish/store.js extraOptions). Kept in memory only and turned off after an export run (publish.exported): a profiling build is a
//            one-off test file, never the default.
//   report   the report shown in the card: a file (the ad's "Chép JSON", or __plProf.report() saved to a file)
import { editor } from '../../core/editor.js';
import profilerJs from 'virtual:playable-profiler';
import { parseReport } from './perf.mjs';

export const TOPIC = 'profiler';

export const st = {};
export function reset() { Object.assign(st, { attach: false, report: null, fileName: '', fileError: false }); }
reset();
const notify = () => editor.emit(TOPIC, {});

/** the options the publish data slot adds to every export: the add-on while the option is on, nothing otherwise */
export const exportOptions = () => (st.attach && available() ? { profiler: true, profilerJs } : null);
export const available = () => typeof profilerJs === 'string' && profilerJs.length > 1000;
export function setAttach(on) {
  const v = !!on && available();
  if (v === st.attach) return;
  st.attach = v;
  notify();
  editor.emit('publish.options');         // the publish results are keyed by their options: the cached ones read as stale from now on
}

/** a report file -> the card; false (and `fileError`) when the text is not a report of the add-on */
export function loadText(text, name = '') {
  const r = parseReport(text);
  if (!r) { st.fileError = true; notify(); return false; }
  Object.assign(st, { report: r, fileName: String(name || ''), fileError: false });
  notify();
  return true;
}
export function clearReport() { Object.assign(st, { report: null, fileName: '', fileError: false }); notify(); }
