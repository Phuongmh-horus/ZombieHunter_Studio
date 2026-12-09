// UI editor module (uiedit): edits the playable's UI document settings.uiDoc (studio-ui/1, src/shared/ui) and settings.backgroundImage for games that declare
// GameAdapter.ui; GenericPlayable renders the same document in the playtest and the export. Without adapter.ui the command is hidden and the top-bar button renders nothing.
// Registered by src/app/modules/index.js (build/build.mjs MODULE_NAMES).
import { registerCommand, registerTopbar } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { Button } from '../../ui/kit.jsx';
import { openModal } from '../../ui/overlay.jsx';
import '../publish/publish.css';
import './strings.js';
import './uiedit.css';
import { UiStudio } from './UiStudio.jsx';

const supported = () => !!(editor.adapter && editor.adapter.ui);
let open = false;
export function openUiEditor(tab = 'ui') {
  if (open || !supported()) return Promise.resolve();
  open = true;
  return openModal(UiStudio, { tab }, { size: 'full', chrome: false }).finally(() => { open = false; });
}

const TopButton = () => (supported() ? <Button size="sm" variant="ghost" icon="layers" onClick={() => editor.run('uiedit.open')} data-ue="topbar" aria-label={t('ue.top')} tip={t('ue.top')}><span class="topbar-label">{t('ue.top')}</span></Button> : null);

export function register() {
  registerCommand({ id: 'uiedit.open', roles: ['dev'], label: 'ue.cmd.open', icon: 'layers', group: 'publish', shortcut: 'Ctrl+Shift+U', when: supported, run: () => { openUiEditor('ui'); } });
  registerCommand({ id: 'uiedit.background', roles: ['dev'], label: 'ue.cmd.bg', icon: 'image', group: 'publish', when: supported, run: () => { openUiEditor('bg'); } });
  registerTopbar({ id: 'uiedit', roles: ['dev'], align: 'right', order: 79, component: TopButton });
  editor.provide('uiedit', { open: openUiEditor });
}
