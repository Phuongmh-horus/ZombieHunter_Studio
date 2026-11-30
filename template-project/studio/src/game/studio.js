// Studio-only part of the game registration (imported by src/app/main.jsx, NEVER by the playable runtime): editor helpers that would only add bytes to an ad
// (stage thumbnails, ad length tables ...). Optional: the starter game needs none.
import { starterAdapter } from './index.js';

/** stage thumbnail canvas for the level browser (optional GameAdapter.thumbnail) */
starterAdapter.thumbnail = (json, width, height) => {
  const cv = document.createElement('canvas'); cv.width = width; cv.height = height;
  const ctx = cv.getContext('2d'), g = (json && json.Grid) || {}, cols = g.Columns || 11, rows = g.Rows || 23;
  ctx.fillStyle = '#1b2a40'; ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#ffb41f'; ctx.strokeRect(width * 0.1, height * 0.05, width * 0.8, height * 0.9);
  ctx.fillStyle = '#ffb41f'; ctx.font = `${Math.round(height / 5)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(`${cols}x${rows}`, width / 2, height / 2);
  return cv;
};
