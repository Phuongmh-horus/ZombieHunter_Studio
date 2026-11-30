import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ScenePlayback } from '../../src/app/modules/scene/playback.mjs';

test('scene playback uses an isolated fixed-step simulation and releases it on reset', () => {
  const compiled = { x: 4 }, settings = { seed: 12, game: { speed: 3 } };
  let disposed = 0, ticks = 0, options;
  const adapter = { createSim(c, o) {
    options = o; c.x = 99; o.options.settings.game.speed = 99;
    return { step(dt) { assert.equal(dt, 0.02); ticks++; }, snapshot: () => ({ ticks }), dispose() { disposed++; } };
  } };
  const p = new ScenePlayback();
  p.reset(adapter, compiled, settings);
  assert.equal(options.seed, 12);
  assert.equal(options.options.mode, 'playable');
  assert.equal(compiled.x, 4); assert.equal(settings.game.speed, 3);
  assert.equal(p.advance(0.01).ticks, 0);
  assert.equal(p.advance(0.03).ticks, 2);
  p.reset(adapter, compiled, settings);
  assert.equal(disposed, 1);
  p.dispose(); assert.equal(disposed, 2);
  assert.equal(p.advance(1), null);
});

test('long frames are bounded and playback can restart without carrying elapsed time', () => {
  let n = 0;
  const a = { createSim: () => ({ step() { n++; }, snapshot: () => n }) };
  const p = new ScenePlayback(); p.reset(a, {}, {});
  assert.equal(p.advance(9), 5);
  p.advance(0.01); p.reset(a, {}, {});
  assert.equal(p.advance(0.01), 5);
});
