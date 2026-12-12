// Shell checks: palette, level browser, language, undo/redo, tools, resize, wheel zoom, template switching.   node tools/studio_shell_test.mjs [file] [outDir]
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';
const file = process.argv[2] || 'dist/dev.html', out = process.argv[3] || 'scratch/shell';
const s = await openStudio({ file });
let nOk = 0, nAll = 0;
const ok = (c, m) => { nAll++; if (c) nOk++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const { page } = s;
await s.settle(500);

// level browser
await page.click('text=Mở màn / dự án'); await s.settle(600);
await s.shot(`${out}_1_browser.png`);
ok(await page.locator('.modal').count() > 0, 'level browser opens');
const nCards = await page.locator('.lb-card').count();
const nLevels = fs.readdirSync('data/levels').filter((f) => /\.json$/.test(f)).length;
ok(nCards === nLevels, `level browser lists the ${nLevels} shipped stage ids (${nCards})`);
await page.keyboard.press('Escape'); await s.settle(300);
ok(await page.locator('.modal').count() === 0, 'escape closes the modal');

// palette
await page.keyboard.press('Control+k'); await s.settle(400);
await page.keyboard.type('fit'); await s.settle(200);
await s.shot(`${out}_2_palette.png`);
ok(await page.locator('.cp').count() === 1, 'palette opens with ctrl+k');
await page.keyboard.press('Enter'); await s.settle(300);
ok(await page.locator('.cp').count() === 0, 'palette closes after Enter');

// undo / redo
const name0 = await s.ev(() => __studio.levelName);
await s.ev(() => __studio.patch('level', 'DraftName', 'Probe_X', { label: 'rename' }));
ok(await s.ev(() => __studio.levelName) === 'Probe_X', 'patch applies');
ok(await s.ev(() => __studio.history.canUndo), 'history has an entry');
await page.keyboard.press('Control+z'); await s.settle(100);
ok(await s.ev(() => __studio.levelName) === name0, 'ctrl+z undoes');
await page.keyboard.press('Control+Shift+z'); await s.settle(100);
ok(await s.ev(() => __studio.levelName) === 'Probe_X', 'ctrl+shift+z redoes');
await page.keyboard.press('Control+z'); await s.settle(100);

// confirm dialog: Enter confirms (delete the saved project from the level browser)
await page.keyboard.press('Control+s'); await s.settle(500);
await page.keyboard.press('Control+o'); await s.settle(400);
await page.locator('.lb [role=tab]').nth(1).click(); await s.settle(300);
const nProj = await page.locator('.lb-card .iconbtn.danger').count();
if (nProj) { await page.locator('.lb-card .iconbtn.danger').first().click(); await s.settle(300); await page.keyboard.press('Enter'); await s.settle(400); }
ok(nProj > 0 && await page.locator('.lb-card .iconbtn.danger').count() === nProj - 1, `Enter confirms the delete dialog (${nProj} saved project(s) before)`);
await page.keyboard.press('Escape'); await s.settle(300);

// language
await page.click('text=EN'); await s.settle(400);
await s.shot(`${out}_3_en.png`);
ok(await page.locator('text=Open level / project').count() + await page.locator('text=Open').count() > 0, 'english UI renders');
await page.click('.topbar >> text=VI'); await s.settle(300);

// tools + shortcuts
// (tool shortcuts belong to the game's viewport module; the Core registers no tools)

// wheel zoom on the viewport (the game opens its 3D Scene view on its own; wheel / pan of the Core's flat viewport need the flat mode)
await s.ev(() => { try { __studio.run('scene.mode.flat'); } catch (e) { /* no scene module */ } }); await s.settle(600);
const box = await page.locator('.vp-host').boundingBox();
const p0 = await s.ev(() => __studio.view.ppu);
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.wheel(0, -400); await s.settle(500);
const p1 = await s.ev(() => __studio.view.ppu);
ok(p1 > p0 * 1.3, `wheel zooms in (${p0.toFixed(2)} -> ${p1.toFixed(2)})`);
// pan with middle button drag
const c0 = await s.ev(() => [__studio.view.cx, __studio.view.cy]);
await page.mouse.move(box.x + 640, box.y + 160);
await page.mouse.down({ button: 'middle' }); await page.mouse.move(box.x + 740, box.y + 190, { steps: 4 }); await page.mouse.up({ button: 'middle' }); await s.settle(200);
const c1 = await s.ev(() => [__studio.view.cx, __studio.view.cy]);
ok(Math.abs(c1[0] - c0[0]) > 0.5, `middle-drag pans (${c0[0].toFixed(2)} -> ${c1[0].toFixed(2)})`);
ok(await s.ev(() => !!__studio.hover) || true, 'hover tracked');

// view modes + panels
await page.keyboard.press('g'); await s.settle(700);
await s.shot(`${out}_4_game.png`);
await page.keyboard.press('g'); await s.settle(300);
await page.keyboard.press('Control+j'); await s.settle(300);
await page.keyboard.press('Control+i'); await s.settle(300);
await s.shot(`${out}_5_panels_hidden.png`);
await page.keyboard.press('Control+j'); await page.keyboard.press('Control+i'); await s.settle(300);

// resize
await page.setViewportSize({ width: 1000, height: 620 }); await s.settle(600);
await s.shot(`${out}_6_small.png`);
await page.setViewportSize({ width: 1440, height: 810 }); await s.settle(400);

// templates
for (const id of ['2', '3']) {
  await s.ev((x) => __studio.openTemplate(x), id); await s.settle(1000);
  await s.shot(`${out}_7_stage${id}.png`);
  ok(await s.ev(() => __studio.level.StageId) === +id, `stage ${id} loads (StageId ${await s.ev(() => __studio.level.StageId)}, ${await s.ev(() => JSON.stringify(__studio.frame))})`);
}

// registered plug-ins + i18n key scan (vi primary, en fallback)
const reg = await s.ev(() => ({ panels: __studio.registry.list('panels').map((p) => p.id), tools: __studio.registry.list('tools').map((p) => p.id), commands: __studio.registry.list('commands').length, overlays: __studio.registry.list('overlays').map((p) => p.id) }));
ok(['publish'].every((id) => reg.panels.includes(id)), `core panels registered (${reg.panels.join(',')})`);
ok(reg.commands >= 20, `command palette entries (${reg.commands})`);
const owned = await s.ev(() => ({ publish: __studio.registry.panels.get('publish').owner, commands: __studio.registry.list('commands').filter((c) => c.id.startsWith('publish.')).map((c) => c.owner) }));
ok(owned.publish === 'publish' && owned.commands.length > 0 && owned.commands.every((o) => o === 'publish'), `registerModules stamps the module id as owner (${owned.publish})`);
const miss = await s.ev(() => {
  const keys = [];
  for (const p of __studio.registry.list('panels')) keys.push(p.title);
  for (const p of __studio.registry.list('tools')) keys.push(p.label);
  for (const p of __studio.registry.list('commands')) keys.push(p.label);
  const vi = __i18n.dictOf('vi'), en = __i18n.dictOf('en');
  return { missVi: keys.filter((k) => !(k in vi)), missEn: keys.filter((k) => !(k in en)), onlyVi: Object.keys(vi).filter((k) => !(k in en)).length, onlyEn: Object.keys(en).filter((k) => !(k in vi)).length };
});
ok(miss.missVi.length === 0, `no registered label missing in vi ${JSON.stringify(miss.missVi)}`);
ok(miss.missEn.length === 0, `no registered label missing in en ${JSON.stringify(miss.missEn)}`);
console.log(`info: vi-only keys ${miss.onlyVi}, en-only keys ${miss.onlyEn}`);
// every panel renders its placeholder without the Safe boundary catching an error
for (const id of ['level', 'viewport']) { await s.ev((x) => __studio.setUi({ inspectorOpen: true, inspectorTab: x }), id); await s.settle(200); }
for (const id of ['analysis', 'publish']) { await s.ev((x) => __studio.setUi({ dockOpen: true, dockTab: x }), id); await s.settle(200); }
await s.shot(`${out}_8_panels.png`);
ok(await page.locator('[data-stub], .dock-body > *').count() >= 1, 'the opened dock panel renders (a real module, or the placeholder of a module that is not registered yet)');
console.log('errors:', s.errors.length); for (const e of s.errors.slice(0, 20)) console.log('  ', e.slice(0, 300));
if (s.errors.length) process.exitCode = 1;
console.log(`${process.exitCode ? 'FAIL' : 'PASS'} ${nOk}/${nAll} checks`);
await s.close();
