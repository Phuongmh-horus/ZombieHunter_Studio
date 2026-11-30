import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runTemplateProjectPipeline } from '../src/pipeline/run-template-project.mjs';
import { sha256, templateProjectRoot } from '../src/project-context.mjs';

test('TemplateProject validates, builds, and exports through real Pipeline v1 handlers', async (t) => {
  const outputRoot = await mkdtemp(join(tmpdir(), 'toolpla-v1-3-success-'));
  t.after(() => rm(outputRoot, { recursive: true, force: true }));

  const result = await runTemplateProjectPipeline({ outputRoot, runId: 'v1-3-contract-test' });

  assert.equal(result.status, 'candidate');
  assert.equal(result.stageHistory[7].status, 'completed');
  assert.equal(result.stageHistory[8].status, 'completed');
  assert.equal(result.stageHistory[9].status, 'completed');
  const evidence = JSON.parse(await readFile(join(outputRoot, 'runs/v1-3-contract-test/evidence-manifest.json'), 'utf8'));
  assert.equal(evidence.acceptanceStatus, 'not-tested');
  const identitySource = evidence.sources.find((s) => s.path === 'studio/studio.config.json');
  assert.equal(identitySource?.sha256, sha256(await readFile(join(templateProjectRoot, 'studio/studio.config.json'), 'utf8')));
  assert.deepEqual(evidence.commands.map(({ exitCode }) => exitCode), [0]);
  assert.match(evidence.knownGaps.join(' '), /network acceptance/i);
  assert.equal(result.stageHistory[8].artifacts[0].artifactId, 'studio-editor-html');
  assert.deepEqual(result.stageHistory[9].artifacts.map(({ artifactId }) => artifactId), ['playable-html', 'export-job']);

  assert.ok(result.deliverables?.editor);
  assert.ok(result.deliverables?.playable);
  assert.ok(result.deliverables?.assetManifest);
  assert.ok(evidence.artifacts.length >= 3);
  const editorArtifact = evidence.artifacts.find((a) => a.kind === 'bundle');
  const playableArtifact = evidence.artifacts.find((a) => a.kind === 'network-package');
  const assetArtifact = evidence.artifacts.find((a) => a.kind === 'data-pack');
  assert.ok(editorArtifact);
  assert.ok(playableArtifact);
  assert.ok(assetArtifact);
  assert.equal(editorArtifact.path, '../Output/TemplateProject.html');
  assert.equal(playableArtifact.path, 'build/export/TemplateProject.html');
  assert.equal(assetArtifact.path, 'build/asset-manifest.json');
  assert.match(editorArtifact.sha256, /^[a-f0-9]{64}$/);
  assert.match(playableArtifact.sha256, /^[a-f0-9]{64}$/);
  assert.match(assetArtifact.sha256, /^[a-f0-9]{64}$/);
});

test('invalid opaque payload fails closed and records Pipeline ValidationFindings', async (t) => {
  const outputRoot = await mkdtemp(join(tmpdir(), 'toolpla-v1-3-failure-'));
  t.after(() => rm(outputRoot, { recursive: true, force: true }));

  await assert.rejects(
    runTemplateProjectPipeline({ outputRoot, runId: 'v1-3-invalid', payload: {} }),
    /STARTER_NO_GRID/
  );

  const state = JSON.parse(await readFile(join(outputRoot, 'runs/v1-3-invalid/run-state.json'), 'utf8'));
  const evidence = JSON.parse(await readFile(join(outputRoot, 'runs/v1-3-invalid/evidence-manifest.json'), 'utf8'));
  assert.equal(state.status, 'failed');
  assert.equal(state.stageHistory[7].findings.length, 3);
  assert.equal(evidence.validationFindingIds.length, 3);
  assert.deepEqual(evidence.commands.map(({ exitCode }) => exitCode), [1]);
});

test('asset preflight missing asset fails closed and emits structured finding', async (t) => {
  const outputRoot = await mkdtemp(join(tmpdir(), 'toolpla-v1-3-missing-asset-'));
  t.after(() => rm(outputRoot, { recursive: true, force: true }));

  const missingAssetPackage = {
    compileLevel: (payload) => payload,
    createSim: () => ({ step() {} }),
    createRenderer: () => null,
    assetManifest: async () => ({ files: ['missing-texture-file.png'] }),
    validateLevel: () => ({ ok: true, errors: [], warnings: [] })
  };

  await assert.rejects(
    runTemplateProjectPipeline({
      outputRoot,
      runId: 'v1-3-missing-asset',
      gamePackage: missingAssetPackage
    }),
    /STARTER_ASSET_MISSING/
  );

  const state = JSON.parse(await readFile(join(outputRoot, 'runs/v1-3-missing-asset/run-state.json'), 'utf8'));
  const evidence = JSON.parse(await readFile(join(outputRoot, 'runs/v1-3-missing-asset/evidence-manifest.json'), 'utf8'));
  assert.equal(state.status, 'failed');
  assert.equal(state.stageHistory[7].findings.length, 3);
  assert.equal(state.stageHistory[7].error, 'STARTER_ASSET_MISSING');
  const findingContent = JSON.parse(await readFile(state.stageHistory[7].findings[0].path, 'utf8'));
  assert.equal(findingContent.message, 'STARTER_ASSET_MISSING');
  assert.equal(evidence.validationFindingIds.length, 3);
  assert.deepEqual(evidence.commands.map(({ exitCode }) => exitCode), [1]);
});
