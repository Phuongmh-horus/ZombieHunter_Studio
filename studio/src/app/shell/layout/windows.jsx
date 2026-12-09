// Panels in their own OS window (like a Unity window): window.open popup, the panel rendered into it with its own preact root. The panel keeps its place in
// the layout state as a float, so after a reload (a popup cannot be reopened without a click) it comes back as a floating window. Closing the popup docks the
// panel back at its default dock. Document Picture-in-Picture is not used: the browser allows only one such window at a time.
// shortcut: overlays a panel opens (menus, modals, tooltips) and document-level listeners still belong to the main window; move the panel back if one misbehaves.
import { render } from 'preact';
import { editor } from '../../core/editor.js';
import { registry } from '../../core/registry.js';
import { t } from '../../core/i18n.js';
import { IconButton } from '../../ui/kit.jsx';
import { Safe } from '../Safe.jsx';
import { layout } from './store.js';
import { shownInMode } from '../../core/uimode.js';
import { locate } from './model.mjs';
import { dockOf } from './presets.mjs';
import { syncAll, watchDoc } from './docsync.js';

const wins = new Map();            // panel id -> { win, host }
let leaving = false;               // the main window is closing: its popups go with it, nothing is docked back

export const isDetached = (id) => wins.has(id);
/** the documents of the open popups (a panel in its own window lives in its own document, invisible to `document.querySelector`) */
export const detachedDocs = () => [...wins.values()].filter((e) => !e.win.closed).map((e) => e.win.document);
const allDocs = () => [document, ...detachedDocs()];
// the main window's own changes (a game built in the main window adds its CSS here) reach the popups
if (typeof document !== 'undefined' && document.head) watchDoc(document, () => { if (wins.size) syncAll(allDocs()); });

const Shell = ({ id, def, onBack }) => (
  <div class="xw">
    <header class="fw-head"><span class="fw-title ellipsis">{t(def.title)}</span><div class="grow" />
      <IconButton icon="move" size="sm" tip={t('layout.dockBack')} onClick={onBack} />
    </header>
    <div class="dock-body"><div class="panel-host" data-panel={id}><Safe id={id}><def.component /></Safe></div></div>
  </div>
);

/** open the panel in its own window; `at` = { x, y } screen position of the pointer. Returns false (the panel is floated instead) when the browser blocks the popup. */
export function detach(id, at) {
  const def = registry.panels.get(id);
  if (!def || !shownInMode(def)) return false;
  const have = wins.get(id);
  if (have) { have.win.focus(); return true; }
  const f = (layout.get().floats.find((x) => x.id === id)) || {};
  const w = f.w || 480, h = f.h || 640;
  const x = at ? Math.round(at.x - 60) : Math.round(screenX + 80), y = at ? Math.round(at.y - 14) : Math.round(screenY + 80);
  const win = window.open('', '', `popup=yes,width=${w},height=${h},left=${x},top=${y}`);
  if (!win) { layout.float(id); return false; }
  const d = win.document;
  d.title = t(def.title);
  for (const a of document.documentElement.attributes) d.documentElement.setAttribute(a.name, a.value);
  d.body.className = document.body.className;
  d.body.style.cssText = 'margin:0;height:100vh;overflow:hidden';
  const host = d.createElement('div');
  host.className = 'app xwin';
  d.body.appendChild(host);
  const entry = { win, host, keepPlacement: false };
  wins.set(id, entry);
  // styles and JS-loaded fonts of every window in every window, kept up to date (a game adds its CSS to the document it runs in; docsync.js)
  syncAll(allDocs());
  const unwatch = watchDoc(d, () => syncAll(allDocs()));
  if (!layout.get().floats.some((x) => x.id === id)) layout.float(id);   // the persisted placement; the float layer skips a detached panel
  render(<Shell id={id} def={def} onBack={() => win.close()} />, host);
  win.addEventListener('pagehide', () => {
    if (wins.get(id)?.win !== win) return;
    wins.delete(id);
    unwatch();
    render(null, host);
    if (!leaving && !entry.keepPlacement) layout.dock(id, dockOf(id, def));
    else editor.emit('layout', { kind: 'ext' });
  });
  editor.emit('layout', { kind: 'ext' });
  return true;
}

editor.on('uimode', () => {
  for (const [id, entry] of wins) {
    if (shownInMode(registry.panels.get(id))) continue;
    entry.keepPlacement = true;
    entry.win.close();
  }
});

// a panel closed from the shell (layout.close, or its module removed) takes its window with it
editor.on('layout', () => {
  const s = layout.get();
  if (!s) return;
  for (const [id, e] of [...wins]) if (!locate(s, id) || !registry.panels.get(id)) { wins.delete(id); e.win.close(); }
});
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { leaving = true; for (const e of wins.values()) e.win.close(); });
