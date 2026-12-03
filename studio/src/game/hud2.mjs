// HUD of "playable 2" (KICHBAN.md "Order playable 2", reference html_ZH14_op4_Playable_Tutorial_Manh.html, screenshots Playable/Screenshot ... 09-47-41.png and Tutorial.png; ADR 0013)
// as the elements of the HUD screen of a scenario with `hud: 'p2'` (hud.mjs zhUiDoc(level): the classic layout is replaced, not extended, so playable 1 keeps its bytes).
// Positions are measured on the 406 x 847 reference screenshot.
import { el } from '../shared/ui/doc.mjs';

const K = 1080 / 406;
const q = (v) => Math.round(v * K);
const U = 'unity/ui/production/';
/** sprites of the original game (PLA battle atlas, already in the bank): medals, ammo hexagon, dog tag, bars; see docs/GAMEPLAY.md section 7 */
export const HUD2_ASSETS = {
  medal0: `${U}UI_BattleAtlas1_Multykill_0-fc99bd.webp`, medal1: `${U}UI_BattleAtlas1_Multykill_1-fc99bd.webp`, medal2: `${U}UI_BattleAtlas1_Multykill_2-fc99bd.webp`,
  medal3: `${U}UI_BattleAtlas1_Multykill_3-fc99bd.webp`, medal4: `${U}UI_BattleAtlas1_Multykill_4-fc99bd.webp`,
  hex: `${U}UI_BattleAtlas1_Portrait_4-f21ede.webp`, hexGlow: `${U}UI_BattleAtlas1_Multykill_5-fc99bd.webp`, dogTag: `${U}3-fa9d01.webp`,
  reloadIcon: `${U}UI_BattleAtlas1_Portrait_19-f21ede.webp`, gunIcon: `${U}playable_weapon_icon.webp`,
  // tutorial art: WWZ / PLA sprites converted by convert-playable2-ui.mjs; the lady is a stand-in for the reference's portrait (ADR 0013); hand / arrow / zone: convert-playable2-hand.mjs
  chevrons: `${U}p2_chevrons.webp`, tutPanel: `${U}p2_tutorial_panel.webp`, tutLady: `${U}p2_tutorial_lady.webp`, tutHand: `${U}p2_hand.webp`, tutArrow: `${U}p2_swipe_arrow.webp`, tutZone: `${U}p2_hold_zone.webp`,
};
/** nine-slice of the tutorial panel [top, right, bottom, left] (WWZ Tutoriall/Boder.png: bubble tail on the left) */
export const HUD2_NINE = { tutPanel: [39, 26, 22, 36] };
const MEDALS = 5, MEDAL_X = [-128, -61, 4, 67, 132];   // icon centres relative to the screen centre on the reference

/** the P2 HUD elements */
export function p2Elements() {
  const out = [];
  const A = (id, type, o) => out.push(el(id, type, o));
  // ---- top: kill-progress bar (dog tag + yellow bar + "14 / 16") and the multikill medal row
  A('kbBg', 'image', { name: 'Thanh tiêu diệt (khung)', anchor: 'tc', pivot: [0.5, 0], x: q(4), y: q(21), w: q(284), h: q(32), fill: 'rgba(14,18,26,0.88)', radius: q(5), when: 'hudP2' });
  A('kbFill', 'progress', { name: 'Thanh tiêu diệt', anchor: 'tc', pivot: [0.5, 0], x: q(4), y: q(24), w: q(278), h: q(26), fill: '#fdb524', frame: 'rgba(0,0,0,0)', bind: 'killPct', inset: 0, radius: q(3), when: 'hudP2' });
  A('kbText', 'text', { name: 'Số tiêu diệt', anchor: 'tc', pivot: [0.5, 0], x: q(4), y: q(24), w: q(278), h: q(26), text: '{killText}', font: 'main', size: q(15), color: '#ffffff', stroke: 2, strokeColor: '#3a2600', when: 'hudP2' });
  A('kbIcon', 'image', { name: 'Biểu tượng tiêu diệt', anchor: 'tl', pivot: [0.5, 0.5], x: q(50), y: q(37), w: q(40), h: q(46), fill: 'dogTag', fit: 'contain', when: 'hudP2' });
  for (let i = 0; i < MEDALS; i++) {
    A(`medalDim${i}`, 'image', { name: `Huy hiệu ${i + 1} (mờ)`, anchor: 'tc', pivot: [0.5, 0.5], x: q(MEDAL_X[i]), y: q(103), w: q(46), h: q(46), fill: `medal${i}`, fit: 'contain', opacity: 0.32, when: 'hudP2' });
    A(`medalOn${i}`, 'image', { name: `Huy hiệu ${i + 1}`, anchor: 'tc', pivot: [0.5, 0.5], x: q(MEDAL_X[i]), y: q(103), w: q(46), h: q(46), fill: `medal${i}`, fit: 'contain', when: `medalHas${i}`, anim: { in: 'pop' } });
    A(`medalCnt${i}`, 'text', { name: `Số huy hiệu ${i + 1}`, anchor: 'tc', pivot: [0, 0.5], x: q(MEDAL_X[i] + 14), y: q(118), w: q(24), h: q(18), text: `{medalCnt${i}}`, font: 'main', size: q(13), color: '#ffffff', stroke: 2, strokeColor: '#000000', align: 'left', when: `medalHas${i}` });
  }
  // ---- left: vertical HP bar (a horizontal bar turned -90 deg: it fills upward) and the ammo hexagon, which is also the reload button
  A('hp2Bg', 'image', { name: 'Thanh máu (khung)', anchor: 'bl', pivot: [0.5, 0.5], x: q(38), y: -q(177), w: q(30), h: q(172), fill: 'rgba(0,0,0,0.45)', radius: q(4), when: 'hudP2' });
  A('hp2Bar', 'progress', { name: 'Thanh máu dọc', anchor: 'bl', pivot: [0.5, 0.5], x: q(38), y: -q(177), w: q(166), h: q(24), rot: -90, fill: '#3fd03a', frame: 'rgba(0,0,0,0)', bind: 'hpPct', inset: 0, when: 'hudP2' });
  A('hp2Plus', 'text', { name: 'Dấu cộng', anchor: 'bl', pivot: [0.5, 0.5], x: q(38), y: -q(112), w: q(24), h: q(24), text: '+', font: 'main', size: q(20), color: '#ffffff', stroke: 3, strokeColor: '#0a3a0a', when: 'hudP2' });
  A('ammoHex', 'button', { name: 'Ô đạn / nạp đạn', anchor: 'bl', pivot: [0.5, 0.5], x: q(51), y: -q(77), w: q(60), h: q(66), fill: 'hex', fit: 'contain', action: 'reload', when: 'hudP2' });
  A('ammoHexGun', 'image', { name: 'Súng', anchor: 'bl', pivot: [0.5, 0.5], x: q(51), y: -q(88), w: q(38), h: q(22), fill: 'gunIcon', fit: 'contain', when: 'hudP2' });
  A('ammoHexText', 'text', { name: 'Đạn', anchor: 'bl', pivot: [0.5, 0.5], x: q(51), y: -q(66), w: q(56), h: q(16), text: '{ammoP2}', font: 'main', size: q(11), color: '#ffffff', stroke: 2, strokeColor: '#000000', when: 'hudP2' });
  A('ammoHexSpin', 'image', { name: 'Đang nạp', anchor: 'bl', pivot: [0.5, 0.5], x: q(51), y: -q(77), w: q(40), h: q(40), fill: 'reloadIcon', fit: 'contain', when: 'reloadingP2', anim: { idle: 'pulse' } });
  // ---- active reload (ref Canvas_GamePlay): "RELOADING 1.9", an orange bar with a green first part, the marker sweeping across, "Tap to speed up"
  A('arBg', 'image', { name: 'Thanh nạp nhanh (khung)', anchor: 'tc', pivot: [0.5, 0], x: 0, y: q(150), w: q(236), h: q(34), fill: '#e8a317', radius: q(2), when: 'arOn' });
  A('arGreen', 'image', { name: 'Vùng xanh (hoàn hảo)', anchor: 'tc', pivot: [0, 0], x: -q(118), y: q(150), w: q(118) * 0.5, h: q(34), fill: '#34c24a', radius: q(2), when: 'arOn' });
  A('arMark', 'progress', { name: 'Con trỏ nạp nhanh', anchor: 'tc', pivot: [0, 0], x: -q(118), y: q(150), w: q(236), h: q(34), fill: 'rgba(255,255,255,0.45)', frame: 'rgba(0,0,0,0)', bind: 'reloadFrac', inset: 0, when: 'arOn' });
  A('arText', 'text', { name: 'Đang nạp', anchor: 'tc', pivot: [0, 0], x: -q(118), y: q(136), w: q(150), h: q(14), text: 'RELOADING  {reloadLeft}', font: 'main', size: q(10), color: '#ffffff', stroke: 2, strokeColor: '#000000', align: 'left', when: 'arOn' });
  A('arHint', 'text', { name: 'Chạm để nhanh hơn', anchor: 'tc', pivot: [0.5, 0], x: 0, y: q(186), w: q(236), h: q(16), text: 'Tap to speed up', font: 'main', size: q(11), color: '#ffffff', stroke: 2, strokeColor: '#000000', when: 'arOn', anim: { idle: 'blink' } });
  // ---- rocket buttons of the P2 layout (bottom right: the classic ones sit bottom left where the hexagon is)
  A('missileBtn2', 'button', { name: 'Tên lửa', anchor: 'br', pivot: [0.5, 0.5], x: -q(54), y: -q(120), w: q(84), h: q(58), fill: 'rgba(214,92,24,0.92)', radius: q(14), text: '{missileLabel}', font: 'main', size: q(15), color: '#ffffff', stroke: 3, strokeColor: '#000000', action: 'missile', when: 'missileOnP2' });
  A('missileMore2', 'button', { name: 'Thêm tên lửa (store)', anchor: 'br', pivot: [0.5, 0.5], x: -q(54), y: -q(120), w: q(96), h: q(58), fill: '#22b24c', radius: q(14), text: 'GET MORE', font: 'main', size: q(15), color: '#ffffff', stroke: 3, strokeColor: '#000000', action: 'cta', when: 'missileMoreP2', anim: { in: 'pop', idle: 'pulse' } });
  A('cta2', 'button', { name: 'CTA', anchor: 'br', pivot: [1, 1], x: -q(10), y: -q(12), w: q(110), h: q(34), fill: '#ffb200', radius: q(17), text: '{texts.cta}', font: 'main', size: q(15), color: '#1a1a1a', action: 'cta', when: 'ctaP2', anim: { idle: 'pulse' } });
  // ---- letterbox of the boss cutscene (the reference hides its gameplay canvas: the bars cover the top and bottom HUD)
  A('cutTop', 'image', { name: 'Dải đen trên', anchor: 'tc', pivot: [0.5, 0], x: 0, y: 0, w: 4000, h: q(120), fill: '#000000', when: 'cutscene', locked: true });
  A('cutBottom', 'image', { name: 'Dải đen dưới', anchor: 'bc', pivot: [0.5, 1], x: 0, y: 0, w: 4000, h: q(150), fill: '#000000', when: 'cutscene', locked: true });
  // ---- tutorial 1: "HOLD TO SHOOT" panel (portrait + amber text), dotted hold zone, hand + curved arrow
  const panel = (id, y, lines, when, h = 64) => {
    A(`${id}Panel`, 'image', { name: 'Khung hướng dẫn', anchor: 'tl', pivot: [0, 0], x: q(50), y: q(y), w: q(300), h: q(h), fill: 'tutPanel', when });
    A(`${id}Lady`, 'image', { name: 'Nhân vật hướng dẫn', anchor: 'tl', pivot: [0, 1], x: q(54), y: q(y + h + 2), w: q(78), h: q(104), fill: 'tutLady', fit: 'contain', when });
    lines.forEach(([text, color], i) => A(`${id}Text${i}`, 'text', { name: `Chữ hướng dẫn ${i + 1}`, anchor: 'tl', pivot: [0, 0.5], x: q(150), y: q(y + h / 2 + (i - (lines.length - 1) / 2) * q(16) / K * 1.0), w: q(196), h: q(26), text, font: 'main', size: lines.length > 1 ? q(15) : q(26), color, stroke: 1, strokeColor: '#000000', align: 'left', when }));
  };
  panel('tutHold', 185, [['HOLD TO SHOOT', '#f5a623']], 'tutHold');
  A('tutHoldZone', 'image', { name: 'Vùng giữ (nét đứt)', anchor: 'bl', pivot: [0.5, 0.5], x: q(203), y: -q(135), w: q(262), h: q(324), fill: 'tutZone', fit: 'contain', when: 'tutHold', locked: true });
  A('tutHoldArrow', 'image', { name: 'Mũi tên vuốt', anchor: 'bl', pivot: [0.5, 0.5], x: q(205), y: -q(205), w: q(110), h: q(86), fill: 'tutArrow', fit: 'contain', when: 'tutHold', anim: { idle: 'blink' } });
  A('tutHoldHand', 'image', { name: 'Bàn tay giữ', anchor: 'br', pivot: [1, 1], x: -q(14), y: -q(2), w: q(120), h: q(140), fill: 'tutHand', fit: 'contain', when: 'tutHold', anim: { idle: 'float' } });
  // ---- tutorial 2 / 3: the game is frozen (sim.frozen), the screen is dimmed and the button to press is drawn above the dim
  A('tutDim', 'image', { name: 'Làm tối (hướng dẫn)', anchor: 'mc', x: 0, y: 0, w: 4000, h: 6000, fill: 'rgba(0,0,0,0.72)', when: 'dimOn', locked: true });
  panel('tutReload', 395, [['TAP THIS BUTTON TO', '#ffffff'], ['RELOAD', '#f5a623']], 'tutReload', 52);
  A('focusHexGlow', 'image', { name: 'Viền sáng ô đạn', anchor: 'bl', pivot: [0.5, 0.5], x: q(51), y: -q(77), w: q(80), h: q(88), fill: 'hexGlow', fit: 'contain', when: 'tutReload', anim: { idle: 'pulse' } });
  A('focusHex', 'button', { name: 'Ô đạn (tiêu điểm)', anchor: 'bl', pivot: [0.5, 0.5], x: q(51), y: -q(77), w: q(60), h: q(66), fill: 'hex', fit: 'contain', action: 'reload', when: 'tutReload' });
  A('focusHexGun', 'image', { name: 'Súng', anchor: 'bl', pivot: [0.5, 0.5], x: q(51), y: -q(88), w: q(38), h: q(22), fill: 'gunIcon', fit: 'contain', when: 'tutReload' });
  A('focusHexText', 'text', { name: 'Đạn', anchor: 'bl', pivot: [0.5, 0.5], x: q(51), y: -q(66), w: q(56), h: q(16), text: '{ammoP2}', font: 'main', size: q(11), color: '#ffffff', stroke: 2, strokeColor: '#000000', when: 'tutReload' });
  A('focusHexArrow', 'image', { name: 'Mũi tên chỉ ô đạn', anchor: 'bl', pivot: [0.5, 0.5], x: q(98), y: -q(86), w: q(46), h: q(46), fill: 'chevrons', fit: 'contain', rot: 45, when: 'tutReload', anim: { idle: 'float' } });
  panel('tutRocket', 150, [['TAP THE ROCKET BUTTON', '#ffffff'], ['TO LAUNCH A ROCKET', '#f5a623']], 'tutRocketFz', 52);
  A('focusRocketGlow', 'image', { name: 'Viền sáng tên lửa', anchor: 'br', pivot: [0.5, 0.5], x: -q(54), y: -q(120), w: q(110), h: q(80), fill: 'rgba(255,214,77,0.55)', radius: q(22), when: 'tutRocketFz', anim: { idle: 'pulse' } });
  A('focusRocket', 'button', { name: 'Tên lửa (tiêu điểm)', anchor: 'br', pivot: [0.5, 0.5], x: -q(54), y: -q(120), w: q(84), h: q(58), fill: 'rgba(214,92,24,0.97)', radius: q(14), text: '{missileLabel}', font: 'main', size: q(15), color: '#ffffff', stroke: 3, strokeColor: '#000000', action: 'missile', when: 'tutRocketFz' });
  A('focusRocketHand', 'image', { name: 'Tay chỉ tên lửa', anchor: 'br', pivot: [0.3, 0.05], x: -q(40), y: -q(100), w: q(60), h: q(70), fill: 'tutHand', fit: 'contain', when: 'tutRocketFz', anim: { idle: 'float' } });
  return out;
}

/** the classic HUD elements the P2 layout keeps (everything else of the classic HUD is replaced by `p2Elements`) */
export const P2_KEEP = new Set(['crosshair', 'crossRing', 'healBtn', 'giftBtn', 'banner', 'lowHp']);

/** scope keys of the P2 elements (merged into hudScope; every key is false / empty when the scenario is not a P2 one) */
export function p2Scope(snap, dir, C, on) {
  const out = { hudP2: on };
  for (let i = 0; i < MEDALS; i++) { out[`medalHas${i}`] = false; out[`medalCnt${i}`] = ''; }
  if (!on) return out;
  const live = snap.phase !== 'end', frozen = snap.frozen || null, medals = snap.medals || [];
  const arOn = !!(C && C.mech.activeReload.enabled), reloading = !!snap.reloading && !snap.infinite;
  for (let i = 0; i < MEDALS; i++) { out[`medalHas${i}`] = (medals[i] || 0) > 0; out[`medalCnt${i}`] = String(medals[i] || 0); }
  return Object.assign(out, {
    killPct: snap.totalAll ? Math.min(1, snap.killsAll / snap.totalAll) : 0, killText: `${snap.killsAll} / ${snap.totalAll}`,
    ammoP2: `${snap.ammo} | ${snap.mag}`, reloadingP2: live && reloading, arOn: live && arOn && reloading && !frozen, reloadFrac: snap.reloadFrac || 0,
    reloadLeft: ((1 - (snap.reloadFrac || 0)) * (snap.reloadDuration || 0)).toFixed(1),
    tutHold: live && !!(dir && dir.tut === 'hold') && !frozen, tutReload: live && frozen === 'reload', tutRocketFz: live && frozen === 'rocket', dimOn: live && !!frozen,
    cutscene: !!snap.cutscene, missileOnP2: live && !!snap.missileUnlocked && !snap.missileMore && !!(C && C.mech.missileSupport.enabled), missileMoreP2: live && !!snap.missileMore,
    ctaP2: true,
  });
}
