// UI art of the "playable 2" brief (reference ZH14 op4 tutorial build) that convert-ui.mjs / convert-playable-ui.mjs did not export:
// PLA tutorial hand, press ring, Detector (weak-point / target) rings and brackets, WWZ tutorial panel + portrait stand-in + chevrons.
// Same layout as convert-playable-ui.mjs: ui/original/<id>.png (cropped / tinted, source resolution) + ui/production/<id>.webp (small, lossless-alpha-ish) and
// manifest section 'playable2-ui'. Also writes ui/playable2.json = element -> bank file map (existing + new sprites, checked against the disk).
//   node pipeline/unity/convert-playable2-ui.mjs
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { ctx, OUT, Manifest, writeJson } from './lib/context.mjs';

const PLA = ctx('PLA'), WWZ = ctx('WWZ');
const manifest = new Manifest('playable2-ui');

/** rect (Unity: origin bottom-left) of a named sprite in an atlas .meta -> sharp extract box */
function atlasBox(src, name, H) {
  const meta = fs.readFileSync(`${src}.meta`, 'utf8');
  const re = /name: (.*)\n\s+rect:\n\s+serializedVersion: 2\n\s+x: ([\d.-]+)\n\s+y: ([\d.-]+)\n\s+width: ([\d.-]+)\n\s+height: ([\d.-]+)/g;
  for (let m; (m = re.exec(meta)); ) {
    if (m[1].trim() !== name) continue;
    const [x, y, w, h] = [m[2], m[3], m[4], m[5]].map((v) => Math.round(Number(v)));
    return { left: x, top: H - y - h, width: w, height: h };
  }
  throw new Error(`sprite ${name} not found in ${src}.meta`);
}
/** multiply RGB by tint (0..1 each) keeping alpha: PLA tints the white Detector indicators red in the prefab (Image.color) */
async function tinted(file, tint) {
  const r = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < r.data.length; i += 4) for (let k = 0; k < 3; k++) r.data[i + k] = Math.round(r.data[i + k] * tint[k]);
  return sharp(r.data, { raw: { width: r.info.width, height: r.info.height, channels: 4 } });
}

// id, project, source file (relative to Assets), sprite name in atlas (or null), tint, max px (longest side), webp quality, note
const SPRITES = [
  { id: 'p2_hand_thumb', c: PLA, rel: 'Assets/_Game/Sprites/Tutoriall/HandTut.png', sprite: 'HandTut_0', max: 192, q: 70, note: 'uiTapToPlayZombie/HandMovement/BaseHand/Thumb (211x303, color 1,1,1,0.7)' },
  { id: 'p2_hand_base', c: PLA, rel: 'Assets/_Game/Sprites/Tutoriall/HandTut.png', sprite: 'HandTut_1', max: 192, q: 70, note: 'uiTapToPlayZombie/HandMovement/BaseHand/Base (stretched, color 1,1,1,0.7)' },
  { id: 'p2_hand_nail', c: PLA, rel: 'Assets/_Game/Sprites/Tutoriall/HandTut.png', sprite: 'HandTut_2', max: 64, q: 70, note: 'uiTapToPlayZombie/HandMovement/BaseHand/Image (26x25)' },
  { id: 'p2_press_ring', c: PLA, rel: 'Assets/_Game/Sprites/Tutoriall/Deco_tutorial.png', sprite: 'Deco_tutorial_17', max: 128, q: 80, note: 'uiTapToPlayZombie ... BaseHand/Ring1 + Ring2 (100x100 white press ripple)' },
  { id: 'p2_target_outer_red', c: PLA, rel: 'Assets/Texture/Detector/indicator_ngoai.png', tint: [1, 0, 0], max: 160, q: 80, note: 'Detector.OutSide_Health (Image.color 1,0,0,1; RotaWing rotates it; radial fill = health), sd 250x250' },
  { id: 'p2_target_inner_red', c: PLA, rel: 'Assets/Texture/Detector/indicator_trong.png', tint: [1, 0, 0.07], max: 160, q: 80, note: 'Detector.InSide_1 + InSide_2 (Image.color 1,0,0.07,1), sd 240x240' },
  { id: 'p2_weak_brackets', c: PLA, rel: 'Assets/Texture/Detector.png', max: 128, q: 80, note: 'Boss Arm_Indicator/Detector (Image.color 1,0,0,1): four rounded corner brackets (white)' },
  { id: 'p2_tutorial_panel', c: WWZ, rel: 'Assets/_Game/Sprites/Tutoriall/Boder.png', max: 64, q: 85, border: [36, 22, 26, 39], note: 'WWZ Tutoriall/Boder: dark rounded panel with a light-silver border and a speech-bubble tail on the left; 9-slice border L36 B22 R26 T39' },
  { id: 'p2_tutorial_lady', c: WWZ, rel: 'Assets/_Game/Sprites/Tutoriall/Deco_tutorial_Clone.png', sprite: 'Deco_tutorial_Lady', max: 192, q: 75, note: 'STAND-IN for the reference portrait (not in PLA/WWZ): WWZ tutorial NPC "Lady", 340x453' },
  { id: 'p2_chevrons', c: WWZ, rel: 'Assets/_Game/Sprites/arrow2.png', max: 100, q: 85, note: 'WWZ arrow2: three white ">" chevrons (rotate 135 deg for the down-left arrows beside the focused ammo box)' },
];

const made = {};
for (const s of SPRITES) {
  const src = path.join(s.c.root, s.rel);
  if (!fs.existsSync(src)) throw new Error(`missing source ${src}`);
  const orig = path.join(OUT, 'ui/original', `${s.id}.png`), prod = path.join(OUT, 'ui/production', `${s.id}.webp`);
  fs.mkdirSync(path.dirname(orig), { recursive: true });
  fs.mkdirSync(path.dirname(prod), { recursive: true });
  let img = s.tint ? await tinted(src, s.tint) : sharp(src).ensureAlpha();
  if (s.sprite) {
    const H = (await sharp(src).metadata()).height;
    // crop first from the untinted raw (tint is only used for whole files)
    img = img.extract(atlasBox(src, s.sprite, H));
  }
  const buf = await img.png({ compressionLevel: 9 }).toBuffer();
  fs.writeFileSync(orig, buf);
  const { width, height } = await sharp(buf).metadata();
  const k = Math.min(1, s.max / Math.max(width, height));
  await sharp(buf).resize(Math.round(width * k), Math.round(height * k), { kernel: 'lanczos3' }).webp({ quality: s.q, alphaQuality: 90, effort: 6 }).toFile(prod);
  const source = Manifest.source(s.c, src);
  manifest.add(orig, { tier: 'original', kind: 'ui', id: s.id, source: s.sprite ? { ...source, sprite: s.sprite } : source });
  manifest.add(prod, { tier: 'production', kind: 'ui', id: s.id, source: s.sprite ? { ...source, sprite: s.sprite } : source });
  const m = await sharp(prod).metadata();
  made[s.id] = { file: `ui/production/${s.id}.webp`, bytes: fs.statSync(prod).size, width: m.width, height: m.height, source: `${s.c.tag}:${s.rel}${s.sprite ? '#' + s.sprite : ''}`, ...(s.border ? { border9: s.border } : {}), note: s.note };
  console.log(`${s.id}: ${width}x${height} -> ${m.width}x${m.height} ${made[s.id].bytes} B (${made[s.id].source})`);
}

// element -> bank file (production tier). `have` = already converted by convert-ui.mjs / convert-playable-ui.mjs, `new` = this script, `css` = no art exists in PLA/WWZ.
const U = (id) => `ui/production/${id}.webp`;
const MAP = [
  { el: 'medal icons (GOOD JOB..PERFECT order of the reference = PLA MedalsUI order MULTI KILL, MEGA KILL, UNSTOPPABLE, MONSTER KILL, GOD LIKE)', files: ['UI_BattleAtlas1_Multykill_0-fc99bd', 'UI_BattleAtlas1_Multykill_1-fc99bd', 'UI_BattleAtlas1_Multykill_2-fc99bd', 'UI_BattleAtlas1_Multykill_3-fc99bd', 'UI_BattleAtlas1_Multykill_4-fc99bd'].map(U), status: 'have', note: 'HUD row: 64x64 each at x -148,-73,2,77,152 (y -40), Image alpha 0.294 = dim/inactive, SolidIcon child alpha 1 = lit; no separate dark sprites' },
  { el: 'big medal pop (MULTI KILL star) + banner + ring + flare', files: ['UI_BattleAtlas1_Multykill_0-fc99bd', 'UI_BattleAtlas1_Multykill_42-fc99bd', 'UI_BattleAtlas1_Multykill_5-fc99bd', 'Flare-6831bb', 'glow_2-722a79'].map(U), status: 'have', note: 'Notification/MedalImage 168x168, MedalBG 560x98 (Multykill_42), FX ring 178 (Multykill_5), title colour #FFBE00' },
  { el: 'kill bar: skull tag icon, frame, yellow fill', files: ['3-fa9d01', '2-d4572e', '1-015acc'].map(U), status: 'have', note: 'GameProcess/IconTab 100x100 (dog tag + skull), ProcessBg (sliced 256x32 frame), ProcessFiller (horizontal fill, colour 1,0.745,0 = #FFBE00)' },
  { el: 'hexagon ammo box: frame, gun icon, reload icon, focus ring', files: ['UI_BattleAtlas1_Portrait_4-f21ede', 'UI_BattleAtlas1_Portrait_9-f21ede', 'UI_BattleAtlas1_Portrait_19-f21ede', 'UI_BattleAtlas1_Multykill_5-fc99bd'].map(U), status: 'have', note: 'ReloadButton 171x171; IconWeapon 111; IconReload 72 (circular arrows, also the active-reload icon); gold hex outline = focus ring' },
  { el: 'chevrons beside the focused ammo box', files: [U('p2_chevrons')], status: 'new', note: 'rotate for the down-left direction' },
  { el: 'vertical HP bar: frame, fill mask, plus icon', files: ['UI_BattleAtlas1_Portrait_25-f21ede', 'UI_BattleAtlas1_Portrait_36-f21ede', '__Center-423a4c', 'white-da1e55'].map(U), status: 'have', note: 'HealthBar/ProcessBg (sliced parallelogram frame 77x146), Image = white parallelogram 64x397 (mask), HPImage = white.png tinted 0.03,1,0 (vertical fill), Icon = "+" 48x48' },
  { el: 'tutorial panel', files: [U('p2_tutorial_panel')], status: 'new', note: '9-slice' },
  { el: 'woman portrait', files: [U('p2_tutorial_lady')], status: 'stand-in', note: 'the reference portrait exists in neither PLA nor WWZ (PLA Deco_tutorial.png has the NPC region blanked)' },
  { el: 'red target ring (rotating outer + 2 inner rings)', files: [U('p2_target_outer_red'), U('p2_target_inner_red')], status: 'new', note: 'PLA Detector indicator: outer rotates (RotaWing), InSide_1/2 are the two inner rings (scale them ~0.95 / 0.7 for the 3-ring look)' },
  { el: 'dotted rounded hold-zone rectangle', files: [], status: 'css', note: 'no sprite in PLA/WWZ' },
  { el: 'white open hand (hold) + press ripple', files: [U('p2_hand_thumb'), U('p2_hand_base'), U('p2_hand_nail'), U('p2_press_ring')], status: 'new', note: 'alpha 0.7; BaseHand layout in uiTapToPlayZombie.prefab' },
  { el: 'curved white arrow (swipe)', files: [], status: 'css', note: 'no curved arrow sprite in PLA/WWZ (WWZ Directional.png is a 4-way cross); draw an SVG path with a triangular head' },
  { el: 'active-reload bar (green / orange, marker, icon)', files: [U('UI_BattleAtlas1_Portrait_19-f21ede')], status: 'css', note: 'bar + marker line have no sprite anywhere; only the reload icon exists' },
  { el: 'boss weak-point indicator', files: [U('p2_target_outer_red'), U('p2_target_inner_red'), U('p2_weak_brackets')], status: 'new', note: 'PLA Detector prefabs (Head/Arm/Leg_Indicator of boss_zom_ogre)' },
  { el: 'red slash / scratch + damage vignette', files: ['Saw-55167b', 'claw-e499ad', 'UI_BattleAtlas1_Portrait_33-b8248b'].map(U), status: 'have', note: 'HUD "--- Efffect ---": Saw (500x500), claw (500x500), Portrait_33 = red vignette frame 220x288 (sliced), all Image.color alpha 0 until a hit' },
];
for (const m of MAP) for (const f of m.files) if (!fs.existsSync(path.join(OUT, f))) throw new Error(`bank file missing: ${f}`);
const mapFile = writeJson(path.join(OUT, 'ui/playable2.json'), { format: 'zh-playable2-ui-map', version: 1, new: made, elements: MAP.map((m) => ({ ...m, bytes: m.files.reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0) })) }, true);
manifest.add(mapFile, { tier: 'data', kind: 'ui-index' });
manifest.save();
console.log(`new sprites: ${Object.values(made).reduce((s, m) => s + m.bytes, 0)} B total`);
