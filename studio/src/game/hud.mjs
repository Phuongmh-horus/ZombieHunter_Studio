// HUD of the reference screenshot (sample "Zombie Fire 3D", frame 412 x 915) as a studio-ui/1 document; editable in the studio's UI editor.
// Design canvas 1080 wide: K = 1080 / 412 converts the measured sample pixels (docs/analysis/04_SAMPLE_AD.md section 3).
import { defaultUiDoc, el } from '../shared/ui/doc.mjs';

const K = 1080 / 412;
const px = (v) => Math.round(v * K);
const PANEL = 'rgba(0,0,0,0.55)';

export function zhUiDoc() {
  const base = defaultUiDoc();
  const hud = [
    // top-left: heart + HP bar
    el('hpBg', 'image', { name: 'Khung máu', anchor: 'tl', pivot: [0, 0], x: px(7), y: px(7), w: px(228), h: px(22), fill: PANEL }),
    el('hpBar', 'progress', { name: 'Thanh máu', anchor: 'tl', pivot: [0, 0], x: px(35), y: px(11), w: px(185), h: px(14), fill: '#8E0000', frame: 'rgba(0,0,0,0.35)', bind: 'hpPct', inset: 0 }),
    el('hpIcon', 'text', { name: 'Tim', anchor: 'tl', pivot: [0, 0], x: px(12), y: px(6), w: px(22), h: px(20), text: '♥', font: 'main', size: px(17), color: '#ffffff' }),
    // objective panel
    el('objBg', 'image', { name: 'Khung nhiệm vụ', anchor: 'tl', pivot: [0, 0], x: px(7), y: px(33), w: px(221), h: px(41), fill: PANEL }),
    el('avatar', 'image', { name: 'Avatar', anchor: 'tl', pivot: [0, 0], x: px(16), y: px(37), w: px(32), h: px(32), fill: '#c9a227', radius: px(16) }),
    el('objText', 'text', { name: 'Nhiệm vụ', anchor: 'tl', pivot: [0, 0], x: px(54), y: px(41), w: px(168), h: px(24), text: '{objective}', font: 'main', size: px(17), color: '#ffffff' }),
    // top-right: weapon + ammo
    el('ammoBg', 'image', { name: 'Khung đạn', anchor: 'tr', pivot: [1, 0], x: -px(7), y: px(7), w: px(128), h: px(68), fill: PANEL }),
    el('weaponName', 'text', { name: 'Tên súng', anchor: 'tr', pivot: [1, 0], x: -px(14), y: px(14), w: px(110), h: px(30), text: '{weaponName}', font: 'main', size: px(15), color: '#ffffff' }),
    el('ammoText', 'text', { name: 'Đạn', anchor: 'tr', pivot: [1, 0], x: -px(48), y: px(50), w: px(80), h: px(22), text: '{ammoText}', font: 'main', size: px(19), color: '#ffffff' }),
    el('ammoIcon', 'text', { name: 'Biểu tượng đạn', anchor: 'tr', pivot: [1, 0], x: -px(12), y: px(50), w: px(30), h: px(22), text: '▮▮▮', font: 'main', size: px(12), color: '#ffffff' }),
    el('reloading', 'text', { name: 'Đang nạp', anchor: 'mc', x: 0, y: px(70), w: 700, h: 90, text: 'RELOADING', font: 'main', size: px(18), color: '#ffd34d', stroke: 3, strokeColor: '#000000', when: 'reloading' }),
    // crosshair: red dot, slightly above centre (sample: centre 206, ~437 of 915)
    el('crosshair', 'image', { name: 'Tâm ngắm', anchor: 'mc', x: 0, y: -px(20), w: px(10), h: px(10), fill: '#ff2a2a', radius: px(5) }),
    el('crossRing', 'image', { name: 'Vòng ngắm', anchor: 'mc', x: 0, y: -px(20), w: px(34), h: px(34), fill: 'rgba(0,0,0,0)', radius: px(17) }),
    // fire button (visual only: the game reads presses in its zone so it can be HELD) + reload button
    el('fireRing', 'image', { name: 'Vòng nút bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(78), y: -px(71), w: px(132), h: px(132), fill: 'rgba(255,255,255,0.10)', radius: px(66), when: 'buttonMode' }),
    el('fireBtn', 'image', { name: 'Nút bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(78), y: -px(71), w: px(110), h: px(110), fill: 'rgba(255,255,255,0.28)', radius: px(55), when: 'buttonMode' }),
    el('fireIcon', 'text', { name: 'Biểu tượng bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(78), y: -px(71), w: px(110), h: px(110), text: '✸', font: 'main', size: px(40), color: '#ffffff', when: 'buttonMode' }),
    el('reloadBtn', 'button', { name: 'Nạp đạn', anchor: 'bc', pivot: [0.5, 0.5], x: px(22), y: -px(65), w: px(40), h: px(40), fill: 'rgba(120,120,120,0.55)', radius: px(20), text: 'R', font: 'main', size: px(18), color: '#ffffff', action: 'reload', when: 'canReload' }),
    // supports (WWZ switches): shown only when enabled
    el('healBtn', 'button', { name: 'Hồi máu', anchor: 'bl', pivot: [0.5, 0.5], x: px(40), y: -px(190), w: px(52), h: px(52), fill: 'rgba(40,160,80,0.75)', radius: px(26), text: '{healLabel}', font: 'main', size: px(14), color: '#ffffff', action: 'heal', when: 'healOn' }),
    el('missileBtn', 'button', { name: 'Tên lửa', anchor: 'bl', pivot: [0.5, 0.5], x: px(40), y: -px(130), w: px(52), h: px(52), fill: 'rgba(200,90,30,0.8)', radius: px(26), text: '{missileLabel}', font: 'main', size: px(14), color: '#ffffff', action: 'missile', when: 'missileOn' }),
    // tutorial (sample): step 1 swipe, step 2 tap to shoot
    el('tutBand', 'image', { name: 'Nền hướng dẫn', anchor: 'mc', x: 0, y: -px(90), w: 1080, h: px(65), fill: 'rgba(0,0,0,0.45)', when: 'tutSwipe' }),
    el('tutSwipe', 'text', { name: 'Hướng dẫn vuốt', anchor: 'mc', x: 0, y: -px(90), w: 1000, h: px(50), text: '{tutSwipeText}', font: 'main', size: px(24), color: '#ffffff', when: 'tutSwipe', anim: { idle: 'pulse' } }),
    el('tutArrows', 'text', { name: 'Mũi tên', anchor: 'mc', x: 0, y: px(20), w: 900, h: px(60), text: '‹‹          ››', font: 'main', size: px(40), color: '#c8f0ff', when: 'tutSwipe', anim: { idle: 'float' } }),
    el('tutTap', 'text', { name: 'Hướng dẫn bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(122), y: -px(219), w: 760, h: px(44), text: '{tutTapText}', font: 'main', size: px(28), color: '#ffffff', stroke: 3, strokeColor: '#000000', when: 'tutTap', anim: { idle: 'pulse' } }),
    el('tutTapArrow', 'text', { name: 'Mũi tên bắn', anchor: 'br', pivot: [0.5, 0.5], x: -px(100), y: -px(160), w: px(60), h: px(50), text: '▼', font: 'main', size: px(30), color: '#72B2CD', when: 'tutTap', anim: { idle: 'float' } }),
    // persistent CTA (Publish > Ad > persistent CTA, on by default): compact, out of the fire / aim areas
    el('cta', 'button', { name: 'CTA', anchor: 'bl', pivot: [0, 1], x: px(10), y: -px(14), w: px(120), h: px(38), fill: '#ffb200', radius: px(19), text: '{texts.cta}', font: 'main', size: px(17), color: '#1a1a1a', action: 'cta', when: 'showCta', anim: { idle: 'pulse' } }),
    // banners (events -> director): booster, few left, round, low HP
    el('banner', 'text', { name: 'Thông báo', anchor: 'mc', x: 0, y: -px(170), w: 1000, h: px(46), text: '{banner}', font: 'main', size: px(26), color: '#ffe066', stroke: 4, strokeColor: '#000000', when: 'banner', anim: { in: 'pop' } }),
    el('roundText', 'text', { name: 'Đợt', anchor: 'tc', pivot: [0.5, 0], x: 0, y: px(86), w: 700, h: px(26), text: '{roundText}', font: 'main', size: px(16), color: '#ffffff', when: 'showRound' }),
    el('lowHp', 'image', { name: 'Viền đỏ máu thấp', anchor: 'mc', x: 0, y: 0, w: 4000, h: 6000, fill: 'rgba(160,0,0,0.22)', when: 'lowHp', anim: { idle: 'pulse' }, locked: true }),   // full screen: locked so a drag over it selects an area in the UI editor
  ];
  const start = [el('tapHint', 'text', { name: 'Chạm để chơi', anchor: 'mc', x: 0, y: px(120), w: 900, h: 120, text: '{texts.tap}', font: 'main', size: px(26), color: '#ffffff', stroke: 4, strokeColor: '#000000', anim: { idle: 'pulse' } })];
  return { ...base, fonts: { main: { family: 'Oswald, Impact, "Arial Narrow", system-ui', fallback: 'Arial, sans-serif' } }, screens: { ...base.screens, hud, start } };
}

export const WEAPON_NAMES = { w50: 'MINIGUN', w87: 'TWIN GUN', w114: 'PLASMA', w26: 'RIFLE' };

/** HUD scope: what the document's templates and `when` read (snapshot + director state). */
export function hudScope(snap, dir, C, settings) {
  if (!snap) return { showCta: true, hpPct: 0.8, ammoText: '28/480', objective: 'KILL THEM ALL', weaponName: 'MINIGUN', buttonMode: true, canReload: true, tutSwipe: false, tutTap: false };
  const ammoText = snap.infinite ? '∞' : snap.reserve == null ? `${snap.ammo}/${snap.mag}` : `${snap.ammo}/${snap.reserve}`;
  const M = C ? C.mech : {};
  return {
    hpPct: snap.hpPct, ammoText, weaponName: WEAPON_NAMES[snap.weapon] || snap.weapon, reloading: snap.reloading,
    objective: (dir && dir.objective) || 'KILL THEM ALL',
    buttonMode: C ? C.player.control === 'button' : true, canReload: !snap.infinite,
    healOn: !!(M.healSupport && M.healSupport.enabled), missileOn: !!(M.missileSupport && M.missileSupport.enabled),
    healLabel: snap.healCd > 0 ? Math.ceil(snap.healCd) : '+', missileLabel: snap.missileCd > 0 ? Math.ceil(snap.missileCd) : '✈',
    tutSwipe: !!(dir && dir.tut === 'swipe'), tutTap: !!(dir && dir.tut === 'tap'),
    tutSwipeText: (dir && dir.texts.swipe) || 'SWIPE TO KILL ZOMBIES', tutTapText: (dir && dir.texts.tap) || 'TAP TO SHOOT',
    banner: (dir && dir.banner) || '', showRound: snap.rounds > 1, roundText: `ROUND ${snap.round + 1}/${snap.rounds}  ·  ${snap.kills}/${snap.total}`,
    lowHp: snap.lowHp, kills: snap.kills, total: snap.total,
    showCta: !(settings && settings.ui && settings.ui.cta && settings.ui.cta.persistent === false),
  };
}
