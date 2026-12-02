// Frame time of the playable game host (generic host + the registered GameAdapter) in headless Chromium.
//   node tools/perf_game.mjs [--game mock|real] [--level 1 | --levels 1,20,75] [--frames 120] [--warm <sim seconds of bot play before measuring; default 40 real / 0 mock>]
//   prints one JSON line per stage: frame ms (avg / p50 / p95 of sim step + view update + GL render + finish), sim step ms, draw calls, triangles, chips in the scene
// Headless Chromium rasterises with SwiftShader (CPU): compare two builds with each other, do not read the numbers as GPU times.
import { bundle, serve } from './serve.mjs';
import { launch, newPage } from './browser.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
const game = arg('game', 'mock'), level = arg('level', '1'), frames = +arg('frames', 120);
await bundle('tools/test_runtime/entry.js', 'tools/test_runtime/bundle.js', { sourcemap: false, game: game === 'mock' ? 'src/game-mock/index.js' : '' });
const srv = await serve();
const browser = await launch();
let code = 0;
try {
  // --levels 1,20,75: one fresh page per stage; --warm <sim seconds>: the reference bot plays that long before the frames are measured, so the scene holds chips (default 40 for the real game, 0 for the mock)
  for (const lv of arg('levels', level).split(',')) {
    const page = await newPage(browser, 800, 450);
    await page.goto(srv.url + '/tools/test_runtime/index.html');
    await page.evaluate((l) => window.__boot(l + '.json', {}), lv);
    const r = await page.evaluate(async ([n, warm]) => {
      const g = window.__game; g.begin();
      if (warm > 0 && g.setBot) { g.setBot({ tapInterval: 0, upgrade: 'coinRate', shake: false }); for (let i = 0; i < warm * 50; i++) g.advance(0.02, false); }
      const hud = g.sim && g.sim.hud ? g.sim.hud() : null;
      const chips = hud ? hud.chips : null;
      const ms = [];
      for (let i = 0; i < n; i++) { const t0 = performance.now(); g.advance(0.02, true); g.gl.getContext().finish(); ms.push(performance.now() - t0); }
      ms.sort((a, b) => a - b);
      const t1 = performance.now(); for (let i = 0; i < 500; i++) g.advance(0.02, false); const simMs = (performance.now() - t1) / 500;
      const info = g.gl.info.render;
      return { frames: n, avgMs: ms.reduce((a, b) => a + b, 0) / n, p50: ms[n >> 1], p95: ms[Math.floor(n * 0.95)], simStepMs: simMs, drawCalls: info.calls, triangles: info.triangles, phase: g.phase, chips, simTime: g.sim ? g.sim.time : null };
    }, [frames, +arg('warm', game === 'real' ? 40 : 0)]);
    console.log(JSON.stringify({ game, level: lv, ...r }));
    if (!(r.avgMs > 0)) code = 1;
    await page.close();
  }
} catch (e) {
  const msg = String((e && e.message) || e).split('\n').find((l) => /Error/.test(l)) || String(e);
  if (/not implemented/.test(msg)) console.log(`PENDING (${game}): ${msg.replace(/^.*Error: /, '')}`);   // the real game is still a stub: not a failure of the tool
  else { console.error(e); code = 1; }
} finally { await browser.close(); srv.close(); }
process.exit(code);
