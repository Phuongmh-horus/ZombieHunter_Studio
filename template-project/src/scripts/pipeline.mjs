import { resolve } from 'node:path';
import { runTemplateProjectPipeline } from '../pipeline/run-template-project.mjs';
import { templateProjectRoot } from '../project-context.mjs';

const outputRoot = resolve(templateProjectRoot, 'build/pipeline-runs');
const runIdIndex = process.argv.indexOf('--run-id');
const runId = runIdIndex >= 0 ? process.argv[runIdIndex + 1] : 'template-project-v1-3';
if (!runId) throw new Error('--run-id requires a value');
const result = await runTemplateProjectPipeline({ outputRoot, runId });
console.log(`Pipeline candidate status: ${result.status}`);
console.log(`Run state: ${resolve(outputRoot, 'runs', runId, 'run-state.json')}`);
console.log(`Evidence manifest: ${resolve(outputRoot, 'runs', runId, 'evidence-manifest.json')}`);
if (result.deliverables?.assetManifest) {
  console.log(`Asset Manifest: ${result.deliverables.assetManifest.path} (${result.deliverables.assetManifest.sha256})`);
}
if (result.deliverables?.editor) {
  console.log(`Editor HTML: ${result.deliverables.editor.path} (${result.deliverables.editor.sha256})`);
}
if (result.deliverables?.playable) {
  console.log(`Playable HTML: ${result.deliverables.playable.path} (${result.deliverables.playable.sha256})`);
}

