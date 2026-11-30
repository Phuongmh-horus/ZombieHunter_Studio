import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { resolve, join, extname, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalPath, requireSeparate, requireEmptyOutput, walkFiles, parseOptions } from './portable-io.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const supported = new Set(['.png', '.jpg', '.jpeg']);
let sharpInstance;
async function getSharp() {
  try { return sharpInstance ||= (await import('sharp')).default; }
  catch (error) { throw new Error('Cannot load sharp. Run npm install in this skill directory. ' + error.message); }
}

export async function convertWebpBatch({
  inDir, outDir, maxSize = 1024, quality = 82, budgetKb = 512,
  dryRun = false, keepOriginal = true, deleteOriginal = false
}) {
  if (!inDir || !outDir) throw new Error('--in and --out are required.');
  if (!Number.isInteger(maxSize) || maxSize < 1) throw new Error('max-size must be a positive integer.');
  if (!Number.isInteger(quality) || quality < 1 || quality > 100) throw new Error('quality must be 1..100.');
  if (!Number.isFinite(budgetKb) || budgetKb <= 0) throw new Error('budget-kb must be positive.');
  if (deleteOriginal || !keepOriginal) throw new Error('Deletion is disabled; this tool preserves original files.');
  const input = await canonicalPath(inDir), output = await canonicalPath(outDir);
  requireSeparate(input, output);
  if (!(await stat(input)).isDirectory()) throw new Error('Input must be a directory.');
  await requireEmptyOutput(output);
  const allFiles = await walkFiles(input), files = allFiles.filter(path => supported.has(extname(path).toLowerCase()));
  if (!files.length) throw new Error('No PNG/JPG/JPEG files found.');
  const planned = new Set();
  for (const file of files) {
    const target = relative(input, file).replace(/\.(png|jpe?g)$/i, '.webp').toLowerCase();
    if (planned.has(target)) throw new Error('Output name collision: ' + target);
    planned.add(target);
  }
  const sharp = await getSharp(), items = [], findings = [];
  let totalOriginalBytes = 0, totalWebpBytes = 0, overBudgetCount = 0;
  for (const file of files) {
    const content = await readFile(file), metadata = await sharp(content).metadata();
    if (!['png', 'jpeg'].includes(metadata.format) || (metadata.pages || 1) > 1) {
      throw new Error('Only static PNG/JPEG content is supported; animation/format mismatch: ' + file);
    }
    // Rotate before resizing: the display orientation must survive metadata stripping.
    const { data, info } = await sharp(content).rotate()
      .resize({ width: maxSize, height: maxSize, fit: 'inside', withoutEnlargement: true })
      .webp({ quality, alphaQuality: 100, effort: 4 }).toBuffer({ resolveWithObject: true });
    const outputPath = join(output, relative(input, file).replace(/\.(png|jpe?g)$/i, '.webp'));
    const budgetCompliant = data.length <= budgetKb * 1024;
    totalOriginalBytes += content.length; totalWebpBytes += data.length;
    if (!budgetCompliant) {
      overBudgetCount++;
      findings.push({ severity: 'error', code: 'NORMALIZE_ASSET_OVER_BUDGET', sourcePath: file, message: 'WebP exceeds ' + budgetKb + ' KiB per-file budget.' });
    }
    if (data.length > content.length) findings.push({ severity: 'warning', code: 'WEBP_COMPRESSION_INEFFICIENT', sourcePath: file, message: 'WebP is larger than the source; review whether to retain the source format.' });
    if (!dryRun) {
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, data, { flag: 'wx' });
    }
    items.push({
      sourcePath: file, outputPath,
      originalDimensions: { width: metadata.width, height: metadata.height },
      originalOrientation: metadata.orientation || 1,
      targetDimensions: { width: info.width, height: info.height },
      originalSizeBytes: content.length, webpSizeBytes: data.length,
      sourceSha256: sha256(content), outputSha256: sha256(data),
      status: 'success', budgetCompliant
    });
  }
  const skippedFiles = allFiles.filter(path => !supported.has(extname(path).toLowerCase())).map(path => relative(input, path).replaceAll('\\', '/'));
  const report = {
    reportVersion: '1.1.0', generatedAt: new Date().toISOString(), dryRun,
    settings: { input, output, maxSize, quality, budgetKb, budgetUnit: 'KiB (1024 bytes)', autoOrient: true, keepOriginal: true },
    encoder: { sharp: sharp.versions.sharp, libvips: sharp.versions.vips },
    summary: { totalFilesScanned: allFiles.length, totalConverted: items.length, totalSkipped: skippedFiles.length,
      totalOriginalBytes, totalWebpBytes, overallCompressionRatio: Number((totalWebpBytes / totalOriginalBytes).toFixed(4)), overBudgetCount },
    skippedFiles, findings, items
  };
  if (!dryRun) await writeFile(join(output, 'webp-conversion-report.json'), JSON.stringify(report, null, 2), { encoding: 'utf8', flag: 'wx' });
  return report;
}

const usage = 'Usage: node convert-webp.mjs --in <images> --out <fresh output> [--max-size 1024] [--quality 82] [--budget-kb 512] [--dry-run] [--keep-original]\nJSON report is printed to stdout in both modes. Exit 0: completed within budget; 2: over budget; 1: error. Originals are always preserved.';
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length === 1 && ['--help', '-h'].includes(args[0])) console.log(usage);
    else {
      const options = parseOptions(args,
        { '--in': 'inDir', '--out': 'outDir', '--max-size': 'maxSize', '--quality': 'quality', '--budget-kb': 'budgetKb' },
        { '--dry-run': 'dryRun', '--keep-original': 'keepOriginal' });
      for (const key of ['maxSize', 'quality', 'budgetKb']) {
        if (options[key] !== undefined) {
          if (!/^\d+(?:\.\d+)?$/.test(options[key])) throw new Error('Invalid numeric option: ' + key);
          options[key] = Number(options[key]);
        }
      }
      const report = await convertWebpBatch(options);
      console.log(JSON.stringify(report, null, 2));
      if (report.summary.overBudgetCount) process.exitCode = 2;
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
