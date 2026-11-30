import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadProjectContext, templateProjectRoot } from '../src/project-context.mjs';
import { initializeProject } from '../src/scripts/init-studio.mjs';

async function fixture() {
  const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'template-identity-'));
  for (const file of ['project.config.json', 'studio/studio.config.json', 'studio/package.json', 'studio/data/levels/1.json']) {
    await fs.mkdir(path.dirname(path.join(projectRoot, file)), { recursive: true });
    await fs.copyFile(path.join(templateProjectRoot, file), path.join(projectRoot, file));
  }
  const projectFile = path.join(projectRoot, 'project.config.json');
  const project = JSON.parse(await fs.readFile(projectFile, 'utf8'));
  await fs.writeFile(projectFile, JSON.stringify({ ...project, projectKind: 'template', projectId: 'template-project-v1' }));
  await fs.writeFile(path.join(projectRoot, 'studio/studio.config.json'), JSON.stringify({ identityVersion: 1, kind: 'template', id: 'template-project', flat: 'templateproject', name: 'Template Project', pascal: 'TemplateProject' }));
  const pkgFile = path.join(projectRoot, 'studio/package.json'), pkg = JSON.parse(await fs.readFile(pkgFile, 'utf8'));
  await fs.writeFile(pkgFile, JSON.stringify({ ...pkg, name: 'template-project' }));
  await fs.mkdir(path.join(projectRoot, 'studio/src'), { recursive: true });
  await fs.writeFile(path.join(projectRoot, 'studio/src/prefs.js'), "const key='templateproject.role.v1';");
  return projectRoot;
}
test('current identity agrees with pipeline metadata; the canonical template has an explicit exception', async () => {
  const c = await loadProjectContext();
  assert.equal(c.config.projectKind, c.studioIdentity.kind);
  assert.equal(c.config.projectId, c.studioIdentity.kind === 'template' ? 'template-project-v1' : c.studioIdentity.id);
  const sample = await loadProjectContext({ projectRoot: await fixture() });
  assert.equal(sample.config.projectKind, 'template'); assert.equal(sample.studioIdentity.kind, 'template');
  assert.equal(sample.studioIdentity.id, 'template-project');
});
test('changing only the pipeline projectId fails closed before payload processing', async () => {
  const projectRoot = await fixture(), file = path.join(projectRoot, 'project.config.json');
  const c = JSON.parse(await fs.readFile(file, 'utf8')); c.projectId = 'fair-shot'; c.payloadPath = 'does-not-exist.json';
  await fs.writeFile(file, JSON.stringify(c));
  await assert.rejects(loadProjectContext({ projectRoot }), (e) => e.code === 'STUDIO_IDENTITY_MISMATCH');
});
test('initializer assigns one product identity to storage and pipeline without changing payload', async () => {
  const projectRoot = await fixture(), file = path.join(projectRoot, 'studio/data/levels/1.json');
  const before = await fs.readFile(file, 'utf8');
  initializeProject({ projectRoot, id: 'fair-shot', name: 'Fair Shot' });
  const c = await loadProjectContext({ projectRoot });
  assert.equal(c.config.projectKind, 'product'); assert.equal(c.config.projectId, 'fair-shot');
  assert.equal(c.studioIdentity.id, 'fair-shot'); assert.equal(c.studioIdentity.flat, 'fair_shot');
  assert.equal(await fs.readFile(file, 'utf8'), before);
  assert.match(await fs.readFile(path.join(projectRoot, 'studio/src/prefs.js'), 'utf8'), /fair_shot\.role\.v1/);
  assert.throws(() => initializeProject({ projectRoot, id: 'other-game', name: 'Other' }), (e) => e.code === 'STUDIO_IDENTITY_IMMUTABLE');
});
test('generic validator and schema retain canonical Core rules after synchronization', async () => {
  for (const file of ['tools/studio-identity.mjs', 'docs/contracts/studio-identity.schema.json'])
    assert.deepEqual(await fs.readFile(path.join(templateProjectRoot, 'studio', file)), await fs.readFile(path.join(templateProjectRoot, '../OtherProject/StudioCore_source', file)));
});
test('the documented initializer CLI configures a clone without changing the canonical Template', async () => {
  const projectRoot = await fixture();
  const file = path.join(templateProjectRoot, 'studio/studio.config.json');
  const before = await fs.readFile(file, 'utf8');
  const r = spawnSync(process.execPath, [path.join(templateProjectRoot, 'src/scripts/init-studio.mjs'), '--project', projectRoot, '--id', 'cli-product', '--name', 'CLI Product'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = await loadProjectContext({ projectRoot });
  assert.equal(c.config.projectId, 'cli-product'); assert.equal(c.studioIdentity.flat, 'cli_product');
  assert.equal(await fs.readFile(file, 'utf8'), before);
});
