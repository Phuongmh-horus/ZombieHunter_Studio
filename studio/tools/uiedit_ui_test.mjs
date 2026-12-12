// UI editor module in the studio (mock game build + GameAdapter.ui added at runtime): opens from the command, the stage renders the document, click selects,
// drag moves / resizes / rotates as ONE undo step each, keys (arrows, Shift+arrows, Ctrl+D, Delete, Ctrl+Z / Ctrl+Shift+Z), layer drag & drop and eye,
// inspector edits, add element, image import (WebP data URL asset), per-aspect override + clear, background upload, reset to default, no console errors.
//   node tools/uiedit_ui_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/uiedit';
const file = 'scratch/dev_mock_uiedit.html';
fs.mkdirSync('scratch', { recursive: true });
const b = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', file, '--game', 'src/game-mock/index.js'], { encoding: 'utf8' });
if (b.status !== 0) { console.log('FAIL build of the mock-game studio\n' + (b.stdout || '') + (b.stderr || '')); process.exit(1); }

// a 64x40 opaque PNG (no dependency): the import converts it to a WebP data URL
function png(w, h) {
  const crc = (buf) => { let c, k, t = []; for (let n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const x of buf) c = t[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 200; raw[o + 1] = 40 + x; raw[o + 2] = 90; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else console.log('FAIL ' + m); };
const s = await openStudio({ file, level: '1', lang: 'en' });
const { page } = s;
const doc = () => s.ev(() => __studio.settings.uiDoc || null);
const el = async (id) => { const d = await doc(); let hit = null; const walk = (l) => { for (const e of l || []) { if (e.id === id) hit = e; walk(e.children); } }; if (d) for (const l of Object.values(d.screens)) walk(l); return hit; };
const undoLen = () => s.ev(() => __studio.history.undoStack.length);
const box = async (sel) => (await page.locator(sel).first().boundingBox());
const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6); await page.mouse.up(); await s.settle(250); };
try {
  await s.settle(400);
  ok(await s.ev(() => !!__studio.registry.commands.get('uiedit.open')), 'command uiedit.open registered');
  await s.ev(() => { __studio.run('uiedit.open'); });
  await s.settle(300);
  ok(await page.locator('[data-ue=studio]').count() === 0, 'no GameAdapter.ui: the editor does not open');
  await s.ev(() => { __studio.adapter.ui = { sample: { progress: 0.6 } }; });
  await s.ev(() => { __studio.run('uiedit.open'); });
  await page.waitForSelector('[data-ue=studio]', { timeout: 20000 });
  await s.settle(500);
  ok(await page.locator('[data-ue=stage] .su-el[data-id=cta]').count() === 1, 'the stage renders the default HUD (cta)');
  ok(await s.ev(() => __studio.settings.uiDoc) === undefined, 'opening the editor writes nothing');

  // ---- select + move (one undo step)
  const c0 = await box('[data-ue=stage] .su-el[data-id=cta]');
  const u0 = await undoLen();
  await drag(c0.x + c0.width / 2, c0.y + c0.height / 2, c0.x + c0.width / 2 + 40, c0.y + c0.height / 2 - 60);
  ok(await page.locator('[data-ue=inspector][data-el=cta]').count() === 1, 'click selects: inspector shows cta');
  const m = await el('cta');
  ok(m && m.x > 20 && m.y < -150 - 20, `drag moves (x ${m && m.x}, y ${m && m.y})`);
  ok(await undoLen() === u0 + 1, 'the whole drag is ONE undo step');
  // ---- resize (east handle) + rotate knob
  const fr = await box('[data-ue=frame] [data-h=e]');
  await drag(fr.x + 5, fr.y + 5, fr.x + 45, fr.y + 5);
  ok((await el('cta')).w > 560 + 20, `east handle widens (${(await el('cta')).w})`);
  const kn = await box('[data-ue=frame] [data-h=rot]');
  const fb = await box('[data-ue=frame]');
  await drag(kn.x + 5, kn.y + 5, fb.x + fb.width + 60, fb.y + fb.height / 2);
  const rot = (await el('cta')).rot;
  ok(Math.abs(rot) > 30, `rotate knob turns (${rot} deg)`);
  // ---- keys
  const x1 = (await el('cta')).x;
  await page.locator('[data-ue=stage]').click({ position: { x: 3, y: 3 } }); await s.settle(100);   // empty spot: deselect
  ok(await page.locator('[data-ue=inspector]').count() === 0, 'click on empty stage deselects');
  await page.locator('[data-ue=layers] .ue-layer[data-id=cta]').click(); await s.settle(150);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowRight'); await s.settle(150);   // back to back: no re-render in between
  ok((await el('cta')).x === x1 + 11, 'arrows nudge 1 px, Shift 10 px (quick presses both count)');
  await page.keyboard.press('Escape'); await s.settle(150);
  ok(await page.locator('[data-ue=inspector]').count() === 0 && await page.locator('[data-ue=studio]').count() === 1, 'Esc deselects and keeps the dialog open');
  await page.locator('[data-ue=layers] .ue-layer[data-id=cta]').click(); await s.settle(150);
  await page.keyboard.press('Control+d'); await s.settle(200);
  const ids = async () => (await doc()).screens.hud.map((e) => e.id);
  const dupId = (await ids()).find((i) => i.startsWith('cta_'));
  ok(!!dupId && await page.locator(`[data-ue=inspector][data-el="${dupId}"]`).count() === 1, `Ctrl+D duplicates and selects the copy (${dupId})`);
  await page.keyboard.press('Delete'); await s.settle(200);
  ok(!(await ids()).includes(dupId), 'Delete removes the selection');
  await page.keyboard.press('Control+z'); await s.settle(200);
  ok((await ids()).includes(dupId), 'Ctrl+Z restores it');
  await page.keyboard.press('Control+Shift+z'); await s.settle(200);
  ok(!(await ids()).includes(dupId), 'Ctrl+Shift+Z redoes the delete');

  // ---- add + layers drag & drop + eye
  await page.locator('[data-ue=add-text]').click(); await s.settle(200);
  const tid = (await ids()).find((i) => /^text\d+$/.test(i));
  ok(!!tid && (await ids()).at(-1) === tid, `add text on top (${tid})`);
  await page.locator('[data-ue=inspector] [data-ue=text]').fill('Hello {texts.cta}'); await page.keyboard.press('Tab'); await s.settle(250);
  ok((await el(tid)).text === 'Hello {texts.cta}' && /Hello INSTALL/.test(await page.locator(`[data-ue=stage] .su-el[data-id=${tid}]`).innerText()), 'inspector text edit; the stage binds it');
  ok((await ids()).indexOf(tid) > (await ids()).indexOf('cta'), 'the new text is above cta');
  await page.locator('[data-ue=layers] .ue-layer[data-id=cta]').dragTo(page.locator(`[data-ue=layers] .ue-layer[data-id=${tid}]`)); await s.settle(250);
  const order = await ids();
  ok(order.indexOf('cta') === order.indexOf(tid) + 1, `layer drag & drop puts cta right above the text (${order.join(',')})`);
  await page.locator('[data-ue=layers] .ue-layer[data-id=cta] button').first().click(); await s.settle(200);
  ok((await el('cta')).visible === false && !(await page.locator('[data-ue=stage] .su-el[data-id=cta]').isVisible()), 'eye hides the element');
  await page.keyboard.press('Control+z'); await s.settle(200);
  // ---- inspector: anchor grid
  await page.locator('[data-ue=layers] .ue-layer[data-id=cta]').click(); await s.settle(150);
  await page.locator('[data-ue=anchor] [data-a=tr]').click(); await s.settle(200);
  ok((await el('cta')).anchor === 'tr', 'anchor grid sets tr');
  await page.locator('[data-ue=anchor] [data-a=mc]').click(); await s.settle(200);
  await s.ev(() => { const d = JSON.parse(JSON.stringify(__studio.settings.uiDoc)); for (const e of d.screens.hud) if (e.id === 'cta') { e.x = 0; e.y = 0; e.rot = 0; } __studio.patch('settings', 'uiDoc', d, { label: 'test' }); });   // patch a CLONE: the editor memoises the doc per settings change
  await s.settle(250);

  // ---- per-aspect override
  await page.locator('.ue-side button').filter({ hasText: 'Landscape' }).first().click(); await s.settle(300);
  const sb = await box('[data-ue=stage]');
  ok(Math.abs(sb.width / sb.height - 16 / 9) < 0.02, `Landscape preset: the stage box is 16:9 (${Math.round(sb.width)}x${Math.round(sb.height)})`);
  const cl = await box('[data-ue=stage] .su-el[data-id=cta]');
  const xBase = (await el('cta')).x;
  await drag(cl.x + cl.width / 2, cl.y + cl.height / 2, cl.x + cl.width / 2 - 50, cl.y + cl.height / 2);
  const ov = await el('cta');
  ok(ov.x === xBase && ov.responsive && ov.responsive.landscape && ov.responsive.landscape.x !== undefined, 'landscape drag writes responsive.landscape, base unchanged');
  await page.locator('[data-ue=reset-aspect]').click(); await s.settle(200);
  ok(!((await el('cta')).responsive || {}).landscape, 'Clear override removes it');
  await page.locator('.ue-side button').filter({ hasText: 'Portrait' }).first().click(); await s.settle(200);

  // ---- image import -> WebP data URL asset + image element
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-ue=import]').click()]);
  await chooser.setFiles({ name: 'pic.png', mimeType: 'image/png', buffer: png(64, 40) }); await s.settle(600);
  const d1 = await doc(), key = Object.keys(d1.assets).find((k) => k.startsWith('up_pic'));
  const img = d1.screens.hud.find((e) => e.img === key);
  ok(key && /^data:image\/(webp|png)/.test(d1.assets[key]) && img && img.w === 32 && img.h === 20, `import adds a data URL asset (${key}, ${d1.assets[key] && d1.assets[key].slice(5, 15)}) and an image element 32x20 (imports are halved)`);
  await s.shot(`${prefix}_ui.png`);

  // ---- 9-slice switch on the imported image (32x20 after the 50% import: border = a quarter of the smaller side = 5)
  await page.locator(`[data-ue=layers] .ue-layer[data-id=${img.id}]`).click(); await s.settle(200);
  await page.locator('[data-ue=nine] button').click(); await s.settle(400);
  const ns1 = ((await doc()).nineSlice || {})[key];
  ok(ns1 && ns1.length === 4 && ns1.every((v) => v === 5), `9-slice switch on: borders = a quarter of the smaller side (${ns1})`);
  await page.locator('[data-ue=nine] button').click(); await s.settle(300);
  ok(!((await doc()).nineSlice || {})[key], '9-slice switch off removes the entry');

  // ---- other screens
  await page.locator('.ue-side select').first().selectOption('win'); await s.settle(300);
  ok(await page.locator('[data-ue=stage] .su-el[data-id=winTitle]').isVisible() && await page.locator('[data-ue=layers] .ue-layer[data-id=winRetry]').count() === 1, 'win screen on the stage + its layers');
  await s.shot(`${prefix}_win.png`);

  // ---- background tab
  await page.locator('.tabs button, [role=tab]').filter({ hasText: 'Background' }).first().click(); await s.settle(200);
  await page.locator('[data-ue=bg] .seg button').filter({ hasText: 'Image' }).click(); await s.settle(200);       // the shared editor (Properties): mode Image first
  const [ch2] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-ue=bg] button').filter({ hasText: 'Upload' }).first().click()]);
  await ch2.setFiles({ name: 'bg.png', mimeType: 'image/png', buffer: png(90, 160) }); await s.settle(500);
  ok(/^data:image\//.test(await s.ev(() => __studio.settings.backgroundImage || '')) && /url\(/.test(await page.locator('[data-ue=bgprev]').getAttribute('style')), 'background upload -> settings.backgroundImage + preview');
  await s.shot(`${prefix}_bg.png`);
  await page.locator('.tabs button, [role=tab]').filter({ hasText: 'UI' }).first().click(); await s.settle(200);

  // ---- reset to default (undoable)
  page.once('dialog', (dlg) => dlg.accept());
  await page.locator('[data-ue=reset-all]').click(); await s.settle(300);
  ok(await s.ev(() => __studio.settings.uiDoc) === undefined && await page.locator('[data-ue=stage] .su-el[data-id=cta]').count() === 1, 'reset: back to the default document');
  await page.locator('[data-ue=undo]').click(); await s.settle(300);
  ok(!!(await doc()), 'the undo button brings the edits back');
  await page.locator('[data-ue=close]').click(); await s.settle(200);
  ok(await page.locator('[data-ue=studio]').count() === 0, 'close');
  ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).join(' | ')})`);
} finally { await s.close(); }
console.log(`uiedit_ui_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
