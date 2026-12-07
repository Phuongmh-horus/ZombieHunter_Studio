#!/usr/bin/env node
// Zombie Hunter Studio: npm run studio (or node tools/studio-server.mjs --port 5159)
//   /                    the studio page bundled from source in memory
//   /data/<path>         files of data/ fetched on demand (all 17 maps stay on disk; the page only loads what it shows or exports)
//   /data/bank-index.json { path: size } of every served file, so the studio knows what exists before fetching it
// Local only (127.0.0.1). The port is fixed on purpose: projects saved in the browser belong to the page origin.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { buildStudio } from '../build/build.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const argv = process.argv.slice(2);
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const PORT = +(val('--port', process.env.PORT || 5159));
// lossless Unity sources (~120 MB) are pipeline input, never read by the studio
const SKIP = [/^sample-overrides\//, /^unity\/original\//, /(^|\/)\./];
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

let pageBuild;
function page() {
  const inject = "<script>window.__GG_DATA_URL__='/data/';window.__ZH_SAMPLE_FILES__=true;</script>";
  pageBuild ??= buildStudio({ out: null, data: false, quiet: true })
    .then((html) => html.replace(/<head>/i, `<head>${inject}`))
    .finally(() => { pageBuild = null; });
  return pageBuild;
}

export function createServer() {
  return http.createServer(async (req, res) => {
    let p;
    try { p = decodeURIComponent(req.url.split('?')[0]); } catch { return send(res, 400, 'bad url'); }
    const sample = /^\/samples\/([1-9]\d*)$/.exec(p);
    if (sample) {
      const id = sample[1];
      if (!fs.existsSync(path.join(DATA, 'levels', id + '.json'))) return send(res, 404, 'unknown sample');
      const dir = path.join(DATA, 'sample-overrides'), file = path.join(dir, id + '.json');
      if (req.method === 'GET') {
        const value = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : 'null';
        return send(res, 200, value, MIME['.json'], { 'cache-control': 'no-store' });
      }
      if (req.headers.origin !== 'http://127.0.0.1:' + PORT && req.headers.origin !== 'http://localhost:' + PORT) return send(res, 403, 'same origin required');
      try {
        if (req.method === 'DELETE') {
          fs.rmSync(file, { force: true });
          return send(res, 204, '');
        }
        if (req.method !== 'PUT' || req.headers['content-type'] !== 'application/json') return send(res, 405, 'method not allowed');
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1024 * 1024) return send(res, 413, 'sample is too large');
        }
        const content = JSON.parse(body);
        if (!content || !Array.isArray(content.rounds) || !content.player) return send(res, 400, 'invalid scenario');
        fs.mkdirSync(dir, { recursive: true });
        const temp = file + '.tmp';
        fs.writeFileSync(temp, JSON.stringify(content, null, 2) + '\n');
        fs.renameSync(temp, file);
        return send(res, 204, '');
      } catch {
        return send(res, 400, 'could not save sample');
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
    if (p === '/' || p === '/index.html') {
      try {
        return send(res, 200, await page(), MIME['.html'], { 'cache-control': 'no-store' });
      } catch (err) {
        console.error(err);
        return send(res, 500, 'Studio build failed. See the server log.');
      }
    }
    if (p === '/api/info') return send(res, 200, JSON.stringify({ studio: 'zombie-hunter' }), MIME['.json'], { 'cache-control': 'no-store' });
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
    console.log(`Zombie Hunter Studio: http://127.0.0.1:${PORT}/  (Ctrl+C to stop)`);
  });
}
