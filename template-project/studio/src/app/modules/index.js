// Editor modules. Each folder exports `register()` which calls registerPanel / registerTool / registerCommand / registerOverlay / registerTopbar /
// registerStatus / registerHud / registerStrings and editor.provide(...). A module that throws does not stop the others.
// The Core ships Publish only: add your game's modules here (docs/NEW_GAME.md section 4).
import * as publish from './publish/index.js';
import * as modellab from './modellab/index.js';
import * as profiler from './profiler/index.js';
import * as playtest from './playtest/index.js';
import * as assets from './assets/index.js';
import * as tour from './tour/index.js';
import * as scene from './scene/index.js';
import * as videoeditor from './videoeditor/index.js';
import * as autotest from './autotest/index.js';
import { registry } from '../core/registry.js';

export const MODULES = { publish, modellab, profiler, playtest, assets, tour, scene, videoeditor, autotest };

export function registerModules() {
  for (const [name, m] of Object.entries(MODULES)) {
    try { registry.withOwner(name, () => m.register()); } catch (e) { console.error(`module '${name}' failed to register`, e); }   // owner = the module id: registry.removeOwner(name) takes it out again
  }
}
