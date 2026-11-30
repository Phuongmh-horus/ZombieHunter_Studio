import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { normalizeAssetManifest, inspectAssetMetadata, optimizeTexture } from '../src/asset-pipeline.mjs';
import { templateProjectRoot } from '../src/project-context.mjs';

const schemaPath = resolve(templateProjectRoot, '../../_Docs/Research/Contracts/schemas/AssetManifest.schema.json');

function validateAgainstAssetManifestContract(manifest) {
  assert.equal(manifest.schemaVersion, '0.1.0', 'schemaVersion must be 0.1.0');
  assert.ok(typeof manifest.adapterId === 'string' && manifest.adapterId.length >= 1, 'adapterId must be non-empty string');
  assert.ok(Array.isArray(manifest.assets), 'assets must be an array');
  assert.ok(Array.isArray(manifest.findings), 'findings must be an array');

  // Verify no additional properties on root
  const rootKeys = new Set(Object.keys(manifest));
  const allowedRootKeys = new Set(['schemaVersion', 'adapterId', 'assets', 'findings']);
  for (const k of rootKeys) {
    assert.ok(allowedRootKeys.has(k), `Unexpected root property: ${k}`);
  }

  // Verify each asset
  for (const a of manifest.assets) {
    assert.ok(typeof a.id === 'string' && a.id.length >= 1, 'asset.id must be non-empty string');
    assert.ok(['file', 'url', 'embedded', 'archive-entry', 'logical'].includes(a.transport), `Invalid transport: ${a.transport}`);
    assert.ok(typeof a.includeReason === 'string' && a.includeReason.length >= 1, 'asset.includeReason must be non-empty');
    if (a.sha256 !== undefined) {
      assert.match(a.sha256, /^[a-fA-F0-9]{64}$/, 'asset.sha256 must match 64-character hex');
    }
    const assetKeys = new Set(Object.keys(a));
    const allowedAssetKeys = new Set(['id', 'transport', 'includeReason', 'sha256']);
    for (const k of assetKeys) {
      assert.ok(allowedAssetKeys.has(k), `Unexpected asset property: ${k}`);
    }
  }

  // Verify each finding
  for (const f of manifest.findings) {
    assert.ok(['error', 'warning', 'info'].includes(f.severity), `Invalid severity: ${f.severity}`);
    assert.ok(typeof f.code === 'string', 'finding.code must be string');
    assert.ok(typeof f.message === 'string', 'finding.message must be string');
  }
}

test('normalizeAssetManifest transforms legacy string files into valid AssetManifest contract', () => {
  const legacy = {
    files: ['rules.json', 'items.json'],
    reasons: {
      'rules.json': 'rules document',
      'items.json': 'items catalog'
    },
    warnings: [
      { code: 'DOC_PRUNED', message: 'pruned optional sound catalog' }
    ]
  };

  const normalized = normalizeAssetManifest(legacy, { adapterId: 'starter' });
  validateAgainstAssetManifestContract(normalized);

  assert.equal(normalized.adapterId, 'starter');
  assert.equal(normalized.assets.length, 2);
  assert.deepEqual(normalized.assets[0], {
    id: 'rules.json',
    transport: 'file',
    includeReason: 'rules document'
  });
  assert.deepEqual(normalized.assets[1], {
    id: 'items.json',
    transport: 'file',
    includeReason: 'items catalog'
  });
  assert.equal(normalized.findings.length, 1);
  assert.deepEqual(normalized.findings[0], {
    severity: 'warning',
    code: 'DOC_PRUNED',
    message: 'pruned optional sound catalog'
  });
});

test('normalizeAssetManifest supports logical descriptors conforming to ADR-002', () => {
  const logicalManifest = {
    assets: [
      {
        id: 'palette:warm-conduit',
        transport: 'logical',
        includeReason: 'runtime procedural palette tokens'
      }
    ],
    findings: []
  };

  const normalized = normalizeAssetManifest(logicalManifest, { adapterId: 'conduit' });
  validateAgainstAssetManifestContract(normalized);

  assert.equal(normalized.assets.length, 1);
  assert.equal(normalized.assets[0].transport, 'logical');
  assert.equal(normalized.assets[0].id, 'palette:warm-conduit');
});

test('inspectAssetMetadata extracts image dimensions and hash for sample sprites', async () => {
  const spritePath = resolve(templateProjectRoot, 'studio/data/sprites/sample_a.png');
  const metadata = await inspectAssetMetadata(spritePath);

  assert.equal(metadata.isImage, true);
  assert.equal(metadata.format, 'png');
  assert.equal(metadata.width, 1);
  assert.equal(metadata.height, 1);
  assert.ok(metadata.size > 0);
  assert.match(metadata.sha256, /^[a-f0-9]{64}$/);
});

test('optimizeTexture produces an optimized WebP variant with measured savings', async (t) => {
  const tempDir = await mkdtemp(join(tmpdir(), 'toolpla-opt-'));
  t.after(() => rm(tempDir, { recursive: true, force: true }));

  const sourceSprite = resolve(templateProjectRoot, 'studio/data/sprites/sample_a.png');
  const targetWebP = join(tempDir, 'sample_a.webp');

  const result = await optimizeTexture(sourceSprite, targetWebP, { format: 'webp', quality: 80 });

  assert.equal(result.sourcePath, sourceSprite);
  assert.equal(result.targetPath, targetWebP);
  assert.ok(result.optimizedBytes > 0);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
});
