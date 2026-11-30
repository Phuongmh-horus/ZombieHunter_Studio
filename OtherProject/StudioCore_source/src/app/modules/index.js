// Editor modules. Each folder exports `register()` which calls registerPanel / registerTool / registerCommand / registerOverlay / registerTopbar /
// registerStatus / registerHud / registerStrings and editor.provide(...). A module that throws does not stop the others.
// The Core ships Publish only: add your game's modules here (docs/NEW_GAME.md section 4).
import * as publish from './publish/index.js';

export const MODULES = { publish };

export function registerModules() {
  for (const [name, m] of Object.entries(MODULES)) {
    try { m.register(); } catch (e) { console.error(`module '${name}' failed to register`, e); }
  }
}
