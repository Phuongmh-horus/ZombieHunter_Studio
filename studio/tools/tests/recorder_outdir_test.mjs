// test_all: timeout=90 browser
// Real IndexedDB, two bundled product identities, serializable stand-ins for folder handles.
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { launch } from '../browser.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
async function bundle(id, name) {
  const r = await build({
    stdin: { contents: `import * as dir from './src/app/modules/videoeditor/outdir.js'; window.${name}=dir;`, resolveDir: root },
    bundle: true, write: false, format: 'iife', plugins: [{ name: 'product-fixture', setup(b) {
      b.onLoad({ filter: /studio\.config\.json$/ }, () => ({ contents: JSON.stringify({ id }), loader: 'json' }));
      b.onLoad({ filter: /[\\/]core[\\/]editor\.js$/ }, () => ({ contents: 'export const editor = { emit() {} };' }));
    } }],
  });
  return r.outputFiles[0].text;
}
const scripts = { '/a.js': await bundle('studio-a', 'A'), '/b.js': await bundle('studio-b', 'B') };
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', (scripts[req.url] ? 'text/javascript' : 'text/html') + '; charset=utf-8');
  res.end(scripts[req.url] || '<!doctype html><script>window.showDirectoryPicker=async()=>({name:window.folderName})</script><script src="/a.js"></script><script src="/b.js"></script>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
let browser;
try {
  browser = await launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(async () => {
    folderName = 'Folder A'; await A.chooseDir();
    folderName = 'Folder B'; await B.chooseDir();
  });
  await page.reload();
  await page.waitForFunction(() => A.dirName() && B.dirName());
  assert.deepEqual(await page.evaluate(() => [A.dirName(), B.dirName()]), ['Folder A', 'Folder B'], 'folder choices must persist independently');
  await page.evaluate(() => B.clearDir());
  await page.reload();
  await page.waitForFunction(() => A.dirName());
  assert.deepEqual(await page.evaluate(() => [A.dirName(), B.dirName()]), ['Folder A', ''], 'clearing B must not clear A');
  console.log('PASS recorder output folder: separate product identities, reload persistence and isolated clear');
} finally {
  if (browser) await browser.close();
  await new Promise((r) => server.close(r));
}
