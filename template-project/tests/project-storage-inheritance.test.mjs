import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { templateProjectRoot } from '../src/project-context.mjs';

test('project persistence is inherited unchanged and configured with a distinct product identity', async () => {
  const studio = resolve(templateProjectRoot, 'studio');
  const core = resolve(templateProjectRoot, '../OtherProject/StudioCore_source');
  assert.deepEqual(await readFile(resolve(studio, 'src/app/core/persist.js')),
    await readFile(resolve(core, 'src/app/core/persist.js')));
  const config = JSON.parse(await readFile(resolve(studio, 'studio.config.json'), 'utf8'));
  const sourceConfig = JSON.parse(await readFile(resolve(core, 'studio.config.json'), 'utf8'));
  assert.match(config.id, /^[a-z][a-z0-9-]*$/);
  assert.notEqual(config.id, sourceConfig.id);
});
