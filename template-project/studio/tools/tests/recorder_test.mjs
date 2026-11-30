// Recorder rules in node (no browser): validation of the stored state, recorder list, output size, bitrate, wildcard file names, the MP4 / WebM muxers.
//   node tools/tests/recorder_test.mjs
import { defaultRecorder, normalizeRecorder, loadRecorder, saveRecorder, addItem, removeItem, uniqueName, resolveSize, bitrate, expandWildcards, freeName, REC_KEY, MAX_ITEMS } from '../../src/app/modules/videoeditor/recorder.mjs';

import { muxMp4, muxWebm, opusHead, makeOpusHead } from '../../src/app/modules/videoeditor/mux.mjs';

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) n++; else process.exitCode = 1; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, m }; };

// ---- state
{
  const d = defaultRecorder();
  ok(eq(normalizeRecorder(undefined), d) && eq(normalizeRecorder('x'), d) && eq(normalizeRecorder({}), d), 'no / invalid input -> one Movie recorder, 30 fps, constant');
  ok(d.items.length === 1 && d.items[0].codec === 'mp4' && d.items[0].fileName === '<Recorder>_<Take>' && d.items[0].take === 1 && d.fps === 30, 'defaults: H.264 MP4, <Recorder>_<Take>, Take 1');
  const bad = normalizeRecorder({ fps: 50, playback: 'x', capFps: 0, items: [{ id: 'r1', name: '  ', on: 0, source: 'x', camId: 'bad', res: '999', codec: 'avi', quality: 'ultra', take: -4 }, { id: 'r1' }, { id: 'zz' }, 5] });
  const i = bad.items[0];
  ok(bad.fps === 30 && bad.playback === 'constant' && bad.capFps === true && bad.items.length === 1, 'bad fps / playback fall back, duplicate or bad ids dropped');
  ok(i.name === 'Movie' && i.source === 'game' && i.camId === 'c1' && i.res === 'game' && i.codec === 'mp4' && i.quality === 'med' && i.take === 1 && i.on === true, `bad item fields fall back (${JSON.stringify(i)})`);
  ok(normalizeRecorder({ fps: 90, items: [] }).items.length === 0, 'an explicitly empty list stays empty (the user deleted every recorder)');
  const full = { fps: 60, playback: 'variable', capFps: false, items: [{ id: 'r2', name: 'Cam 2', on: false, source: 'camera', camId: 'c2', res: '1080', flipY: true, codec: 'webm', quality: 'high', audio: false, fileName: '<Date>_<Take>', take: 7 }] };
  ok(eq(normalizeRecorder(full), full) && eq(normalizeRecorder(normalizeRecorder(full)), full), 'a valid state is kept as it is (idempotent)');
  const s = store();
  ok(saveRecorder(s, full) && s.m.has(REC_KEY) && REC_KEY === 'zombie_hunter.recorder.v1' && eq(loadRecorder(s), full), 'save then load round-trips under zombie_hunter.recorder.v1');
  ok(eq(loadRecorder(store({ [REC_KEY]: '{x' })), d) && saveRecorder({ setItem() { throw new Error('quota'); } }, full) === false && eq(loadRecorder(undefined), d), 'broken JSON / failing storage never throws');
}

// ---- list
{
  const r = defaultRecorder(), r2 = addItem(r, null), r3 = addItem(r2, null);
  ok(eq(r3.items.map((x) => x.name), ['Movie', 'Movie (1)', 'Movie (2)']) && eq(r3.items.map((x) => x.id), ['r1', 'r2', 'r3']) && r.items.length === 1, 'Add Recorder: Movie, Movie (1), Movie (2); the input is untouched');
  const dup = addItem(r3, { ...r3.items[1], take: 9 });
  ok(dup.items.at(-1).name === 'Movie (3)' && dup.items.at(-1).take === 1 && dup.items.at(-1).codec === r3.items[1].codec, 'Duplicate: a free name, Take back to 1, the other settings copied');
  ok(eq(removeItem(r3, 'r2').items.map((x) => x.id), ['r1', 'r3']) && uniqueName(removeItem(r3, 'r2').items) === 'Movie (1)', 'Delete frees the name');
  let big = r; for (let k = 1; k < MAX_ITEMS; k++) big = addItem(big, null);
  ok(addItem(big, null) === null, 'no more than MAX_ITEMS');
}

// ---- size, bitrate
{
  ok(eq(resolveSize('game', 291, 517), [292, 518]), 'Use Game View keeps the frame (even numbers for H.264)');
  ok(eq(resolveSize('1080', 270, 480), [1080, 1920]) && eq(resolveSize('720', 480, 270), [1280, 720]), 'a resolution is the SHORT side, the aspect is kept (portrait 1080x1920, landscape 1280x720)');
  ok(eq(resolveSize('2160', 400, 400), [2160, 2160]) && eq(resolveSize('240', 270, 480), [240, 426]), '4K square, 240p portrait');
  ok(eq(resolveSize('game', 0, 0), [2, 2]), 'a missing frame never gives 0');
  ok(eq(resolveSize('2160', 270, 479), [2160, 3840]) && eq(resolveSize('2160', 481, 270), [3840, 2160]) && eq(resolveSize('1080', 300, 400), [1080, 1440]), 'a frame a pixel off 9:16 gives exact 4K; 3:4 kept');
  ok(bitrate(1080, 1920, 30, 'med') === 6220800 && bitrate(1080, 1920, 30, 'low') < bitrate(1080, 1920, 30, 'high'), 'bitrate = pixels x fps x quality factor');
  ok(bitrate(16, 16, 24, 'low') === 1e6 && bitrate(3840, 2160, 90, 'high') === 80e6, 'bitrate stays within 1..80 Mbps');
}


// ---- wildcards
{
  const ctx = { recorder: 'Movie (1)', take: 3, date: new Date('2026-03-04T05:06:07Z'), project: 'Pirate Gold: Rush', product: 'PGR', scene: 'Level 1', resolution: '1080p', camera: 'Camera 2', fps: 30 };
  ok(expandWildcards('<Recorder>_<Take>', ctx) === 'Movie_(1)_003', 'default template: name and 3-digit take');
  ok(expandWildcards('<Date>_<Time>', ctx) === '2026-03-04_05-06-07', 'date and time');
  ok(expandWildcards('<Project>-<Product>-<Scene>-<Resolution>-<Camera>-<Frame Rate>', ctx) === 'Pirate_Gold_Rush-PGR-Level_1-1080p-Camera_2-30', 'every wildcard');
  ok(expandWildcards('<take>|<TAKE >', ctx) === '003003' && expandWildcards('a<Nope>b', ctx) === 'ab', 'wildcards ignore case and spaces inside; unknown ones vanish');
  const dirty = expandWildcards('../x\y:z?*', ctx), dirty2 = expandWildcards('a/b\c', ctx);
  ok(dirty === 'xyz' && dirty2 === 'abc', 'path characters are removed (the leading dots too)');
  ok(expandWildcards('   ', ctx) === 'Movie_(1)' && expandWildcards('Trận Hải Tặc', ctx) === 'Tran_Hai_Tac', 'nothing left -> the recorder name; accents dropped');
  ok(expandWildcards('x'.repeat(300), ctx).length === 100, 'long names are cut');
}
// ---- muxers (WebCodecs output -> file): one video track + one audio track
{
  const boxes = (b, from = 0, to = b.length) => { const out = []; for (let o = from; o + 8 <= to;) { const sz = new DataView(b.buffer, b.byteOffset + o).getUint32(0); out.push({ type: String.fromCharCode(...b.slice(o + 4, o + 8)), o, sz }); if (sz < 8) break; o += sz; } return out; };
  const find = (b, path, from = 0, to = b.length) => { const [h, ...rest] = path; const hit = boxes(b, from, to).filter((x) => x.type === h); return rest.length ? hit.flatMap((x) => find(b, rest, x.o + 8 + (['stsd'].includes(h) ? 8 : 0), x.o + x.sz)) : hit; };
  const vs = [0, 1, 2].map((i) => ({ data: Uint8Array.from([0xa0 + i, 1, 2, 3]), key: i === 0, tsUs: i * 33333, durUs: 33333 }));
  const as = [0, 1, 2, 3].map((i) => ({ data: Uint8Array.from([0xc0 + i, 9]), tsUs: i * 21333, durUs: 21333 }));
  const avcC = Uint8Array.from([1, 0x64, 0, 0x28, 0xff]);
  const mp4 = muxMp4({ width: 2160, height: 3840, fps: 30, avcC, samples: vs.map(({ data, key }) => ({ data, key })), audio: { codec: 'aac', sampleRate: 48000, channels: 2, config: Uint8Array.from([0x11, 0x90]), bitrate: 192000, samples: as } });
  ok(eq(boxes(mp4).map((x) => x.type), ['ftyp', 'mdat', 'moov']), 'mp4: ftyp | mdat | moov');
  const traks = find(mp4, ['moov', 'trak']);
  ok(traks.length === 2, 'mp4: a video and an audio track');
  const stco = find(mp4, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stco']).map((x) => new DataView(mp4.buffer, x.o + 16).getUint32(0));
  ok(mp4[stco[0]] === 0xa0 && mp4[stco[1]] === 0xc0, 'mp4: each chunk offset points at its first sample');
  ok(find(mp4, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'mp4a']).length === 1 && find(mp4, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'avc1']).length === 1, 'mp4: avc1 + mp4a sample entries');
  const hd = find(mp4, ['moov', 'trak', 'mdia', 'hdlr']).map((x) => String.fromCharCode(...mp4.slice(x.o + 16, x.o + 20)));
  ok(eq(hd, ['vide', 'soun']), 'mp4: handlers vide + soun');
  const mvhd = find(mp4, ['moov', 'mvhd'])[0], dv = new DataView(mp4.buffer, mvhd.o);
  ok(dv.getUint32(24) === 100 && dv.getUint32(mvhd.sz - 4) === 3, 'mp4: movie length = the longer track (100 ms), next track id 3');
  const opus = muxMp4({ width: 16, height: 16, fps: 30, avcC, samples: vs, audio: { codec: 'opus', sampleRate: 48000, channels: 2, config: makeOpusHead(2, 48000, 312), samples: as } });
  ok(find(opus, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'Opus']).length === 1, 'mp4: Opus sample entry when the browser has no AAC encoder');
  ok(eq(opusHead(makeOpusHead(1, 44100, 100)), { channels: 1, preSkip: 100, rate: 44100 }) && opusHead(null).preSkip === 312, 'OpusHead round trip, defaults without one');
  const noAudio = muxMp4({ width: 16, height: 16, fps: 30, avcC, samples: vs.map(({ data, key }) => ({ data, key })) });
  ok(find(noAudio, ['moov', 'trak']).length === 1, 'mp4 without audio: one track');
  const webm = muxWebm({ width: 2160, height: 3840, samples: vs, audio: { codec: 'opus', sampleRate: 48000, channels: 2, samples: as } });
  const txt = String.fromCharCode(...webm);
  ok(webm[0] === 0x1a && webm[1] === 0x45 && txt.includes('V_VP8') && txt.includes('A_OPUS') && txt.includes('OpusHead'), 'webm: VP8 + Opus tracks (OpusHead made when the encoder gave none)');
  let threw = false; try { muxWebm({ width: 2, height: 2, samples: vs, audio: { codec: 'aac', sampleRate: 48000, channels: 2, samples: as } }); } catch (e) { threw = true; }
  ok(threw, 'webm refuses AAC');
}
// ---- output folder: a file is never written over another
{
  const have = new Set(['Movie_001.mp4', 'Movie_001 (1).mp4']);
  const taken = async (x) => have.has(x);
  ok(await freeName(taken, 'Movie_002.mp4') === 'Movie_002.mp4', 'a free name is kept');
  ok(await freeName(taken, 'Movie_001.mp4') === 'Movie_001 (2).mp4', 'a taken name gets the first free (n) before the extension');
  ok(await freeName(async () => false, 'noext') === 'noext' && await freeName(async (x) => x === 'noext', 'noext') === 'noext (1)', 'a name without extension');
}
console.log(`recorder_test ${n}/${all}`);
