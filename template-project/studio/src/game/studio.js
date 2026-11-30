// Studio-only part of the game registration (imported by src/app/main.jsx, NEVER by the playable runtime).
import { starterAdapter } from './index.js';
import { editor } from '../app/core/editor.js';

// this game has no grid: open the 3D Scene view instead of the Core's Flat elevation (once per session; the user can switch back)
editor.on('ready', () => { try { editor.run('scene.mode.3d'); } catch (e) { /* scene module left out of a build */ } });

/** scenario card for the level browser: name, rounds, zombie count and the switches that are on */
starterAdapter.thumbnail = (json, width, height) => {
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
