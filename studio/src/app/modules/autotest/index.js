// Auto Test module (docs/AUTOTEST.md): bots imitating five player types (random / newbie / average / master / perfect) play every level a few times and the panel
// rates the difficulty of each, 0 (easy) .. 100 (very hard). Default bot = the game's Sim contract (sim.setBot(profile), stepped until sim.done); a game with its own bot
// declares GameAdapter.autoTest = { profiles, play(level, profile, seed, settings, compiled) } (docs/EDITOR_CONTRACT.md section 7). Runs in small batches that yield to the UI, with Stop.
// Hidden without a level, or when the game offers neither autoTest.play nor a sim with setBot. Registered by src/app/modules/index.js (build/build.mjs MODULE_NAMES).
import { registerPanel, registerCommand } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import { layout } from '../../shell/layout/store.js';
import './strings.js';
import './autotest.css';
import { AutoTestPanel } from './AutoTest.jsx';
import { available, run, cancel, R } from './store.js';

const FOR_ADS = ['ua', 'dev'];

export function register() {
  registerPanel({ id: 'autotest', roles: FOR_ADS, slot: 'dock', order: 40, group: 'tools', title: 'panel.autotest', icon: 'activity', when: available, component: AutoTestPanel });
  registerCommand({ id: 'autotest.open', roles: FOR_ADS, label: 'at.cmd.open', icon: 'activity', group: 'view', when: available, run: () => layout.reveal('autotest') });
  editor.provide('autotest', { run, cancel, available, state: R });
}
