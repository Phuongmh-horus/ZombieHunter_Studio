// Director: tutorial, banners and FX cues driven ONLY by sim events (it reads, never writes, sim state: FX cannot change the rules).
// Pure and deterministic, so the playtest, the exported ad and the bot video show the same thing for the same seed.
//   scenario.tutorial = { enabled, steps: [{ id: 'swipe'|'tap', text, until: <event type> }] }
//   scenario.fx = { rules: [{ on: <event type>, every?: n, once?: bool, do: [{ kind: 'shake'|'banner'|'flash'|'zoom'|'hitstop', ... }] }] }
export const DEFAULT_TUTORIAL = { enabled: true, steps: [{ id: 'swipe', text: 'SWIPE TO KILL ZOMBIES', until: 'aimMove' }, { id: 'tap', text: 'TAP TO SHOOT', until: 'shot' }] };

export const DEFAULT_FX = { rules: [
  { on: 'booster', do: [{ kind: 'banner', text: '{kind}', dur: 1.8 }, { kind: 'flash', color: '#fff2a8', dur: 0.25 }] },
  { on: 'fewLeft', once: true, do: [{ kind: 'banner', text: 'ONLY {left} LEFT!', dur: 1.6 }] },
  { on: 'playerHit', do: [{ kind: 'flash', color: '#b00000', dur: 0.35, alpha: 0.35 }, { kind: 'shake', amp: 0.06, dur: 0.25 }] },
  { on: 'explode', do: [{ kind: 'shake', amp: 0.18, dur: 0.5 }] },
  { on: 'roundStart', do: [{ kind: 'banner', text: 'ROUND {roundNo}', dur: 1.2 }] },
  { on: 'respawn', do: [{ kind: 'banner', text: 'REVIVED!', dur: 1.4 }] },
  { on: 'softLose', do: [{ kind: 'banner', text: 'NEW WEAPON!', dur: 2 }] },
] };

const BOOSTER_TEXT = { rapidFire: 'RAPID FIRE!', changeGun: 'TWIN GUN!' };
const fill = (s, e) => String(s).replace(/\{(\w+)\}/g, (_, k) => (k === 'kind' ? BOOSTER_TEXT[e.kind] || e.kind : k === 'roundNo' ? (e.round ?? 0) + 1 : e[k] ?? ''));

export function createDirector(doc = {}) {
  const tut = doc.tutorial ? { ...DEFAULT_TUTORIAL, ...doc.tutorial } : DEFAULT_TUTORIAL;
  const fx = doc.fx && Array.isArray(doc.fx.rules) ? doc.fx : DEFAULT_FX;
  const st = { tut: null, tutIdx: tut.enabled ? 0 : -1, banner: '', bannerT: 0, objective: doc.objective || 'KILL THEM ALL', texts: {}, cues: [], counts: {}, fired: new Set() };
  for (const s of tut.steps || []) st.texts[s.id] = s.text;
  if (st.tutIdx === 0 && tut.steps.length) st.tut = tut.steps[0].id;
  let lastSeq = 0, clock = 0;

  /** feed the sim events since the last call; dt = host seconds (banners use real time) */
  st.update = (sim, dt) => {
    clock += dt;
    if (sim.done || sim.phase === 'gift') st.tut = null;   // no tutorial over the end card / gift sequence
    if (st.bannerT > 0) { st.bannerT -= dt; if (st.bannerT <= 0) st.banner = ''; }
    for (const c of st.cues) c.t += dt;
    st.cues = st.cues.filter((c) => c.t < c.dur);
    const evs = sim.eventsSince(lastSeq);
    if (evs.length) lastSeq = evs[evs.length - 1].seq;
    for (const e of evs) {
      if (st.tutIdx >= 0 && st.tutIdx < tut.steps.length && e.type === tut.steps[st.tutIdx].until) {
        st.tutIdx++; st.tut = st.tutIdx < tut.steps.length ? tut.steps[st.tutIdx].id : null;
      }
      const n = (st.counts[e.type] = (st.counts[e.type] || 0) + 1);
      fx.rules.forEach((r, i) => {
        if (r.on !== e.type) return;
        if (r.match && Object.entries(r.match).some(([k, v]) => e[k] !== v)) return;   // e.g. { weak: true } on 'hit' = a weak-point hit
        if (r.once && st.fired.has(i)) return;
        if (r.every && n % r.every) return;
        st.fired.add(i);
        for (const a of r.do || []) {
          if (a.kind === 'banner') { st.banner = fill(a.text, e); st.bannerT = a.dur || 1.5; }
          else st.cues.push({ ...a, t: 0, dur: a.dur || 0.3, ev: e.type });
        }
      });
    }
  };
  /** camera offsets the renderer applies this frame (shake amplitude and zoom), deterministic in the cue clock */
  st.camera = () => {
    let shake = 0, zoom = 0;
    for (const c of st.cues) {
      const k = 1 - c.t / c.dur;
      if (c.kind === 'shake') shake = Math.max(shake, (c.amp || 0.05) * k);
      if (c.kind === 'zoom') zoom += (c.fov || -6) * Math.sin(Math.PI * c.t / c.dur);
    }
    return { shake, zoom, seed: clock };
  };
  st.flash = () => { const c = st.cues.filter((q) => q.kind === 'flash').pop(); return c ? { color: c.color, alpha: (c.alpha ?? 0.4) * (1 - c.t / c.dur) } : null; };
  return st;
}
