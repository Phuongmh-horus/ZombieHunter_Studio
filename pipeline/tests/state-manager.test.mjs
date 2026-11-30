import test from 'node:test';
import assert from 'node:assert';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';

import { ManifestLoader } from '../src/manifest-loader.mjs';
import { StateManager } from '../src/state-manager.mjs';

test('StateManager handles run persistence and artifact writing', async (t) => {
  // Create a temporary directory for tests
  const testDir = await mkdtemp(join(tmpdir(), 'pipeline-test-'));

  try {
    const testsRoot = dirname(fileURLToPath(import.meta.url));
    const manifestPath = resolve(testsRoot, '../../workflow/turn-gated-conduit.stage-manifest.json');
    const manifest = await ManifestLoader.load(manifestPath);
    const stateManager = new StateManager(testDir, manifest);

    const runId = 'test-run-001';

    // 1. Init Run State
    const initialState = await stateManager.initRun(runId);
    assert.strictEqual(initialState.runId, runId);
    assert.strictEqual(initialState.status, 'planned');
    assert.strictEqual(initialState.stageHistory[0].status, 'pending');

    const statePath = stateManager.getRunStatePath(runId);
    assert.ok(existsSync(statePath), 'Run state JSON should exist on disk');

    // 2. Update Stage State
    await stateManager.updateStageState(runId, 0, { status: 'completed', attempts: 1 });
    const loadedState = await stateManager.initRun(runId);
    assert.strictEqual(loadedState.stageHistory[0].status, 'completed');
    assert.strictEqual(loadedState.stageHistory[0].attempts, 1);

    // 3. Artifact Writing
    const intakeStage = ManifestLoader.getStageByKey(manifest, 'intake');
    const artifactData = { source: 'test-source', valid: true };

    const writtenPath = await stateManager.writeArtifact(runId, intakeStage, 'intake-manifest', 0, artifactData);

    assert.ok(existsSync(writtenPath), 'Artifact should be written to disk');
    assert.ok(writtenPath.includes('00-intake'), 'Path should resolve the hardcoded pathTemplate properly');
    assert.ok(writtenPath.includes('attempts'), 'Path should include attempt structure');

    // Cleanup is handled in finally block
  } finally {
    // Cleanup test dir
    await rm(testDir, { recursive: true, force: true });
  }
});

test('StateManager rejects traversal run identifiers and append-only collisions', async () => {
  const testDir = await mkdtemp(join(tmpdir(), 'pipeline-state-safety-test-'));
  try {
    const testsRoot = dirname(fileURLToPath(import.meta.url));
    const manifestPath = resolve(testsRoot, '../../workflow/turn-gated-conduit.stage-manifest.json');
    const manifest = await ManifestLoader.load(manifestPath);
    const stateManager = new StateManager(testDir, manifest);
    const intakeStage = ManifestLoader.getStageByKey(manifest, 'intake');

    await assert.rejects(() => stateManager.initRun('../../../escaped'), /runId/i);
    await stateManager.writeArtifact('safe-run', intakeStage, 'intake-manifest', 0, { marker: 'first' });
    await assert.rejects(
      () => stateManager.writeArtifact('safe-run', intakeStage, 'intake-manifest', 0, { marker: 'second' }),
      /already exists/i
    );
  } finally {
    await rm(testDir, { recursive: true, force: true });
  }
});
