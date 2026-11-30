import test from 'node:test';
import assert from 'node:assert';
import { ManifestLoader, PipelineRunner, StateManager } from '../src/index.mjs';

test('package entry point exposes the Pipeline v1 public API', () => {
  assert.strictEqual(typeof ManifestLoader.load, 'function');
  assert.strictEqual(typeof PipelineRunner, 'function');
  assert.strictEqual(typeof StateManager, 'function');
});



