// UI runtime `safe` elements (U3, docs/UI_EDITOR_PLAN.md): a top-level element with safe: true anchors to the safe area (env(safe-area-inset-*), overridden by
// the --su-safe-* CSS variables of a studio frame); without insets, or without `safe`, the layout is the one of before.   node tools/ui_safe_test.mjs
import fs from 'node:fs';
import { bundle, serve } from './serve.mjs';
import { launch, newPage } from './browser.mjs';

fs.mkdirSync('scratch/ui_safe', { recursive: true });
fs.writeFileSync('scratch/ui_safe/entry.js', "import { createUi } from '../../src/shared/ui/runtime.js';\nwindow.createUi = createUi;\n");
await bundle('scratch/ui_safe/entry.js', 'scratch/ui_safe/bundle.js');
fs.writeFileSync('scratch/ui_safe/index.html', '<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="f" style="position:relative;width:400px;height:800px"></div><script src="/scratch/ui_safe/bundle.js"></script>');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const srv = await serve(), browser = await launch(), page = await newPage(browser, 500, 900);
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(srv.url + '/scratch/ui_safe/index.html');
const layout = (vars) => page.evaluate(async (v) => {
  const f = document.getElementById('f'); f.innerHTML = ''; f.style.cssText = 'position:relative;width:400px;height:800px;' + v;
  const doc = { format: 'studio-ui/1', design: { w: 1080, h: 1920 }, screens: { hud: [
    { id: 'safeTl', type: 'image', anchor: 'tl', pivot: [0, 0], x: 0, y: 0, w: 100, h: 100, fill: '#f00', safe: true },
    { id: 'safeBr', type: 'image', anchor: 'br', pivot: [1, 1], x: 0, y: 0, w: 100, h: 100, fill: '#0f0', safe: true },
    { id: 'plainTl', type: 'image', anchor: 'tl', pivot: [0, 0], x: 0, y: 0, w: 100, h: 100, fill: '#00f' },
  ] } };
  const ui = window.createUi({ container: f, doc, bank: null, editable: false });
  await ui.ready; ui.show('hud'); ui.layout();
  const r = (id) => { const b = f.getBoundingClientRect(), q = ui.element(id).node.getBoundingClientRect(); return [Math.round(q.left - b.left), Math.round(q.top - b.top), Math.round(q.right - b.left), Math.round(q.bottom - b.top)]; };
  const out = { safeTl: r('safeTl'), safeBr: r('safeBr'), plainTl: r('plainTl') };
  ui.destroy();
  return out;
}, vars);

let r = await layout('--su-safe-top:50px;--su-safe-right:10px;--su-safe-bottom:30px;--su-safe-left:20px');
ok(r.safeTl[0] === 20 && r.safeTl[1] === 50, `safe tl element starts at the safe corner (${r.safeTl})`);
ok(r.safeBr[2] === 390 && r.safeBr[3] === 770, `safe br element ends at the safe corner (${r.safeBr})`);
ok(r.plainTl[0] === 0 && r.plainTl[1] === 0, `an element without safe ignores the insets (${r.plainTl})`);
r = await layout('');
ok(r.safeTl[0] === 0 && r.safeTl[1] === 0 && r.safeBr[2] === 400 && r.safeBr[3] === 800, `no insets: same layout as before (${r.safeTl} / ${r.safeBr})`);
ok(!errors.length, 'no page errors ' + errors.join(' | '));
await browser.close(); srv.close();
console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
