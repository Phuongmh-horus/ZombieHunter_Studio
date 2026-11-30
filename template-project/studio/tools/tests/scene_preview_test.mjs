import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editor } from '../../src/app/core/editor.js';
import { registerGameAdapter } from '../../src/shared/game-adapter.mjs';
import { PlayableHost } from '../../src/app/modules/playtest/host.js';
import { autoUpdate, setAutoUpdate } from '../../src/app/modules/playtest/auto-update.js';
import { sceneHook } from '../../src/app/modules/scene/store.js';
import { EditSession } from '../../src/app/modules/scene/edit.js';
import { previewBank, previewUiDoc } from '../../src/app/core/preview.js';

test('Auto Update blocks every automatic path, cancels pending work and catches up once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  registerGameAdapter({ ...editor.adapter, liveSettingPaths: ['audio'] });
  let builds = 0, live = 0;
  const host = new PlayableHost({ kind: 'tab' });
  host.build = () => { builds++; };
  host.game = { setLiveSettings() { live++; return true; } };
  const off = host.watch();
  assert.equal(autoUpdate(), true);
  editor.emit('level'); setAutoUpdate(false); t.mock.timers.tick(1000);
  assert.equal(builds, 0);
  editor.emit('settings', { path: 'audio.masterVolume' }); editor.emit('assetfx'); editor.emit('level'); editor.emit('playtest.refresh');
  t.mock.timers.tick(1000); assert.equal(builds, 0); assert.equal(live, 0);
  setAutoUpdate(true); t.mock.timers.tick(1); assert.equal(builds, 1);
  editor.emit('settings', { path: 'audio.masterVolume' }); assert.equal(live, 1); assert.equal(builds, 1);
  editor.emit('level'); t.mock.timers.tick(700); assert.equal(builds, 2);
  off();
});

test('selectable camera maps world pose to follow offsets and records one undo step', () => {
  const camera = { defaults: { position: [1, 5, -2], rotation: [70, 0, 0] }, sceneOrigin: () => [10, 0, -5] };
  registerGameAdapter({ ...editor.adapter, camera, scene: { entries: () => [], transformEntry() {} } });
  editor.level = { Grid: { Columns: 1, Rows: 1, CellSize: 1 }, Items: [] };
  editor.settings.camera = undefined; editor.history.clear();
  const hook = sceneHook(), e = hook.entries(editor.level)[0];
  assert.deepEqual(e.pos, [11, 5, -7]);
  const session = new EditSession('Camera move', [e]);
  session.apply([{ key: 'camera:game', patch: { pos: [14, 7, -8], rot: [60, 15, 5] } }]);
  session.end();
  assert.deepEqual(editor.settings.camera.position, [4, 7, -3]);
  assert.deepEqual(editor.settings.camera.rotation, [60, 15, 5]);
  assert.equal(editor.history.undoStack.length, 1);
  editor.undo(); assert.deepEqual(hook.entries(editor.level)[0].pos, e.pos);
  editor.redo(); assert.deepEqual(hook.entries(editor.level)[0].pos, [14, 7, -8]);
});

test('studio preview overrides do not replace the canonical export bank or authored document', () => {
  const original = { id: 'original' }, alternate = { id: 'preview' }, doc = { nineSlice: { panel: [1,2,3,4] } };
  editor.assets = { bank: original };
  registerGameAdapter({ ...editor.adapter, studio: { previewBank: () => alternate, previewUiDoc: (d) => ({ ...d, preview: true }) } });
  assert.equal(previewBank(), alternate); assert.equal(editor.assets.bank, original);
  assert.equal(previewUiDoc(doc).preview, true); assert.equal(doc.preview, undefined);
});
