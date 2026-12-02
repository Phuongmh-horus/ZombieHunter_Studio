/**
 * GameAdapterTemplate.mjs
 * Frozen Candidate Contract: game-adapter/0.1.0
 * Standard Boilerplate for AI Code Generation & Developer Adaptation.
 */

// >>> AI_EDITABLE_START: IMPORTS_AND_CONSTANTS
// Chỉ import các module tiện ích nằm trong whitelist của StudioCore
import { Rng, mulberry32 } from './rng.mjs';
export const createRng = (seed = 12345) => new Rng(seed);
// <<< AI_EDITABLE_END: IMPORTS_AND_CONSTANTS

export class GameAdapter {
  constructor(config = {}) {
    this.config = config;
  }

  compileLevel(rawLevelData) {
    if (!rawLevelData) {
      throw new Error("compileLevel requires rawLevelData");
    }
    // >>> AI_EDITABLE_START: COMPILE_LEVEL_LOGIC
    // Không làm biến đổi (mutate) rawLevelData truyền vào
    return {
      id: rawLevelData.id ?? 1,
      grid: Array.isArray(rawLevelData.grid) ? [...rawLevelData.grid] : [],
      timeLimit: rawLevelData.timeLimit ?? 30,
      metadata: rawLevelData.metadata ? { ...rawLevelData.metadata } : {}
    };
    // <<< AI_EDITABLE_END: COMPILE_LEVEL_LOGIC
  }

  createSim(level, rng = createRng(12345)) {
    // >>> AI_EDITABLE_START: CREATE_SIM_LOGIC
    let isWon = false;
    let isLost = false;
    let score = 0;
    let timeRemaining = level?.timeLimit ?? 30;
    const history = [];

    return {
      step(inputEvent) {
        if (isWon || isLost) return { isWon, isLost, score, timeRemaining };

        if (inputEvent?.type === 'WIN_CHEAT') {
          isWon = true;
        } else if (inputEvent?.type === 'LOSE_CHEAT' || timeRemaining <= 0) {
          isLost = true;
        } else if (inputEvent?.type === 'TAP' || inputEvent?.type === 'INTERACT') {
          score += 10;
          timeRemaining = Math.max(0, timeRemaining - 1);
          history.push({ type: inputEvent.type, timeRemaining, score });
          if (score >= 100) isWon = true;
        } else if (inputEvent?.type === 'TICK') {
          timeRemaining = Math.max(0, timeRemaining - (inputEvent.dt ?? 1));
          if (timeRemaining <= 0 && !isWon) isLost = true;
        }

        return { isWon, isLost, score, timeRemaining };
      },
      getState() {
        return { isWon, isLost, score, timeRemaining, historyLength: history.length };
      },
      isDeterministic() {
        return true;
      }
    };
    // <<< AI_EDITABLE_END: CREATE_SIM_LOGIC
  }

  createRenderer(canvas, sim) {
    // >>> AI_EDITABLE_START: CREATE_RENDERER_LOGIC
    const ctx = canvas?.getContext?.('2d');
    return {
      render() {
        if (!ctx || !canvas) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      },
      destroy() {}
    };
    // <<< AI_EDITABLE_END: CREATE_RENDERER_LOGIC
  }

  assetManifest() {
    // >>> AI_EDITABLE_START: ASSET_MANIFEST_LOGIC
    return {
      images: [],
      models: [],
      audio: []
    };
    // <<< AI_EDITABLE_END: ASSET_MANIFEST_LOGIC
  }
}

export default GameAdapter;
