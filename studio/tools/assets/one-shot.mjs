// Render one viewer query to a PNG (debug/evidence helper). Usage: node tools/assets/one-shot.mjs "<query>" out.png [w h]
import { launch } from '../browser.mjs';
import { serve } from '../serve.mjs';
const [query, out, w = 320, h = 400] = process.argv.slice(2);
const srv = await serve();
const b = await launch();
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => m.type() === 'error' && console.log('[console.error]', m.text()));
await p.goto(`${srv.url}/tools/assets/viewer.html?${query}&w=${w}&h=${h}`);
await p.waitForFunction(() => window.__VIEWER?.ready, null, { timeout: 120000 });
console.log(JSON.stringify(await p.evaluate(() => window.__VIEWER)));
await p.screenshot({ path: out });
await b.close();
srv.close();
