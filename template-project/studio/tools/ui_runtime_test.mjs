// UI document in the ad runtime (GenericPlayable + GameAdapter.ui, MOCK game): the document screens replace the built-in tap hint / CTA / end card, buttons run
// cta / retry, bars and texts follow GameAdapter.ui.hud, maxRetries hides retry, responsive overrides apply in landscape, settings.backgroundImage shows behind
// a transparent canvas, and a game without `ui` keeps the built-in UI.      node tools/ui_runtime_test.mjs [outPrefix]
import fs from 'node:fs';
import path from 'node:path';
import { bundle, serve } from './serve.mjs';
import { launch, newPage } from './browser.mjs';

const prefix = process.argv[2] || 'scratch/ui_runtime';
fs.mkdirSync('scratch/ui_rt', { recursive: true });
await bundle('tools/test_runtime/entry.js', 'scratch/ui_rt/bundle.js', { sourcemap: false, game: 'src/game-mock/index.js' });   // own output: perf / regress share tools/test_runtime/bundle.js
fs.writeFileSync('scratch/ui_rt/index.html', fs.readFileSync('tools/test_runtime/index.html', 'utf8').replace('/tools/test_runtime/bundle.js', '/scratch/ui_rt/bundle.js'));

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else console.log('FAIL ' + m); };
const srv = await serve();
const browser = await launch();
const errors = [];
const open = async (w, h) => {
  const page = await newPage(browser, w, h);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(srv.url + '/scratch/ui_rt/index.html');
  return page;
};
// GameAdapter.ui of the test: the generic default document + a progress bar bound to sim time, a score text, a landscape override on the CTA
const UI = () => {
  window.__adapter().ui = {
    hud: (snap) => ({ progress: snap ? Math.min(1, snap.time / 6) : 0, score: snap ? snap.score : 0 }),
    sample: { progress: 0.5 },
  };
};
const boot = (page, settings) => page.evaluate(async (s) => { await window.__boot('1.json', s); window.__game.start(); window.__ctas = []; const g = window.__game; g.hooks.onCTA = (src) => window.__ctas.push(src); return true; }, settings);
const vis = (page, sel) => page.evaluate((q) => { const e = document.querySelector(q); if (!e) return false; for (let x = e; x; x = x.parentElement) if (getComputedStyle(x).display === 'none') return false; return true; }, sel);
const rect = (page, sel) => page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);

try {
  // ---- no GameAdapter.ui: the built-in UI, unchanged
  let page = await open(450, 800);
  await boot(page, {});
  ok(await vis(page, '.pl-tap') && await vis(page, '.pl-cta') && !(await page.$('.su-ui')), 'no GameAdapter.ui: built-in tap hint + CTA, no document UI');
  await page.close();

  // ---- GameAdapter.ui with an edited document
  page = await open(450, 800);
  await page.evaluate(UI);
  // settings.uiDoc: its own hud (CTA with a landscape override, a bar, a score text, a `when` element); start / win / lose come from the default document
  const settings = {
    uiDoc: {
      format: 'studio-ui/1',
      screens: {
        hud: [
          { id: 'cta', type: 'button', anchor: 'bc', x: 0, y: -150, w: 560, h: 170, fill: '#ffb200', radius: 40, text: '{texts.cta}', size: 64, color: '#222222', action: 'cta', responsive: { landscape: { x: 300 } } },
          { id: 'bar', type: 'progress', anchor: 'tc', x: 0, y: 200, w: 600, h: 60, frame: 'rgba(0,0,0,0.35)', fill: '#38e58f', bind: 'progress' },
          { id: 'score', type: 'text', anchor: 'tc', x: 0, y: 320, w: 600, h: 80, text: 'S {score|int}', size: 50 },
          { id: 'hidden', type: 'text', anchor: 'tc', x: 0, y: 420, w: 600, h: 80, text: 'never', when: 'nope' },
        ],
      },
    },
    backgroundImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    maxRetries: 1,
    endCardDelay: 0,
  };
  await boot(page, settings);
  await page.waitForTimeout(200);
  ok(!(await vis(page, '.pl-tap')) && !(await vis(page, '.pl-cta')) && await page.$('.pl-ui .pl-cta') !== null, 'built-in tap hint / CTA hidden but kept in the DOM (contract)');
  ok(await vis(page, '.su-el[data-id=cta]') && await vis(page, '.su-el[data-id=tapHint]'), 'document HUD CTA + start screen (from the default) shown');
  ok(await page.evaluate(() => document.querySelector('.su-el[data-id=cta] .su-text').textContent) === 'INSTALL', 'CTA text = {texts.cta}');
  ok(!(await vis(page, '.su-el[data-id=hidden]')), '`when` hides an element whose value is empty');
  ok(/url\(/.test(await page.evaluate(() => document.getElementById('app').style.background)) && await page.evaluate(() => window.__game.gl.getContext().getContextAttributes().alpha), 'backgroundImage behind a transparent canvas');
  const r0 = await rect(page, '.su-el[data-id=cta]');
  ok(Math.abs(r0.x + r0.w / 2 - 225) < 2 && r0.y + r0.h > 650, `CTA bottom-centre in portrait (${Math.round(r0.x)},${Math.round(r0.y)})`);
  await page.click('.su-el[data-id=cta]');
  ok(JSON.stringify(await page.evaluate(() => window.__ctas)) === '["button"]', 'HUD CTA tap -> cta("button")');
  await page.evaluate(() => window.__game.begin());
  await page.waitForTimeout(100);
  ok(!(await vis(page, '.su-el[data-id=tapHint]')), 'start screen hides when the run begins');
  const fill = () => page.evaluate(() => parseFloat(document.querySelector('.su-el[data-id=bar] .su-fill').style.width) || 0);
  const f0 = await fill();
  await page.evaluate(() => { for (let i = 0; i < 150; i++) window.__game.advance(0.02, true); });
  const f1 = await fill();
  ok(f1 > f0 && f1 > 0, `bar follows GameAdapter.ui.hud progress (${f0.toFixed(1)} -> ${f1.toFixed(1)} px)`);
  ok(/^S \d+$/.test(await page.evaluate(() => document.querySelector('.su-el[data-id=score] .su-text').textContent)), 'score text binds {score|int}');
  // mirror(): a clone laid out again for another frame (PlayTest copies, the Recorder's HUD); the live DOM stays as it is
  const mir = await page.evaluate(() => {
    const ui = window.__game.docUi, el = (r, id) => r.querySelector(`.su-el[data-id=${id}]`), num = (v) => parseFloat(v) || 0;
    const tx = (n) => { const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(n.style.transform); return m ? [+m[1], +m[2]] : null; };
    const mk = (w, h) => { const c = ui.root.cloneNode(true); ui.mirror(c, w, h); return c; };
    const live = tx(el(ui.root, 'cta')), same = tx(el(mk(450, 800), 'cta')), wide = mk(800, 450), wc = el(wide, 'cta');
    return { live, same, wideX: tx(wc)[0] + num(wc.style.width) / 2, wideBar: num(el(wide, 'bar').querySelector('.su-fill').style.width), wideBarW: num(el(wide, 'bar').style.width), after: tx(el(ui.root, 'cta')) };
  });
  ok(Math.abs(mir.same[0] - mir.live[0]) < 1 && Math.abs(mir.same[1] - mir.live[1]) < 1, `mirror at the live size gives the live layout (${mir.same.map(Math.round)})`);
  ok(mir.wideX > 400 + 50 && mir.wideBarW > 0, `mirror for a landscape frame applies its responsive layout (CTA centre ${Math.round(mir.wideX)} of 800)`);
  ok(JSON.stringify(mir.after) === JSON.stringify(mir.live), 'the live DOM is untouched by mirror');
  await page.evaluate(() => { window.__game.forceEnd(false); window.__game.advance(0.05, true); });
  await page.waitForTimeout(150);
  ok(await vis(page, '.su-el[data-id=loseTitle]') && !(await vis(page, '.pl-end')), 'lose: the document lose screen, not the built-in end card');
  ok(!(await vis(page, '.su-el[data-id=loseRetry]')), 'maxRetries 1 reached: retry hidden (canRetry)');
  await page.waitForTimeout(800); await s_shot(page, `${prefix}_lose.png`);
  await page.click('.su-el[data-id=loseCta]');
  ok(JSON.stringify(await page.evaluate(() => window.__ctas)) === '["button","endcard"]', 'end screen CTA -> cta("endcard")');
  await page.evaluate(() => window.__game.restart());
  await page.waitForTimeout(100);
  ok(!(await vis(page, '.su-el[data-id=loseTitle]')) && await page.evaluate(() => window.__game.phase) === 'running', 'restart hides the end screen');
  await page.evaluate(() => { window.__game.forceEnd(true); window.__game.advance(0.05, true); });
  await page.waitForTimeout(150);
  ok(await vis(page, '.su-el[data-id=winTitle]'), 'win: the document win screen');
  ok(await page.evaluate(() => document.querySelector('.su-el[data-id=winTitle] .su-text').textContent) === 'YOU WIN', 'win title = {texts.win}');
  await page.close();

  // ---- landscape: the responsive override; retry button runs restart
  page = await open(800, 450);
  await page.evaluate(UI);
  await boot(page, { ...settings, maxRetries: 0 });
  await page.waitForTimeout(150);
  const r1 = await rect(page, '.su-el[data-id=cta]');
  ok(r1.x + r1.w / 2 > 400 + 50, `landscape: responsive.landscape.x moves the CTA right (centre ${Math.round(r1.x + r1.w / 2)})`);
  await page.evaluate(() => { window.__game.begin(); window.__game.forceEnd(false); window.__game.advance(0.05, true); });
  await page.waitForTimeout(150);
  ok(await vis(page, '.su-el[data-id=loseRetry]'), 'maxRetries 0: retry shown');
  await page.click('.su-el[data-id=loseRetry]');
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => window.__game.phase) === 'running' && await page.evaluate(() => window.__game.attempt) === 1, 'retry button -> restart');
  await s_shot(page, `${prefix}_landscape.png`);
  await page.close();
  ok(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`);
} finally { await browser.close(); srv.close(); }

async function s_shot(page, p) { fs.mkdirSync(path.dirname(path.resolve(p)), { recursive: true }); await page.screenshot({ path: p }); }
console.log(`ui_runtime_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
