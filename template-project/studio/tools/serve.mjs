// Dev helper: static file server (repo root) + esbuild bundles for test pages.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { gameSwapPlugin } from '../build/runtime.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.css': 'text/css', '.zip': 'application/zip' };

export async function bundle(entry, outfile, opts = {}) {
  await build({ entryPoints: [path.join(ROOT, entry)], bundle: true, format: 'iife', platform: 'browser', target: 'es2020',
    outfile: path.join(ROOT, outfile), logLevel: 'warning', sourcemap: opts.sourcemap ?? false, minify: !!opts.minify,
    define: opts.define || {}, alias: opts.alias || {}, loader: opts.loader || {}, plugins: opts.game ? [gameSwapPlugin(opts.game)] : [] });   // opts.game = 'src/game-mock/index.js' swaps the registration module
}

export async function serve(extraRoutes = {}) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (extraRoutes[p]) p = extraRoutes[p];
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found: ' + p); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
