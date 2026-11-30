import test from 'node:test';
import assert from 'node:assert';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { ManifestLoader } from '../src/manifest-loader.mjs';
import { StateManager } from '../src/state-manager.mjs';
import { PipelineRunner } from '../src/runner.mjs';

function createManifest({ requiredEvidenceKinds = ['artifact', 'command-log'] } = {}) {
  return {
    manifestId: 'pipeline-test',
    runPolicy: { authorizedOptionalStageIds: [] },
    stages: [{
      id: 0,
      key: 'validate',
      name: 'Validate',
      dependencies: [],
      outputs: [{
        artifactId: 'validation-report',
        artifactType: 'report',
        pathTemplate: 'runs/{runId}/stages/00-validate/attempts/{attempt}/artifacts/validation-report.json',
        consumers: []
      }],
      gate: { requiredEvidenceKinds },
      retry: { automaticAllowed: true, maxAutomaticAttempts: 3, findingCodePrefix: 'VALIDATE_' }
    }]
  };
}

async function withTempRun(callback) {
  const testDir = await mkdtemp(join(tmpdir(), 'pipeline-runner-test-'));
  try {
    await callback(testDir);
  } finally {
    await rm(testDir, { recursive: true, force: true });
  }
}

test('PipelineRunner rejects a successful handler that omits required artifacts', async () => {
  await withTempRun(async (testDir) => {
    const manifest = createManifest();
    const stateManager = new StateManager(testDir, manifest);
    const runner = new PipelineRunner(manifest, stateManager, {
      0: async () => ({ evidence: [{ kind: 'command-log', uri: 'logs/validate.log' }] })
    });

    await assert.rejects(() => runner.run('missing-artifact'), /required output/i);
    const state = await stateManager.initRun('missing-artifact');
    assert.strictEqual(state.status, 'failed');
    assert.strictEqual(state.stageHistory[0].status, 'failed');
    assert.strictEqual(state.stageHistory[0].findings.length, 3);
  });
});

test('PipelineRunner completes only after required output and evidence are recorded', async () => {
  await withTempRun(async (testDir) => {
    const manifest = createManifest();
    const stateManager = new StateManager(testDir, manifest);
    const runner = new PipelineRunner(manifest, stateManager, {
      0: async (stage, runId, attempt) => {
        await stateManager.writeArtifact(runId, stage, 'validation-report', attempt, { passed: true });
        return { evidence: [{ kind: 'command-log', uri: 'logs/validate.log' }] };
      }
    });

    const state = await runner.run('valid-output');
    assert.strictEqual(state.status, 'candidate');
    assert.strictEqual(state.stageHistory[0].status, 'completed');
    assert.deepStrictEqual(state.stageHistory[0].attemptHistory.map((entry) => entry.status), ['completed']);
  });
});

test('PipelineRunner preserves an interrupted attempt and resumes on the next attempt', async () => {
  await withTempRun(async (testDir) => {
    const manifest = createManifest({ requiredEvidenceKinds: ['artifact'] });
    const stateManager = new StateManager(testDir, manifest);
    const stage = manifest.stages[0];
    await stateManager.initRun('resume-safe');
    await stateManager.writeArtifact('resume-safe', stage, 'validation-report', 0, { marker: 'before-interruption' });
    await stateManager.updateStageState('resume-safe', 0, {
      status: 'in-progress',
      attempts: 1,
      attemptHistory: [{ attempt: 0, status: 'in-progress' }]
    });

    const runner = new PipelineRunner(manifest, stateManager, {
      0: async (currentStage, runId, attempt) => {
        assert.strictEqual(attempt, 1);
        await stateManager.writeArtifact(runId, currentStage, 'validation-report', attempt, { marker: 'after-resume' });
      }
    });
    const state = await runner.run('resume-safe');

    const firstAttempt = await readFile(stateManager.getArtifactPath('resume-safe', stage, 'validation-report', 0), 'utf8');
    assert.match(firstAttempt, /before-interruption/);
    assert.deepStrictEqual(state.stageHistory[0].attemptHistory.map((entry) => entry.status), ['interrupted', 'completed']);
  });
});

test('PipelineRunner records an exhausted failure as a structured finding', async () => {
  await withTempRun(async (testDir) => {
    const manifest = createManifest({ requiredEvidenceKinds: ['artifact'] });
    const stateManager = new StateManager(testDir, manifest);
    const runner = new PipelineRunner(manifest, stateManager, { 0: async () => { throw new Error('validation failed'); } });

    await assert.rejects(() => runner.run('failure-finding'), /after 3 attempts/i);
    const state = await stateManager.initRun('failure-finding');
    assert.strictEqual(state.status, 'failed');
    assert.strictEqual(state.currentStageId, 0);
    assert.strictEqual(state.stageHistory[0].findings.length, 3);
    assert.strictEqual(state.stageHistory[0].findings.at(-1).status, 'escalated');
    assert.deepStrictEqual(state.stageHistory[0].attemptHistory.map((entry) => entry.status), ['failed', 'failed', 'failed']);
  });
});

test('PipelineRunner requires caller-owned EvidenceManifest metadata for contract manifests', async () => {
  await withTempRun(async (testDir) => {
    const manifest = { ...createManifest({ requiredEvidenceKinds: ['artifact'] }), evidenceContracts: { manifest: 'EvidenceManifest', finding: 'ValidationFinding' } };
    const stateManager = new StateManager(testDir, manifest);
    const runner = new PipelineRunner(manifest, stateManager, { 0: async () => {} });

    await assert.rejects(() => runner.run('missing-evidence-metadata'), /EvidenceManifest metadata/i);
  });
});

test('PipelineRunner appends generated finding IDs to the caller-owned EvidenceManifest', async () => {
  await withTempRun(async (testDir) => {
    const manifest = { ...createManifest({ requiredEvidenceKinds: ['artifact'] }), evidenceContracts: { manifest: 'EvidenceManifest', finding: 'ValidationFinding' } };
    const stateManager = new StateManager(testDir, manifest);
    const runner = new PipelineRunner(manifest, stateManager, { 0: async () => { throw new Error('blocked'); } }, {
      evidenceManifest: {
        projectId: 'pipeline-test-project',
        profileId: 'local-candidate',
        sources: [{ path: 'input.json', sha256: '0'.repeat(64), classification: 'source' }]
      }
    });

    await assert.rejects(() => runner.run('evidence-finding'), /after 3 attempts/i);
    const evidenceManifest = JSON.parse(await readFile(stateManager.getEvidenceManifestPath('evidence-finding'), 'utf8'));
    assert.deepStrictEqual(evidenceManifest.validationFindingIds, [
      'VF-VALIDATE_ATTEMPT_0',
      'VF-VALIDATE_ATTEMPT_1',
      'VF-VALIDATE_ATTEMPT_2'
    ]);
  });
});

test('PipelineRunner completes the 12-stage candidate manifest with deterministic mock handlers', async () => {
  await withTempRun(async (testDir) => {
    const testsRoot = dirname(fileURLToPath(import.meta.url));
    const manifest = await ManifestLoader.load(resolve(testsRoot, '../../workflow/turn-gated-conduit.stage-manifest.json'));
    const stateManager = new StateManager(testDir, manifest);
    const handlers = Object.fromEntries(manifest.stages
      .filter((stage) => stage.id !== 10)
      .map((stage) => [stage.id, async (currentStage, runId, attempt) => {
        for (const output of currentStage.outputs) {
          await stateManager.writeArtifact(runId, currentStage, output.artifactId, attempt, { stage: currentStage.id, artifact: output.artifactId });
        }
        return {
          evidence: currentStage.gate.requiredEvidenceKinds
            .filter((kind) => kind !== 'artifact')
            .map((kind) => ({ kind, uri: `mock/${currentStage.key}/${kind}` }))
        };
      }]));
    const runner = new PipelineRunner(manifest, stateManager, handlers, {
      evidenceManifest: {
        projectId: 'turn-gated-conduit-mock',
        profileId: 'candidate-mock',
        sources: [{ path: 'mock-input', sha256: '0'.repeat(64), classification: 'source' }],
        knownGaps: ['Mock handlers provide no runtime, visual, browser, or network proof.']
      }
    });

    const state = await runner.run('deterministic-sample');
    assert.strictEqual(state.status, 'candidate');
    assert.strictEqual(state.stageHistory[10].status, 'skipped');
    assert.strictEqual(state.stageHistory[11].status, 'completed');
    assert.strictEqual(state.stageHistory[5].completionState, 'generated');
    assert.strictEqual(state.stageHistory[6].completionState, 'authored');
    assert.strictEqual(state.stageHistory[7].completionState, 'validated');
    assert.strictEqual(state.stageHistory[8].completionState, 'built');
    assert.strictEqual(state.stageHistory[9].completionState, 'packaged');
  });
});

test('PipelineRunner rejects premature network-verified completion state claim on earlier stages', async () => {
  await withTempRun(async (testDir) => {
    const manifest = {
      manifestId: 'illegal-state-test',
      runPolicy: { authorizedOptionalStageIds: [] },
      stages: [{
        id: 7,
        key: 'validate',
        name: 'Validate',
        dependencies: [],
        completionState: 'network-verified',
        outputs: [{
          artifactId: 'validation-report',
          artifactType: 'report',
          pathTemplate: 'runs/{runId}/stages/07-validate/attempts/{attempt}/artifacts/validation-report.json',
          consumers: []
        }],
        gate: { requiredEvidenceKinds: ['artifact'] },
        retry: { automaticAllowed: false, maxAutomaticAttempts: 0, findingCodePrefix: 'VALIDATE_' }
      }]
    };
    const stateManager = new StateManager(testDir, manifest);
    const runner = new PipelineRunner(manifest, stateManager, {
      7: async (currentStage, runId, attempt) => {
        await stateManager.writeArtifact(runId, currentStage, 'validation-report', attempt, { ok: true });
        return { evidence: [] };
      }
    });

    await assert.rejects(() => runner.run('illegal-network-verified-run'), /Only Stage 10 may set network-verified/);
  });
});

