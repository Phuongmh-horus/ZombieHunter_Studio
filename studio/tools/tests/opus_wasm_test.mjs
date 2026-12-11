// test_all: timeout=60
// The Opus encoder without WebCodecs (src/app/modules/assets/opus-wasm.js, libopus in WebAssembly): bundled the way the studio build does (.wasm inlined), then it encodes a
// stereo / mono tone and the packet count, the bitrate and a round trip through the Ogg muxer are checked.   node tools/tests/opus_wasm_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'opuswasm-'));
await build({ entryPoints: [path.join(root, 'src/app/modules/assets/opus-wasm.js')], bundle: true, platform: 'node', format: 'cjs', loader: { '.wasm': 'binary' }, outfile: path.join(dir, 'o.cjs'), logLevel: 'error' });
const { encodeOpusWasm } = (await import(pathToFileURL(path.join(dir, 'o.cjs')).href)).default;
const { oggOpus } = await import(pathToFileURL(path.join(root, 'src/app/modules/assets/ogg.mjs')).href);

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok   ' + m); };
const N = 48000 * 2, tone = (f) => Float32Array.from({ length: N }, (_, i) => 0.5 * Math.sin(2 * Math.PI * f * i / 48000));
for (const [ch, kbps] of [[2, 48], [1, 24], [1, 8]]) {
  const packets = await encodeOpusWasm(ch === 2 ? [tone(440), tone(660)] : [tone(440)], ch, kbps);
  const bytes = packets.reduce((a, p) => a + p.length, 0), rate = bytes * 8 / 2000;
  ok(packets.length === Math.ceil(N / 960), `${ch} ch ${kbps} kbps: one packet per 20 ms (${packets.length})`);
  ok(rate > kbps * 0.4 && rate < kbps * 1.4, `${ch} ch ${kbps} kbps: bitrate ${rate.toFixed(1)} kbps`);
  const ogg = oggOpus(packets, ch, 312);
  ok(Buffer.from(ogg.subarray(0, 4)).toString() === 'OggS' && Buffer.from(ogg.subarray(28, 36)).toString() === 'OpusHead', `${ch} ch ${kbps} kbps: Ogg Opus container`);
  // decoded by ffmpeg when it is installed: the tone must come back at its level (a wrong PCM layout gives noise louder than the input)
  const f = path.join(dir, `t${ch}_${kbps}.ogg`); fs.writeFileSync(f, ogg);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-'], { maxBuffer: 1 << 28 });
  if (!r.error && r.status === 0) {
    const d = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 2); let pk = 0;
    for (let i = 5000; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
    ok(pk > 0.3 && pk < 0.8, `${ch} ch ${kbps} kbps: decodes to a clean tone (peak ${pk.toFixed(2)})`);
  } else console.log('skip ffmpeg decode check (ffmpeg not installed)');
}
fs.rmSync(dir, { recursive: true, force: true });
console.log(`PASS ${n} checks`);
