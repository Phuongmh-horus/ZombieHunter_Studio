import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { templateProjectRoot } from '../src/project-context.mjs';

test('browser smoke runs StudioCore shell checks from the derived studio cwd', async () => {
  const packageJson = JSON.parse(await readFile(resolve(templateProjectRoot, 'package.json'), 'utf8'));

  assert.equal(
    packageJson.scripts['smoke:browser'],
    'cd studio && node tools/studio_shell_test.mjs ../../Output/TemplateProject.html'
  );
});
