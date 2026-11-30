// Shared helpers of the export tests: build the runtime once, export playables into a temp dir, open them from file:// in headless Chromium with a network mock,
// collect console messages / requests, drive the game.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildRuntime } from '../../build/runtime.mjs';
import { exportPlayable } from '../../src/export/exporter.js';
import { listNetworks, getNetwork } from '../../src/export/networks.js';
import { bankFromDir } from '../../src/engine/bank-node.js';
import '../../src/game-mock/index.js';                 // registers the MOCK GameAdapter in this node process (exporter: validate / smoke sim / asset manifest)
import { resolveAdapterId } from '../../src/playable/ads.js';
import { launch } from '../../tools/browser.mjs';
import { mockFor } from './mocks.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA = path.join(ROOT, 'data');
export { launch, listNetworks, getNetwork, resolveAdapterId, mockFor, exportPlayable };

export const STORE = { ios: 'https://apps.apple.com/app/id0000000000', android: 'https://play.google.com/store/apps/details?id=com.example.templateproject', default: 'https://play.google.com/store/apps/details?id=com.example.templateproject' };   // CONTRACTS 8: Android real, iOS = PLACEHOLDER (id0000000000)
export const UA = {
  android: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1',
  other: undefined,
};
export const expectedStore = (platform) => (platform === 'ios' ? STORE.ios : platform === 'android' ? STORE.android : STORE.default);

export const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i >= 0 && i + 1 < process.argv.length && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d; };
export const flag = (k) => process.argv.includes('--' + k);

export function tempDir(name) {
  const base = process.env.PL_TEST_DIR || path.join(os.tmpdir(), 'sc-export-tests');
  const dir = path.join(base, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function loadContext() {
  const rt = await buildRuntime({ game: 'src/game-mock/index.js' });      // the ad runtime with the mock game instead of src/game/index.js
  const bank = bankFromDir(DATA);
  const levelDir = path.join(DATA, 'levels');
  const levels = fs.readdirSync(levelDir).filter((f) => /^\d+\.json$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b)).map((f) => ({ file: f, id: f.replace(/\.json$/, ''), json: JSON.parse(fs.readFileSync(path.join(levelDir, f), 'utf8')) }));
  return { rt, bank, levels, networks: listNetworks() };
}

/** tiny assertion collector: tests keep going and print every failure */
export class Checks {
  constructor(label = '') { this.label = label; this.fail = []; this.count = 0; }
  ok(cond, msg) { this.count++; if (!cond) this.fail.push(msg); return !!cond; }
  eq(a, b, msg) { return this.ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export { sleep };

/**
 * Open an exported playable. Returns { page, target (page or the playable's frame), log, close() }.
 * `mock` = mockFor(adapterId). SDK script tags of the profile (absolute URLs) are answered with the mock's script when it has one, everything else
 * that is not file:/data:/blob: is recorded as an external request (and aborted: a real container would not serve it either).
 */
export async function openPlayable(browser, htmlFile, { mock, platform = 'other', viewport = { width: 800, height: 450 }, hasTouch = false } = {}) {
  const mraidFile = path.join(path.dirname(htmlFile), 'mraid.js');
  if (!fs.existsSync(mraidFile)) fs.writeFileSync(mraidFile, '/* served by the MRAID host in a real container: the bridge itself is defined by the test mock */\n');
  const ctx = await browser.newContext({ viewport, userAgent: UA[platform], hasTouch, isMobile: false });
  const log = { console: [], errors: [], requests: [], external: [] };
  if (mock && mock.init) await ctx.addInitScript({ content: mock.init });
  await ctx.route(/^(https?|wss?|ftp):/i, async (route) => {
    const url = route.request().url();
    log.external.push(url);
    const sdk = mock && (mock.sdkScripts || []).find((s) => s.re.test(url));
    if (sdk) { await route.fulfill({ status: 200, contentType: 'application/javascript', body: sdk.body }); return; }
    await route.abort('blockedbyclient');
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') log.console.push(`[${t}] ${m.text()}`); });
  page.on('pageerror', (e) => log.errors.push(e.message));
  const url = pathToFileURL(htmlFile).href;
  const wrapperUrl = pathToFileURL(path.join(path.dirname(htmlFile), '_host_' + path.basename(htmlFile))).href;
  // requests: data:/blob:/about: are internal; file: is only fine for the page itself (and the host wrapper) and for mraid.js, the one file an MRAID host serves
  page.on('request', (r) => { const u = r.url(); if (/^(data|blob|about):/i.test(u)) return; if (/^file:/i.test(u) && (u === url || u === wrapperUrl || /\/mraid\.js$/.test(u))) return; log.requests.push(u); });
  let target = page;
  if (mock && mock.framed) {
    const wrapper = path.join(path.dirname(htmlFile), '_host_' + path.basename(htmlFile));
    fs.writeFileSync(wrapper, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%}</style><iframe id="f" src="${url}"></iframe>`);
    await page.goto(wrapperUrl);
    for (let i = 0; i < 100 && page.frames().length < 2; i++) await sleep(50);
    target = page.frames().find((f) => f !== page.mainFrame()) || page.mainFrame();
  } else await page.goto(url);
  return { page, target, ctx, log, async close() { try { await ctx.close(); } catch (e) { /* ignore */ } } };
}

export async function waitStatus(target, ms = 20000, want = 'ready') {
  const t0 = Date.now();
  try {
    await target.waitForFunction((w) => window.__playable && window.__playable.status === w, want, { timeout: ms, polling: 100 });
    return { ok: true, ms: Date.now() - t0 };
  } catch (e) {
    const st = await target.evaluate(() => (window.__playable ? { status: window.__playable.status, error: window.__playable.error } : null)).catch(() => null);
    return { ok: false, ms: Date.now() - t0, state: st };
  }
}

export const calls = async (page, target) => {
  const a = await page.evaluate(() => window.__calls || []).catch(() => []);
  if (target && target !== page) { const b = await target.evaluate(() => window.__calls || []).catch(() => []); return a.concat(b).sort((x, y) => x.t - y.t); }
  return a;
};

/** pointer drag on the canvas (aim) */
export async function drag(page, { from = [0.3, 0.55], to = [0.5, 0.4], steps = 8 } = {}) {
  const vp = page.viewportSize();
  const x0 = vp.width * from[0], y0 = vp.height * from[1], x1 = vp.width * to[0], y1 = vp.height * to[1];
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
  await page.mouse.up();
}

/** all console / error / request problems of a log as strings */
export const problems = (log, { allowExternal = [] } = {}) => {
  const out = [];
  for (const m of log.console) out.push('console ' + m);
  for (const e of log.errors) out.push('pageerror ' + e);
  for (const u of log.external) if (!allowExternal.some((r) => r.test(u))) out.push('external request ' + u);
  for (const u of log.requests) if (!allowExternal.some((r) => r.test(u))) out.push('request ' + u);
  return [...new Set(out)];
};
