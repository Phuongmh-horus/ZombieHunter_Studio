// Model Lab module (model-optimize): the dock panel "Model" (bottom band, next to Assets) for games that declare GameAdapter.modelOptimize (src/shared/modelopt). One global setting
// (settings.modelGlobal = { detail } | { fit: 'budget' }) for every model plus an own setting per model (settings.modelDetail = { [modelId]: 0.05..1 }, wins over the global one), both
// undoable; the Publish export, the CLI, the playtest and the Scene view apply them to the bank (bankForExport / bankForPlaytest). docs/MODELLAB.md.
// Without adapter.modelOptimize the panel and the command are hidden and the top-bar button renders nothing. Registered by src/app/modules/index.js.
import { registerPanel, registerCommand, registerTopbar } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { Button } from '../../ui/kit.jsx';
import './strings.js';
import './modellab.css';
import { ModelLabPanel } from './ModelLab.jsx';
import { selectModel } from './fx.js';

const supported = () => !!(editor.adapter && editor.adapter.modelOptimize);
const ROLES = ['dev'];
/** show the Model panel (the Optimize panel passes the mesh to pick: it reaches the panel through the topic 'modellab.pick') */
export function openModelLab(id) {
  if (!supported()) return Promise.resolve();
  if (typeof id === 'string') selectModel(id);
  editor.setUi({ dockOpen: true, dockTab: 'modellab' });
  return Promise.resolve();
}

const TopButton = () => (supported() ? <Button size="sm" variant="ghost" icon="cube" onClick={() => editor.run('modellab.open')} data-ml="topbar">{t('ml.top')}</Button> : null);

export function register() {
  registerPanel({ id: 'modellab', roles: ROLES, slot: 'dock', order: 35, group: 'publish', title: 'panel.modellab', icon: 'cube', when: supported, component: ModelLabPanel });
  registerCommand({ id: 'modellab.open', label: 'ml.cmd.open', icon: 'cube', group: 'publish', shortcut: 'Ctrl+Shift+M', roles: ROLES, when: supported, run: () => { openModelLab(); } });
  registerTopbar({ id: 'modellab', align: 'right', order: 80, roles: ROLES, component: TopButton });
  editor.provide('modellab', { open: openModelLab });
}
