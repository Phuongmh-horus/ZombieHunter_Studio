// Assets module in the studio (mock game build, modules assets + publish): the dock panel lists images / audio of the bank, the image editor (WebP quality, scale, compare
// slider, data-map warning, GameAdapter.isDataAsset), the audio editor (waveform trim, mono, Ogg Opus smaller than the original, A / B listening), settings.assetPrefs in the bank
// (edit, undo, reset, project load / unload), opening a file writes nothing, no Opus encoder = a clear message.      node tools/assets_ui_test.mjs [outPrefix]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { openStudio } from './studio_test.mjs';

const prefix = process.argv[2] || 'scratch/assets';
const file = 'scratch/dev_mock_assets.html';
fs.mkdirSync('scratch', { recursive: true });
const b = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--out', file, '--modules', 'assets,publish', '--game', 'src/game-mock/index.js'], { encoding: 'utf8' });
if (b.status !== 0) { console.log('FAIL build of the mock-game studio\n' + (b.stdout || '') + (b.stderr || '')); process.exit(1); }

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) { n++; console.log('ok   ' + m); } else console.log('FAIL ' + m); };

// a noisy PNG (does not compress to nothing) and 2 s of a stereo WAV, built inside the page and put into the bank
const FIXTURES = async () => {
  const bank = __studio.assets.bank;
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 200;
  const g = cv.getContext('2d'), im = g.createImageData(320, 200);
  for (let i = 0; i < im.data.length; i += 4) { const x = (i / 4) % 320, y = Math.floor(i / 4 / 320); im.data[i] = (x * 255 / 320 + Math.random() * 60) & 255; im.data[i + 1] = (y * 255 / 200 + Math.random() * 60) & 255; im.data[i + 2] = 128 + Math.random() * 100; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0);
  const png = new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/png'))).arrayBuffer());
  bank.files.set('sprites/test_a.png', png); bank.files.set('sprites/test_normal.png', png.slice());
  const rate = 44100, N = rate * 2, pcm = new Int16Array(N * 2);
  for (let i = 0; i < N; i++) { const v = Math.sin(i / rate * 2 * Math.PI * 440) * 0.4 + (Math.random() - 0.5) * 0.1; pcm[i * 2] = v * 32767; pcm[i * 2 + 1] = Math.sin(i / rate * 2 * Math.PI * 660) * 0.3 * 32767; }
  const wav = new Uint8Array(44 + pcm.byteLength), dv = new DataView(wav.buffer), w = (o, s) => { for (let i = 0; i < s.length; i++) wav[o + i] = s.charCodeAt(i); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + pcm.byteLength, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, pcm.byteLength, true);
  wav.set(new Uint8Array(pcm.buffer), 44);
  bank.files.set('audio/test_a.wav', wav);
  return { png: png.length, wav: wav.length };
};

const s = await openStudio({ file, level: '1', lang: 'en' });
const { page } = s;
try {
  await s.settle(400);
  const P = await s.ev(() => __studio.registry.panels.get('assets') && { slot: __studio.registry.panels.get('assets').slot, roles: __studio.registry.panels.get('assets').roles });
  ok(P && P.slot === 'dock' && JSON.stringify(P.roles) === '["ua","dev"]', 'panel "assets": bottom dock, roles ua + dev');
  ok(await s.ev(() => !!__studio.registry.commands.get('module.assets.open')), 'command module.assets.open registered');
  const sz = await s.ev(FIXTURES);
  await s.ev(() => { window.__fx = { n: 0 }; __studio.on('assetfx', () => { window.__fx.n++; }); __studio.run('module.assets.open'); });
  await page.waitForSelector('[data-fs=assets]', { timeout: 15000 });
  await s.settle(300);
  const bankSize = (p) => s.ev((x) => __studio.assets.bank.size(x), p);
  const prefs = () => s.ev(() => __studio.settings.assetPrefs);
  await s.ev(() => __studio.patch('settings', 'mockPackAll', true));
  const measure = () => s.ev(async () => { const e = await __studio.service('publish').measure('generic'); const r = e && e.row; return r ? (r.bytes ? r.bytes.length : r.size || 0) : 0; });
  const m0 = await measure();
  const R0 = await s.ev(() => ({ ...window.__mockRenderer }));

  // ---- images
  // the studio-wide image level starts as original for this test (the studio default is 50 %): the Assets panel's "original" preset, applied
  await page.locator('[data-fs=asset-preset-orig]').click(); await page.locator('[data-fs=asset-apply-global]').click(); await s.settle(300);
  ok(await page.locator('[data-asset="sprites/test_a.png"]').count() === 1 && await page.locator('[data-asset="audio/test_a.wav"]').count() === 0, 'the image list shows the bank images, not the audio');
  await page.locator('[data-asset="sprites/test_a.png"]').click();
  await page.waitForSelector('[data-fs=asset-image] [data-fs=asset-bytes]', { timeout: 15000 });
  await page.waitForFunction(() => /→ \d/.test(document.querySelector('[data-fs=asset-bytes]').textContent), null, { timeout: 15000 });
  await s.settle(700);
  ok(await prefs() === undefined && await bankSize('sprites/test_a.png') === sz.png, 'opening an image writes nothing (no assetPrefs, original bytes)');
  ok(/320×200 → 320×200/.test(await page.locator('[data-fs=asset-dims]').innerText()), 'dimensions original -> edited');
  ok(await page.locator('[data-fs=asset-datawarn]').count() === 0, 'a normal image has no data-map warning');
  const cmp = await page.locator('[data-fs=asset-compare]').boundingBox();
  await page.mouse.click(cmp.x + cmp.width * 0.25, cmp.y + cmp.height / 2); await s.settle(150);
  const left = await page.locator('[data-fs=asset-split]').evaluate((e) => parseFloat(e.style.left));
  ok(Math.abs(left - 25) < 3, `the compare slider follows the pointer (${left.toFixed(1)} %)`);
  const track = await page.locator('[data-fs=asset-image] .slider .track').first().boundingBox();
  await page.mouse.click(track.x + track.width * 0.2, track.y + track.height / 2);
  await page.waitForFunction(() => { const p = __studio.settings.assetPrefs; return p && p['sprites/test_a.png']; }, null, { timeout: 8000 });
  const pf = (await prefs())['sprites/test_a.png'];
  ok(pf.q > 5 && pf.q < 40 && pf.scale === 1, `WebP quality edit -> settings.assetPrefs (q ${pf.q})`);
  await page.waitForFunction((n0) => __studio.assets.bank.size('sprites/test_a.png') !== n0, sz.png, { timeout: 8000 });
  const edited = await bankSize('sprites/test_a.png');
  ok(edited > 0 && edited < sz.png, `the bank holds the edited bytes (${sz.png} -> ${edited})`);
  const head = await s.ev(() => { const u = __studio.assets.bank.files.get('sprites/test_a.png'); return String.fromCharCode(...u.subarray(0, 4)) + String.fromCharCode(...u.subarray(8, 12)); });
  ok(head === 'RIFFWEBP', 'the edited image is WebP');
  await page.waitForFunction(() => window.__fx.n >= 1, null, { timeout: 30000 }).catch(() => {});   // the announcement follows the whole sync (every global-level file), not the bank write
  ok(await s.ev(() => window.__fx.n) >= 1, "topic 'assetfx' announced the change");
  const m1 = await measure();
  ok(m0 > 0 && m1 > 0 && m1 < m0 - 100000, `Publish exports the edited bytes (mock game packs the whole bank: ${m0} -> ${m1} bytes)`);
  const R = await s.ev(() => ({ ...window.__mockRenderer }));
  ok(R.created === R0.created + 1 && R.dispose === R0.dispose + 1 && R.modes.slice(-1)[0] === 'edit', `the edit viewport made its renderer again from the edited bank (created ${R0.created} -> ${R.created}, disposed ${R0.dispose} -> ${R.dispose})`);
  await s.ev(() => __studio.undo()); await s.settle(300);
  await page.waitForFunction((n0) => __studio.assets.bank.size('sprites/test_a.png') === n0, sz.png, { timeout: 8000 });
  ok(await prefs() === undefined, 'undo removes the edit and the bank gets the original bytes back');
  await page.mouse.click(track.x + track.width * 0.2, track.y + track.height / 2);
  await page.waitForFunction(() => __studio.settings.assetPrefs, null, { timeout: 8000 });
  await page.locator('[data-fs=asset-image] [data-fs=asset-reset]').click();
  await page.waitForFunction((n0) => !__studio.settings.assetPrefs && __studio.assets.bank.size('sprites/test_a.png') === n0, sz.png, { timeout: 8000 });
  ok(true, 'Reset puts the original back and clears the entry');
  await page.locator('[data-asset="sprites/test_normal.png"]').click(); await s.settle(300);
  ok(await page.locator('[data-fs=asset-datawarn]').count() === 1, 'a *normal* image shows the data-map warning (default regex)');
  await s.ev(() => { __studio.adapter.isDataAsset = (p) => p.includes('test_a'); });
  await page.locator('[data-asset="sprites/test_a.png"]').click(); await s.settle(300);
  ok(await page.locator('[data-fs=asset-datawarn]').count() === 1, 'GameAdapter.isDataAsset overrides the default');
  await page.locator('[data-asset="sprites/test_normal.png"]').click(); await s.settle(300);
  ok(await page.locator('[data-fs=asset-datawarn]').count() === 0, '... in both directions');
  await s.ev(() => { delete __studio.adapter.isDataAsset; });
  await s.shot(`${prefix}_image.png`);

  // ---- project load / unload follows settings.assetPrefs
  await s.ev(() => __studio.loadLevel(__studio.level, { settings: { assetPrefs: { 'sprites/test_a.png': { q: 10, scale: 0.5 } } } }));
  await page.waitForFunction((n0) => __studio.assets.bank.size('sprites/test_a.png') < n0 / 2, sz.png, { timeout: 8000 });
  ok(true, 'loading a project with assetPrefs puts the edited bytes into the bank');
  await s.ev(() => __studio.loadLevel(__studio.level, { settings: null }));
  await page.waitForFunction((n0) => __studio.assets.bank.size('sprites/test_a.png') === n0, sz.png, { timeout: 8000 });
  ok(true, 'loading a project without them restores the originals');

  // ---- audio
  await page.locator('[data-fs=asset-kind] button').nth(1).click(); await s.settle(200);
  await page.locator('[data-asset="audio/test_a.wav"]').click();
  await page.waitForSelector('[data-fs=asset-audio]', { timeout: 15000 });
  const opus = await s.ev(() => typeof AudioEncoder !== 'undefined' && AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 48000 }).then((r) => !!r.supported));
  if (!opus) {
    ok(await page.locator('[data-fs=asset-noopus]').count() === 1, 'no Opus encoder in this browser: the message is shown (the encoder checks below are skipped)');
  } else {
    ok(await page.locator('[data-fs=asset-noopus]').count() === 0, 'Opus encoder available: no warning');
    await page.waitForFunction(() => /→ \d/.test(document.querySelector('[data-fs=asset-audio] [data-fs=asset-bytes]').textContent), null, { timeout: 30000 });
    await s.settle(600);
    ok(await prefs() === undefined, 'opening an audio file writes nothing');
    ok(await page.locator('[data-fs=asset-audio] [data-fs=asset-bytes] i.good').count() === 1, 'the edited audio is smaller than the original (green)');
    await page.locator('[data-fs=asset-play-orig]').click(); await s.settle(200);
    await page.locator('[data-fs=asset-play-edit]').click(); await s.settle(200);
    const wave = await page.locator('[data-fs=asset-wave]').boundingBox();
    await page.mouse.click(wave.x + wave.width * 0.5, wave.y + wave.height / 2); await s.settle(200);
    ok(/1\.0\d s \(1\.0\d \/ 2\.00 s\)/.test(await page.locator('[data-fs=asset-trim]').innerText()), `trim handle dragged on the waveform (${await page.locator('[data-fs=asset-trim]').innerText()})`);
    await page.waitForFunction(() => { const p = __studio.settings.assetPrefs; return p && p['audio/test_a.wav']; }, null, { timeout: 15000 });
    await page.waitForFunction((n0) => __studio.assets.bank.size('audio/test_a.wav') !== n0, sz.wav, { timeout: 30000 });
    const au = await s.ev(async () => {
      const u = __studio.assets.bank.files.get('audio/test_a.wav'), ctx = new OfflineAudioContext(1, 1, 48000), buf = await ctx.decodeAudioData(u.slice().buffer);
      return { magic: String.fromCharCode(...u.subarray(0, 4)), len: u.length, dur: buf.duration, ch: buf.numberOfChannels, tags: new TextDecoder().decode(u.subarray(0, 120)).includes('OpusHead') };
    });
    ok(au.magic === 'OggS' && au.tags && au.len < sz.wav / 4, `the bank holds Ogg Opus bytes, far smaller (${sz.wav} -> ${au.len})`);
    ok(Math.abs(au.dur - 1) < 0.15 && au.ch === 2, `the edited audio decodes: trimmed to ~1 s, stereo (${au.dur.toFixed(2)} s)`);
    await page.locator('[data-fs=asset-audio] .toggle').click();
    await page.waitForFunction(() => __studio.settings.assetPrefs['audio/test_a.wav'].mono === true, null, { timeout: 8000 });
    await page.waitForFunction(async () => { const u = __studio.assets.bank.files.get('audio/test_a.wav'); const b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(u.slice().buffer); return b.numberOfChannels === 1; }, null, { timeout: 30000 });
    ok(true, 'Mono toggle: the edited audio is re-encoded with one channel');
    await s.shot(`${prefix}_audio.png`);
    await page.locator('[data-fs=asset-audio] [data-fs=asset-reset]').click();
    await page.waitForFunction((n0) => !__studio.settings.assetPrefs && __studio.assets.bank.size('audio/test_a.wav') === n0, sz.wav, { timeout: 8000 });
    ok(true, 'Reset restores the original audio');
  }
  ok(s.errors.length === 0, `no console errors (${s.errors.slice(0, 3).join(' | ')})`);
} finally { await s.close(); }

// ---- a browser without WebCodecs AudioEncoder (Firefox / Safari): clear message, audio is never written
const s2 = await openStudio({ file, level: '1', lang: 'en', init: () => { window.AudioEncoder = undefined; const o = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, type, q) { return o.call(this, cb, type === 'image/webp' ? 'image/png' : type, q); }; } });   // ... and a canvas that cannot encode WebP (it hands back PNG)
try {
  await s2.settle(400);
  await s2.ev(FIXTURES);
  await s2.ev(() => __studio.run('module.assets.open'));
  await s2.page.waitForSelector('[data-fs=assets]', { timeout: 15000 });
  await s2.page.locator('[data-asset="sprites/test_a.png"]').click();
  await s2.page.waitForSelector('[data-fs=asset-fail]', { timeout: 15000 });
  ok(/cannot encode WebP/.test(await s2.page.locator('[data-fs=asset-fail]').innerText()), 'a canvas that cannot encode WebP: the panel says so');
  await s2.page.locator('[data-fs=asset-kind] button').nth(1).click(); await s2.settle(200);
  await s2.page.locator('[data-asset="audio/test_a.wav"]').click();
  // no WebCodecs AudioEncoder: the libopus WebAssembly encoder takes over (opus-wasm.js), so there is no warning and edits still apply
  await s2.page.waitForSelector('[data-fs=asset-audio]', { timeout: 15000 });
  await s2.page.waitForFunction(() => /→ \d/.test(document.querySelector('[data-fs=asset-audio] [data-fs=asset-bytes]').textContent), null, { timeout: 60000 });
  ok(await s2.page.locator('[data-fs=asset-noopus]').count() === 0, 'without AudioEncoder: the WebAssembly Opus encoder takes over, no warning');
  await s2.page.locator('[data-fs=asset-wave]').click({ position: { x: 100, y: 40 } }); await s2.settle(900);
  ok(await s2.ev(() => !!(__studio.settings.assetPrefs && __studio.settings.assetPrefs['audio/test_a.wav'])), 'without AudioEncoder: a trim writes an edit (applied by the WebAssembly encoder)');
  ok(s2.errors.length === 0, `no console errors without AudioEncoder (${s2.errors.slice(0, 3).join(' | ')})`);
} finally { await s2.close(); }
console.log(`assets_ui_test ${n}/${all}`);
process.exit(n === all ? 0 : 1);
