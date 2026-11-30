import { PipelineRunner, StateManager } from '../../../pipeline/src/index.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createExportJob } from '../build-api.mjs';
import { evaluateAssetPreflight, evaluatePlayablePreflight } from '../preflight.mjs';
import { loadProjectContext, sha256, templateProjectRoot, validateDeliveryInventory } from '../project-context.mjs';
import { buildStudioEditor, exportStudioPlayable } from '../studio-core-api.mjs';
import { templateProjectManifest } from './template-project-manifest.mjs';

function evidenceMetadata(context) {
  return {
    projectId: context.config.projectId,
    profileId: context.config.profileId,
    sources: [
      { path: 'project.config.json', sha256: sha256(context.configText), classification: 'config' },
      { path: 'studio/studio.config.json', sha256: sha256(context.studioConfigText), classification: 'config' },
      { path: context.config.payloadPath, sha256: sha256(context.payloadText), classification: 'source' }
    ],
    tools: [{ name: 'node', version: process.version }],
    commands: [],
    acceptanceStatus: 'not-tested',
    knownGaps: [
      'Candidate integration is not foreign-shape proof.',
      'Local build and browser smoke are not official network acceptance.'
    ]
  };
}

async function recordRunArtifacts(stateManager, runId, deliverables) {
  const manifestPath = stateManager.getEvidenceManifestPath(runId);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.artifacts = Object.values(deliverables);
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
}

async function recordCommandEvidence(stateManager, runId, exitCode) {
  const manifestPath = stateManager.getEvidenceManifestPath(runId);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.commands.push({
    command: 'npm run pipeline',
    exitCode,
    logUri: stateManager.getRunStatePath(runId)
  });
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
}

function createHandlers(stateManager, context, projectRoot, deliverables = {}) {
  return {
    7: async (stage, runId, attempt) => {
      await context.adapter.initialize({ profileId: context.config.profileId });
      const inventory = await validateDeliveryInventory(context);
      const findings = await context.adapter.validate(context.payload, { stage: 7, evidenceUri: context.config.payloadPath });
      if (inventory.missing.length > 0 || inventory.mismatched.length > 0) {
        throw new Error(`DELIVERY_INVENTORY_MISMATCH: ${JSON.stringify({ missing: inventory.missing, mismatched: inventory.mismatched })}`);
      }

      const descriptor = context.adapter.describe();
      const namespace = descriptor.extensionNamespaces?.[0] ?? descriptor.id;
      const codePrefix = namespace.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

      // Slice 2: Asset Pipeline & Preflight
      const compiled = context.adapter.compileLevel(context.payload);
      const dataDir = resolve(projectRoot, 'studio/data');
      const assetManifest = await context.adapter.assetManifest(compiled, {}, { projectRoot, dataDir });
      const preflight = await evaluateAssetPreflight({
        assetManifest,
        budget: context.config.budget,
        projectRoot,
        dataDir
      });

      for (const pf of preflight.findings) {
        findings.push({
          schemaVersion: '0.1.0',
          id: `VF-${codePrefix}_${pf.code}`,
          stage: 7,
          severity: pf.severity,
          code: `${codePrefix}_${pf.code}`,
          message: pf.message,
          evidence: [{ kind: 'artifact', uri: context.config.outputs?.assetManifest || 'asset-manifest.json' }],
          status: 'open'
        });
      }

      const blocking = findings.filter((finding) => ['blocker', 'error'].includes(finding.severity));
      if (blocking.length > 0) throw new Error(blocking.map((finding) => finding.code).join(', '));

      const report = {
        status: 'candidate-pass',
        descriptor,
        inventory,
        findings,
        preflight: {
          assetCount: preflight.assetCount,
          totalAssetBytes: preflight.totalAssetBytes,
          assetStats: preflight.assetStats
        }
      };
      await stateManager.writeArtifact(runId, stage, 'validation-report', attempt, report);
      await stateManager.writeArtifact(runId, stage, 'asset-manifest', attempt, assetManifest);

      if (context.config.outputs?.validationReport) {
        const canonicalPath = resolve(projectRoot, context.config.outputs.validationReport);
        await mkdir(dirname(canonicalPath), { recursive: true });
        const reportJson = JSON.stringify(report, null, 2);
        await writeFile(canonicalPath, reportJson, 'utf8');
        deliverables.validationReport = {
          path: context.config.outputs.validationReport,
          sha256: sha256(reportJson),
          kind: 'report'
        };
      }

      if (context.config.outputs?.assetManifest) {
        const canonicalManifestPath = resolve(projectRoot, context.config.outputs.assetManifest);
        await mkdir(dirname(canonicalManifestPath), { recursive: true });
        const manifestJson = JSON.stringify(assetManifest, null, 2);
        await writeFile(canonicalManifestPath, manifestJson, 'utf8');
        deliverables.assetManifest = {
          path: context.config.outputs.assetManifest,
          sha256: sha256(manifestJson),
          kind: 'data-pack'
        };
      }
    },
    8: async (stage, runId, attempt) => {
      const outputPath = join(stateManager.getAttemptRoot(runId, stage, attempt), 'work', 'TemplateProject.html');
      const artifact = await buildStudioEditor({ outputPath });
      await stateManager.writeArtifact(runId, stage, 'studio-editor-html', attempt, artifact.content.toString('utf8'));
      if (context.config.outputs?.editor) {
        const canonicalPath = resolve(projectRoot, context.config.outputs.editor);
        await mkdir(dirname(canonicalPath), { recursive: true });
        await writeFile(canonicalPath, artifact.content);
        deliverables.editor = {
          path: context.config.outputs.editor,
          sha256: artifact.sha256,
          kind: 'bundle'
        };
      }
    },
    9: async (stage, runId, attempt) => {
      const outputDir = join(stateManager.getAttemptRoot(runId, stage, attempt), 'work');
      const artifact = await exportStudioPlayable({ outputDir });

      const descriptor = context.adapter.describe();
      const namespace = descriptor.extensionNamespaces?.[0] ?? descriptor.id;
      const codePrefix = namespace.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

      // Slice 2: Playable preflight budget check
      const playablePreflight = evaluatePlayablePreflight(artifact.content.length, context.config.budget);
      if (!playablePreflight.ok) {
        const blocking = playablePreflight.findings.filter((f) => ['blocker', 'error'].includes(f.severity));
        if (blocking.length > 0) {
          throw new Error(blocking.map((f) => `${codePrefix}_${f.code}`).join(', '));
        }
      }

      const exportJob = createExportJob({
        source: artifact.content,
        artifactPath: context.config.outputs.playable,
        jobId: `${context.config.projectId}-export`,
        projectId: context.config.projectId,
        inputRevision: context.config.inputRevision,
        profileId: context.config.profileId
      });
      await stateManager.writeArtifact(runId, stage, 'playable-html', attempt, artifact.content.toString('utf8'));
      await stateManager.writeArtifact(runId, stage, 'export-job', attempt, exportJob);
      if (context.config.outputs?.playable) {
        const canonicalPlayable = resolve(projectRoot, context.config.outputs.playable);
        await mkdir(dirname(canonicalPlayable), { recursive: true });
        await writeFile(canonicalPlayable, artifact.content);
        deliverables.playable = {
          path: context.config.outputs.playable,
          sha256: artifact.sha256,
          kind: 'network-package'
        };
      }
      if (context.config.outputs?.exportJob) {
        const canonicalJob = resolve(projectRoot, context.config.outputs.exportJob);
        await mkdir(dirname(canonicalJob), { recursive: true });
        const jobJson = JSON.stringify(exportJob, null, 2);
        await writeFile(canonicalJob, jobJson, 'utf8');
        deliverables.exportJob = {
          path: context.config.outputs.exportJob,
          sha256: sha256(jobJson),
          kind: 'report'
        };
      }
    }
  };
}

export async function runTemplateProjectPipeline({
  outputRoot,
  runId = 'template-project-v1-3',
  projectRoot = templateProjectRoot,
  payload,
  gamePackage
} = {}) {
  if (!outputRoot) throw new Error('outputRoot is required');
  const context = await loadProjectContext({ projectRoot, payload, gamePackage });
  const stateManager = new StateManager(outputRoot, templateProjectManifest);
  const deliverables = {};
  const runner = new PipelineRunner(
    templateProjectManifest,
    stateManager,
    createHandlers(stateManager, context, projectRoot, deliverables),
    { evidenceManifest: evidenceMetadata(context) }
  );
  try {
    const result = await runner.run(runId);
    await recordRunArtifacts(stateManager, runId, deliverables);
    await recordCommandEvidence(stateManager, runId, 0);
    return { ...result, deliverables };
  } catch (error) {
    await recordCommandEvidence(stateManager, runId, 1);
    throw error;
  }
}

