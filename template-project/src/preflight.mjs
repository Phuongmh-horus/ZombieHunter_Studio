import { access, stat, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { inspectAssetMetadata, sha256 } from './asset-pipeline.mjs';

export const DEFAULT_BUDGET = Object.freeze({
  // Only the final playable build is gated (5 MB, decimal); sub-budgets are no longer binding.
  maxTotalPlayableBytes: 5000000, // 5 MB
  warnTotalPlayableBytes: 4500000, // 4.5 MB
  maxAssetPackBytes: 5000000, // 5 MB, not binding on its own
  maxSingleAssetBytes: 5000000, // 5 MB, not binding on its own
  allowedTransports: ['file', 'logical', 'embedded', 'url', 'archive-entry']
});

async function findAssetFile(assetId, searchDirs) {
  for (const dir of searchDirs) {
    if (!dir) continue;
    const candidate = resolve(dir, assetId);
    try {
      await access(candidate);
      return candidate;
    } catch {
      // not found in this directory, continue
    }
  }
  return null;
}

/**
 * Preflight analysis of assets declared in AssetManifest:
 * verifies file existence, enforces single-asset and aggregate budgets,
 * and attaches hashes and findings.
 */
export async function evaluateAssetPreflight({
  assetManifest,
  budget: userBudget = {},
  projectRoot = process.cwd(),
  dataDir = null
} = {}) {
  const budget = { ...DEFAULT_BUDGET, ...userBudget };
  const allowedTransports = new Set(budget.allowedTransports || DEFAULT_BUDGET.allowedTransports);
  const searchDirs = [
    dataDir,
    join(projectRoot, 'studio/data'),
    join(projectRoot, 'data'),
    projectRoot
  ];

  const findings = [];
  const assetStats = [];
  let totalAssetBytes = 0;

  for (const asset of assetManifest.assets || []) {
    if (!allowedTransports.has(asset.transport)) {
      findings.push({
        severity: 'error',
        code: 'ASSET_TRANSPORT_DISALLOWED',
        message: `Asset '${asset.id}' specifies disallowed transport '${asset.transport}'.`
      });
      continue;
    }

    if (asset.transport === 'logical') {
      assetStats.push({
        id: asset.id,
        transport: 'logical',
        size: 0,
        sha256: null
      });
      continue;
    }

    if (asset.transport === 'file') {
      const realPath = await findAssetFile(asset.id, searchDirs);
      if (!realPath) {
        findings.push({
          severity: 'error',
          code: 'ASSET_MISSING',
          message: `Required asset file '${asset.id}' not found in data directories or project root.`
        });
        continue;
      }

      const meta = await inspectAssetMetadata(realPath);
      totalAssetBytes += meta.size;
      assetStats.push({
        id: asset.id,
        transport: 'file',
        size: meta.size,
        sha256: meta.sha256,
        isImage: meta.isImage,
        width: meta.width,
        height: meta.height
      });

      // Update asset manifest sha256 if not present
      if (!asset.sha256) {
        asset.sha256 = meta.sha256;
      }

      // Check single asset budget
      if (meta.size > budget.maxSingleAssetBytes) {
        findings.push({
          severity: 'error',
          code: 'ASSET_SIZE_LIMIT',
          message: `Asset '${asset.id}' is ${meta.size} bytes, exceeding single asset budget of ${budget.maxSingleAssetBytes} bytes.`
        });
      } else if (meta.size > budget.maxSingleAssetBytes * 0.8) {
        findings.push({
          severity: 'warning',
          code: 'ASSET_NEAR_SIZE_LIMIT',
          message: `Asset '${asset.id}' is ${meta.size} bytes, within 20% of single asset budget.`
        });
      }
    }
  }

  // Check aggregate asset pack budget
  if (totalAssetBytes > budget.maxAssetPackBytes) {
    findings.push({
      severity: 'error',
      code: 'ASSET_PACK_SIZE_LIMIT',
      message: `Total asset pack size ${totalAssetBytes} bytes exceeds budget limit of ${budget.maxAssetPackBytes} bytes.`
    });
  }

  const hasBlocking = findings.some((f) => ['blocker', 'error'].includes(f.severity));

  return {
    ok: !hasBlocking,
    totalAssetBytes,
    assetCount: (assetManifest.assets || []).length,
    assetStats,
    findings
  };
}

/**
 * Preflight analysis of the final playable HTML bundle against configured budgets.
 */
export function evaluatePlayablePreflight(playableBytes, userBudget = {}) {
  const budget = { ...DEFAULT_BUDGET, ...userBudget };
  const findings = [];
  const warnThreshold = budget.warnTotalPlayableBytes ?? (budget.maxTotalPlayableBytes * 0.8);

  if (playableBytes > budget.maxTotalPlayableBytes) {
    findings.push({
      severity: 'error',
      code: 'BUDGET_EXCEEDED',
      message: `Playable HTML size ${playableBytes} bytes exceeds total budget of ${budget.maxTotalPlayableBytes} bytes.`
    });
  } else if (playableBytes > warnThreshold) {
    findings.push({
      severity: 'warning',
      code: 'BUDGET_NEAR_LIMIT',
      message: `Playable HTML size ${playableBytes} bytes is near total budget limit (${budget.maxTotalPlayableBytes} bytes, warning threshold ${warnThreshold} bytes).`
    });
  }

  const hasBlocking = findings.some((f) => ['blocker', 'error'].includes(f.severity));

  return {
    ok: !hasBlocking,
    measuredBytes: playableBytes,
    limitBytes: budget.maxTotalPlayableBytes,
    warnBytes: warnThreshold,
    findings
  };
}
