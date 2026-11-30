import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pipelineSourceRoot = dirname(fileURLToPath(import.meta.url));
const workflowValidator = resolve(pipelineSourceRoot, '../../workflow/validate-stage-manifest.mjs');

function runWorkflowValidator(manifestPath) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [workflowValidator, manifestPath], { windowsHide: true });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('error', reject);
    child.on('close', (exitCode) => resolvePromise({ exitCode, output: output.trim() }));
  });
}

export class ManifestLoader {
  /**
   * Load and parse a workflow stage manifest file.
   * @param {string} manifestPath - Path to the JSON manifest.
   * @returns {Promise<Object>} The parsed manifest object.
   */
  static async load(manifestPath) {
    try {
      const absolutePath = resolve(process.cwd(), manifestPath);
      const validation = await runWorkflowValidator(absolutePath);
      if (validation.exitCode !== 0) {
        throw new Error(validation.output || 'workflow manifest validation failed');
      }
      const content = await readFile(absolutePath, 'utf8');
      const manifest = JSON.parse(content);

      // Basic structure validation
      if (manifest.schemaVersion !== '0.1.0') {
        throw new Error(`Unsupported schemaVersion: ${manifest.schemaVersion}`);
      }
      if (!Array.isArray(manifest.stages) || manifest.stages.length === 0) {
        throw new Error('Manifest is missing stages array');
      }

      return manifest;
    } catch (error) {
      throw new Error(`Failed to load manifest at ${manifestPath}: ${error.message}`);
    }
  }

  /**
   * Helper to retrieve a stage by its numeric ID.
   * @param {Object} manifest - The loaded manifest object.
   * @param {number} stageId - The ID of the stage to retrieve.
   * @returns {Object|undefined} The stage object, or undefined if not found.
   */
  static getStageById(manifest, stageId) {
    return manifest.stages.find(stage => stage.id === stageId);
  }

  /**
   * Helper to retrieve a stage by its string key.
   * @param {Object} manifest - The loaded manifest object.
   * @param {string} key - The key of the stage to retrieve (e.g. 'intake', 'analyze').
   * @returns {Object|undefined} The stage object, or undefined if not found.
   */
  static getStageByKey(manifest, key) {
    return manifest.stages.find(stage => stage.key === key);
  }
}
