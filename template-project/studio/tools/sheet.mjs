// contact sheet helper for animation probes: frames (PNG buffers or paths) -> one PNG grid with labels
import sharp from 'sharp';
export async function contactSheet(frames, { cols = 6, labels = [], cellW = 0, cellH = 0, out, scale = 1, bg = '#111' } = {}) {
  const imgs = [];
  for (const f of frames) imgs.push(sharp(f));
  const metas = await Promise.all(imgs.map((i) => i.metadata()));
  const w = cellW || Math.round(metas[0].width * scale), h = cellH || Math.round(metas[0].height * scale);
  const rows = Math.ceil(frames.length / cols);
  const comps = [];
  for (let i = 0; i < frames.length; i++) {
    const buf = await imgs[i].resize(w, h, { fit: 'fill' }).png().toBuffer();
    const x = (i % cols) * w, y = Math.floor(i / cols) * h;
    comps.push({ input: buf, left: x, top: y });
    if (labels[i] !== undefined) {
      const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="22"><rect width="${w}" height="22" fill="rgba(0,0,0,.55)"/><text x="6" y="16" font-family="monospace" font-size="13" fill="#fff">${String(labels[i]).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`);
      comps.push({ input: svg, left: x, top: y });
    }
  }
  const img = sharp({ create: { width: w * cols, height: h * rows, channels: 3, background: bg } }).composite(comps).png();
  if (out) await img.toFile(out);
  return img;
}

// node tools/sheet.mjs --selftest : builds a 2x2 sheet from generated tiles and checks the size
if (process.argv[1] && process.argv[1].endsWith('sheet.mjs') && process.argv.includes('--selftest')) {
  const tile = (c) => sharp({ create: { width: 20, height: 10, channels: 3, background: c } }).png().toBuffer();
  const frames = await Promise.all(['#f00', '#0f0', '#00f', '#ff0'].map(tile));
  const out = 'scratch/sheet_selftest.png';
  await contactSheet(frames, { cols: 2, out });
  const m = await sharp(out).metadata();
  console.log(m.width === 40 && m.height === 20 ? `PASS 1/1 checks (sheet ${m.width}x${m.height})` : `FAIL sheet ${m.width}x${m.height}`);
  process.exit(m.width === 40 && m.height === 20 ? 0 : 1);
}
