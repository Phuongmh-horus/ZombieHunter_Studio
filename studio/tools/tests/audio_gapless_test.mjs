// optimizedAsset must keep LAME's gapless tag: a gun shot that gains leading silence stutters at full fire rate.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { optimizedAsset } from '../../pipeline/pack/optimized-assets.mjs';

const path = 'unity/production/audio/weapon_M249_new-0bde0f.mp3';
const out = await optimizedAsset(path, readFileSync(new URL('../../data/' + path, import.meta.url)));
const pcm = execFileSync('ffmpeg', ['-v', 'quiet', '-i', 'pipe:0', '-f', 's16le', '-ac', '1', '-ar', '48000', 'pipe:1'], { input: out, maxBuffer: 1 << 24 });
const a = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length >> 1);
const leadMs = a.findIndex((x) => Math.abs(x) > 300) / 48;
if (!(leadMs >= 0 && leadMs < 2)) { console.log(`FAIL lead silence ${leadMs} ms`); process.exit(1); }
console.log(`PASS lead silence ${leadMs.toFixed(1)} ms`);
