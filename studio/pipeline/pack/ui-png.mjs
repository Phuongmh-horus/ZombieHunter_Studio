import sharp from 'sharp';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

const cacheDir = new URL('../../dist/.cache/ui-png/', import.meta.url);

export async function compactUiPng(source) {
  const key = createHash('sha256').update('png-adaptive-v1').update(JSON.stringify(sharp.versions)).update(source).digest('hex');
  const file = new URL(key + '.png', cacheDir);
  const cached = await fs.readFile(file).catch((err) => {
    if (err.code !== 'ENOENT') throw err;
    return null;
  });
  if (cached) return cached;

  const input = sharp(source, { animated: true });
  const { pages, orientation, depth, width, height } = await input.metadata();
  let result = source;
  if ((pages ?? 1) === 1 && (orientation ?? 1) === 1 && depth === 'uchar') {
    const candidate = await input.clone().keepMetadata().png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
    if (candidate.length < source.length) {
      const compact = sharp(candidate);
      const info = await compact.metadata();
      const [before, after] = await Promise.all([
        input.clone().ensureAlpha().raw().toBuffer(),
        compact.ensureAlpha().raw().toBuffer(),
      ]);
      if (info.width === width && info.height === height && before.equals(after)) result = candidate;
    }
  }

  await fs.mkdir(cacheDir, { recursive: true });
  const tmp = new URL(`${key}.${process.pid}.tmp`, cacheDir);
  await fs.writeFile(tmp, result);
  await fs.rename(tmp, file);
  return result;
}
