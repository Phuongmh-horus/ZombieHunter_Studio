import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildStudioEditor, exportStudioPlayable } from '../src/studio-core-api.mjs';

test('outer TemplateProject builds the inherited StudioCore editor', async (t) => {
  const outputRoot = await mkdtemp(join(tmpdir(), 'template-project-editor-'));
  t.after(() => rm(outputRoot, { recursive: true, force: true }));
  const outputPath = join(outputRoot, 'TemplateProject.html');

  const result = await buildStudioEditor({ outputPath });
  const html = await readFile(outputPath, 'utf8');

  assert.equal(result.path, outputPath);
  assert.equal(result.bytes, Buffer.byteLength(html));
  assert.match(html, /Template Project/);
  assert.match(html, /<!doctype html>/i);
});

test('outer TemplateProject exports a real generic-network playable', async (t) => {
  const outputRoot = await mkdtemp(join(tmpdir(), 'template-project-export-'));
  t.after(() => rm(outputRoot, { recursive: true, force: true }));

  const result = await exportStudioPlayable({ outputDir: outputRoot });
  const html = await readFile(result.path, 'utf8');

  assert.equal(result.network, 'generic');
  assert.equal(result.bytes, Buffer.byteLength(html));
  assert.match(html, /<!doctype html>/i);
  assert.ok(html.length > 100_000, 'export should contain the real bundled runtime');
});
