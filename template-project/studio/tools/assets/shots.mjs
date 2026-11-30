// Evidence renders of data/unity in headless Chrome (SwiftShader) through tools/assets/viewer.html.
// Writes contact sheets to docs/analysis/img/assets_*.png and a JSON log (errors per page, boxes, clip times).
// Usage: CHROME_PATH=/usr/bin/google-chrome node tools/assets/shots.mjs [models|fps|scene|all] [--tier production]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { launch } from '../browser.mjs';
import { serve, ROOT } from '../serve.mjs';

const IMG = path.resolve(ROOT, '../../docs/analysis/img');
const which = process.argv[2] || 'all';
const tier = process.argv.includes('--tier') ? process.argv[process.argv.indexOf('--tier') + 1] : 'production';
fs.mkdirSync(IMG, { recursive: true });

const srv = await serve();
const browser = await launch();
const log = { tier, pages: [] };

async function shot(query, w = 320, h = 400) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  await page.goto(`${srv.url}/tools/assets/viewer.html?${query}&w=${w}&h=${h}&tier=${tier}`);
  await page.waitForFunction(() => window.__VIEWER?.ready, null, { timeout: 120000 });
  const st = await page.evaluate(() => window.__VIEWER);
  const png = await page.screenshot({ type: 'png' });
  await page.close();
  log.pages.push({ query, errors: [...st.errors, ...consoleErrors], info: st.info });
  return png;
}

/** Grid of labelled tiles. tiles: [{png, label}] */
async function sheet(name, tiles, cols, tw, th, title) {
  const rows = Math.ceil(tiles.length / cols);
  const head = 28;
  const comps = [];
  for (let i = 0; i < tiles.length; i++) {
    const x = (i % cols) * tw, y = head + Math.floor(i / cols) * (th + 18);
    comps.push({ input: tiles[i].png, left: x, top: y });
    const svg = `<svg width="${tw}" height="18" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#111"/><text x="4" y="13" font-family="sans-serif" font-size="11" fill="#eee">${escapeXml(tiles[i].label)}</text></svg>`;
    comps.push({ input: Buffer.from(svg), left: x, top: y + th });
  }
  comps.push({ input: Buffer.from(`<svg width="${cols * tw}" height="${head}" xmlns="http://www.w3.org/2000/svg"><text x="6" y="19" font-family="sans-serif" font-size="15" font-weight="bold" fill="#fff">${escapeXml(title)}</text></svg>`), left: 0, top: 0 });
  const file = path.join(IMG, `assets_${name}.png`);
  await sharp({ create: { width: cols * tw, height: head + rows * (th + 18), channels: 3, background: '#1b1c1f' } }).composite(comps).png().toFile(file);
  console.log('wrote', path.relative(ROOT, file));
}
const escapeXml = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);

const models = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/unity/manifest.json'), 'utf8')).sections.models.filter((r) => r.kind === 'model').map((r) => r.id);

if (which === 'models' || which === 'all') {
  for (const id of models) {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, `data/unity/models/${id}.json`), 'utf8'));
    const tiles = [];
    for (const view of ['front', 'side', 'back']) tiles.push({ png: await shot(`model=${id}&view=${view}`), label: `${view} bind/prefab pose` });
    const clipIds = Object.keys(json.clips || {});
    const isLegacy = (json.legacyAnimation || []).length > 0;
    for (const cid of clipIds) {
      const c = json.clips[cid];
      for (const f of [0, 0.33, 0.66, 1]) tiles.push({ png: await shot(`model=${id}&view=side&clip=${cid}&f=${f}`), label: `${c.name} ${(f * c.duration).toFixed(2)}/${c.duration.toFixed(2)}s${isLegacy ? ' (legacy)' : ''}` });
    }
    await sheet(`model_${id}`, tiles, 4, 320, 400, `${id} (PLA, tier ${tier}) - grid 1 m - Unity +Z = facing camera in "front"`);
  }
}
if (which === 'fps' || which === 'all') {
  const tiles = [];
  for (const id of ['Weapon50', 'Weapon87']) {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, `data/unity/models/${id}.json`), 'utf8'));
    for (const [name, cid] of Object.entries(json.legacyAnimation[0]?.named || {})) {
      for (const f of [0, 0.5]) tiles.push({ png: await shot(`fps=${id}&clip=legacy:${name}&f=${f}&scene=1`, 405, 720), label: `${id} ${name} (${json.clips[cid].name}) f=${f}` });
    }
  }
  tiles.push({ png: await shot('fps=Weapon114&scene=1', 405, 720), label: 'Weapon114 (no clip; placed at weapon slot)' });
  await sheet('fps', tiles, 6, 405, 720, `First person: WeaponCamera of scene_wwz02_section1 (PLA), FOV 37, near 0.28 - tier ${tier}`);
}
if (which === 'scene' || which === 'all') {
  const tiles = [];
  tiles.push({ png: await shot('scene=wwz02_section1&cam=main', 405, 720), label: 'MainCamera, lightmaps' });
  tiles.push({ png: await shot('scene=wwz02_section1&cam=main&lm=0', 405, 720), label: 'MainCamera, no lightmaps' });
  tiles.push({ png: await shot('scene=wwz02_section1&cam=main&paths=1', 405, 720), label: 'MainCamera + WayPoint paths' });
  tiles.push({ png: await shot('scene=wwz02_section1&cam=main', 1280, 720), label: 'landscape 1280x720' });
  await sheet('scene_wwz02', tiles.slice(0, 3), 3, 405, 720, `scene_wwz02_section1 (PLA) from Unity MainCamera transform - tier ${tier}`);
  await sheet('scene_wwz02_landscape', tiles.slice(3), 1, 1280, 720, `scene_wwz02_section1 (PLA) landscape - tier ${tier}`);
}

const errs = log.pages.filter((p) => p.errors.length);
fs.writeFileSync(path.join(ROOT, `data/unity/evidence-${which}-${tier}.json`), JSON.stringify(log, null, 1));
console.log(`${log.pages.length} pages, ${errs.length} with errors`);
for (const p of errs.slice(0, 10)) console.log(' ERR', p.query, p.errors.slice(0, 2).join(' | ').slice(0, 300));
await browser.close();
srv.close();
