// Reference behaviour (kichban1-map3 / kichban2-map1): every shot of the three guns starts the moment its event is read, never
// scheduled ahead, and cuts the one before (ONE AudioSource). Layering shots or fading the old one out gives a flam at full fire rate.
import assert from 'node:assert/strict';
import { createGameAudio, SHOT_SOUND, SOUNDS } from '../../src/game/engine/audio.js';

class AudioTrace {
  constructor() { this.currentTime = 10; this.destination = {}; this.nodes = []; AudioTrace.current = this; }
  decodeAudioData() { return Promise.resolve({ duration: 0.7 }); }
  createGain() { return { gain: { value: 0 }, connect() {} }; }
  createBufferSource() {
    const node = { playbackRate: {}, connect(g) { return g; }, start(t) { this.at = t; this.started = true; }, stop(t) { this.until = t ?? 0; } };
    this.nodes.push(node);
    return node;
  }
  close() {}
}

globalThis.window = { AudioContext: AudioTrace, addEventListener() {}, removeEventListener() {} };
for (const [weapon, interval] of [['play_carbine', 0.16], ['play_lmg', 0.12], ['play_minigun', 0.08]]) {
  const key = SHOT_SOUND[weapon], id = SOUNDS[key].clips[0];
  const audio = createGameAudio({
    settings: { audio: { bgm: false } },
    bank: { has: () => true, json: async () => ({ clips: [{ id, tiers: { ad: { file: 'shot.mp3' } } }] }), bytes: async () => new Uint8Array(1) },
  });
  await new Promise((resolve) => setImmediate(resolve));
  const ctx = AudioTrace.current;
  const events = [0, 1, 2].map((i) => ({ type: 'shot', seq: i + 1, t: 1 + i * interval, weapon }));
  for (let i = 0; i < events.length; i++) { audio.update({ weapon, events: events.slice(0, i + 1), time: events[i].t }); ctx.currentTime += 0.13; }   // one shot per frame, the clock moves on (the LMG / minigun rate limits (8 / 10 per second, SOUNDS.rate) drop a shot closer than 0.1 s after the last one that played)
  assert.equal(ctx.nodes.length, 3, weapon);
  assert(ctx.nodes.every((n) => n.at === undefined || n.at === 0), weapon + ': started immediately');
  assert(ctx.nodes[0].until !== undefined && ctx.nodes[1].until !== undefined && ctx.nodes[2].until === undefined, weapon + ': each shot cuts the one before');
  audio.reset();
  assert.equal(ctx.nodes[2].until, 0, weapon + ': retry stops the last shot');
  audio.dispose();
}
console.log('PASS all three weapons: shots start at once and cut the previous one');
