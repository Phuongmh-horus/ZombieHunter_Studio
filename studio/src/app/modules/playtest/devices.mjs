// Device presets of the PlayTest tab's device mode (Unity "Simulator" habit): CSS viewport, corner radius, screen cutout and safe-area insets, all in CSS px of the
// PORTRAIT screen. Values are the published viewport / safe-area numbers of each device class (env(safe-area-inset-*) in Safari / Chrome); a cutout is drawn
// over the running ad so HUD placement can be checked against it. Pure: node tests import it (tools/tests/devices_test.mjs).

/** cutout kinds: 'notch' (centred top bar), 'island' (floating pill), 'punch' (round hole), 'none' */
export const DEVICES = [
  { id: 'iphone-se', name: 'iPhone SE (2/3)', w: 375, h: 667, dpr: 2, radius: 0, cutout: { kind: 'none' }, safe: [20, 0, 0, 0] },
  { id: 'iphone-13', name: 'iPhone 13 / 14', w: 390, h: 844, dpr: 3, radius: 47, cutout: { kind: 'notch', w: 162, h: 32 }, safe: [47, 0, 34, 0] },
  { id: 'iphone-15-pro', name: 'iPhone 15 Pro', w: 393, h: 852, dpr: 3, radius: 55, cutout: { kind: 'island', w: 125, h: 37, top: 11 }, safe: [59, 0, 34, 0] },
  { id: 'iphone-15-pro-max', name: 'iPhone 15 Pro Max', w: 430, h: 932, dpr: 3, radius: 55, cutout: { kind: 'island', w: 125, h: 37, top: 11 }, safe: [59, 0, 34, 0] },
  { id: 'pixel-7', name: 'Pixel 7', w: 412, h: 915, dpr: 2.625, radius: 32, cutout: { kind: 'punch', d: 24, top: 10 }, safe: [46, 0, 0, 0] },
  { id: 'galaxy-s23', name: 'Galaxy S23', w: 360, h: 780, dpr: 3, radius: 30, cutout: { kind: 'punch', d: 22, top: 10 }, safe: [40, 0, 0, 0] },
  { id: 'galaxy-a', name: 'Galaxy A (16:9)', w: 360, h: 640, dpr: 3, radius: 0, cutout: { kind: 'none' }, safe: [24, 0, 0, 0] },
  { id: 'ipad', name: 'iPad 10', w: 820, h: 1180, dpr: 2, radius: 18, cutout: { kind: 'none' }, safe: [24, 0, 20, 0] },
];
export const SCALES = ['fit', 0.5, 0.75, 1, 1.5];

export const deviceOf = (id) => DEVICES.find((d) => d.id === id) || null;

/** the device as shown: CSS size, safe insets [top, right, bottom, left] and the cutout box for an orientation ('portrait' | 'landscape').
 *  Landscape = the portrait device turned 90 deg anticlockwise (the cutout on the LEFT edge, iOS habit "home indicator at the bottom"). */
export function deviceView(dev, orient = 'portrait') {
  const [t, r, b, l] = dev.safe, land = orient === 'landscape';
  const w = land ? dev.h : dev.w, h = land ? dev.w : dev.h;
  // landscape: a cutout device insets left = right = its portrait top (iOS, symmetric) + a 21 px home indicator; without a cutout the status bar stays on top
  // shortcut: one rule per class, not per-OS tables (a notch-less phone hides its status bar in landscape on iOS); measure a real device if a layout depends on it
  const hasCut = dev.cutout && dev.cutout.kind !== 'none';
  const safe = !land ? [t, r, b, l] : hasCut ? [0, t, b ? 21 : 0, t] : [t, 0, b, 0];
  const c = dev.cutout || { kind: 'none' };
  let cut = null;
  if (c.kind === 'notch' || c.kind === 'island') {
    const cw = c.w, ch = c.h, top = c.top || 0;
    cut = land ? { x: top, y: (h - cw) / 2, w: ch, h: cw, kind: c.kind } : { x: (w - cw) / 2, y: top, w: cw, h: ch, kind: c.kind };
  } else if (c.kind === 'punch') {
    cut = land ? { x: c.top, y: (h - c.d) / 2, w: c.d, h: c.d, kind: 'punch' } : { x: (w - c.d) / 2, y: c.top, w: c.d, h: c.d, kind: 'punch' };
  }
  return { w, h, safe, cut, radius: dev.radius, dpr: dev.dpr, land };
}

/** CSS px of the device screen on the stage: `scale` a number (1 = device CSS px) or 'fit' (largest that fits avail) */
export function screenScale(view, scale, availW, availH) {
  const fit = Math.min(availW / view.w, availH / view.h);
  return scale === 'fit' ? Math.max(0.05, fit) : +scale || 1;
}
