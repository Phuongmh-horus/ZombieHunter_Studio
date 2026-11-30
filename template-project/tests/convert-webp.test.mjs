import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { convertWebpBatch } from '../studio/tools/convert-webp.mjs';

const execFileAsync = promisify(execFile);

// Helper to create mock images with sharp
let sharp;
async function initSharp() {
  if (!sharp) {
    try {
      const mod = await import('../studio/node_modules/sharp/lib/index.js');
      sharp = mod.default || mod;
    } catch {
      const { createRequire } = await import('node:module');
      const req = createRequire(import.meta.url);
      sharp = req('../studio/node_modules/sharp');
    }
  }
  return sharp;
}

test('TC-WEBP-01: --dry-run does not modify or create files in target directory', async (t) => {
  const sh = await initSharp();
  const tempSrc = await mkdtemp(join(tmpdir(), 'webp-src-'));
  const tempOut = await mkdtemp(join(tmpdir(), 'webp-out-'));
  t.after(async () => {
    await rm(tempSrc, { recursive: true, force: true });
    await rm(tempOut, { recursive: true, force: true });
  });

  // Create mock PNG file
  const imgBuf = await sh({
    create: { width: 100, height: 100, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } }
  }).png().toBuffer();
  await writeFile(join(tempSrc, 'test1.png'), imgBuf);

  const report = await convertWebpBatch({
    inDir: tempSrc,
    outDir: tempOut,
    dryRun: true
  });

  assert.equal(report.summary.totalFilesScanned, 1);
  assert.equal(report.summary.totalConverted, 1);

  // Check target directory is completely empty
  const outFiles = await readdir(tempOut);
  assert.equal(outFiles.length, 0, 'Target directory must have no files created in dry-run mode');
});

test('TC-WEBP-02: converts transparent PNG while preserving alpha channel', async (t) => {
  const sh = await initSharp();
  const tempSrc = await mkdtemp(join(tmpdir(), 'webp-src-'));
  const tempOut = await mkdtemp(join(tmpdir(), 'webp-out-'));
  t.after(async () => {
    await rm(tempSrc, { recursive: true, force: true });
    await rm(tempOut, { recursive: true, force: true });
  });

  // Create transparent PNG with alpha = 0.5
  const imgBuf = await sh({
    create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 128, b: 255, alpha: 0.5 } }
  }).png().toBuffer();
  await writeFile(join(tempSrc, 'transparent.png'), imgBuf);

  const report = await convertWebpBatch({
    inDir: tempSrc,
    outDir: tempOut,
    dryRun: false
  });

  assert.equal(report.items.length, 1);
  const outItem = report.items[0];
  assert.equal(outItem.status, 'success');

  // Verify the converted WebP has alpha channel intact
  const convertedBuf = await readFile(outItem.outputPath);
  const convertedMeta = await sh(convertedBuf).metadata();

  assert.equal(convertedMeta.format, 'webp');
  assert.equal(convertedMeta.hasAlpha, true, 'Converted WebP must retain alpha channel');
  assert.equal(convertedMeta.width, 64);
  assert.equal(convertedMeta.height, 64);
});

test('TC-WEBP-03: automatically resizes images exceeding max-size preserving aspect ratio', async (t) => {
  const sh = await initSharp();
  const tempSrc = await mkdtemp(join(tmpdir(), 'webp-src-'));
  const tempOut = await mkdtemp(join(tmpdir(), 'webp-out-'));
  t.after(async () => {
    await rm(tempSrc, { recursive: true, force: true });
    await rm(tempOut, { recursive: true, force: true });
  });

  // Create a 2000x1000 image (aspect ratio 2:1)
  const imgBuf = await sh({
    create: { width: 2000, height: 1000, channels: 3, background: '#336699' }
  }).png().toBuffer();
  await writeFile(join(tempSrc, 'large_banner.png'), imgBuf);

  const report = await convertWebpBatch({
    inDir: tempSrc,
    outDir: tempOut,
    maxSize: 500,
    dryRun: false
  });

  assert.equal(report.items.length, 1);
  const item = report.items[0];
  assert.equal(item.originalDimensions.width, 2000);
  assert.equal(item.originalDimensions.height, 1000);
  assert.equal(item.targetDimensions.width, 500);
  assert.equal(item.targetDimensions.height, 250);

  const convertedBuf = await readFile(item.outputPath);
  const meta = await sh(convertedBuf).metadata();
  assert.equal(meta.width, 500);
  assert.equal(meta.height, 250);
});

test('TC-WEBP-04: detects image exceeding budget-kb and records NORMALIZE_ASSET_OVER_BUDGET finding', async (t) => {
  const sh = await initSharp();
  const tempSrc = await mkdtemp(join(tmpdir(), 'webp-src-'));
  const tempOut = await mkdtemp(join(tmpdir(), 'webp-out-'));
  t.after(async () => {
    await rm(tempSrc, { recursive: true, force: true });
    await rm(tempOut, { recursive: true, force: true });
  });

  // Create a complex noise/multi-color image that produces non-trivial size
  // and set a very low budget of 1 KB
  const rawPixels = Buffer.alloc(300 * 300 * 3);
  for (let i = 0; i < rawPixels.length; i++) {
    rawPixels[i] = (i * 37) % 256;
  }
  const imgBuf = await sh(rawPixels, { raw: { width: 300, height: 300, channels: 3 } }).png().toBuffer();
  await writeFile(join(tempSrc, 'noisy.png'), imgBuf);

  const report = await convertWebpBatch({
    inDir: tempSrc,
    outDir: tempOut,
    budgetKb: 1, // 1 KB budget
    dryRun: false
  });

  assert.equal(report.summary.overBudgetCount, 1);
  assert.equal(report.items[0].budgetCompliant, false);

  const overBudgetFinding = report.findings.find((f) => f.code === 'NORMALIZE_ASSET_OVER_BUDGET');
  assert.ok(overBudgetFinding, 'Must emit NORMALIZE_ASSET_OVER_BUDGET finding');
  assert.equal(overBudgetFinding.severity, 'error');

  // Verify webp-conversion-report.json exists on disk
  const reportPath = join(tempOut, 'webp-conversion-report.json');
  const savedReport = JSON.parse(await readFile(reportPath, 'utf-8'));
  assert.equal(savedReport.summary.overBudgetCount, 1);
  assert.equal(savedReport.items[0].budgetCompliant, false);
});

test('TC-WEBP-CLI: CLI wrapper works with argument flags', async (t) => {
  const sh = await initSharp();
  const tempSrc = await mkdtemp(join(tmpdir(), 'webp-cli-src-'));
  const tempOut = await mkdtemp(join(tmpdir(), 'webp-cli-out-'));
  t.after(async () => {
    await rm(tempSrc, { recursive: true, force: true });
    await rm(tempOut, { recursive: true, force: true });
  });

  const imgBuf = await sh({
    create: { width: 50, height: 50, channels: 3, background: '#00ff00' }
  }).png().toBuffer();
  await writeFile(join(tempSrc, 'cli_test.png'), imgBuf);

  const cliPath = fileURLToPath(new URL('../studio/tools/convert-webp.mjs', import.meta.url));
  const { stdout, stderr } = await execFileAsync(process.execPath, [
    cliPath,
    '--in', tempSrc,
    '--out', tempOut,
    '--max-size', '100',
    '--quality', '80',
    '--budget-kb', '512'
  ]);

  assert.match(stdout, /\[convert-webp\] Scanned: 1, Converted: 1/);
  const reportContent = JSON.parse(await readFile(join(tempOut, 'webp-conversion-report.json'), 'utf-8'));
  assert.equal(reportContent.summary.totalConverted, 1);
});
