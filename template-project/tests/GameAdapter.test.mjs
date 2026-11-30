import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameAdapter } from '../src/GameAdapter.mjs';
import { sampleGamePackage } from '../src/sample-package/index.mjs';

const descriptor = {
  schemaVersion: '0.1.0',
  id: 'sample-opaque-game',
  version: '0.1.0',
  requiredCapabilities: ['compile', 'simulate', 'render', 'collect-assets'],
  optionalCapabilities: ['validate'],
  extensionNamespaces: ['sample-game']
};

test('GameAdapter exposes the frozen descriptor and StudioCore-compatible seam', async () => {
  const adapter = new GameAdapter({ descriptor, gamePackage: sampleGamePackage });
  const payload = { initialState: { score: 0 }, metadata: { id: 'sample' } };

  await adapter.initialize({ profileId: 'local-browser-smoke' });
  const compiled = adapter.compileLevel(payload);
  const sim = adapter.createSim(compiled, { seed: 7 });

  assert.deepEqual(adapter.describe(), descriptor);
  assert.equal(sim.step({ action: 'tap' }).processedInput.action, 'tap');
  assert.equal(typeof adapter.createRenderer({ mode: 'playable' }).dispose, 'function');
  assert.deepEqual(await adapter.assetManifest(compiled), {
    schemaVersion: '0.1.0', adapterId: descriptor.id, assets: [], findings: []
  });
});

test('GameAdapter keeps opaque payload validation inside the game package and normalizes findings', async () => {
  const adapter = new GameAdapter({ descriptor, gamePackage: sampleGamePackage });
  await adapter.initialize();

  const findings = await adapter.validate({}, { stage: 7, evidenceUri: 'data/game-payload.json' });

  assert.deepEqual(findings, [{
    schemaVersion: '0.1.0',
    id: 'VF-SAMPLE_GAME_INITIAL_STATE_REQUIRED',
    stage: 7,
    severity: 'error',
    code: 'SAMPLE_GAME_INITIAL_STATE_REQUIRED',
    message: 'Sample game payload requires initialState.',
    evidence: [{ kind: 'artifact', uri: 'data/game-payload.json' }],
    status: 'open'
  }]);
});

test('GameAdapter normalizes the native StudioCore validateLevel result', async () => {
  const nativePackage = {
    compileLevel: (payload) => payload,
    createSim: () => ({ step() {} }),
    createRenderer: () => null,
    assetManifest: async () => ({ files: [] }),
    validateLevel: () => ({ ok: false, errors: [{ code: 'NO_GRID', message: 'missing grid', path: 'Grid' }], warnings: [] })
  };
  const adapter = new GameAdapter({ descriptor: { ...descriptor, id: 'starter', extensionNamespaces: ['starter'] }, gamePackage: nativePackage });

  const findings = await adapter.validate({}, { stage: 7, evidenceUri: 'studio/data/levels/1.json' });

  assert.equal(findings[0].code, 'STARTER_NO_GRID');
  assert.equal(findings[0].severity, 'error');
  assert.equal(findings[0].evidence[0].uri, 'studio/data/levels/1.json');
});

test('a replacement package does not require changes to GameAdapter', async () => {
  const replacementPackage = {
    compileLevel: (payload) => ({ opaque: payload }),
    createSim: () => ({ step: (input) => ({ replacement: true, input }) }),
    createRenderer: () => ({ setLevel() {}, update() {}, dispose() {} }),
    assetManifest: async () => ({ schemaVersion: '0.1.0', adapterId: descriptor.id, assets: [], findings: [] })
  };
  const adapter = new GameAdapter({ descriptor, gamePackage: replacementPackage });

  await adapter.initialize();
  const result = adapter.createSim(adapter.compileLevel({ foreign: 42 }), { seed: 1 }).step({ action: 'go' });

  assert.equal(result.replacement, true);
  assert.equal(result.input.action, 'go');
});

test('GameAdapter rejects packages missing a required StudioCore method', () => {
  assert.throws(
    () => new GameAdapter({ descriptor, gamePackage: { compileLevel() {} } }),
    /createSim, createRenderer, assetManifest/
  );
});
