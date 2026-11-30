import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractUnityAssets } from '../scripts/extract-unity-assets.mjs';

const cli = fileURLToPath(new URL('../scripts/extract-unity-assets.mjs', import.meta.url));
const a = '1'.repeat(32), b = '2'.repeat(32), material = '3'.repeat(32), missing = '9'.repeat(32);
const yaml = (body = '') => '%YAML 1.1\n--- !u!1 &1\n' + body;
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'extract skill test '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'Unity Source');
  const assets = join(source, 'Assets');
  await mkdir(assets, { recursive: true });
  async function asset(path, guid, content) {
    const file = join(assets, path);
    await mkdir(join(file, '..'), { recursive: true });
    await writeFile(file, content);
    if (guid) await writeFile(file + '.meta', 'guid: ' + guid);
    return file;
  }
  const scene = await asset('Main.unity', null, yaml(`guid: ${material}\nguid: ${b}`));
  await asset('Hero.mat', material, yaml(`guid: ${a}`));
  await asset('A/icon.png', a, 'texture A');
  await asset('B/icon.png', b, 'texture B');
  await asset('Unused.png', '4'.repeat(32), 'unused');
  const options = { unityProject: source, entryScene: scene, outStudio: join(root, 'Output') };
  return { root, source, assets, scene, asset, options };
}

test('transitive dependencies, same basenames, hashes and unused assets', async t => {
  const f = await fixture(t);
  const r = await extractUnityAssets(f.options);
  assert.equal(r.extractionReport.totalExtracted, 2);
  for (const dir of ['A', 'B']) {
    const item = r.extractionReport.extractedAssets.find(x => x.sourcePath === `Assets/${dir}/icon.png`);
    assert.equal(await readFile(item.targetPath, 'utf8'), `texture ${dir}`);
    assert.match(item.sha256, /^[a-f0-9]{64}$/);
  }
});
test('dry run creates no output; real copy preserves source; rerun refuses overwrite', async t => {
  const f = await fixture(t);
  await extractUnityAssets({ ...f.options, dryRun: true });
  await assert.rejects(readdir(f.options.outStudio), { code: 'ENOENT' });
  await extractUnityAssets(f.options);
  assert.equal(await readFile(join(f.assets, 'A/icon.png'), 'utf8'), 'texture A');
  await assert.rejects(extractUnityAssets(f.options), /exist|empty/i);
});
test('duplicate GUIDs fail instead of silently choosing an asset', async t => {
  const f = await fixture(t);
  await f.asset('Duplicate.png', a, 'duplicate');
  await assert.rejects(extractUnityAssets({ ...f.options, dryRun: true }), /duplicate.*guid/i);
});
test('importer .meta remaps contribute transitive dependencies', async t => {
  const f = await fixture(t);
  const modelGuid = '5'.repeat(32);
  const model = await f.asset('Hero.fbx', modelGuid, 'model bytes');
  await writeFile(model + '.meta', `guid: ${modelGuid}\nexternalObjects:\n  material: {guid: ${material}}`);
  await writeFile(f.scene, yaml(`guid: ${modelGuid}`));
  const r = await extractUnityAssets({ ...f.options, dryRun: true });
  assert.equal(r.extractionReport.totalExtracted, 2);
  assert.ok(r.extractionReport.extractedAssets.some(item => item.sourcePath === 'Assets/A/icon.png'));
});
test('binary entry and entry outside Assets fail closed', async t => {
  const f = await fixture(t);
  await writeFile(f.scene, Buffer.from([0, 1, 2, 3]));
  await assert.rejects(extractUnityAssets(f.options), /text|binary|yaml/i);
  const outside = join(f.root, 'Outside.unity'); await writeFile(outside, yaml());
  await assert.rejects(extractUnityAssets({ ...f.options, entryScene: outside }), /Assets|outside/i);
});
test('occupied report directory remains unchanged', async t => {
  const f = await fixture(t);
  await mkdir(f.options.outStudio);
  await writeFile(join(f.options.outStudio, 'asset-manifest.json'), 'KEEP');
  await assert.rejects(extractUnityAssets(f.options), /empty|exist/i);
  assert.equal(await readFile(join(f.options.outStudio, 'asset-manifest.json'), 'utf8'), 'KEEP');
});
test('symlink output cannot point back into source', async t => {
  const f = await fixture(t);
  const link = join(f.root, 'Output Alias');
  await symlink(f.assets, link, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(extractUnityAssets({ ...f.options, outStudio: join(link, 'Nested') }), /overlap|outside/i);
});
test('CLI handles spaces and reports review exit 2 for missing and dynamic refs', async t => {
  const f = await fixture(t);
  await writeFile(f.scene, yaml(`guid: ${missing}`));
  await f.asset('Loader.cs', null, 'Resources.Load("A");\nResources.Load("B");');
  const r = spawnSync(process.execPath, [cli, '--project', f.source, '--scene', f.scene, '--out', f.options.outStudio, '--dry-run'], { cwd: f.root, encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr);
  const json = JSON.parse(r.stdout);
  assert.equal(json.extractionReport.missingAssets.length, 1);
  assert.equal(json.extractionReport.dynamicReferencesSummary.length, 2);
});
test('zero copied media is review required, not complete success', async t => {
  const f = await fixture(t); await writeFile(f.scene, yaml());
  const r = spawnSync(process.execPath, [cli, '--project', f.source, '--scene', f.scene, '--out', f.options.outStudio, '--dry-run'], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr);
});
test('CLI help needs no project and rejects duplicate options', async t => {
  const f = await fixture(t);
  assert.match(execFileSync(process.execPath, [cli, '--help'], { encoding: 'utf8' }), /--project/);
  const r = spawnSync(process.execPath, [cli, '--project', f.source, '--project', f.source, '--scene', f.scene, '--out', f.options.outStudio, '--dry-run'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
});
