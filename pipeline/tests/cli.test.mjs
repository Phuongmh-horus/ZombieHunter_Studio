import test from 'node:test';
import assert from 'node:assert';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCli } from '../src/cli.mjs';

const testDir = resolve(fileURLToPath(new URL('.', import.meta.url)));
const templateProjectDir = resolve(testDir, '../../template-project');

test('Pipeline CLI returns 0 on --help', async () => {
  const result = await runCli(['--help']);
  assert.strictEqual(result.exitCode, 0);
});

test('Pipeline CLI returns 1 on invalid project or missing target', async () => {
  const result = await runCli(['--project', resolve(testDir, 'nonexistent-project-xyz')]);
  assert.strictEqual(result.exitCode, 1);
});

test('Pipeline CLI executes project pipeline and returns deliverables', async () => {
  const runId = `cli-test-${Date.now()}`;
  const result = await runCli([
    '--project', templateProjectDir,
    '--run-id', runId
  ]);

  assert.strictEqual(result.exitCode, 0);
  assert.strictEqual(result.result.status, 'candidate');
  assert.ok(result.result.deliverables.editor);
  assert.ok(result.result.deliverables.playable);
  assert.match(result.result.deliverables.editor.sha256, /^[a-f0-9]{64}$/);
  assert.match(result.result.deliverables.playable.sha256, /^[a-f0-9]{64}$/);
});
