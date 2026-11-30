// Scenario module: the "Kịch bản" panel (dock Right) + commands. Edits the open zh-scenario document; docs/modules/scenario.md.
import { registerPanel, registerCommand } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import './strings.js';
import './scenario.css';
import { ScenarioPanel } from './ScenarioPanel.jsx';

const ALL = ['ve', 'ua', 'dev'];
const isScenario = () => !!(editor.level && editor.level.format === 'zh-scenario');

export function register() {
  registerPanel({ id: 'scenario', slot: 'inspector', order: 5, group: 'design', roles: ALL, title: 'panel.scenario', icon: 'flame', component: ScenarioPanel });
  registerCommand({ id: 'scenario.open', roles: ALL, label: 'cmd.scenario.open', icon: 'flame', group: 'design', run: () => editor.setUi({ inspectorOpen: true, inspectorTab: 'scenario' }) });
  registerCommand({ id: 'scenario.check', roles: ALL, label: 'cmd.scenario.check', icon: 'activity', group: 'design', when: isScenario, run: () => editor.setUi({ inspectorOpen: true, inspectorTab: 'scenario' }) });
}
