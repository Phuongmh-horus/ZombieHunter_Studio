// Studio-only part of the game registration (imported by src/app/main.jsx, NEVER by the playable runtime).
import { starterAdapter } from './index.js';
import { registerMap } from './sim/scenario.mjs';
import { withSampleOverride } from '../app/modules/scenario/presets.js';
import { editor } from '../app/core/editor.js';
import { registerSlot } from '../app/core/registry.js';
import { registerStrings, t } from '../app/core/i18n.js';
import ZOMBIE_QUALITY from '../../data/gameplay/zombie-quality.json' with { type: 'json' };
import MESHES from '../../data/gameplay/meshes.json' with { type: 'json' };

const OURS = starterAdapter.id === 'zombie-hunter';   // test builds swap index.js for the mock game but still import this file
if (OURS) {
  const highQuality = new Set(ZOMBIE_QUALITY.files);
  starterAdapter.isFullQualityAsset = (path) => highQuality.has(path);
  const mapDetails = new Map(MESHES.filter((m) => m.mapDetail).map((m) => [m.id, m.mapDetail]));
  starterAdapter.modelOptimize.mapDetail = (id) => mapDetails.get(id);
  starterAdapter.modelOptimize.zombieDetail = (id) => highQuality.has(`unity/production/meshes/${id}.zmesh`) ? ZOMBIE_QUALITY.detail : undefined;
  starterAdapter.modelOptimize.locked = (id) => mapDetails.has(id) || !!starterAdapter.modelOptimize.zombieDetail(id);
  starterAdapter.modelOptimize.models = () => MESHES.map((m) => ({ id: m.id, kind: m.kind, label: m.label }));
  starterAdapter.acceptLevelFile = (doc) => doc.format === 'zh-scenario' && doc.version === 1
    && Array.isArray(doc.rounds) && doc.rounds.every((round) => round && typeof round === 'object');
}

// this game has no grid: open the 3D Scene view instead of the Core's Flat elevation (once per session; the user can switch back)
if (OURS) editor.on('ready', () => { try { editor.run('scene.mode.3d'); } catch (e) { /* scene module left out of a build */ } });

/** scenario card for the level browser: rounds, zombie count, the switches that are on (text fitted to the card, texts through i18n vi/en) */
registerStrings('vi', { 'zh.thumb.stats': '{r} đợt · {z} zombie', 'zh.thumb.mech': '{n} cơ chế bật', 'zh.thumb.pla': 'luật gốc PLA' });
registerStrings('en', { 'zh.thumb.stats': '{r} rounds · {z} zombies', 'zh.thumb.mech': '{n} mechanics on', 'zh.thumb.pla': 'original PLA rules' });
if (OURS) starterAdapter.thumbnail = (json, width, height) => {
  const cv = document.createElement('canvas'); cv.width = width; cv.height = height;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, height); grad.addColorStop(0, '#2a1416'); grad.addColorStop(1, '#0d0f14');
  g.fillStyle = grad; g.fillRect(0, 0, width, height);
  const pic = mapPics.get((json && json.map) || 'wwz02');
  if (pic) {   // the map's picture, cropped to the card, dimmed so the two text lines stay readable
    const k = Math.max(width / pic.naturalWidth, height / pic.naturalHeight), w = pic.naturalWidth * k, h = pic.naturalHeight * k;
    g.drawImage(pic, (width - w) / 2, (height - h) / 2, w, h);
    const dim = g.createLinearGradient(0, 0, 0, height); dim.addColorStop(0, 'rgba(10,12,16,.15)'); dim.addColorStop(0.55, 'rgba(10,12,16,.62)'); dim.addColorStop(1, 'rgba(10,12,16,.85)');
    g.fillStyle = dim; g.fillRect(0, 0, width, height);
  }
  const rounds = (json && json.rounds) || [];
  const bots = rounds.reduce((s, r) => s + (r.bots || []).filter((b) => !b.off).reduce((a, b) => a + (b.quantity | 0), 0), 0);
  const on = Object.entries((json && json.mechanics) || {}).filter(([, v]) => v && v.enabled).length;
  g.textAlign = 'center';
  const line = (text, y, size, weight, color) => {   // shrink the font until the line fits the card (no clipped words)
    let px = size; g.font = `${weight} ${px}px sans-serif`;
    while (px > 8 && g.measureText(text).width > width - 16) { px -= 1; g.font = `${weight} ${px}px sans-serif`; }
    g.fillStyle = color; g.fillText(text, width / 2, y);
  };
  line(t('zh.thumb.stats', { r: rounds.length, z: bots }), height * 0.43, Math.round(height / 9), 700, '#e8e2d6');
  line(on ? t('zh.thumb.mech', { n: on }) : t('zh.thumb.pla'), height * 0.62, Math.round(height / 11), 400, '#ff6b5a');
  return cv;
};

// Samples the user saved changes into (Kịch bản › Thư viện › Lưu thay đổi vào mẫu): the studio opens that version of a shipped scenario wherever it asks for it
// (Mở màn, Thư viện, Auto Test). assets.templateJson is wrapped here, so no Core file changes; "Khôi phục mẫu gốc" removes the override.
if (OURS) editor.on('ready', () => {
  const A = editor.assets;
  if (!A || A.__zhSamples) return;
  const orig = A.templateJson.bind(A);
  A.templateJson = async (id) => withSampleOverride(id, await orig(id), A.bank);
  A.__zhSamples = true;
});

// Map pictures on the scenario cards of the level browser: the catalog's thumbnails are read once at startup (small webp files of the bank), so thumbnail() can draw them synchronously
const mapPics = new Map();   // map id -> HTMLImageElement
async function loadMapPics() {
  const bank = editor.assets && editor.assets.bank;
  if (!bank || !bank.has || !bank.has('gameplay/maps/catalog.json')) return;
  const catalog = await bank.json('gameplay/maps/catalog.json');
  await Promise.all(catalog.filter((m) => m.thumb && bank.has(m.thumb)).map(async (m) => {
    try { const im = new Image(); im.src = await bank.url(m.thumb); await im.decode(); mapPics.set(m.id, im); } catch { /* the card keeps its plain background */ }
  }));
}
if (OURS) editor.on('ready', () => { loadMapPics().catch(() => {}); });

// One store link for every scenario (Human Gate 1, 2026-11-30): filled in whenever the loaded project has none; Publish > Ad can still change it.
export const STORE_URL = 'https://play.google.com/store/apps/details?id=com.horus.zombie.war';
export const IOS_STORE_URL = 'https://apps.apple.com/es/app/zombie-hunter-shoot-or-dead/id6746404278';
function ensureStore() {
  const u = editor.ad && editor.ad.storeUrls;
  if (u && (u.android || u.ios || u.default)) return;
  editor.ad = { ...editor.ad, storeUrls: { ios: IOS_STORE_URL, android: STORE_URL, default: STORE_URL } };
  editor.emit('ad');
}
if (OURS) editor.on('ready', ensureStore);
if (OURS) editor.on('level', (e) => { if (e && (e.kind === 'load' || e.kind === 'replace')) queueMicrotask(ensureStore); });

// Exports of this game use the base85 pack (Core docs/PUBLISH.md: -6.25 % of the pack, script-safe alphabet; the Core applies it by itself only once a
// file is over its limit). With the Unity scene a file sits at ~4.7 MB instead of ~4.97 MB of 5 MB, which leaves room for scenario edits.
if (OURS) registerSlot({ id: 'zh.export.b85', slot: 'publish.export.options', options: () => ({ encoding: 'b85' }) });

// Maps other than the built-in wwz02 (data/gameplay/maps/catalog.json, pipeline/gameplay/wwz-map-geometry.mjs) are fetched from the bank at startup and
// registered with the sim; the level open at that moment is then recompiled (rev bump + a full level event) so a scenario on such a map leaves the placeholder.
async function registerMaps() {
  const bank = editor.assets && editor.assets.bank;
  if (!bank || !bank.has || !bank.has('gameplay/maps/catalog.json')) return;
  const catalog = await bank.json('gameplay/maps/catalog.json');
  const maps = await Promise.all(catalog.filter((m) => m.id !== 'wwz02').map((m) => bank.json(`gameplay/maps/${m.id}.json`).then((j) => [m.id, j]).catch(() => null)));
  for (const e of maps) if (e) registerMap(e[0], e[1]);
  if (editor.level && editor.level.map && editor.level.map !== 'wwz02') { editor.rev++; editor.emit('level', { kind: 'maps', full: true }); }
}
if (OURS) editor.on('ready', () => { registerMaps().catch((e) => console.warn('[zh] map registration failed', e && e.message)); });
