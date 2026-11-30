// SchemaPanel in the studio (mock game: its studio part registers the example panel `mock-feel`, roles ua + dev): the groups and knobs, a slider edit and a typed edit are ONE undo step each
// (writes settings.mockFeel.<key>), the toggle, reset of a knob and of a group (key removed, one undo step), the changed count, the panel hidden for VE and back for UA / Dev, English labels, no console errors.
//   node tools/schema_ui_test.mjs [outPrefix=scratch/logs/schema_ui]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/logs/schema_ui';
const FILE = 'scratch/dev_mock_schema.html';
fs.mkdirSync(path.dirname(path.resolve(prefix)), { recursive: true });
execFileSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', FILE, '--game', 'src/game-mock/index.js'], { stdio: 'inherit' });

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else { console.log('FAIL ' + m); process.exitCode = 1; } };
const s = await openStudio({ file: FILE, lang: 'vi', level: '1' });
const { page } = s;
const P = '[data-schema=mock-feel]';
const knob = (k) => `${P} [data-schema-knob="mockFeel.${k}"]`;
const count = (sel) => page.locator(sel).count();
const mf = () => s.ev(() => JSON.parse(JSON.stringify(__studio.settings.mockFeel ?? null)));
const steps = () => s.ev(() => __studio.history.undoStack.length);
const input = (k) => page.locator(`${knob(k)} .num input`);
try {
  await s.settle(700);
  ok(await s.ev(() => JSON.stringify(__studio.registry.panels.get('mock-feel')?.roles)) === '["ua","dev"]', 'the panel is registered by the mock game for ua + dev');
  ok(await s.ev(() => __layout.get().zones.right.tabs.includes('mock-feel')), 'Dev: the panel is a tab of the right column');
  await s.ev(() => __layout.reveal('mock-feel')); await s.settle(300);
  ok(await count(P) === 1, 'revealed: the panel body is shown');
  ok(await count(`${P} .section`) === 2 && await count(`${P} [data-schema-knob]`) === 4, 'two groups, four knobs');
  ok((await page.locator(`${P} .section .sh span`).allTextContents()).join('|') === 'Bắn|Hiệu ứng', 'group titles come from the strings (vi)');
  ok((await page.locator(`${knob('power')} .lbl`).textContent()) === 'Lực bắn' && await count(`${knob('hitstop')} [role=switch]`) === 1 && await count(`${knob('power')} [role=slider]`) === 1, 'labels from the strings; a 0/1 knob is a switch, the others sliders');
  ok(await input('power').inputValue() === '1.00' && await count(`${P} [data-schema-changed]`) === 0 && await page.locator(`${knob('power')} .iconbtn`).isDisabled(), 'untouched: default value, no change count, reset disabled');
  await s.shot(`${prefix}_1_panel.png`);

  // ---- a typed edit: one undo step, written below settings
  const s0 = await steps();
  await input('power').fill('1.5'); await input('power').blur(); await s.settle(250);
  ok((await mf())?.power === 1.5 && await steps() === s0 + 1, 'typed 1.5: settings.mockFeel.power written, ONE undo step');
  ok(await count(`${P} [data-schema-changed]`) === 1 && !(await page.locator(`${knob('power')} .iconbtn`).isDisabled()), 'the change count shows 1 and the knob reset is enabled');
  await input('power').fill('9'); await input('power').blur(); await s.settle(250);
  ok((await mf()).power === 2, 'typed 9: clamped to the max (2)');

  // ---- a slider drag (pointer) = one undo step; the keyboard moves by a step
  const track = page.locator(`${knob('shake')} [role=slider]`);
  const box = await track.boundingBox();
  const s1 = await steps();
  await page.mouse.move(box.x + 10, box.y + box.height / 2); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + 10 + ((box.width - 20) * i) / 10, box.y + box.height / 2);
  await page.mouse.up(); await s.settle(250);
  ok((await mf()).shake === 10 && await steps() === s1 + 1, 'a slider drag to the end writes the max and is ONE undo step');
  await track.focus(); await page.keyboard.press('ArrowLeft'); await s.settle(250);
  ok((await mf()).shake === 9, 'ArrowLeft moves the knob by one step');

  // ---- switch
  await page.locator(`${knob('hitstop')} [role=switch]`).click(); await s.settle(250);
  ok((await mf()).hitstop === 1 && await page.locator(`${knob('hitstop')} [role=switch]`).getAttribute('aria-checked') === 'true', 'the switch writes 1');

  // ---- undo / redo of an edit
  await s.ev(() => __studio.undo()); await s.settle(250);
  ok((await mf()).hitstop === undefined && await page.locator(`${knob('hitstop')} [role=switch]`).getAttribute('aria-checked') === 'false', 'undo takes the switch back and the panel follows');
  await s.ev(() => __studio.redo()); await s.settle(250);
  ok((await mf()).hitstop === 1, 'redo');

  // ---- reset a knob: key removed, one undo step
  const s2 = await steps();
  await page.locator(`${knob('power')} .iconbtn`).click(); await s.settle(250);
  ok((await mf()).power === undefined && await input('power').inputValue() === '1.00' && await steps() === s2 + 1, 'reset knob: the key is gone, the slider shows the default, ONE undo step');
  await s.ev(() => __studio.undo()); await s.settle(250);
  ok((await mf()).power === 2, 'undo of the reset brings the value back');

  // ---- reset a group (juice: shake + hitstop): one undo step, the other group is kept
  await page.locator(`${P} [data-schema-reset-group="mock.feel.juice"]`).click(); await s.settle(250);
  ok((await mf()).shake === undefined && (await mf()).hitstop === undefined && (await mf()).power === 2, 'reset group clears that group only');
  ok(await page.locator(`${P} [data-schema-reset-group="mock.feel.juice"]`).isDisabled() && !(await page.locator(`${P} [data-schema-reset-group="mock.feel.shot"]`).isDisabled()), 'a clean group has its reset disabled, the dirty one not');
  await s.ev(() => __studio.undo()); await s.settle(250);
  ok((await mf()).shake === 9 && (await mf()).hitstop === 1, 'ONE undo brings the whole group back');
  await s.shot(`${prefix}_2_edited.png`);

  // ---- roles: hidden for VE, back for UA and Dev
  await page.click('[data-role-opt="ve"]'); await s.settle(400);
  ok(await count(P) === 0, 'VE: the panel is not shown');
  await page.click('[data-role-opt="ua"]'); await s.settle(400);
  await s.ev(() => __layout.reveal('mock-feel')); await s.settle(300);
  ok(await count(P) === 1 && await count(`${P} [data-schema-knob]`) === 4, 'UA: the panel is back with its values');
  ok(await input('power').inputValue() === '2.00', 'the settings survived the role change');
  await page.click('[data-role-opt="dev"]'); await s.settle(400);
  await s.ev(() => __layout.reveal('mock-feel')); await s.settle(300);
  ok(await count(P) === 1, 'Dev: shown');

  // ---- both languages carry every string the panel and the mock use
  ok(await s.ev(() => ['schema.changed', 'schema.default', 'schema.reset', 'schema.resetGroup', 'mock.feel.title', 'mock.feel.power', 'mock.feel.shot', 'mock.feel.juice'].every((k) => __i18n.dictOf('vi')[k] && __i18n.dictOf('en')[k])), 'vi and en strings exist');
  ok(s.errors.length === 0, 'no console errors' + (s.errors.length ? ': ' + s.errors.slice(0, 3).join(' | ').slice(0, 300) : ''));
} catch (e) {
  console.log('FAIL exception: ' + (e.stack || e)); process.exitCode = 1;
  await s.shot(`${prefix}_fail.png`).catch(() => {});
} finally {
  console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} checks`);
  await s.close();
}
