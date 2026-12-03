// Optimize module (docs/OPTIMIZE.md): a bottom-dock panel that shows what the OPEN scenario's build weighs (real exporter numbers against 5,000,000 bytes), why, and lets the
// designer / developer shrink it through the settings that already exist (asset prefs, asset globals, model detail, asset tier, music / sound off), one undo step per change.
// It adds no setting of its own and never deletes anything on its own. Registered by src/app/modules/index.js (build/build.mjs MODULE_NAMES).
import { registerPanel, registerCommand } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import './strings.js';
import './optimize.css';
import { OptimizePanel } from './OptimizePanel.jsx';
import * as S from './store.js';

const FOR_ADS = ['ua', 'dev'];                      // the budget and the presets are for the person who ships the ad; the full table is Dev only (inside the panel)

export function register() {
  S.reset();
  const roles = (editor.adapter && editor.adapter.studio && editor.adapter.studio.optimizeRoles) || FOR_ADS;
  registerPanel({ id: 'optimize', roles, slot: 'dock', order: 40, group: 'publish', title: 'panel.optimize', icon: 'chart', component: OptimizePanel });
  registerCommand({ id: 'module.optimize.open', roles, label: 'opt.cmd.open', icon: 'chart', group: 'publish', run: () => editor.setUi({ dockOpen: true, dockTab: 'optimize' }) });
  editor.provide('optimize', { measure: S.measure, state: S.st, probe: S.probe, applyPreset: S.applyPreset, presets: S.PRESETS });
}
