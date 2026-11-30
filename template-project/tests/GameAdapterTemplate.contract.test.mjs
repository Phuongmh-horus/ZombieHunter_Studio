import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameAdapter, createRng } from '../studio/src/shared/GameAdapterTemplate.mjs';

const testDir = dirname(fileURLToPath(import.meta.url));
const templatePath = join(testDir, '..', 'studio', 'src', 'shared', 'GameAdapterTemplate.mjs');

test('TC-ADAPTER-01: GameAdapter class implements all 4 frozen required methods', () => {
  const adapter = new GameAdapter();
  assert.equal(typeof adapter.compileLevel, 'function', 'Must implement compileLevel');
  assert.equal(typeof adapter.createSim, 'function', 'Must implement createSim');
  assert.equal(typeof adapter.createRenderer, 'function', 'Must implement createRenderer');
  assert.equal(typeof adapter.assetManifest, 'function', 'Must implement assetManifest');
});

test('TC-ADAPTER-02: createSim is deterministic across identical seeds and events', () => {
  const adapter = new GameAdapter();
  const level = { id: 1, timeLimit: 20 };

  const rng1 = createRng(42);
  const sim1 = adapter.createSim(level, rng1);

  const rng2 = createRng(42);
  const sim2 = adapter.createSim(level, rng2);

  const eventSequence = [
    { type: 'TAP' },
    { type: 'TICK', dt: 2 },
    { type: 'INTERACT' },
    { type: 'TICK', dt: 1 }
  ];

  for (const event of eventSequence) {
    const res1 = sim1.step(event);
    const res2 = sim2.step(event);
    assert.deepEqual(res1, res2, `Step results must match for event ${JSON.stringify(event)}`);
  }

  assert.deepEqual(sim1.getState(), sim2.getState(), 'Final states must be identical');
});

test('TC-ADAPTER-03: compileLevel does not mutate input payload', () => {
  const adapter = new GameAdapter();
  const originalPayload = {
    id: 10,
    grid: [1, 2, 3],
    timeLimit: 45,
    metadata: { title: 'Test Level' }
  };
  const clonedPayload = JSON.parse(JSON.stringify(originalPayload));

  const compiled = adapter.compileLevel(originalPayload);

  // Payload must remain unmodified
  assert.deepEqual(originalPayload, clonedPayload, 'compileLevel must not mutate original payload');
  assert.equal(compiled.id, 10);
  assert.equal(compiled.timeLimit, 45);

  // Throws when input is missing
  assert.throws(() => adapter.compileLevel(null), /compileLevel requires rawLevelData/);
  assert.throws(() => adapter.compileLevel(undefined), /compileLevel requires rawLevelData/);
});

test('TC-ADAPTER-04: boundary tokens are balanced and properly formatted', async () => {
  const content = await readFile(templatePath, 'utf8');
  const startRegex = /\/\/\s*>>>\s*AI_EDITABLE_START:\s*([A-Za-z0-9_]+)/g;
  const endRegex = /\/\/\s*<<<\s*AI_EDITABLE_END:\s*([A-Za-z0-9_]+)/g;

  const starts = [];
  let match;
  while ((match = startRegex.exec(content)) !== null) {
    starts.push(match[1]);
  }

  const ends = [];
  while ((match = endRegex.exec(content)) !== null) {
    ends.push(match[1]);
  }

  assert.ok(starts.length > 0, 'Must have at least one AI editable boundary');
  assert.deepEqual(starts, ends, 'Every AI_EDITABLE_START must have a matching AI_EDITABLE_END in the exact same order');

  const expectedSections = [
    'IMPORTS_AND_CONSTANTS',
    'COMPILE_LEVEL_LOGIC',
    'CREATE_SIM_LOGIC',
    'CREATE_RENDERER_LOGIC',
    'ASSET_MANIFEST_LOGIC'
  ];
  assert.deepEqual(starts, expectedSections, 'Sections must match required template layout');
});
