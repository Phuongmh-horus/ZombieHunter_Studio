// Video editor state in node (no browser): the stored state's validation, the camera override merged into the PlayTest settings (through GameAdapter.camera or settings.camera),
// the paths it writes, the file name of a recording.
//   node tools/tests/ve_test.mjs
import { defaultVe, normalizeVe, loadVe, saveVe, withVeCamera, veCameraPaths, hasCamOverride, recordName, addCam, removeCam, renameCam, camById, MAX_CAMS, VE_KEY, HAND_SVG } from '../../src/app/modules/videoeditor/ve.mjs';
import { DEFAULT_CAM, normalizeCam } from '../../src/app/modules/properties/camera.mjs';

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) n++; else process.exitCode = 1; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, m }; };

// ---- normalizeVe / load / save
{
  ok(eq(normalizeVe(undefined), defaultVe()) && eq(normalizeVe('x'), defaultVe()) && eq(normalizeVe([]), defaultVe()), 'no / invalid input -> the defaults');
  const bad = normalizeVe({ hideUi: 'yes', hand: { on: 1, size: 9999, normal: 'javascript:alert(1)', clicked: 'data:image/png;base64,AAAA', pn: [5, 'x'], pc: null }, cam: { fov: 500 } });
  const bcam = bad.cams[0].cam;
  ok(bad.hideUi === false && bad.hand.on === false, 'only a real boolean turns a switch on');
  ok(bad.hand.size === 400 && bad.hand.normal === '' && bad.hand.clicked.startsWith('data:image/') && eq(bad.hand.pn, [1, 0.1]) && eq(bad.hand.pc, [0.2, 0.1]), `size clamped, only image URLs kept, pivots clamped (${JSON.stringify(bad.hand.pn)})`);
  ok(bcam.fov === 120 && bcam.projection === 'perspective' && hasCamOverride(bcam) && bad.cams.length === 1 && bad.cams[0].id === 'c1' && bad.cams[0].name === 'Camera 1', 'a stored camera becomes a complete, clamped Cam');
  ok(eq(normalizeVe({ cam: {} }).cams[0].cam, {}) && !hasCamOverride({}) && !hasCamOverride(null) && !hasCamOverride([1]), 'an empty camera object is "no override"');
  const full = { hideUi: true, hand: { on: true, size: 120, normal: 'data:image/png;base64,AA', clicked: '', pn: [0.5, 0.25], pc: [0, 1] }, cams: [{ id: 'c1', name: 'Camera 1', cam: normalizeCam({ fov: 40, position: [1, 2, 3] }) }, { id: 'c2', name: 'Side', cam: {} }] };
  ok(eq(normalizeVe(full), full) && eq(normalizeVe(normalizeVe(full)), full), 'a valid state is kept as it is (idempotent)');
  const s = store();
  ok(eq(loadVe(s), defaultVe()), 'nothing stored -> defaults');
  ok(saveVe(s, full) && s.m.has(VE_KEY) && VE_KEY === 'zombie_hunter.ve.v1' && eq(loadVe(s), full), 'save then load round-trips under zombie_hunter.ve.v1');
  ok(eq(loadVe(store({ [VE_KEY]: '{broken' })), defaultVe()), 'broken JSON -> defaults');
  ok(saveVe({ setItem() { throw new Error('quota'); } }, full) === false && eq(loadVe(undefined), defaultVe()), 'a failing / missing storage never throws');
  ok(HAND_SVG.startsWith('data:image/svg+xml') && HAND_SVG.length < 800, `the default hand image is tiny (${HAND_SVG.length} bytes)`);
}

// ---- withVeCamera: the override over the project settings
{
  const cam = normalizeCam({ projection: 'orthographic', position: [1, 2, 3], orthSize: 4 });
  const settings = { camera: { fov: 70 }, other: { a: 1 } };
  const plain = { cam };
  const out = withVeCamera(settings, { cam }, { defaults: DEFAULT_CAM });
  ok(out !== settings && eq(out.camera, cam) && out.other.a === 1 && settings.camera.fov === 70, 'without a mapping the Cam replaces settings.camera, in a copy (the input is untouched)');
  ok(withVeCamera(settings, { cam: {} }, {}) === settings && withVeCamera(settings, plain, null) === settings && withVeCamera(settings, null, {}) === settings, 'no override, no camera hook or no state -> the same object');
  const hook = {
    defaults: DEFAULT_CAM,
    toSettings: (c) => ({ 'game.camX': c.position[0], 'game.camY': c.position[1], 'game.camFov': c.fov, 'game.camGone': undefined }),
  };
  const mapped = withVeCamera({ game: { camX: 9, keep: true, camGone: 7 } }, { cam }, hook);
  ok(mapped.game.camX === 1 && mapped.game.camY === 2 && mapped.game.camFov === cam.fov && mapped.game.keep === true && mapped.game.camGone === 7, 'a mapped camera writes its paths (nested), keeps the others and skips undefined values');
  ok(eq(veCameraPaths({ cam }, hook, {}), ['game.camX', 'game.camY', 'game.camFov', 'game.camGone']), 'veCameraPaths lists what the override writes');
  ok(eq(veCameraPaths({ cam: {} }, hook, {}), []) && eq(veCameraPaths({ cam }, null, {}), []), 'no override or no hook -> no paths');
  const lower = withVeCamera({}, { cam }, hook);
  ok(lower.game.camX === 1, 'works on empty settings (missing containers are created)');
}

// ---- camera list
{
  const mig = normalizeVe({ cam: { fov: 40 } });
  ok(mig.cams.length === 1 && mig.cams[0].id === 'c1' && mig.cams[0].cam.fov === 40, 'an older stored `cam` becomes Camera 1');
  const odd = normalizeVe({ cams: [{ id: 'c3', name: ' B ', cam: {} }, { id: 'x', cam: {} }, { id: 'c3', cam: {} }, { id: 'c1', cam: { fov: 50 } }] });
  ok(eq(odd.cams.map((c) => c.id), ['c1', 'c3']) && odd.cams[1].name === 'B' && odd.cams[0].name === 'Camera 1', 'Camera 1 first and always there, bad / duplicate ids dropped, names trimmed');
  ok(eq(normalizeVe({ cams: [] }).cams.map((c) => c.id), ['c1']), 'an empty list still has Camera 1');
  const v0 = defaultVe(), cam = normalizeCam({ fov: 33 });
  const v1 = addCam(v0, cam), v2 = addCam(v1, {});
  ok(v0.cams.length === 1 && eq(v2.cams.map((c) => c.name), ['Camera 1', 'Camera 2', 'Camera 3']) && v1.cams[1].cam.fov === 33 && !hasCamOverride(v2.cams[2].cam), 'addCam is pure, numbers cameras, copies the given camera');
  let big = v0; for (let i = 1; i < MAX_CAMS; i++) big = addCam(big, {});
  ok(addCam(big, {}) === null, 'no more than MAX_CAMS');
  ok(removeCam(v2, 'c1') === v2 && eq(removeCam(v2, 'c2').cams.map((c) => c.id), ['c1', 'c3']), 'Camera 1 cannot be removed');
  ok(renameCam(v2, 'c2', ' Top ').cams[1].name === 'Top' && renameCam(v2, 'c2', '  ').cams[1].name === 'Camera 2', 'rename trims; blank keeps the name');
  ok(camById(v2, 'nope').id === 'c1', 'unknown id -> Camera 1');
  const hook = { defaults: DEFAULT_CAM, toSettings: (c) => ({ 'g.fov': c.fov }) };
  const withCams = { cams: [{ id: 'c1', cam: {} }, { id: 'c2', cam: normalizeCam({ fov: 77 }) }] };
  ok(withVeCamera({ g: { fov: 1 } }, withCams, hook, 'c2').g.fov === 77 && withVeCamera({ g: { fov: 1 } }, withCams, hook).g.fov === 1, 'withVeCamera follows the camera id (default Camera 1)');
  ok(eq(veCameraPaths(withCams, hook, {}, 'c2'), ['g.fov']) && eq(veCameraPaths(withCams, hook, {}), []), 'veCameraPaths follows the camera id');
}

// ---- recordName
{
  const d = new Date('2026-03-04T05:06:07.890Z');
  ok(recordName('Pirate Smash', d) === 'Pirate-Smash-2026-03-04T05-06-07.webm', 'project name + timestamp + .webm');
  ok(recordName('Trận chiến Hải Tặc đỏ!', d) === 'Tran-chien-Hai-Tac-do-2026-03-04T05-06-07.webm', 'accents and symbols reduced to a file-name alphabet');
  ok(recordName('', d) === 'studiocore-2026-03-04T05-06-07.webm' && recordName(undefined, d).startsWith('studiocore-') && recordName('***', d).startsWith('studiocore-'), 'nothing usable -> "studiocore"');
  ok(recordName('a'.repeat(80), d).length <= 40 + 1 + 19 + 5 && !/[^A-Za-z0-9._-]/.test(recordName('a/b\\c:d', d)), 'long names are cut, no path characters');
}
console.log(`ve_test ${n}/${all}`);
