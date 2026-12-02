// test_all: timeout=30
// Docking layout, the pure part (node, no browser): the model (src/app/shell/layout/model.mjs: placement, tabs, floats, maximise, reconcile with the
// registered panels, sizes), the presets (default dock of a panel, the start layout by window height) and the UI mode rule (core/uimode.js shownInMode).
//   node tools/tests/layout_test.mjs
import * as M from '../../src/app/shell/layout/model.mjs';
import { presetLayout, dockOf, groupOf, isExpertPanel, GROUPS, PRESET } from '../../src/app/shell/layout/presets.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };

// ---- presets: where a panel starts
ok(dockOf('a', { slot: 'inspector' }) === 'right' && dockOf('a', { slot: 'dock' }) === 'bottom' && dockOf('a', {}) === 'bottom', 'dockOf: inspector -> right, dock -> bottom (default bottom)');
ok(dockOf('a', { slot: 'dock', defaultDock: 'left' }) === 'left' && dockOf('a', { slot: 'inspector', defaultDock: 'float' }) === 'float', 'dockOf: a registered defaultDock wins over the slot');
ok(groupOf('a', { group: 'tools' }) === 'tools' && groupOf('a', {}) === 'other' && GROUPS.includes('other') && GROUPS.includes('publish'), 'groupOf: the registered group, else "other"');
ok(isExpertPanel('a', { expert: true }) === true && isExpertPanel('a', { expert: false }) === false && isExpertPanel('a', {}) === false && isExpertPanel('a', undefined) === false, 'isExpertPanel: only an explicit expert: true');
const small = presetLayout([], { h: 700 }), big = presetLayout([], { h: 900 });
ok(!small.zones.bottom.open && big.zones.bottom.open && big.zones.right.open && !big.zones.left.open && !big.zones.top.open, 'preset: the bottom band starts open in a window of 760 px or more, the right column open, the sides shut');
ok(big.zones.bottom.size === 270 && small.zones.bottom.size === 210 && presetLayout([], { h: 1400 }).zones.bottom.size === 292, 'preset: the band is 30 % of the window height, between 200 and 292 px');
ok(PRESET.id === big.ws && big.v === M.LAYOUT_VERSION, 'preset: it carries the layout id and version');

// ---- model
const ids = ['insp', 'dockp', 'sidep', 'xp'];
const defs = [{ id: 'insp', defaultDock: 'right' }, { id: 'dockp', defaultDock: 'bottom' }, { id: 'sidep', defaultDock: 'left' }, { id: 'xp', defaultDock: 'bottom' }];
let s = M.reconcile(M.emptyLayout(), defs);
ok(M.locate(s, 'insp').zone === 'right' && M.locate(s, 'dockp').zone === 'bottom' && M.locate(s, 'sidep').zone === 'left', 'new panels start at their default dock');
ok(s.zones.bottom.tabs.join() === 'dockp,xp' && s.zones.right.open && s.zones.bottom.open, 'reconcile: tabs in registration order, a zone with a panel opens');
const input = JSON.stringify(s);
M.placeTab(s, 'xp', 'right');
ok(JSON.stringify(s) === input, 'every model function returns a new state: the input is never mutated');
s = M.placeTab(s, 'xp', 'bottom', 0);
ok(s.zones.bottom.tabs[0] === 'xp' && s.zones.bottom.tabs[1] === 'dockp', 'a tab moved inside its own strip lands at the slot');
s = M.placeTab(s, 'dockp', 'right', null);
ok(M.locate(s, 'dockp').zone === 'right' && !s.zones.bottom.tabs.includes('dockp') && s.zones.right.active === 'dockp' && s.zones.right.open, 'a tab dragged to another zone is appended, becomes active and the zone opens');
s = M.floatPanel(s, 'xp', { x: 100, y: 100, w: 400, h: 300 });
ok(M.locate(s, 'xp').float === true && M.isVisible(s, 'xp') && !s.zones.bottom.tabs.includes('xp'), 'floating a panel keeps it visible and takes it out of its zone');
const z0 = s.floats.find((f) => f.id === 'xp').z;
s = M.moveFloat(s, 'xp', { x: 300, y: 200, w: 500 });
const f = s.floats.find((x) => x.id === 'xp');
ok(f.x === 300 && f.y === 200 && f.w === 500 && f.z > z0, 'a float moves / resizes and is raised');
s = M.setMax(s, 'xp');
ok(s.max === 'xp' && M.setMax(s, 'nope').max === null && M.setMax(s, null).max === null, 'maximise: a known panel, a missing one or null (restore)');
s = M.closePanel(s, 'xp');
ok(M.locate(s, 'xp') === null && !M.isVisible(s, 'xp') && s.max === null, 'a closed panel is nowhere, and no longer maximised');
const again = M.reconcile(s, defs);
ok(M.locate(again, 'xp') === null, 'a closed panel stays closed after reconcile (seen)');
s = M.reveal(again, 'xp', { defaultDock: 'bottom' });
ok(M.isVisible(s, 'xp') && s.zones.bottom.tabs.includes('xp') && s.zones.bottom.active === 'xp', 'reveal reopens a closed panel at its default dock and makes it current');
s = M.reconcile(s, [...defs, { id: 'late', defaultDock: 'right' }]);
ok(M.locate(s, 'late').zone === 'right', 'a panel registered later is placed at its default dock');
const gone = M.reconcile(s, defs.slice(1));
ok(M.locate(gone, 'insp') === null && M.locate(gone, 'late') === null, 'a vanished panel is removed from the layout');
ok(!gone.seen.includes('insp'), 'a vanished panel is forgotten (seen), so it is placed again when it comes back');
const shut = M.setZone(s, 'bottom', { open: false });
ok(!M.isVisible(shut, 'xp') && shut.zones.bottom.tabs.includes('xp'), 'a shut zone keeps its tabs');
const quiet = M.reconcile(M.emptyLayout(), [{ id: 'q1', defaultDock: 'bottom' }, { id: 'q2', defaultDock: 'bottom', quiet: true }]);
ok(quiet.zones.bottom.active === 'q1' && quiet.zones.bottom.tabs.join() === 'q1,q2', 'a quiet panel joins its zone without taking the active tab');
const rev = M.reveal(M.emptyLayout(), 'fl', { defaultDock: 'float' });
ok(rev.floats.length === 1 && rev.floats[0].id === 'fl', 'reveal of a panel whose default dock is "float" opens a floating window');
const fl2 = M.floatPanel(M.floatPanel(M.emptyLayout(), 'a', null), 'b', null);
ok(fl2.floats[0].x !== fl2.floats[1].x || fl2.floats[0].y !== fl2.floats[1].y, 'floats without a rect are cascaded');

// ---- sizes and clamping
ok(M.zoneSize('bottom', 10000, { w: 1440, h: 810 }) === 510 && M.zoneSize('left', 120, { w: 1440, h: 810 }) === 200 && M.zoneSize('right', 5000, { w: 1000, h: 800 }) === 500, 'zone sizes are clamped to the window (the viewport keeps room)');
ok(M.zoneSize('left', '40%', { w: 1000, h: 800 }) === 400 && M.zoneSize('bottom', '25%', { w: 1000, h: 800 }) === 200, 'a percentage size follows the window');
const sz = M.setZone(M.reconcile(M.emptyLayout(), [{ id: 'a', defaultDock: 'left' }, { id: 'b', defaultDock: 'left' }]), 'left', { size: 500 });
ok(M.sizeOf(sz.zones.left) === 500 && M.sizeOf(M.setZone(sz, 'left', { size: 640, tab: 'b' }).zones.left, 'b') === 640, 'setZone: a zone size, and a size for one tab when it has its own');
const fr = M.clampFloat({ x: 5000, y: -40, w: 9000, h: 50, min: false }, { w: 1000, h: 700, top: 48 });
ok(fr.x >= 0 && fr.x + fr.w <= 1000 && fr.y >= 48 && fr.w >= 200 && fr.h >= 120, 'clampFloat: a float stays fully on screen under the top bar');
ok(M.clampFloat({ x: 10, y: 900, w: 300, h: 200, min: true }, { w: 1000, h: 700, top: 48 }).y <= 700 - 36, 'clampFloat: a collapsed float only needs its header');

console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
