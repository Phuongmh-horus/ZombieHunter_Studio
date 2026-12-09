// Core commands (palette + shortcuts). Modules register their own in their index.js.
import { registerCommand } from '../core/registry.js';
import { editor } from '../core/editor.js';
import { t, getLang, setLang } from '../core/i18n.js';
import { saveCurrent, pickFile, openFile } from '../core/persist.js';
import { openLevelBrowser } from './LevelBrowser.jsx';
import { openShortcuts } from './Help.jsx';
import { openPalette } from './CommandPalette.jsx';
import { canSwitchRole, pickRole } from './RoleSwitch.jsx';

export function registerCoreCommands() {
  const C = (def) => registerCommand({ group: 'app', ...def });
  C({ id: 'app.undo', label: 'cmd.undo', icon: 'undo', shortcut: 'ctrl+z', order: 1, run: () => editor.undo() });
  C({ id: 'app.redo', label: 'cmd.redo', icon: 'redo', shortcut: 'ctrl+shift+z|ctrl+y', order: 2, run: () => editor.redo() });
  C({ id: 'app.save', label: 'cmd.save', icon: 'save', shortcut: 'ctrl+s', order: 3, run: async () => {
    try {
      if (!editor.level) return;
      await saveCurrent();
      editor.toast(t('proj.saved'), { kind: 'success' });
    } catch (err) {
      editor.toast(t('proj.saveFail', { msg: err.message }), { kind: 'error' });
    }
  } });
  C({ id: 'app.open', label: 'cmd.open', icon: 'folder', shortcut: 'ctrl+o', order: 4, run: () => openLevelBrowser() });
  C({ id: 'app.palette', label: 'cmd.palette', icon: 'command', shortcut: 'ctrl+k|ctrl+shift+p|f1', order: 5, run: () => openPalette() });
  C({ id: 'app.shortcuts', label: 'cmd.shortcuts', icon: 'keyboard', shortcut: '?', order: 6, run: () => openShortcuts() });
  C({ id: 'app.lang', label: 'cmd.lang', icon: 'globe', order: 7, run: () => { const l = getLang() === 'vi' ? 'en' : 'vi'; setLang(l); editor.setUi({ lang: l }); } });
  C({ id: 'app.toggleInspector', label: 'cmd.toggleInspector', icon: 'sliders', shortcut: 'ctrl+i', order: 8, run: () => editor.setUi({ inspectorOpen: !editor.ui.inspectorOpen }) });
  C({ id: 'app.toggleDock', label: 'cmd.toggleDock', icon: 'chart', shortcut: 'ctrl+j', order: 9, run: () => editor.setUi({ dockOpen: !editor.ui.dockOpen }) });
  C({ id: 'role.pick', label: 'role.pick', when: canSwitchRole, icon: 'flag', order: 10, run: () => { pickRole(); } });
  const V = (def) => registerCommand({ group: 'view', ...def });
  V({ id: 'view.fit', label: 'cmd.fit', icon: 'fit', shortcut: 'w', order: 20, run: () => editor.focus({ fit: 'width' }) });
  V({ id: 'view.fitLevel', label: 'cmd.fitLevel', icon: 'fit', shortcut: 'f', order: 21, run: () => editor.focus({ fit: 'level' }) });
  V({ id: 'view.gameZoom', label: 'cmd.gameZoom', icon: 'frame', shortcut: '1', order: 22, run: () => editor.vp?.gameZoom() });
  V({ id: 'view.zoomIn', label: 'cmd.zoomIn', icon: 'zoomIn', shortcut: 'plus', order: 23, run: () => { const v = editor.vp; if (v) v.zoomAt(v.size.w / 2, v.size.h / 2, 1.3); } });
  V({ id: 'view.zoomOut', label: 'cmd.zoomOut', icon: 'zoomOut', shortcut: 'minus', order: 24, run: () => { const v = editor.vp; if (v) v.zoomAt(v.size.w / 2, v.size.h / 2, 1 / 1.3); } });
  V({ id: 'view.gameMode', label: 'cmd.gameMode', icon: 'frame', shortcut: 'g', order: 25, run: () => editor.setViewMode(editor.view.mode === 'game' ? 'edit' : 'game') });
  V({ id: 'view.toggleGrid', label: 'cmd.toggleGrid', icon: 'grid', shortcut: "'", order: 28, run: () => editor.setLayer('grid', !editor.layerOn('grid')) });
}
void pickFile; void openFile;
