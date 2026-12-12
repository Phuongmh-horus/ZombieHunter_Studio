// Properties module in the studio (mock game build: GameAdapter.camera + audioEvents + renderer.gameCamera / setCamera): the panel docks Right, its sections plug in through the
// slot `properties.section`, Stage hides while nothing is plugged into it, Background / Audio / Camera write the settings (ONE undo step per edit), the viewport renderer follows the
// camera (live, or rebuilt when the projection changes), roles filter the sections, a section without its hook hides, the UI editor's Background tab is the same editor.
//   node tools/properties_ui_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/logs/properties';
const file = 'scratch/dev_mock_properties.html';
fs.mkdirSync('scratch/logs', { recursive: true });
const b = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', file, '--game', 'src/game-mock/index.js'], { encoding: 'utf8' });
if (b.status !== 0) { console.log('FAIL build of the mock-game studio\n' + (b.stdout || '') + (b.stderr || '')); process.exit(1); }

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else { console.log('FAIL ' + m); process.exitCode = 1; } };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const s = await openStudio({ file, w: 1440, h: 900, lang: 'en', level: '1' });
const { page } = s;
const U = () => s.ev(() => __studio.history.undoStack.length);                      // undo steps so far
const st = (path) => s.ev((p) => p.split('.').reduce((o, k) => (o == null ? o : o[k]), __studio.settings), path);
const MR = () => s.ev(() => ({ ...globalThis.__mockRenderer }));
const secs = () => s.ev(() => [...document.querySelectorAll('.pr-panel .section .sh span')].map((e) => e.textContent));
const keyOn = async (sel, key) => { await page.locator(sel).focus(); await page.keyboard.press(key); await s.settle(120); };
const undo = async (k = 1) => { for (let i = 0; i < k; i++) { await s.ev(() => __studio.undo()); await s.settle(120); } };
const typed = async (sel, v) => { const el = page.locator(sel); await el.click(); await el.fill(String(v)); await el.press('Enter'); await s.settle(150); };

try {
  await s.settle(900);
  // ---- 1. the panel and its sections
  const p = await s.ev(() => { const d = __studio.registry.panels.get('properties'); return d && { slot: d.slot, roles: d.roles, group: d.group, owner: d.owner }; });
  ok(p && p.slot === 'inspector' && p.roles.join() === 'dev' && p.owner === 'properties', `panel 'properties': slot inspector (dock Right), roles dev (PLA), owner properties (${JSON.stringify(p)})`);
  ok(await s.ev(() => __layout.get().zones.right.tabs.includes('properties')) && await page.locator('[data-zone-el="right"] [data-pr=panel]').isVisible(), 'the panel is a tab of the right column and is shown');
  ok((await secs()).join() === 'Background,Audio,Camera', `sections: Background, Audio, Camera; Stage is hidden while nothing plugs in (${(await secs()).join()})`);
  ok(await s.ev(() => __studio.registry.list('slots', (d) => d.slot === 'properties.section').map((d) => d.id + ':' + d.order).join()) === 'properties.section.stage:10,properties.section.background:20,properties.section.audio:30,properties.section.camera:40', 'the sections are slot items of properties.section (id, order)');
  await s.shot(`${prefix}_1_panel.png`);

  // ---- 2. Stage: a slot only
  await s.ev(() => { const r = __studio.registry; r._put(r.slots, 'slots', { id: 'test.stage', slot: 'properties.stage', order: 1, component: () => 'stage form' }); });
  await s.settle(300);
  ok((await secs()).join() === 'Stage,Background,Audio,Camera' && await page.locator('[data-pr=stage]').innerText() === 'stage form', 'Stage appears once something plugs into properties.stage');
  await s.ev(() => __studio.registry.remove('slots', 'test.stage')); await s.settle(300);
  ok((await secs()).join() === 'Background,Audio,Camera', 'Stage hides again when the item is removed');

  // ---- 3. Background: modes, one undo step per edit
  let u0 = await U();
  ok(await page.locator('[data-pr=background] .seg button.on').innerText() === 'Default' && await page.locator('[data-pr=bg-color]').count() === 0, 'Background starts in Default: no colour field');
  await page.locator('[data-pr=background] .seg button', { hasText: 'Colour' }).click(); await s.settle(200);
  ok(await st('backgroundMode') === 'color' && await st('background') === 0x101820 && await U() === u0 + 1, 'mode Colour: settings.backgroundMode + background written as ONE undo step');
  await page.locator('[data-pr=bg-color]').fill('#336699'); await s.settle(200);
  ok(await st('background') === 0x336699 && await U() === u0 + 2, 'colour edit: settings.background, one more step');
  await page.locator('[data-pr=background] .seg button', { hasText: 'Image' }).click(); await s.settle(200);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-pr=bg-upload]').click()]);
  await fc.setFiles({ name: 'bg.png', mimeType: 'image/png', buffer: PNG }); await s.settle(600);
  ok(/^data:image\//.test(await st('backgroundImage') || '') && await st('backgroundMode') === 'image' && /url\(/.test(await page.locator('[data-pr=bgprev]').getAttribute('style')), 'Image: upload writes settings.backgroundImage, mode image, the preview shows it');
  ok(await st('background') === 0x336699, 'the colour stays behind the image');
  const u1 = await U();
  await undo(); ok(await st('backgroundImage') === undefined && await st('backgroundMode') === 'image', 'undo: the upload is one step (image gone, mode still image)');
  await undo(); ok(await st('backgroundMode') === 'color', 'undo: the switch to Image is one step');
  await undo(2); ok(await st('backgroundMode') === undefined && await st('background') === undefined && await U() === u0, 'undo: back to the untouched background');
  ok(u1 >= u0 + 4, 'every edit was its own step');
  // the UI editor's Background tab is the same editor
  await page.locator('[data-pr=background] .seg button', { hasText: 'Colour' }).click(); await s.settle(200);
  await s.ev(() => { __studio.adapter.ui = { sample: { progress: 0.6 } }; __studio.run('uiedit.background'); });
  await s.settle(600);
  const same = await page.locator('[data-ue=bg] [data-pr=background] .seg button.on').innerText().catch(() => '');
  ok(same === 'Colour', `UI editor Background tab renders the same editor and shows the same mode (${same || 'not found'})`);
  await page.locator('[data-ue=bg] .seg button', { hasText: 'Default' }).click(); await s.settle(200);
  ok(await st('backgroundMode') === 'default', 'editing there writes the same keys (settings.backgroundMode)');
  await page.locator('[data-ue=close]').click(); await s.settle(300);
  ok(await page.locator('[data-pr=background] .seg button.on').innerText() === 'Default', 'the Properties panel followed');
  await page.locator('[data-pr=bg-reset]').click(); await s.settle(200);
  ok(await st('backgroundMode') === undefined && await page.locator('[data-pr=bg-reset]').count() === 0, 'reset removes the three keys');

  // ---- 4. Audio
  u0 = await U();
  await keyOn('[data-pr=audio] .slider .track >> nth=0', 'ArrowLeft');
  ok(await st('audio.masterVolume') === 0.95 && await U() === u0 + 1, 'master volume: settings.audio.masterVolume, one undo step');
  await undo(); ok(await st('audio.masterVolume') === undefined, 'undo restores it');
  ok(await page.locator('[data-pr-sfx]').count() === 3 && (await page.locator('[data-pr=sfx]').innerText()).includes('Win jingle'), 'the per-SFX list comes from adapter.audioEvents (3 events)');
  u0 = await U();
  await keyOn('[data-pr-sfx=tap] .track', 'ArrowLeft'); await keyOn('[data-pr-sfx=tap] .track', 'ArrowLeft');
  ok(JSON.stringify(await st('audio.sfx')) === '{"tap":0.9}' && await U() === u0 + 1, 'per-SFX volume: settings.audio.sfx.tap (two quick nudges merge into one step)');
  await page.waitForTimeout(1000);
  await keyOn('[data-pr-sfx=win] .track', 'Home');
  ok(JSON.stringify(await st('audio.sfx')) === '{"tap":0.9,"win":0}' && await U() === u0 + 2, 'another event is another step');
  await page.locator('[data-pr-sfx=tap] .iconbtn').click(); await s.settle(150);
  ok(JSON.stringify(await st('audio.sfx')) === '{"win":0}', 'the reset button of one event removes only that entry');
  await undo(3); ok(await st('audio.sfx') === undefined, 'undo back to no settings.audio.sfx');
  // uploaded BGM
  u0 = await U();
  const [fa] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-pr=bgm-import]').click()]);
  await fa.setFiles({ name: 'tune.mp3', mimeType: 'audio/mpeg', buffer: Buffer.alloc(2048, 1) }); await s.settle(400);
  ok(/^data:audio\/mpeg;base64,/.test(await st('audio.bgmData') || '') && await st('audio.bgmName') === 'tune.mp3' && await U() === u0 + 1 && /tune\.mp3 · 2 KB/.test(await page.locator('[data-pr=bgm-name]').innerText()), 'BGM upload: audio.bgmData + bgmName, one step, shown by name and size');
  await page.locator('[data-pr=bgm-clear]').click(); await s.settle(200);
  ok(await st('audio.bgmData') === undefined && await st('audio.bgmName') === undefined, 'remove BGM clears both keys');
  u0 = await U();
  const [fb] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-pr=bgm-import]').click()]);
  await fb.setFiles({ name: 'huge.mp3', mimeType: 'audio/mpeg', buffer: Buffer.alloc(3 * 1024 * 1024 + 1, 1) }); await s.settle(500);
  ok(await st('audio.bgmData') === undefined && await U() === u0 && /larger than 3 MB/.test(await s.ev(() => document.body.innerText)), 'a BGM over 3 MB is refused with a message and nothing is written');

  // ---- 5. Camera: the renderer follows
  const c0 = await MR();
  ok(c0.created === 1 && await page.locator('[data-pr=camera]').isVisible() && await page.locator('[data-pr=cam-reset]').isDisabled(), 'Camera shows the game camera (default storage); reset is disabled while nothing is overridden');
  ok(await page.locator('[data-pr=camera] .seg button.on').innerText() === 'Perspective' && /^50/.test(await page.locator('[data-pr=camera] .slider input').first().inputValue()), 'it starts from adapter.camera.defaults / renderer.gameCamera() (perspective, FOV 50)');
  u0 = await U();
  await keyOn('[data-pr=camera] .slider .track', 'ArrowRight');
  const cam1 = await st('camera');
  ok(cam1 && cam1.fov === 50.5 && cam1.position[1] === 6 && await U() === u0 + 1, 'FOV edit: settings.camera holds the whole Cam, ONE undo step');
  let m = await MR();
  ok(m.setCamera === 1 && m.lastCamera.fov === 50.5 && m.created === 1, 'the renderer got setCamera(cam) live (no rebuild)');
  await typed('[data-pr=camera] .pr-xyz >> nth=0 >> input >> nth=1', 8.5);
  ok((await st('camera')).position[1] === 8.5 && await U() === u0 + 2, 'position Y: typed value, a second step');
  await typed('[data-pr=camera] .pr-xyz >> nth=1 >> input >> nth=0', 270);
  ok((await st('camera')).rotation[0] === -90, 'rotation 270 is wrapped to -90 by the Cam normalizer');
  await typed('[data-pr=camera] .pr-xyz.two input >> nth=1', 500);
  ok((await st('camera')).far === 500, 'far plane');
  ok(await page.locator('[data-pr=cam-reset]').isEnabled(), 'reset is enabled once the camera is overridden');
  const u2 = await U();
  await page.locator('[data-pr=camera] .seg button', { hasText: 'Orthographic' }).click(); await s.settle(500);
  m = await MR();
  ok((await st('camera')).projection === 'orthographic' && await U() === u2 + 1, 'projection: one step');
  ok(m.created === 2 && m.dispose === 1, `setCamera answered false: the viewport disposed the renderer and created it again (created ${m.created}, disposed ${m.dispose})`);
  ok(await s.ev(() => __studio.vp.gameRenderer.gameCamera().projection) === 'orthographic', 'the new renderer was built from the settings (orthographic)');
  ok(/Ortho size/.test(await page.locator('[data-pr=camera]').innerText()) && !/Field of view/.test(await page.locator('[data-pr=camera]').innerText()), 'orthographic shows the ortho size instead of FOV');
  await s.shot(`${prefix}_5_camera.png`);
  await undo(); await s.settle(300);
  m = await MR();
  ok((await st('camera')).projection === 'perspective' && m.created === 3 && await s.ev(() => __studio.vp.gameRenderer.gameCamera().projection) === 'perspective', 'undo of the projection rebuilds the renderer again');
  await page.locator('[data-pr=cam-reset]').click(); await s.settle(300);
  ok(await st('camera') === undefined && (await MR()).lastCamera.fov === 50 && (await page.locator('[data-pr=cam-reset]').isDisabled()), 'reset removes settings.camera and the renderer goes back to the game\'s camera');
  await undo(); ok((await st('camera')).far === 500, 'undo of the reset brings the override back');
  await undo(5);

  // ---- 6. a game that keeps its camera under its own keys (adapter.camera.fromSettings / toSettings)
  await s.ev(() => {
    const A = __studio.adapter; window.__cam0 = A.camera;
    A.camera = {
      defaults: { projection: 'perspective', position: [0, 8, -3], rotation: [3.3, 0, 0], fov: 60 },
      fromSettings: (x) => { const g = (x && x.game) || {}; return { position: [g.camX, g.camY, g.camZ], fov: g.camFov }; },
      toSettings: (c) => ({ 'game.camX': c.position[0], 'game.camY': c.position[1], 'game.camZ': c.position[2], 'game.camFov': c.fov }),
    };
    __studio.emit('registry');
  });
  await s.settle(400);
  u0 = await U();
  ok(/^60/.test(await page.locator('[data-pr=camera] .slider input').first().inputValue()), 'mapped camera: the panel shows the game\'s defaults through fromSettings');
  await keyOn('[data-pr=camera] .slider .track', 'ArrowRight');
  ok(await st('game.camFov') === 60.5 && await st('game.camY') === 8 && await st('camera') === undefined && await U() === u0 + 1, 'mapped camera: one edit writes the game\'s own keys (game.camFov, game.camY ...) as ONE step, not settings.camera');
  await undo();
  await s.ev(() => { __studio.adapter.camera = window.__cam0; __studio.emit('registry'); }); await s.settle(300);

  // ---- 7. a section without its hook hides
  await s.ev(() => { const A = __studio.adapter; window.__cam0 = A.camera; window.__ae0 = A.audioEvents; delete A.camera; delete A.audioEvents; __studio.emit('registry'); });
  await s.settle(400);
  ok((await secs()).join() === 'Background,Audio' && await page.locator('[data-pr=sfx]').count() === 0, 'without adapter.camera the Camera section is gone; without adapter.audioEvents the per-SFX list is gone (Audio keeps master / BGM / SFX volume)');
  await s.ev(() => { const A = __studio.adapter; A.camera = window.__cam0; A.audioEvents = window.__ae0; __studio.emit('registry'); }); await s.settle(400);
  ok((await secs()).join() === 'Background,Audio,Camera' && await page.locator('[data-pr-sfx]').count() === 3, 'hooks back: both return');

  // ---- 8. roles: the panel is for PLA only; a section item with roles follows the role
  await s.ev(() => { const r = __studio.registry; r._put(r.slots, 'slots', { id: 'test.dev', slot: 'properties.section', order: 5, roles: ['dev'], component: () => 'DEV-ONLY' }); r._put(r.slots, 'slots', { id: 'test.ve', slot: 'properties.section', order: 6, roles: ['ve'], component: () => 'VE-ONLY' }); });
  for (const role of ['ua', 've']) {            // Properties is a PLA (dev) panel: the other roles do not get it at all
    await page.click(`[data-role-opt="${role}"]`); await s.settle(500);
    ok(await page.locator('[data-pr=panel]').count() === 0, `role ${role}: the Properties panel is not shown (PLA only)`);
  }
  await page.click('[data-role-opt="dev"]'); await s.settle(500);
  {
    const text = await page.locator('[data-pr=panel]').innerText();
    ok(await page.locator('[data-pr=panel]').isVisible() && (await secs()).join() === 'Background,Audio,Camera' && text.includes('DEV-ONLY') && !text.includes('VE-ONLY'), 'role dev (PLA): Properties and its three sections are shown; the dev-only item is shown, the ve-only item is hidden');
  }
  await s.ev(() => { __studio.registry.remove('slots', 'test.dev'); __studio.registry.remove('slots', 'test.ve'); });

  ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).join(' | ')})`);
} finally { await s.close(); }
console.log(`properties_ui_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
