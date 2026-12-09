// Publish module (feature 011): the Publish studio (modal), a compact dock panel and the commands that open / export. Registered by src/app/modules/index.js.
import { registerPanel, registerCommand, registerTopbar } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import { saveCurrent } from '../../core/persist.js';
import { t } from '../../core/i18n.js';
import { Button } from '../../ui/kit.jsx';
import { openModal } from '../../ui/overlay.jsx';
import '../strings.js';                                    // shared strings (panel.publish, top.export ...)
import './strings.js';                                     // pub.* (vi + en)
import './publish.css';
import { PublishStudio } from './PublishStudio.jsx';
import { DockSummary } from './DockSummary.jsx';
import { CtaTrackPanel } from './CtaTrack.jsx';
import * as S from './store.js';

let studioOpen = false;
/** open the studio (once): `tab` = network | ad | preview | export */
export function openStudio(tab = 'network') {
  if (studioOpen) return Promise.resolve();
  studioOpen = true;
  return openModal(PublishStudio, { tab }, { size: 'full', chrome: false }).finally(() => { studioOpen = false; });
}

const ExportButton = () => <Button size="sm" variant="primary" icon="download" onClick={() => editor.run('publish.open')} data-pb="topbar-export" data-tour="pub-export">{t('top.export')}</Button>;
const Dock = () => <DockSummary onOpen={() => openStudio('network')} />;

const FOR_ADS = ['ua', 'dev'];   // building and exporting the ad: not for the video editor

export function register() {
  registerPanel({ id: 'publish', roles: FOR_ADS, slot: 'dock', order: 20, group: 'publish', title: 'panel.publish', icon: 'download', component: Dock });
  registerPanel({ id: 'ctatrack', roles: FOR_ADS, slot: 'inspector', defaultDock: 'right', order: 40, group: 'publish', title: 'pub.ctatrack.title', icon: 'link', component: CtaTrackPanel });
  registerTopbar({ id: 'publish.export', roles: FOR_ADS, align: 'right', order: 90, component: ExportButton });
  registerCommand({ id: 'publish.open', roles: FOR_ADS, label: 'pub.cmd.open', icon: 'rocket', group: 'publish', run: () => { openStudio('network'); } });   // never return the modal promise: it resolves when the studio closes
  registerCommand({ id: 'module.publish.open', roles: FOR_ADS, label: 'cmd.openPublish', icon: 'download', group: 'publish', run: () => editor.setUi({ dockOpen: true, dockTab: 'publish' }) });
  registerCommand({ id: 'publish.exportNow', roles: FOR_ADS, label: 'pub.cmd.exportNow', icon: 'download', group: 'publish', when: () => S.hasLevel(), run: () => { S.exportNow(); } });
  registerCommand({ id: 'publish.exportAll', roles: FOR_ADS, label: 'pub.cmd.exportAll', icon: 'download', group: 'publish', when: () => S.hasLevel(), run: () => { S.exportEveryNetwork(); } });
  registerCommand({ id: 'generate.open', roles: ['dev'], label: 'top.newLevel', icon: 'wand', group: 'app', when: () => typeof editor.adapter?.newLevel === 'function', run: async () => {
    if (editor.dirty) await saveCurrent();
    const level = editor.adapter.newLevel();
    if (!level) return;
    editor.loadLevel({ ...level, DraftName: t('top.newLevel') }, { settings: null, ad: null });
    editor.markDirty();
  } });
  editor.provide('publish', {
    open: openStudio, exportNow: S.exportNow, exportAll: S.exportEveryNetwork, measure: S.measure, measureEvery: S.measureEvery,
    selectNetwork: S.selectNetwork, state: S.state, options: S.options, effectiveAd: S.effectiveAd, exportSettings: S.exportSettings,
  });
}
