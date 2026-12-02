import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { openStudio } from './studio_test.mjs';
const file = 'scratch/realtime-mock.html';
const build = spawnSync(process.execPath, ['build/build.mjs', '--fast', '--quiet', '--game', 'src/game-mock/index.js', '--out', file], { encoding: 'utf8' });
assert.equal(build.status, 0, build.stdout + build.stderr);
const s = await openStudio({ file, level: '1', lang: 'en' });
try {
  await s.ev(() => __studio.run('scene.mode.3d')); await s.settle(200);
  const original = await s.ev(() => JSON.stringify(__studio.level));
  assert.equal(await s.page.locator('[data-sc="realtime-update"]').getAttribute('aria-pressed'), 'false');
  await s.page.locator('[data-sc="realtime-update"]').click(); await s.settle(300);
  const first = await s.ev(() => JSON.stringify(__studio.service('scene').view().playback.sim.snapshot()));
  await s.settle(300);
  assert.notEqual(await s.ev(() => JSON.stringify(__studio.service('scene').view().playback.sim.snapshot())), first);
  assert.equal(await s.ev(() => JSON.stringify(__studio.level)), original);
  await s.ev(() => {
    const service = __studio.service('playtest'), view = __studio.service('scene').view();
    window.__oldRuntime = service.runtime; window.__oldUpdate = view.gr.update;
    service.runtime = () => ({ sim: { snapshot: () => ({ time: 1234 }) } });
    view.gr.update = (dt, snap) => { window.__sceneSnapshot = snap; };
  });
  await s.settle(100); assert.equal(await s.ev(() => __sceneSnapshot.time), 1234);
  await s.ev(() => { __studio.service('playtest').runtime = __oldRuntime; __studio.service('scene').view().gr.update = __oldUpdate; });
  await s.page.locator('[data-sc="realtime-update"]').click();
  assert.equal(await s.ev(() => __studio.service('scene').view().playback.sim), null);
  // Late renderer completions must not resurrect an old playback session.
  await s.ev(() => { const sc = __studio.service('scene'); sc.set({ realtime: true }); sc.set({ realtime: false }); });
  await s.settle(300); assert.equal(await s.ev(() => __studio.service('scene').view().playback.sim), null);
  await s.ev(() => { __studio.service('scene').set({ realtime: true }); __studio.run('scene.mode.flat'); });
  await s.settle(100); assert.equal(await s.ev(() => __studio.service('scene').view()), null);
  await s.ev(() => __studio.run('scene.mode.3d')); await s.settle(300);
  assert.ok(await s.ev(() => !!__studio.service('scene').view().playback.sim));
  assert.deepEqual(s.errors, []);
  console.log('PASS generic Scene playback: toggle, simulation, isolation, stale completion and remount');
} finally { await s.close(); }
