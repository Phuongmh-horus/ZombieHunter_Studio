// HUD of the reference screenshot (sample "Zombie Fire 3D", frame 412 x 915) as a studio-ui/1 document; editable in the studio's UI editor.
// Design canvas 1080 wide: K = 1080 / 412 converts the measured sample pixels (docs/analysis/04_SAMPLE_AD.md section 3).
import { defaultUiDoc, el, findElement } from '../shared/ui/doc.mjs';
import { effectValue, lowHealthActive } from './effects.mjs';
import { p2Scope } from './hud2scope.mjs';
import { LOADING_LOGO } from './loading-logo.mjs';
import { HUD_SCALE, HUD_EDGE } from './hud-layout.mjs';

/** the classic HUD elements a playable-2 HUD keeps (everything else of the classic HUD is replaced by the scenario's `hudDoc.elements`) */
const P2_KEEP = new Set(['crosshair', 'crosshairFiring', 'crossRing', 'healBtn', 'giftBtn', 'banner', 'lowHp']);

// KICHBAN.md (WWZ/_Game/Playable): red FIRE button (fire_button.png), blinking "SWIPE TO KILL ZOMBIES" + hand, big red-outlined objective, rocket button (2 rockets,
// then GET MORE -> store), gift button, end cards with the game name and a pulsing Replay / Play Now button that opens the store.
// The supplied fire button and pointing hand are converted by pipeline/unity/convert-playable-ui.mjs. Reload uses Unity's battle atlas sprite.
export const HUD_ASSETS = {
  fire: 'unity/ui/production/playable_fire_button.webp',
  hand: 'unity/ui/production/Deco_tutorial_9-cbbd45.webp', // also used by saved UI documents
  pointingHand: 'unity/ui/production/playable_hand_pointing.webp',
  reload: 'unity/ui/production/UI_BattleAtlas1_Portrait_19-f21ede.webp',
  // reference screenshots (Playable/Screenshot ... 11-28-50 HUD, 11-45-35 win card): the white weapon icon of the ammo panel, the YOU WIN / YOU LOSE art of the original game
  // (WWZ _Game/Sprites/YOU WIN.png = PLA atlas sprite Portrait_1), the Laser Gun picture
  weaponIcon: 'unity/ui/production/playable_weapon_icon.webp',
  youWin: 'unity/ui/production/playable_you_win.webp',
  youLose: 'unity/ui/production/playable_you_lose.webp',
  gameLogo: 'unity/ui/production/playable_game_logo.webp',
  // rocket button (PLA battle atlas BattleAtlas1_IOS_0 / _1 and the golden disc UI_BattleAtlas1_Portrait_53, see rocketEls)
  rocketBg: 'unity/ui/production/BattleAtlas1_IOS_0-a7211f.webp',
  rocketIcon: 'unity/ui/production/BattleAtlas1_IOS_1-a7211f.webp',
  getMoreBg: 'unity/ui/production/UI_BattleAtlas1_Portrait_53-29e439.webp',
};
/** the rocket button of the original playable (PLA Rocket / Coundown / GetMore; references Playable/UI Rocket.png and Btn Getmore.png): a translucent disc with the white rocket tilted on it and the
 *  rockets left, a dark clock sweep with the seconds left on top while it cools down (ToggleRocketControl: fillAmount 1 -> 0, "9.5 s"), and the golden GET MORE disc (store) when none are left.
 *  `on` / `cool` / `more`: the scope keys that show each part. Shared by the classic HUD below and by hud2.mjs (P2 layout + tutorial focus copy, which pass their own keys). */
export const ROCKET_AT = { x: -250, y: -690 };
export function rocketEls(id, { on, cool, more, d = 250 }) {
  const at = { anchor: 'br', pivot: [0.5, 0.5], ...ROCKET_AT, w: d, h: d };
  const E = (s, type, o) => el(id + s, type, { ...at, ...o }), T = { font: 'main', color: '#ffffff' };
  return [
    E('', 'button', { name: 'Tên lửa', fill: 'rocketBg', fit: 'contain', action: 'missile', when: on }),
    E('Icon', 'image', { name: 'Biểu tượng tên lửa', w: d * 1.3, h: d * 1.3, fill: 'rocketIcon', fit: 'contain', rot: -38, when: on }),
    E('Count', 'text', { ...T, name: 'Số tên lửa', x: ROCKET_AT.x + 10, y: ROCKET_AT.y + d * 0.24, w: d * 0.5, h: d * 0.3, text: '{missileLeft}', size: 56, stroke: 3, strokeColor: '#000000', when: on }),
    cool && E('Cd', 'progress', { name: 'Hồi tên lửa (quét)', radial: true, radius: d / 2, fill: 'rgba(124,124,124,0.6)', bind: 'missileCdPct', when: cool }),
    cool && E('CdText', 'text', { ...T, name: 'Giây hồi tên lửa', h: d * 0.4, text: '{missileCdText}', size: 56, color: '#000000', when: cool }),
    more && E('More', 'button', { ...T, name: 'Thêm tên lửa (store)', w: d * 1.05, h: d * 1.05, fill: 'getMoreBg', fit: 'contain', text: 'GET\nMORE', size: 62, stroke: 5, strokeColor: '#8a5200', action: 'cta', when: more, anim: { in: 'pop', idle: 'pulse' } }),
  ].filter(Boolean);
}
const GAME_NAME = 'ZOMBIE HUNTER';
const K = 1080 / 412;
const px = (v) => Math.round(v * K);
const PANEL = 'rgba(0,0,0,0.55)';
/** HUD elements that stay in the centred portrait column on wide screens (the tutorial guides; the controls they point at go to the edges) */
const CENTRE_GUIDE = /^(tutHold|tutBand|tutSwipe|tutDim|tutReload(Panel|Lady|Text)|tutRocket(Panel|Lady|Text\d))/;

/** Wide frames (landscape / square) for the elements that are not simple edge controls; fills `responsive` only where the document has none, so a designer's own values win.
 *  Portrait values stay as they are. Idempotent: run on the default document and on every saved one (linkAmmoHex). */
export function wideTweaks(hud) {
  const put = (e, patch) => { if (e && !e.responsive) e.responsive = { landscape: patch, square: patch }; };
  const by = (id) => hud.find((e) => e.id === id);
  for (const e of hud) if (e.anchor === 'mc' && Math.abs(e.y || 0) > 200 && e.w < 3000) put(e, { y: Math.round(e.y * 0.5) });   // centred texts sit high on a tall frame: halve the offset so they stay on a short one
  // tutorial "tap the reload button": beside the ammo hexagon (bottom left), not in the column where the hexagon is covered
  const r = by('reloadPanelGroup'); if (r) put(r, { anchor: 'bl', x: 385, y: -(79 + r.h) });
  // tutorial "tap the rocket button": left of the rocket button (bottom right)
  const k = by('rocketPanelGroup'); if (k && !k.responsive) { const at = { anchor: 'br', pivot: [1, 1], x: -440, y: -619 }; k.responsive = { landscape: at, square: { ...at, scale: 0.75 } }; }   // square: narrower frame, smaller panel
  // hold zone: shorter, so the HOLD TO SHOOT panel above it does not sit on its border
  const z = by('tutHoldZone'); if (z) put(z, { h: 640, y: -248 });
  const a = by('tutHoldArrow'); if (a) put(a, { y: -400 });
}

function crosshair(id, name, fill, rot, when) {
  const children = [[-15, 0], [15, 0], [0, -15], [0, 15]].map(([x, y], i) =>
    el(`${id}Arm${i}`, 'image', { anchor: 'mc', x: px(x), y: px(y), w: px(x ? 12 : 2), h: px(y ? 12 : 2), fill }));
  return el(id, 'group', { name, anchor: 'mc', w: px(42), h: px(42), rot, when, children });
}

function groupHud(elements, id, name, match) {
  const first = elements.findIndex((e) => match(e.id));
  if (first < 0) return;
  let end = first;
  while (end < elements.length && match(elements[end].id) && elements[end].anchor === elements[first].anchor) end++;
  const parts = elements.slice(first, end);
  const x = Math.min(...parts.map((e) => e.x - e.w * (e.pivot?.[0] ?? 0.5)));
  const y = Math.min(...parts.map((e) => e.y - e.h * (e.pivot?.[1] ?? 0.5)));
  const w = Math.max(...parts.map((e) => e.x + e.w * (1 - (e.pivot?.[0] ?? 0.5)))) - x;
  const h = Math.max(...parts.map((e) => e.y + e.h * (1 - (e.pivot?.[1] ?? 0.5)))) - y;
  const children = parts.map((e) => ({ ...e, anchor: 'tl', safe: undefined, _side: undefined, x: e.x - x, y: e.y - y }));
  elements.splice(first, parts.length, el(id, 'group', { name, anchor: parts[0].anchor, safe: parts[0].safe, _side: parts[0]._side, pivot: [0, 0], x, y, w, h, children }));
}

const RELOAD_MARKER = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 78" preserveAspectRatio="xMaxYMid meet"><path d="M2.5 1v76" stroke="#202327" stroke-width="5"/><path d="M2.5 2v74" stroke="#fff" stroke-width="2"/></svg>');
const fastReloadElements = () => {
  const w = 450, y = 417;
  const box = { anchor: 'tc', pivot: [0.5, 0], when: 'arOn' };
  const guide = { ...box, when: 'tutFastReload' };
  const text = { font: 'main', color: '#ffffff', stroke: 1, strokeColor: '#101418' };
  return [
    el('arBg', 'image', { ...box, name: 'Khung nạp nhanh', x: 0, y, w, h: 88, fill: '#eef0ea', radius: 4 }),
    el('arGreen', 'progress', { ...box, name: 'Vùng nạp hoàn hảo', x: 0, y: y + 4, w: w - 8, h: 80, fill: '#32d34e', frame: '#d9a132', bind: 'perfectFrac', inset: 0 }),
    el('arMark', 'progress', { ...box, name: 'Vạch nạp nhanh', x: 0, y: y - 14, w, h: 116, fill: 'reloadMarker', frame: 'rgba(0,0,0,0)', bind: 'reloadFrac', inset: 0 }),
    el('arText', 'text', { ...box, ...text, x: 0, y: y - 50, w, h: 42, size: 32, align: 'left', text: '⟳ RELOADING' }),
    el('arTime', 'text', { ...box, ...text, x: 0, y: y - 50, w, h: 42, size: 32, align: 'right', text: '{reloadLeft}' }),
    el('arHint', 'text', { ...box, ...text, x: 0, y: y + 94, w, h: 45, size: 34, text: 'Tap to speed up' }),
    el('tutFastReloadPanel', 'image', { ...guide, name: 'Hướng dẫn nạp nhanh', x: 0, y: 137, w: 665, h: 205, fill: 'tutPanel' }),
    el('tutFastReloadLady', 'image', { ...guide, x: -222, y: 136, w: 190, h: 205, fill: 'tutLady', fit: 'contain' }),
    ...['TAP ANYWHERE WHEN THE', 'LINE IS IN THE GREEN ZONE', 'FOR PERFECT RELOAD AND', 'RECEIVE EXTRA AMMO'].map((line, i) =>
      el(`tutFastReloadText${i}`, 'text', { ...guide, ...text, x: 92, y: 156 + i * 40, w: 440, h: 42, size: 32, align: 'left', text: line, ...(i === 1 ? { color: '#35ff37' } : {}) })),
  ];
};

// Center the hex so the first opaque pixel (14/128 of its sprite) lines up with the HP frame at x = 24.
// AMMO_Y: the weapon + ammo block (hexagon, gun icon, ammo text, reload spinner) and its tutorial copy (focusHex...) sit this far above the old bottom position (-107),
// so the hexagon touches the foot of the HP bar (user, 2026-12-10, twice: -107 -> -123 -> -150). Bottom-left anchored: more negative = higher.
const AMMO_Y = -150;
const P2_AMMO_BOX = { x: 107, y: AMMO_Y, w: 212, h: 212 };
const P2_AMMO_GUN = { type: 'image', x: 107, y: AMMO_Y - 32, w: 142, h: 142, fill: 'gunIcon', fit: 'contain', text: undefined };
const P2_AMMO_TEXT = { x: 107, y: AMMO_Y + 31, w: 148, h: 43, size: 34 };
const P2_HUD_REF = {
  hp2Bg: { x: 64, y: -451, w: 83, h: 479, fill: 'hp2Frame', radius: 0 },
  hp2Bar: { x: 64, y: -451, w: 449, h: 64, fill: '#46bc23', clip: 'polygon(0 0, 90% 0, 100% 100%, 10% 100%)' },
  hp2Plus: { x: 64, y: -328 },
  ammoHex: P2_AMMO_BOX,
  ammoHexGun: P2_AMMO_GUN,
  ammoHexText: P2_AMMO_TEXT,
  ammoHexSpin: { x: 107, y: AMMO_Y, w: 120, h: 120 },
  focusHexGlow: { x: 107, y: AMMO_Y, w: 310, h: 310 },
  focusHex: P2_AMMO_BOX,
  focusHexGun: P2_AMMO_GUN,
  focusHexText: P2_AMMO_TEXT,
  focusHexArrow: { x: 256, y: AMMO_Y - 28 },
};

// P2 replaces the classic HUD with the elements carried by its scenario.
const weaponNameText = {
  type: 'text', name: 'Tên súng', text: '{weaponName}', font: 'main', size: px(13), color: '#ffffff',
  fill: undefined, fit: undefined,
};

export function zhUiDoc(level) {
  const hd = level && level.hud === 'p2' && level.hudDoc && Array.isArray(level.hudDoc.elements) ? level.hudDoc : null, p2 = !!hd;
  const base = defaultUiDoc();
  const hud = [
    // top-left: heart + HP bar
    el('hpBg', 'image', { name: 'Khung máu', anchor: 'tl', pivot: [0, 0], x: px(7), y: px(7), w: px(228), h: px(22), fill: PANEL }),
    el('hpBar', 'progress', { name: 'Thanh máu', anchor: 'tl', pivot: [0, 0], x: px(35), y: px(11), w: px(185), h: px(14), fill: '#8E0000', frame: 'rgba(0,0,0,0.35)', bind: 'hpPct', inset: 0 }),
    el('hpIcon', 'text', { name: 'Tim', anchor: 'tl', pivot: [0, 0], x: px(12), y: px(6), w: px(22), h: px(20), text: '♥', font: 'main', size: px(17), color: '#ffffff' }),
    // objective panel
    el('objBg', 'image', { name: 'Khung nhiệm vụ', anchor: 'tl', pivot: [0, 0], x: px(7), y: px(33), w: px(221), h: px(41), fill: PANEL }),
    el('avatar', 'image', { name: 'Avatar', anchor: 'tl', pivot: [0, 0], x: px(16), y: px(37), w: px(32), h: px(32), fill: '#c9a227', radius: px(16) }),
    el('objText', 'text', { name: 'Nhiệm vụ', anchor: 'tl', pivot: [0, 0], x: px(54), y: px(41), w: px(168), h: px(24), text: '{objective}', font: 'main', size: px(17), color: '#ffffff', stroke: 2, strokeColor: '#9a0000' }),
    // top-right: weapon + ammo
    el('ammoBg', 'image', { name: 'Khung đạn', anchor: 'tr', pivot: [1, 0], x: -px(7), y: px(7), w: px(128), h: px(68), fill: PANEL }),
    el('weaponIcon', 'image', { name: 'Biểu tượng súng', anchor: 'tr', pivot: [1, 0], x: -px(18), y: px(10), w: px(109), h: px(36), fill: 'weaponIcon', fit: 'contain' }),
    el('ammoText', 'text', { name: 'Đạn', anchor: 'tr', pivot: [1, 0], x: -px(48), y: px(50), w: px(85), h: px(22), text: '{ammoText}', font: 'main', size: px(22), color: '#ffffff' }),
    el('ammoIcon', 'text', { name: 'Biểu tượng đạn', anchor: 'tr', pivot: [1, 0], x: -px(12), y: px(50), w: px(30), h: px(22), text: '▮▮▮', font: 'main', size: px(12), color: '#ffffff' }),
    el('reloading', 'text', { name: 'Đang nạp', anchor: 'mc', x: 0, y: px(70), w: 700, h: 90, text: 'RELOADING', font: 'main', size: px(18), color: '#ffd34d', stroke: 3, strokeColor: '#000000', when: 'reloading' }),
    // The crosshair sits on the centre ray used by bullets and rocket targeting.
    crosshair('crosshair', 'Tâm ngắm', '#25ff21', 0, 'aimCrosshair'),
    crosshair('crosshairFiring', 'Tâm ngắm khi bắn', '#ff2424', 45, 'firingCrosshair'),
    el('crossRing', 'image', { name: 'Vòng ngắm', anchor: 'mc', x: 0, y: 0, w: px(34), h: px(34), fill: 'rgba(0,0,0,0)', radius: px(17) }),
    // fire button (visual only: the game reads presses in its zone so it can be HELD): the red FIRE button of the brief, same centre / size as the sample ring
    el('fireBtn', 'image', { name: 'Nút bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(78), y: -px(71), w: px(132), h: px(132), fill: 'fire', when: 'buttonMode' }),
    el('reloadBtn', 'button', { name: 'Nạp đạn', anchor: 'bc', pivot: [0.5, 0.5], x: px(22), y: -px(65), w: px(40), h: px(40), fill: 'reload', fit: 'contain', action: 'reload', when: 'canReload' }),
    // supports (WWZ switches): shown only when enabled; the rocket appears when round 2 unlocks it, and becomes GET MORE (store) once both rockets are gone
    el('healBtn', 'button', { name: 'Hồi máu', anchor: 'bl', pivot: [0.5, 0.5], x: px(40), y: -px(190), w: px(52), h: px(52), fill: 'rgba(40,160,80,0.75)', radius: px(26), text: '{healLabel}', font: 'main', size: px(14), color: '#ffffff', action: 'heal', when: 'healOn' }),
    ...rocketEls('missileBtn', { on: 'missileOn', cool: 'missileCool', more: 'missileMore' }),
    el('giftBtn', 'button', { name: 'Nhận quà (store)', anchor: 'tc', pivot: [0.5, 0], x: 0, y: px(150), w: px(250), h: px(60), fill: '#e11d1d', radius: px(30), text: 'CLAIM YOUR GIFT!', font: 'main', size: px(24), color: '#ffffff', stroke: 3, strokeColor: '#000000', action: 'cta', when: 'giftCta', anim: { in: 'pop', idle: 'pulse' } }),
    // tutorial: 1) a blinking hand + "SWIPE TO KILL ZOMBIES" until the first swipe, 2) the rocket guide when round 2 unlocks it
    el('tutBand', 'image', { name: 'Nền hướng dẫn', anchor: 'mc', x: 0, y: -px(90), w: 1080, h: px(65), fill: 'rgba(0,0,0,0.45)', when: 'tutSwipe' }),
    el('tutSwipe', 'text', { name: 'Hướng dẫn vuốt', anchor: 'mc', x: 0, y: -px(90), w: 1000, h: px(50), text: '{tutSwipeText}', font: 'main', size: px(24), color: '#ffffff', stroke: 3, strokeColor: '#000000', when: 'tutSwipe', anim: { idle: 'blink' } }),
    el('tutArrows', 'image', { name: 'Mũi tên', anchor: 'mc', x: 0, y: px(20), w: px(285), h: px(60), fill: 'swipeArrows', fit: 'contain', when: 'tutSwipe' }),
    el('tutHand', 'image', { name: 'Bàn tay hướng dẫn', anchor: 'mc', pivot: [0.5, 0], x: 0, y: px(18), w: px(82), h: px(94), fill: 'pointingHand', fit: 'contain', when: 'tutSwipe', anim: { idle: 'swipe' } }),
    el('tutTap', 'text', { name: 'Hướng dẫn bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(122), y: -px(219), w: 760, h: px(44), text: '{tutTapText}', font: 'main', size: px(28), color: '#ffffff', stroke: 3, strokeColor: '#000000', when: 'tutTap', anim: { idle: 'pulse' } }),
    el('tutTapArrow', 'text', { name: 'Mũi tên bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(100), y: -px(160), w: px(60), h: px(50), text: '▼', font: 'main', size: px(30), color: '#72B2CD', when: 'tutTap', anim: { idle: 'float' } }),
    el('tutRocketText', 'text', { name: 'Hướng dẫn tên lửa', anchor: 'br', pivot: [1, 0.5], x: -px(8), y: ROCKET_AT.y - 190, w: px(300), h: px(40), text: '{tutRocketText}', font: 'main', size: px(20), color: '#ffffff', stroke: 3, strokeColor: '#000000', align: 'right', when: 'tutRocket', anim: { idle: 'blink' } }),
    el('tutRocketHand', 'image', { name: 'Tay chỉ tên lửa', anchor: 'br', pivot: [0.04, 0.02], x: ROCKET_AT.x - 10, y: ROCKET_AT.y + 20, w: px(56), h: px(56), fill: 'pointingHand', fit: 'contain', when: 'tutRocket', anim: { idle: 'blink' } }),
    // the objective, big with a red outline for the first seconds (KICHBAN: "the objective appears big, red outline for clarity")
    el('objBig', 'text', { name: 'Mục tiêu (to)', anchor: 'mc', x: 0, y: -px(250), w: 1000, h: px(70), text: '{objective}', font: 'main', size: px(46), color: '#ffffff', stroke: 9, strokeColor: '#d40000', when: 'objShow', anim: { in: 'zoom' } }),
    // persistent CTA (Publish > Ad > persistent CTA, on by default): compact, out of the fire / aim areas
    el('cta', 'button', { name: 'CTA', anchor: 'bl', pivot: [0, 1], x: px(10), y: -px(14), w: px(120), h: px(38), fill: '#ffb200', radius: px(19), text: '{texts.cta}', font: 'main', size: px(17), color: '#1a1a1a', action: 'cta', when: 'showCta', anim: { idle: 'pulse' } }),
    // banners (events -> director): booster, few left, round, low HP
    el('banner', 'text', { name: 'Thông báo', anchor: 'mc', x: 0, y: -px(170), w: 1000, h: px(46), text: '{banner}', font: 'main', size: px(26), color: '#ffe066', stroke: 4, strokeColor: '#000000', when: 'banner', anim: { in: 'pop' } }),
    el('roundText', 'text', { name: 'Đợt', anchor: 'tc', pivot: [0.5, 0], x: 0, y: px(86), w: 700, h: px(26), text: '{roundText}', font: 'main', size: px(16), color: '#ffffff', when: 'showRound' }),
    el('lowHp', 'image', { name: 'Viền đỏ máu thấp', anchor: 'mc', x: 0, y: 0, w: 4000, h: 6000, fill: 'rgba(160,0,0,0.22)', when: 'lowHp', anim: { idle: 'pulse' }, locked: true }),   // full screen: locked so a drag over it selects an area in the UI editor
  ];
  // playable 2 (hud2.mjs): the shared elements (crosshair, gift button, banner, low-HP border ...) + the P2 ones, in place of the classic layout
  if (p2) hud.splice(0, hud.length, ...hud.filter((e) => P2_KEEP.has(e.id)).flatMap((e) => (e.id === 'banner' ? [...hd.elements.map((x) => ({ ...x, ...P2_HUD_REF[x.id] })), e] : [e])));
  if (p2) {
    for (let i = hud.length - 1; i >= 0; i--) if (/^ar(Bg|Green|Mark|Text|Hint)$/.test(hud[i].id)) hud.splice(i, 1);
    hud.splice(hud.findIndex((e) => e.id === 'tutDim') + 1, 0, ...fastReloadElements());
  }
  if (level?.cleanHud && !p2) {
    const face = hud.find((e) => e.id === 'avatar');
    if (face) Object.assign(face, { fill: 'objectivePortrait', fit: 'cover' });
    Object.assign(hud.find((e) => e.id === 'weaponIcon'), weaponNameText);
  }
  if (level?.cleanHud) for (const id of ['banner', 'roundText', 'cta', 'cta2']) {
    const i = hud.findIndex((e) => e.id === id);
    if (i >= 0) hud.splice(i, 1);
  }
  const low = hud.find((e) => e.id === 'lowHp');
  const lowOptions = level?.effects?.screen?.lowHp;
  if (low && lowOptions) {
    low.visible = lowOptions.enabled !== false;
    low.opacity = effectValue(lowOptions.opacity, 1, 0, 1);
  }
  const warning = level?.effects?.screen?.bossWarning;
  if (warning?.enabled && warning.text?.trim?.()) {
    hud.push(el('bossWarning', 'text', { name: 'Cảnh báo boss', anchor: 'tc', y: 280, w: 1000, h: 130, text: warning.text, font: 'main', size: 82, color: '#ffce5c', stroke: 5, strokeColor: '#260000', when: 'bossWarning', anim: { in: 'pop' } }));
  }
  // Keep the portrait spacing while attaching both sides of the HUD to the centre on wider screens.
  for (const e of hud) {
    const edge = /^([tmb])([lr])$/.exec(e.anchor);
    if (edge) {
      e.anchor = edge[1] + 'c';
      e.x = (e.x || 0) + (edge[2] === 'l' ? -1 : 1) * base.design.w / 2;
      if (!CENTRE_GUIDE.test(e.id)) e._side = edge[2];
    }
    if (e.anchor !== 'mc') e.safe = true;
  }
  if (level?.cleanHud && !p2) hud.splice(hud.findIndex((e) => e.id === 'giftBtn'), 1);
  const start = level?.cleanHud || p2 ? [] : [
    el('tapHint', 'text', { name: 'Chạm để chơi', anchor: 'mc', x: 0, y: px(120), w: 900, h: 120, text: '{texts.tap}', font: 'main', size: px(26), color: '#ffffff', stroke: 4, strokeColor: '#000000', anim: { idle: 'pulse' } }),
  ];
  for (const [id, name, pattern] of [
    ['healthGroup', 'Máu', p2 ? /^hp2/ : /^hp/],
    ['objectiveGroup', 'Nhiệm vụ', /^(objBg|avatar|objText)$/],
    ['ammoGroup', 'Vũ khí và đạn', p2 ? /^ammoHex/ : /^(ammo|weaponIcon)/],
    ['swipeGroup', 'Hướng dẫn vuốt', /^tut(Band|Swipe|Arrows|Hand)$/],
    ['reloadGuideGroup', 'Nút nạp đạn hướng dẫn', /^focusHex/],
    ['killGroup', 'Tiến độ tiêu diệt', /^kb/],
    ['medalsGroup', 'Huy hiệu', /^medal/],
    ['holdGuideGroup', 'Hướng dẫn giữ để bắn', /^tutHold(Panel|Lady|Text)/],
    ['reloadPanelGroup', 'Hướng dẫn nạp đạn', /^tutReload(Panel|Lady|Text)/],
    ['rocketPanelGroup', 'Hướng dẫn tên lửa', /^tutRocket(Panel|Lady|Text\d)/],
    ['quickReloadGroup', 'Nạp đạn nhanh', /^ar(Bg|Green|Mark|Text|Time|Hint)$/],
    ['fastReloadTutorialGroup', 'Hướng dẫn nạp nhanh', /^tutFastReload/],
  ]) groupHud(hud, id, name, (key) => pattern.test(key));
  // Landscape / square screens: the portrait column stays centred (tutorial panels, hold zone), the controls go back to the screen edges at a larger scale (doc.screenScale).
  for (const e of hud) {
    if (!e._side) continue;
    const anchor = e.anchor[0] + e._side, x = e.x + (e._side === 'l' ? 1 : -1) * (base.design.w / 2 + HUD_EDGE);
    e.responsive = { landscape: { anchor, x }, square: { anchor, x } };
    delete e._side;
  }
  wideTweaks(hud);
  // KICHBAN end cards share the reference layout, with the WWZ game icon and title above the store button.
  const BTN = (win) => el(win ? 'winCta' : 'loseCta', 'button', { name: win ? 'Play Now' : 'Replay', y: 675, w: 600, h: 190, fill: '#f6a81c', radius: 28, text: win ? 'PLAY NOW' : 'REPLAY', font: 'main', size: 100, color: '#ffffff', stroke: 7, strokeColor: '#7a4300', action: 'cta', anim: { in: 'pop', delay: 0.3, idle: 'pulse' } });
  const card = (win) => [
    el(win ? 'winDim' : 'loseDim', 'image', { name: 'Dim', w: 4000, h: 6000, fill: win ? 'rgba(6,8,14,0.82)' : 'rgba(30,0,0,0.82)', anim: { in: 'fade' }, locked: true }),
    el(win ? 'winTitle' : 'loseTitle', 'image', { name: win ? 'YOU WIN' : 'YOU LOSE', y: -720, w: 840, h: 210, fill: win ? 'youWin' : 'youLose', fit: 'contain', anim: { in: 'zoom' } }),
    el(win ? 'winLogo' : 'loseLogo', 'image', { name: 'Logo game', y: -80, w: 540, h: 540, fill: 'gameLogo', fit: 'contain', anim: { in: 'zoom' } }),
    el(win ? 'winName' : 'loseName', 'text', { name: 'Tên game', y: 310, w: 1000, h: 120, text: GAME_NAME, font: 'main', size: 96, color: '#ffffff', stroke: 9, strokeColor: '#b00000', anim: { in: 'slideDown' } }),
    BTN(win),
  ];
  // loading page (UI editor page "Loading", src/playable/loading.js): drawn over the boot element while the asset pack unzips. No background element on purpose: the boot colour
  // or the poster of Publish > Ad stays visible behind it. Only colours / text / data-URL images here (the pack is not readable yet): logo 600x600, LOADING..., game name below.
  const loading = [
    el('loadLogo', 'image', { name: 'Logo game', y: -300, w: 600, h: 600, fill: 'loadLogo', fit: 'contain' }),
    el('loadText', 'text', { name: 'Đang tải', y: 70, w: 900, h: 90, text: 'LOADING...', font: 'main', size: 56, color: '#ffd34d', stroke: 4, strokeColor: '#000000', anim: { idle: 'blink' } }),
    el('loadName', 'text', { name: 'Tên game', y: 225, w: 1000, h: 150, text: GAME_NAME, font: 'main', size: 120, color: '#ffffff', stroke: 10, strokeColor: '#b00000' }),
  ];
  return { ...base, assets: { ...base.assets, ...HUD_ASSETS, loadLogo: LOADING_LOGO, swipeArrows: 'unity/ui/production/playable_swipe_arrows.webp', ...(p2 ? { ...hd.assets, reloadMarker: RELOAD_MARKER, hp2Frame: 'unity/ui/production/playable_hp_frame.webp' } : level?.cleanHud ? { objectivePortrait: 'unity/ui/production/p2_tutorial_lady.webp' } : {}) }, nineSlice: { ...base.nineSlice, ...(p2 ? hd.nineSlice : {}) }, fonts: { main: { family: 'Oswald, Impact, "Arial Narrow", system-ui', fallback: 'Arial, sans-serif' } }, screenScale: { hud: HUD_SCALE }, screens: { ...base.screens, hud, start, win: card(true), lose: card(false), loading } };
}

export const WEAPON_NAMES = { w50: 'MINIGUN', w87: 'TWIN GUN', w114: 'PLASMA', w26: 'RIFLE', play_carbine: 'ASSAULT RIFLE', play_lmg: 'LMG', play_minigun: 'MINIGUN' };

/** UI editor "Preview values" (view only): fake scope values per control, labels in the uiedit strings (ue.pv.<key>) */
export const HUD_PREVIEW = [
  { key: 'hudP2', type: 'bool' }, { key: 'tutHold', type: 'bool' }, { key: 'tutReload', type: 'bool' }, { key: 'tutFastReload', type: 'bool' }, { key: 'tutRocketFz', type: 'bool' }, { key: 'dimOn', type: 'bool' }, { key: 'arOn', type: 'bool' }, { key: 'cutscene', type: 'bool' },
  { key: 'hpPct', type: 'range', min: 0, max: 1, step: 0.01, default: 0.8 },
  { key: 'tutSwipe', type: 'bool' }, { key: 'tutRocket', type: 'bool' }, { key: 'objShow', type: 'bool' },
  { key: 'missileOn', type: 'bool' }, { key: 'missileCool', type: 'bool' }, { key: 'missileCdPct', type: 'range', min: 0, max: 1, step: 0.01, default: 0.6 }, { key: 'missileMore', type: 'bool' }, { key: 'giftCta', type: 'bool' },
  { key: 'lowHp', type: 'bool' }, { key: 'reloading', type: 'bool' },
];

/** HUD scope: what the document's templates and `when` read (snapshot + director state). */
export function hudScope(snap, dir, C, settings) {
  // sample values (UI editor preview): the P2 texts use realistic strings so boxes can be sized in the editor
  if (!snap) return { ...p2Scope({}, null, null, false), killPct: 0.3, showCta: true, hudP2: true, aimCrosshair: true, perfectFrac: 0.25, reloadFrac: 0.2, reloadLeft: '1.0', killText: '1 / 16', ammoP2: '28 | 300', hpPct: 0.8, ammoText: '28/480', objective: 'KILL THEM ALL', weaponName: 'ASSAULT RIFLE', buttonMode: true, canReload: true, tutSwipe: false, tutTap: false };
  const ammoText = snap.infinite ? '∞' : snap.reserve == null ? `${snap.ammo}/∞` : `${snap.ammo}/${snap.reserve}`;
  const M = C ? C.mech : {}, cd = snap.missileCd || 0, live = snap.phase !== 'end', p2 = !!(C && C.presentation && C.presentation.hud === 'p2'), P2 = p2Scope(snap, dir, C, p2);   // the end card sits over the HUD: its buttons and tutorial stop
  return {
    ...P2,
    aimCrosshair: !snap.firing || !!snap.frozen, firingCrosshair: !!snap.firing && !snap.frozen,
    hpPct: snap.hpPct, ammoText, weaponName: WEAPON_NAMES[snap.weapon] || snap.weapon, reloading: snap.reloading,
    objective: (dir && dir.objective) || 'KILL THEM ALL',
    buttonMode: live && (C ? C.player.control === 'button' : true), canReload: live && !snap.infinite,
    healOn: !!(M.healSupport && M.healSupport.enabled), missileOn: live && !p2 && !!(M.missileSupport && M.missileSupport.enabled) && snap.missileUnlocked !== false && !snap.missileMore, missileMore: live && !p2 && !!snap.missileMore,
    tutRocket: !!(dir && dir.tut === 'rocket'), tutRocketText: (dir && dir.texts.rocket) || 'TAP TO LAUNCH A ROCKET', giftCta: live && !!snap.giftCta, objShow: !p2 && snap.round === 0 && snap.time < 5,
    healLabel: snap.healCd > 0 ? Math.ceil(snap.healCd) : '+',
    // rocket button (rocketEls): rockets left, the cooldown sweep (fraction still to go) and its seconds ("9.5 s", ToggleRocketControl)
    missileLeft: snap.missilesLeft != null ? String(snap.missilesLeft) : '', missileCdPct: Math.min(1, cd / ((M.missileSupport && M.missileSupport.cooldown) || 1)), missileCdText: `${+cd.toFixed(1)} s`,
    missileCool: cd > 0 && live && !p2 && !!(M.missileSupport && M.missileSupport.enabled) && snap.missileUnlocked !== false && !snap.missileMore, missileCoolP2: cd > 0 && !!P2.missileOnP2,
    tutSwipe: !!(dir && dir.tut === 'swipe'), tutTap: !!(dir && dir.tut === 'tap'),
    tutSwipeText: (dir && dir.texts.swipe) || 'SWIPE TO KILL ZOMBIES', tutTapText: (dir && dir.texts.tap) || 'TAP TO SHOOT',
    banner: (dir && dir.banner) || '', showRound: snap.rounds > 1, roundText: `ROUND ${snap.round + 1}/${snap.rounds}  ·  ${snap.kills}/${snap.total}`,
    lowHp: lowHealthActive(snap, C), bossWarning: !!snap.cutscene, kills: snap.kills, total: snap.total,
    showCta: !(settings && settings.ui && settings.ui.cta && settings.ui.cta.persistent === false), ctaP2: p2 && !(settings && settings.ui && settings.ui.cta && settings.ui.cta.persistent === false),
  };
}

/** The ammo hexagon the player sees in game (ammoHex / ammoHexGun / ammoHexText) and its tutorial copy (focusHex...) must be the same picture: the UI editor shows the copy on top of the
 *  real one, so that is the one a designer edits. Position (absolute, whatever group each sits in), size, text size and rotation of the copy are applied to the real one; the reload spinner
 *  keeps its offset from the hexagon. A document without both elements is returned as it is. */
const HEX_LINKS = [['focusHex', 'ammoHex'], ['focusHexGun', 'ammoHexGun'], ['focusHexText', 'ammoHexText']];
export function linkAmmoHex(doc) {
  // A document saved before the wide layouts existed: add them (controls to the screen edges, larger HUD) unless the designer already set responsive fields.
  if (doc.screens?.hud) wideTweaks(doc.screens.hud);
  if (doc.screens?.hud && !doc.screenScale?.hud) {
    doc.screenScale = { ...doc.screenScale, hud: HUD_SCALE };
    for (const e of doc.screens.hud) {
      if (e.responsive || CENTRE_GUIDE.test(e.id) || /^(kill|medals|quickReload|cut|banner|roundText|giftBtn|boss)/.test(e.id) || /Group$/.test(e.id) && /^(holdGuide|reloadPanel|rocketPanel|fastReloadTutorial|swipe)/.test(e.id) || !/^[tmb]c$/.test(e.anchor || '') || Math.abs(e.x || 0) < 200) continue;
      const side = e.x < 0 ? 'l' : 'r', anchor = e.anchor[0] + side, x = e.x + (side === 'l' ? 540 + HUD_EDGE : -540 - HUD_EDGE);
      e.responsive = { landscape: { anchor, x }, square: { anchor, x } };
    }
  }
  const weapon = findElement(doc, 'weaponIcon')?.el;
  if (findElement(doc, 'avatar')?.el.fill === 'objectivePortrait' && weapon?.type === 'image' && weapon.fill === 'weaponIcon') {
    Object.assign(weapon, weaponNameText);
  }
  // Older saved P2 UI documents can replace the default HUD and omit the new guide.
  if (findElement(doc, 'ammoHex') && !findElement(doc, 'tutFastReloadPanel')) {
    const hud = doc.screens.hud;
    const guide = fastReloadElements();
    const bar = hud.findIndex((element) => element.id === 'quickReloadGroup');
    const existing = bar < 0 ? [] : hud.splice(bar, 1);
    hud.push(...existing, ...guide.filter((element) => !findElement(doc, element.id) &&
      (!existing.length || element.id.startsWith('tutFastReload'))).map((element) => ({ ...element, safe: true })));
    doc.assets.reloadMarker ??= RELOAD_MARKER;
  }
  const origin = (hit) => (hit.parent ? [hit.parent.x || 0, hit.parent.y || 0] : [0, 0]);
  const same = (a, b) => (!a && !b) || (a && b && a.anchor === b.anchor && JSON.stringify(a.pivot) === JSON.stringify(b.pivot));
  let spinMove = null;
  for (const [from, to] of HEX_LINKS) {
    const F = findElement(doc, from), T = findElement(doc, to);
    if (!F || !T || F.screen !== T.screen) continue;
    if (!same(F.parent, T.parent) && (F.parent || T.parent)) continue;
    const [fx, fy] = origin(F), [tx, ty] = origin(T), before = [(T.el.x || 0) + tx, (T.el.y || 0) + ty];
    for (const k of ['w', 'h', 'size', 'rot', 'scale', 'scaleX', 'scaleY', 'anchor', 'pivot']) { if (F.el[k] === undefined) delete T.el[k]; else T.el[k] = JSON.parse(JSON.stringify(F.el[k])); }
    T.el.x = (F.el.x || 0) + fx - tx; T.el.y = (F.el.y || 0) + fy - ty;
    if (to === 'ammoHex') spinMove = [T.el.x + tx - before[0], T.el.y + ty - before[1]];
  }
  const spin = spinMove && findElement(doc, 'ammoHexSpin');
  if (spin) { spin.el.x = (spin.el.x || 0) + spinMove[0]; spin.el.y = (spin.el.y || 0) + spinMove[1]; }
  return doc;
}
