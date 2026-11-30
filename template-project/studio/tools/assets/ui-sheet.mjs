// Contact sheet of extracted HUD sprites (data/unity/ui, production tier) + WWZ subway set renders.
// Usage: node tools/assets/ui-sheet.mjs   (subway tiles need tools/assets/one-shot.mjs, run by this script)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { ROOT } from '../serve.mjs';

const IMG = path.resolve(ROOT, '../../docs/analysis/img');
const ui = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/unity/ui/ui.json'), 'utf8'));
const T = 150, L = 34;
const esc = (s) => String(s).replace(/[<>&"]/g, '_');
const tiles = [];
for (const s of ui.sprites) {
  const img = await sharp(path.join(ROOT, 'data/unity', s.tiers.production.file)).resize(T - 10, T - 10, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const where = s.usedBy.length ? s.usedBy[0].node.split('/').slice(-2).join('/') + (s.usedBy.some((u) => u.active) ? '' : ' (inactive)') : 'WeaponIcon folder';
  tiles.push({ img, a: s.id, b: `${s.size.join('x')} ${where}` });
}
const cols = 8;
const rows = Math.ceil(tiles.length / cols);
const comps = [];
tiles.forEach((t, i) => {
  const x = (i % cols) * T, y = 30 + Math.floor(i / cols) * (T + L);
  comps.push({ input: t.img, left: x + 5, top: y + 5 });
  comps.push({ input: Buffer.from(`<svg width="${T}" height="${L}" xmlns="http://www.w3.org/2000/svg"><text x="3" y="12" font-size="10" font-family="sans-serif" fill="#fff">${esc(t.a).slice(0, 26)}</text><text x="3" y="27" font-size="9" font-family="sans-serif" fill="#aaa">${esc(t.b).slice(0, 30)}</text></svg>`), left: x, top: y + T });
});
comps.push({ input: Buffer.from(`<svg width="${cols * T}" height="30" xmlns="http://www.w3.org/2000/svg"><text x="6" y="20" font-size="15" font-weight="bold" font-family="sans-serif" fill="#fff">HUD sprites used by scene_wwz02_section1 UI (PLA) + Assets/WeaponIcon - production tier on checker-less dark bg</text></svg>`), left: 0, top: 0 });
await sharp({ create: { width: cols * T, height: 30 + rows * (T + L), channels: 3, background: '#3a3d44' } }).composite(comps).png().toFile(path.join(IMG, 'assets_ui.png'));
console.log('wrote assets_ui.png');

const shots = [];
for (const [id, view] of [['wwz_subway_001', 'top'], ['wwz_subway_001', 'side'], ['wwz_subway_ench_001', 'top'], ['wwz_subway_ench_001', 'side']]) {
  const f = path.join(ROOT, 'scratch', `sub_${id}_${view}.png`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  execFileSync('node', [path.join(ROOT, 'tools/assets/one-shot.mjs'), `scene=${id}&view=${view}`, f, '640', '400'], { stdio: 'ignore' });
  shots.push(f);
}
await sharp({ create: { width: 1280, height: 830, channels: 3, background: '#1b1c1f' } })
  .composite([...shots.map((f, i) => ({ input: f, left: (i % 2) * 640, top: 30 + Math.floor(i / 2) * 400 })), { input: Buffer.from('<svg width="1280" height="30" xmlns="http://www.w3.org/2000/svg"><text x="6" y="20" font-size="15" font-weight="bold" font-family="sans-serif" fill="#fff">WWZ Asset_Subway_001 (row 1) / Asset_SubwayEnch_001 (row 2): one mesh each, Mobile/Diffuse, no baked lighting in the prefab (viewer adds a neutral light)</text></svg>'), left: 0, top: 0 }])
  .png().toFile(path.join(IMG, 'assets_wwz_subway.png'));
console.log('wrote assets_wwz_subway.png');
