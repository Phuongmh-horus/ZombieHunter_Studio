// Video editor module in the studio (mock game build): the VE role sees the panel (dock Right) and the top-bar Record button, UA / Dev see neither and are not affected by a stored
// override; Hide UI keeps only the canvas of the PlayTest frame; the hand cursor follows the pointer with its pivot; the camera override is local (never in the project) and reaches the
// PlayTest through the slot `playtest.settings`; Record runs the real WebCodecs recorder (downloads are caught): countdown, frames from the game loop, a valid video file, file name from
// the project name, refusal with a clear message where Region Capture is missing.
//   node tools/ve_ui_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/ve';
const file = 'scratch/dev_mock_ve.html';
fs.mkdirSync('scratch', { recursive: true });
const b = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', file, '--game', 'src/game-mock/index.js'], { encoding: 'utf8' });
if (b.status !== 0) { console.log('FAIL build of the mock-game studio\n' + (b.stdout || '') + (b.stderr || '')); process.exit(1); }

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) n++; else process.exitCode = 1; console.log((c ? 'ok   ' : 'FAIL ') + m); };

// the recorder is the real one (WebCodecs in the test browser); only the download is caught: name, blob URL, and the bytes for a check
const catchDownloads = () => {
  const F = window.__fake = { downloads: [] };
  HTMLAnchorElement.prototype.click = function () { if (this.download) F.downloads.push({ name: this.download, href: this.href }); };
};
/** a caught file (index k, negative from the end) played back by the browser: { w, h, dur, bytes } */
const played = (s, k = -1) => s.ev(async (i) => {
  const d = __fake.downloads.at(i), b = await (await fetch(d.href)).blob(), v = document.createElement('video');
  v.muted = true; v.src = URL.createObjectURL(b);
  await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('the browser cannot read ' + d.name)); });
  return { w: v.videoWidth, h: v.videoHeight, dur: v.duration, bytes: b.size };
}, k);

const ready = (page) => page.waitForFunction(() => { const el = document.querySelector('[data-fs=playtest-screen]'); return el && el.querySelector('canvas') && !document.querySelector('.pt-loading'); }, null, { timeout: 20000 });
const store = (s) => s.ev(() => JSON.parse(localStorage.getItem('zombie_hunter.ve.v1') || 'null'));

// ---------------------------------------------------------------------------------------------------------------- VE role
const s = await openStudio({ file, level: '1', lang: 'en', role: 've', init: catchDownloads });
const { page } = s;
const created = () => s.ev(() => globalThis.__mockRenderer.created);
const typed = async (sel, v) => { const el = page.locator(sel); await el.click(); await el.fill(String(v)); await el.press('Enter'); await s.settle(150); };
try {
  await s.settle(500);
  const reg = await s.ev(() => { const r = __studio.registry, p = r.panels.get('videoeditor'), tb = r.topbar.get('videoeditor.record'), c = r.commands.get('ve.record'); return { p: p && [p.slot, p.roles.join()], tb: tb && tb.roles.join(), c: c && c.roles.join(), slot: r.slots.get('videoeditor.settings')?.slot, owner: p && p.owner }; });
  ok(reg.p && reg.p[0] === 'inspector' && reg.p[1] === 've,dev' && reg.tb === 've,dev' && reg.c === 've,dev' && reg.slot === 'playtest.settings' && reg.owner === 'videoeditor', `registered: panel (inspector, roles ve + PLA), top-bar item, command ve.record, slot playtest.settings (${JSON.stringify(reg)})`);
  ok(await page.locator('.topbar [data-ve=record]').count() === 1, 'top-bar Record button');
  ok(await s.ev(() => __layout.get().zones.right.tabs.includes('videoeditor')), 'the panel is docked Right');
  await s.ev(() => __studio.run('module.videoeditor.open')); await s.settle(300);
  ok(await page.locator('[data-ve=panel]').isVisible(), 'command module.videoeditor.open shows the panel');
  await s.shot(`${prefix}_panel.png`);

  // ---- hide UI (needs the PlayTest frame)
  await s.ev(() => __studio.run('playtest.tab')); await ready(page); await s.settle(300);
  const vis = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).visibility);
  ok(await page.locator('[data-fs=playtest-screen] > *:not(canvas)').count() > 0 && await vis('[data-fs=playtest-screen] > *:not(canvas)') === 'visible', 'the frame holds more than the canvas (HUD) and it shows');
  await page.locator('[data-ve=panel] .toggle').first().click(); await s.settle(200);
  ok(await s.ev(() => document.body.classList.contains('ve-hideui')) && (await store(s)).hideUi === true, 'Hide UI: body class ve-hideui, saved in zombie_hunter.ve.v1');
  ok(await vis('[data-fs=playtest-screen] > *:not(canvas)') === 'hidden' && await vis('[data-fs=playtest-screen] canvas') === 'visible', 'Hide UI hides everything in the frame but the canvas');
  ok(await s.ev(() => getComputedStyle(document.querySelector('.topbar')).visibility) === 'visible', 'the rest of the studio stays');
  await page.locator('[data-ve=panel] .toggle').first().click(); await s.settle(150);
  ok(await vis('[data-fs=playtest-screen] > *:not(canvas)') === 'visible', 'Hide UI off shows it again');

  // ---- hand
  const box = await page.locator('[data-fs=playtest-screen]').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.locator('[data-ve=hand] .toggle').first().click(); await s.settle(150);
  ok(await s.ev(() => document.body.classList.contains('ve-handon')), 'hand on: body class ve-handon');
  await page.mouse.move(cx, cy); await s.settle(100);
  const hand = () => page.locator('.ve-hand').evaluate((el) => ({ d: el.style.display, l: parseFloat(el.style.left), t: parseFloat(el.style.top), tf: el.style.transform, src: el.getAttribute('src'), w: el.style.width }));
  let h = await hand();
  ok(h.d === 'block' && Math.abs(h.l - cx) < 1.5 && Math.abs(h.t - cy) < 1.5 && /^data:image\/svg/.test(h.src) && h.w === '96px', `the hand follows the pointer over the frame (${h.l},${h.t} for ${cx},${cy}) with the default image`);
  ok(/translate\(-20%, -10%\)/.test(h.tf), `the pivot [0.2, 0.1] offsets the image (${h.tf})`);
  ok(await s.ev(() => getComputedStyle(document.querySelector('[data-fs=playtest-screen] canvas')).cursor) === 'none', 'the real cursor is hidden on the frame');
  await page.mouse.down(); h = await hand();
  ok(/scale\(0?\.84\)/.test(h.tf), 'pressed: the same image shrinks when there is no pressed image');
  await page.mouse.up();
  await page.mouse.move(box.x - 30, cy); await s.settle(100);
  ok((await hand()).d === 'none', 'outside the frame the hand hides');
  await page.mouse.move(cx, cy);
  await page.locator('[data-ve=pivot-normal]').click();
  await page.waitForSelector('[data-ve=pivot]');
  const pb = await page.locator('.ve-pivot-box').boundingBox();
  await page.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await page.locator('[data-ve=pivot-ok]').click(); await s.settle(200);
  ok(eq2((await store(s)).hand.pn, [0.5, 0.5]), `pivot popup: clicking the middle sets [0.5, 0.5] (${JSON.stringify((await store(s)).hand.pn)})`);
  await page.mouse.move(cx + 3, cy + 3); await s.settle(80);
  ok(/translate\(-50%, -50%\)/.test((await hand()).tf), 'the new pivot is used');
  await page.locator('[data-ve=hand] .toggle').first().click(); await s.settle(150);
  ok(await s.ev(() => !document.body.classList.contains('ve-handon')) && (await hand()).d === 'none', 'hand off');

  // ---- camera override: local, reaches the playtest, never the project
  const settingsCam = () => s.ev(() => JSON.stringify(__studio.settings.camera ?? null));
  const cam0 = await settingsCam(), c0 = await created();
  ok(/project camera|camera của project/i.test(await page.locator('[data-ve=cam-state]').innerText()), 'without an override the panel says the project camera is used');
  await typed('[data-pr=ve-camera] .pr-xyz >> nth=0 >> input >> nth=0', 3.5); await s.settle(1100);
  const sv = await store(s);
  ok(sv.cams[0].cam.position && sv.cams[0].cam.position[0] === 3.5 && sv.cams[0].cam.projection, `the override is stored as a complete Cam in zombie_hunter.ve.v1 (x ${sv.cams[0].cam.position && sv.cams[0].cam.position[0]})`);
  ok(await settingsCam() === cam0, 'the project camera is untouched');
  ok(await s.ev(() => __mockLive.built.camera && __mockLive.built.camera.position[0]) === 3.5 && await created() > c0, 'the PlayTest tab was rebuilt with the override (slot playtest.settings)');
  ok(/riêng|of its own/i.test(await page.locator('[data-ve=cam-state]').innerText()), 'the panel says the camera is a local override');
  // a path the game declares live goes to setLiveSettings: no rebuild
  await s.ev(() => { globalThis.__lp = __studio.adapter.liveSettingPaths; __studio.adapter.liveSettingPaths = ['camera']; });
  const calls = await s.ev(() => __mockLive.calls), c1 = await created();
  await typed('[data-pr=ve-camera] .pr-xyz >> nth=0 >> input >> nth=0', 4.5); await s.settle(1000);
  ok(await created() === c1 && await s.ev(() => __mockLive.calls) === calls + 1, 'a camera change on a live path is applied with setLiveSettings (no rebuild)');
  await s.ev(() => { __studio.adapter.liveSettingPaths = globalThis.__lp; });
  await page.locator('[data-pr=ve-cam-reset]').click(); await s.settle(1100);
  const gameDefault = await s.ev(() => JSON.parse(JSON.stringify(__studio.adapter.camera.defaults)));
  const resetCam = (await store(s)).cams[0].cam;
  ok(resetCam.position.join() === gameDefault.position.join() && resetCam.fov === gameDefault.fov && await s.ev(() => __mockLive.built.camera === undefined || __mockLive.built.camera.position[0] !== 4.5), 'reset puts the original camera of the game back (adapter.camera.defaults), not the 4.5 edit');
  // the Scene link
  await page.locator('[data-ve=cam-scene]').click(); await s.settle(300);
  ok(/Scene/.test(await page.locator('.toast').last().innerText()) && eq2((await store(s)).cams[0].cam, resetCam), 'Take from the Scene view without the 3D view: a message, the camera is not changed');
  await s.ev(() => __studio.run('scene.mode.3d')); await s.settle(1200);
  await page.locator('[data-ve=cam-scene]').click(); await s.settle(400);
  const fromScene = (await store(s)).cams[0].cam;
  ok(fromScene.position && fromScene.projection === 'perspective' && await settingsCam() === cam0, `Take from the Scene view (3D) copies the view as the override (${JSON.stringify(fromScene.position)}), not into the project`);
  await page.locator('[data-pr=ve-cam-reset]').click(); await s.settle(300);

  // ---- camera list: add / select / rename / remove, Camera 1 stays
  ok(await page.locator('[data-ve=cam-remove]').isDisabled(), 'Camera 1 cannot be removed');
  await page.locator('[data-ve=cam-add]').click(); await s.settle(400);
  ok((await store(s)).cams.length === 2 && await page.locator('[data-ve=cam-select] option').count() === 2 && await page.locator('[data-ve=cam-select] select').inputValue() === 'c2', 'Add camera: Camera 2, selected');
  ok(await s.ev(() => __studio.service('ve.cams')().map((c) => c.name).join()) === 'Camera 1,Camera 2', 'service ve.cams lists the cameras (the PlayTest dropdown)');
  await page.locator('[data-ve=cam-name]').fill('Top'); await page.locator('[data-ve=cam-name]').blur(); await s.settle(300);
  ok((await store(s)).cams[1].name === 'Top', 'rename');
  await page.locator('[data-ve=cam-remove]').click(); await s.settle(300);
  ok((await store(s)).cams.length === 1 && await page.locator('[data-ve=cam-select] select').inputValue() === 'c1', 'Remove camera: back to Camera 1');

  // ---- record (the real recorder: WebCodecs from the game loop)
  const fake = () => s.ev(() => ({ downloads: __fake.downloads, stats: globalThis.__recorderStats || null }));
  await s.ev(() => __studio.patch('ad', 'title', 'My Game: Šmash 7'));
  await s.ev(() => __studio.run('playtest.tab')); await s.settle(300);   // close the tab: Record opens it again
  ok(await page.locator('[data-fs=playtest-screen]').count() === 0, 'the PlayTest tab is closed before recording');
  const rb = page.locator('.topbar [data-ve=record]');
  await rb.click();
  await page.waitForFunction(() => document.querySelector('.topbar [data-ve=record]').getAttribute('data-state') === 'count', null, { timeout: 5000 });
  const seen = [];
  const dl = Date.now() + 20000;
  while (Date.now() < dl && (await rb.getAttribute('data-state')) !== 'rec') { const tx = (await rb.innerText()).trim(); if (/^\d$/.test(tx) && seen.at(-1) !== tx) seen.push(tx); await page.waitForTimeout(80); }
  ok(await rb.getAttribute('data-state') === 'rec' && seen.join() === '3,2,1', `3 second countdown on the button (${seen.join(',')}), then recording`);
  ok(await page.locator('[data-fs=playtest-screen] canvas').count() === 1, 'Record revealed the PlayTest tab and waited for the running ad');
  ok(await rb.innerText().then((x) => /Dừng|Stop/.test(x)) && await page.locator('[data-ve=panel] [data-ve=record]').getAttribute('data-state') === 'rec', 'the button (top bar and panel) turns into Stop');
  await page.waitForFunction(() => globalThis.__recorderStats && globalThis.__recorderStats.frames >= 10, null, { timeout: 20000 });
  ok((await fake()).stats.frames >= 10, 'frames come from the game loop (the recorder tap of the ad runtime)');
  const stopAndWait = async () => { await rb.click(); await page.waitForFunction(() => document.querySelector('.topbar [data-ve=record]').getAttribute('data-state') === 'idle', null, { timeout: 60000 }); await s.settle(200); };
  await stopAndWait();
  let f = await fake();
  ok(await rb.getAttribute('data-state') === 'idle' && f.downloads.length === 1, 'Stop ends the recording and downloads once');
  const nm = f.downloads[0].name, ext = nm.split('.').pop();
  ok(/^Movie_001\.(mp4|webm)$/.test(nm), `file name from the wildcard template <Recorder>_<Take> (${nm})`);
  ok(!/pirate/i.test(nm) && /^blob:/.test(f.downloads[0].href), 'no game name in the file, a blob URL');
  const v1 = await played(s);
  ok(v1.w > 50 && v1.h > v1.w && v1.dur > 0.2 && v1.bytes > 1000, `the browser plays the file back (${v1.w}x${v1.h}, ${v1.dur.toFixed(2)} s)`);
  ok(new RegExp(ext).test(await page.locator('.toast').last().innerText()), 'a toast confirms the saved file');
  // a second run
  await rb.click(); await page.waitForFunction(() => document.querySelector('.topbar [data-ve=record]').getAttribute('data-state') === 'rec', null, { timeout: 20000 });
  await page.waitForFunction(() => globalThis.__recorderStats.frames >= 5, null, { timeout: 20000 });
  await stopAndWait();
  ok((await fake()).downloads.length === 2, 'second recording downloads too');
  // ---- Recorder panel: 2 recorders at once (Game View + Targeted Camera 2 at 480p): two files from one run, a tab is duplicated for camera 2
  await s.ev(() => window.__layout.reveal('videoeditor')); await s.settle(300);          // Video and Recorder share the right column: the camera list lives in the Video tab
  await page.locator('[data-ve=cam-add]').click(); await s.settle(300);
  await s.ev(() => window.__layout.reveal('recorder')); await s.settle(300);
  await page.locator('[data-rc=add]').click(); await s.settle(300);
  ok(await page.locator('[data-rc=item]').count() === 2 && await page.locator('[data-rc=item]').nth(1).innerText().then((x) => x.trim() === 'Movie (1)'), 'Add Recorder makes "Movie (1)"');
  await page.locator('[data-rc=form] select').first().selectOption('camera'); await s.settle(200);
  await page.locator('[data-rc=camera] select').selectOption('c2'); await s.settle(200);
  await page.locator('[data-rc=res] select').selectOption('480'); await s.settle(200);
  ok(await page.locator('[data-rc=warn-mp4]').count() === (ext === 'webm' ? 1 : 0), `the MP4 warning shows only when this browser cannot encode H.264 (${ext})`);
  const rs = JSON.parse(await s.ev(() => localStorage.getItem('zombie_hunter.recorder.v1')));
  ok(rs.items.length === 2 && rs.items[1].source === 'camera' && rs.items[1].camId === 'c2' && rs.items[1].res === '480' && rs.fps === 30, 'stored under zombie_hunter.recorder.v1');
  await rb.click(); await page.waitForFunction(() => document.querySelector('.topbar [data-ve=record]').getAttribute('data-state') === 'rec', null, { timeout: 25000 });
  ok(await s.ev(() => __studio.registry.panels.has('playtest@2')) && await page.locator('[data-fs=playtest-screen][data-inst="playtest@2"] canvas').count() === 1, 'camera 2 is recorded from its own duplicated tab (a view of the same run)');
  await page.waitForFunction(() => globalThis.__recorderStats.frames >= 5, null, { timeout: 20000 });
  await stopAndWait();
  f = await fake();
  const names = f.downloads.slice(-2).map((d) => d.name).sort();
  ok(names.join() === `Movie_(1)_001.${ext},Movie_003.${ext}`, `two files named by their wildcards, Take counted up (${names.join()})`);
  const side = await played(s, f.downloads.findIndex((d) => d.name.startsWith('Movie_(1)')) - f.downloads.length);
  ok(side.w === 480 && side.h === 854, `camera 2 file at 480p, the frame aspect snapped to 9:16 (${side.w}x${side.h})`);
  ok(JSON.parse(await s.ev(() => localStorage.getItem('zombie_hunter.recorder.v1'))).items.map((i) => i.take).join() === '4,2', 'Take Number goes up after the run');
  await s.ev(() => window.__layout.close('playtest@2')); await s.settle(300);
  await page.locator('[data-rc=item]').nth(1).locator('[data-rc=on]').uncheck({ force: true });
  await s.ev(() => { const el = [...document.querySelectorAll('[data-rc=item]')][1]; el.click(); }); await s.settle(200);
  await page.locator('[data-rc=fileName]').fill('<Project>-<Frame Rate>fps-<Camera>'); await page.locator('[data-rc=fileName]').blur(); await s.settle(200);
  ok(/^My_Game_Smash_7-30fps-Camera_2\.(mp4|webm)$/.test(await page.locator('[data-rc=preview]').innerText()), `file name preview expands wildcards (${await page.locator('[data-rc=preview]').innerText()})`);

  // typing in a name field: every character lands and the field keeps the focus (it used to be re-created after each character)
  await page.locator('[data-rc=name]').click(); await page.locator('[data-rc=name]').fill('');
  await page.keyboard.type('Gameplay 2', { delay: 25 });
  ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.rc === 'name') && await page.locator('[data-rc=name]').inputValue() === 'Gameplay 2', 'typing a recorder name keeps the focus: all characters land');
  await page.keyboard.press('Enter'); await s.settle(200);
  ok(await page.locator('[data-rc=item]').nth(1).innerText().then((x) => x.trim() === 'Gameplay 2'), 'Enter commits the recorder name');
  await page.locator('[data-rc=fileName]').click(); await page.locator('[data-rc=fileName]').fill(''); await page.keyboard.type('take-<Take>', { delay: 25 });
  ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.rc === 'fileName') && await page.locator('[data-rc=fileName]').inputValue() === 'take-<Take>', 'typing the file name keeps the focus too');
  await page.locator('[data-rc=name]').click(); await s.settle(200);
  ok(await page.locator('[data-rc=preview]').innerText().then((x) => /^take-\d+\.(mp4|webm)$/.test(x)), 'the file name is committed when the field loses focus');

  // ---- Output File > Path: the folder is asked at the first STOP, remembered, and the files are written there (a fake directory handle; no download)
  await s.ev(() => {
    const files = new Map(), D = window.__dir = { picks: 0, files, perm: 0 };
    const dir = {
      name: 'FakeOut',
      async queryPermission() { return 'granted'; }, async requestPermission() { D.perm++; return 'granted'; },
      async getFileHandle(n, o) { if (!files.has(n)) { if (!(o && o.create)) throw new DOMException('x', 'NotFoundError'); files.set(n, null); } return { async createWritable() { const parts = []; return { async write(b) { parts.push(b); }, async close() { files.set(n, new Blob(parts)); } }; } }; },
    };
    window.showDirectoryPicker = async () => { D.picks++; return dir; };
  });
  await s.ev(() => window.__layout.reveal('recorder')); await s.settle(300);
  ok(await page.locator('[data-rc=dir]').first().innerText().then((x) => /Chưa chọn|Not chosen/.test(x)), 'Output File > Path: no folder chosen yet');
  const dl0 = (await fake()).downloads.length;
  await rb.click(); await page.waitForFunction(() => document.querySelector('.topbar [data-ve=record]').getAttribute('data-state') === 'rec', null, { timeout: 25000 });
  await page.waitForFunction(() => globalThis.__recorderStats.frames >= 5, null, { timeout: 20000 });
  await stopAndWait();
  let D = await s.ev(() => ({ picks: __dir.picks, names: [...__dir.files.keys()], sizes: [...__dir.files.values()].map((b) => b && b.size) }));
  ok(D.picks === 1 && D.names.length === 1 && D.sizes[0] > 1000 && (await fake()).downloads.length === dl0, `no folder yet: STOP asks for one, writes the file there and downloads nothing (${D.names})`);
  ok(await page.locator('[data-rc=dir]').first().innerText().then((x) => x.trim() === 'FakeOut') && /FakeOut/.test(await page.locator('.toast').last().innerText()), 'the folder is shown in the panel and in the toast');
  await rb.click(); await page.waitForFunction(() => document.querySelector('.topbar [data-ve=record]').getAttribute('data-state') === 'rec', null, { timeout: 25000 });
  await page.waitForFunction(() => globalThis.__recorderStats.frames >= 5, null, { timeout: 20000 });
  await stopAndWait();
  D = await s.ev(() => ({ picks: __dir.picks, names: [...__dir.files.keys()] }));
  ok(D.picks === 1 && D.names.length === 2 && new Set(D.names).size === 2, `the next take reuses the saved folder without asking (${D.names})`);
  await page.locator('[data-rc=dir-clear]').click(); await s.settle(200);
  ok(await page.locator('[data-rc=dir]').first().innerText().then((x) => /Chưa chọn|Not chosen/.test(x)), 'Clear forgets the folder');

  await s.ev(() => { delete window.showDirectoryPicker; });   // no folder API from here on: the file is downloaded
  await page.locator('[data-rc=item]').first().click(); await s.settle(200);
  ok(await page.locator('[data-rc=dir]').first().innerText().then((x) => /không chọn được thư mục|cannot pick a folder/.test(x)), 'without the folder API the panel says the file goes to the downloads folder');
  // ---- the PlayTest tab in its own window: recording still finds the frame (it lives in the popup's document)
  const where = await s.ev(() => { const l = __layout.get(); return { zone: Object.keys(l.zones).find((z) => l.zones[z].tabs.includes('playtest')) || null }; });
  await s.ev(() => window.__layout.reveal('playtest')); await s.settle(400);
  const detachBtn = where.zone ? page.locator(`[data-zone-el="${where.zone}"] .dz-acts [data-tip^="Open in its own window"]`) : page.locator('.fw[data-float="playtest"] [data-tip^="Open in its own window"]');
  const [pop] = await Promise.all([page.context().waitForEvent('page', { timeout: 8000 }), detachBtn.first().click()]);
  await pop.waitForLoadState('domcontentloaded'); await s.settle(800);
  ok(await page.locator('[data-fs=playtest-screen]').count() === 0 && await pop.locator('[data-fs=playtest-screen]').count() === 1, 'the PlayTest frame is only in the popup window');
  await rb.click(); await page.waitForFunction(() => document.querySelector('.topbar [data-ve=record]').getAttribute('data-state') === 'rec', null, { timeout: 25000 });
  ok(await s.ev(() => !document.querySelector('.toast.warning, .toast.error') || !/PlayTest/.test([...document.querySelectorAll('.toast')].map((x) => x.innerText).join())), 'recording starts with the tab in a popup (no "cannot open the PlayTest frame")');
  await page.waitForFunction(() => globalThis.__recorderStats.frames >= 5, null, { timeout: 20000 });
  await stopAndWait();
  f = await fake();
  const popFile = f.downloads.at(-1);
  ok(f.downloads.length === dl0 + 1 && /^Movie_\d+\.(mp4|webm)$/.test(popFile.name), `the take from the popup is saved (${popFile && popFile.name})`);
  const pv = await played(s);
  ok(pv.w > 50 && pv.h > 50 && pv.dur > 0.1, `... and plays back (${pv.w}x${pv.h}, ${pv.dur.toFixed(2)} s)`);
  await pop.close(); await s.settle(300);
  ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 2).join(' | ')})`);
} finally { await s.close(); }

// A failed folder write must download the video and must not claim it was saved to that folder.
{
  const r = await openStudio({ file, level: '1', lang: 'en', role: 've', init: catchDownloads });
  try {
    await r.ev(() => {
      window.showDirectoryPicker = async () => ({
        name: 'UnavailableFolder', queryPermission: async () => 'granted',
        async getFileHandle(n, o) { if (!o?.create) throw new DOMException('missing', 'NotFoundError'); throw new Error('folder write denied'); },
      });
      __layout.reveal('recorder');
    });
    await r.page.locator('[data-rc=res] select').selectOption('240');
    const button = r.page.locator('.topbar [data-ve=record]');
    await button.click();
    await r.page.waitForFunction(() => document.querySelector('.topbar [data-ve=record]').getAttribute('data-state') === 'rec', null, { timeout: 25000 });
    await r.page.waitForFunction(() => __recorderStats.frames >= 5, null, { timeout: 20000 });
    await button.click();
    await r.page.waitForFunction(() => document.querySelector('.topbar [data-ve=record]').getAttribute('data-state') === 'idle', null, { timeout: 25000 });
    ok(await r.ev(() => __fake.downloads.length === 1), 'folder write failure falls back to a download');
    ok(!/UnavailableFolder/.test(await r.page.locator('.toast.success').last().innerText()), 'fallback success does not claim the failed output folder');
  } finally { await r.close(); }
}

// ---------------------------------------------------------------------------------------------------------------- no WebCodecs
{
  const r = await openStudio({ file, level: '1', role: 've', init: () => { delete window.VideoEncoder; } });
  try {
    await r.settle(400);
    await r.page.locator('.topbar [data-ve=record]').click(); await r.settle(500);
    const msg = await r.page.locator('.toast.error').last().innerText().catch(() => '');
    ok(/WebCodecs/.test(msg) && /Chrome|Edge/.test(msg), `without WebCodecs: a clear message (${msg.replace(/\s+/g, ' ')})`);
    ok(await r.page.locator('.topbar [data-ve=record]').getAttribute('data-state') === 'idle', 'nothing is recorded and the button stays idle');
  } finally { await r.close(); }
}

// ---------------------------------------------------------------------------------------------------------------- the other roles
const STORED = () => { localStorage.setItem('zombie_hunter.ve.v1', JSON.stringify({ hideUi: true, hand: { on: true, size: 96 }, cam: { projection: 'perspective', position: [9, 9, 9], fov: 33 } })); };
for (const role of ['ua']) {            // PLA (dev) has the video tools too (core/roles.mjs canRecord); only UA does not
  const r = await openStudio({ file, level: '1', role, init: STORED });
  try {
    await r.settle(500);
    ok(await r.page.locator('[data-ve=record]').count() === 0, `role ${role}: no Record button`);
    ok(await r.ev(() => !__layout.visible('videoeditor')) && await r.page.locator('[data-ve=panel]').count() === 0, `role ${role}: the panel is hidden`);
    ok(await r.ev(() => !document.body.classList.contains('ve-hideui') && !document.body.classList.contains('ve-handon')), `role ${role}: a stored Hide UI / hand does nothing`);
    await r.ev(() => __studio.run('playtest.tab')); await ready(r.page); await r.settle(300);
    ok(await r.ev(() => __mockLive.built.camera === undefined || __mockLive.built.camera.position[0] !== 9), `role ${role}: a stored camera override is not applied to the PlayTest`);
    ok(await r.page.locator('[data-fs=playtest-screen] > *:not(canvas)').first().evaluate((el) => getComputedStyle(el).visibility) === 'visible', `role ${role}: the PlayTest frame keeps its UI`);
    ok(r.errors.length === 0, `role ${role}: no console errors (${r.errors.slice(0, 2).join(' | ')})`);
  } finally { await r.close(); }
}
// switching the role at run time turns the override on and off
{
  const r = await openStudio({ file, level: '1', lang: 'en', role: 'ua', init: STORED });
  try {
    await r.ev(() => __studio.run('playtest.tab')); await ready(r.page); await r.settle(300);
    await r.page.locator('[data-role-opt=ve]').click(); await r.settle(1200);
    ok(await r.page.locator('.topbar [data-ve=record]').count() === 1 && await r.ev(() => document.body.classList.contains('ve-hideui') && document.body.classList.contains('ve-handon')), 'ua -> ve: the Record button appears, Hide UI and the hand switch on');
    ok(await r.ev(() => __mockLive.built.camera && __mockLive.built.camera.position[0]) === 9, 'ua -> ve: the PlayTest is rebuilt with the stored camera override');
    await r.page.locator('[data-role-opt=ua]').click(); await r.settle(1200);
    ok(await r.page.locator('[data-ve=record]').count() === 0 && await r.ev(() => !document.body.classList.contains('ve-hideui') && __mockLive.built.camera === undefined), 've -> ua: Record button gone, classes off, the PlayTest back to the project camera');
    ok(r.errors.length === 0, `no console errors (${r.errors.slice(0, 2).join(' | ')})`);
  } finally { await r.close(); }
}
console.log(`ve_ui_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);

function eq2(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
