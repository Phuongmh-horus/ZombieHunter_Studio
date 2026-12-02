// The game seam of the playable runtime: entry.js creates `new PlayableGame({ container, bank, level, settings, hooks })` and drives it with
// init() / start() / advance(dt, draw) / resize() / setPaused(). Which implementation runs is decided by the registered GameAdapter:
//   adapter.createPlayable(opts)  -> a game that owns its HUD / loop completely (must implement the same surface, see host.js header)
//   otherwise                     -> GenericPlayable (host.js): createSim + createRenderer + generic CTA / end card / retry
import { getGameAdapter } from '../shared/game-adapter.mjs';
import { GenericPlayable } from './host.js';

export class PlayableGame {
  constructor(opts) {
    const A = getGameAdapter();
    return A.createPlayable ? A.createPlayable({ ...opts, GenericPlayable }) : new GenericPlayable(opts);
  }
}
export { GenericPlayable };
