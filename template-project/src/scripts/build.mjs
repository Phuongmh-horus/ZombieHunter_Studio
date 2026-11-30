import { resolve } from 'node:path';
import { loadProjectContext, templateProjectRoot } from '../project-context.mjs';
import { buildStudioEditor } from '../studio-core-api.mjs';

const context = await loadProjectContext();
const outputPath = resolve(templateProjectRoot, context.config.outputs.editor);
const artifact = await buildStudioEditor({ outputPath });
console.log(`StudioCore editor build: ${artifact.path}`);
console.log(`sha256: ${artifact.sha256}`);
