// Video editor module (docs/VIDEOEDITOR.md): the VE role's tools. Panel `videoeditor` (dock Right): hide the PlayTest frame's UI, record it to .webm, a LOCAL camera override,
// a hand cursor image, the project background. A top-bar Record button and the command `ve.record`. Roles: VE and PLA (core/roles.mjs).
// The camera override and the hand live in localStorage (zombie_hunter.ve.v1), never in the project: the override reaches the PlayTest through the slot `playtest.settings`.
// Needs the PlayTest module (it records its tab's frame, data-fs="playtest-screen"). Registered by src/app/modules/index.js (build/build.mjs MODULE_NAMES).
import { registerPanel, registerCommand, registerTopbar, registerSlot, registry } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import { layout } from '../../shell/layout/store.js';
import './strings.js';
import './videoeditor.css';
import { VideoEditorPanel, RecordButton, selectVeCam, selectedVeCam } from './VideoEditor.jsx';
import { camById } from './ve.mjs';
import { applyVe, veSettings, HandCursor, ve, patchVe, veOn } from './state.js';
import { rec, startRecording, stopRecording } from './record.js';
import { RecorderPanel } from './Recorder.jsx';

const ROLES = ['ve', 'dev'];
const PANEL = 'videoeditor';
const usable = () => !!editor.level && registry.panels.has('playtest');

export function register() {
  registerPanel({ id: PANEL, slot: 'inspector', order: 20, roles: ROLES, group: 'tools', title: 'panel.videoeditor', icon: 'camera', when: usable, component: VideoEditorPanel });
  registerPanel({ id: 'recorder', slot: 'dock', defaultDock: 'right', order: 25, roles: ROLES, group: 'tools', title: 'panel.recorder', icon: 'play', when: usable, component: RecorderPanel });
  registerCommand({ id: 'recorder.open', label: 'rc.cmd.open', icon: 'play', group: 'view', roles: ROLES, when: usable, run: () => layout.reveal('recorder') });
  registerCommand({ id: 've.record', label: 've.cmd.record', icon: 'play', group: 'view', roles: ROLES, when: usable, run: () => { if (rec.state === 'rec') stopRecording(); else startRecording(); } });
  registerCommand({ id: 'module.videoeditor.open', label: 've.cmd.open', icon: 'camera', group: 'view', roles: ROLES, when: usable, run: () => layout.reveal(PANEL) });
  registerTopbar({ id: 'videoeditor.record', align: 'right', order: 55, roles: ROLES, component: RecordButton });
  registerSlot({ id: 'videoeditor.settings', slot: 'playtest.settings', order: 50, settings: veSettings });
  registerSlot({ id: 'videoeditor.hand', slot: 'playtest.frame', component: HandCursor });
  editor.provide('ve.cams', () => veOn() ? ve.cams.map((c) => ({ id: c.id, name: c.name })) : []);   // the camera list of a PlayTest tab (playtest/Tab.jsx)
  // the Scene Editor shows and moves these cameras: list() -> [{ id, name, cam }] (cam = the override in settings space, {} = follows the project camera)
  editor.provide('ve.camApi', { list: () => ve.cams, set: (id, cam) => patchVe((x) => { camById(x, id).cam = cam; }), select: selectVeCam, selected: selectedVeCam });
  editor.provide('role.switchAllowed', () => rec.state === 'idle');
  applyVe();
}
