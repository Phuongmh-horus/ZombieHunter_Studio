import test from 'node:test';
import assert from 'node:assert/strict';
import { rm, mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { ManifestLoader } from '../src/manifest-loader.mjs';
import { StateManager } from '../src/state-manager.mjs';
import { PipelineRunner } from '../src/runner.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const manifestPath = resolve(root, '../../workflow/turn-gated-conduit.stage-manifest.json');

async function withTempRun(fn) {
  const dir = resolve(root, `../build/temp-runner-test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  await mkdir(dir, { recursive: true });
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('PipelineRunner handles transient retry and recovers on attempt 1 with realistic artifacts', async () => {
  await withTempRun(async (testDir) => {
    const manifest = await ManifestLoader.load(manifestPath);
    const stateManager = new StateManager(testDir, manifest);

    const stage7 = manifest.stages.find((s) => s.id === 7);
    let stage7Attempt = 0;
    const handlers = {
      7: async (currentStage, runId, attempt) => {
        if (stage7Attempt === 0) {
          stage7Attempt += 1;
          throw new Error('Transient validation error');
        }
        for (const output of currentStage.outputs) {
          await stateManager.writeArtifact(runId, currentStage, output.artifactId, attempt, {
            status: 'recovered',
            attempt
          });
        }
        return {
          evidence: currentStage.gate.requiredEvidenceKinds
            .filter((k) => k !== 'artifact')
            .map((k) => ({ kind: k, uri: `evidence/stage-7/${k}.json` }))
        };
      }
    };

    // Filter manifest to only Stage 7 (with no dependencies for focused test)
    const stage7OnlyManifest = {
      ...manifest,
      stages: [{ ...stage7, dependencies: [] }]
    };

    const runner = new PipelineRunner(stage7OnlyManifest, stateManager, handlers, {
      evidenceManifest: {
        projectId: 'transient-retry-test',
        profileId: 'candidate-retry',
        sources: [{ path: 'test-source', sha256: 'a'.repeat(64), classification: 'source' }]
      }
    });

    const runId = 'transient-retry-run';
    const state = await runner.run(runId);

    assert.strictEqual(state.status, 'candidate');
    assert.strictEqual(state.stageHistory[7].status, 'completed');
    assert.strictEqual(state.stageHistory[7].attempts, 2);
    assert.deepStrictEqual(
      state.stageHistory[7].attemptHistory.map((a) => a.status),
      ['failed', 'completed']
    );

    // Check evidence manifest contains finding for attempt 0 failure
    const evidenceManifest = JSON.parse(await readFile(stateManager.getEvidenceManifestPath(runId), 'utf8'));
    assert.ok(evidenceManifest.validationFindingIds.length >= 1);
  });
});

test('PipelineRunner rejects runs when authorization for optional network proof is omitted', async () => {
  await withTempRun(async (testDir) => {
    const manifest = await ManifestLoader.load(manifestPath);
    const stateManager = new StateManager(testDir, manifest);

    // Handler configured for stage 10, but runner options do NOT authorize stage 10
    const handlers = Object.fromEntries(
      manifest.stages.map((stage) => [stage.id, async (currentStage, runId, attempt) => {
        for (const output of currentStage.outputs) {
          await stateManager.writeArtifact(runId, currentStage, output.artifactId, attempt, { stage: currentStage.id });
        }
        return {
          evidence: currentStage.gate.requiredEvidenceKinds
            .filter((k) => k !== 'artifact')
            .map((k) => ({ kind: k, uri: `mock/${currentStage.key}/${k}` }))
        };
      }])
    );

    const runner = new PipelineRunner(manifest, stateManager, handlers, {
      authorizedStageIds: [], // Stage 10 unauthorized
      evidenceManifest: {
        projectId: 'unauthorized-network-proof-test',
        profileId: 'candidate-safe',
        sources: [{ path: 'test-src', sha256: 'b'.repeat(64), classification: 'source' }]
      }
    });

    const runId = 'unauthorized-network-run';
    const state = await runner.run(runId);

    // Stage 10 must be skipped, not executed
    assert.strictEqual(state.stageHistory[10].status, 'skipped');
    assert.strictEqual(state.stageHistory[10].reason, 'not-authorized');
  });
});
