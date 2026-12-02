import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compare, BASELINE, DEVIATIONS } from '../core-baseline.mjs';

test('core baseline exists and is non-trivial', () => {
  const b = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  assert.ok(Object.keys(b.files).length > 50, 'baseline lists the core files');
});

test('every changed or removed core file has a written reason in core-deviations.json', () => {
  const r = compare();
  assert.deepEqual(r.unexplained, [], 'core files changed without a recorded deviation: ' + r.unexplained.join(', '));
});

test('deviation entries describe real changes (no stale entries)', () => {
  const r = compare();
  assert.deepEqual(r.stale, [], 'deviations for unchanged files: ' + r.stale.join(', '));
  if (fs.existsSync(DEVIATIONS)) for (const [f, why] of Object.entries(JSON.parse(fs.readFileSync(DEVIATIONS, 'utf8')))) assert.ok(String(why).trim().length >= 10, f + ' needs a real reason');
});
