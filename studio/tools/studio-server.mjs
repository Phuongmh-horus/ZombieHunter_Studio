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
import { studioAudioCatalog } from '../src/game/engine/audio.js';
import { audioVariants } from '../src/game/engine/audio-variants.mjs';
import { assetFromImageSource } from '../src/shared/image-source.mjs';
import { canOptimize, mapMeshTargets, optimizeStudioAsset, protectedZombieAssets } from '../pipeline/pack/optimized-assets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const argv = process.argv.slice(2);
const val = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const PORT = +(val('--port', process.env.PORT || 5159));
// lossless Unity sources (~120 MB) are pipeline input, never read by the studio
const SKIP = [/^sample-overrides\//, /^unity\/original\//, /(^|\/)\./];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.css': 'text/css' };

const AUDIO_CATALOG = 'unity/audio.json';
const isTierAudio = (p) => /^unity\/(?:ad|production|lite)\/audio\//.test(p);
function curatedAudio(dir) {
  const file = path.join(dir, AUDIO_CATALOG);
  const catalog = fs.existsSync(file) ? studioAudioCatalog(JSON.parse(fs.readFileSync(file, 'utf8'))) : { clips: [] };
  const paths = new Set(catalog.clips.flatMap((clip) => Object.values(clip.tiers).map((entry) => 'unity/' + entry.file)));
  return { catalog, paths };
}

export function bankIndex(dir = DATA) {
  const { paths } = curatedAudio(dir);
  const out = {};
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (SKIP.some((re) => re.test(r + (e.isDirectory() ? '/' : '')))) continue;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (!isTierAudio(r) || paths.has(r)) out[r] = fs.statSync(path.join(d, e.name)).size;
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
  const zombieAssets = protectedZombieAssets(DATA), mapTargets = mapMeshTargets(DATA);
  const audio = curatedAudio(DATA), audioKeys = audioVariants(audio.catalog);
  /** a clip with its own shared setting goes to the Studio as stored: the page encodes it once, at the bitrate the setting asks for (fx.js).
   *  Optimizing it here first would encode it twice, and the page's size guard would then lower the bitrate again. */
  const hasSharedAudioPref = (rel) => {
    try {
      const prefs = JSON.parse(fs.readFileSync(path.join(DATA, 'shared-audio.json'), 'utf8'));
      return prefs[audioKeys.get(rel) || rel] != null;
    } catch { return false; }
  };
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
    if (p === '/api/studio-settings') {   // the studio-wide levels (core/studio-settings.js): src/app/core/studio-defaults.json = the defaults of the next build
      const file = path.join(ROOT, 'src/app/core/studio-defaults.json');
      if (req.method !== 'PUT') return send(res, 405, 'method not allowed');
      if (!['http://127.0.0.1:' + PORT, 'http://localhost:' + PORT].includes(req.headers.origin)) return send(res, 403, 'same origin required');
      try {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 8192) return send(res, 413, 'studio settings are too large');
        }
        const v = JSON.parse(body), isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
        if (!isObj(v) || v.version !== 1 || (v.assetGlobal != null && !isObj(v.assetGlobal)) || (v.modelGlobal != null && !isObj(v.modelGlobal)) ||
          (v.tier != null && typeof v.tier !== 'string')) return send(res, 400, 'invalid studio settings');
        const out = { version: 1 };
        for (const k of ['assetGlobal', 'modelGlobal', 'tier']) if (v[k] != null) out[k] = v[k];
        fs.writeFileSync(file + '.tmp', JSON.stringify(out, null, 2) + '\n');
        fs.renameSync(file + '.tmp', file);
        return send(res, 204, '');
      } catch {
        return send(res, 400, 'could not save studio settings');
      }
    }
    if (p === '/api/shared-audio') {
      const file = path.join(DATA, 'shared-audio.json');
      if (req.method === 'GET') {
        try {
          const value = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '{}';
          return send(res, 200, value, MIME['.json'], { 'cache-control': 'no-store' });
        } catch {
          return send(res, 500, 'could not read shared audio settings');
        }
      }
      if (req.method !== 'PUT') return send(res, 405, 'method not allowed');
      if (!['http://127.0.0.1:' + PORT, 'http://localhost:' + PORT].includes(req.headers.origin)) return send(res, 403, 'same origin required');
      try {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) return send(res, 413, 'audio preference is too large');
        }
        const { path: asset, pref } = JSON.parse(body);
        if (typeof asset !== 'string' || !/\.(mp3|wav|ogg|m4a)$/i.test(asset) || asset.split('/').some((part) => part.startsWith('.')) ||
          !path.resolve(DATA, asset).startsWith(DATA + path.sep) || !fs.existsSync(path.join(DATA, asset))) return send(res, 400, 'invalid audio path');
        if (pref !== null && (!pref || typeof pref.mono !== 'boolean' || !Number.isFinite(pref.kbps) || !Number.isFinite(pref.gain) ||
          (pref.trim != null && (!Array.isArray(pref.trim) || pref.trim.length !== 2 || !pref.trim.every(Number.isFinite) ||
            pref.trim[0] < 0 || pref.trim[1] <= pref.trim[0])))) return send(res, 400, 'invalid audio preference');
        const prefs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
        prefs[asset] = pref;
        fs.writeFileSync(file + '.tmp', JSON.stringify(prefs, null, 2) + '\n');
        fs.renameSync(file + '.tmp', file);
        return send(res, 204, '');
      } catch {
        return send(res, 400, 'could not save shared audio settings');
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
    const requested = p.slice(6), source = assetFromImageSource(requested);
    const rel = source || requested;
    const f = path.resolve(DATA, rel);
    if (!f.startsWith(DATA + path.sep) || SKIP.some((re) => re.test(rel))) return send(res, 403, 'forbidden');
    let st; try { st = fs.statSync(f); } catch { return send(res, 404, 'not found: ' + rel); }
    if (!st.isFile() || (isTierAudio(rel) && !audio.paths.has(rel))) return send(res, 404, 'not found: ' + rel);
    if (rel === AUDIO_CATALOG) return send(res, 200, req.method === 'HEAD' ? '' : JSON.stringify(audio.catalog), MIME['.json'], { 'cache-control': 'no-store' });
    if (!source && canOptimize(rel) && !(isTierAudio(rel) && hasSharedAudioPref(rel))) {
      try {
        const bytes = await optimizeStudioAsset(mapTargets, zombieAssets, rel, fs.readFileSync(f));
        const type = bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
          : /\.(mp3|wav|m4a)$/i.test(rel) ? 'audio/mpeg' : MIME[path.extname(f)] || 'application/octet-stream';
        return send(res, 200, req.method === 'HEAD' ? '' : bytes, type, { 'content-length': bytes.length, 'cache-control': 'no-cache' });
      } catch (err) {
        console.error(err);
        return send(res, 500, 'asset optimization failed: ' + rel);
      }
    }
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
