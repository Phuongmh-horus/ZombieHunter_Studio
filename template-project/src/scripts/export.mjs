import { writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createExportJob } from '../build-api.mjs';
import { loadProjectContext, templateProjectRoot } from '../project-context.mjs';
import { exportStudioPlayable } from '../studio-core-api.mjs';

const context = await loadProjectContext();
const artifactPath = resolve(templateProjectRoot, context.config.outputs.playable);
const artifact = await exportStudioPlayable({ outputDir: dirname(artifactPath) });
const exportJob = createExportJob({
  source: artifact.content, artifactPath: context.config.outputs.playable,
  jobId: `${context.config.projectId}-export`, projectId: context.config.projectId,
  inputRevision: context.config.inputRevision, profileId: context.config.profileId
});
const outputPath = resolve(templateProjectRoot, context.config.outputs.exportJob);
await writeFile(outputPath, JSON.stringify(exportJob, null, 2), 'utf8');
console.log(`Export candidate: ${outputPath}`);
console.log(`artifact sha256: ${exportJob.artifact.sha256}`);
