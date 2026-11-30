import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { convertWebpBatch } from '../scripts/convert-webp.mjs';
const cli = fileURLToPath(new URL('../scripts/convert-webp.mjs', import.meta.url));
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'normalize skill test '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const input = join(root, 'Input Images'); await mkdir(input);
  const image = await sharp({ create: { width: 200, height: 100, channels: 4, background: { r: 10, g: 80, b: 150, alpha: 0.5 } } }).png().toBuffer();
  await writeFile(join(input, 'alpha.png'), image);
  const out = join(root, 'Output Images');
  return { root, input, out, image, options: { inDir: input, outDir: out } };
}
function cliRun(f, extra = []) {
  return spawnSync(process.execPath, [cli, '--in', f.input, '--out', f.out, ...extra], { cwd: f.root, encoding: 'utf8' });
}
test('real WebP encode preserves alpha, ratio and originals; dry-run does not write', async t => {
  const f = await fixture(t);
  await convertWebpBatch({ ...f.options, maxSize: 80, dryRun: true });
  await assert.rejects(readdir(f.out), { code: 'ENOENT' });
  const r = await convertWebpBatch({ ...f.options, maxSize: 80 });
  const meta = await sharp(await readFile(r.items[0].outputPath)).metadata();
  assert.equal(meta.format, 'webp'); assert.equal(meta.hasAlpha, true);
  assert.equal(meta.width, 80); assert.equal(meta.height, 40);
  assert.deepEqual(await readFile(join(f.input, 'alpha.png')), f.image);
  assert.match(r.items[0].sourceSha256, /^[a-f0-9]{64}$/);
  assert.match(r.items[0].outputSha256, /^[a-f0-9]{64}$/);
});
test('CLI rejects misspelled flags and partial numbers', async t => {
  const f = await fixture(t);
  for (const flags of [['--quailty', '70'], ['--quality', '80junk'], ['--quality'], ['--quality', '80', '--quality', '90']]) {
    const r = cliRun(f, ['--dry-run', ...flags]); assert.equal(r.status, 1, JSON.stringify(flags));
  }
});
test('CLI dry-run prints full JSON report and accepts decimal budget with exit 2', async t => {
  const f = await fixture(t);
  const r = cliRun(f, ['--budget-kb', '0.001', '--dry-run']);
  assert.equal(r.status, 2, r.stderr);
  const report = JSON.parse(r.stdout);
  assert.equal(report.items.length, 1); assert.equal(report.summary.overBudgetCount, 1);
  await assert.rejects(readdir(f.out), { code: 'ENOENT' });
});
test('refuses stale report output, name collisions and destructive options', async t => {
  const f = await fixture(t);
  await mkdir(f.out); await writeFile(join(f.out, 'webp-conversion-report.json'), 'KEEP');
  await assert.rejects(convertWebpBatch(f.options), /empty|exist/i);
  assert.equal(await readFile(join(f.out, 'webp-conversion-report.json'), 'utf8'), 'KEEP');
  await assert.rejects(convertWebpBatch({ ...f.options, outDir: join(f.root, 'another'), deleteOriginal: true }), /preserv|delet/i);
  await writeFile(join(f.input, 'alpha.jpg'), f.image);
  await assert.rejects(convertWebpBatch({ ...f.options, outDir: join(f.root, 'collision') }), /collision/i);
});
test('resolves symlink paths before checking source/output overlap', async t => {
  const f = await fixture(t); const link = join(f.root, 'Alias');
  await symlink(f.input, link, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(convertWebpBatch({ ...f.options, outDir: join(link, 'nested') }), /overlap/i);
});
test('EXIF rotation is applied and actual output dimensions are reported', async t => {
  const f = await fixture(t);
  await writeFile(join(f.input, 'rotate.jpg'), await sharp({ create: { width: 120, height: 60, channels: 3, background: '#ff0000' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer());
  const r = await convertWebpBatch(f.options);
  const item = r.items.find(x => x.sourcePath.endsWith('rotate.jpg'));
  const meta = await sharp(await readFile(item.outputPath)).metadata();
  assert.equal(meta.width, 60); assert.equal(meta.height, 120);
  assert.deepEqual(item.targetDimensions, { width: 60, height: 120 });
});
test('empty or corrupt input fails and CLI help works without dependency setup', async t => {
  const f = await fixture(t); const empty = join(f.root, 'empty'); await mkdir(empty);
  await assert.rejects(convertWebpBatch({ ...f.options, inDir: empty }), /No PNG/);
  await writeFile(join(f.input, 'corrupt.png'), 'not an image');
  await assert.rejects(convertWebpBatch(f.options));
  const r = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /--max-size/);
});
