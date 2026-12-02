// Core overlays (2D canvas above the WebGL world): row ruler, game-frame mask. Everything else (item ranges, links, heat map, brush ...) is
// registered by modules/viewport and the other modules via registerOverlay().
import { registerOverlay } from '../core/registry.js';
import { editor } from '../core/editor.js';

function rulerOverlay() {
  return {
    draw(g, vp) {
      const { cols, rows, cell } = editor.frame, ppu = vp.view.ppu;
      const step = cell * ppu > 22 ? 1 : cell * ppu > 9 ? 5 : 10;
      g.font = '600 10.5px ui-monospace, monospace'; g.fillStyle = 'rgba(160,190,230,.75)'; g.textBaseline = 'middle';
      const [lx] = vp.w2s(-cols * cell / 2, 0);
      for (let r = 0; r <= rows; r += step) { const [, sy] = vp.w2s(0, -(r + 0.5) * cell); if (sy > -10 && sy < vp.size.h + 10) g.fillText(String(r), Math.max(4, lx - 26), sy); }
      g.textAlign = 'center'; g.textBaseline = 'bottom';
      const [, ty] = vp.w2s(0, 0);
      for (let c = 0; c < cols; c++) { const [sx] = vp.w2s((c + 0.5 - cols / 2) * cell, 0); g.fillText(String(c), sx, Math.max(14, ty - 6)); }
    },
  };
}
function rr(g, x, y, w, h, r) { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
/** camera frame: a dashed rectangle in the edit view (layer 'frame'); in the game view a dimmed surround + device bezel with rounded corners */
function frameOverlay() {
  return {
    draw(g, vp) {
      const game = editor.view.mode === 'game';
      if (!game && !editor.layerOn('frame')) return;
      const f = vp.gameFrame(), { w, h } = vp.size, R = f.r || 0;
      if (game) {
        g.beginPath(); g.rect(0, 0, w, h); rr(g, f.x, f.y, f.w, f.h, R); g.fillStyle = 'rgba(4,6,10,.90)'; g.fill('evenodd');                 // surround
        g.beginPath(); rr(g, f.x - 6, f.y - 6, f.w + 12, f.h + 12, R + 6); rr(g, f.x, f.y, f.w, f.h, R); g.fillStyle = '#121723'; g.fill('evenodd');   // bezel
        g.beginPath(); rr(g, f.x - 6.5, f.y - 6.5, f.w + 13, f.h + 13, R + 6); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1; g.stroke();
        g.beginPath(); rr(g, f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1, R); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.stroke();
        return;
      }
      g.strokeStyle = 'rgba(255,180,31,.8)'; g.lineWidth = 1.5; g.setLineDash([8, 6]);
      g.strokeRect(f.x + 0.5, f.y + 0.5, f.w, f.h);
    },
  };
}
export function registerBaseOverlays() {
  registerOverlay({ id: 'core.ruler', order: 10, layer: 'grid', create: rulerOverlay });
  registerOverlay({ id: 'core.frame', order: 900, game: true, create: frameOverlay });
}
