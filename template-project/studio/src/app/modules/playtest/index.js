// Playtest module (docs/PLAYTEST.md): the real ad runtime in the studio, on a copy of the level.
//   popup  top-bar "Chơi thử" + command playtest.toggle (P / F5): full screen, four device frames, restart / mute / 0.25x / bot, stats bar, log of the run
//   tab    panel `playtest` (dock left) + command playtest.tab: always on beside the stage, rebuilds on edits (or game.setLiveSettings for adapter.liveSettingPaths)
// Optional adapter hooks: playtestStats, liveSettingPaths (+ setLiveSettings on the game); slot `playtest.settings` transforms the settings before a run.
// Without a level the button, the commands and the tab are hidden. Registered by src/app/modules/index.js.
import { registerPanel, registerCommand, registerTopbar } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { Button } from '../../ui/kit.jsx';
import { openModal } from '../../ui/overlay.jsx';
import { layout } from '../../shell/layout/store.js';
import './strings.js';
import './playtest.css';
import { Popup } from './Popup.jsx';
import { PlayTestScene } from './Tab.jsx';
import { startInsts, ROOT } from './insts.js';
import { hosts } from './host.js';

const ROLES = ['ve', 'ua', 'dev'];
const PANEL = 'playtest';
const hasLevel = () => !!editor.level;
let open = null, closeCur = null;

const Body = (p) => { closeCur = p.close; return <Popup {...p} />; };
/** open the popup (once) */
export function openPlaytest() {
  if (open || !hasLevel()) return open || Promise.resolve();
  open = openModal(Body, {}, { size: 'full', chrome: false }).finally(() => { open = null; closeCur = null; });
  return open;
}
export function closePlaytest() { if (closeCur) closeCur(); }
export const togglePlaytest = () => (open ? closePlaytest() : openPlaytest());

const TopButton = () => <Button size="sm" variant="ghost" icon="play" onClick={() => editor.run('playtest.toggle')} tip={t('pt.cmd.toggle')} kbd="f5" data-pt="topbar">{t('pt.top')}</Button>;

export function register() {
  const def = { slot: 'dock', defaultDock: 'float', order: 4, roles: ROLES, group: 'tools', title: 'pt.tab.title', icon: 'play', when: hasLevel };
  startInsts((id) => ({ ...def, component: () => <PlayTestScene inst={id} /> }));
  registerPanel({ id: PANEL, slot: 'dock', defaultDock: 'left', order: 4, roles: ROLES, group: 'tools', title: 'pt.tab.title', icon: 'play', when: hasLevel, component: PlayTestScene });
  registerCommand({ id: 'playtest.toggle', label: 'pt.cmd.toggle', icon: 'play', shortcut: 'p|f5', group: 'view', roles: ROLES, when: hasLevel, run: () => { togglePlaytest(); } });   // never return the modal promise: it resolves when the popup closes
  registerCommand({ id: 'playtest.tab', label: 'pt.cmd.tab', icon: 'play', group: 'view', roles: ROLES, when: hasLevel, run: () => layout.toggle(PANEL) });
  registerTopbar({ id: 'playtest', align: 'right', order: 60, roles: ROLES, component: TopButton });
  editor.provide('playtest', { open: openPlaytest, close: closePlaytest, toggle: togglePlaytest, runtime: () => hosts.get(ROOT)?.game || null });
}
