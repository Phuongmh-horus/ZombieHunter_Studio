import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { templateProjectRoot } from '../src/project-context.mjs';
import { validateStudioIdentity } from '../studio/tools/studio-identity.mjs';

const studioRoot = resolve(templateProjectRoot, 'studio');
const studioCoreSourceRoot = [
  resolve(templateProjectRoot, '../OtherProject/StudioCore_source'),
  resolve(templateProjectRoot, '../../../OtherProject/StudioCore_source')
].find((p) => existsSync(p)) ?? resolve(templateProjectRoot, '../../../OtherProject/StudioCore_source');

test('TemplateProject contains a real StudioCore-derived source tree', async () => {
  const config = JSON.parse(await readFile(resolve(studioRoot, 'studio.config.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(resolve(studioRoot, 'package.json'), 'utf8'));
  const requiredCoreFiles = [
    'src/app/main.jsx',
    'src/app/core/editor.js',
    'src/app/viewport/core.js',
    'src/shared/game-adapter.mjs',
    'src/playable/entry.js',
    'src/export/exporter.js',
    'build/build.mjs',
    'build/export-cli.mjs'
  ];

  const project = JSON.parse(await readFile(resolve(templateProjectRoot, 'project.config.json'), 'utf8'));
  validateStudioIdentity(config, project);
  if (config.kind === 'template') {
    assert.equal(config.id, 'template-project');
    assert.equal(config.name, 'Template Project');
    assert.equal(pkg.name, 'template-project');
  } else {
    assert.equal(config.kind, 'product');
    assert.equal(pkg.name, config.id);
  }
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['esbuild', 'fflate', 'meshoptimizer', 'playwright-core', 'preact', 'sharp', 'three']);
  for (const relativePath of requiredCoreFiles) {
    assert.equal((await stat(resolve(studioRoot, relativePath))).isFile(), true, relativePath);
  }
});

test('derived product keeps StudioCore implementation files byte-identical', async () => {
  const sharedCoreFiles = [
    'src/app/core/editor.js',
    'src/app/viewport/core.js',
    'src/shared/game-adapter.mjs',
    'src/playable/entry.js',
    'src/export/exporter.js',
    'build/export-cli.mjs',
    'build/runtime.mjs'
  ];

  for (const relativePath of sharedCoreFiles) {
    const source = await readFile(resolve(studioCoreSourceRoot, relativePath));
    const derived = await readFile(resolve(studioRoot, relativePath));
    assert.deepEqual(derived, source, relativePath);
  }
});

test('derived StudioCore keeps its real GameAdapter registration point and sample data', async () => {
  const registration = await readFile(resolve(studioRoot, 'src/game/index.js'), 'utf8');
  const level = JSON.parse(await readFile(resolve(studioRoot, 'data/levels/1.json'), 'utf8'));

  assert.match(registration, /registerGameAdapter\(starterAdapter\)/);
  assert.ok(level.Grid);
  assert.ok(Array.isArray(level.Items));
});
