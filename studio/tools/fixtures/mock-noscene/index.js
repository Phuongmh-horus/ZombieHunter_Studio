// Test fixture: the mock game WITHOUT the Scene Editor seam (a game that has no `scene`), used by tools/scene_ui_test.mjs section 0.
import { mockAdapter } from '../../../src/game-mock/index.js';
delete mockAdapter.scene;
export { mockAdapter, starterAdapter } from '../../../src/game-mock/index.js';
