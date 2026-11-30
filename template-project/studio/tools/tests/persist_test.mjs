// test_all: timeout=90 browser
// Exercise the real persistence module and real IndexedDB with two Studio identities on ONE origin.
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { launch } from '../browser.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
async function bundle(id, name) {
  const result = await build({
    stdin: { contents: `import * as p from './src/app/core/persist.js'; import { editor } from './src/app/core/editor.js'; window.${name} = { ...p, editor };`, resolveDir: root },
    bundle: true, write: false, format: 'iife', plugins: [{ name: 'test-editor', setup(b) {
      b.onLoad({ filter: /studio\.config\.json$/ }, () => ({ contents: JSON.stringify({ id, flat: id.replace(/-/g, ''), projectExtension: name.toLowerCase() + 'proj' }), loader: 'json' }));
      b.onLoad({ filter: /[\\/]core[\\/]editor\.js$/ }, () => ({ contents: `export const editor = {
        level: { StageId: 1, Grid: { Rows: 2 } }, levelName: '${name}', settings: {}, ad: {}, adapter: {},
        project: { id: 'same-id', source: 'test' }, emit() {},
        loadLevel(level, options) { this.level = level; this.project.id = options.projectId; this.loaded = options; }
      };` }));
    } }],
  });
  return result.outputFiles[0].text;
}
const scripts = { '/a.js': await bundle('studio-a', 'A'), '/b.js': await bundle('studio-b', 'B') };
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', (scripts[req.url] ? 'text/javascript' : 'text/html') + '; charset=utf-8');
  res.end(scripts[req.url] || '<!doctype html><script src="/a.js"></script><script src="/b.js"></script>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
let browser;
try {
  browser = await launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(e));
  await page.goto(`http://127.0.0.1:${server.address().port}/original.html`);
  assert.deepEqual(await page.evaluate(() => {
    localStorage.setItem('studioa.ui.v1', JSON.stringify({ lang: 'en' }));
    localStorage.setItem('studiob.ui.v1', JSON.stringify({ lang: 'vi' }));
    return [A.loadUiPrefs()?.lang, B.loadUiPrefs()?.lang];
  }), ['en', 'vi'], 'product-specific UI preferences must keep their existing branding keys');
  await page.evaluate(async () => { await A.saveCurrent(); });
  assert.equal(await page.evaluate(() => {
    let filename;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { filename = this.download; };
    try { A.downloadProject(); } finally { HTMLAnchorElement.prototype.click = click; }
    return filename;
  }), 'a.aproj.json', 'project downloads preserve the configured file extension');
  assert.deepEqual(await page.evaluate(() => B.listProjects()), [], 'B must not list A projects');
  assert.equal(await page.evaluate(() => B.loadProject('same-id')), false, 'B must not open A by known id');
  assert.equal(await page.evaluate(() => B.restoreCurrent()), false, 'B must not restore A');
  await page.evaluate(() => B.deleteProject('same-id'));
  assert.equal(await page.evaluate(async () => (await A.listProjects()).length), 1, 'B deletion must leave A intact');
  await page.evaluate(() => B.saveCurrent());
  assert.deepEqual(await page.evaluate(async () => [(await A.listProjects())[0].name, (await B.listProjects())[0].name]), ['A', 'B']);
  await page.goto(`http://127.0.0.1:${server.address().port}/moved.html?different=query`);
  assert.deepEqual(await page.evaluate(async () => [await A.restoreCurrent(), await B.restoreCurrent()]), [true, true], 'stable across reload, path and query');
  await page.evaluate(() => A.deleteProject('same-id'));
  assert.deepEqual(await page.evaluate(async () => [await A.restoreCurrent(), await B.restoreCurrent()]), [false, true]);
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open('studio-core', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
    });
    await new Promise((resolve, reject) => {
      const t = db.transaction('kv', 'readwrite');
      t.objectStore('kv').put({ level: { StageId: 999 }, id: 'legacy' }, 'project:legacy');
      t.objectStore('kv').put('legacy', 'current');
      t.oncomplete = resolve; t.onerror = () => reject(t.error);
    });
    db.close();
  });
  await page.reload();
  assert.deepEqual(await page.evaluate(() => A.listProjects()), [], 'untagged legacy store must not be adopted');
  await page.evaluate(() => A.deleteProject('legacy'));
  assert.equal(await page.evaluate(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('studio-core', 1); q.onsuccess = () => r(q.result); });
    const value = await new Promise((r) => { const q = db.transaction('kv').objectStore('kv').get('project:legacy'); q.onsuccess = () => r(q.result); });
    db.close(); return value.id;
  }), 'legacy', 'legacy records must remain recoverable');
  const imported = await page.evaluate(async () => {
    try { await B.openFile({ text: async () => JSON.stringify(A.projectSnapshot()) }); return 'accepted'; }
    catch (e) { return e.message; }
  });
  assert.match(imported, /another Studio/, 'tagged foreign project files must be rejected');
  await page.evaluate(async () => {
    const p = A.projectSnapshot(); delete p.studioId;
    await A.openFile({ text: async () => JSON.stringify(p) });
  });
  await context.close();
  const fallback = await browser.newContext();
  await fallback.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new Error('disabled'); } }));
  const offline = await fallback.newPage();
  await offline.goto(`http://127.0.0.1:${server.address().port}/`);
  await offline.evaluate(async () => { await A.saveCurrent(); await B.deleteProject('same-id'); });
  assert.deepEqual(await offline.evaluate(async () => [(await A.listProjects()).length, (await B.listProjects()).length]), [1, 0], 'memory fallback remains isolated');
  await fallback.close();
  console.log('PASS persistence: cross-Studio list/load/delete/restore, colliding ids, reload/move, legacy preservation, file ownership, memory fallback');
} finally {
  if (browser) await browser.close();
  await new Promise((r) => server.close(r));
}
