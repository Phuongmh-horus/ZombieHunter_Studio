import test from 'node:test';
import assert from 'node:assert';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { ManifestLoader } from '../src/manifest-loader.mjs';

test('ManifestLoader loads and parses the turn-gated-conduit stage manifest', async (t) => {
  const testsRoot = dirname(fileURLToPath(import.meta.url));
  const manifestPath = resolve(testsRoot, '../../workflow/turn-gated-conduit.stage-manifest.json');

  const manifest = await ManifestLoader.load(manifestPath);

  assert.strictEqual(manifest.schemaVersion, '0.1.0', 'Schema version should match');
  assert.strictEqual(manifest.manifestId, 'turn-gated-conduit-v1-candidate', 'Manifest ID should match');
  assert.strictEqual(manifest.stages.length, 12, 'Should have exactly 12 stages');

  const intakeStage = ManifestLoader.getStageByKey(manifest, 'intake');
  assert.ok(intakeStage, 'Should find the intake stage by key');
  assert.strictEqual(intakeStage.id, 0, 'Intake stage ID should be 0');

  const networkProofStage = ManifestLoader.getStageById(manifest, 10);
  assert.ok(networkProofStage, 'Should find network proof stage by ID');
  assert.strictEqual(networkProofStage.key, 'network-proof', 'Stage 10 key should be network-proof');
});

test('ManifestLoader rejects a manifest that fails workflow semantics', async () => {
  const testsRoot = dirname(fileURLToPath(import.meta.url));
  const validManifestPath = resolve(testsRoot, '../../workflow/turn-gated-conduit.stage-manifest.json');
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'pipeline-invalid-manifest-test-'));
  try {
    const manifest = JSON.parse(await readFile(validManifestPath, 'utf8'));
    manifest.stages[11].gate.networkAcceptanceEffect = 'may-set-official-status';
    const invalidManifestPath = join(temporaryRoot, 'invalid-manifest.json');
    await writeFile(invalidManifestPath, JSON.stringify(manifest, null, 2));

    await assert.rejects(() => ManifestLoader.load(invalidManifestPath), /official network status authority/i);
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});
