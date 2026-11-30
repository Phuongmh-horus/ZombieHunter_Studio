import { existsSync } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameAdapter } from './GameAdapter.mjs';
import { starterAdapter } from '../studio/src/game/index.js';
import { loadStudioIdentity } from '../studio/tools/studio-identity.mjs';

export const templateProjectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

export function canonicalTextSha256(content) {
  return sha256(String(content).replace(/\r\n/g, '\n'));
}

export async function loadProjectContext({ projectRoot = templateProjectRoot, payload: payloadOverride, gamePackage = starterAdapter } = {}) {
  const configPath = resolve(projectRoot, 'project.config.json');
  const configText = await readFile(configPath, 'utf8');
  const config = JSON.parse(configText);
  const studioConfigText = await readFile(resolve(projectRoot, 'studio/studio.config.json'), 'utf8');
  const studioIdentity = loadStudioIdentity(resolve(projectRoot, 'studio'), config);
  const payloadPath = resolve(projectRoot, config.payloadPath);
  const payloadText = payloadOverride === undefined
    ? await readFile(payloadPath, 'utf8')
    : JSON.stringify(payloadOverride);
  const payload = payloadOverride === undefined ? JSON.parse(payloadText) : payloadOverride;
  const adapter = new GameAdapter({ descriptor: config.adapter, gamePackage });

  return {
    projectRoot,
    config,
    configPath,
    configText,
    studioIdentity,
    studioConfigText,
    payload,
    payloadPath,
    payloadText,
    adapter
  };
}

export async function validateDeliveryInventory(context) {
  const inventory = JSON.parse(await readFile(resolve(context.projectRoot, 'template-project.inventory.json'), 'utf8'));
  const candidateRoots = [
    resolve(context.projectRoot, '..'),
    resolve(context.projectRoot, '../../..')
  ];
  const repositoryRoot = candidateRoots.find((r) => existsSync(resolve(r, 'OtherProject/StudioCore_source'))) || candidateRoots[1];
  const checks = [
    { id: 'studiocore-game-adapter', path: inventory.templateBaseline.seamFile, sha256: inventory.templateBaseline.seamSha256 },
    ...(inventory.templateBaseline.lineageFiles ?? []).map((file) => ({ id: `studiocore-lineage:${file.path}`, ...file })),
    ...inventory.companionSkills.map((skill) => ({ id: skill.id, path: skill.path, sha256: skill.sha256 }))
  ];
  const missing = [];
  const mismatched = [];
  for (const check of checks) {
    let file = resolve(repositoryRoot, check.path);
    if (!existsSync(file) && check.path.startsWith('OtherProject/SKILLs/SKILL_ToolPLA/')) {
      const altFile = resolve(repositoryRoot, check.path.replace('OtherProject/SKILLs/SKILL_ToolPLA/', 'skills/'));
      if (existsSync(altFile)) {
        file = altFile;
      }
    }
    try {
      await access(file);
      const actual = canonicalTextSha256(await readFile(file, 'utf8'));
      if (actual !== check.sha256) mismatched.push({ id: check.id, expected: check.sha256, actual });
    } catch {
      missing.push(check.path);
    }
  }
  return { checked: checks.map(({ id, path }) => ({ id, path })), missing, mismatched };
}
