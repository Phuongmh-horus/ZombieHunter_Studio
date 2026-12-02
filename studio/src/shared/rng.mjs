// Deterministic RNG for ALL shared logic (sim, generator, bots, exporter). `Math.random` is banned in src/shared and src/engine (CONTRACTS 1.6).
// mulberry32: 32-bit state, period 2^32, passes the usual smoke tests; same seed -> same sequence on every JS engine.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a 32-bit hash of a string -> unsigned int (seed derivation: hashSeed(`${stageId}:${botName}`)). */
export function hashSeed(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** Small stateful wrapper: `new Rng(seed)`; `fork(label)` derives an independent stream without disturbing this one. */
export class Rng {
  constructor(seed = 1) { this.seed = seed >>> 0; this._next = mulberry32(this.seed); this.calls = 0; }
  next() { this.calls++; return this._next(); }
  /** float in [a, b) */
  range(a = 0, b = 1) { return a + (b - a) * this.next(); }
  /** int in [0, n) */
  int(n) { return Math.floor(this.next() * n); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[this.int(arr.length)]; }
  /** in place Fisher-Yates */
  shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = this.int(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
  fork(label) { return new Rng(hashSeed(`${this.seed}:${label}`)); }
}
