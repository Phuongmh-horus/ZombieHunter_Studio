import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { sha256, templateProjectRoot } from './project-context.mjs';

export const studioRoot = resolve(templateProjectRoot, 'studio');

function runStudioNode(args) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(process.execPath, args, { cwd: studioRoot, env: process.env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (exitCode) => {
      if (exitCode === 0) resolveRun({ exitCode, stdout, stderr });
      else reject(new Error(`StudioCore command failed (${exitCode}): node ${args.join(' ')}\n${stderr || stdout}`));
    });
  });
}

async function describeArtifact(path, extra = {}) {
  const content = await readFile(path);
  return { path, bytes: content.byteLength, sha256: sha256(content), content, ...extra };
}

export async function buildStudioEditor({ outputPath = resolve(templateProjectRoot, '..', 'Output', 'TemplateProject.html') } = {}) {
  const absoluteOutput = resolve(outputPath);
  await mkdir(dirname(absoluteOutput), { recursive: true });
  const command = await runStudioNode(['build/build.mjs', '--out', absoluteOutput, '--quiet']);
  return describeArtifact(absoluteOutput, { kind: 'studio-editor', command });
}

export async function exportStudioPlayable({
  outputDir = resolve(templateProjectRoot, 'build', 'export'),
  levelPath = resolve(studioRoot, 'data', 'levels', '1.json'),
  network = 'generic',
  name = 'TemplateProject'
} = {}) {
  const absoluteOutputDir = resolve(outputDir);
  await mkdir(absoluteOutputDir, { recursive: true });
  const command = await runStudioNode([
    'build/export-cli.mjs', '--level', resolve(levelPath), '--network', network,
    '--out', absoluteOutputDir, '--name', name, '--quiet'
  ]);
  const outputPath = resolve(absoluteOutputDir, `${name}.html`);
  return describeArtifact(outputPath, { kind: 'network-playable', network, levelPath: resolve(levelPath), command });
}
