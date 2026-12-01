// Scenario module: the "Kịch bản" panel (dock Right) + commands. Edits the open zh-scenario document; docs/modules/scenario.md.
import { registerPanel, registerCommand, registerSlot } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import './strings.js';
import './scenario.css';
import { ScenarioPanel } from './ScenarioPanel.jsx';
import { ObjectInspector, selectedEntry } from './ObjectInspector.jsx';

const ALL = ['ve', 'ua', 'dev'];
const isScenario = () => editor.adapter.id === 'zombie-hunter' && !!(editor.level && editor.level.format === 'zh-scenario');   // mock-game test builds also load these levels

export function register() {
  if (editor.adapter.id !== 'zombie-hunter') return;   // Core test builds register the mock game: this module belongs to Zombie Hunter only
  registerPanel({ id: 'scenario', slot: 'inspector', order: 5, group: 'design', roles: ALL, title: 'panel.scenario', icon: 'flame', component: ScenarioPanel, when: isScenario });
  registerSlot({ id: 'scenario.object', slot: 'properties.section', order: 5, roles: ALL, when: isScenario, selected: () => isScenario() && !!selectedEntry(), component: ObjectInspector });
  // picking a gameplay object in the Scene shows its inspector (Unity habit); a pick from the Hierarchy does the same
  let last = null;
  editor.on('selection', () => { const e = isScenario() ? selectedEntry() : null, k = e && `${e.kind}:${e.id}`; if (k && k !== last) editor.setUi({ inspectorOpen: true, inspectorTab: 'properties' }); last = k; });
  registerCommand({ id: 'scenario.open', roles: ALL, label: 'cmd.scenario.open', icon: 'flame', group: 'design', run: () => editor.setUi({ inspectorOpen: true, inspectorTab: 'scenario' }) });
  registerCommand({ id: 'scenario.check', roles: ALL, label: 'cmd.scenario.check', icon: 'activity', group: 'design', when: isScenario, run: () => editor.setUi({ inspectorOpen: true, inspectorTab: 'scenario' }) });
}
