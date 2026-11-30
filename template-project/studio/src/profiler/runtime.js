// Profiler add-on: hooks on the playable runtime, from the outside (docs/PROFILER.md section 3). The runtime is not changed: the add-on runs
// first and catches the objects as the runtime creates them.
//   window.__playable = handle    a setter keeps the handle (src/playable/entry.js); the boot marks the add-on needs are derived from what it can see:
//                                 script = the handle is created, runtime = the first read of the pack (entry.js reads it after the network's DOM gate),
//                                 unzip = handle.bank is set, level = handle.game is set, init = game.init() settled, frame = the first frame drawn
//                                 after game.start(). A runtime that sets handle.boot (a game with its own entry) keeps its marks: they are used instead.
//   handle.listeners              the runtime's event log (ready, start, first-interaction, end, end-card, cta, restart): kept as markers (H1)
//   handle.bank                   bank.requested records the first read of each file (A10: when each model / texture / sound is asked for)
//   handle.game                   assigned BEFORE game.init() (entry.js), so the add-on wraps the game's methods and traps view / gl / sim / docUi:
//     game._frame                 the rAF callback (host.js): frame interval from the rAF time, the frame's whole work (C1, C3)
//     game.init                   A8-A15 span (the init block of the report splits it)
//     sim.step                    C3 'sim' and E2 step times (a new sim on every retry is trapped again)
//     view.update                 C3 'view';  view.setLevel A10;  view.whenReady A15 (later than the init mark = the loading cap cut the wait)
//     gl.render                   C3 'render';  gl.compileAsync A12;  gl.info is reset per frame by the add-on (D1 counts the whole frame)
//     docUi.update + the game's own `hudSystems` (a list of method names)   C3 'hud'
//     start / setPaused           the network gate end (A3), pauses (frames while paused are kept out of the statistics)
// A hook that cannot attach is reported in the report's self.hooks.missing instead of leaving a figure silently empty.

// esbuild does not rename properties (no mangleProps in build/runtime.mjs), so these names hold in an exported ad.


/** obj[key] becomes an accessor that calls onSet(value) for every new non-null value (and once now for the current one) */
function trap(obj, key, onSet) {
  let v = obj[key];
  Object.defineProperty(obj, key, { configurable: true, enumerable: true, get: () => v, set: (x) => { v = x; if (x) onSet(x); } });
  if (v) onSet(v);
}

export function installRuntime(R, w) {
  const now = R.now;
  const seen = new WeakSet();
  const once = (o) => (o && typeof o === 'object' && !seen.has(o) ? (seen.add(o), true) : false);
  /** obj[name] runs as before; its own time (minus the timed calls inside it) goes to the frame's `slot` (R.enter / R.exit) */
  const timeInto = (obj, name, slot, label) => {
    const f = obj[name];
    if (typeof f !== 'function') { R.miss(label); return; }
    obj[name] = function () { R.enter(); try { return f.apply(this, arguments); } finally { R.exit(slot); } };
  };
  /** an async method: R.span(id) gets its start and the moment its promise settles (first call only) */
  const spanOf = (obj, name, id, label) => {
    const f = obj[name];
    if (typeof f !== 'function') { R.miss(label); return; }
    obj[name] = function () {
      const first = !R.spans[id], t0 = now();
      const r = f.apply(this, arguments);
      if (first) {
        R.span(id, t0, null);
        Promise.resolve(r).then(() => R.span(id, t0, now()), () => R.span(id, t0, now()));
      }
      return r;
    };
  };

  function onSim(sim) {
    if (!once(sim)) return;
    const step = sim.step;
    if (typeof step !== 'function') { R.miss('sim.step'); return; }
    sim.step = function () { R.enter(); try { return step.apply(this, arguments); } finally { R.simStep(R.exit('sim')); } };
  }
  function onView(view) {
    if (!once(view)) return;
    timeInto(view, 'update', 'view', 'view.update');
    spanOf(view, 'setLevel', 'setLevel', 'view.setLevel');
    spanOf(view, 'whenReady', 'whenReady', 'view.whenReady');
  }
  function onGl(gl) {
    if (!once(gl)) return;
    R.gl = gl;
    if (!gl.info) R.miss('gl.info');
    else if (R.frameHooked) gl.info.autoReset = false;      // the add-on resets it at each frame start: D1 counts every render() of the frame
    timeInto(gl, 'render', 'render', 'gl.render');
    if (typeof gl.compileAsync === 'function') spanOf(gl, 'compileAsync', 'compileAsync', 'gl.compileAsync');
  }
  function onGame(g) {
    if (!once(g)) return;
    R.game = g;
    if (!R.ownBoot) R.marks.level = now();                  // handle.game is set when the game object exists: level and bank are read, init() follows
    const frame = g._frame;
    if (typeof frame === 'function') {
      g._frame = function (t) { R.frameBegin(t); try { return frame.apply(this, arguments); } finally { R.frameEnd(); } };
      R.frameHooked = true;
    } else R.miss('game._frame');
    trap(g, 'sim', onSim);
    trap(g, 'view', onView);
    trap(g, 'gl', onGl);
    trap(g, 'docUi', (u) => { if (once(u)) timeInto(u, 'update', 'hud', 'docUi.update'); });
    for (const m of Array.isArray(g.hudSystems) ? g.hudSystems : []) if (typeof g[m] === 'function') timeInto(g, m, 'hud', 'game.' + m);
    if (typeof g.init === 'function' && !R.ownBoot) {
      const init = g.init;
      g.init = function () {
        const r = init.apply(this, arguments);
        (r && typeof r.then === 'function' ? r : Promise.resolve(r)).then(() => R.bootMark('init', now()), () => {});      // the game's own promise, so the mark comes before its caller continues
        return r;
      };
    }
    const start = g.start;
    if (typeof start === 'function') g.start = function () { R.gameStart(); return start.apply(this, arguments); };
    else R.miss('game.start');
    const setPaused = g.setPaused;
    if (typeof setPaused === 'function') g.setPaused = function (p) { R.paused(!!p); return setPaused.apply(this, arguments); };
    else R.miss('game.setPaused');
  }
  function onBank(bank) {
    if (!once(bank)) return;
    R.bank = bank;
    if (!R.ownBoot) R.marks.unzip = now();                  // handle.bank is set right after AssetBank.fromZip (the pack is unpacked)
    const rec = bank.requested;                               // a Set when the build records the requested paths (tests): keep it working
    if (rec && typeof rec.add === 'function') { const add = rec.add.bind(rec); rec.add = (p) => { R.fileRead(p); return add(p); }; }
    else bank.requested = { add: (p) => R.fileRead(p) };
    R.bootSample('bank');
  }
  function onHandle(h) {
    if (!once(h)) return;
    R.handle = h;
    if (h.boot && typeof Proxy === 'function') {
      const b = h.boot;
      R.ownBoot = true;
      for (const k of Object.keys(b)) R.bootMark(k, b[k]);
      h.boot = new Proxy(b, { set(t, k, v) { t[k] = v; R.bootMark(String(k), v); return true; } });
    }
    else R.marks.script = now();                      // no handle.boot: the handle is created at the top of entry.js, the moment the runtime script runs
    if (Array.isArray(h.listeners)) h.listeners.push((e) => R.adEvent(e));
    else R.miss('handle.listeners');
    trap(h, 'bank', onBank);
    trap(h, 'game', onGame);
  }

  const d = Object.getOwnPropertyDescriptor(w, '__playable');
  if (d && !d.configurable) { R.miss('window.__playable'); return; }
  let handle = d ? d.value || (d.get && d.get.call(w)) : undefined;
  Object.defineProperty(w, '__playable', {
    configurable: true, enumerable: true,
    get: () => handle,
    set: (h) => { handle = h; if (h) { try { onHandle(h); } catch (e) { R.miss('handle: ' + (e && e.message)); } } },
  });
  if (handle) { R.late = true; onHandle(handle); }        // the add-on came after the runtime: the boot marks so far are replayed, the hooks start now
}
