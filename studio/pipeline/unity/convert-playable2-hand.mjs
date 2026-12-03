// The white "hold" hand of the reference tutorial (Playable/Tutorial.png), put together from the PLA layers the asset script already converted (convert-playable2-ui.mjs: p2_hand_base,
// p2_hand_thumb, p2_hand_nail) with the layout of PLA uiTapToPlayZombie.prefab (HandMovement > BaseHand: Base 129x280 stretched, Thumb 211x303 pivot (0.745, 0.212) at (-50, 41),
// nail 26x25 at (-40.4, -20.9), Patch = a plain white block 130.7x100 at (15.3, -130.9); every layer alpha 0.7), plus the curved white arrow of the tutorial (drawn: it is a vector in the
// reference's atlas that no project here has). Output: one small webp each, tier production, listed in manifest section "playable2-hand".
//   node pipeline/unity/convert-playable2-hand.mjs
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { OUT, Manifest, relOf, ctx } from './lib/context.mjs';

const UI = path.join(OUT, 'ui/production');
const manifest = new Manifest('playable2-hand');
const c = ctx('PLA');
const layer = async (name, w, h) => sharp(path.join(UI, `${name}.webp`)).ensureAlpha().resize(w, h, { fit: 'fill' }).png().toBuffer();
const W = 320, H = 460, ALPHA = 0.7;
// Unity ui coordinates (y up, from the centre of BaseHand) -> canvas (y down, origin top-left); BaseHand sits at x 130..259, y 20..300
const baseX = 130, baseY = 20, bw = 129, bh = 280, cx = baseX + bw / 2, cy = baseY + bh / 2;
const thumb = await layer('p2_hand_thumb', 211, 303), base = await layer('p2_hand_base', bw, bh), nail = await layer('p2_hand_nail', 26, 25);
const thumbLeft = Math.round(cx + -50 - 0.745 * 211), thumbTop = Math.round(cy - 41 - (1 - 0.212) * 303);
const patch = await sharp({ create: { width: 131, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer();
const layers = [
  { input: base, left: baseX, top: baseY },
  { input: thumb, left: Math.max(0, thumbLeft), top: Math.max(0, thumbTop) },
  { input: nail, left: Math.round(cx - 40.4 - 13), top: Math.round(cy + 20.9 - 12) },
  { input: patch, left: Math.round(cx + 15.3 - 65), top: Math.round(cy + 130.9 - 50) },
];
const composed = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).png().toBuffer();
// alpha 0.7 over the whole hand (one pass: the layers overlap and the reference blends each at 0.7, a single pass reads the same on a dark scene)
const raw = await sharp(composed).raw().toBuffer({ resolveWithObject: true });
for (let i = 3; i < raw.data.length; i += 4) raw.data[i] = Math.round(raw.data[i] * ALPHA);
const outHand = path.join(UI, 'p2_hand.webp');
await sharp(raw.data, { raw: { width: W, height: H, channels: 4 } }).trim({ threshold: 1 }).resize({ height: 256, withoutEnlargement: true }).webp({ quality: 70, alphaQuality: 80, effort: 6 }).toFile(outHand);
manifest.add(outHand, { tier: 'production', kind: 'ui', id: 'p2_hand', source: { project: 'PLA', path: 'Assets/_Game/Sprites/Tutoriall/HandTut.png (+ uiTapToPlayZombie.prefab layout)' } });

// the curved arrow: a quarter-circle swipe with an arrow head, white, like the reference's "hold and swipe" hint (drawn, no source art)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="200" viewBox="0 0 256 200"><path d="M236 150 C 220 70, 150 20, 50 40" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity="0.85"/><path d="M26 44 L74 6 L78 74 Z" fill="#fff" opacity="0.85"/></svg>`;
const outArrow = path.join(UI, 'p2_swipe_arrow.webp');
await sharp(Buffer.from(svg)).webp({ quality: 80, alphaQuality: 80, effort: 6 }).toFile(outArrow);
manifest.add(outArrow, { tier: 'production', kind: 'ui', id: 'p2_swipe_arrow', source: { project: 'studio', path: 'drawn (curved swipe arrow of the reference tutorial)' } });
// the dotted rounded "hold here" zone of the tutorial (SVG, no source art; 262 x 324 like the reference's 406 px frame)
const zone = `<svg xmlns="http://www.w3.org/2000/svg" width="262" height="324" viewBox="0 0 262 324"><rect x="3" y="3" width="256" height="318" rx="22" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="3" stroke-dasharray="7 9"/></svg>`;
const outZone = path.join(UI, 'p2_hold_zone.webp');
await sharp(Buffer.from(zone)).webp({ quality: 80, alphaQuality: 80, effort: 6 }).toFile(outZone);
manifest.add(outZone, { tier: 'production', kind: 'ui', id: 'p2_hold_zone', source: { project: 'studio', path: 'drawn (dotted hold zone of the reference tutorial)' } });
// the document the renderer reads for the target rings (like fxui.json: it names the files, so the build audit sees them referenced)
fs.writeFileSync(path.join(OUT, 'ui/p2-rings.json'), JSON.stringify({ format: 'zh-target-rings', version: 1, note: 'the red target mark of the playable-2 tutorial / boss weak point: PLA Detector art (indicator_ngoai / indicator_trong, pre-tinted red by convert-playable2-ui.mjs); read by src/game/render/view.js', files: { outer: { file: 'ui/production/p2_target_outer_red.webp' }, inner: { file: 'ui/production/p2_target_inner_red.webp' } } }, null, 1) + '\n');
manifest.save();
console.log(`p2_hand ${fs.statSync(outHand).size} B, p2_swipe_arrow ${fs.statSync(outArrow).size} B`);
void relOf; void c;
