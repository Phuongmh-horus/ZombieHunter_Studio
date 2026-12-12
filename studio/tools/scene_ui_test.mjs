// Scene Editor module in the studio (mock game build: adapter.scene + camera + renderer mode 'scene'): modes, one WebGL context while a scene mode shows, selection (click, box, hierarchy),
// move / rotate / scale gizmo and body drag (ONE undo step each), 2D planes, navigation, shading, game gizmos, the hierarchy panel, camera link, key conflicts with the Core commands,
// palette drop, the PlayTest button, and the module hiding itself when the adapter has no `scene`.
//   node tools/scene_ui_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/logs/scene_ui';
fs.mkdirSync('scratch/logs', { recursive: true });
const build = (file, game) => {
  const b = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', file, ...(game ? ['--game', game] : [])], { encoding: 'utf8' });
  if (b.status !== 0) { console.log(`FAIL build of ${file}\n${b.stdout || ''}${b.stderr || ''}`); process.exit(1); }
};
build('scratch/dev_mock_scene.html', 'src/game-mock/index.js');
build('scratch/dev_starter_scene.html', 'tools/fixtures/mock-noscene/index.js');   // a game without `scene` (the real game has one now)

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else { console.log('FAIL ' + m); process.exitCode = 1; } };
const near = (a, b, e = 0.02) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e);

// ---------------------------------------------------------------------------------------------------------------- 0. no `scene` in the adapter: the module hides
{
  const s = await openStudio({ file: 'scratch/dev_starter_scene.html', w: 1440, h: 900, lang: 'en', level: '1', init: () => localStorage.setItem('zombie_hunter.scene.v1', JSON.stringify({ mode: '3d' })) });
  await s.settle(900);
  ok(await s.ev(() => !__studio.adapter.scene) && await s.page.locator('[data-sc=mode-hud]').count() === 0 && await s.page.locator('canvas.sc-gl').count() === 0, 'adapter without `scene`: no mode switch, no scene canvas (even with mode 3d stored)');
  ok(await s.ev(() => ['scene.mode.3d', 'scene.tool.move', 'scene.align', 'scene.link'].every((id) => !__studio.registry.commands.get(id).when(__studio))), 'adapter without `scene`: every scene command is off');
  await s.page.keyboard.press('w'); await s.page.keyboard.press('f'); await s.settle(200);
  ok(await s.ev(() => __studio.service('scene').viewAsGameCamera() === null && typeof __studio.service('scene').alignGameCamera === 'function'), 'the service exists without the seam and answers null');
  ok(s.errors.length === 0, `adapter without \`scene\`: no console errors (${s.errors.slice(0, 2)})`);
  await s.close();
}

const s = await openStudio({ file: 'scratch/dev_mock_scene.html', w: 1440, h: 900, lang: 'en', level: '1' });
const { page } = s;
const U = () => s.ev(() => __studio.history.undoStack.length);
const ENT = () => s.ev(() => __studio.adapter.scene.entries(__studio.level));
const ent = async (key) => (await ENT()).find((e) => `${e.kind}:${e.id}` === key);
const SEL = () => s.ev(() => __studio.selectedItems().map((i) => `${i.kind}:${i.id}`).sort().join());
const st = () => s.ev(() => ({ ...__studio.service('scene').state }));
const set = (p) => s.ev((x) => __studio.service('scene').set(x), p);
const canvasN = () => page.locator('canvas.sc-gl').count();
const at = (key) => s.ev((k) => { const v = __studio.service('scene').view(), [kind, id] = k.split(':'), p = v.entryScreen({ kind, id: +id }), r = v.cv.getBoundingClientRect(); return [r.left + p[0], r.top + p[1]]; }, key);
const view = (fn, a) => s.ev(new Function('a', `const v = __studio.service('scene').view(); return (${fn.toString()})(v, a);`), a);
const click = async (key, o = {}) => { const [x, y] = await at(key); for (const m of o.modifiers || []) await page.keyboard.down(m); await page.mouse.click(x, y); for (const m of o.modifiers || []) await page.keyboard.up(m); await s.settle(150); };
const only = async (key) => { await s.ev(() => __studio.select({ kind: 'none' })); await s.settle(100); await click(key); };   // a gizmo of an earlier selection could take the press
const cam = () => s.ev(() => __studio.service('scene').viewAsGameCamera());
const undo = async () => { await s.ev(() => __studio.undo()); await s.settle(150); };

try {
  await s.settle(900);
  // ---- 1. flat: the switch is there, no WebGL context of the scene
  ok(await page.locator('[data-sc=mode-hud] [data-sc=mode-switch]').count() === 1 && await canvasN() === 0, 'flat mode: the mode switch HUD is shown and no scene canvas exists (one WebGL context only)');
  ok(await s.ev(() => ['scene.mode.2d', 'scene.mode.3d'].every((id) => __studio.registry.commands.get(id).when(__studio)) && !__studio.registry.commands.get('scene.tool.move').when(__studio)), 'flat mode: switching commands are on, tool commands are off');
  ok(await s.ev(() => __studio.registry.commands.get('scene.tool.move').roles.join() === 've,dev' && __studio.registry.hud.get('scene').owner === 'scene'), 'roles ve,dev; registered by the module `scene`');

  // ---- 2. 3D
  await page.locator('[data-sc=mode-hud] button', { hasText: '3D' }).click(); await s.settle(1200);
  ok(await canvasN() === 1 && (await st()).mode === '3d', '3D: one scene canvas');
  ok(await s.ev(() => JSON.parse(localStorage.getItem('zombie_hunter.scene.v1')).mode) === '3d', 'the mode is saved under zombie_hunter.scene.v1');
  ok(await page.locator('[data-sc-h]').count() === 5 && (await page.locator('[data-sc=hierarchy] .sc-h-gh b').allInnerTexts()).join().toLowerCase() === 'props,walls', 'the Hierarchy lists the five entries in two groups');
  ok(await view((v) => [v.entries.length, v.objs.size, v.gr ? 1 : 0].join()) === '5,5,1', 'the scene renderer (mode scene) built one root object per entry, tagged userData.sceneKey');
  ok(await s.ev(() => __mockRenderer.modes.includes('scene') && __mockRenderer.scene === 1), 'createRenderer was called with mode "scene" once');
  await s.shot(`${prefix}_3d.png`);

  // ---- 3. selection: click, ctrl, empty click, box
  await click('prop:1');
  ok(await SEL() === 'prop:1', 'click selects the entry under the pointer');
  await click('prop:0', { modifiers: ['Shift'] });
  ok(await SEL() === 'prop:0,prop:1', `shift-click adds to the selection (${await SEL()})`);
  await s.ev(() => __studio.select({ kind: 'none' })); await s.settle(150);
  await click('prop:1'); await click('prop:0', { modifiers: ['Control'] });
  ok(await SEL() === 'prop:0,prop:1', `ctrl-click toggles an entry on (${await SEL()})`);
  await s.ev(() => __studio.select({ kind: 'none' })); await s.settle(150);
  await set({ mode: '2d', plane: 'top' }); await s.settle(600);
  const pts = await Promise.all(['prop:0', 'prop:1', 'prop:2', 'prop:3'].map(at));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs) - 45, y0 = Math.min(...ys) - 45, x1 = Math.max(...xs) + 45, y1 = Math.max(...ys) + 45;
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up(); await s.settle(200);
  ok(await SEL() === 'prop:0,prop:1,prop:2,prop:3', `box select picks the four props, not the wall (${await SEL()})`);
  await page.mouse.click(x0, y0); await s.settle(150);
  ok(await SEL() === '', 'a click on empty space clears the selection');

  // ---- 4. 2D planes
  const planeOf = () => view((v) => { v._applyCamera(); const d = v.cam.getWorldDirection(v.cam.position.clone()); return [d.x, d.y, d.z].map(Math.round).join(); });
  ok(await planeOf() === '0,-1,0', '2D Top looks straight down');
  await page.locator('[data-sc=plane] button', { hasText: 'Front' }).click(); await s.settle(300);
  ok(await planeOf() === '0,0,-1' && (await st()).plane === 'front', '2D Front looks along three -z (Unity +z)');
  await page.locator('[data-sc=plane] button', { hasText: 'Side' }).click(); await s.settle(300);
  ok(await planeOf() === '-1,0,0' && (await st()).plane === 'side', '2D Side looks along three -x');
  await s.ev(() => __studio.run('scene.plane.top')); await s.settle(300);
  ok((await st()).plane === 'top', 'the command scene.plane.top switches the plane');
  await s.shot(`${prefix}_2d.png`);

  // ---- 5. move: the gizmo handle (3D), ONE undo step per drag; body drag (2D); snap; undo / redo
  const axisNow = () => view((v) => v.tc.axis);
  const centre = () => view((v) => { const p = v.entryScreen(v._sel()[0]), r = v.cv.getBoundingClientRect(); return [r.left + p[0], r.top + p[1]]; });
  /** hover around the selection until the gizmo reports one of `want` as its axis: the point, and the outward unit direction */
  const grab = async (want) => {
    const c = await centre();
    for (const rad of [35, 50, 65, 80, 95, 110, 130]) for (let a = 0; a < 360; a += 15) {
      const x = c[0] + rad * Math.cos(a * Math.PI / 180), y = c[1] + rad * Math.sin(a * Math.PI / 180);
      await page.mouse.move(x, y);
      if (want.includes(await axisNow())) return { x, y, ux: Math.cos(a * Math.PI / 180), uy: Math.sin(a * Math.PI / 180) };
    }
    return null;
  };
  const drag = async (h, d, o = {}) => { await page.mouse.down(); for (const k of [0.3, 0.6, 1]) await page.mouse.move(h.x + h.ux * d * k, h.y + h.uy * d * k, { steps: 3 }); await page.mouse.up(); await s.settle(300); };
  await set({ mode: '3d', tool: 'move' }); await s.settle(700);
  await only('prop:1');
  const u0 = await U(), p0 = (await ent('prop:1')).pos;
  let h = await grab(['X']);
  ok(!!h, 'the move gizmo shows an X handle around the selection');
  await drag(h, 80);
  const p1 = (await ent('prop:1')).pos;
  ok(Math.abs(p1[0] - p0[0]) > 0.3 && Math.abs(p1[1] - p0[1]) < 1e-6 && Math.abs(p1[2] - p0[2]) < 1e-6, `the X handle moves along x only (${p0} -> ${p1})`);
  ok(await U() === u0 + 1, 'the whole drag is ONE undo step');
  await undo();
  ok(near((await ent('prop:1')).pos, p0, 1e-6) && await U() === u0, 'undo puts the entry back');
  await s.ev(() => __studio.redo()); await s.settle(150);
  ok(near((await ent('prop:1')).pos, p1, 1e-6), 'redo moves it again');
  await undo();
  await only('prop:1');
  h = await grab(['X']);
  await page.keyboard.down('Control'); await drag(h, 37); await page.keyboard.up('Control');
  const sp = (await ent('prop:1')).pos[0];
  ok(Math.abs(sp / 0.5 - Math.round(sp / 0.5)) < 1e-6 && sp !== p0[0], `Ctrl snaps the move to the 0.5 m step (x = ${sp})`);
  await undo();
  await set({ mode: '2d', plane: 'top', tool: 'move' }); await s.settle(600);
  await only('prop:2');
  const b0 = (await ent('prop:2')).pos, [bx, by] = await at('prop:2'), u1 = await U();
  await page.mouse.move(bx, by); await page.mouse.down(); await page.mouse.move(bx + 30, by - 30, { steps: 5 }); await page.mouse.move(bx + 60, by - 60, { steps: 5 }); await page.mouse.up(); await s.settle(300);
  const b1 = (await ent('prop:2')).pos;
  ok(b1[0] > b0[0] + 0.2 && b1[2] > b0[2] + 0.2 && Math.abs(b1[1] - b0[1]) < 1e-6 && await U() === u1 + 1, `top view: dragging right / up moves x and depth z, y stays; one undo step (${b0} -> ${b1})`);
  await undo();
  ok(await view((v) => [v.tc.showX, v.tc.showY, v.tc.showZ].join()) === 'true,false,true', '2D Top: the gizmo shows the X and Z axes only');

  // ---- 6. rotate and scale gizmos
  await set({ mode: '3d', tool: 'rotate', space: 'global', pivot: 'center' }); await s.settle(600);
  await only('prop:3');
  const r0 = (await ent('prop:3')).rot, u2 = await U();
  h = await grab(['X', 'Y', 'Z']);
  ok(!!h, 'the rotate gizmo shows its rings around the selection');
  await page.mouse.down(); await page.mouse.move(h.x + 40, h.y, { steps: 5 }); await page.mouse.move(h.x + 40, h.y + 60, { steps: 5 }); await page.mouse.up(); await s.settle(300);
  const r1 = (await ent('prop:3')).rot;
  ok(!near(r1, r0, 0.5) && await U() === u2 + 1, `the rotate gizmo turns the entry in ONE undo step (${r0} -> ${r1})`);
  await undo();
  ok(near((await ent('prop:3')).rot, r0, 1e-3), 'undo restores the rotation');
  await set({ tool: 'scale' }); await s.settle(500);
  await only('prop:0');
  const sc0 = (await ent('prop:0')).scale, u3 = await U();
  h = await grab(['X']);
  await drag(h, 80);
  const sc1 = (await ent('prop:0')).scale;
  ok(Math.abs(sc1[0] - sc0[0]) > 0.1 && Math.abs(sc1[1] - sc0[1]) < 1e-6 && await U() === u3 + 1, `the scale gizmo scales the entry along x in ONE undo step (${sc0} -> ${sc1})`);
  await undo();
  await set({ tool: 'move' });

  // ---- 7. navigation (3D)
  await set({ mode: '3d' }); await s.settle(500);
  const nav = () => view((v) => ({ yaw: v.s3.yaw, pitch: v.s3.pitch, dist: v.s3.dist, pivot: v.s3.pivot.slice() }));
  const cb = await page.locator('canvas.sc-gl').boundingBox(), cx = cb.x + cb.width * 0.55, cy = cb.y + cb.height * 0.7;
  let a = await nav();
  await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' }); await page.mouse.move(cx + 60, cy - 30, { steps: 5 }); await page.mouse.up({ button: 'right' }); await s.settle(150);
  let b = await nav();
  ok(b.yaw < a.yaw - 0.1 && b.pitch > a.pitch + 0.05, 'right-drag looks around (turn right, look up)');
  a = b; await page.keyboard.down('Alt'); await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 80, cy, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Alt'); await s.settle(150);
  b = await nav();
  ok(b.yaw > a.yaw + 0.2 && near(b.pivot, a.pivot, 1e-9), 'Alt + left drag orbits around the pivot');
  a = b; await page.mouse.move(cx, cy); await page.mouse.down({ button: 'middle' }); await page.mouse.move(cx + 80, cy + 40, { steps: 5 }); await page.mouse.up({ button: 'middle' }); await s.settle(150);
  b = await nav();
  ok(!near(b.pivot, a.pivot, 0.05) && b.yaw === a.yaw, 'middle drag pans the pivot');
  a = b; await page.mouse.move(cx, cy); await page.mouse.wheel(0, -300); await s.settle(200);
  b = await nav();
  ok(b.dist < a.dist * 0.9, 'the wheel zooms in');
  a = b; await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' }); await page.keyboard.down('w'); await s.settle(600); await page.keyboard.up('w'); await page.mouse.up({ button: 'right' }); await s.settle(150);
  b = await nav();
  ok(Math.hypot(b.pivot[0] - a.pivot[0], b.pivot[1] - a.pivot[1], b.pivot[2] - a.pivot[2]) > 1 && (await st()).tool === 'move', 'RMB + W flies forward and does not switch the tool (nor run the Core "fit width")');
  await click('prop:4');
  a = await nav(); await page.keyboard.press('f'); await s.settle(600); b = await nav();
  const wall = (await ent('prop:4')).pos;
  ok(b.dist < a.dist && near(b.pivot, [wall[0], wall[1], -wall[2]], 0.05), 'F frames the selection (the pivot goes to the wall)');
  await s.ev(() => { __studio.select({ kind: 'none' }); __studio.service('scene').view().frame(null, false); }); await s.settle(300);
  await page.mouse.dblclick(...(await at('prop:1'))); await s.settle(600);
  ok(await SEL() === 'prop:1', 'double-click selects and frames an entry');
  const cube = await view((v) => v._widget && v._widget.pts.map((p) => p.k).sort().join());
  ok(cube === 'nx,ny,nz,px,py,pz', 'the view cube is drawn with six axes');
  const [wx, wy] = await view((v) => { const p = v._widget.pts.find((q) => q.k === 'py'), r = v.cv.getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; });
  await page.mouse.click(wx, wy); await s.settle(600);
  ok((await nav()).pitch < -1.4, 'clicking the +Y cone of the view cube looks down from the top');
  const [ix, iy] = await view((v) => { const W = v._widget, r = v.cv.getBoundingClientRect(); return [r.left + W.cx, r.top + W.cy + W.R + 26]; });
  await page.mouse.click(ix, iy); await s.settle(300);
  ok((await st()).iso === true, 'clicking the cube centre switches to Iso');
  await set({ iso: false });

  // ---- 8. shading, gizmos, settingsAffectsScene
  await set({ shading: 'wire' }); await s.settle(300);
  ok(await view((v) => [...v.objs.values()].every((o) => { let w = true; o.traverse((m) => { if (m.isMesh && !m.userData.scWire && !m.material.wireframe) w = false; }); return w; })), 'shading wire: every entry mesh is a wireframe');
  await set({ shading: 'both' }); await s.settle(300);
  ok(await view((v) => { let n = 0; for (const o of v.objs.values()) o.traverse((m) => { if (m.userData.scWire && m.visible) n++; }); return n === 5; }), 'shading both: a wire overlay on each of the five meshes');
  await set({ shading: 'shaded' }); await s.settle(300);
  ok(await view((v) => { let n = 0; for (const o of v.objs.values()) o.traverse((m) => { if (m.isMesh && !m.userData.scWire && m.material.wireframe) n++; if (m.userData.scWire && m.visible) n++; }); return n === 0; }), 'shading shaded: back to solid');
  ok(await view((v) => v.gz.map((g) => g.def.id + ':' + g.inst.object.visible).join()) === 'spawn:true,limits:false', 'adapter gizmos: spawn is on, limits off (their declared defaults)');
  await set({ gizmos: { limits: true, spawn: false } }); await s.settle(200);
  ok(await view((v) => v.gz.map((g) => g.def.id + ':' + g.inst.object.visible).join()) === 'spawn:false,limits:true', 'toggling a gizmo shows / hides its object');
  await set({ gizmos: { limits: false, spawn: true } });
  await page.locator('[data-sc=gizmos]').click(); await s.settle(200);
  ok((await page.locator('.menu .mi').allInnerTexts()).join('|').includes('Spawn point'), 'the Gizmos menu lists the game\'s gizmos');
  await page.keyboard.press('Escape'); await s.settle(150);
  const made = () => s.ev(() => __mockRenderer.scene);
  const m0 = await made();
  await s.ev(() => __studio.patch('settings', 'mockOther', 1)); await s.settle(200);
  ok(await made() === m0, 'a settings path outside settingsAffectsScene keeps the scene renderer');
  await s.ev(() => __studio.patch('settings', 'mockScene', 1)); await s.settle(300);
  ok(await made() === m0 + 1 && await view((v) => v.objs.size) === 5, 'a path in settingsAffectsScene re-creates the scene renderer (and the entries are back)');
  await s.ev(() => { __studio.patch('settings', 'mockScene', undefined); __studio.patch('settings', 'mockOther', undefined); });

  // ---- 9. the hierarchy
  await s.ev(() => __studio.select({ kind: 'none' })); await s.settle(200);
  await page.locator('[data-sc-h="prop:2"]').click(); await s.settle(150);
  ok(await SEL() === 'prop:2', 'hierarchy: a click selects');
  await page.locator('[data-sc-h="prop:0"]').click({ modifiers: ['Control'] }); await s.settle(100);
  ok(await SEL() === 'prop:0,prop:2', 'hierarchy: ctrl-click toggles');
  await page.locator('[data-sc-h="prop:0"]').click(); await page.locator('[data-sc-h="prop:3"]').click({ modifiers: ['Shift'] }); await s.settle(150);
  ok(await SEL() === 'prop:0,prop:1,prop:2,prop:3', 'hierarchy: shift-click selects the range');
  await page.locator('[data-sc-h="prop:1"] [data-sc=eye]').click(); await s.settle(250);
  ok(await view((v) => v.objs.get('prop:1').visible === false), 'hierarchy: the eye hides the entry in the scene');
  ok(await view((v) => { const p = v.entryScreen({ kind: 'prop', id: 1 }), h = v.pick(p[0], p[1]); return !h || h.key !== 'prop:1'; }), 'a hidden entry is not pickable');
  await page.locator('[data-sc-h="prop:1"] [data-sc=eye]').click(); await s.settle(200);
  await page.locator('[data-sc=hierarchy] input').fill('cone'); await s.settle(250);
  ok(await page.locator('[data-sc-h]').count() === 1 && await page.locator('[data-sc-h="prop:3"]').count() === 1, 'hierarchy: the search filters by label');
  await page.locator('[data-sc=hierarchy] input').fill(''); await s.settle(200);
  // an issue the game flags: below the ground
  await s.ev(() => __studio.patch('level', 'Scene3D.1.pos', [0, -1, 0])); await s.settle(300);
  ok(await page.locator('[data-sc-h="prop:1"] [data-sc=issue]').count() === 1 && /1 to check/.test(await page.locator('[data-sc=hierarchy] .hint').innerText()), 'hierarchy: an issue from scene.hierarchy.issues shows a dot and a count');
  ok(await view((v) => v.issues.size === 1 && v.boxes.children.length >= 1), 'the view outlines the entry in red');
  await s.ev(() => __studio.undo()); await s.settle(200);
  ok(await page.locator('[data-sc=issue]').count() === 0, 'undo clears the issue');
  await s.ev(() => __studio.select({ kind: 'none' }));

  // ---- 10. camera link
  const settings = () => s.ev(() => JSON.parse(JSON.stringify(__studio.settings.camera || null)));
  ok(await settings() === null && near((await cam()).position, [0, 6, -10], 3000), 'the game camera is the mock default (settings.camera not set)');
  await page.locator('[data-sc=link]').click(); await s.settle(600);
  ok((await st()).link === true, 'Link is on');
  const c1 = await cam();
  ok(near(c1.position, [0, 6, -10], 0.02) && near(c1.rotation, [20, 0, 0], 0.02) && c1.fov === 50, `Link on: the view looks through the game camera (${c1.position} ${c1.rotation})`);
  const u4 = await U();
  await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' }); await page.mouse.move(cx + 50, cy + 20, { steps: 8 }); await page.mouse.move(cx + 100, cy + 40, { steps: 8 }); await page.mouse.up({ button: 'right' }); await s.settle(900);
  const s1 = await settings();
  ok(s1 && Math.abs(s1.rotation[1] - 0) > 1 && s1.fov === 50 && s1.projection === 'perspective', `link (a): navigating moves the game camera (rotation ${s1 && s1.rotation}), the other fields stay`);
  ok(await U() === u4 + 1, 'link (a): a whole navigation drag is ONE undo step');
  await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' }); await page.mouse.move(cx - 40, cy - 40, { steps: 8 }); await page.mouse.up({ button: 'right' }); await s.settle(900);
  ok(await U() === u4 + 2, 'link (a): the next drag is the next step');
  await undo();
  const s2 = await settings();
  ok(near(s2.rotation, s1.rotation, 0.05) && near((await cam()).rotation, s1.rotation, 0.05), 'undo puts the camera back and the view follows it (link b)');
  await s.ev(() => { const c = __studio.settings.camera; __studio.patch('settings', 'camera', { ...c, position: [3, 7, -12], rotation: [30, 10, 0] }); }); await s.settle(400);
  const c2 = await cam();
  ok(near(c2.position, [3, 7, -12], 0.02) && near(c2.rotation, [30, 10, 0], 0.02), `link (b): editing the camera (Properties) moves the view (${c2.position} ${c2.rotation})`);
  await s.ev(() => { const c = __studio.settings.camera; __studio.patch('settings', 'camera', { ...c, fov: 70 }); }); await s.settle(300);
  ok(await view((v) => v.persp.fov) === 70, 'link (b): the view takes the field of view of the camera');
  await s.shot(`${prefix}_link.png`);
  await page.locator('[data-sc=link]').click(); await s.settle(300);
  const u5 = await U();
  await page.mouse.move(cx, cy); await page.mouse.down({ button: 'right' }); await page.mouse.move(cx + 40, cy, { steps: 6 }); await page.mouse.up({ button: 'right' }); await s.settle(700);
  ok(await U() === u5 && near((await settings()).position, [3, 7, -12], 1e-6), 'Link off: navigating leaves the game camera alone');
  // one-shot services
  ok(await s.ev(() => __studio.service('scene').setGameCamera()) === true && await U() === u5 + 1, 'service setGameCamera writes the view into the camera as ONE undo step');
  const v1 = await cam();
  ok(near((await settings()).position, v1.position, 0.01), 'the camera equals the 3D view after setGameCamera');
  await undo();
  await s.ev(() => __studio.service('scene').alignGameCamera()); await s.settle(700);
  ok(near((await cam()).position, [3, 7, -12], 0.05), 'service alignGameCamera: the view looks through the game camera');
  await set({ mode: '2d' }); await s.settle(300);
  ok(await s.ev(() => __studio.service('scene').viewAsGameCamera()) === null && await page.locator('[data-sc=set-camera]').isDisabled(), 'viewAsGameCamera() is null (and its button off) outside the 3D perspective view');
  await s.ev(() => __studio.service('scene').alignGameCamera()); await s.settle(800);
  ok((await st()).mode === '3d' && !(await st()).iso, 'alignGameCamera opens the 3D perspective view when it is not showing');
  await s.ev(() => __studio.patch('settings', 'camera', undefined));

  // ---- 11. palette drop
  await set({ mode: '3d' }); await s.settle(400);
  const u6 = await U();
  await s.ev(() => {
    const cv = document.querySelector('canvas.sc-gl'), dt = new DataTransfer(), r = cv.getBoundingClientRect();
    dt.setData('application/x-mock-object', JSON.stringify({ shape: 'cone', label: 'Dropped cone' }));
    const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.8 };
    cv.dispatchEvent(new DragEvent('dragover', o)); window.__markerSeen = document.querySelector('canvas.sc-gl') && true; cv.dispatchEvent(new DragEvent('drop', o));
  }); await s.settle(400);
  const ents = await ENT();
  ok(ents.length === 6 && ents[5].label === 'Dropped cone' && ents[5].pos[1] > 0.4 && await U() === u6 + 1, `drop: scene.drop added an entry on the ground (${ents[5] && ents[5].pos}) as ONE undo step`);
  ok(await SEL() === 'prop:5' && await page.locator('[data-sc-h="prop:5"]').count() === 1, 'drop: the new entry is selected and listed in the Hierarchy');
  await undo();
  ok((await ENT()).length === 5 && await SEL() === '', 'undo removes the dropped entry');
  await s.ev(() => {   // a foreign mime type is ignored
    const cv = document.querySelector('canvas.sc-gl'), dt = new DataTransfer(); dt.setData('text/plain', 'x');
    cv.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 600, clientY: 500 }));
  }); await s.settle(200);
  ok((await ENT()).length === 5, 'a drop of another mime type is ignored');

  // ---- 12. keys: the Scene's Q W E R F against the Core commands (first command whose `when` is true runs)
  await s.ev(() => { window.__focus = []; const f = __studio.focus.bind(__studio); __studio.focus = (t) => { window.__focus.push(JSON.stringify(t)); return f(t); }; });
  const F = () => s.ev(() => window.__focus.slice());
  await page.locator('canvas.sc-gl').focus();
  for (const [k, tool] of [['e', 'rotate'], ['r', 'scale'], ['q', 'hand'], ['w', 'move']]) { await page.keyboard.press(k); await s.settle(80); if ((await st()).tool !== tool) ok(false, `key ${k} -> tool ${tool}`); }
  ok((await st()).tool === 'move' && (await F()).length === 0, 'in the Scene Q / E / R / W select the tools and the Core "fit width" (w) does not run');
  await click('prop:0');
  await page.keyboard.press('f'); await s.settle(500);
  ok((await F()).length === 0, 'in the Scene F frames the selection and the Core "fit level" (f) does not run');
  const owner = (combo) => s.ev((c) => { let hit = null; for (const d of __studio.registry.list('commands')) { if (!d.shortcut) continue; if (String(d.shortcut).split('|').some((a) => a.toLowerCase() === c) && (!d.when || d.when(__studio)) && !hit) hit = d.id; } return hit; }, combo);
  ok(await owner('w') === 'scene.tool.move' && await owner('f') === 'scene.frame' && await owner('q') === 'scene.tool.hand' && await owner('1') === 'view.gameZoom', 'owners now: w -> scene.tool.move, f -> scene.frame, q -> scene.tool.hand, 1 stays with the Core (view.gameZoom)');
  await s.ev(() => __studio.service('scene').set({ mode: 'flat' })); await s.settle(600);
  ok(await canvasN() === 0, 'back to flat: the scene canvas (and its WebGL context) is gone');
  ok(await owner('w') === 'view.fit' && await owner('f') === 'view.fitLevel' && await owner('q') === null && await owner('1') === 'view.gameZoom', 'flat again: w -> view.fit, f -> view.fitLevel, q is free, 1 -> view.gameZoom');
  await s.ev(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('w'); await page.keyboard.press('f'); await s.settle(200);
  ok((await F()).join() === '{"fit":"width"},{"fit":"level"}', `flat: the Core keys work as before (${(await F()).join()})`);
  ok(await s.ev(() => [...document.querySelectorAll('.modal-back')].length) === 0, 'no dialog left open');
  await s.ev(() => __studio.service('scene').set({ mode: '3d' })); await s.settle(900);
  ok(await canvasN() === 1 && await view((v) => v.entries.length) === 5, 'back to 3D: a new scene canvas, the entries are there');

  // ---- 13. the PlayTest button opens the left-dock tab
  ok(await s.ev(() => !__layout.visible('playtest')), 'the PlayTest tab is closed at start');
  await page.locator('[data-sc=playtest]').click(); await s.settle(600);
  ok(await s.ev(() => __layout.visible('playtest')) && await page.locator('[data-pt=tab]').count() === 1, 'the Scene toolbar\'s PlayTest button opens the PlayTest tab (left dock)');
  await s.shot(`${prefix}_playtest.png`);
  await page.locator('[data-sc=playtest]').click(); await s.settle(400);
  ok(await s.ev(() => !__layout.visible('playtest')), 'pressing it again closes the tab');

  // ---- 14. help, load another level
  await s.ev(() => __studio.run('scene.help')); await s.settle(200);
  ok(await page.locator('[data-sc=help-box]').count() === 1, 'the shortcuts overlay opens');
  await page.keyboard.press('Escape'); await s.settle(200);
  ok(await page.locator('[data-sc=help-box]').count() === 0, 'Escape closes it');
  await s.ev(() => __studio.openTemplate('2')); await s.settle(900);
  ok(await canvasN() === 1 && await view((v) => v.entries.length) === 5 && await page.locator('[data-sc-h]').count() === 5, 'opening another level keeps the scene working');
  await set({ mode: '3d', tool: 'move', shading: 'shaded' });
  ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).map((e) => e.slice(0, 160))})`);
} catch (e) {
  console.log('FAIL exception: ' + (e.stack || e));
  process.exitCode = 1;
  await s.shot(`${prefix}_fail.png`).catch(() => {});
} finally {
  await s.close();
}
console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} checks`);
