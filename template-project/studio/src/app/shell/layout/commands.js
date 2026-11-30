// Palette commands of the docking system: reset, maximise the focused panel.
// Panel commands ("Bảng" group, one per registered panel) are added by store.js when the panels are known.
import { registerCommand } from '../../core/registry.js';
import { layout } from './store.js';

export function registerLayoutCommands() {
  const C = (def) => registerCommand({ group: 'layout', ...def });
  C({ id: 'layout.reset', label: 'layout.cmd.reset', icon: 'restart', order: 55, keywords: 'bo cuc reset mac dinh', run: () => layout.reset() });
  C({ id: 'layout.maximise', label: 'layout.cmd.max', icon: 'fit', order: 56, keywords: 'phong to maximise', run: () => { const f = layout.get() && layout.get().focus; if (f) layout.maximise(f); } });
}
