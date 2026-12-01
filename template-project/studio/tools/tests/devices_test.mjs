// PlayTest device presets (src/app/modules/playtest/devices.mjs): sizes, safe areas and cutouts in both orientations, scale.
//   node tools/tests/devices_test.mjs
import { DEVICES, deviceOf, deviceView, screenScale } from '../../src/app/modules/playtest/devices.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

ok(new Set(DEVICES.map((d) => d.id)).size === DEVICES.length, 'unique ids');
for (const d of DEVICES) {
  ok(d.w > 0 && d.h > d.w && d.safe.length === 4, `${d.id}: portrait size and 4 insets`);
  for (const o of ['portrait', 'landscape']) {
    const v = deviceView(d, o);
    ok(o === 'portrait' ? v.w === d.w && v.h === d.h : v.w === d.h && v.h === d.w, `${d.id} ${o}: size`);
    if (v.cut) ok(v.cut.x >= 0 && v.cut.y >= 0 && v.cut.x + v.cut.w <= v.w && v.cut.y + v.cut.h <= v.h, `${d.id} ${o}: cutout inside the screen`);
    if (v.cut) {   // the cutout lies inside the unsafe band of its edge
      const [t, , , l] = v.safe;
      ok(o === 'portrait' ? v.cut.y + v.cut.h <= t : v.cut.x + v.cut.w <= l, `${d.id} ${o}: cutout within the safe inset (${JSON.stringify(v.cut)} vs ${v.safe})`);
    }
  }
}
const ip = deviceView(deviceOf('iphone-15-pro'), 'landscape');
ok(ip.safe[1] === ip.safe[3] && ip.safe[3] === 59 && ip.safe[2] === 21, `iPhone landscape: symmetric 59 px sides, 21 px home bar (${ip.safe})`);
ok(screenScale(deviceView(deviceOf('pixel-7')), 'fit', 206, 1000) === 0.5, 'fit scale: width bound');
ok(screenScale(deviceView(deviceOf('pixel-7')), 1, 10, 10) === 1, 'fixed scale ignores the room');
ok(deviceOf('nope') === null, 'unknown id -> null');
console.log(`${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} checks`);
process.exit(fail ? 1 : 0);
