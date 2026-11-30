import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { readFile, stat, copyFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, extname, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalPath, isWithin, requireSeparate, requireEmptyOutput, walkFiles, parseOptions } from './portable-io.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const slash = path => path.replaceAll('\\', '/');
const categories = new Map([
  ...['.png', '.jpg', '.jpeg', '.tga', '.psd'].map(ext => [ext, 'sprites']),
  ...['.fbx', '.obj', '.gltf', '.glb', '.dae', '.blend'].map(ext => [ext, 'models']),
  ...['.mp3', '.wav', '.ogg', '.aif', '.aiff'].map(ext => [ext, 'audio'])
]);
const textExtensions = new Set(['.unity', '.prefab', '.mat', '.asset', '.controller', '.overridecontroller', '.anim']);
const dynamicPatterns = ['Resources.Load', 'Resources.LoadAsync', 'Addressables.LoadAsset', 'AssetBundle.Load'];

export function extractGuidsFromContent(content) {
  return [...new Set([...content.matchAll(/\bguid:\s*([0-9a-f]{32})/gi)]
    .map(match => match[1].toLowerCase()).filter(guid => guid !== '0'.repeat(32)))];
}

export async function buildGuidRegistry(assetsDir, files = null) {
  const registry = new Map();
  for (const path of files || await walkFiles(assetsDir)) {
    if (!path.endsWith('.meta')) continue;
    const text = await readFile(path, 'utf8');
    const guid = text.match(/^guid:\s*([0-9a-f]{32})\s*$/mi)?.[1].toLowerCase();
    if (!guid) throw new Error('Invalid .meta GUID: ' + path);
    if (registry.has(guid)) throw new Error('Duplicate GUID ' + guid + ': ' + registry.get(guid).metaPath + ' and ' + path);
    const assetPath = path.slice(0, -5);
    let info;
    try { info = await stat(assetPath); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    registry.set(guid, { guid, metaPath: path, assetPath, exists: Boolean(info), isDirectory: info?.isDirectory() || false });
  }
  return registry;
}

export async function scanDynamicCodeReferences(assetsDir, files = null) {
  const findings = [];
  for (const path of files || await walkFiles(assetsDir)) {
    if (extname(path).toLowerCase() !== '.cs') continue;
    const lines = (await readFile(path, 'utf8')).split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      for (const pattern of dynamicPatterns) {
        if (lines[i].includes(pattern)) findings.push({
          file: slash(relative(assetsDir, path)), line: i + 1, pattern, snippet: lines[i].trim()
        });
      }
    }
  }
  return findings;
}

async function readUnityText(path) {
  const text = await readFile(path, 'utf8');
  if (text.includes('\0') || !/^(?:\uFEFF)?(?:%YAML|--- !u!)/.test(text)) {
    throw new Error('Unity asset requires text YAML serialization (binary/unrecognized input): ' + path);
  }
  return text;
}

export async function extractUnityAssets({ unityProject, entryScene = null, entryPrefab = null, outStudio, dryRun = false }) {
  if (!unityProject || !outStudio) throw new Error('--project and --out are required.');
  if (!entryScene && !entryPrefab) throw new Error('Specify --scene or --prefab explicitly.');
  const source = await canonicalPath(unityProject);
  const output = await canonicalPath(outStudio);
  requireSeparate(source, output);
  const assetsDir = await canonicalPath(join(source, 'Assets'));
  if (!isWithin(source, assetsDir) || !(await stat(assetsDir)).isDirectory()) throw new Error('Assets must be a directory inside the project.');
  await requireEmptyOutput(output);
  const entries = [];
  for (const [value, extension] of [[entryScene, '.unity'], [entryPrefab, '.prefab']]) {
    if (!value) continue;
    const path = await canonicalPath(resolve(source, value));
    if (!isWithin(assetsDir, path) || extname(path).toLowerCase() !== extension) {
      throw new Error('Entry must be a ' + extension + ' file inside Assets: ' + path);
    }
    entries.push(path);
  }
  const files = await walkFiles(assetsDir);
  const registry = await buildGuidRegistry(assetsDir, files);
  const dynamicReferences = await scanDynamicCodeReferences(assetsDir, files);
  const references = new Map(), queue = [], visited = new Set(), collected = [], missingAssets = [], nonCopiedReferences = [];
  const remember = (text, path) => {
    for (const guid of extractGuidsFromContent(text)) {
      if (!references.has(guid)) references.set(guid, new Set());
      references.get(guid).add(slash(relative(source, path)));
      if (!visited.has(guid)) { visited.add(guid); queue.push(guid); }
    }
  };
  for (const path of entries) {
    remember(await readUnityText(path), path);
    if (files.includes(path + '.meta')) remember(await readFile(path + '.meta', 'utf8'), path + '.meta');
  }
  for (let index = 0; index < queue.length; index++) {
    const guid = queue[index], entry = registry.get(guid);
    if (!entry?.exists) {
      missingAssets.push({ guid, reason: entry ? 'Asset file missing on disk' : 'GUID not found in Assets .meta registry' });
      continue;
    }
    if (entry.isDirectory) continue;
    const ext = extname(entry.assetPath).toLowerCase();
    // Importer remaps (e.g. FBX external materials) also carry dependencies.
    remember(await readFile(entry.metaPath, 'utf8'), entry.metaPath);
    if (textExtensions.has(ext)) remember(await readUnityText(entry.assetPath), entry.assetPath);
    if (categories.has(ext)) collected.push({ ...entry, category: categories.get(ext) });
    else nonCopiedReferences.push({ guid, sourcePath: slash(relative(source, entry.assetPath)), reason: textExtensions.has(ext) ? 'Traversed as a dependency container; not exported' : 'Unsupported export type; inspect if required by the target' });
  }
  for (const item of missingAssets) item.referencedBy = [...references.get(item.guid)].sort();
  const extractedAssets = [], manifestAssets = [];
  for (const asset of collected.sort((a, b) => a.assetPath < b.assetPath ? -1 : a.assetPath > b.assetPath ? 1 : 0)) {
    const sourcePath = slash(relative(source, asset.assetPath));
    const targetPath = join(output, 'assets', asset.category, sourcePath);
    const bytes = await readFile(asset.assetPath);
    const hash = sha256(bytes);
    const referencedBy = [...references.get(asset.guid)].sort();
    if (!dryRun) {
      await mkdir(dirname(targetPath), { recursive: true });
      await copyFile(asset.assetPath, targetPath, constants.COPYFILE_EXCL);
      if (sha256(await readFile(targetPath)) !== hash) throw new Error('Source changed during extraction: ' + sourcePath);
    }
    extractedAssets.push({ id: sourcePath, sourcePath, targetPath, assetType: asset.category === 'sprites' ? 'sprite' : asset.category === 'models' ? 'model' : 'audio', guid: asset.guid, sha256: hash, sizeBytes: bytes.length, referencedBy });
    manifestAssets.push({ id: sourcePath, transport: 'file', includeReason: 'referenced-by:' + referencedBy.join(','), sha256: hash });
  }
  const findings = missingAssets.map(item => ({ severity: 'warning', code: 'UNRESOLVED_DEPENDENCY', message: item.guid + ': ' + item.reason }));
  if (dynamicReferences.length) findings.push({ severity: 'warning', code: 'DYNAMIC_CODE_REFERENCES_FOUND', message: 'Inspect dynamic C# asset loads and custom loaders before claiming dependency completeness.' });
  if (!collected.length) findings.push({ severity: 'warning', code: 'NO_EXPORTABLE_ASSETS', message: 'No supported media assets referenced by the entry; review whether this is expected.' });
  const unsupported = nonCopiedReferences.filter(item => item.reason.startsWith('Unsupported') && !item.sourcePath.toLowerCase().endsWith('.cs'));
  if (unsupported.length) findings.push({ severity: 'warning', code: 'UNSUPPORTED_REFERENCED_ASSETS', message: 'Referenced asset types are not copied; inspect nonCopiedReferences.' });
  const humanReviewRequired = findings.length > 0;
  const assetManifest = { schemaVersion: '0.1.0', adapterId: 'unity-asset-extractor', assets: manifestAssets, findings };
  const extractionReport = {
    reportVersion: '1.1.0', generatedAt: new Date().toISOString(),
    evidenceScope: 'Static Assets GUID traversal; runtime dependency completeness is unverified',
    unityProject: source, entryScene, entryPrefab, entries: entries.map(path => slash(relative(source, path))),
    dryRun, totalScanned: registry.size, totalExtracted: extractedAssets.length,
    totalExtractedBytes: extractedAssets.reduce((sum, item) => sum + item.sizeBytes, 0),
    extractedAssets, missingAssets, nonCopiedReferences, hasDynamicReferences: dynamicReferences.length > 0,
    humanReviewRequired, dynamicReferencesSummary: dynamicReferences
  };
  if (!dryRun) {
    await mkdir(output, { recursive: true });
    await writeFile(join(output, 'asset-manifest.json'), JSON.stringify(assetManifest, null, 2), { encoding: 'utf8', flag: 'wx' });
    await writeFile(join(output, 'extraction-report.json'), JSON.stringify(extractionReport, null, 2), { encoding: 'utf8', flag: 'wx' });
  }
  return { assetManifest, extractionReport };
}

const usage = 'Usage: node extract-unity-assets.mjs --project <Unity root> (--scene <Assets/Main.unity> | --prefab <Assets/Player.prefab>) --out <fresh output> [--dry-run]\nExit 0: static completion; 2: review required; 1: error. Both entry options may be combined.';
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length === 1 && ['--help', '-h'].includes(args[0])) console.log(usage);
    else {
      const options = parseOptions(args, { '--project': 'unityProject', '--scene': 'entryScene', '--prefab': 'entryPrefab', '--out': 'outStudio' }, { '--dry-run': 'dryRun' });
      const result = await extractUnityAssets(options);
      console.log(JSON.stringify(result, null, 2));
      if (result.extractionReport.humanReviewRequired) process.exitCode = 2;
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}

