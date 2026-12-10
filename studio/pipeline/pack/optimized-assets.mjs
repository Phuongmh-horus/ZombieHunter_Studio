// Keep asset paths stable: scene and HUD documents refer to them by name.
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { fitDetail, ready, simplifyModel } from '../../src/shared/modelopt/index.js';
import { zmeshCodec } from '../../src/game/engine/zmesh-modelopt.js';

import { SCENE_OF_MAP, UNITY_PREFABS, isZombiePrefab, visibleMapObjects, zombieQualityFiles } from '../../src/game/engine/provider.js';

export function protectedZombieAssets(dir) {
  const files = new Set();
  for (const id of UNITY_PREFABS.filter(isZombiePrefab)) {
    const doc = join(dir, 'unity/models', id + '.json');
    if (!existsSync(doc)) continue;
    for (const p of zombieQualityFiles(JSON.parse(readFileSync(doc, 'utf8')))) files.add(p);
  }
  return files;
}

export const MAP_MESH_DETAIL = 0.70;
export const ZOMBIE_BALANCED_DETAIL = 0.75;

// The production geometry is the reference for both runtime tiers.
export function mapMeshTargets(dir) {
  const targets = new Map();
  const catalog = join(dir, 'gameplay/maps/catalog.json');
  if (!existsSync(catalog)) return targets;
  for (const { id } of JSON.parse(readFileSync(catalog, 'utf8'))) {
    const file = join(dir, 'unity/scenes', (SCENE_OF_MAP[id] || id) + '.json');
    if (!existsSync(file)) continue;
    const { render } = JSON.parse(readFileSync(file, 'utf8'));
    for (const o of visibleMapObjects(render)) {
      if (/(^|\/)skybox[^/]*($|\/)/i.test(o.path)) continue;
      const production = join(dir, 'unity/production/meshes', o.id + '.zmesh');
      if (existsSync(production)) targets.set(o.id, production);
    }
  }
  return targets;
}

export async function optimizeStudioAsset(targets, zombieAssets, path, input, pref) {
  if (zombieAssets.has(path)) {
    return optimizedAsset(path, input, image.test(path)
      ? { absolute: true, q: 80, scale: ZOMBIE_BALANCED_DETAIL }
      : { mapDetail: ZOMBIE_BALANCED_DETAIL });
  }
  const match = /^unity\/(production|lite)\/meshes\/(.+)\.zmesh$/.exec(path);
  const production = match && targets.get(match[2]);
  return production
    ? optimizedAsset(path, match[1] === 'production' ? input : await readFile(production), { mapDetail: MAP_MESH_DETAIL })
    : optimizedAsset(path, input, pref);
}

const cache = fileURLToPath(new URL('../../dist/.cache/assets-v2/', import.meta.url));
const image = /\.(png|webp|jpe?g)$/i;
const audio = /\.(wav|mp3|ogg|m4a)$/i;
const mesh = /\.zmesh$/i;

export const canOptimize = (path) => !path.startsWith('unity/original/') && (image.test(path) || audio.test(path) || mesh.test(path));

let tmpSeq = 0;
function encodeAudio(bytes, ext, { trim, mono = true, kbps = 48, gain = 1 } = {}) {
  const range = Array.isArray(trim) && trim.length === 2 && trim.every(Number.isFinite) && trim[0] >= 0 && trim[1] > trim[0]
    ? ['-ss', String(trim[0]), '-t', String(trim[1] - trim[0])] : [];
  const codec = ext === 'ogg' ? ['-c:a', 'libopus', '-f', 'ogg'] : ['-c:a', 'libmp3lame', '-f', 'mp3'];
  // a seekable output file, not pipe:1: only then does LAME write its gapless tag (encoder delay / padding).
  // Without it every decoded clip gains ~25 ms of leading and ~70 ms of trailing silence, and rapid gunfire stutters.
  const out = join(tmpdir(), `zh-audio-${process.pid}-${++tmpSeq}.${ext === 'ogg' ? 'ogg' : 'mp3'}`);
  return new Promise((resolve, reject) => {
    const child = execFile('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-fflags', '+bitexact', '-i', 'pipe:0', ...range,
      '-map_metadata', '-1', '-vn', '-ac', mono ? '1' : '2', '-af', 'volume=' + (Number.isFinite(gain) ? gain : 1),
      '-b:a', (Number.isFinite(kbps) ? kbps : 48) + 'k', ...codec, out],
    (err) => err ? reject(err) : readFile(out).then((b) => { if (!b.length) throw new Error('ffmpeg: empty audio output'); return b; }).then(resolve, reject).finally(() => rm(out, { force: true })));
    child.stdin.on('error', () => {});
    child.stdin.end(bytes);
  });
}

const pending = new Map();
export async function optimizedAsset(path, input, pref) {
  if (!canOptimize(path) || (image.test(path) && pref?.absolute && pref.q === 100 && pref.scale === 1)) return input;
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const ext = path.split('.').pop().toLowerCase();
  const key = createHash('sha256').update(ext).update(JSON.stringify(pref ?? null)).update(pref && !audio.test(path) ? 'relative' : '').update(audio.test(path) ? 'gapless' : '').update(bytes).digest('hex');
  if (pending.has(key)) return pending.get(key);
  const work = (async () => {
    const file = cache + key;
    try { return await readFile(file); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    let out;
    if (image.test(path)) {
      const src = sharp(bytes), { width, height } = await src.metadata();
      const { q = 80, scale = 1 } = pref || {};
      const resize = (pref?.absolute ? 1 : 0.5) * scale;
      out = await src.resize(Math.max(1, Math.round(width * resize)), Math.max(1, Math.round(height * resize)), { fit: 'fill' })
        .webp({ quality: pref?.absolute ? q : Math.min(80, q), alphaQuality: 100 }).toBuffer();
    } else if (audio.test(path)) {
      out = await encodeAudio(bytes, ext, pref);
    } else {
      await ready;
      const { nTri, nVert } = zmeshCodec.decode(bytes);
      const detail = pref?.mapDetail ?? (nTri >= 10000 || nVert >= 10000 ? 0.55 : 0.75);
      const reduced = simplifyModel(zmeshCodec, bytes, detail).bytes;
      out = reduced.length < bytes.length ? reduced : bytes;
      if (typeof pref === 'number' && pref < 1) {
        const extra = simplifyModel(zmeshCodec, out, pref).bytes;
        if (extra.length < out.length) out = extra;
      } else if (pref?.targetTris) {
        const fitted = fitDetail(zmeshCodec, out, pref.targetTris).result.bytes;
        if (fitted.length < out.length) out = fitted;
      }
    }
    await mkdir(dirname(file), { recursive: true });
    const tmp = file + '.' + process.pid + '.tmp';
    await writeFile(tmp, out);
    await rename(tmp, file);
    return Buffer.from(out.buffer, out.byteOffset, out.byteLength);
  })();
  pending.set(key, work);
  try { return await work; } catch (err) { throw new Error('Asset optimization failed for ' + path, { cause: err }); }
  finally { pending.delete(key); }
}
