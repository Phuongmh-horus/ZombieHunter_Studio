import { stat, readdir, readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { resolve, join, extname, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';

// Dynamic loader for sharp to support various execution environments
let sharpInstance = null;
async function getSharp() {
  if (sharpInstance) return sharpInstance;
  try {
    const mod = await import('sharp');
    sharpInstance = mod.default || mod;
    return sharpInstance;
  } catch {
    try {
      const { createRequire } = await import('node:module');
      const req = createRequire(import.meta.url);
      sharpInstance = req('../node_modules/sharp');
      return sharpInstance;
    } catch (err) {
      throw new Error(`Sharp library could not be loaded: ${err.message}`);
    }
  }
}

const SUPPORTED_EXTS = new Set(['.png', '.jpg', '.jpeg']);

/**
 * Recursively scans directory for image files.
 */
async function scanImages(dir) {
  const results = [];
  async function traverse(current) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) {
        await traverse(fullPath);
      } else if (entry.isFile()) {
        const ext = extname(entry.name).toLowerCase();
        if (SUPPORTED_EXTS.has(ext)) {
          results.push(fullPath);
        }
      }
    }
  }
  await traverse(dir);
  return results.sort();
}

/**
 * Converts images in a source directory to WebP format with resizing, alpha preservation, and budget checking.
 */
export async function convertWebpBatch({
  inDir,
  outDir,
  maxSize = 1024,
  quality = 82,
  budgetKb = 5120,
  dryRun = false,
  keepOriginal = true,
  deleteOriginal = false
}) {
  if (!inDir) throw new Error('Input directory (--in) is required.');
  if (!outDir) throw new Error('Output directory (--out) is required.');

  const resolvedIn = resolve(inDir);
  const resolvedOut = resolve(outDir);
  const budgetBytes = budgetKb * 1024;
  const sharp = await getSharp();

  const files = await scanImages(resolvedIn);
  const items = [];
  const findings = [];

  let totalOriginalBytes = 0;
  let totalWebpBytes = 0;
  let overBudgetCount = 0;

  for (const file of files) {
    const fileStat = await stat(file);
    const originalSizeBytes = fileStat.size;
    totalOriginalBytes += originalSizeBytes;

    const fileContent = await readFile(file);
    const metadata = await sharp(fileContent).metadata();
    const originalW = metadata.width || 1;
    const originalH = metadata.height || 1;

    let targetW = originalW;
    let targetH = originalH;

    if (originalW > maxSize || originalH > maxSize) {
      if (originalW >= originalH) {
        targetW = maxSize;
        targetH = Math.max(1, Math.round(originalH * (maxSize / originalW)));
      } else {
        targetH = maxSize;
        targetW = Math.max(1, Math.round(originalW * (maxSize / originalH)));
      }
    }

    let pipeline = sharp(fileContent);

    if (targetW !== originalW || targetH !== originalH) {
      pipeline = pipeline.resize(targetW, targetH, {
        fit: 'inside',
        withoutEnlargement: true
      });
    }

    const hasAlpha = metadata.hasAlpha || metadata.channels === 4 || extname(file).toLowerCase() === '.png';

    // WebP conversion preserving alpha if present
    pipeline = pipeline.webp({
      quality,
      alphaQuality: hasAlpha ? 100 : quality,
      effort: 4
    });

    const webpBuffer = await pipeline.toBuffer();
    const webpSizeBytes = webpBuffer.length;
    totalWebpBytes += webpSizeBytes;

    const budgetCompliant = webpSizeBytes <= budgetBytes;
    if (!budgetCompliant) {
      overBudgetCount++;
      findings.push({
        severity: 'error',
        code: 'NORMALIZE_ASSET_OVER_BUDGET',
        message: `Asset ${basename(file)} (${Math.round(webpSizeBytes / 1024)} KB) exceeds budget of ${budgetKb} KB after WebP conversion.`
      });
    }

    if (webpSizeBytes > originalSizeBytes) {
      findings.push({
        severity: 'warning',
        code: 'WEBP_COMPRESSION_INEFFICIENT',
        message: `Converted WebP for ${basename(file)} is larger than original (${webpSizeBytes} B vs ${originalSizeBytes} B).`
      });
    }

    const relPath = file.slice(resolvedIn.length).replace(/^[/\\]+/, '');
    const outName = relPath.replace(/\.(png|jpe?g)$/i, '.webp');
    const outputPath = join(resolvedOut, outName);

    if (!dryRun) {
      await mkdir(dirname(outputPath), { recursive: true });
      await writeFile(outputPath, webpBuffer);
      if (deleteOriginal && !keepOriginal) {
        await unlink(file);
      }
    }

    items.push({
      sourcePath: file,
      outputPath,
      originalDimensions: { width: originalW, height: originalH },
      targetDimensions: { width: targetW, height: targetH },
      originalSizeBytes,
      webpSizeBytes,
      status: 'success',
      budgetCompliant
    });
  }

  const report = {
    reportVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    summary: {
      totalFilesScanned: files.length,
      totalConverted: items.length,
      totalOriginalBytes,
      totalWebpBytes,
      overallCompressionRatio: totalOriginalBytes > 0 ? Number((totalWebpBytes / totalOriginalBytes).toFixed(4)) : 0,
      overBudgetCount
    },
    findings,
    items
  };

  if (!dryRun) {
    await mkdir(resolvedOut, { recursive: true });
    await writeFile(join(resolvedOut, 'webp-conversion-report.json'), JSON.stringify(report, null, 2), 'utf-8');
  }

  return report;
}

/**
 * CLI Entry point
 */
function parseArgs(args) {
  const options = {
    inDir: null,
    outDir: null,
    maxSize: 1024,
    quality: 82,
    budgetKb: 5120,
    dryRun: false,
    keepOriginal: true,
    deleteOriginal: false
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--in') {
      options.inDir = args[++i];
    } else if (arg === '--out') {
      options.outDir = args[++i];
    } else if (arg === '--max-size') {
      options.maxSize = parseInt(args[++i], 10);
    } else if (arg === '--quality') {
      options.quality = parseInt(args[++i], 10);
    } else if (arg === '--budget-kb') {
      options.budgetKb = parseInt(args[++i], 10);
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--keep-original') {
      options.keepOriginal = true;
      options.deleteOriginal = false;
    } else if (arg === '--delete-original') {
      options.deleteOriginal = true;
      options.keepOriginal = false;
    }
  }

  return options;
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {   // real paths: a symlinked checkout (template-project/studio -> studio) still runs main
  const options = parseArgs(process.argv.slice(2));
  if (!options.inDir || !options.outDir) {
    console.error('Usage: node convert-webp.mjs --in <source-dir> --out <dest-dir> [--max-size 1024] [--quality 82] [--budget-kb 5120] [--dry-run] [--keep-original]');
    process.exit(1);
  }

  try {
    const report = await convertWebpBatch(options);
    console.log(`[convert-webp] Scanned: ${report.summary.totalFilesScanned}, Converted: ${report.summary.totalConverted}`);
    console.log(`[convert-webp] Original Size: ${report.summary.totalOriginalBytes} B -> WebP Size: ${report.summary.totalWebpBytes} B (Ratio: ${report.summary.overallCompressionRatio})`);
    if (report.summary.overBudgetCount > 0) {
      console.warn(`[convert-webp] WARNING: ${report.summary.overBudgetCount} asset(s) exceeded budget.`);
    }
    if (options.dryRun) {
      console.log('[convert-webp] Dry-run completed. No files written.');
    }
  } catch (err) {
    console.error(`[convert-webp] Error: ${err.message}`);
    process.exit(1);
  }
}
