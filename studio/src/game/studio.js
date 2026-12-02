// Studio-only part of the game registration (imported by src/app/main.jsx, NEVER by the playable runtime).
import { starterAdapter } from './index.js';
import { registerMap } from './sim/scenario.mjs';
import { editor } from '../app/core/editor.js';
import { registerSlot } from '../app/core/registry.js';
import MESHES from '../../data/gameplay/meshes.json' with { type: 'json' };

const OURS = starterAdapter.id === 'zombie-hunter';   // test builds swap index.js for the mock game but still import this file
if (OURS) starterAdapter.modelOptimize.models = () => MESHES.map((m) => ({ id: m.id, kind: m.kind, label: m.label }));

// this game has no grid: open the 3D Scene view instead of the Core's Flat elevation (once per session; the user can switch back)
if (OURS) editor.on('ready', () => { try { editor.run('scene.mode.3d'); } catch (e) { /* scene module left out of a build */ } });

/** scenario card for the level browser: name, rounds, zombie count and the switches that are on */
if (OURS) starterAdapter.thumbnail = (json, width, height) => {
  const cv = document.createElement('canvas'); cv.width = width; cv.height = height;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, height); grad.addColorStop(0, '#2a1416'); grad.addColorStop(1, '#0d0f14');
  g.fillStyle = grad; g.fillRect(0, 0, width, height);
  const rounds = (json && json.rounds) || [];
  const bots = rounds.reduce((s, r) => s + (r.bots || []).filter((b) => !b.off).reduce((a, b) => a + (b.quantity | 0), 0), 0);
  const on = Object.entries((json && json.mechanics) || {}).filter(([, v]) => v && v.enabled).length;
  g.fillStyle = '#e8e2d6'; g.textAlign = 'center';
  g.font = `700 ${Math.round(height / 7)}px sans-serif`; g.fillText(`${rounds.length} đợt · ${bots} zombie`, width / 2, height * 0.45);
  g.fillStyle = '#ff6b5a'; g.font = `${Math.round(height / 9)}px sans-serif`; g.fillText(on ? `${on} cơ chế bật` : 'luật gốc PLA', width / 2, height * 0.7);
  return cv;
};

// One store link for every scenario (Human Gate 1, 2026-11-30): filled in whenever the loaded project has none; Publish > Ad can still change it.
export const STORE_URL = 'https://play.google.com/store/apps/details?id=com.horus.zombie.war';
function ensureStore() {
  const u = editor.ad && editor.ad.storeUrls;
  if (u && (u.android || u.ios || u.default)) return;
  editor.ad = { ...editor.ad, storeUrls: { ios: STORE_URL, android: STORE_URL, default: STORE_URL } };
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
