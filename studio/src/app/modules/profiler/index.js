// Profiler module (docs/PROFILER.md): the studio side of the profiler add-on (src/profiler, build/profiler.mjs). It plugs into Publish through slots only:
//   publish.export.options   (data)  { options() } -> { profiler, profilerJs } while the box "Gắn profiler" is on
//   publish.export.extras    (UI)    the card "Hiệu năng" of the Export tab: the box and the reader of one report
// Left out of a build (`--modules`), or with no Publish, no export can carry the add-on from the studio.
import { registerSlot } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import './strings.js';
import './profiler.css';
import { PerfCard } from './PerfCard.jsx';
import * as P from './store.js';

export function register() {
  P.reset();
  registerSlot({ id: 'profiler.options', slot: 'publish.export.options', options: () => P.exportOptions() });
  registerSlot({ id: 'profiler.card', slot: 'publish.export.extras', order: 50, roles: ['dev'], component: PerfCard });   // a technical card: Dev only
  // a profiling build is a one-off: the box turns itself off once an export run finished
  editor.on('publish.exported', () => { if (P.st.attach) P.setAttach(false); });
  editor.provide('profiler', { state: P.st, setAttach: P.setAttach, loadText: P.loadText, available: P.available });
}
