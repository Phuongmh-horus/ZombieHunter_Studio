// test_all: timeout=180 browser
import assert from 'node:assert/strict';
import { openStudio } from '../studio_test.mjs';

const studio = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1366, h: 768, level: '2' });
const { ev, page } = studio;
try {
  await ev(() => __studio.run('scene.mode.3d'));
  await page.waitForFunction(() => {
    const view = __studio.service('scene').view();
    return view?.entries.some((entry) => entry.kind === 'spawn' && view.objs.has('spawn:' + entry.id));
  });
  const result = await ev(() => {
    const app = __studio, view = app.service('scene').view();
    const entry = view.entries.find((item) => item.kind === 'spawn'), key = 'spawn:' + entry.id;
    const original = entry.pos.slice(), start = { ...entry };
    app.select({ kind: entry.kind, id: entry.id });
    view._gizmoStart();
    const session = view.g0.s;
    let updates = 0;
    const off = app.on('level', () => updates++);
    const before = JSON.stringify(app.level);
    const undo = app.history.undoStack.length;
    for (let i = 1; i <= 60; ++i) view._previewEdit(session, [{ key, patch: { pos: [original[0] + i / 100, original[1], original[2]] } }]);
    const preview = { unchanged: JSON.stringify(app.level) === before, updates, x: view.objs.get(key).position.x };
    view._gizmoEnd();
    const after = { updates, undo: app.history.undoStack.length - undo, x: view.byKey.get(key).pos[0] };
    app.undo();
    const restored = view.byKey.get(key).pos;
    off();
    const extension = view.gl.getContext().getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('WEBGL_lose_context is unavailable');
    window.restoreSceneContext = () => extension.restoreContext();
    extension.loseContext();
    return { start: start.pos, preview, after, restored };
  });
  assert.equal(result.preview.updates, 0);
  assert.equal(result.preview.unchanged, true);
  assert.equal(result.preview.x, result.start[0] + 0.6);
  assert.deepEqual(result.after, { updates: 1, undo: 1, x: result.start[0] + 0.6 });
  assert.deepEqual(result.restored, result.start);
  await page.locator('.sc-context-recovery').waitFor();
  await ev(() => window.restoreSceneContext());
  await page.locator('.sc-context-recovery').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => {
    const view = __studio.service('scene').view();
    return !view.gl.getContext().isContextLost() && view.gl.info.render.calls > 0;
  });
  const geometries = await ev(async () => {
    const view = __studio.service('scene').view();
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await frame();
    const initial = view.gl.info.memory.geometries;
    for (let edit = 0; edit < 10; edit++) { view.sync(); await frame(); }
    return [initial, view.gl.info.memory.geometries];
  });
  assert.ok(geometries[1] <= geometries[0] + 2, `Scene geometry grew after edits: ${geometries.join(' → ')}`);
  console.log(`PASS 60 drag updates, one undoable commit, WebGL restoration, and bounded geometry (${geometries.join(' → ')})`);
  await ev(() => __studio.run('uiedit.open'));
  await page.locator('[data-ue=add-text]').click();
  const inspector = page.locator('[data-ue=inspector]');
  const id = await inspector.getAttribute('data-el');
  const text = page.locator(`.ue-stage .su-el[data-id="${id}"]`);
  const box = await text.boundingBox();
  assert.ok(box);
  const beforeDrag = await ev(() => __studio.history.undoStack.length);
  const originalElement = await text.elementHandle();
  const transform = await text.evaluate((node) => node.style.transform);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 36, box.y + box.height / 2 + 12, { steps: 8 });
  await page.waitForFunction(([id, transform]) => document.querySelector(`.ue-stage .su-el[data-id="${id}"]`)?.style.transform !== transform, [id, transform]);
  assert.equal(await originalElement.evaluate((node) => node.isConnected), true);
  assert.equal(await ev(() => __studio.history.undoStack.length), beforeDrag);
  await page.mouse.up();
  assert.equal(await ev(() => __studio.history.undoStack.length), beforeDrag + 1);
  console.log('PASS UI Studio reuses the live DOM during a drag and commits once');

} finally {
  await studio.close();
}
