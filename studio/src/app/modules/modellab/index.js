// Model Lab module (model-optimize): per-model triangle reduction for games that declare GameAdapter.modelOptimize (src/shared/modelopt). Writes the undoable
// settings.modelDetail = { [modelId]: 0.05..1 }; the Publish export, the CLI and the playtest apply it to the bank (bankForExport / bankForPlaytest).
// Without adapter.modelOptimize the command is hidden and the top-bar button renders nothing. Registered by src/app/modules/index.js.
import { registerCommand, registerTopbar } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { Button } from '../../ui/kit.jsx';
import { openModal } from '../../ui/overlay.jsx';
import './strings.js';
import './modellab.css';
import { ModelLab } from './ModelLab.jsx';

const supported = () => !!(editor.adapter && editor.adapter.modelOptimize);
let open = false;
/** `id` = the model to show first (the Optimize panel opens a mesh row here) */
export function openModelLab(id) {
  if (open || !supported()) return Promise.resolve();
  open = true;
  return openModal(ModelLab, { id: typeof id === 'string' ? id : undefined }, { size: 'lg', title: t('ml.title') }).finally(() => { open = false; });
}

const TopButton = () => (supported() ? <Button size="sm" variant="ghost" icon="cube" onClick={() => editor.run('modellab.open')} data-ml="topbar">{t('ml.top')}</Button> : null);

export function register() {
  registerCommand({ id: 'modellab.open', label: 'ml.cmd.open', icon: 'cube', group: 'publish', shortcut: 'Ctrl+Shift+M', roles: ['dev'], when: supported, run: () => { openModelLab(); } });
  registerTopbar({ id: 'modellab', align: 'right', order: 80, roles: ['dev'], component: TopButton });
  editor.provide('modellab', { open: openModelLab });
}
