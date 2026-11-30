import { createHash } from 'node:crypto';
import { readdir, readFile, stat, copyFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, basename, extname, dirname, relative } from 'node:path';

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

const CATEGORY_MAP = {
  // Sprites & Textures
  '.png': 'sprites',
  '.jpg': 'sprites',
  '.jpeg': 'sprites',
  '.tga': 'sprites',
  '.psd': 'sprites',
  // 3D Models
  '.fbx': 'models',
  '.obj': 'models',
  '.gltf': 'models',
  '.glb': 'models',
  '.dae': 'models',
  '.blend': 'models',
  // Audio
  '.mp3': 'audio',
  '.wav': 'audio',
  '.ogg': 'audio',
  '.aif': 'audio',
  '.aiff': 'audio'
};

const TEXT_ASSET_EXTS = new Set([
  '.unity',
  '.prefab',
  '.mat',
  '.asset',
  '.controller',
  '.overridecontroller',
  '.anim'
]);

const DYNAMIC_PATTERNS = [
  { regex: /Resources\.Load/g, name: 'Resources.Load' },
  { regex: /Addressables\.LoadAsset/g, name: 'Addressables.LoadAsset' },
  { regex: /AssetBundle\.Load/g, name: 'AssetBundle.Load' }
];

/**
 * Scans a Unity project Assets directory for all .meta files.
 * Builds a mapping of GUID -> { assetPath, exists, isDirectory }
 */
export async function buildGuidRegistry(assetsDir) {
  const registry = new Map();

  async function walk(dir) {
    let entries = [];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.meta')) {
        try {
          const metaContent = await readFile(fullPath, 'utf-8');
          const guidMatch = metaContent.match(/guid:\s*([0-9a-fA-F]{32})/);
          if (guidMatch) {
            const guid = guidMatch[1].toLowerCase();
            const assetPath = fullPath.slice(0, -5); // strip .meta
            let exists = false;
            let isDir = false;
            try {
              const fileStat = await stat(assetPath);
              exists = true;
              isDir = fileStat.isDirectory();
            } catch {
              exists = false;
            }
            registry.set(guid, {
              guid,
              metaPath: fullPath,
              assetPath,
              exists,
              isDirectory: isDir
            });
          }
        } catch {
          // Ignore unreadable .meta
        }
      }
    }
  }

  await walk(assetsDir);
  return registry;
}

/**
 * Scans C# source code files for dynamic asset loading patterns.
 */
export async function scanDynamicCodeReferences(assetsDir) {
  const findings = [];

  async function walk(dir) {
    let entries = [];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.cs')) {
        try {
          const content = await readFile(fullPath, 'utf-8');
          const lines = content.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            for (const pattern of DYNAMIC_PATTERNS) {
              if (pattern.regex.test(line)) {
                findings.push({
                  file: relative(assetsDir, fullPath).replace(/\\/g, '/'),
                  line: i + 1,
                  pattern: pattern.name,
                  snippet: line.trim()
                });
              }
            }
          }
        } catch {
          // Ignore unreadable .cs files
        }
      }
    }
  }

  await walk(assetsDir);
  return findings;
}

/**
 * Parses all GUID references inside a Unity text file (Scene, Prefab, Material, etc.).
 */
export function extractGuidsFromContent(content) {
  const guids = new Set();
  const guidRegex = /guid:\s*([0-9a-fA-F]{32})/gi;
  let match;
  while ((match = guidRegex.exec(content)) !== null) {
    guids.add(match[1].toLowerCase());
  }
  return Array.from(guids);
}

/**
 * Core Headless Asset Extractor implementation
 */
export async function extractUnityAssets({
  unityProject,
  entryScene = null,
  entryPrefab = null,
  outStudio,
  dryRun = false
}) {
  if (!unityProject) throw new Error('unityProject path is required');
  if (!outStudio) throw new Error('outStudio path is required');

  const resolvedProject = resolve(unityProject);
  const resolvedOutStudio = resolve(outStudio);
  const assetsDir = join(resolvedProject, 'Assets');

  // Verify assets directory exists
  try {
    const assetsStat = await stat(assetsDir);
    if (!assetsStat.isDirectory()) throw new Error('Assets is not a directory');
  } catch (err) {
    throw new Error(`Unity project must contain an "Assets" directory: ${assetsDir} (${err.message})`);
  }

  // 1. Build GUID Registry from .meta files
  const guidRegistry = await buildGuidRegistry(assetsDir);

  // 2. Scan C# code for dynamic asset loading
  const dynamicReferences = await scanDynamicCodeReferences(assetsDir);
  const hasDynamicReferences = dynamicReferences.length > 0;
  const humanReviewRequired = hasDynamicReferences;

  // 3. Resolve entry points
  const entryFiles = [];
  if (entryScene) {
    const scenePath = resolve(resolvedProject, entryScene);
    entryFiles.push(scenePath);
  }
  if (entryPrefab) {
    const prefabPath = resolve(resolvedProject, entryPrefab);
    entryFiles.push(prefabPath);
  }

  if (entryFiles.length === 0) {
    // If none specified, find first .unity file in Assets
    for (const item of guidRegistry.values()) {
      if (item.assetPath.endsWith('.unity') && item.exists) {
        entryFiles.push(item.assetPath);
        break;
      }
    }
  }

  if (entryFiles.length === 0) {
    throw new Error('No entry scene or prefab specified and none found in project.');
  }

  // 4. Traverse dependency graph
  const visitedGuids = new Set();
  const missingAssets = [];
  const referencedByMap = new Map(); // guid -> Set of referencing files
  const queue = [];

  for (const entryFile of entryFiles) {
    try {
      const content = await readFile(entryFile, 'utf-8');
      const guids = extractGuidsFromContent(content);
      for (const g of guids) {
        if (!referencedByMap.has(g)) referencedByMap.set(g, new Set());
        referencedByMap.get(g).add(relative(resolvedProject, entryFile).replace(/\\/g, '/'));
        if (!visitedGuids.has(g)) {
          visitedGuids.add(g);
          queue.push(g);
        }
      }
    } catch (err) {
      throw new Error(`Failed to read entry file ${entryFile}: ${err.message}`);
    }
  }

  const collectedAssetsMap = new Map(); // assetPath -> asset info

  while (queue.length > 0) {
    const currentGuid = queue.shift();
    const entry = guidRegistry.get(currentGuid);

    if (!entry || !entry.exists) {
      missingAssets.push({
        guid: currentGuid,
        referencedBy: Array.from(referencedByMap.get(currentGuid) || []),
        reason: !entry ? 'GUID not found in .meta registry' : 'Asset file missing on disk'
      });
      continue;
    }

    if (entry.isDirectory) {
      continue;
    }

    const ext = extname(entry.assetPath).toLowerCase();

    // If it's a text container asset, traverse transitive references
    if (TEXT_ASSET_EXTS.has(ext)) {
      try {
        const textContent = await readFile(entry.assetPath, 'utf-8');
        const childGuids = extractGuidsFromContent(textContent);
        const refSrc = relative(resolvedProject, entry.assetPath).replace(/\\/g, '/');
        for (const cg of childGuids) {
          if (!referencedByMap.has(cg)) referencedByMap.set(cg, new Set());
          referencedByMap.get(cg).add(refSrc);
          if (!visitedGuids.has(cg)) {
            visitedGuids.add(cg);
            queue.push(cg);
          }
        }
      } catch {
        // Continue if text asset is unreadable
      }
    }

    // If it's a media or model asset, collect it
    const category = CATEGORY_MAP[ext];
    if (!category) {
      continue;
    }

    if (!collectedAssetsMap.has(entry.assetPath)) {
      collectedAssetsMap.set(entry.assetPath, {
        guid: currentGuid,
        sourcePath: relative(resolvedProject, entry.assetPath).replace(/\\/g, '/'),
        fullSourcePath: entry.assetPath,
        category,
        referencedBy: Array.from(referencedByMap.get(currentGuid) || [])
      });
    }
  }

  // Determine output directory structure
  const studioDataDir = resolvedOutStudio.endsWith('studio')
    ? join(resolvedOutStudio, 'data')
    : join(resolvedOutStudio, 'studio', 'data');

  const extractedAssets = [];
  const manifestAssets = [];

  for (const assetInfo of collectedAssetsMap.values()) {
    const content = await readFile(assetInfo.fullSourcePath);
    const hash = sha256(content);
    const fileName = basename(assetInfo.fullSourcePath);
    const targetPath = join(studioDataDir, assetInfo.category, fileName);

    if (!dryRun) {
      await mkdir(dirname(targetPath), { recursive: true });
      await copyFile(assetInfo.fullSourcePath, targetPath);
    }

    extractedAssets.push({
      id: fileName,
      sourcePath: assetInfo.sourcePath,
      targetPath,
      assetType: assetInfo.category === 'sprites' ? 'sprite' : (assetInfo.category === 'models' ? 'model' : assetInfo.category),
      sha256: hash,
      sizeBytes: content.length,
      guid: assetInfo.guid,
      referencedBy: assetInfo.referencedBy
    });

    manifestAssets.push({
      id: fileName,
      transport: 'file',
      includeReason: `referenced-by:${assetInfo.referencedBy.join(',')}`,
      sha256: hash
    });
  }

  // Findings for AssetManifest contract
  const manifestFindings = [];
  for (const m of missingAssets) {
    manifestFindings.push({
      severity: 'warning',
      code: 'UNRESOLVED_DEPENDENCY',
      message: `Asset GUID ${m.guid} referenced by ${m.referencedBy.join(', ')} could not be resolved: ${m.reason}`
    });
  }

  if (hasDynamicReferences) {
    manifestFindings.push({
      severity: 'warning',
      code: 'DYNAMIC_CODE_REFERENCES_FOUND',
      message: `Found ${dynamicReferences.length} dynamic asset references in C# code. Human review required for runtime asset dependencies.`
    });
  }

  // Frozen AssetManifest contract 0.1.0
  const assetManifest = {
    schemaVersion: '0.1.0',
    adapterId: 'unity-asset-extractor',
    assets: manifestAssets,
    findings: manifestFindings
  };

  const extractionReport = {
    reportVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    unityProject: resolvedProject,
    entryScene: entryScene || (entryFiles[0] ? relative(resolvedProject, entryFiles[0]).replace(/\\/g, '/') : null),
    entryPrefab: entryPrefab || null,
    totalScanned: guidRegistry.size,
    totalExtracted: extractedAssets.length,
    extractedAssets,
    missingAssets,
    hasDynamicReferences,
    humanReviewRequired,
    dynamicReferencesSummary: dynamicReferences
  };

  if (!dryRun) {
    await mkdir(resolvedOutStudio, { recursive: true });
    await writeFile(join(resolvedOutStudio, 'asset-manifest.json'), JSON.stringify(assetManifest, null, 2), 'utf-8');
    await writeFile(join(resolvedOutStudio, 'extraction-report.json'), JSON.stringify(extractionReport, null, 2), 'utf-8');
  }

  return {
    assetManifest,
    extractionReport
  };
}
