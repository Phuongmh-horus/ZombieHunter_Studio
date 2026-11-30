import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { evaluateAssetPreflight, evaluatePlayablePreflight } from '../src/preflight.mjs';
import { templateProjectRoot } from '../src/project-context.mjs';

const dataDir = resolve(templateProjectRoot, 'studio/data');

test('evaluateAssetPreflight passes for valid starter assets within default budget', async () => {
  const assetManifest = {
    schemaVersion: '0.1.0',
    adapterId: 'starter',
    assets: [
      { id: 'rules.json', transport: 'file', includeReason: 'starter rules' },
      { id: 'items.json', transport: 'file', includeReason: 'starter items' }
    ],
    findings: []
  };

  const result = await evaluateAssetPreflight({
    assetManifest,
    projectRoot: templateProjectRoot,
    dataDir
  });

  assert.equal(result.ok, true);
  assert.equal(result.findings.length, 0);
  assert.equal(result.assetCount, 2);
  assert.ok(result.totalAssetBytes > 0);
  assert.match(assetManifest.assets[0].sha256, /^[a-f0-9]{64}$/);
});

test('evaluateAssetPreflight detects missing asset file and reports ASSET_MISSING finding', async () => {
  const assetManifest = {
    schemaVersion: '0.1.0',
    adapterId: 'starter',
    assets: [
      { id: 'missing_texture_xyz.png', transport: 'file', includeReason: 'vital texture' }
    ],
    findings: []
  };

  const result = await evaluateAssetPreflight({
    assetManifest,
    projectRoot: templateProjectRoot,
    dataDir
  });

  assert.equal(result.ok, false);
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].code, 'ASSET_MISSING');
  assert.equal(result.findings[0].severity, 'error');
});

test('evaluateAssetPreflight rejects single asset exceeding maxSingleAssetBytes', async () => {
  const assetManifest = {
    schemaVersion: '0.1.0',
    adapterId: 'starter',
    assets: [
      { id: 'rules.json', transport: 'file', includeReason: 'starter rules' }
    ],
    findings: []
  };

  // rules.json is ~82 bytes; limit to 20 bytes to trigger size limit error
  const result = await evaluateAssetPreflight({
    assetManifest,
    budget: { maxSingleAssetBytes: 20 },
    projectRoot: templateProjectRoot,
    dataDir
  });

  assert.equal(result.ok, false);
  const sizeFinding = result.findings.find((f) => f.code === 'ASSET_SIZE_LIMIT');
  assert.ok(sizeFinding);
  assert.equal(sizeFinding.severity, 'error');
});

test('evaluateAssetPreflight rejects aggregate asset pack exceeding maxAssetPackBytes', async () => {
  const assetManifest = {
    schemaVersion: '0.1.0',
    adapterId: 'starter',
    assets: [
      { id: 'rules.json', transport: 'file', includeReason: 'starter rules' },
      { id: 'items.json', transport: 'file', includeReason: 'starter items' }
    ],
    findings: []
  };

  // Combined size is ~160 bytes; limit to 50 bytes to trigger aggregate error
  const result = await evaluateAssetPreflight({
    assetManifest,
    budget: { maxAssetPackBytes: 50 },
    projectRoot: templateProjectRoot,
    dataDir
  });

  assert.equal(result.ok, false);
  const packFinding = result.findings.find((f) => f.code === 'ASSET_PACK_SIZE_LIMIT');
  assert.ok(packFinding);
  assert.equal(packFinding.severity, 'error');
});

test('evaluateAssetPreflight passes for logical descriptors without disk dependencies', async () => {
  const assetManifest = {
    schemaVersion: '0.1.0',
    adapterId: 'turn-gated-conduit',
    assets: [
      { id: 'palette:runtime-colors', transport: 'logical', includeReason: 'palette definition' }
    ],
    findings: []
  };

  const result = await evaluateAssetPreflight({
    assetManifest,
    projectRoot: templateProjectRoot,
    dataDir
  });

  assert.equal(result.ok, true);
  assert.equal(result.findings.length, 0);
  assert.equal(result.totalAssetBytes, 0);
});

test('evaluatePlayablePreflight enforces budget thresholds for exported bundles', () => {
  const budget = {
    maxTotalPlayableBytes: 2000000,
    warnTotalPlayableBytes: 1500000
  };

  // 1. Within budget
  const okResult = evaluatePlayablePreflight(500000, budget);
  assert.equal(okResult.ok, true);
  assert.equal(okResult.findings.length, 0);

  // 2. Near limit (warning)
  const warnResult = evaluatePlayablePreflight(1600000, budget);
  assert.equal(warnResult.ok, true);
  assert.equal(warnResult.findings.length, 1);
  assert.equal(warnResult.findings[0].code, 'BUDGET_NEAR_LIMIT');
  assert.equal(warnResult.findings[0].severity, 'warning');

  // 3. Exceeded limit (error)
  const errorResult = evaluatePlayablePreflight(2500000, budget);
  assert.equal(errorResult.ok, false);
  assert.equal(errorResult.findings.length, 1);
  assert.equal(errorResult.findings[0].code, 'BUDGET_EXCEEDED');
  assert.equal(errorResult.findings[0].severity, 'error');
});
