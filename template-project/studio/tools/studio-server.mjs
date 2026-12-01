#!/usr/bin/env node
// Zombie Hunter Studio in server mode: node tools/studio-server.mjs [--port 5191] [--html dist/ZombieHunter.server.html]
//   /                    the studio page built with --no-data (npm run build:server), told to read its data from /data/
//   /data/<path>         files of data/ fetched on demand (all 17 maps stay on disk; the page only loads what it shows or exports)
//   /data/bank-index.json { path: size } of every served file, so the studio knows what exists before fetching it
// Local only (127.0.0.1). The port is fixed on purpose: projects saved in the browser belong to the page origin.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const argv = process.argv.slice(2);
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const PORT = +(val('--port', process.env.PORT || 5191));
const HTML = path.resolve(ROOT, val('--html', 'dist/ZombieHunter.server.html'));
// lossless Unity sources (~120 MB) are pipeline input, never read by the studio
const SKIP = [/^unity\/original\//, /(^|\/)\./];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.css': 'text/css' };

export function bankIndex(dir = DATA) {
  const out = {};
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (SKIP.some((re) => re.test(r + (e.isDirectory() ? '/' : '')))) continue;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else out[r] = fs.statSync(path.join(d, e.name)).size;
    }
  };
  walk(dir, '');
  return out;
}

let indexCache = null, indexAt = 0;
function indexJson() {
  if (!indexCache || Date.now() - indexAt > 3000) { indexCache = JSON.stringify(bankIndex()); indexAt = Date.now(); }   // pipeline runs add files while the server is up
  return indexCache;
}

function send(res, code, body, type = 'text/plain; charset=utf-8', extra = {}) { res.writeHead(code, { 'content-type': type, ...extra }); res.end(body); }

function page() {
  if (!fs.existsSync(HTML)) return null;
  const inject = `<script>window.__GG_DATA_URL__='/data/';</script>`;
  return fs.readFileSync(HTML, 'utf8').replace(/<head>/i, `<head>${inject}`);
}

export function createServer() {
  return http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(req.url.split('?')[0]); } catch { return send(res, 400, 'bad url'); }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
    if (p === '/' || p === '/index.html') {
      const html = page();
      return html ? send(res, 200, html, MIME['.html'], { 'cache-control': 'no-store' }) : send(res, 503, `Studio page not built: ${path.relative(ROOT, HTML)}\nRun: npm run build:server`);
    }
    if (p === '/favicon.ico') return send(res, 204, '');
    if (p === '/data/bank-index.json') return send(res, 200, indexJson(), MIME['.json'], { 'cache-control': 'no-store' });
    if (!p.startsWith('/data/')) return send(res, 404, 'not found');
    const rel = p.slice(6);
    const f = path.resolve(DATA, rel);
    if (!f.startsWith(DATA + path.sep) || SKIP.some((re) => re.test(rel))) return send(res, 403, 'forbidden');
    let st; try { st = fs.statSync(f); } catch { return send(res, 404, 'not found: ' + rel); }
    if (!st.isFile()) return send(res, 404, 'not found: ' + rel);
    const etag = `"${st.size}-${Math.round(st.mtimeMs)}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { etag }); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'content-length': st.size, etag, 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(f).pipe(res);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createServer();
  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy: the studio may already be running at http://127.0.0.1:${PORT}/` : e.message); process.exit(1); });
  server.listen(PORT, '127.0.0.1', () => {
    if (!fs.existsSync(HTML)) console.warn(`warning: ${path.relative(ROOT, HTML)} is missing, run: npm run build:server`);
    console.log(`Zombie Hunter Studio: http://127.0.0.1:${PORT}/  (Ctrl+C to stop)`);
  });
}
