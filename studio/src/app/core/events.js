// Minimal emitter. `on` returns the unsubscribe function.
export class Emitter {
  constructor() { this._h = new Map(); }
  on(topic, fn) {
    let s = this._h.get(topic);
    if (!s) this._h.set(topic, (s = new Set()));
    s.add(fn);
    return () => s.delete(fn);
  }
  once(topic, fn) { const off = this.on(topic, (...a) => { off(); fn(...a); }); return off; }
  emit(topic, payload) {
    const s = this._h.get(topic);
    if (!s || !s.size) return;
    for (const fn of [...s]) { try { fn(payload, topic); } catch (e) { console.error(`[emit ${topic}]`, e); } }
  }
}
