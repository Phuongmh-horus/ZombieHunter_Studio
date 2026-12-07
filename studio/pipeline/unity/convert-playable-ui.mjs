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
// Pictures of the win / lose cards and the ammo box (references Playable/Screenshot ... 11-45-35.png and 11-28-50.png): PLA atlas sprites already converted by convert-ui.mjs, re-encoded
// smaller (lossy alpha, laser gun 256 px) because every build carries the HUD document's images and the original PLA level sits ~50 KB under the 5 MB limit.
for (const [from, id, size, q, src] of [
  ['Weapon114-db3858', 'playable_laser_gun', 256, 72, 'Assets/Texture/Weapon114.png'],
  ['UI_BattleAtlas1_Portrait_1-f21ede', 'playable_you_win', 337, 60, 'PLA atlas sprite Portrait_1 (= WWZ _Game/Sprites/YOU WIN.png)'],
  ['UI_BattleAtlas1_Portrait_0-f21ede', 'playable_you_lose', 381, 60, 'PLA atlas sprite Portrait_0'],
  ['UI_BattleAtlas1_Portrait_9-f21ede', 'playable_weapon_icon', 128, 60, 'PLA atlas sprite Portrait_9'],
]) {
  const input = path.join(OUT, 'ui/original', `${from}.png`), prod = path.join(OUT, 'ui/production', `${id}.webp`);
  await sharp(input).ensureAlpha().resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality: q, alphaQuality: 70, effort: 6 }).toFile(prod);
  manifest.add(prod, { tier: 'production', kind: 'ui', id, source: { project: 'PLA', path: src } });
  console.log(`${id}: ${fs.statSync(prod).size} B (from ui/original/${from}.png)`);
}
const iconSrc = path.join(c.root, 'Assets/_Game/iconGame.png');
const iconOut = path.join(OUT, 'ui/production/playable_game_logo.webp');
await sharp(iconSrc).resize(160, 160, { fit: 'inside' }).webp({ quality: 74 }).toFile(iconOut);
manifest.add(iconOut, { tier: 'production', kind: 'ui', id: 'playable_game_logo', source: Manifest.source(c, iconSrc) });
manifest.save();
