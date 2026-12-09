// Properties module: the inspector panel (dock Right) whose sections plug in through the slot `properties.section` (docs/PROPERTIES.md).
//   Stage       a host for `properties.stage`, empty in the Core (hides itself)
//   Background  settings.backgroundMode / background / backgroundImage (the same component as the UI editor's Background tab)
//   Audio       settings.audio.* volumes, an uploaded BGM, per-SFX volumes for a game with GameAdapter.audioEvents
//   Camera      a normalized camera through GameAdapter.camera; hidden without it. The viewport's renderer follows the settings (renderer.setCamera, or a rebuild)
// Registered by src/app/modules/index.js (build/build.mjs MODULE_NAMES).
import { registerPanel, registerSlot, registry } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import './strings.js';
import './properties.css';
import { PropertiesPanel, StageSection, BackgroundSection, AudioBlock, CameraBlock } from './Properties.jsx';
import { camFromSettings, normalizeCam, sameCam } from './camera.mjs';

const AUTHOR = ['dev'];
let applied = null, queued = false;

/** put the camera of the settings on the viewport's renderer: setCamera(cam), and when it answers false (the projection changed) build the renderer again from the settings */
export function syncCamera() {
  queued = false;
  const hook = editor.adapter.camera, vp = editor.vp, r = vp && vp.gameRenderer;
  if (!hook || hook.readOnly || !r || typeof r.setCamera !== 'function') return;   // readOnly: the game owns its camera, the studio never writes it
  const stored = typeof hook.fromSettings === 'function' || editor.settings.camera !== undefined;
  if (!stored && !hook.defaults) { if (applied) { applied = null; vp.rebuildRenderer(); } return; }            // an undone override: the renderer reads the settings again
  const cam = stored ? camFromSettings(editor.settings, hook) : normalizeCam(hook.defaults);
  let live = null; try { live = typeof r.gameCamera === 'function' ? r.gameCamera() : null; } catch (e) { /* optional */ }
  if (live && sameCam(live, cam)) { applied = cam; return; }
  if (!live && applied && sameCam(applied, cam)) return;
  applied = cam;
  let ok = true; try { ok = r.setCamera(cam); } catch (e) { console.warn('renderer.setCamera', e); }
  if (ok === false) vp.rebuildRenderer();
}

/** Unity habit: while a section answers `selected(editor)` true (the inspector of the picked object), the project sections step aside */
// registry.list, not slotItems: slotItems runs every `when`, and the project sections' `when` is this very check (endless recursion)
const objectShown = () => registry.list('slots', (d) => d.slot === 'properties.section' && typeof d.selected === 'function').some((d) => { try { return !!d.selected(editor); } catch (e) { return false; } });
const project = (when) => () => !objectShown() && (!when || when());

export function register() {
  registerPanel({ id: 'properties', slot: 'inspector', order: 10, group: 'design', roles: AUTHOR, title: 'panel.properties', icon: 'sliders', component: PropertiesPanel });
  registerSlot({ id: 'properties.section.stage', slot: 'properties.section', order: 10, roles: AUTHOR, when: project(), component: StageSection });
  registerSlot({ id: 'properties.section.background', slot: 'properties.section', order: 20, roles: AUTHOR, when: project(), component: BackgroundSection });
  registerSlot({ id: 'properties.section.audio', slot: 'properties.section', order: 30, roles: AUTHOR, when: project(), component: AudioBlock });
  registerSlot({ id: 'properties.section.camera', slot: 'properties.section', order: 40, roles: AUTHOR, when: project(() => !!editor.adapter.camera && !editor.adapter.camera.readOnly), component: CameraBlock });
  editor.on('settings', () => { if (!queued) { queued = true; queueMicrotask(syncCamera); } });
}
