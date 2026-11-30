#!/usr/bin/env node
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractUnityAssets } from './asset-extractor.mjs';

function parseArgs(args) {
  const options = {
    unityProject: null,
    entryScene: null,
    entryPrefab: null,
    outStudio: null,
    dryRun: false
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--unity-project') {
      options.unityProject = args[++i];
    } else if (arg === '--entry-scene') {
      options.entryScene = args[++i];
    } else if (arg === '--entry-prefab') {
      options.entryPrefab = args[++i];
    } else if (arg === '--out-studio') {
      options.outStudio = args[++i];
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    }
  }

  return options;
}

export async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (!options.unityProject || !options.outStudio) {
    console.error('Usage: node cli-asset-extractor.mjs --unity-project <dir> [--entry-scene <scene>] [--entry-prefab <prefab>] --out-studio <dir> [--dry-run]');
    process.exit(1);
  }

  try {
    const { assetManifest, extractionReport } = await extractUnityAssets(options);
    console.log(`[asset-extractor] Extracted ${extractionReport.totalExtracted} asset(s) across dependencies.`);
    if (extractionReport.missingAssets.length > 0) {
      console.warn(`[asset-extractor] WARNING: Found ${extractionReport.missingAssets.length} unresolved dependency asset(s).`);
    }
    if (extractionReport.hasDynamicReferences) {
      console.warn(`[asset-extractor] NOTICE: Dynamic C# code asset references detected. Human review required.`);
    }
    if (options.dryRun) {
      console.log('[asset-extractor] Dry-run completed. No files were copied.');
    } else {
      console.log(`[asset-extractor] Manifest written to ${options.outStudio}/asset-manifest.json`);
    }
    process.exit(0);
  } catch (err) {
    console.error(`[asset-extractor] Fatal error: ${err.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main();
}
