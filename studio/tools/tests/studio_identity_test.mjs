import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateStudioIdentity, loadStudioIdentity, configureStudioIdentity } from '../studio-identity.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const base = { identityVersion: 1, kind: 'template', id: 'template-project', name: 'Template Project', flat: 'templateproject', pascal: 'TemplateProject' };
const product = { ...base, kind: 'product', id: 'fair-shot', flat: 'fair_shot', name: 'Fair Shot', pascal: 'FairShot' };
const fixture = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-identity-'));
  const studio = path.join(dir, 'studio');
  fs.mkdirSync(path.join(studio, 'src'), { recursive: true });
  fs.writeFileSync(path.join(studio, 'studio.config.json'), JSON.stringify(base));
  fs.writeFileSync(path.join(studio, 'package.json'), JSON.stringify({ name: 'template-project', untouched: true }));
  fs.writeFileSync(path.join(studio, 'src', 'prefs.js'), "const KEY = 'templateproject.role.v1';");
  fs.writeFileSync(path.join(dir, 'project.config.json'), JSON.stringify({ projectKind: 'template', projectId: 'template-project-v1', untouched: 42 }));
  return { dir, studio };
};
const code = (wanted) => (e) => e.code === wanted;

test('Core and Template reserve their own identities; products use independent namespaces', () => {
  validateStudioIdentity(base);
  validateStudioIdentity({ ...base, kind: 'core', id: 'studio-core', flat: 'studiocore' });
  validateStudioIdentity(product, { projectKind: 'product', projectId: 'fair-shot' });
  for (const id of ['template-project', 'studio-core']) assert.throws(() => validateStudioIdentity({ ...product, id }), code('STUDIO_IDENTITY_RESERVED'));
  for (const flat of ['templateproject', 'studiocore']) assert.throws(() => validateStudioIdentity({ ...product, flat }), code('STUDIO_IDENTITY_RESERVED'));
});
test('missing contract version/kind and unsafe IDs or storage keys fail closed', () => {
  for (const patch of [{ identityVersion: undefined }, { kind: undefined }, { id: 'Fair Shot' }, { id: 'fair--shot' }, { id: 'fair-shot\n' }, { flat: 'fair_shot\n' }, { flat: '../shared' }, { name: '' }])
    assert.throws(() => validateStudioIdentity({ ...product, ...patch }), code('STUDIO_IDENTITY_INVALID'));
});
test('outer pipeline identity must agree; changing only projectId cannot retain the template namespace', () => {
  assert.throws(() => validateStudioIdentity(base, { projectKind: 'product', projectId: 'fair-shot' }), code('STUDIO_IDENTITY_MISMATCH'));
  assert.throws(() => validateStudioIdentity(base, { projectKind: 'template', projectId: 'fair-shot' }), code('STUDIO_IDENTITY_MISMATCH'));
  assert.throws(() => validateStudioIdentity(product, { projectKind: 'product', projectId: 'other-game' }), code('STUDIO_IDENTITY_MISMATCH'));
  assert.throws(() => validateStudioIdentity(product, { projectId: 'fair-shot' }), code('STUDIO_IDENTITY_MISMATCH'));
});
test('initialization updates the authoritative config, pipeline projection and branded preference keys', () => {
  const { dir, studio } = fixture();
  configureStudioIdentity(studio, { id: 'fair-shot', name: 'Fair Shot', projectConfigPath: path.join(dir, 'project.config.json') });
  const config = loadStudioIdentity(studio);
  assert.equal(config.kind, 'product'); assert.equal(config.id, 'fair-shot'); assert.equal(config.flat, 'fair_shot');
  const project = JSON.parse(fs.readFileSync(path.join(dir, 'project.config.json')));
  assert.equal(project.projectId, 'fair-shot'); assert.equal(project.projectKind, 'product'); assert.equal(project.untouched, 42);
  assert.match(fs.readFileSync(path.join(studio, 'src', 'prefs.js'), 'utf8'), /fair_shot\.role\.v1/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(studio, 'package.json'))), { name: 'fair-shot', untouched: true });
});
test('display-name changes keep identity; accidental product identity changes fail without writes', () => {
  const { studio } = fixture();
  configureStudioIdentity(studio, { id: 'fair-shot', name: 'Fair Shot' });
  configureStudioIdentity(studio, { id: 'fair-shot', name: 'Renamed display' });
  const file = path.join(studio, 'studio.config.json'), before = fs.readFileSync(file, 'utf8');
  assert.equal(JSON.parse(before).flat, 'fair_shot');
  assert.throws(() => configureStudioIdentity(studio, { id: 'other-game', name: 'Other' }), code('STUDIO_IDENTITY_IMMUTABLE'));
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});
test('reserved ID rejection does not modify configs or preference keys', () => {
  const { studio } = fixture();
  const file = path.join(studio, 'studio.config.json'), before = fs.readFileSync(file, 'utf8');
  assert.throws(() => configureStudioIdentity(studio, { id: 'template-project', name: 'Wrong' }), code('STUDIO_IDENTITY_RESERVED'));
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});
test('generator defaults to a product and preserves the generic contract validator', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-generator-')), source = path.join(dir, 'core'), out = path.join(dir, 'game');
  fs.mkdirSync(path.join(source, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(source, 'studio.config.json'), JSON.stringify({ ...base, kind: 'core', id: 'studio-core', flat: 'studiocore' }));
  for (const file of ['new_game.mjs', 'studio-identity.mjs']) fs.copyFileSync(path.join(root, 'tools', file), path.join(source, 'tools', file));
  const denied = spawnSync(process.execPath, [path.join(source, 'tools/new_game.mjs'), 'template-project', 'Wrong', '--out', out], { encoding: 'utf8' });
  assert.notEqual(denied.status, 0); assert.equal(fs.existsSync(out), false);
  const result = spawnSync(process.execPath, [path.join(source, 'tools/new_game.mjs'), 'fair-shot', 'Fair Shot', '--out', out], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(loadStudioIdentity(out).flat, 'fair_shot');
  assert.equal(fs.readFileSync(path.join(out, 'tools/studio-identity.mjs'), 'utf8'), fs.readFileSync(path.join(root, 'tools/studio-identity.mjs'), 'utf8'));
});
