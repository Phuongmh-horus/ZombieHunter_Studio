// test_all: timeout=300 browser
// Profiler add-on on a REAL exported ad (docs/PROFILER.md), MOCK game: export it for the generic network once as it is and once with the build option
// (export-cli --profiler: the add-on right after <meta charset>, the file name ends in _PROFILE), open the profiling build in headless Chromium (SwiftShader),
// tap to start, play a few seconds and read window.__plProf.report(). Checks that every hook attached to the generic runtime, that each metric the card shows
// has a value, that the button and the overlay in the ad work without any press reaching the ad, and that the ordinary build has no __plProf.
//   node tools/tests/profiler_browser_test.mjs [--seconds 6]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../../build/runtime.mjs';
import { launch } from '../browser.mjs';

const OUT = path.join(ROOT, 'scratch', 'profiler');
const argv = process.argv.slice(2);
const SECONDS = argv.includes('--seconds') ? +argv[argv.indexOf('--seconds') + 1] : 6;
let nOk = 0, nAll = 0;
const ok = (c, m) => { nAll++; if (c) nOk++; console.log((c ? 'ok   ' : 'FAIL ') + m); };

function exportAd(dir, extra = []) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const r = spawnSync(process.execPath, ['build/export-cli.mjs', '--game', 'mock', '--level', 'data/levels/1.json', '--network', 'generic', '--quiet', ...extra, '--out', dir], { cwd: ROOT, encoding: 'utf8' });
  const f = fs.readdirSync(dir).find((x) => x.endsWith('.html'));
  if (r.status !== 0 || !f) throw new Error('export-cli failed: ' + (r.stderr || r.stdout));
  return path.join(dir, f);
}
const html = exportAd(path.join(OUT, 'ad'));
ok(!fs.readFileSync(html, 'latin1').includes('__plProf'), `an ordinary export has no add-on (${path.basename(html)})`);
const profHtml = exportAd(path.join(OUT, 'ad_profile'), ['--profiler']);
ok(/_PROFILE\.html$/.test(profHtml) && fs.readFileSync(profHtml, 'latin1').includes('<meta charset="utf-8">\n<script id="pl-prof">'), `export-cli --profiler: ${path.basename(profHtml)} carries the add-on`);

const browser = await launch();
async function open(file) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await ctx.route('**/*', (r) => (/^(file|data|blob):/.test(r.request().url()) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(pathToFileURL(file).href, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__playable && (window.__playable.status === 'ready' || window.__playable.status === 'error'), null, { timeout: 180000, polling: 200 });
  return { ctx, page, errors };
}
try {
  const { ctx, page, errors } = await open(profHtml);
  const status = await page.evaluate(() => window.__playable.status);
  ok(status === 'ready', `the ad with the add-on boots (${status})`);
  // ---------------------------------------------------------------------------------------------- the button and the overlay, before the game starts
  const box = async () => page.evaluate(() => { const r = document.getElementById('pl-prof-btn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; });
  const adState = () => page.evaluate(() => ({ first: window.__playable.events.some((e) => e.type === 'first-interaction'), phase: window.__playable.game.phase, ctas: window.__playable.ctaCount }));
  const panelOn = () => page.evaluate(() => document.getElementById('pl-prof-panel').classList.contains('on'));
  const b0 = await box();
  ok(b0.w >= 40 && b0.h >= 28 && b0.y < 120, `the PROF button is on screen at the top left (${Math.round(b0.x)}, ${Math.round(b0.y)})`);
  await page.mouse.click(b0.x, b0.y);
  ok(await panelOn(), 'a tap on the button opens the overlay');
  await page.mouse.move(b0.x, b0.y); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up();
  const userMarks = () => page.evaluate(() => window.__plProf.report({ frames: false }).markers.filter((m) => m.kind === 'user'));
  const um1 = await userMarks();
  ok(um1.length === 1 && um1[0].data && um1[0].data.via === 'hold' && await panelOn(), `a hold drops a user marker and leaves the overlay open (${JSON.stringify(um1)})`);
  await page.mouse.move(b0.x, b0.y); await page.mouse.down(); await page.mouse.move(b0.x + 40, b0.y + 60, { steps: 6 }); await page.mouse.move(b0.x + 90, b0.y + 120, { steps: 6 }); await page.mouse.up();
  const b1 = await box();
  ok(Math.abs(b1.x - b0.x - 90) < 3 && Math.abs(b1.y - b0.y - 120) < 3 && await panelOn() && (await userMarks()).length === 1, `a drag moves the button (to ${Math.round(b1.x)}, ${Math.round(b1.y)}), no toggle, no marker`);
  const actAt = (act) => page.evaluate((a) => { const r = document.querySelector('#pl-prof-panel [data-act="' + a + '"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, act);
  const mk = await actAt('mark');
  await page.mouse.click(mk.x, mk.y);
  ok((await userMarks()).length === 2, 'the panel\'s mark button drops a second marker');
  const ad0 = await adState();
  ok(!ad0.first && ad0.phase === 'ready' && ad0.ctas === 0, `no press on the profiler reached the ad (${JSON.stringify(ad0)})`);

  await page.mouse.click(195, 500);
  await page.waitForTimeout(SECONDS * 1000);
  const ad1 = await adState();
  ok(ad1.first && ad1.phase !== 'ready', `a tap on the game still starts it (${JSON.stringify(ad1)})`);
  const panelText = await page.evaluate(() => document.getElementById('pl-prof-panel').innerText);
  ok(/\d+(\.\d)? fps/.test(panelText) && /RAM~ \d+\.\d MB/.test(panelText) && /draw \d+ calls/.test(panelText) && /boot \d+ ms: html/.test(panelText), `the overlay shows live figures: ${panelText.replace(/\s+/g, ' ').slice(0, 220)}`);
  const lv = await page.evaluate(() => window.__plProf.live());
  ok(lv && lv.fps > 0 && lv.work > 0 && lv.calls > 0 && lv.mem && lv.mem.total > 0, `__plProf.live(): ${lv && lv.fps} fps, work ${lv && lv.work && lv.work.toFixed(2)} ms, ${lv && lv.calls} calls`);
  await page.screenshot({ path: path.join(OUT, 'overlay.png') });
  const cp = await actAt('copy');
  await page.mouse.click(cp.x, cp.y);
  await page.waitForTimeout(300);
  const copied = await page.evaluate(() => ({ toast: document.getElementById('pl-prof-toast').textContent, ta: document.querySelector('#pl-prof-panel textarea').value.slice(0, 12) }));
  ok(/JSON copied|select the text/.test(copied.toast) && (/JSON copied/.test(copied.toast) || copied.ta.startsWith('{"v":1')), `Copy JSON: ${copied.toast}`);
  const cl = await actAt('close');
  await page.mouse.click(cl.x, cl.y);
  ok(!(await panelOn()), 'the close button hides the overlay');
  await page.evaluate(() => window.__plProf.mark('test end'));
  const rep = await page.evaluate(() => window.__plProf.report());
  const phase = await page.evaluate(() => window.__playable.game.phase);
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(rep, null, 1));
  await ctx.close();

  const miss = rep.self.hooks.missing;
  ok(!miss.some((m) => /^(game\.|sim\.|view\.setLevel|view\.update|gl\.|handle|docUi|window\.__playable|webgl2\.|canvas\.|decodeAudioData|URL\.)/.test(m)), `every hook attached to the generic runtime (missing: ${miss.join(', ') || 'none'})`);
  ok(!errors.length, `no page error (${errors.slice(0, 3).join(' | ')})`);
  ok(phase === 'running' || phase === 'won' || phase === 'lost', `the game still plays (${phase})`);

  // boot
  const B = rep.boot, steps = Object.fromEntries(B.steps.map((s) => [s.id, s.ms]));
  ok(['html', 'sdk', 'paint', 'unpack', 'level', 'init', 'wait', 'frame'].every((k) => Number.isFinite(steps[k])), `every boot step, derived without handle.boot (${B.steps.map((s) => s.id + ' ' + s.ms).join(', ')})`);
  ok(steps.init > 0 && B.firstFrame && B.firstFrame.ms > 0, `init takes time, the first frame (${JSON.stringify(B.firstFrame)})`);
  ok(B.pack.reads.some((x) => x.stage === 'entry') && B.pack.chars > 0, `pack reads: ${B.pack.reads.map((x) => x.stage + ' ' + x.t).join(', ')}`);
  ok(B.init.webglContext > 0 && B.init.setLevel >= 0, `WebGL context ${B.init.webglContext} ms, setLevel ${B.init.setLevel} ms`);
  ok(B.block.maxMs >= 0 && Array.isArray(B.block.top), `main thread blocks in the boot (max ${B.block.maxMs} ms at ${B.block.at})`);
  ok(B.memory.length >= 4, `memory at the boot marks (${B.memory.map((s) => s.tag + ' ' + Math.round(s.total / 1e6) + 'MB').join(', ')})`);

  // frames
  const F = rep.frames;
  ok(F.recorded > 30 && F.fps > 0 && F.interval.n > 20, `frames: ${F.recorded} recorded, ${F.fps} fps, interval p50 ${F.interval.p50} / p95 ${F.interval.p95} ms`);
  ok(F.jank.frames === F.interval.n, `jank ${JSON.stringify(F.jank)}`);
  ok(['sim', 'view', 'render', 'other'].every((k) => F.split[k].n > 0) && F.split.render.avg > 0, `work split: ${['sim', 'view', 'render', 'hud', 'other'].map((k) => k + ' ' + F.split[k].avg).join(', ')} ms avg`);
  ok(F.simStep.n > 0 && F.stepsPerFrame.max >= 1, `sim steps ${F.simStep.n}, p95 ${F.simStep.p95} ms, max ${F.stepsPerFrame.max} per frame`);
  ok(F.draw.calls.avg > 0 && F.draw.triangles.avg > 0, `draw calls ${F.draw.calls.avg} avg / ${F.draw.calls.max} max, triangles ${F.draw.triangles.avg} avg`);
  ok(F.raw && F.raw.t.length === F.kept, 'raw frame columns');

  // memory, render, environment
  const m = rep.memory.now;
  ok(m.heap && m.heap.used > 0 && m.cpuSource === 'heap', `JS heap ${Math.round(m.heap.used / 1e6)} MB (Chromium)`);
  ok(m.gpu.buffers > 0 && m.gpu.drawingBuffer > 0, `GPU estimate: textures ${Math.round(m.gpu.textures / 1e3)} KB, buffers ${Math.round(m.gpu.buffers / 1e3)} KB, drawing buffer ${Math.round(m.gpu.drawingBuffer / 1e6)} MB`);
  ok(m.assets.unzipped > 0 && m.assets.packChars > 0 && m.assets.files > 0, `assets: ${m.assets.files} files, ${m.assets.unzipped} B unzipped, pack text ${m.assets.packChars} chars`);
  ok(m.three && m.three.geometries > 0, `three: ${JSON.stringify(m.three)}`);
  ok(m.total === m.cpu + m.gpu.total && rep.memory.peak.total >= m.total, `estimated RAM ${Math.round(m.total / 1e6)} MB now, peak ${Math.round(rep.memory.peak.total / 1e6)} MB`);
  ok(rep.memory.samples.length >= SECONDS - 2, `a memory sample per second (${rep.memory.samples.length})`);
  ok(rep.render.drawingBuffer && rep.render.drawingBuffer.w > 0 && rep.render.contextLost === 0, `drawing buffer ${JSON.stringify(rep.render.drawingBuffer)}`);
  ok(rep.env.webgl && rep.env.webgl.renderer && rep.env.build.network === 'generic' && rep.env.cores > 0, `env: ${rep.env.webgl && rep.env.webgl.renderer}, ${rep.env.build.network}, ${rep.env.cores} cores`);

  // markers: the runtime's event log (handle.listeners) becomes ad markers
  const names = (k) => rep.markers.filter((x) => x.kind === k).map((x) => x.name);
  ok(['ready', 'start', 'first-interaction'].every((x) => names('ad').includes(x)), `ad markers: ${names('ad').join(', ')}`);
  ok(rep.boot.marks.adReady > 0 && rep.boot.marks.start >= rep.boot.marks.adReady, 'adReady from the ready event, then game.start()');
  ok(names('phase').includes('running') && names('user').includes('test end') && !names('error').length, `phase ${names('phase').join(' > ')}, user marker, no error marker`);
  ok(rep.self.msPerFrame < 0.5, `the add-on's own cost: ${rep.self.msPerFrame} ms per frame, report ${rep.self.reportMs} ms`);
  ok(rep.self.overlay && rep.self.overlay.updates >= SECONDS * 2 && rep.self.overlay.msPerUpdate < 8, `the overlay's own cost: ${JSON.stringify(rep.self.overlay)}`);
  ok(['button', 'overlay open', 'overlay close'].every((x) => names('ui').includes(x)), `ui markers: ${names('ui').join(', ')}`);

  // the same export without the add-on
  const p2 = await open(html);
  const plainState = await p2.page.evaluate(() => ({ prof: typeof window.__plProf, status: window.__playable.status }));
  ok(plainState.prof === 'undefined' && plainState.status === 'ready', `without the add-on: no __plProf, the ad boots (${JSON.stringify(plainState)})`);
  await p2.ctx.close();
} catch (e) {
  console.error(e);
  ok(false, 'the run threw: ' + (e && e.message));
} finally {
  await browser.close();
}
console.log(`${nOk === nAll ? 'PASS' : 'FAIL'} ${nOk}/${nAll} profiler browser checks`);
process.exit(nOk === nAll ? 0 : 1);
