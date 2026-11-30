import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configureStudioIdentity } from '../../studio/tools/studio-identity.mjs';
const templateProjectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function initializeProject({ projectRoot = templateProjectRoot, id, name, flat } = {}) {
  projectRoot = path.resolve(projectRoot);
  return configureStudioIdentity(path.join(projectRoot, 'studio'), {
    id, name, flat, projectConfigPath: path.join(projectRoot, 'project.config.json'),
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (key) => { const i = args.indexOf('--' + key); return i < 0 ? undefined : args[i + 1]; };
  try {
    const result = initializeProject({ projectRoot: value('project'), id: value('id'), name: value('name'), flat: value('flat') });
    console.log(JSON.stringify(result, null, 2));
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
