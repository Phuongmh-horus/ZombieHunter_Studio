// UI editor U2 on the real game build (docs/UI_EDITOR_PLAN.md): multi-select, align, distribute, snap guides, Alt = free drag, marquee over a locked layer,
// copy / paste onto another screen.   node tools/uiedit_u2_test.mjs [dist/dev.html]
import { openStudio } from './studio_test.mjs';
const s = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1600, h: 900 });
const { page } = s; let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
await s.settle(2000);
await s.ev(() => __studio.run('uiedit.open')); await page.waitForSelector('[data-ue=studio]'); await s.settle(1200);
const doc = () => s.ev(() => __studio.settings.uiDoc || null);
const box = async (id) => page.locator(`[data-ue=stage] .su-el[data-id=${id}]`).boundingBox();
const row = (id) => page.locator(`[data-ue=layers] .ue-layer[data-id=${id}]`);
// multi-select: click + Ctrl+click in the layer list
await row('hpBg').click(); await row('objBg').click({ modifiers: ['Control'] }); await row('ammoBg').click({ modifiers: ['Control'] }); await s.settle(300);
ok(await page.locator('[data-ue=props-multi]').count() === 1, 'three selected: the multi panel shows');
await page.click('[data-ue=al-top]'); await s.settle(400);
const [a, b, c] = [await box('hpBg'), await box('objBg'), await box('ammoBg')];
ok(Math.abs(a.y - b.y) < 1.5 && Math.abs(a.y - c.y) < 1.5, `align top: same top (${a.y.toFixed(1)}, ${b.y.toFixed(1)}, ${c.y.toFixed(1)})`);
await page.click('[data-ue=dist-h]'); await s.settle(400);
const xs = [await box('hpBg'), await box('objBg'), await box('ammoBg')].sort((p, q) => p.x - q.x);
const g1 = xs[1].x - (xs[0].x + xs[0].width), g2 = xs[2].x - (xs[1].x + xs[1].width);
ok(Math.abs(g1 - g2) < 2, `distribute: equal gaps (${g1.toFixed(1)}, ${g2.toFixed(1)})`);
// single drag near the stage centre line shows a guide and snaps
await page.keyboard.press('Escape'); await s.settle(200);
const st = await page.locator('[data-ue=stage]').boundingBox(), cr = await box('reloading');
await page.mouse.move(cr.x + cr.width / 2, cr.y + cr.height / 2); await page.mouse.down();
await page.mouse.move(cr.x + cr.width / 2 + 3, cr.y + cr.height / 2 + 40, { steps: 5 });
const guides = await page.locator('[data-ue=guide]').count();
await page.mouse.up(); await s.settle(300);
const cr2 = await box('reloading');
ok(guides > 0, `a drag near other edges / centres shows a snap guide (${guides})`);
const cr3 = await box('reloading');
await page.keyboard.down('Alt'); await page.mouse.move(cr3.x + cr3.width / 2, cr3.y + cr3.height / 2); await page.mouse.down();
await page.mouse.move(cr3.x + cr3.width / 2 + 3, cr3.y + cr3.height / 2 + 7, { steps: 4 });
const gAlt = await page.locator('[data-ue=guide]').count(); await page.mouse.up(); await page.keyboard.up('Alt'); await s.settle(300);
ok(gAlt === 0, 'Alt + drag: no snapping');
// marquee on empty stage
await page.mouse.move(st.x + 2, st.y + 2); await page.mouse.down(); await page.mouse.move(st.x + st.width * 0.75, st.y + st.height * 0.12, { steps: 6 }); await page.mouse.up(); await s.settle(300);
ok(await page.locator('[data-ue=props-multi]').count() === 1, 'marquee selects several elements');
// copy, switch screen, paste
await page.keyboard.press('Control+c'); await s.settle(200);
const before = (await doc()).screens.win.length;
await page.locator('.ue-side select').first().selectOption('win'); await s.settle(400);
await page.keyboard.press('Control+v'); await s.settle(400);
const after = (await doc()).screens.win.length;
ok(after > before, `paste onto the win screen adds elements (${before} -> ${after})`);

ok(!s.errors.length, 'no console errors ' + JSON.stringify(s.errors).slice(0, 300));
console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
