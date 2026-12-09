// Scenario module: the "Kịch bản" panel (dock Right) + commands. Edits the open zh-scenario document; docs/modules/scenario.md.
import { h } from 'preact';
import { registerPanel, registerCommand, registerSlot } from '../../core/registry.js';
import { t } from '../../core/i18n.js';
import { editor } from '../../core/editor.js';
import { getRole } from '../../core/role.js';
import { canAuthor } from '../../core/roles.mjs';
import './strings.js';
import './scenario.css';
import { ScenarioPanel, ScenarioDockedTab, SCENARIO_TABS, returnScenarioTab, openOverwriteSampleMenu } from './ScenarioPanel.jsx';
import { BatchExportCard } from './BatchExport.jsx';
import { UiScaleButton, initUiScale } from './UiScale.jsx';
import { registerTopbar } from '../../core/registry.js';
import { ObjectInspector, AddObjects, selectedEntry, removeEntry, duplicateEntry, canRemove } from './ObjectInspector.jsx';

const AUTHOR = ['dev'];
const isScenario = () => editor.adapter.id === 'zombie-hunter' && !!(editor.level && editor.level.format === 'zh-scenario');   // mock-game test builds also load these levels

export function register() {
  if (editor.adapter.id !== 'zombie-hunter') return;   // Core test builds register the mock game: this module belongs to Zombie Hunter only
  registerSlot({ id: 'scenario.overwriteSample', slot: 'project.menu', order: 10, roles: AUTHOR, when: isScenario,
    menu: (anchor) => ({ label: t('sc.lib.overSample'), icon: 'save', onClick: () => openOverwriteSampleMenu(anchor) }) });
  registerPanel({ id: 'scenario', slot: 'inspector', order: 5, group: 'design', roles: AUTHOR, title: 'panel.scenario', icon: 'flame', component: ScenarioPanel, when: isScenario });
  for (const tab of SCENARIO_TABS) {
    registerPanel({ ...tab, slot: 'inspector', group: 'design', roles: AUTHOR, when: isScenario,
      returnToParent: () => returnScenarioTab(tab), component: () => h(ScenarioDockedTab, { tab }) });
  }
  registerSlot({ id: 'scenario.object', slot: 'properties.section', order: 5, roles: AUTHOR, when: isScenario, selected: () => isScenario() && !!selectedEntry(), component: ObjectInspector });
  registerSlot({ id: 'scenario.add', slot: 'properties.section', order: 6, roles: AUTHOR, when: () => isScenario() && !selectedEntry(), component: AddObjects });
  registerSlot({ id: 'scenario.batch', slot: 'publish.export.extras', order: 10, roles: ['ua', 'dev'], when: isScenario, component: BatchExportCard });   // one scenario x many maps x many networks, one button (batch.js)
  initUiScale();   // text size of the panels + label column width (UiScale.jsx), kept in this browser
  registerTopbar({ id: 'zh.uiscale', align: 'right', order: 80, component: UiScaleButton });
  // Unity keys on the picked object (the Scene seam leaves delete / duplicate to the game, docs/SCENE.md section 8)
  registerCommand({ id: 'scenario.object.delete', roles: AUTHOR, label: 'oi.del', icon: 'trash', group: 'edit', shortcut: 'delete', when: () => isScenario() && canRemove(selectedEntry()), run: () => removeEntry(selectedEntry()) });
  registerCommand({ id: 'scenario.object.duplicate', roles: AUTHOR, label: 'oi.dup', icon: 'copy', group: 'edit', shortcut: 'ctrl+d', when: () => isScenario() && ['spawn', 'waypoint'].includes((selectedEntry() || {}).kind), run: () => duplicateEntry(selectedEntry()) });
  // picking a gameplay object in the Scene shows its inspector (Unity habit); a pick from the Hierarchy does the same
  let last = null;
  editor.on('selection', () => { const e = canAuthor(getRole()) && isScenario() ? selectedEntry() : null, k = e && `${e.kind}:${e.id}`; if (k && k !== last) editor.setUi({ inspectorOpen: true, inspectorTab: 'properties' }); last = k; });
  registerCommand({ id: 'scenario.open', roles: AUTHOR, label: 'cmd.scenario.open', icon: 'flame', group: 'design', run: () => editor.setUi({ inspectorOpen: true, inspectorTab: 'scenario' }) });
  registerCommand({ id: 'scenario.check', roles: AUTHOR, label: 'cmd.scenario.check', icon: 'activity', group: 'design', when: isScenario, run: () => editor.setUi({ inspectorOpen: true, inspectorTab: 'scenario' }) });
}
