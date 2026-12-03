// HUD of the reference screenshot (sample "Zombie Fire 3D", frame 412 x 915) as a studio-ui/1 document; editable in the studio's UI editor.
// Design canvas 1080 wide: K = 1080 / 412 converts the measured sample pixels (docs/analysis/04_SAMPLE_AD.md section 3).
import { defaultUiDoc, el } from '../shared/ui/doc.mjs';
import { p2Scope } from './hud2scope.mjs';

/** the classic HUD elements a playable-2 HUD keeps (everything else of the classic HUD is replaced by the scenario's `hudDoc.elements`) */
const P2_KEEP = new Set(['crosshair', 'crossRing', 'healBtn', 'giftBtn', 'banner', 'lowHp']);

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
  laserGun: 'unity/ui/production/playable_laser_gun.webp',   // PLA Weapon114 at 256 px (convert-playable-ui.mjs): every build carries these images
};
const GAME_NAME = 'ZOMBIE HUNTER';
const K = 1080 / 412;
const px = (v) => Math.round(v * K);
const PANEL = 'rgba(0,0,0,0.55)';

/** `level` = the scenario being edited / exported / played: a scenario with `hud: 'p2'` and a `hudDoc` (elements + sprites + nine-slice, written by build.mjs kichban2() from hud2.mjs) gets that HUD
 *  INSTEAD of the classic one, so its sprites ship only with it and the runtime carries none of its element code; no level (or any other) = the classic HUD, byte for byte what it was. */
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
    el('weaponIcon', 'image', { name: 'Biểu tượng súng', anchor: 'tr', pivot: [1, 0], x: -px(30), y: px(9), w: px(96), h: px(40), fill: 'weaponIcon', fit: 'contain' }),
    el('ammoText', 'text', { name: 'Đạn', anchor: 'tr', pivot: [1, 0], x: -px(48), y: px(50), w: px(80), h: px(22), text: '{ammoText}', font: 'main', size: px(19), color: '#ffffff' }),
    el('ammoIcon', 'text', { name: 'Biểu tượng đạn', anchor: 'tr', pivot: [1, 0], x: -px(12), y: px(50), w: px(30), h: px(22), text: '▮▮▮', font: 'main', size: px(12), color: '#ffffff' }),
    el('reloading', 'text', { name: 'Đang nạp', anchor: 'mc', x: 0, y: px(70), w: 700, h: 90, text: 'RELOADING', font: 'main', size: px(18), color: '#ffd34d', stroke: 3, strokeColor: '#000000', when: 'reloading' }),
    // crosshair: red dot, slightly above centre (sample: centre 206, ~437 of 915)
    el('crosshair', 'image', { name: 'Tâm ngắm', anchor: 'mc', x: 0, y: -px(20), w: px(10), h: px(10), fill: '#ff2a2a', radius: px(5) }),
    el('crossRing', 'image', { name: 'Vòng ngắm', anchor: 'mc', x: 0, y: -px(20), w: px(34), h: px(34), fill: 'rgba(0,0,0,0)', radius: px(17) }),
    // fire button (visual only: the game reads presses in its zone so it can be HELD): the red FIRE button of the brief, same centre / size as the sample ring
    el('fireBtn', 'image', { name: 'Nút bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(78), y: -px(71), w: px(132), h: px(132), fill: 'fire', when: 'buttonMode' }),
    el('reloadBtn', 'button', { name: 'Nạp đạn', anchor: 'bc', pivot: [0.5, 0.5], x: px(22), y: -px(65), w: px(40), h: px(40), fill: 'reload', fit: 'contain', action: 'reload', when: 'canReload' }),
    // supports (WWZ switches): shown only when enabled; the rocket appears when round 2 unlocks it, and becomes GET MORE (store) once both rockets are gone
    el('healBtn', 'button', { name: 'Hồi máu', anchor: 'bl', pivot: [0.5, 0.5], x: px(40), y: -px(190), w: px(52), h: px(52), fill: 'rgba(40,160,80,0.75)', radius: px(26), text: '{healLabel}', font: 'main', size: px(14), color: '#ffffff', action: 'heal', when: 'healOn' }),
    el('missileBtn', 'button', { name: 'Tên lửa', anchor: 'bl', pivot: [0.5, 0.5], x: px(56), y: -px(150), w: px(88), h: px(60), fill: 'rgba(214,92,24,0.92)', radius: px(14), text: '{missileLabel}', font: 'main', size: px(16), color: '#ffffff', stroke: 3, strokeColor: '#000000', action: 'missile', when: 'missileOn' }),
    el('missileMore', 'button', { name: 'Thêm tên lửa (store)', anchor: 'bl', pivot: [0.5, 0.5], x: px(62), y: -px(150), w: px(100), h: px(60), fill: '#22b24c', radius: px(14), text: 'GET MORE', font: 'main', size: px(16), color: '#ffffff', stroke: 3, strokeColor: '#000000', action: 'cta', when: 'missileMore', anim: { in: 'pop', idle: 'pulse' } }),
    el('giftBtn', 'button', { name: 'Nhận quà (store)', anchor: 'tc', pivot: [0.5, 0], x: 0, y: px(150), w: px(250), h: px(60), fill: '#e11d1d', radius: px(30), text: 'CLAIM YOUR GIFT!', font: 'main', size: px(24), color: '#ffffff', stroke: 3, strokeColor: '#000000', action: 'cta', when: 'giftCta', anim: { in: 'pop', idle: 'pulse' } }),
    // tutorial: 1) a blinking hand + "SWIPE TO KILL ZOMBIES" until the first swipe, 2) the rocket guide when round 2 unlocks it
    el('tutBand', 'image', { name: 'Nền hướng dẫn', anchor: 'mc', x: 0, y: -px(90), w: 1080, h: px(65), fill: 'rgba(0,0,0,0.45)', when: 'tutSwipe' }),
    el('tutSwipe', 'text', { name: 'Hướng dẫn vuốt', anchor: 'mc', x: 0, y: -px(90), w: 1000, h: px(50), text: '{tutSwipeText}', font: 'main', size: px(24), color: '#ffffff', stroke: 3, strokeColor: '#000000', when: 'tutSwipe', anim: { idle: 'blink' } }),
    el('tutArrows', 'text', { name: 'Mũi tên', anchor: 'mc', x: 0, y: px(20), w: 900, h: px(60), text: '‹‹          ››', font: 'main', size: px(40), color: '#c8f0ff', when: 'tutSwipe', anim: { idle: 'float' } }),
    el('tutHand', 'image', { name: 'Bàn tay hướng dẫn', anchor: 'mc', pivot: [0.04, 0.02], x: 0, y: px(150), w: px(64), h: px(64), fill: 'pointingHand', fit: 'contain', when: 'tutSwipe', anim: { idle: 'blink' } }),
    el('tutTap', 'text', { name: 'Hướng dẫn bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(122), y: -px(219), w: 760, h: px(44), text: '{tutTapText}', font: 'main', size: px(28), color: '#ffffff', stroke: 3, strokeColor: '#000000', when: 'tutTap', anim: { idle: 'pulse' } }),
    el('tutTapArrow', 'text', { name: 'Mũi tên bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(100), y: -px(160), w: px(60), h: px(50), text: '▼', font: 'main', size: px(30), color: '#72B2CD', when: 'tutTap', anim: { idle: 'float' } }),
    el('tutRocketText', 'text', { name: 'Hướng dẫn tên lửa', anchor: 'bl', pivot: [0, 0.5], x: px(12), y: -px(222), w: px(300), h: px(40), text: '{tutRocketText}', font: 'main', size: px(20), color: '#ffffff', stroke: 3, strokeColor: '#000000', align: 'left', when: 'tutRocket', anim: { idle: 'blink' } }),
    el('tutRocketHand', 'image', { name: 'Tay chỉ tên lửa', anchor: 'bl', pivot: [0.04, 0.02], x: px(62), y: -px(128), w: px(56), h: px(56), fill: 'pointingHand', fit: 'contain', when: 'tutRocket', anim: { idle: 'blink' } }),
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
  if (p2) hud.splice(0, hud.length, ...hud.filter((e) => P2_KEEP.has(e.id)).flatMap((e) => (e.id === 'banner' ? [...hd.elements.map((x) => ({ ...x })), e] : [e])));
  for (const e of hud) if (e.anchor !== 'mc') e.safe = true;   // edge / corner HUD stays clear of notches and home bars (runtime `safe`, U3); centred items keep the full screen
  const start = [el('tapHint', 'text', { name: 'Chạm để chơi', anchor: 'mc', x: 0, y: px(120), w: 900, h: 120, text: '{texts.tap}', font: 'main', size: px(26), color: '#ffffff', stroke: 4, strokeColor: '#000000', anim: { idle: 'pulse' } })];
  // end cards (KICHBAN + reference Playable/Screenshot ... 11-45-35): the game name, the original YOU WIN / YOU LOSE art, then on a win the Laser Gun "UNLOCKED" teaser
  // (the win card promises the next gun), and a pulsing yellow button that opens the store (Replay after a loss, Play Now after a win). Design canvas 1080 x 2399 (412 x 915).
  const BTN = (win) => el(win ? 'winCta' : 'loseCta', 'button', { name: win ? 'Play Now' : 'Replay', y: win ? 816 : 520, w: 600, h: 190, fill: '#f6a81c', radius: 28, text: win ? 'PLAY NOW' : 'REPLAY', font: 'main', size: 100, color: '#ffffff', stroke: 7, strokeColor: '#7a4300', action: 'cta', anim: { in: 'pop', delay: 0.3, idle: 'pulse' } });
  const card = (win) => [
    el(win ? 'winDim' : 'loseDim', 'image', { name: 'Dim', w: 4000, h: 6000, fill: win ? 'rgba(6,8,14,0.55)' : 'rgba(30,0,0,0.62)', anim: { in: 'fade' }, locked: true }),
    el(win ? 'winName' : 'loseName', 'text', { name: 'Tên game', anchor: 'tc', pivot: [0.5, 0], y: win ? 150 : 330, w: 1000, h: 120, text: GAME_NAME, font: 'main', size: 96, color: '#ffffff', stroke: 9, strokeColor: '#b00000', anim: { in: 'slideDown' } }),
    ...(win ? [
      el('winGun', 'image', { name: 'Súng mở khoá', y: -330, w: 860, h: 860, fill: 'laserGun', fit: 'contain', anim: { in: 'zoom' } }),
      el('winTitle', 'image', { name: 'YOU WIN', anchor: 'tc', pivot: [0.5, 0], y: 330, w: 800, h: 209, fill: 'youWin', fit: 'contain', anim: { in: 'zoom' } }),
      el('winUnlock1', 'text', { name: 'Tên súng', y: 250, w: 1000, h: 200, text: 'LASER GUN', font: 'main', size: 150, color: '#ffffff', stroke: 10, strokeColor: '#000000', anim: { in: 'slideUp', delay: 0.15 } }),
      el('winUnlock2', 'text', { name: 'Mở khoá', y: 470, w: 1000, h: 220, text: 'UNLOCKED', font: 'main', size: 185, color: '#1fa532', stroke: 10, strokeColor: '#06260c', anim: { in: 'slideUp', delay: 0.25 } }),
    ] : [
      el('loseTitle', 'image', { name: 'YOU LOSE', y: -150, w: 900, h: 203, fill: 'youLose', fit: 'contain', anim: { in: 'zoom' } }),
      el('loseText', 'text', { name: 'Thử lại', y: 190, w: 1000, h: 200, text: 'TRY AGAIN!', font: 'main', size: 150, color: '#ffffff', stroke: 10, strokeColor: '#000000', anim: { in: 'slideUp', delay: 0.15 } }),
    ]),
    BTN(win),
  ];
  // loading page (UI editor page "Loading", src/playable/loading.js): drawn over the boot element while the asset pack unzips. No background element on purpose: the boot colour
  // or the poster of Publish > Ad stays visible behind it. Only colours / text here (the pack is not readable yet).
  const loading = [
    el('loadName', 'text', { name: 'Tên game', y: -120, w: 1000, h: 150, text: GAME_NAME, font: 'main', size: 120, color: '#ffffff', stroke: 10, strokeColor: '#b00000' }),
    el('loadText', 'text', { name: 'Đang tải', y: 70, w: 900, h: 90, text: 'LOADING...', font: 'main', size: 56, color: '#ffd34d', stroke: 4, strokeColor: '#000000', anim: { idle: 'blink' } }),
  ];
  return { ...base, assets: { ...base.assets, ...HUD_ASSETS, ...(p2 ? hd.assets : {}) }, nineSlice: { ...base.nineSlice, ...(p2 ? hd.nineSlice : {}) }, fonts: { main: { family: 'Oswald, Impact, "Arial Narrow", system-ui', fallback: 'Arial, sans-serif' } }, screens: { ...base.screens, hud, start, win: card(true), lose: card(false), loading } };
}

export const WEAPON_NAMES = { w50: 'MINIGUN', w87: 'TWIN GUN', w114: 'PLASMA', w26: 'RIFLE', play_carbine: 'ASSAULT RIFLE', play_lmg: 'LMG', play_minigun: 'MINIGUN' };

/** UI editor "Preview values" (view only): fake scope values per control, labels in the uiedit strings (ue.pv.<key>) */
export const HUD_PREVIEW = [
  { key: 'hudP2', type: 'bool' }, { key: 'tutHold', type: 'bool' }, { key: 'tutReload', type: 'bool' }, { key: 'tutRocketFz', type: 'bool' }, { key: 'dimOn', type: 'bool' }, { key: 'arOn', type: 'bool' }, { key: 'cutscene', type: 'bool' },
  { key: 'hpPct', type: 'range', min: 0, max: 1, step: 0.01, default: 0.8 },
  { key: 'tutSwipe', type: 'bool' }, { key: 'tutRocket', type: 'bool' }, { key: 'objShow', type: 'bool' },
  { key: 'missileOn', type: 'bool' }, { key: 'missileMore', type: 'bool' }, { key: 'giftCta', type: 'bool' },
  { key: 'lowHp', type: 'bool' }, { key: 'reloading', type: 'bool' },
];

/** HUD scope: what the document's templates and `when` read (snapshot + director state). */
export function hudScope(snap, dir, C, settings) {
  if (!snap) return { ...p2Scope({}, null, null, false), showCta: true, hpPct: 0.8, ammoText: '28/480', objective: 'KILL THEM ALL', weaponName: 'MINIGUN', buttonMode: true, canReload: true, tutSwipe: false, tutTap: false };
  const ammoText = snap.infinite ? '∞' : snap.reserve == null ? `${snap.ammo}/${snap.mag}` : `${snap.ammo}/${snap.reserve}`;
  const M = C ? C.mech : {}, live = snap.phase !== 'end', p2 = !!(C && C.presentation && C.presentation.hud === 'p2'), P2 = p2Scope(snap, dir, C, p2);   // the end card sits over the HUD: its buttons and tutorial stop
  return {
    ...P2,
    hpPct: snap.hpPct, ammoText, weaponName: WEAPON_NAMES[snap.weapon] || snap.weapon, reloading: snap.reloading,
    objective: (dir && dir.objective) || 'KILL THEM ALL',
    buttonMode: live && (C ? C.player.control === 'button' : true), canReload: live && !snap.infinite,
    healOn: !!(M.healSupport && M.healSupport.enabled), missileOn: live && !p2 && !!(M.missileSupport && M.missileSupport.enabled) && snap.missileUnlocked !== false && !snap.missileMore, missileMore: live && !p2 && !!snap.missileMore,
    tutRocket: !!(dir && dir.tut === 'rocket'), tutRocketText: (dir && dir.texts.rocket) || 'TAP TO LAUNCH A ROCKET', giftCta: live && !!snap.giftCta, objShow: !p2 && snap.round === 0 && snap.time < 5,
    healLabel: snap.healCd > 0 ? Math.ceil(snap.healCd) : '+', missileLabel: snap.missileCd > 0 ? Math.ceil(snap.missileCd) : snap.missilesLeft != null ? `ROCKET x${snap.missilesLeft}` : 'ROCKET',
    tutSwipe: !!(dir && dir.tut === 'swipe'), tutTap: !!(dir && dir.tut === 'tap'),
    tutSwipeText: (dir && dir.texts.swipe) || 'SWIPE TO KILL ZOMBIES', tutTapText: (dir && dir.texts.tap) || 'TAP TO SHOOT',
    banner: (dir && dir.banner) || '', showRound: snap.rounds > 1, roundText: `ROUND ${snap.round + 1}/${snap.rounds}  ·  ${snap.kills}/${snap.total}`,
    lowHp: snap.lowHp, kills: snap.kills, total: snap.total,
    showCta: !(settings && settings.ui && settings.ui.cta && settings.ui.cta.persistent === false), ctaP2: p2 && !(settings && settings.ui && settings.ui.cta && settings.ui.cta.persistent === false),
  };
}
