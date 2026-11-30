// HUD sprites actually used by the shipped scene's UI (every uGUI Image/RawImage + SpriteRenderer under the scene) and
// the Assets/WeaponIcon folder -> data/unity/ui/{original,production,lite}/<id>.(png|webp) + data/unity/ui/ui.json.
// Atlas sprites are cropped with the rect from the texture .meta (spriteSheet.sprites[].internalID == sprite fileID).
// Usage: node pipeline/unity/convert-ui.mjs
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import * as THREE from 'three';
import { ctx, OUT, Manifest, writeJson, relOf } from './lib/context.mjs';
import { computeWorld, allNodes } from './lib/xform.mjs';
import { decodeTga } from './lib/tga.mjs';
import { num } from './lib/prefab.mjs';

const c = ctx('PLA');
const SCENE = path.join(c.root, 'Assets/GameplayScenes/scene_wwz02_section1.unity');
const IMAGE = 'fe87c0e1cc204ed48ad3b37840f39efc';
const RAW = '1344c3c82d62a2a41a3576d8abb8e3ea';
const manifest = new Manifest('ui');

const decoded = new Map();
/** Decoded RGBA of a texture, cached (atlases are cropped many times). */
async function load(src) {
  if (!decoded.has(src)) decoded.set(src, await decodeOnce(src));
  const d = decoded.get(src);
  return { img: sharp(d.data, { raw: { width: d.w, height: d.h, channels: 4 } }), w: d.w, h: d.h };
}
async function decodeOnce(src) {
  const b = fs.readFileSync(src);
  if (/\.tga$/i.test(src)) {
    const t = decodeTga(b);
    return { data: t.data, w: t.width, h: t.height };
  }
  const r = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: r.data, w: r.info.width, h: r.info.height };
}

function spriteRect(src, fileID) {
  const imp = c.project.meta(src).TextureImporter || {};
  if (Number(imp.spriteMode) === 2) {
    // internalID exceeds 2^53: match it on the raw .meta text (the YAML number parse loses precision).
    const raw = fs.readFileSync(`${src}.meta`, 'utf8');
    for (const block of raw.split(/\n    - serializedVersion: 2\n/).slice(1)) {
      if (block.match(/internalID: (-?\d+)/)?.[1] !== String(fileID)) continue;
      const g = (k) => Number(block.match(new RegExp(`\\n\\s+${k}: (-?[\\d.]+)`))?.[1] ?? 0);
      const b = block.match(/border: \{x: ([\d.]+), y: ([\d.]+), z: ([\d.]+), w: ([\d.]+)\}/);
      return { name: block.match(/name: (.*)/)[1].trim(), rect: [g('x'), g('y'), g('width'), g('height')], border: b ? b.slice(1).map(Number) : [0, 0, 0, 0] };
    }
  }
  return { name: path.basename(src).replace(/\.[^.]+$/, ''), rect: null, border: [num(imp.spriteBorder?.x), num(imp.spriteBorder?.y), num(imp.spriteBorder?.z), num(imp.spriteBorder?.w)] };
}

const sprites = new Map();
async function exportSprite(ref) {
  const src = c.project.pathOf(ref.guid);
  if (!src || !/\.(png|tga|jpg|psd|tif)$/i.test(src)) return null;
  const key = `${ref.guid}:${ref.fileID}`;
  if (sprites.has(key)) return sprites.get(key).id;
  const info = spriteRect(src, ref.fileID);
  const id = `${info.name.replace(/[^\w.-]+/g, '_')}-${ref.guid.slice(0, 6)}`;
  const { img, w, h } = await load(src);
  let pipe = img;
  let size = [w, h];
  if (info.rect) {
    const [x, y, rw, rh] = info.rect.map(Math.round);
    pipe = img.extract({ left: x, top: h - y - rh, width: rw, height: rh });
    size = [rw, rh];
  }
  const raw = await pipe.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const base = () => sharp(raw.data, { raw: { width: raw.info.width, height: raw.info.height, channels: 4 } });
  const tiers = {};
  for (const [tier, max, fmt] of [['original', Infinity, 'png'], ['production', 512, 'webp'], ['lite', 256, 'webp']]) {
    const s = Math.min(1, max / Math.max(...size));
    let p = base();
    if (s < 1) p = p.resize(Math.round(size[0] * s), Math.round(size[1] * s), { kernel: 'lanczos3' });
    const buf = fmt === 'png' ? await p.png({ compressionLevel: 9 }).toBuffer() : await p.webp({ quality: 90, alphaQuality: 100, effort: 6 }).toBuffer();
    const f = path.join(OUT, 'ui', tier, `${id}.${fmt}`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
    manifest.add(f, { tier, kind: 'ui-sprite', id, source: { ...Manifest.source(c, src), fileID: String(ref.fileID) } });
    tiers[tier] = { file: path.relative(OUT, f), bytes: buf.length, width: Math.round(size[0] * s), height: Math.round(size[1] * s) };
  }
  sprites.set(key, { id, sprite: info.name, source: relOf(c, src), guid: ref.guid, fileID: String(ref.fileID), rectInTexture: info.rect, border: info.border, size, tiers, usedBy: [] });
  return id;
}

const scene = c.loader.load(SCENE);
computeWorld(scene.root, new THREE.Matrix4());
for (const n of allNodes(scene.root)) {
  for (const comp of n.comps) {
    const isImage = comp.scriptGuid === IMAGE || comp.scriptGuid === RAW;
    const ref = isImage ? comp.body.m_Sprite || comp.body.m_Texture : comp.classId === 212 ? comp.body.m_Sprite : null;
    if (!ref?.guid) continue;
    const id = await exportSprite(ref);
    if (!id) continue;
    const t = n.tf || {};
    sprites.get(`${ref.guid}:${ref.fileID}`).usedBy.push({
      node: n.path, active: n.activeInHierarchy, component: isImage ? (comp.scriptGuid === RAW ? 'RawImage' : 'Image') : 'SpriteRenderer',
      color: comp.body.m_Color ? [num(comp.body.m_Color.r, 1), num(comp.body.m_Color.g, 1), num(comp.body.m_Color.b, 1), num(comp.body.m_Color.a, 1)] : null,
      imageType: num(comp.body.m_Type), fillMethod: num(comp.body.m_FillMethod), sizeDelta: t.m_SizeDelta ? [num(t.m_SizeDelta.x), num(t.m_SizeDelta.y)] : null,
      anchorMin: t.m_AnchorMin ? [num(t.m_AnchorMin.x), num(t.m_AnchorMin.y)] : null, anchorMax: t.m_AnchorMax ? [num(t.m_AnchorMax.x), num(t.m_AnchorMax.y)] : null,
      anchoredPosition: t.m_AnchoredPosition ? [num(t.m_AnchoredPosition.x), num(t.m_AnchoredPosition.y)] : null,
    });
  }
}
// Weapon icons folder (not referenced by the wwz02 HUD; kept for the weapon-swap UI).
for (const f of fs.readdirSync(path.join(c.root, 'Assets/WeaponIcon')).filter((x) => /\.(png|tga)$/i.test(x))) {
  const abs = path.join(c.root, 'Assets/WeaponIcon', f);
  await exportSprite({ guid: c.project.guidOf(abs), fileID: '21300000' });
}
const list = [...sprites.values()].sort((a, b) => a.id.localeCompare(b.id));
// Elements of the reference HUD (sample ad screenshot) and whether a Unity source exists in PLA/WWZ.
const reference = [
  { element: 'heart icon + dark-red HP bar', unity: list.filter((s) => s.usedBy.some((u) => /HealthBar|HP/i.test(u.node))).map((s) => s.id), note: 'PLA HUD has an HP bar (HealthBar/HPimage) but no heart icon sprite found in the scene UI' },
  { element: 'avatar portrait + "KILL THEM ALL"', unity: [], note: 'no Unity source (string absent in PLA/WWZ, phase-1 grep); from the sample ad only' },
  { element: 'weapon icon + "28/480" ammo', unity: list.filter((s) => /Weapon\d+/.test(s.sprite)).map((s) => s.id), note: 'PLA shows "Bullet Count: n"; WeaponIcon has Weapon53/Weapon98 only (not W50/W87); the M4A1 icon has no Unity source' },
  { element: 'reload button (R)', unity: list.filter((s) => s.usedBy.some((u) => /reload/i.test(u.node))).map((s) => s.id), note: 'PLA RealoadWeapon button sprites' },
  { element: 'round fire button', unity: [], note: 'PLA fires by holding anywhere on screen; no fire-button sprite in the wwz02 HUD' },
  { element: 'crosshair', unity: list.filter((s) => s.usedBy.some((u) => /cross/i.test(u.node))).map((s) => s.id), note: 'PLA UICrosshairItem' },
];
const file = writeJson(path.join(OUT, 'ui', 'ui.json'), { format: 'zh-unity-ui', version: 1, project: 'PLA', scene: relOf(c, SCENE), sprites: list, referenceHud: reference }, true);
manifest.add(file, { tier: 'data', kind: 'ui-index' });
manifest.save();
console.log(`${list.length} sprites;`, reference.map((r) => `${r.element}: ${r.unity.length}`).join(' | '));
