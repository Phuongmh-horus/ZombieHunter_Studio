// PLA screen-space effect sprites -> data/unity/fxui/*.webp + fxui.json (provenance: source path, guid, sha256 of the source, crop rect).
//   EffectUI (player hit): Saw.png / claw.png + the full-screen sprite UI_BattleAtlas1_Portrait_33; ScreenImpactEffect (lose): Broken_glass.png.
//   The layout numbers (sizes, tint, ranges, timings) are the scene_wwz02_section1 values, written next to the files so the runtime reads one source.
//   node pipeline/unity/convert-fx-ui.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { ROOTS, OUT } from './lib/context.mjs';

const A = path.join(ROOTS.PLA, 'Assets');
const G = 'ManhGV/Cao/Resources/UI/UI/Gameplay';
// rect = Unity sprite rect (x, y from the BOTTOM, width, height) from the .meta spriteSheet
const SPRITES = [
  { id: 'saw', src: `${G}/Saw.png` },
  { id: 'claw', src: `${G}/claw.png` },
  { id: 'hitBg', src: `${G}/UI_BattleAtlas1_Portrait.png`, sprite: 'UI_BattleAtlas1_Portrait_33', rect: { x: 754, y: 399, width: 220, height: 288 } },
  { id: 'brokenGlass', src: 'Texture/Broken_glass.png' },
];
// scene_wwz02_section1: CanvasScaler 1080 x 1920, match height (1)
export const FX_UI = {
  canvas: { w: 1080, h: 1920, match: 1 },
  // EffectUI: _duration 0.5; Start() in portrait: x -365..356, y -738..-181 (landscape: scene values x -44.1..867.9, y -810.7..-632.7); 500 x 500, colour (1,0,0), rot +-45
  hit: { images: ['saw', 'claw'], size: 500, tint: [1, 0, 0], duration: 0.5, rot: 45, portrait: { x: [-365, 356], y: [-738, -181] }, landscape: { x: [-44.08765, 867.8527], y: [-810.6578, -632.7183] }, background: 'hitBg' },
  // ScreenImpactEffect: GlassBroken stretched + 400 units, colour (0,0,0,1), 5 x 0.02 s shake of shakeAmount 20, then stays (its fade-out is commented out)
  lose: { image: 'brokenGlass', tint: [0, 0, 0], extra: 400, shake: 20, shakeSteps: 5, shakeStep: 0.02 },
};

export async function convertFxUi() {
  const dir = path.join(OUT, 'fxui');
  fs.mkdirSync(dir, { recursive: true });
  const files = {};
  for (const s of SPRITES) {
    const abs = path.join(A, s.src), buf = fs.readFileSync(abs);
    const guid = (fs.readFileSync(abs + '.meta', 'utf8').match(/\nguid: (\w+)/) || [])[1];
    let img = sharp(buf);
    if (s.rect) { const { height: H } = await img.metadata(); img = img.extract({ left: s.rect.x, top: H - s.rect.y - s.rect.height, width: s.rect.width, height: s.rect.height }); }
    const out = await img.webp({ quality: 82, alphaQuality: 90, effort: 6 }).toBuffer();
    fs.writeFileSync(path.join(dir, `${s.id}.webp`), out);
    files[s.id] = { file: `fxui/${s.id}.webp`, bytes: out.length, source: `PLA:Assets/${s.src}`, sprite: s.sprite || null, rect: s.rect || null, guid, sourceSha256: crypto.createHash('sha256').update(buf).digest('hex') };
  }
  const doc = { format: 'zh-fxui', version: 1, scene: 'PLA:Assets/GameplayScenes/scene_wwz02_section1.unity', ...FX_UI, files };
  fs.writeFileSync(path.join(OUT, 'fxui.json'), JSON.stringify(doc, null, 1) + '\n');
  return doc;
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const d = await convertFxUi();
  for (const [k, f] of Object.entries(d.files)) console.log(k.padEnd(12), f.file, f.bytes, 'B');
}
