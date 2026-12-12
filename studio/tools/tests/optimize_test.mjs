// test_all: timeout=180
// Optimize module, the pure parts (src/app/modules/optimize/{model,footprint,hints}.mjs) on synthetic reports AND on the real game: a real single-scenario export is measured,
// its files are classified into categories that add up to the html bytes, the budget / presets / savings maths are checked, the dependency graph and the audit find a heavy pack
// that the scenario never names, and the two exporter fixes (audio off ships no sound, a switched-off uploaded BGM is dropped) hold.   node tools/tests/optimize_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getGameAdapter } from '../../src/shared/game-adapter.mjs';
import { exportSettingsFor, effectiveAd } from '../../src/export/presets.js';
import { exportPlayable } from '../../src/export/exporter.js';
import { networkRows } from '../../src/export/report.js';
import { bankFromDir } from '../../src/engine/bank-node.js';
import { collectAssets } from '../../src/export/game-hooks.js';
import { unityFilesFor, UNITY_PREFABS, VFX_USED } from '../../src/game/engine/provider.js';
import * as M from '../../src/app/modules/optimize/model.mjs';
import * as F from '../../src/app/modules/optimize/footprint.mjs';
import * as H from '../../src/app/modules/optimize/hints.mjs';
await import('../../src/game/index.js');

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);

// ------------------------------------------------------------------------------------------------------------------------ classification
const K = (p) => `${M.kindOf(p).kind}/${M.kindOf(p).sub}`;
eq(K('unity/lite/textures/pla-1.webp'), 'textures/image', 'texture');
eq(K('unity/production/meshes/pla-1-4300000.zmesh'), 'models/mesh', 'mesh');
eq(K('unity/production/clips/pla-ff.json'), 'models/clip', 'animation clip');
eq(K('unity/models/Weapon87.json'), 'models/doc', 'model document');
eq(K('unity/ad/audio/Victory-c60c91.mp3'), 'audio/clip', 'sound');
eq(K('unity/audio.json'), 'audio/index', 'audio index');
eq(K('unity/vfx/MetalImpact.json'), 'vfx/doc', 'vfx document');
eq(K('unity/scenes/wwz02_section1.json'), 'map/scene', 'scene');
eq(K('unity/lite/lightmaps/pla-lm-1.webp'), 'map/lightmap', 'lightmap');
eq(K('unity/fxui/claw.webp'), 'ui/image', 'ui image');
eq(K('level.json'), 'other/level', 'level');
eq([M.tierOf('unity/lite/textures/a.webp'), M.tierOf('unity/production/meshes/a.zmesh'), M.tierOf('unity/ad/audio/a.mp3'), M.tierOf('unity/original/textures/a.png'), M.tierOf('unity/scenes/a.json')], ['lite', 'production', 'ad', 'original', ''], 'tiers');

// ------------------------------------------------------------------------------------------------------------------------ synthetic report: rows, categories, budget
const synth = {
  breakdown: [{ part: 'shell', bytes: 1000 }, { part: 'config', bytes: 500 }, { part: 'asset pack (b64)', bytes: 4000, raw: 3000 }, { part: 'runtime', bytes: 2500 }],
  assets: { count: 4, top: [
    { path: 'unity/lite/textures/a.webp', bytes: 1200, packed: 1200 }, { path: 'unity/ad/audio/a.mp3', bytes: 900, packed: 900 },
    { path: 'unity/production/meshes/m.zmesh', bytes: 1000, packed: 600 }, { path: 'level.json', bytes: 300, packed: 100 } ] },
};
const rows = M.buildRows(synth), cat = M.categoryTotals(synth, rows);
eq(M.packFactor(synth), 4000 / 3000, 'pack factor = pack text / zip bytes');
ok(rows.complete === true && rows.length === 4, 'rows complete');
eq(rows.find((r) => r.kind === 'textures').bytes, 1600, 'a stored 1200 bytes cost 1600 in a base64 build');
ok(cat.total === 1000 + 500 + 4000 + 2500 && Object.values(M.CATEGORIES.reduce((o, c) => ({ ...o, [c]: cat[c] }), {})).reduce((a, b) => a + b, 0) === cat.total, 'categories add up to the html bytes');
eq(cat.code, 4000, 'code = shell + config + runtime');
ok(cat.other >= 133 && cat.models === 800 && cat.audio === 1200, 'other holds the zip overhead; models 600*4/3, audio 900*4/3');
ok(M.buildRows({ ...synth, assets: { count: 9, top: synth.assets.top } }).complete === false, 'a report with fewer listed files than counted is flagged incomplete');
eq([M.levelOf(4999999, 5e6), M.levelOf(5e6, 5e6), M.levelOf(4500000, 5e6), M.levelOf(100, 5e6), M.levelOf(1e9, 0)], ['near', 'over', 'near', 'ok', 'ok'], 'levels: < 5,000,000 is the rule (equal = over)');
const nets = networkRows();
const b = M.budgetState(5200000, { networks: nets, measured: { generic: 5100000 } });
ok(b.over && b.mustSave === 200001 && b.remaining === -200000, 'over budget: 200,001 bytes to save');
ok(b.networks.length >= 10 && b.networks.find((n) => n.id === 'generic').exact && !b.networks.find((n) => n.id === 'applovin').exact, 'networks: measured ones are exact, the others estimated');
ok(M.budgetState(4000000, { networks: nets }).networks.find((n) => n.id === 'facebook_html').state === 'over', 'the 2 MB single-html Meta profile is over at 4 MB');
ok(!M.budgetState(1000, { networks: nets }).over && M.budgetState(1000).networks.length === 0, 'small build: ok, no networks given');

// sort / filter
eq(M.sortRows(rows, 'bytes', 'desc').map((r) => r.name), ['a.webp', 'a.mp3', 'm.zmesh', 'level.json'], 'sort by bytes desc');
eq(M.sortRows(rows, 'name', 'asc').map((r) => r.name), ['a.mp3', 'a.webp', 'level.json', 'm.zmesh'], 'sort by name asc');
eq(M.filterRows(rows, { kind: 'audio' }).length, 1, 'filter by kind');
eq(M.filterRows(rows, { q: 'MESHES' }).map((r) => r.name), ['m.zmesh'], 'search is case-insensitive on the path');

// ------------------------------------------------------------------------------------------------------------------------ presets
const IMG = { orig: null, balanced: { q: 82, scale: 1 }, small: { q: 70, scale: 0.75 }, tiny: { q: 55, scale: 0.5 } };
const AUD = { orig: null, balanced: { gain: 1, mono: false, kbps: 64 }, small: { gain: 1, mono: true, kbps: 32 }, tiny: { gain: 1, mono: true, kbps: 16 } };
const P = M.buildPresets(IMG, AUD), byId = Object.fromEntries(P.map((p) => [p.id, p]));
eq(P.map((p) => p.id), ['quality', 'balanced', 'smallest'], 'three presets');
let s0 = { quality: { profile: 'full' }, assetPrefs: { 'a.webp': { q: 70, scale: 1 } } };
eq(M.presetState({}, P), 'quality', 'no settings = the quality (default) preset');
const sBal = M.applyPatches(s0, M.presetPatches(s0, byId.balanced));
eq(sBal.assetGlobal, { image: IMG.balanced, audio: AUD.balanced }, 'balanced writes the shared image + audio settings');
eq(M.presetState(sBal, P), 'balanced', 'balanced reads back');
ok(sBal.assetPrefs['a.webp'].q === 70 && sBal.quality.profile === 'full', 'a preset keeps the per-file edits and unrelated settings');
const sSm = M.applyPatches(sBal, M.presetPatches(sBal, byId.smallest));
eq([sSm.quality.assetTier, sSm.assetGlobal.image, M.presetState(sSm, P)], ['lite', IMG.tiny, 'smallest'], 'smallest = lite tier + tiny image + tiny audio');
const sQ = M.applyPatches({ ...sSm, modelDetail: { m: 0.5 } }, M.presetPatches({ ...sSm, modelDetail: { m: 0.5 } }, byId.quality));
ok(!sQ.assetGlobal && !(sQ.quality && sQ.quality.assetTier) && !sQ.modelDetail && M.presetState(sQ, P) === 'quality', 'quality clears the shared settings, the tier and the model detail');
const sQG = M.applyPatches({ ...sSm, modelGlobal: { fit: 'budget' } }, M.presetPatches({ ...sSm, modelGlobal: { fit: 'budget' } }, byId.quality));
ok(!sQG.modelGlobal && M.presetState(sQG, P) === 'quality', 'quality also clears the global model setting');
eq(M.presetPatches(sBal, byId.balanced), [], 'applying the current preset writes nothing');
eq(M.presetState({ assetGlobal: { image: { q: 10, scale: 1 } } }, P), 'custom', 'a hand-made global setting is custom');

// savings
const r0 = { path: 'p', packed: 1000 };
eq(M.rowSaving(r0, 400, 4 / 3), 800, 'row saving counts the base64 factor');
const est = M.estimateTotal({ total: 10000, rows: [{ path: 'a', packed: 1000 }, { path: 'b', packed: 500 }], factor: 1.25, resized: { a: 400 }, removed: ['b'], added: { c: 100 } });
eq(est.bytes, 10000 + Math.round((-600 - (500 + M.zipEntryOverhead('b')) + (100 + M.zipEntryOverhead('c'))) * 1.25), 'estimateTotal: resized + removed + added');
ok(est.saved > 0, 'estimateTotal reports the saving');
eq(M.estimateTotal({ total: 7, rows: [] }).saved, 0, 'no change = no saving');

// row actions
const optCtx = { prefs: { 'unity/lite/textures/a.webp': { q: 60, scale: 1 } }, detail: { m1: 0.5 }, opus: true, isData: (p) => /normal/.test(p) };
const rowOf = (p) => M.buildRows({ breakdown: synth.breakdown, assets: { count: 1, top: [{ path: p, bytes: 1, packed: 1 }] } })[0];
eq(M.actionsFor(rowOf('unity/lite/textures/a.webp'), optCtx).map((a) => a.id), ['image'], 'texture: image settings');
eq(M.actionsFor(rowOf('unity/lite/textures/n_normal.webp'), optCtx)[0].disabled, 'opt.why.dataImage', 'a data image is flagged, not hidden');
eq(M.actionsFor(rowOf('unity/ad/audio/a.mp3'), { ...optCtx, opus: false })[0].disabled, 'opt.why.noOpus', 'audio without an Opus encoder is disabled with a reason');
eq(M.actionsFor(rowOf('unity/production/meshes/m1.zmesh'), { ...optCtx, modelId: 'm1' }).map((a) => a.id), ['detail'], 'mesh the Model Lab can reduce: detail');
eq(M.actionsFor(rowOf('unity/production/meshes/m2.zmesh'), optCtx), [], 'mesh without a model id: nothing');
eq(M.actionsFor(rowOf('unity/original/textures/a.png'), optCtx)[0].id, 'lossless', 'the lossless tier is never offered for re-encoding');
eq(M.actionsFor(rowOf('unity/scenes/x.json'), optCtx), [], 'a scene has no quick action');
ok(M.hasOwnEdit(rowOf('unity/lite/textures/a.webp'), optCtx) && M.hasOwnEdit(rowOf('unity/production/meshes/m1.zmesh'), { ...optCtx, modelId: 'm1' }) && !M.hasOwnEdit(rowOf('unity/ad/audio/a.mp3'), optCtx), 'own edit detection (asset pref / model detail)');
const ex = M.exclusionEffect(rows, ['unity/lite/textures/a.webp', 'level.json'], 4 / 3);
eq(ex.dropped.map((r) => r.name), ['a.mp3', 'm.zmesh'], 'exclusion effect = the files that really leave the manifest (level.json never)');
ok(ex.bytes === Math.round((900 + 600 + M.zipEntryOverhead('unity/ad/audio/a.mp3') + M.zipEntryOverhead('unity/production/meshes/m.zmesh')) * 4 / 3), 'exclusion bytes include the zip entries');

// image headers
const wp = fs.readdirSync(path.join(STUDIO, 'data/unity/lite/textures')).find((f) => f.endsWith('.webp'));
const wb = fs.readFileSync(path.join(STUDIO, 'data/unity/lite/textures', wp));
const dim = H.imageSize(new Uint8Array(wb.buffer, wb.byteOffset, wb.byteLength));
ok(dim && dim.w > 0 && dim.h > 0 && dim.w <= 4096, `webp header parsed (${dim && dim.w}x${dim && dim.h})`);
const pngHead = new Uint8Array(40); pngHead.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); new DataView(pngHead.buffer).setUint32(16, 640); new DataView(pngHead.buffer).setUint32(20, 480);
eq(H.imageSize(pngHead), { w: 640, h: 480 }, 'png header');
eq(H.imageSize(new Uint8Array(10)), null, 'short file: null');
eq(H.textureBytes(512, 512), Math.round(512 * 512 * 4 * 4 / 3), 'texture memory with mips');

// ------------------------------------------------------------------------------------------------------------------------ the real game
const adapter = getGameAdapter();
const bank = bankFromDir(path.join(STUDIO, 'data'), { filter: (p) => !p.startsWith('levels/') && !p.startsWith('unity/original/') });
const levelFiles = fs.readdirSync(path.join(STUDIO, 'data/levels')).filter((f) => /^\d+\.json$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b));
const exp = async (level, settings = {}, options = {}) => {
  const c = adapter.compileLevel(level);
  const res = await exportPlayable({ level, settings: exportSettingsFor({ adapter, compiled: c, settings }), ad: effectiveAd({}), network: 'generic', bank, runtimeJs: '(function(){/*' + 'x'.repeat(1200) + '*/})();', options: { name: 'x', reportTop: 100000, fit: 'off', encoding: 'b85', throwOnError: false, ...options } });
  return res.report;
};
const lv = (f) => JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/levels', f), 'utf8'));
for (const f of levelFiles.slice(0, 3)) {
  const level = lv(f), rep = await exp(level), rs = M.buildRows(rep), ct = M.categoryTotals(rep, rs);
  ok(rep.ok, `${f}: exports`);
  ok(rs.complete && rs.length === rep.assets.count, `${f}: the table lists every file of the build (${rs.length})`);
  ok(ct.total === rep.htmlBytes, `${f}: categories add up to the html bytes (${ct.total} vs ${rep.htmlBytes})`);
  const man = await F.manifestOf({ adapter, level, settings: {}, bank });
  const col = await collectAssets({ level, settings: exportSettingsFor({ adapter, compiled: adapter.compileLevel(level), settings: {} }), bank });
  eq(rs.map((r) => r.path).filter((p) => p !== 'level.json').sort(), col.paths, `${f}: the rows ARE what the exporter collects for the scenario (nothing else ships)`);
  ok(man.files.every((p) => col.paths.includes(p)) && col.paths.filter((p) => !man.files.includes(p)).every((p) => /^unity\/ui\//.test(p)), `${f}: the game's manifest + the HUD document's images = the build`);
  ok(rs.every((r) => r.tier !== 'original'), `${f}: no file of the lossless tier ships`);
  ok(rs.some((r) => r.kind === 'textures') && rs.some((r) => r.kind === 'audio') && rs.some((r) => r.kind === 'models') && rs.some((r) => r.kind === 'map'), `${f}: textures, audio, models and map are all present`);
  const docs = await F.loadDocs(bank, man.files), refs = F.buildRefs(docs, [...man.files, 'level.json']);
  const issues = F.auditFootprint({ files: man.files, docs, refs, rows: rs, scenario: F.scenarioStrings(level), has: (p) => bank.has(p) });
  eq(issues.filter((i) => i.severity !== 'info').map((i) => `${i.code} ${i.path}`), [], `${f}: no orphan / missing / lossless file in the build`);
  const hint = H.hintsOf({ files: man.files, docs, level, sizes: new Map(await Promise.all(man.files.filter((p) => /\.(webp|png)$/.test(p)).map(async (p) => [p, H.imageSize(await bank.bytes(p))]))) });
  ok(hint.triangles.map > 0 && hint.triangles.models.length > 0 && hint.textures.count > 0 && hint.audio.clips > 0 && hint.particles.systems > 0 && hint.drawCalls.map > 0, `${f}: static hints are filled (tris ${hint.triangles.total}, draws ${hint.drawCalls.map}, textures ${hint.textures.count}, audio ${hint.audio.clips}, particles ${hint.particles.systems})`);
  ok(hint.audio.clips === rs.filter((r) => r.kind === 'audio' && r.sub === 'clip').length, `${f}: audio clips of the hints = the audio files of the build`);
  const owners = F.packSizes(rs, refs);
  ok(owners.length > 3 && owners.reduce((n, o) => n + o.bytes, 0) === rs.reduce((n, r) => n + r.bytes, 0), `${f}: pack sizes add up (${owners.length} packs, biggest ${owners[0].pack})`);
}

// a heavy pack the scenario does not name is found; naming it silences the audit (the guns of the Playable pack are exactly this case)
{
  const level = lv(levelFiles[0]), man = await F.manifestOf({ adapter, level, settings: {}, bank });
  const prefabs = [...UNITY_PREFABS, 'play_lmg'];
  const files = [...new Set([...await unityFilesFor(bank, man.compiled.map, 'ad', prefabs, VFX_USED), ...man.files])].sort();
  ok(files.some((p) => /models\/play_lmg\.json$/.test(p)), 'the fixture build holds the play_lmg pack');
  const docs = await F.loadDocs(bank, files), refs = F.buildRefs(docs, files);
  const rs = files.map((p) => { const k = M.kindOf(p), raw = bank.size(p), packed = /\.(webp|mp3)$/.test(p) ? raw : Math.round(raw * 0.4); return { path: p, ...k, tier: M.tierOf(p), raw, packed, bytes: packed }; });
  const hit = F.auditFootprint({ files, docs, refs, rows: rs, scenario: F.scenarioStrings({ player: { weapon: 'w50' } }) }).filter((i) => i.code === 'HEAVY_PACK_UNREFERENCED');
  ok(hit.some((i) => /play_lmg/.test(i.path)), `HEAVY_PACK_UNREFERENCED names play_lmg (${hit.map((h) => h.path.split('/').pop()).join(', ')})`);
  const none = F.auditFootprint({ files, docs, refs, rows: rs, scenario: F.scenarioStrings({ weapons: { play_lmg: {} } }) }).filter((i) => /play_lmg/.test(i.path));
  eq(none, [], 'a scenario that names play_lmg (key or value) is not flagged');
  const alias = F.auditFootprint({ files, docs, refs, rows: rs, scenario: F.scenarioStrings({ player: { weapon: 'lmg' } }) }).filter((i) => /play_lmg/.test(i.path));
  eq(alias, [], 'the short form of the id (lmg) counts as naming it');
  ok(F.idTokens('Weapon87').has('w87') && F.idTokens('play_carbine').has('carbine'), 'id tokens: letter+number and last part');
  eq(F.diffFiles(['a', 'b'], ['b', 'c']), { dropped: ['a'], added: ['c'] }, 'diffFiles');
  ok(F.auditFootprint({ files: ['x/original/t.png'], docs: new Map(), refs: new Map([['x/original/t.png', new Set(['d'])]]) }).some((i) => i.code === 'LOSSLESS_SHIPPED'), 'the lossless tier in a build is an error');
}

// ------------------------------------------------------------------------------------------------------------------------ exporter: nothing dead ships
{
  const level = lv(levelFiles[0]);
  const on = await exp(level), off = await exp(level, { audio: { enabled: false } }), bgmOff = await exp(level, { audio: { bgm: false } });
  const aud = (r) => r.assets.top.filter((a) => M.kindOf(a.path).kind === 'audio');
  ok(aud(on).length > 10, `sound on: ${aud(on).length} audio files`);
  eq(aud(off).length, 0, 'sound OFF (Publish > Ad): no sound file and no audio index in the build');
  ok(off.totalBytes < on.totalBytes - 400000, `sound off saves ${on.totalBytes - off.totalBytes} bytes`);
  // the game flags three clips as music (audio.js SOUNDS music:true: bgm, endWin, endLose); music off drops exactly those and no sound effect
  const gone = aud(on).map((a) => a.path).filter((p) => !aud(bgmOff).some((b) => b.path === p));
  ok(gone.length === 3 && gone.every((p) => /(Background_BH1|End_Win|End_Loss)/.test(p)) && bgmOff.totalBytes < on.totalBytes, `music off: only the music leaves (the game decides): ${gone.join(', ')}`);
  const big = 'data:audio/mpeg;base64,' + 'A'.repeat(60000);
  const withUpload = await exp(level, { audio: { bgm: true, bgmData: big, bgmName: 'x.mp3' } }), muted = await exp(level, { audio: { bgm: false, bgmData: big, bgmName: 'x.mp3' } });
  ok(withUpload.totalBytes - muted.totalBytes > 60000, `an uploaded BGM of music that is off is left out of the config (${withUpload.totalBytes - muted.totalBytes} bytes)`);
  ok(muted.warnings.some((w) => w.code === 'SETTINGS_ADJUSTED' && /BGM/.test(w.message)), 'and the report says so');
  const again = await exp(level);
  ok(again.totalBytes === on.totalBytes, 'default export is unchanged (deterministic)');
}

console.log(`${fail ? 'FAIL' : 'PASS'} optimize_test: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
