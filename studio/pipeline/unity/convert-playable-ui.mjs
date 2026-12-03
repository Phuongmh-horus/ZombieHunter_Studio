// UI art of the playable brief (WWZ/_Game/Playable): preserve original PNGs and emit WebP with lossless alpha.
//   node pipeline/unity/convert-playable-ui.mjs
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { ctx, OUT, Manifest, relOf } from './lib/context.mjs';

const c = ctx('WWZ');
const manifest = new Manifest('playable-ui');
const sprites = [
  ['fire_button.png', 'playable_fire_button', 256],
  ['Hand Pointing.png', 'playable_hand_pointing', 128],
];
for (const [filename, id, size] of sprites) {
  const src = path.join(c.root, 'Assets/_Game/Playable', filename);
  const source = Manifest.source(c, src);
  const orig = path.join(OUT, 'ui/original', `${id}.png`);
  const prod = path.join(OUT, 'ui/production', `${id}.webp`);
  fs.mkdirSync(path.dirname(orig), { recursive: true });
  fs.mkdirSync(path.dirname(prod), { recursive: true });
  fs.copyFileSync(src, orig);
  manifest.add(orig, { tier: 'original', kind: 'ui', id, source });
  await sharp(src).ensureAlpha().trim({ threshold: 1 }).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 88, alphaQuality: 100, effort: 6 }).toFile(prod);
  manifest.add(prod, { tier: 'production', kind: 'ui', id, source });
  console.log(`${id}: ${fs.statSync(src).size} B -> ${fs.statSync(prod).size} B (${relOf(c, src)})`);
}
manifest.save();
