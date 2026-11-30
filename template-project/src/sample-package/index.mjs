function clone(value) {
  return structuredClone(value);
}

export const sampleGamePackage = Object.freeze({
  compileLevel(payload) {
    return {
      id: payload?.metadata?.id ?? 'sample',
      extensionState: clone(payload ?? {})
    };
  },

  createSim(compiled, { seed = 1 } = {}) {
    let tick = 0;
    return {
      step(input) {
        tick += 1;
        return { status: 'success', tick, seed, processedInput: clone(input), state: clone(compiled.extensionState) };
      },
      snapshot() { return { tick, state: clone(compiled.extensionState) }; },
      digest() { return JSON.stringify({ id: compiled.id, seed, tick }); }
    };
  },

  createRenderer() {
    return { setLevel() {}, update() {}, dispose() {} };
  },

  async assetManifest() {
    return { assets: [], findings: [] };
  },

  async validate(payload) {
    if (payload?.initialState != null) return [];
    return [{
      severity: 'error',
      code: 'INITIAL_STATE_REQUIRED',
      message: 'Sample game payload requires initialState.'
    }];
  }
});
