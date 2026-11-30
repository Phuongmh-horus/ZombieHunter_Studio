#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { ManifestLoader } from './manifest-loader.mjs';
import { PipelineRunner } from './runner.mjs';
import { StateManager } from './state-manager.mjs';

function parseArgs(args) {
  const options = {
    project: null,
    runId: null,
    outputRoot: null,
    manifest: null,
    authorizedStageIds: [],
    help: false
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--project') {
      options.project = args[++i];
    } else if (arg === '--run-id') {
      options.runId = args[++i];
    } else if (arg === '--output-root') {
      options.outputRoot = args[++i];
    } else if (arg === '--manifest') {
      options.manifest = args[++i];
    } else if (arg === '--authorise-stage') {
      options.authorizedStageIds.push(Number(args[++i]));
    }
  }

  return options;
}

function printUsage() {
  console.log(`ToolPLA Pipeline CLI v1

Usage:
  toolpla-pipeline [options]

Options:
  --project <dir>          Path to target project directory (default: current working directory)
  --run-id <id>            Pipeline run identifier (e.g. v1-review)
  --output-root <dir>      Output root directory for pipeline runs
  --manifest <file>        Stage manifest file (for direct pipeline execution)
  --authorise-stage <id>   Authorize optional stage ID (e.g. 10 for Network Proof)
  --help, -h               Show this help message
`);
}

export async function runCli(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);

  if (options.help) {
    printUsage();
    return { exitCode: 0 };
  }

  try {
    const candidateProject = options.project ? resolve(options.project) : process.cwd();
    const projectRunnerPath = resolve(candidateProject, 'src/pipeline/run-template-project.mjs');
    const projectConfigPath = resolve(candidateProject, 'project.config.json');

    if (existsSync(projectRunnerPath) || (options.project && existsSync(projectConfigPath))) {
      const runnerModulePath = existsSync(projectRunnerPath)
        ? projectRunnerPath
        : resolve(candidateProject, 'src/pipeline/run-template-project.mjs');

      if (!existsSync(runnerModulePath)) {
        throw new Error(`Project at ${candidateProject} is missing pipeline runner at ${runnerModulePath}`);
      }

      const { runTemplateProjectPipeline } = await import(pathToFileURL(runnerModulePath).href);
      const runId = options.runId || `pipeline-run-${Date.now()}`;
      const outputRoot = options.outputRoot ? resolve(options.outputRoot) : resolve(candidateProject, 'build/pipeline-runs');

      console.log(`[Pipeline CLI] Running pipeline for project: ${candidateProject}`);
      console.log(`[Pipeline CLI] Run ID: ${runId}`);
      console.log(`[Pipeline CLI] Output root: ${outputRoot}`);

      const result = await runTemplateProjectPipeline({
        projectRoot: candidateProject,
        outputRoot,
        runId
      });

      console.log(`[Pipeline CLI] Status: ${result.status}`);
      if (result.deliverables?.assetManifest) {
        console.log(`[Pipeline CLI] Asset Manifest: ${result.deliverables.assetManifest.path} (${result.deliverables.assetManifest.sha256})`);
      }
      if (result.deliverables?.editor) {
        console.log(`[Pipeline CLI] Editor HTML: ${result.deliverables.editor.path} (${result.deliverables.editor.sha256})`);
      }
      if (result.deliverables?.playable) {
        console.log(`[Pipeline CLI] Playable HTML: ${result.deliverables.playable.path} (${result.deliverables.playable.sha256})`);
      }
      console.log(`[Pipeline CLI] Run state: ${resolve(outputRoot, 'runs', runId, 'run-state.json')}`);

      return { exitCode: 0, result, runId, outputRoot };
    }

    if (options.manifest) {
      const manifestPath = resolve(options.manifest);
      console.log(`[Pipeline CLI] Loading manifest: ${manifestPath}`);
      const manifest = await ManifestLoader.load(manifestPath);
      const runId = options.runId || `manifest-run-${Date.now()}`;
      const outputRoot = options.outputRoot ? resolve(options.outputRoot) : resolve('build/pipeline-runs');
      const stateManager = new StateManager(outputRoot, manifest);
      const runner = new PipelineRunner(manifest, stateManager, {}, {
        authorizedStageIds: options.authorizedStageIds
      });
      const result = await runner.run(runId);
      console.log(`[Pipeline CLI] Status: ${result.status}`);
      return { exitCode: 0, result, runId, outputRoot };
    }

    console.error('Error: No pipeline project or manifest specified.');
    printUsage();
    return { exitCode: 1 };
  } catch (error) {
    console.error(`[Pipeline CLI Error]: ${error.message}`);
    return { exitCode: 1, error };
  }
}

const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? resolve(process.argv[1]) : null;

if (invokedFile && currentFile.toLowerCase() === invokedFile.toLowerCase()) {
  const { exitCode } = await runCli(process.argv.slice(2));
  process.exitCode = exitCode ?? 0;
}

