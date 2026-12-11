// Template Project boot: splash -> data pack -> editor model -> registries/modules -> restore the last project (or Level 1) -> shell.
import { render } from 'preact';
import './ui/theme.css';
import './ui/kit.css';
import './shell/shell.css';
import './viewport/viewport.css';
import '../game/index.js';                      // registers the GameAdapter (real game)
import '../game/studio.js';                     // studio-only adapter parts (thumbnails)
import { editor } from './core/editor.js';
import './core/studio-settings.js';             // studio-wide asset / model levels, laid over every document the editor opens
import { loadAssets } from './core/assets.js';
import { setLang, t, dictOf, hasString } from './core/i18n.js';
import { loadUiPrefs, restoreCurrent, startAutosave, openFile } from './core/persist.js';
import './shell/strings.js';
import './shell/layout/strings.js';
import './shell/layout/layout.css';
import { registerCoreCommands } from './shell/commands.js';
import { registerBaseOverlays } from './viewport/baseOverlays.js';
import { installShortcuts } from './shell/shortcuts.js';
import { registerModules } from './modules/index.js';
import { registerLayoutCommands } from './shell/layout/commands.js';
import { startLayout } from './shell/layout/store.js';
import { Splash, setBoot } from './shell/Splash.jsx';
import { App } from './shell/App.jsx';

const UI_KEYS = ['inspectorW', 'dockH', 'inspectorOpen', 'dockOpen', 'inspectorTab', 'dockTab', 'collapsed', 'hudTips'];

window.__i18n = { t, dictOf, hasString };       // debugging / tests (untranslated-key scans)

async function main() {
  const splashHost = document.getElementById('splash');
  const appHost = document.getElementById('app');
  render(<Splash />, splashHost);
  const prefs = loadUiPrefs();
  if (prefs && prefs.lang) { setLang(prefs.lang); editor.ui.lang = prefs.lang; }
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) throw new Error(t('err.webgl'));
    setBoot(0.04, 'splash.unzip');
    const assets = await loadAssets({ onProgress: (p, step) => setBoot(0.04 + p * 0.5, step === 'docs' ? 'splash.docs' : step === 'ready' ? 'splash.docs' : 'splash.unzip') });
    editor.init(assets);
    if (prefs) {
      for (const k of UI_KEYS) if (prefs[k] !== undefined) editor.ui[k] = prefs[k];
      if (prefs.layers) Object.assign(editor.view.layers, prefs.layers);
      if (prefs.network) editor.network = prefs.network;
    }
    registerCoreCommands();
    registerBaseOverlays();
    registerModules();
    registerLayoutCommands();
    startLayout();
    setBoot(0.62, 'splash.world');
    if (!(await restoreCurrent())) await editor.openTemplate(assets.levelIds[0]);
    setBoot(0.8, 'splash.world');
    const vpReady = new Promise((res) => { const off = editor.on('viewport', () => { off(); res(); }); setTimeout(res, 20000); });
    render(<App />, appHost);
    await vpReady;
    installShortcuts();
    startAutosave();
    addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    addEventListener('drop', async (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      e.preventDefault();
      try { await openFile(f); editor.toast(t('proj.opened', { name: f.name }), { kind: 'success' }); } catch (err) { editor.toast(t('proj.openFail', { msg: err.message }), { kind: 'error' }); }
    });
    setBoot(1, 'splash.ready');
    editor.markReady();
    splashHost.firstChild?.classList.add('out');
    setTimeout(() => render(null, splashHost), 520);
  } catch (e) {
    console.error('boot failed', e);
    setBoot(1, null, e);
  }
}
main();
