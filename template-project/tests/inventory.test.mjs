import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalTextSha256, loadProjectContext, validateDeliveryInventory } from '../src/project-context.mjs';

test('text inventory hashes are invariant across LF and CRLF checkouts', () => {
  assert.equal(
    canonicalTextSha256('line one\nline two\n'),
    canonicalTextSha256('line one\r\nline two\r\n')
  );
});

test('versioned StudioCore and SKILL_ToolPLA inventory matches the pinned hashes', async () => {
  const context = await loadProjectContext();
  const inventory = await validateDeliveryInventory(context);

  assert.deepEqual(inventory.missing, []);
  assert.deepEqual(inventory.mismatched, []);
  assert.equal(inventory.checked.length, 11);
});
