// Camera math of the Properties module (node, no browser): Cam normalization, Euler <-> quaternion, the mapping through GameAdapter.camera, settings validation, the background resolver.
//   node tools/tests/camera_math_test.mjs
import { DEFAULT_CAM, normalizeCam, sameCam, wrapDeg, eulerToQuat, quatToEuler, camFromSettings, camToSettings, camResetMap } from '../../src/app/modules/properties/camera.mjs';
import { backgroundOf, DEFAULT_BG } from '../../src/shared/background.mjs';
import { validateSettings } from '../../src/export/validate.js';
import { exportSettingsFor } from '../../src/export/presets.js';

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) n++; else process.exitCode = 1; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const eq = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const near = (a, b, e = 1e-4) => a.every((v, i) => Math.abs(v - b[i]) <= e);

// ---- normalizeCam
{
  const c = normalizeCam(undefined);
  ok(eq(c, DEFAULT_CAM) && c !== DEFAULT_CAM && c.position !== DEFAULT_CAM.position, 'no input -> a fresh copy of the default camera');
  const bad = normalizeCam({ projection: 'fisheye', position: [1, 'x', 3], rotation: null, fov: 500, orthSize: -3, near: 0, far: 0 });
  ok(bad.projection === 'perspective' && eq(bad.position, [1, DEFAULT_CAM.position[1], 3]) && eq(bad.rotation, DEFAULT_CAM.rotation), 'an invalid projection or vector component falls back to the base, component by component');
  ok(bad.fov === 120 && bad.orthSize === 0.1 && bad.near === 0.001 && bad.far >= bad.near * 2, `numbers are clamped (fov ${bad.fov}, orthSize ${bad.orthSize}, near ${bad.near}, far ${bad.far})`);
  const nf = normalizeCam({ near: 50, far: 10 });
  ok(nf.far >= nf.near * 2, `far stays beyond near (near ${nf.near}, far ${nf.far})`);
  const over = normalizeCam({ fov: 30 }, { projection: 'orthographic', position: [1, 2, 3], fov: 80, orthSize: 5 });
  ok(over.projection === 'orthographic' && eq(over.position, [1, 2, 3]) && over.fov === 30 && over.orthSize === 5, 'partial input is layered over the base');
  const inp = { position: [1, 2, 3], rotation: [370, -190, 0] }; const before = JSON.stringify(inp);
  const r = normalizeCam(inp);
  ok(JSON.stringify(inp) === before && eq(r.rotation, [10, 170, 0]), `never mutates its input; rotation wrapped to (-180,180] (${r.rotation})`);
  ok(wrapDeg(180) === 180 && wrapDeg(-180) === 180 && wrapDeg(540) === 180 && wrapDeg(-90) === -90, 'wrapDeg');
  ok(!Object.is(normalizeCam({ position: [-0, 0, 0] }).position[0], -0), 'no negative zero');
  ok(sameCam({ fov: 60.0000001 }, {}) && !sameCam({ fov: 61 }, {}), 'sameCam compares normalized values');
}

// ---- Euler <-> quaternion (Unity order Z, X, Y)
{
  ok(near(eulerToQuat([0, 0, 0]), [0, 0, 0, 1]) && near(eulerToQuat([0, 180, 0]), [0, 1, 0, 0]), 'identity and a half turn about Y');
  const s = Math.SQRT1_2;
  ok(near(eulerToQuat([90, 0, 0]), [s, 0, 0, s]) && near(eulerToQuat([0, 0, 90]), [0, 0, s, s]), '90 degrees about X and about Z');
  let worst = 0;
  for (const e of [[0, 0, 0], [15, 30, 0], [3.3, 0, 0], [-45, 120, 20], [80, -170, 170], [-89, 5, -5], [30, 179, -179]]) {
    const back = quatToEuler(eulerToQuat(e)), d = back.map((v, i) => Math.abs(wrapDeg(v - e[i])));
    worst = Math.max(worst, ...d);
  }
  ok(worst < 1e-3, `Euler -> quaternion -> Euler round trip (worst error ${worst.toFixed(6)} deg)`);
  const pole = quatToEuler(eulerToQuat([90, 40, 0]));
  ok(near([pole[0]], [90], 1e-3) && pole[2] === 0, `looking straight down: x 90, z 0 (${pole})`);
  // composition: Z first, then X, then Y (a point on +Z pitched down 90 then yawed)
  const rot = (q, v) => { const [x, y, z, w] = q, [vx, vy, vz] = v, tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx); return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)]; };
  ok(near(rot(eulerToQuat([90, 0, 0]), [0, 0, 1]), [0, -1, 0]) && near(rot(eulerToQuat([0, 90, 0]), [0, 0, 1]), [1, 0, 0]), 'rotation about X pitches forward (+Z) down; about Y yaws it to +X (Unity left-handed)');
}

// ---- the mapping through GameAdapter.camera
{
  const plain = {};
  ok(eq(camFromSettings({}, plain), DEFAULT_CAM) && eq(camFromSettings(undefined, undefined), DEFAULT_CAM), 'no mapping, no settings.camera -> the default camera');
  const cam = normalizeCam({ projection: 'orthographic', position: [1, 2, 3], orthSize: 12 });
  const map = camToSettings(cam, plain, {});
  ok(eq(Object.keys(map), ['camera']) && eq(camFromSettings({ camera: map.camera }, plain), cam), 'default storage: one path, settings.camera, and it reads back');
  ok(eq(camResetMap(plain, {}), { camera: undefined }) && 'camera' in camResetMap(plain, {}), 'default reset removes settings.camera');

  // a game that keeps its own keys (the shape of a game with game.camX ...)
  const own = {
    defaults: { projection: 'perspective', position: [0, 8, -3], rotation: [3.3, 0, 0], fov: 60 },
    fromSettings: (s) => { const g = (s && s.game) || {}; return { projection: g.camOrtho ? 'orthographic' : undefined, position: [g.camX, g.camY, g.camZ], rotation: [g.camPitch, g.camRotY, g.camRotZ], fov: g.camFov, orthSize: g.camOrthoSize }; },
    toSettings: (c) => ({ 'game.camOrtho': c.projection === 'orthographic' ? 1 : 0, 'game.camX': c.position[0], 'game.camY': c.position[1], 'game.camZ': c.position[2], 'game.camPitch': c.rotation[0], 'game.camRotY': c.rotation[1], 'game.camRotZ': c.rotation[2], 'game.camFov': c.fov, 'game.camOrthoSize': c.orthSize }),
  };
  const c0 = camFromSettings({}, own);
  ok(eq(c0.position, [0, 8, -3]) && c0.rotation[0] === 3.3 && c0.fov === 60 && c0.projection === 'perspective', 'mapped: missing keys fall back to adapter.camera.defaults');
  const c1 = camFromSettings({ game: { camX: 2, camFov: 45, camOrtho: 1, camOrthoSize: 9 } }, own);
  ok(c1.projection === 'orthographic' && c1.position[0] === 2 && c1.position[1] === 8 && c1.fov === 45 && c1.orthSize === 9, 'mapped: keys present override the defaults one by one');
  const m = camToSettings(c1, own, {});
  ok(m['game.camX'] === 2 && m['game.camOrtho'] === 1 && Object.keys(m).length === 9, 'mapped: toSettings returns the game\'s paths');
  ok(eq(camFromSettings(Object.fromEntries([['game', Object.fromEntries(Object.entries(m).map(([k, v]) => [k.slice(5), v]))]]), own), c1), 'mapped: toSettings then fromSettings is the identity');
  ok(camResetMap(own, {})['game.camY'] === 8, 'mapped reset writes the game\'s defaults through the mapping');
  ok(camFromSettings({}, own, { position: [9, 9, 9] }).position[0] === 0 && camFromSettings({}, {}, { position: [9, 9, 9] }).position[0] === 9, 'the live camera (renderer.gameCamera) is the base only when the game declares no defaults');
  ok(eq(camToSettings(cam, { toSettings: () => 'bad' }, {}), {}), 'a mapping that returns a non-object writes nothing');
}

// ---- settings validation (the keys the module writes)
{
  const bad = (s) => validateSettings(s).filter((x) => x.severity === 'error' || x.code === 'SETTINGS_UNKNOWN_KEY').length;
  ok(bad({ camera: normalizeCam({ projection: 'orthographic', position: [1, 2, 3] }) }) === 0, 'settings.camera (a normalized Cam) is a known key');
  ok(bad({ camera: { projection: 'fisheye' } }) === 1 && bad({ camera: { position: [1, 2] } }) === 1 && bad({ camera: { fov: 'x' } }) === 1, 'settings.camera: bad projection / vector / number are errors');
  ok(bad({ backgroundMode: 'image' }) === 0 && bad({ backgroundMode: 'sky' }) === 1, 'settings.backgroundMode: default | image | color');
  ok(bad({ audio: { masterVolume: 0.5, bgmVolume: 1, sfxVolume: 0, bgmData: 'data:audio/mpeg;base64,AAAA', bgmName: 'a.mp3', sfx: { tap: 0.5, win: 1 } } }) === 0, 'settings.audio: volumes, uploaded BGM, per-SFX volumes');
  ok(bad({ audio: { masterVolume: 2 } }) === 1 && bad({ audio: { sfx: { tap: 'loud' } } }) === 1 && bad({ audio: { sfx: [1] } }) === 1 && bad({ audio: { bgmData: 5 } }) === 1, 'settings.audio: out of range / wrong type are errors');
  ok(bad({ audio: { enabled: true, bgm: false, profile: 'lite', volume: 1 } }) === 0, 'the older settings.audio keys are still valid');
}

// ---- background modes and the export settings
{
  ok(backgroundOf({}).mode === 'default' && backgroundOf({}).color === DEFAULT_BG, 'no background keys -> default');
  ok(backgroundOf({ background: 0x123456 }).mode === 'color' && backgroundOf({ backgroundImage: 'a.webp' }).mode === 'image', 'older projects: the keys decide the mode');
  ok(backgroundOf({ backgroundMode: 'default', background: 5, backgroundImage: 'a' }).mode === 'default' && backgroundOf({ backgroundMode: 'color', backgroundImage: 'a' }).mode === 'color', 'an explicit mode wins over the keys');
  const ad = { defaultSettings: () => ({ background: 0x222222, seed: 1 }) };
  const S = { background: 0xff0000, backgroundImage: 'bg.webp', seed: 7 };
  const x = (extra) => exportSettingsFor({ adapter: ad, settings: { ...S, ...extra } });
  ok(eq(x({}), { background: 0xff0000, backgroundImage: 'bg.webp', seed: 7 }), 'no backgroundMode: the export settings are exactly what they were');
  ok(eq(x({ backgroundMode: 'image' }), { background: 0xff0000, backgroundImage: 'bg.webp', seed: 7 }) && !('backgroundMode' in x({ backgroundMode: 'image' })), 'image: both keys kept, the editor-only mode is dropped');
  ok(eq(x({ backgroundMode: 'color' }), { background: 0xff0000, seed: 7 }), 'color: the image is left out');
  ok(eq(x({ backgroundMode: 'default' }), { background: 0x222222, seed: 7 }), 'default: the user\'s colour and image are left out, the game\'s default stays');
  ok(S.backgroundImage === 'bg.webp' && !('backgroundMode' in S), 'the editor settings are never mutated');
}

console.log(`camera_math_test ${n}/${all}`);
