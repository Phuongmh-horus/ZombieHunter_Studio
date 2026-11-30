import { createHash } from 'node:crypto';
import { stat, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);

let sharpModule = null;
try {
  sharpModule = require('../studio/node_modules/sharp');
} catch {
  // sharp may not be available in environments without native binaries
}

export function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

/**
 * Normalizes an arbitrary asset manifest into a frozen AssetManifest v0.1.0 contract document.
 * Adheres strictly to JSON Schema Draft 2020-12 (AssetManifest.schema.json).
 */
export function normalizeAssetManifest(rawManifest = {}, { adapterId = 'starter' } = {}) {
  const schemaVersion = '0.1.0';
  const resolvedAdapterId = String(rawManifest.adapterId || adapterId || 'unknown');

  const rawList = Array.isArray(rawManifest.assets)
    ? rawManifest.assets
    : Array.isArray(rawManifest.files)
      ? rawManifest.files
      : [];

  const reasons = rawManifest.reasons || {};
  const assets = [];

  for (const item of rawList) {
    if (typeof item === 'string') {
      const isLogical = item.startsWith('logical:') || item.startsWith('palette:');
      const transport = isLogical ? 'logical' : 'file';
      const assetObj = {
        id: item,
        transport,
        includeReason: reasons[item] || (isLogical ? 'runtime-logical-token' : 'required-game-asset')
      };
      assets.push(assetObj);
    } else if (item && typeof item === 'object') {
      const id = String(item.id || item.path || 'asset');
      const isLogical = id.startsWith('logical:') || id.startsWith('palette:') || item.transport === 'logical';
      const transport = item.transport || (isLogical ? 'logical' : 'file');
      const includeReason = item.includeReason || item.reason || reasons[id] || 'required-game-asset';
      const assetObj = {
        id,
        transport,
        includeReason
      };
      if (item.sha256 && /^[a-fA-F0-9]{64}$/.test(item.sha256)) {
        assetObj.sha256 = item.sha256;
      }
      assets.push(assetObj);
    }
  }

  // Deduplicate by ID
  const uniqueAssets = [];
  const seenIds = new Set();
  for (const asset of assets) {
    if (!seenIds.has(asset.id)) {
      seenIds.add(asset.id);
      uniqueAssets.push(asset);
    }
  }

  const rawFindings = Array.isArray(rawManifest.findings)
    ? rawManifest.findings
    : Array.isArray(rawManifest.warnings)
      ? rawManifest.warnings.map((w) => ({ severity: 'warning', code: w.code || 'ASSET_WARNING', message: w.message || String(w) }))
      : [];

  const findings = rawFindings.map((f) => ({
    severity: ['error', 'warning', 'info'].includes(f.severity) ? f.severity : 'warning',
    code: String(f.code || 'ASSET_FINDING'),
    message: String(f.message || f.why || 'Asset finding')
  }));

  return {
    schemaVersion,
    adapterId: resolvedAdapterId,
    assets: uniqueAssets,
    findings
  };
}

/**
 * Inspects a file's metadata and dimensions (if image).
 */
export async function inspectAssetMetadata(filePath) {
  const fileStat = await stat(filePath);
  const content = await readFile(filePath);
  const fileHash = sha256(content);

  const metadata = {
    path: filePath,
    size: fileStat.size,
    sha256: fileHash,
    isImage: false,
    format: null,
    width: null,
    height: null,
    channels: null
  };

  if (sharpModule) {
    try {
      const imageInfo = await sharpModule(content).metadata();
      metadata.isImage = true;
      metadata.format = imageInfo.format;
      metadata.width = imageInfo.width;
      metadata.height = imageInfo.height;
      metadata.channels = imageInfo.channels;
    } catch {
      // not an image or unsupported format, keep isImage false
    }
  }

  return metadata;
}

/**
 * Optimizes an asset (e.g. compress or convert texture/image).
 */
export async function optimizeTexture(sourcePath, targetPath, {
  format = 'webp',
  quality = 80,
  maxWidth = null,
  maxHeight = null
} = {}) {
  const originalBytes = (await stat(sourcePath)).size;
  await mkdir(dirname(targetPath), { recursive: true });

  if (sharpModule) {
    let pipeline = sharpModule(sourcePath);
    if (maxWidth || maxHeight) {
      pipeline = pipeline.resize(maxWidth, maxHeight, { fit: 'inside', withoutEnlargement: true });
    }
    if (format === 'webp') {
      pipeline = pipeline.webp({ quality });
    } else if (format === 'png') {
      pipeline = pipeline.png({ compressionLevel: 9 });
    }
    await pipeline.toFile(targetPath);
  } else {
    // Fallback: direct copy
    const content = await readFile(sourcePath);
    await writeFile(targetPath, content);
  }

  const optimizedContent = await readFile(targetPath);
  const optimizedBytes = optimizedContent.length;
  const hash = sha256(optimizedContent);

  return {
    sourcePath,
    targetPath,
    originalBytes,
    optimizedBytes,
    savingsBytes: Math.max(0, originalBytes - optimizedBytes),
    savingsPercent: originalBytes > 0 ? ((originalBytes - optimizedBytes) / originalBytes) * 100 : 0,
    sha256: hash
  };
}
