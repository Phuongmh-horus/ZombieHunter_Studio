// Studio-only preview. The authored level, settings and export are never mutated by the simulation.
const clone = (v) => JSON.parse(JSON.stringify(v));
const STEP = 0.02;
export class ScenePlayback {
  reset(adapter, compiled, settings) {
    this.dispose();
    this.sim = adapter.createSim(clone(compiled), { seed: settings.seed ?? 1, options: { mode: 'playable', settings: clone(settings) } });
  }
  advance(dt) {
    if (!this.sim) return null;
    this.acc += Math.max(0, Math.min(0.1, dt));
    while (this.acc + 1e-9 >= STEP) { this.sim.step(STEP); this.acc -= STEP; }
    return this.sim.snapshot();
  }
  dispose() { this.sim?.dispose?.(); this.sim = null; this.acc = 0; }
}
