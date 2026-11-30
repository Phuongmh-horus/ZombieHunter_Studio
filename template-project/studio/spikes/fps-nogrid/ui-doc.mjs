// SPIKE (T1): HUD of the reference screenshot as a studio-ui/1 document. Reference frame 412 x 915 css px; the document canvas is 1080 wide (u = 1080 / 412 = 2.621).
import { defaultUiDoc, el } from '../../src/shared/ui/doc.mjs';

const K = 1080 / 412;
const px = (v) => Math.round(v * K);

export function spikeUiDoc() {
  const base = defaultUiDoc();
  const hud = [
    el('hpBg', 'image', { name: 'HP panel', anchor: 'tl', pivot: [0, 0], x: px(7), y: px(7), w: px(228), h: px(22), fill: 'rgba(0,0,0,0.55)', locked: true }),
    el('hpBar', 'progress', { name: 'HP bar', anchor: 'tl', pivot: [0, 0], x: px(35), y: px(11), w: px(185), h: px(14), fill: '#8E0000', frame: 'rgba(0,0,0,0.35)', bind: 'hpPct', inset: 0 }),
    el('hpIcon', 'text', { name: 'HP icon', anchor: 'tl', pivot: [0, 0], x: px(12), y: px(8), w: px(22), h: px(18), text: '♥', font: 'main', size: px(15), color: '#ffffff' }),
    el('objBg', 'image', { name: 'Objective panel', anchor: 'tl', pivot: [0, 0], x: px(7), y: px(33), w: px(221), h: px(41), fill: 'rgba(0,0,0,0.55)', locked: true }),
    el('avatar', 'image', { name: 'Avatar', anchor: 'tl', pivot: [0, 0], x: px(16), y: px(37), w: px(32), h: px(32), fill: '#e9c46a', radius: px(16) }),
    el('objText', 'text', { name: 'Objective', anchor: 'tl', pivot: [0, 0], x: px(54), y: px(40), w: px(168), h: px(26), text: 'KILL THEM ALL', font: 'main', size: px(17), color: '#ffffff', bold: true }),
    el('ammoBg', 'image', { name: 'Ammo panel', anchor: 'tr', pivot: [1, 0], x: -px(7), y: px(7), w: px(128), h: px(68), fill: 'rgba(0,0,0,0.55)', locked: true }),
    el('ammoText', 'text', { name: 'Ammo', anchor: 'tr', pivot: [1, 0], x: -px(55), y: px(50), w: px(75), h: px(24), text: '{ammo|int}/{reserve|int}', font: 'main', size: px(20), color: '#ffffff', bold: true }),
    el('crosshair', 'image', { name: 'Crosshair', anchor: 'mc', x: 0, y: -px(40), w: px(14), h: px(14), fill: '#ff2a2a', radius: px(7) }),
    el('fireBtn', 'button', { name: 'Fire', anchor: 'br', pivot: [0.5, 0.5], x: -px(78), y: -px(71), w: px(132), h: px(132), fill: 'rgba(255,255,255,0.28)', radius: px(66), text: '', action: 'fire', color: '#ffffff' }),
    el('reloadBtn', 'button', { name: 'Reload', anchor: 'bc', pivot: [0.5, 0.5], x: px(22), y: -px(65), w: px(40), h: px(40), fill: 'rgba(120,120,120,0.55)', radius: px(20), text: 'R', font: 'main', size: px(18), color: '#ffffff', action: 'reload' }),
  ];
  const start = [el('tapHint', 'text', { name: 'Tap hint', anchor: 'mc', x: 0, y: px(120), w: 900, h: 120, text: 'TAP TO SHOOT', font: 'main', size: px(26), color: '#ffffff', stroke: 4, strokeColor: '#000000', anim: { idle: 'pulse' } })];
  return { ...base, screens: { ...base.screens, hud, start } };
}

export const HUD_SAMPLE = { hpPct: 0.8, ammo: 28, reserve: 480, kills: 3, total: 8 };
export const hudScope = (snap) => (snap ? { hpPct: snap.hpPct, ammo: snap.ammo, reserve: snap.reserve, kills: snap.kills, total: snap.total } : HUD_SAMPLE);
