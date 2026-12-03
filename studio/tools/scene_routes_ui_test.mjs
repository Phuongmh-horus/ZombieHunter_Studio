// Zombie routes in the real studio (ADR 0007): the Hierarchy lists the waypoints (folded group), picking one opens its inspector, "Add point after" / "Add end point" /
// Delete / "Back to the map route" are single undo steps and write level.layout.routePoints.   node tools/scene_routes_ui_test.mjs [dist/dev.html]
import { openStudio } from './studio_test.mjs';
const s = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1600, h: 900 });
const { page } = s; let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
await s.settle(2500);
const lv = () => s.ev(() => JSON.parse(JSON.stringify(__studio.level)));
const entries = () => s.ev(() => __studio.adapter.scene.entries(__studio.level).map((e) => ({ k: e.kind, id: e.id, type: e.type, route: e.route, index: e.index })));
const pick = (kind, id) => s.ev((a) => { __studio.selectItems([{ kind: a[0], id: a[1] }], 'set'); }, [kind, id]);
await s.ev(() => { __studio.setUi({ inspectorOpen: true, inspectorTab: 'properties' }); });
const es = await entries();
const spawn = es.find((e) => e.k === 'spawn'), wps = es.filter((e) => e.k === 'waypoint' && e.type === spawn.type && e.route === spawn.route);
ok(wps.length >= 2, `the first route has waypoints in the entry list (${wps.length})`);
ok(await page.locator('[data-sc-h^="waypoint:"]').count() === 0, 'the waypoint group starts folded in the Hierarchy');
await pick('waypoint', wps[0].id); await s.settle(500);
ok(await page.locator('[data-oi=waypoint]').count() === 1, 'a waypoint picked: its inspector shows');
ok(await page.locator('[data-oi=wp-chip]').count() === wps.length, 'the route chips list every waypoint');
const n0 = wps.length;
await page.click('[data-oi=wp-add]'); await s.settle(600);
let now = (await entries()).filter((e) => e.k === 'waypoint' && e.type === spawn.type && e.route === spawn.route);
ok(now.length === n0 + 1, `Add point after: ${n0} -> ${now.length}`);
ok(!!(await lv()).layout.routePoints, 'level.layout.routePoints is written');
await s.ev(() => __studio.undo()); await s.settle(400);
now = (await entries()).filter((e) => e.k === 'waypoint' && e.type === spawn.type && e.route === spawn.route);
ok(now.length === n0 && !(await lv()).layout, 'one undo step brings it back (and drops the layout key)');
await s.ev(() => __studio.redo()); await s.settle(400);
// delete the selected waypoint with the button, then reset
const sel = (await entries()).filter((e) => e.k === 'waypoint' && e.type === spawn.type && e.route === spawn.route);
await pick('waypoint', sel[sel.length - 1].id); await s.settle(400);
await page.click('[data-oi=del]'); await s.settle(500);
now = (await entries()).filter((e) => e.k === 'waypoint' && e.type === spawn.type && e.route === spawn.route);
ok(now.length === n0, `Delete removes the picked waypoint (${now.length})`);
await pick('waypoint', now[0].id); await s.settle(400);
await page.click('[data-oi=route-reset]'); await s.settle(500);
ok(!(await lv()).layout || !(await lv()).layout.routePoints, 'Back to the map route drops the edit');
ok(!s.errors.length, 'no console errors ' + JSON.stringify(s.errors).slice(0, 300));
console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
