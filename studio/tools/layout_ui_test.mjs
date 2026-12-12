// test_all: timeout=240 browser
// Docking shell and UI mode in the real studio (docs/LAYOUT.md), headless Chromium, mock game, all modules: the start layout (an empty column is not drawn),
// panels registered by a test land at their default dock, the UI mode "Cơ bản" hides what is `expert` (tab, Window menu, palette, top-bar item) without
// touching the layout and "Chuyên gia" brings it back in the same place, a tab dragged to another zone (drop overlay), floated, moved, maximised (Esc),
// docked back, the old editor.setUi({ dockOpen, dockTab }) API, Ctrl+J, the layout kept over a reload, reset, English labels, no console errors.
//   node tools/layout_ui_test.mjs [outDir=scratch/logs/layout_ui]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openStudio } from './studio_test.mjs';

const out = process.argv[2] || 'scratch/logs/layout_ui';
fs.mkdirSync(path.dirname(out), { recursive: true });
const FILE = 'scratch/dev_mock_layout.html';
execFileSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', FILE, '--game', 'src/game-mock/index.js'], { stdio: 'inherit' });

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else { console.log('FAIL ' + m); process.exitCode = 1; } };
const s = await openStudio({ file: FILE, w: 1440, h: 810, lang: 'vi', level: '1', uimode: 'basic' });
const { page } = s;
const LY = () => s.ev(() => { const l = window.__layout.get(); const o = { floats: l.floats.map((f) => ({ ...f })), max: l.max }; for (const z of ['left', 'right', 'bottom', 'top']) o[z] = { open: l.zones[z].open, tabs: [...l.zones[z].tabs], active: l.zones[z].active, size: l.zones[z].size }; return o; });
const count = (sel) => page.locator(sel).count();
const center = (sel) => page.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
const drag = async (from, to, steps = 14) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
  return { up: async () => { await page.mouse.up(); await s.settle(260); } };
};
const tabsShown = () => s.ev(() => [...document.querySelectorAll('.dz .dock-head [data-tab]')].map((b) => b.getAttribute('data-tab')));
const reg = (def) => s.ev((d) => { const r = __studio.registry; r._put(r.panels, 'panels', { order: 100, component: () => 'body of ' + d.id, ...d }); }, def);

try {
  await s.settle(900);
  ok(await s.ev(() => __layout.get().zones.right.tabs.join()) === 'properties,videoeditor,recorder,ctatrack,mock-feel', 'the right column at start holds Properties, Video and Recorder (VE role: hidden for PLA), CTA & Tracking and the mock schema panel');
  await s.ev(() => { __studio.registry.remove('panels', 'properties'); __studio.registry.remove('panels', 'videoeditor'); __studio.registry.remove('panels', 'recorder'); });   // the rest of this suite is about the shell: start from the empty right column
  await s.settle(400);
  // ---- 1. the start layout
  let l = await LY();
  ok(l.bottom.tabs.join() === 'publish,assets,modellab,autotest,optimize' && l.bottom.active === 'publish' && l.bottom.open && l.right.open && l.right.tabs.join() === 'ctatrack,mock-feel', `start: Publish, Assets, Model, Auto Test and Optimize are the bottom band (Publish current), the right column holds only the CTA & Tracking panel once Properties is unregistered (${JSON.stringify(l.bottom)})`);
  ok(await count('[data-zone-el="right"]:visible') === 1 && await count('[data-zone-el="left"]:visible') === 0, 'start: an empty column is not drawn (no blank left column), the right one has its panel');
  ok(await count('[data-testid=role][data-role=ua]') === 1 && await count('[data-role-opt]') === 3 && await s.ev(() => document.querySelector('.app').dataset.uimode === 'basic'), 'top bar: the role switch (VE / UA / Dev), here UA = Cơ bản');
  ok(await count('button[data-tip], .topbar .iconbtn') >= 1 && await s.ev(() => !!document.querySelector('.topbar [data-tip]')), 'top bar: the Window button');
  ok(await s.ev(() => ({ o: __studio.ui.dockOpen, t: __studio.ui.dockTab })).then((u) => u.o === true && ['publish', 'assets', 'ctatrack', 'mock-feel'].includes(u.t)), 'editor.ui mirrors the bottom band (dockOpen / dockTab)');
  await s.shot(`${out}_1_start.png`);

  // ---- 2. panels registered later land at their default dock
  await reg({ id: 'tp.a', slot: 'inspector', title: 'tp.a', icon: 'sliders', group: 'tools' });
  await reg({ id: 'tp.b', slot: 'dock', title: 'tp.b', icon: 'chart', expert: true, group: 'tools' });
  await reg({ id: 'tp.c', slot: 'dock', title: 'tp.c', icon: 'cube', defaultDock: 'left', group: 'design' });
  await s.settle(500);
  l = await LY();
  ok(l.right.tabs.join() === 'ctatrack,mock-feel,tp.a' && l.right.open && l.left.tabs.filter((x) => x !== 'playtest').join() === 'tp.c' && l.left.open, 'registered: an inspector panel goes right, defaultDock left goes left');
  ok(l.bottom.tabs.join() === 'publish,assets,modellab,autotest,optimize,tp.b', 'registered: a dock panel joins the bottom band after Publish, Assets, Model, Auto Test and Optimize');
  ok(await count('[data-zone-el="right"]:visible') === 1 && await count('[data-zone-el="left"]:visible') === 1, 'registered: the right and the left columns appear');
  ok(await s.ev(() => document.querySelector('[data-zone-el="right"] .panel-host').textContent) === 'body of tp.a', 'registered: the panel component is rendered in its zone');

  // ---- 3. UI mode: Cơ bản hides expert, Chuyên gia brings it back in place
  const before = await LY();
  let shown = await tabsShown();
  ok(!shown.includes('tp.b') && shown.includes('publish') && shown.includes('tp.a') && shown.includes('tp.c'), `basic: the expert tab is not shown (${shown.join(', ')})`);
  ok(JSON.stringify(await LY()) === JSON.stringify(before) && before.bottom.tabs.includes('tp.b'), 'basic: the layout state still holds the expert panel (it keeps its place)');
  const tbCount = () => s.ev(() => document.querySelectorAll('.topbar button').length);
  const tbBasic = await tbCount();
  ok(await s.ev(() => !!__studio.registry.topbar.get('modellab') && JSON.stringify(__studio.registry.topbar.get('modellab').roles) === '["dev"]'), 'the Model Lab top-bar item is for the Dev role');
  await page.click('.topbar .iconbtn[data-tip^="Cửa sổ"]'); await s.settle(200);
  const menu = await s.ev(() => [...document.querySelectorAll('.menu button.mi')].map((b) => b.textContent.trim()));
  ok(menu.includes('tp.a') && menu.includes('tp.c') && menu.includes('Xuất bản playable ad') === false && !menu.includes('tp.b'), `basic: the Window menu lists no expert panel (${menu.join(' | ')})`);
  ok(await s.ev(() => [...document.querySelectorAll('.menu .mh, .menu .header, .menu > div')].map((e) => e.textContent).join('|')).then((x) => /Công cụ/.test(x) && /Thiết kế/.test(x)), 'Window menu: grouped by function (Thiết kế, Công cụ, Xuất bản)');
  await page.keyboard.press('Escape'); await s.settle(150);
  ok(await s.ev(() => { const c = __studio.registry.commands.get('layout.panel.tp.b'); return !!c && c.when && !c.when(__studio); }), 'basic: the palette offers no "show panel" command for it');
  await s.ev(() => __layout.reveal('tp.b')); await s.settle(300);
  ok((await tabsShown()).includes('tp.b'), 'basic: a panel revealed on purpose shows until it is closed');
  await s.ev(() => __layout.close('tp.b')); await s.settle(200);
  ok(!(await tabsShown()).includes('tp.b'), 'basic: closing it hides it again');
  await s.ev(() => __layout.reveal('tp.b')); await s.settle(200);                          // back into the layout for the expert round trip
  await s.ev(() => __layout.close('tp.b')); await s.ev(() => { const r = __studio.registry; r.remove('panels', 'tp.b'); });
  await reg({ id: 'tp.b', slot: 'dock', title: 'tp.b', icon: 'chart', expert: true, group: 'tools' });
  await s.settle(300);
  await page.click('[data-role-opt="dev"]'); await s.settle(400);
  shown = await tabsShown();
  ok(shown.includes('tp.b') && shown.includes('publish'), `expert: the expert tab is shown (${shown.join(', ')})`);
  ok(await tbCount() === tbBasic + 2, `top bar: Cơ bản hides the PLA-only items (Record, Model Lab), PLA shows them (${tbBasic} -> ${await tbCount()} buttons)`);
  await page.click('[data-role-opt="ua"]'); await s.settle(300);

  // ---- 3b. roles: an entry with `roles` follows the role, not the mode; what a role hides keeps its place in the layout
  await reg({ id: 'tp.r', slot: 'dock', title: 'tp.r', icon: 'cube', roles: ['ve'], group: 'tools' });
  await reg({ id: 'tp.u', slot: 'dock', title: 'tp.u', icon: 'cube', roles: ['ua', 'dev'], expert: true, group: 'tools' });
  await s.settle(300);
  let ts = await tabsShown();
  ok(!ts.includes('tp.r') && ts.includes('tp.u') && ts.includes('publish') && !ts.includes('tp.b'), `UA: the VE-only panel is hidden; the ua+dev panel is shown although it is marked expert too (roles win) (${ts.join(', ')})`);
  await s.ev(() => __layout.reveal('tp.r')); await s.settle(200);
  ok(!(await tabsShown()).includes('tp.r') && !(await s.ev(() => __layout.visible('tp.r'))), 'UA: revealing a VE-only panel does not show it (a role is an audience, there is no reveal exception)');
  ok(await s.ev(() => { const c = __studio.registry.commands.get('layout.panel.tp.r'); return !!c && c.when && !c.when(__studio); }), 'UA: the palette offers no "show panel" command for it');
  ok(await count('[data-pb=topbar-export]') === 1 && await count('[data-ml=topbar]') === 0, 'UA: the Export button is in the top bar, the Model Lab button is not');
  await s.ev(() => { window.__um = 0; __studio.on('uimode', () => { window.__um++; }); });
  await page.click('[data-role-opt="ve"]'); await s.settle(400);
  ts = await tabsShown();
  ok(ts.includes('tp.r') && !ts.includes('tp.u') && !ts.includes('publish') && ts.includes('tp.b'), `VE: the VE panel shows; the ua+dev panels (publish, tp.u) do not; the expert-only panel does (${ts.join(', ')})`);
  const lv = await LY();
  ok(lv.bottom.tabs.includes('publish') && lv.bottom.tabs.includes('tp.u') && lv.bottom.tabs.includes('tp.r'), 'VE: the layout state still holds the panels the role hides (they keep their place)');
  ok(await count('[data-pb=topbar-export]') === 0 && await count('[data-ml=topbar]') === 0 && await s.ev(() => document.querySelector('.app').dataset.uimode === 'expert' && document.documentElement.dataset.role === 've'), 'VE: no Export and no Model Lab button; the mode is expert; <html data-role> is ve');
  ok(await s.ev(() => { const c = __studio.registry.commands.get('publish.open'); return !!c && JSON.stringify(c.roles) === '["ua","dev"]'; }), 'the Publish commands are registered for ua + dev');
  await page.click('[data-role-opt="dev"]'); await s.settle(400);
  ts = await tabsShown();
  ok(ts.includes('tp.u') && ts.includes('publish') && !ts.includes('tp.r') && await count('[data-pb=topbar-export]') === 1 && await count('[data-ml=topbar]') === 1, `Dev: Publish, the ua+dev panel, Export and Model Lab show; the VE panel does not (${ts.join(', ')})`);
  ok(await s.ev(() => window.__um) === 2, 'the uimode event fires on every role change, even VE <-> Dev where the mode stays expert');
  await s.ev(() => __studio.run('role.pick')); await s.settle(300);
  ok(await count('[data-testid=role-picker] [data-role-pick]') === 3, 'the role.pick command opens the picker with the three roles');
  await page.click('[data-role-pick="ve"]'); await s.settle(300);
  ok(await count('[data-testid=role-picker]') === 0 && await s.ev(() => localStorage.getItem('zombie_hunter.role.v1')) === 've' && await count('[data-testid=role][data-role=ve]') === 1, 'choosing in the picker sets and stores the role, and the dialog closes');
  await page.click('[data-role-opt="ua"]'); await s.settle(300);
  await s.ev(() => { const r = __studio.registry; r.remove('panels', 'tp.r'); r.remove('panels', 'tp.u'); }); await s.settle(300);

  // ---- 4. drag a tab to another zone (mouse events, drop overlay)
  await page.click('[data-role-opt="dev"]'); await s.settle(300);
  const tabA = await center('[data-zone-el="right"] [data-tab="tp.a"]');
  const bodyB = await center('[data-zone-el="bottom"] .dock-body');
  const d1 = await drag(tabA, bodyB);
  const during = await s.ev(() => ({ edges: document.querySelectorAll('.drop-layer .dz-edge').length, hi: !!document.querySelector('.dz-hi'), ghost: document.querySelector('.dz-ghost')?.textContent || '' }));
  ok(during.edges === 4 && during.hi && /Dải dưới/.test(during.ghost), `drag: the overlay shows the four edges, a highlight and the target (${during.ghost})`);
  await d1.up();
  l = await LY();
  ok(l.bottom.tabs.includes('tp.a') && !l.right.tabs.includes('tp.a') && l.bottom.active === 'tp.a', 'drag: the tab moved from the right column to the bottom band and is current');
  ok(await count('[data-zone-el="right"]:visible') === 1 && l.right.tabs.join() === 'ctatrack,mock-feel', 'drag: the right column keeps CTA & Tracking and the mock schema panel only');
  ok(await count('.drop-layer .dz-edge') === 0, 'drag: the overlay is gone after the drop');
  // a drop on an edge strip opens a closed zone: the top band
  const tabC = await center('[data-zone-el="bottom"] [data-tab="tp.a"]');
  const topEdge = await s.ev(() => { const c = document.querySelector('.area.centre').getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + 12 }; });
  const d2 = await drag(tabC, topEdge); await d2.up();
  l = await LY();
  ok(l.top.tabs.includes('tp.a') && l.top.open, 'drag: dropped on the top edge strip, the top band opens with the panel');
  await s.shot(`${out}_2_dragged.png`);

  // ---- 5. float, move, maximise (Esc), dock back
  const tabF = await center('[data-zone-el="top"] [data-tab="tp.a"]');
  const view = await center('.area.view');
  const d3 = await drag(tabF, { x: view.x - 80, y: view.y }); await d3.up();
  l = await LY();
  ok(l.floats.some((f) => f.id === 'tp.a') && !l.top.tabs.includes('tp.a'), 'float: dropped in open space, the panel becomes a floating window');
  ok(await count('.fw[data-float="tp.a"]') === 1 && (await s.ev(() => document.querySelector('.fw[data-float="tp.a"] .panel-host').textContent)) === 'body of tp.a', 'float: the window is on screen with its panel');
  const fw0 = l.floats.find((f) => f.id === 'tp.a');
  const head = await center('.fw[data-float="tp.a"] .fw-head');
  const d4 = await drag(head, { x: head.x + 90, y: head.y - 30 }); await d4.up();
  const fw1 = (await LY()).floats.find((f) => f.id === 'tp.a');
  ok(Math.abs(fw1.x - fw0.x - 90) <= 3 && Math.abs(fw1.y - fw0.y + 30) <= 3, `float: the window follows the pointer (${fw0.x},${fw0.y} -> ${fw1.x},${fw1.y})`);
  await s.ev(() => __layout.maximise('tp.a')); await s.settle(300);
  ok(await count('.max-layer[data-max="tp.a"]') === 1, 'maximise: the panel covers the work area');
  await page.keyboard.press('Escape'); await s.settle(250);
  ok(await count('.max-layer') === 0 && (await LY()).max === null, 'maximise: Esc restores');
  const zBefore = (await LY()).floats.find((f) => f.id === 'tp.a').z;
  await s.ev(() => __layout.moveFloat('tp.a', {})); await s.settle(200);
  ok((await LY()).floats.find((f) => f.id === 'tp.a').z > zBefore, 'float: moveFloat raises the window');
  await s.ev(() => __layout.dock('tp.a', 'right')); await s.settle(300);
  l = await LY();
  ok(l.right.tabs.includes('tp.a') && !l.floats.some((f) => f.id === 'tp.a') && l.right.open, 'dock: back into the right column');

  // ---- 6. the old API and the shortcut
  await s.ev(() => __studio.setUi({ dockTab: 'publish' })); await s.settle(250);
  ok((await LY()).bottom.active === 'publish', 'compat: setUi({ dockTab }) reveals the panel');
  await s.ev(() => __studio.setUi({ dockOpen: false })); await s.settle(250);
  ok(!(await LY()).bottom.open && await s.ev(() => __studio.ui.dockOpen) === false, 'compat: setUi({ dockOpen: false }) shuts the bottom band');
  await page.keyboard.press('Control+j'); await s.settle(250);
  ok((await LY()).bottom.open, 'Ctrl+J opens the bottom band again');
  await s.ev(() => __studio.setUi({ inspectorOpen: false })); await s.settle(200);
  ok(await count('[data-zone-el="right"]:visible') === 0, 'compat: setUi({ inspectorOpen: false }) hides the right column');
  await s.ev(() => __studio.setUi({ inspectorOpen: true })); await s.settle(200);

  // ---- 7. resize with the splitter, kept over a reload, reset
  const sp = await center('[data-zone-el="bottom"] .splitter');
  const h0 = await s.ev(() => Math.round(document.querySelector('[data-zone-el="bottom"]').getBoundingClientRect().height));
  const d5 = await drag(sp, { x: sp.x, y: sp.y - 80 }); await d5.up();
  const h1 = await s.ev(() => Math.round(document.querySelector('[data-zone-el="bottom"]').getBoundingClientRect().height));
  ok(h1 > h0 + 60, `splitter: the bottom band grows with the pointer (${h0} -> ${h1} px)`);
  await s.ev(() => __layout.dock('publish', 'right')); await s.settle(700);                    // the save is debounced 300 ms
  await page.reload(); await page.waitForFunction(() => window.__studio && window.__studio.ready, null, { timeout: 60000 }); await s.settle(800);
  l = await LY();
  ok(l.right.tabs.includes('publish') && !l.bottom.tabs.includes('publish') && l.bottom.size === h1, `reload: the layout is restored (Publish in the right column, band ${l.bottom.size} px)`);
  await page.click('.topbar .iconbtn[data-tip^="Cửa sổ"]'); await s.settle(200);
  await page.click('.menu button.mi:has-text("Đặt lại bố cục")'); await s.settle(400);
  l = await LY();
  ok(l.bottom.tabs.includes('publish') && !l.right.tabs.includes('publish'), 'reset: "Đặt lại bố cục" puts Publish back in the bottom band');

  // ---- 8. English labels, no raw keys, no errors
  await page.click('.topbar .seg button:has-text("EN")'); await s.settle(400);
  await page.click('.topbar .iconbtn[data-tip^="Window"]'); await s.settle(200);
  const menuEn = await s.ev(() => document.querySelector('.menu')?.innerText || '');
  ok(/window/i.test(menuEn) && /Reset layout/.test(menuEn) && !/layout\.[a-z]/.test(menuEn), 'English: the Window menu is translated, no raw key');
  await page.keyboard.press('Escape');
  ok(await s.ev(() => document.querySelector('[data-testid=role]').innerText).then((x) => /VE/.test(x) && /UA/.test(x) && /PLA/.test(x)), 'English: the role switch reads VE / UA / PLA');
  ok(s.errors.length === 0, 'no console errors' + (s.errors.length ? ': ' + s.errors.slice(0, 3).join(' | ') : ''));
} finally { await s.close(); }
console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} layout ui checks`);
process.exit(n === all ? 0 : 1);
