// Test page of the playable game host: `window.__boot(levelFile, settings)` boots PlayableGame (src/playable/game-hook.js) on /data (tools/serve.mjs).
// The registration module is src/game/index.js; `bundle(..., { game: 'src/game-mock/index.js' })` swaps it for the mock.
import * as THREE from 'three';
import { AssetBank } from '../../src/engine/bank.js';
import '../../src/game/index.js';
import { PlayableGame } from '../../src/playable/game-hook.js';
import { getGameAdapter } from '../../src/shared/game-adapter.mjs';
window.__THREE = THREE;
window.__adapter = getGameAdapter;   // tests add optional hooks (e.g. GameAdapter.ui) before __boot
window.__boot = async (levelFile, settings = {}, preserveDrawingBuffer = true) => {
  const bank = AssetBank.fromUrl('/data');
  const level = await bank.json('levels/' + levelFile);
  const game = new PlayableGame({ container: document.getElementById('app'), bank, level, settings, hooks: {}, preserveDrawingBuffer });
  window.__game = game;
  await game.init();
  return true;
};
