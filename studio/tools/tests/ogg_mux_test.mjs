// Ogg Opus muxer (src/app/modules/assets/ogg.mjs), pure node: the CRC against an independent bitwise implementation, page layout and lacing, a parser round trip of a
// whole file (header pages, sequence numbers, granule positions, last-page flag, every CRC), packets that need several lacing values.   node tools/tests/ogg_mux_test.mjs
import { crc, oggPage, oggOpus, txt, FRAME } from '../../src/app/modules/assets/ogg.mjs';

let n = 0, all = 0;
const ok = (c, m) => { all++; if (c) n++; else console.log('FAIL ' + m); };

// ---- CRC: polynomial 0x04c11db7, init 0, MSB first, no final xor; independent bit-by-bit version
const slow = (u8) => { let r = 0; for (const b of u8) { r ^= b << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; r >>>= 0; } return r >>> 0; };
ok(crc(new Uint8Array(0)) === 0, 'crc of nothing is 0');
ok(crc(txt('123456789')) === 0x89a1897f, 'crc of "123456789" is the Ogg check value 0x89a1897f');
let seed = 7; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) & 255;
const blob = Uint8Array.from({ length: 5000 }, rnd);
ok(crc(blob) === slow(blob) && crc(blob.subarray(1, 977)) === slow(blob.subarray(1, 977)), 'table CRC equals the bitwise CRC on random data');

// ---- one page
const p1 = oggPage([Uint8Array.of(1, 2, 3), new Uint8Array(300).fill(9)], 0x1_0000_0005, 77, 3, 4);
ok(String.fromCharCode(...p1.subarray(0, 4)) === 'OggS' && p1[4] === 0 && p1[5] === 4, 'capture pattern, version 0, flag');
const dv1 = new DataView(p1.buffer);
ok(dv1.getUint32(6, true) === 5 && dv1.getUint32(10, true) === 1, 'granule is a 64 bit little endian value');
ok(dv1.getUint32(14, true) === 77 && dv1.getUint32(18, true) === 3, 'serial and page sequence');
ok(p1[26] === 3 && [...p1.subarray(27, 30)].join() === '3,255,45', 'lacing of 3 and 300 bytes = 3 | 255 45');
ok(p1.length === 27 + 3 + 303, 'page length = header + lacing + body');
const zeroed = p1.slice(); new DataView(zeroed.buffer).setUint32(22, 0, true);
ok(dv1.getUint32(22, true) === crc(zeroed), 'the page CRC is computed with the CRC field zeroed');
const p2 = oggPage([new Uint8Array(255)], 0, 1, 0, 0);
ok(p2[26] === 2 && p2[27] === 255 && p2[28] === 0, 'a packet of exactly 255 bytes ends with a 0 lacing value');

// ---- a whole file: parse it back
function parse(u8) {
  const pages = []; let o = 0;
  while (o < u8.length) {
    const dv = new DataView(u8.buffer, u8.byteOffset + o), nseg = u8[o + 26], lace = [...u8.subarray(o + 27, o + 27 + nseg)], body = lace.reduce((a, b) => a + b, 0), len = 27 + nseg + body;
    const raw = u8.slice(o, o + len); new DataView(raw.buffer).setUint32(22, 0, true);
    const packets = []; let q = o + 27 + nseg, cur = 0;
    for (const l of lace) { cur += l; if (l < 255) { packets.push(u8.slice(q, q + cur)); q += cur; cur = 0; } }
    pages.push({ magic: String.fromCharCode(...u8.subarray(o, o + 4)), flag: u8[o + 5], granule: dv.getUint32(6, true) + dv.getUint32(10, true) * 4294967296, serial: dv.getUint32(14, true), seq: dv.getUint32(18, true), crcOk: dv.getUint32(22, true) === crc(raw), packets, len });
    o += len;
  }
  return { pages, end: o };
}
const frames = Array.from({ length: 600 }, (_, i) => Uint8Array.from({ length: 20 + (i * 37) % 700 }, (_, k) => (i + k) & 255));   // 20..719 bytes: some need 3 lacing values
const file = oggOpus(frames, 2, 312);
const { pages, end } = parse(file);
ok(end === file.length, 'the pages tile the file exactly');
ok(pages.every((p) => p.magic === 'OggS' && p.crcOk && p.serial === 1), 'every page has the capture pattern, a valid CRC and one serial');
ok(pages.every((p, i) => p.seq === i), 'page sequence numbers 0, 1, 2 ...');
ok(pages[0].flag === 2 && pages[0].granule === 0 && pages.slice(1, -1).every((p) => p.flag === 0) && pages[pages.length - 1].flag === 4, 'first page flag 2, last page flag 4');
const h = pages[0].packets[0], hv = new DataView(h.buffer);
ok(h.length === 19 && String.fromCharCode(...h.subarray(0, 8)) === 'OpusHead' && h[8] === 1 && h[9] === 2 && hv.getUint16(10, true) === 312 && hv.getUint32(12, true) === 48000 && h[18] === 0, 'OpusHead: version 1, 2 channels, pre-skip 312, 48000 Hz, mapping 0');
const tg = pages[1].packets[0], tv = new DataView(tg.buffer);
ok(String.fromCharCode(...tg.subarray(0, 8)) === 'OpusTags' && String.fromCharCode(...tg.subarray(12, 12 + tv.getUint32(8, true))) === 'studiocore' && tv.getUint32(12 + tv.getUint32(8, true), true) === 0, 'OpusTags: vendor string, no comments');
const data = pages.slice(2).flatMap((p) => p.packets);
ok(data.length === frames.length && data.every((p, i) => p.length === frames[i].length && p.every((b, k) => b === frames[i][k])), 'the audio packets come back byte for byte, in order');
ok(pages[pages.length - 1].granule === 312 + frames.length * FRAME, `the last granule = pre-skip + 960 x frames (${pages[pages.length - 1].granule})`);
ok(pages.slice(2).every((p, i, a) => i === 0 || p.granule > a[i - 1].granule) && pages.slice(2).every((p) => p.packets.length >= 1 && p.packets.reduce((s, x) => s + Math.floor(x.length / 255) + 1, 0) <= 255), 'granules grow, no page has more than 255 lacing values');

// ---- degenerate input
ok(parse(oggOpus([], 1)).pages.length === 2, 'no audio packets: only the two header pages');
ok(parse(oggOpus([Uint8Array.of(1)], 1)).pages[2].flag === 4, 'one packet: it sits on a last page');
let threw = false; try { oggOpus([new Uint8Array(255 * 255)], 1); } catch (e) { threw = /does not fit/.test(e.message); }
ok(threw, 'a packet that cannot fit one page throws instead of looping');

console.log(`${n === all ? 'PASS' : 'FAIL'} ${n}/${all} checks`);
process.exit(n === all ? 0 : 1);
