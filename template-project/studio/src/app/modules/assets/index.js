// Assets module: quality of the game's images (WebP quality / scale) and audio (trim, volume, mono, Ogg Opus bitrate). The dock panel writes the undoable
// settings.assetPrefs = { [bankPath]: pref } and fx.js applies it to editor.assets.bank, so the viewport, the playtest and the Publish export use the edited bytes
// (topic 'assetfx' announces a change). Optional GameAdapter.isDataAsset(path) marks images that must not be compressed hard. docs/EDITOR_CONTRACT.md section 7.
// Registered by src/app/modules/index.js (build/build.mjs MODULE_NAMES).
import { registerPanel, registerCommand } from '../../core/registry.js';
import { editor } from '../../core/editor.js';
import './strings.js';
import './assets.css';
import { AssetLabPanel } from './AssetLab.jsx';
import { startAssetFx } from './fx.js';

const FOR_ADS = ['ua', 'dev'];

export function register() {
  const roles = editor.adapter.studio?.assetRoles || FOR_ADS;
  registerPanel({ id: 'assets', roles, slot: 'dock', order: 30, group: 'publish', title: 'panel.assets', icon: 'image', component: AssetLabPanel });
  registerCommand({ id: 'module.assets.open', roles, label: 'al.cmd.open', icon: 'image', group: 'publish', run: () => editor.setUi({ dockOpen: true, dockTab: 'assets' }) });
  startAssetFx();
}
