import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extractUnityAssets } from '../src/asset-extractor.mjs';

const execFileAsync = promisify(execFile);

const GUID_SCENE = '11111111111111111111111111111111';
const GUID_HERO_FBX = '22222222222222222222222222222222';
const GUID_HERO_MAT = '33333333333333333333333333333333';
const GUID_HERO_PNG = '44444444444444444444444444444444';
const GUID_BGM_MP3 = '55555555555555555555555555555555';
const GUID_UNUSED = '66666666666666666666666666666666';
const GUID_MISSING = '99999999999999999999999999999999';

function createMetaContent(guid) {
  return `fileFormatVersion: 2\nguid: ${guid}\n`;
}

async function setupMockUnityProject(baseDir) {
  const assetsDir = join(baseDir, 'Assets');
  await mkdir(join(assetsDir, 'Scenes'), { recursive: true });
  await mkdir(join(assetsDir, 'Characters'), { recursive: true });
  await mkdir(join(assetsDir, 'Textures'), { recursive: true });
  await mkdir(join(assetsDir, 'Audio'), { recursive: true });
  await mkdir(join(assetsDir, 'Scripts'), { recursive: true });

  // 1. Scene file referencing HeroMaterial, Hero.fbx, Bgm.mp3, and a missing GUID
  const scenePath = join(assetsDir, 'Scenes', 'MainPlayable.unity');
  const sceneContent = `
--- !u!1 &1001
GameObject:
  m_Name: Main
--- !u!23 &1002
MeshRenderer:
  m_Materials:
  - {fileID: 2100000, guid: ${GUID_HERO_MAT}, type: 2}
--- !u!33 &1003
MeshFilter:
  m_Mesh: {fileID: 4300000, guid: ${GUID_HERO_FBX}, type: 3}
--- !u!82 &1004
AudioSource:
  m_audioClip: {fileID: 8300000, guid: ${GUID_BGM_MP3}, type: 3}
--- !u!114 &1005
BrokenComponent:
  m_Ref: {fileID: 11500000, guid: ${GUID_MISSING}, type: 3}
`;
  await writeFile(scenePath, sceneContent);
  await writeFile(`${scenePath}.meta`, createMetaContent(GUID_SCENE));

  // 2. Hero.fbx
  const heroFbxPath = join(assetsDir, 'Characters', 'Hero.fbx');
  await writeFile(heroFbxPath, 'MOCK_FBX_BINARY_CONTENT');
  await writeFile(`${heroFbxPath}.meta`, createMetaContent(GUID_HERO_FBX));

  // 3. HeroMaterial.mat (transitive reference to HeroTexture.png)
  const matPath = join(assetsDir, 'Characters', 'HeroMaterial.mat');
  const matContent = `
Material:
  m_SavedProperties:
    m_TexEnvs:
    - _MainTex:
        m_Texture: {fileID: 2800000, guid: ${GUID_HERO_PNG}, type: 3}
`;
  await writeFile(matPath, matContent);
  await writeFile(`${matPath}.meta`, createMetaContent(GUID_HERO_MAT));

  // 4. HeroTexture.png
  const texPath = join(assetsDir, 'Textures', 'HeroTexture.png');
  await writeFile(texPath, 'MOCK_PNG_DATA');
  await writeFile(`${texPath}.meta`, createMetaContent(GUID_HERO_PNG));

  // 5. Bgm.mp3
  const bgmPath = join(assetsDir, 'Audio', 'Bgm.mp3');
  await writeFile(bgmPath, 'MOCK_MP3_DATA');
  await writeFile(`${bgmPath}.meta`, createMetaContent(GUID_BGM_MP3));

  // 6. Unused texture (not referenced in dependency tree)
  const unusedPath = join(assetsDir, 'Textures', 'UnusedTexture.png');
  await writeFile(unusedPath, 'MOCK_UNUSED_DATA');
  await writeFile(`${unusedPath}.meta`, createMetaContent(GUID_UNUSED));

  // 7. C# Script with dynamic reference
  const scriptPath = join(assetsDir, 'Scripts', 'GameController.cs');
  const scriptContent = `
using UnityEngine;
public class GameController : MonoBehaviour {
    void Start() {
        var prefab = Resources.Load<GameObject>("DynamicItem");
    }
}
`;
  await writeFile(scriptPath, scriptContent);
  await writeFile(`${scriptPath}.meta`, createMetaContent('77777777777777777777777777777777'));

  return { assetsDir, scenePath };
}

function validateAssetManifestContract(manifest) {
  assert.equal(manifest.schemaVersion, '0.1.0', 'schemaVersion must be 0.1.0');
  assert.ok(typeof manifest.adapterId === 'string' && manifest.adapterId.length >= 1, 'adapterId must be non-empty string');
  assert.ok(Array.isArray(manifest.assets), 'assets must be an array');
  assert.ok(Array.isArray(manifest.findings), 'findings must be an array');

  const allowedRootKeys = new Set(['schemaVersion', 'adapterId', 'assets', 'findings']);
  for (const k of Object.keys(manifest)) {
    assert.ok(allowedRootKeys.has(k), `Unexpected root property: ${k}`);
  }

  for (const a of manifest.assets) {
    assert.ok(typeof a.id === 'string' && a.id.length >= 1, 'asset.id must be non-empty string');
    assert.ok(['file', 'url', 'embedded', 'archive-entry', 'logical'].includes(a.transport), `Invalid transport: ${a.transport}`);
    assert.ok(typeof a.includeReason === 'string' && a.includeReason.length >= 1, 'asset.includeReason must be non-empty');
    if (a.sha256 !== undefined) {
      assert.match(a.sha256, /^[a-fA-F0-9]{64}$/, 'asset.sha256 must match 64-character hex');
    }
    const allowedAssetKeys = new Set(['id', 'transport', 'includeReason', 'sha256']);
    for (const k of Object.keys(a)) {
      assert.ok(allowedAssetKeys.has(k), `Unexpected asset property: ${k}`);
    }
  }

  for (const f of manifest.findings) {
    assert.ok(['error', 'warning', 'info'].includes(f.severity), `Invalid severity: ${f.severity}`);
    assert.ok(typeof f.code === 'string', 'finding.code must be string');
    assert.ok(typeof f.message === 'string', 'finding.message must be string');
  }
}

test('TC-EXTRACT-01: accurately extracts dependency tree and excludes unused assets', async (t) => {
  const tempProject = await mkdtemp(join(tmpdir(), 'unity-mock-'));
  const tempStudio = await mkdtemp(join(tmpdir(), 'studio-dest-'));
  t.after(async () => {
    await rm(tempProject, { recursive: true, force: true });
    await rm(tempStudio, { recursive: true, force: true });
  });

  const { scenePath } = await setupMockUnityProject(tempProject);

  const { assetManifest, extractionReport } = await extractUnityAssets({
    unityProject: tempProject,
    entryScene: scenePath,
    outStudio: tempStudio,
    dryRun: false
  });

  // Verify extraction report
  assert.equal(extractionReport.totalExtracted, 3);
  const extractedIds = extractionReport.extractedAssets.map((a) => a.id);
  assert.ok(extractedIds.includes('Hero.fbx'), 'Must include Hero.fbx');
  assert.ok(extractedIds.includes('HeroTexture.png'), 'Must include HeroTexture.png via transitive material dependency');
  assert.ok(extractedIds.includes('Bgm.mp3'), 'Must include Bgm.mp3');
  assert.ok(!extractedIds.includes('UnusedTexture.png'), 'Must NOT include unreferenced asset');

  // Verify file placement in studio categories
  const fbxStat = await stat(join(tempStudio, 'studio', 'data', 'models', 'Hero.fbx'));
  assert.ok(fbxStat.isFile());
  const pngStat = await stat(join(tempStudio, 'studio', 'data', 'sprites', 'HeroTexture.png'));
  assert.ok(pngStat.isFile());
  const mp3Stat = await stat(join(tempStudio, 'studio', 'data', 'audio', 'Bgm.mp3'));
  assert.ok(mp3Stat.isFile());

  // Verify dynamic reference scan
  assert.equal(extractionReport.hasDynamicReferences, true);
  assert.equal(extractionReport.humanReviewRequired, true);
  assert.ok(extractionReport.dynamicReferencesSummary.some((d) => d.pattern === 'Resources.Load'));
});

test('TC-EXTRACT-02: --dry-run does not write or copy files to studio directory', async (t) => {
  const tempProject = await mkdtemp(join(tmpdir(), 'unity-mock-'));
  const tempStudio = await mkdtemp(join(tmpdir(), 'studio-dest-'));
  t.after(async () => {
    await rm(tempProject, { recursive: true, force: true });
    await rm(tempStudio, { recursive: true, force: true });
  });

  const { scenePath } = await setupMockUnityProject(tempProject);

  const { extractionReport } = await extractUnityAssets({
    unityProject: tempProject,
    entryScene: scenePath,
    outStudio: tempStudio,
    dryRun: true
  });

  assert.equal(extractionReport.totalExtracted, 3);

  // Studio directory must remain completely empty
  const contents = await readdir(tempStudio);
  assert.equal(contents.length, 0, 'No files or folders should be created in dry-run mode');
});

test('TC-EXTRACT-03: detects missing assets when GUID is unresolved', async (t) => {
  const tempProject = await mkdtemp(join(tmpdir(), 'unity-mock-'));
  const tempStudio = await mkdtemp(join(tmpdir(), 'studio-dest-'));
  t.after(async () => {
    await rm(tempProject, { recursive: true, force: true });
    await rm(tempStudio, { recursive: true, force: true });
  });

  const { scenePath } = await setupMockUnityProject(tempProject);

  const { extractionReport, assetManifest } = await extractUnityAssets({
    unityProject: tempProject,
    entryScene: scenePath,
    outStudio: tempStudio,
    dryRun: true
  });

  // Verify missing asset was caught
  assert.equal(extractionReport.missingAssets.length, 1);
  assert.equal(extractionReport.missingAssets[0].guid, GUID_MISSING);
  assert.equal(extractionReport.missingAssets[0].reason, 'GUID not found in .meta registry');

  // Verify finding exists in manifest
  const unresolvedFinding = assetManifest.findings.find((f) => f.code === 'UNRESOLVED_DEPENDENCY');
  assert.ok(unresolvedFinding, 'Must emit UNRESOLVED_DEPENDENCY finding');
  assert.equal(unresolvedFinding.severity, 'warning');
});

test('TC-EXTRACT-04: generated asset-manifest.json strictly satisfies AssetManifest v0.1.0 contract', async (t) => {
  const tempProject = await mkdtemp(join(tmpdir(), 'unity-mock-'));
  const tempStudio = await mkdtemp(join(tmpdir(), 'studio-dest-'));
  t.after(async () => {
    await rm(tempProject, { recursive: true, force: true });
    await rm(tempStudio, { recursive: true, force: true });
  });

  const { scenePath } = await setupMockUnityProject(tempProject);

  const { assetManifest } = await extractUnityAssets({
    unityProject: tempProject,
    entryScene: scenePath,
    outStudio: tempStudio,
    dryRun: false
  });

  validateAssetManifestContract(assetManifest);

  // Read saved file from disk and validate it as well
  const diskManifest = JSON.parse(await readFile(join(tempStudio, 'asset-manifest.json'), 'utf-8'));
  validateAssetManifestContract(diskManifest);
});

test('TC-EXTRACT-CLI: CLI wrapper executes successfully with arguments', async (t) => {
  const tempProject = await mkdtemp(join(tmpdir(), 'unity-mock-'));
  const tempStudio = await mkdtemp(join(tmpdir(), 'studio-dest-'));
  t.after(async () => {
    await rm(tempProject, { recursive: true, force: true });
    await rm(tempStudio, { recursive: true, force: true });
  });

  const { scenePath } = await setupMockUnityProject(tempProject);
  const cliPath = fileURLToPath(new URL('../src/cli-asset-extractor.mjs', import.meta.url));

  const { stdout, stderr } = await execFileAsync(process.execPath, [
    cliPath,
    '--unity-project', tempProject,
    '--entry-scene', scenePath,
    '--out-studio', tempStudio
  ]);

  const output = stdout + stderr;
  assert.match(output, /\[asset-extractor\] Extracted 3 asset\(s\)/);
  assert.match(output, /WARNING: Found 1 unresolved dependency asset\(s\)/);
  assert.match(output, /NOTICE: Dynamic C# code asset references detected/);

  const manifest = JSON.parse(await readFile(join(tempStudio, 'asset-manifest.json'), 'utf-8'));
  validateAssetManifestContract(manifest);
});
