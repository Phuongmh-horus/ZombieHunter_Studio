// MP4 / WebM muxers for the Recorder (WebCodecs output -> one file). Pure (no DOM): the browser and tools/tests/recorder_test.mjs share them.
// Based on the portable video-recorder-4k module (BusSand01 mp4-mux / webm-mux, one video track), plus ONE audio track:
//   MP4  video H.264 (avcC) + audio AAC-LC ('mp4a' + esds) or Opus ('Opus' + dOps).   Layout: ftyp | mdat (video chunk, audio chunk) | moov.
//   WebM video VP8 + audio Opus (A_OPUS).                                             Layout: EBML | Segment { Info, Tracks, Cues, Clusters }.
// Samples: { data: Uint8Array, key: boolean, tsUs, durUs }. Audio: { codec: 'aac' | 'opus', sampleRate, channels, config?: Uint8Array (AAC
// AudioSpecificConfig / OpusHead from AudioEncoder decoderConfig.description), samples }.

const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0) & 255);
const u16 = (n) => [(n >>> 8) & 255, n & 255];
const u24 = (n) => [(n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const zeros = (n) => new Array(n).fill(0);
const bytes = (p) => (p instanceof Uint8Array ? p : Uint8Array.from(p));
export function concat(parts) {
  const list = parts.map(bytes);
  const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of list) { out.set(p, o); o += p.length; }
  return out;
}
function box(type, ...parts) {
  const body = concat(parts), out = new Uint8Array(8 + body.length);
  new DataView(out.buffer).setUint32(0, out.length);
  out.set(ascii(type), 4); out.set(body, 8);
  return out;
}
const fullBox = (type, version, flags, ...parts) => box(type, [version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255], ...parts);
const MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].flatMap(u32);
/** run-length [count, delta] of the sample durations */
const runs = (ds) => { const out = []; for (const d of ds) { if (out.length && out[out.length - 1][1] === d) out[out.length - 1][0]++; else out.push([1, d]); } return out; };
const desc = (tag, body) => { const l = body.length; return [tag, 0x80 | ((l >> 21) & 127), 0x80 | ((l >> 14) & 127), 0x80 | ((l >> 7) & 127), l & 127, ...body]; };   // MPEG-4 descriptor, 4-byte length

/** OpusHead (RFC 7845, little endian) fields; a missing / odd head gives the usual encoder values */
export function opusHead(head, channels = 2, sampleRate = 48000) {
  const ok = head && head.length >= 19 && String.fromCharCode(...head.slice(0, 8)) === 'OpusHead';
  const dv = ok ? new DataView(head.buffer, head.byteOffset, head.byteLength) : null;
  return { channels: ok ? head[9] : channels, preSkip: ok ? dv.getUint16(10, true) : 312, rate: ok ? dv.getUint32(12, true) : sampleRate };
}
/** a minimal OpusHead (CodecPrivate of A_OPUS) */
export function makeOpusHead(channels = 2, sampleRate = 48000, preSkip = 312) {
  const b = new Uint8Array(19), dv = new DataView(b.buffer);
  b.set(ascii('OpusHead')); b[8] = 1; b[9] = channels; dv.setUint16(10, preSkip, true); dv.setUint32(12, sampleRate, true); dv.setInt16(16, 0, true); b[18] = 0;
  return b;
}

/**
 * @param {{ width, height, fps, avcC: Uint8Array, samples, audio? }} o  video samples with `durUs` everywhere = variable rate (1 MHz clock)
 * @returns {Uint8Array} a complete .mp4 file
 */
export function muxMp4({ width, height, fps, avcC, samples, audio = null }) {
  if (!samples.length) throw new Error('muxMp4: no samples');
  if (!avcC || !avcC.length) throw new Error('muxMp4: missing avcC (decoder description)');
  const A = audio && audio.samples && audio.samples.length ? audio : null;
  const n = samples.length, variable = samples.every((s) => Number.isFinite(s.durUs) && s.durUs > 0);
  const vScale = variable ? 1e6 : Math.round(fps * 1000);
  const vDur = samples.map((s) => (variable ? Math.round(s.durUs) : 1000)), vTotal = vDur.reduce((a, b) => a + b, 0);
  const aScale = A ? A.sampleRate : 1, aDur = A ? A.samples.map((s) => Math.max(1, Math.round((s.durUs || 0) * A.sampleRate / 1e6))) : [];
  const aTotal = aDur.reduce((a, b) => a + b, 0);
  const movieMs = Math.max(Math.round(vTotal * 1000 / vScale), A ? Math.round(aTotal * 1000 / aScale) : 0);
  const vData = concat(samples.map((s) => s.data)), aData = A ? concat(A.samples.map((s) => s.data)) : new Uint8Array(0);
  const ftyp = box('ftyp', ascii('isom'), u32(0x200), ascii('isom'), ascii('iso2'), ascii('avc1'), ascii('mp41'));
  const dinf = () => box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1)));
  const trak = (id, tkhdRest, mdhdScale, mdhdDur, handler, name, mhd, stbl) => box('trak',
    fullBox('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(Math.round(mdhdDur * 1000 / mdhdScale)), zeros(8), ...tkhdRest),
    box('mdia', fullBox('mdhd', 0, 0, u32(0), u32(0), u32(mdhdScale), u32(mdhdDur), u16(0x55c4), u16(0)),
      fullBox('hdlr', 0, 0, u32(0), ascii(handler), zeros(12), ascii(name), [0]),
      box('minf', mhd, dinf(), stbl)));
  const buildMoov = (vOff, aOff) => {
    const avc1 = box('avc1', zeros(6), u16(1), u16(0), u16(0), zeros(12), u16(width), u16(height), u32(0x00480000), u32(0x00480000), u32(0), u16(1),
      zeros(32), u16(0x0018), u16(0xffff), box('avcC', avcC));
    const sync = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
    const vstbl = box('stbl', fullBox('stsd', 0, 0, u32(1), avc1),
      fullBox('stts', 0, 0, u32(runs(vDur).length), runs(vDur).flatMap(([c, d]) => [...u32(c), ...u32(d)])),
      fullBox('stss', 0, 0, u32(sync.length), sync.flatMap(u32)),
      fullBox('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)),
      fullBox('stsz', 0, 0, u32(0), u32(n), samples.flatMap((s) => u32(s.data.length))),
      fullBox('stco', 0, 0, u32(1), u32(vOff)));
    const tracks = [trak(1, [u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width * 65536), u32(height * 65536)], vScale, vTotal, 'vide', 'Recorder video',
      fullBox('vmhd', 0, 1, u16(0), zeros(6)), vstbl)];
    if (A) {
      const head = [zeros(6), u16(1), zeros(8), u16(A.channels), u16(16), u16(0), u16(0), u32((A.sampleRate & 0xffff) * 65536)];
      let entry;
      if (A.codec === 'opus') {
        const h = opusHead(A.config, A.channels, A.sampleRate);
        entry = box('Opus', ...head, box('dOps', [0, h.channels], u16(h.preSkip), u32(h.rate), u16(0), [0]));
      } else {
        const asc = Array.from(A.config || []);
        const dec = desc(0x04, [0x40, 0x15, ...u24(0), ...u32(A.bitrate || 0), ...u32(A.bitrate || 0), ...desc(0x05, asc)]);
        entry = box('mp4a', ...head, fullBox('esds', 0, 0, desc(0x03, [...u16(2), 0, ...dec, ...desc(0x06, [0x02])])));
      }
      const m = A.samples.length;
      const astbl = box('stbl', fullBox('stsd', 0, 0, u32(1), entry),
        fullBox('stts', 0, 0, u32(runs(aDur).length), runs(aDur).flatMap(([c, d]) => [...u32(c), ...u32(d)])),
        fullBox('stsc', 0, 0, u32(1), u32(1), u32(m), u32(1)),
        fullBox('stsz', 0, 0, u32(0), u32(m), A.samples.flatMap((s) => u32(s.data.length))),
        fullBox('stco', 0, 0, u32(1), u32(aOff)));
      tracks.push(trak(2, [u16(0), u16(0), u16(0x0100), u16(0), MATRIX, u32(0), u32(0)], aScale, aTotal, 'soun', 'Recorder audio',
        fullBox('smhd', 0, 0, u16(0), u16(0)), astbl));
    }
    const mvhd = fullBox('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(movieMs), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1));
    return box('moov', mvhd, ...tracks);
  };
  // chunk offsets are fixed-size fields: the moov length does not depend on them (measured once, built once for real)
  const probe = buildMoov(0, 0), vOff = ftyp.length + 8, aOff = vOff + vData.length;
  const moov = buildMoov(vOff, aOff);
  if (moov.length !== probe.length) throw new Error('muxMp4: moov size changed');
  return concat([ftyp, box('mdat', vData, aData), moov]);
}

// ---------------------------------------------------------------- WebM
const te = new TextEncoder();
const uint = (n, min = 1) => { const b = []; let v = n; while (v > 0 || b.length < min) { b.unshift(v % 256); v = Math.floor(v / 256); } return Uint8Array.from(b); };
function vint(n) {
  let len = 1;
  while (len < 8 && n >= 2 ** (7 * len) - 1) len++;
  const out = new Uint8Array(len);
  let v = n;
  for (let i = len - 1; i >= 0; i--) { out[i] = v % 256; v = Math.floor(v / 256); }
  out[0] |= 1 << (8 - len);
  return out;
}
const el = (id, ...parts) => { const body = concat(parts); return concat([uint(id), vint(body.length), body]); };
const f64 = (x) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, x); return b; };
const str = (s) => te.encode(s);

/**
 * @param {{ width, height, samples, audio? }} o  VP8 video; audio = Opus only
 * @returns {Uint8Array} a complete .webm file
 */
export function muxWebm({ width, height, samples, audio = null }) {
  if (!samples.length) throw new Error('muxWebm: no samples');
  const A = audio && audio.samples && audio.samples.length ? audio : null;
  if (A && A.codec !== 'opus') throw new Error('muxWebm: audio must be Opus');
  const ms = (us) => Math.round(us / 1000);
  const ends = [samples[samples.length - 1], ...(A ? [A.samples[A.samples.length - 1]] : [])].map((s) => s.tsUs + (s.durUs || 0));
  const durationMs = ms(Math.max(...ends));
  const ebml = el(0x1a45dfa3, el(0x4286, uint(1)), el(0x42f7, uint(1)), el(0x42f2, uint(4)), el(0x42f3, uint(8)), el(0x4282, str('webm')), el(0x4287, uint(4)), el(0x4285, uint(2)));
  const info = el(0x1549a966, el(0x2ad7b1, uint(1000000)), el(0x4489, f64(durationMs)), el(0x4d80, str('Recorder')), el(0x5741, str('Recorder')));
  const video = el(0xae, el(0xd7, uint(1)), el(0x73c5, uint(1)), el(0x83, uint(1)), el(0x86, str('V_VP8')), el(0xe0, el(0xb0, uint(width, 2)), el(0xba, uint(height, 2))));
  const tracksParts = [video];
  if (A) {
    const head = A.config && A.config.length >= 19 ? A.config : makeOpusHead(A.channels, A.sampleRate);
    tracksParts.push(el(0xae, el(0xd7, uint(2)), el(0x73c5, uint(2)), el(0x83, uint(2)), el(0x86, str('A_OPUS')), el(0x63a2, head),
      el(0x56aa, uint(6500000)), el(0x56bb, uint(80000000)), el(0xe1, el(0xb5, f64(A.sampleRate)), el(0x9f, uint(A.channels)))));
  }
  const tracks = el(0x1654ae6b, ...tracksParts);
  // every block in time order; a new cluster at each video key frame (and every 30 s): 16-bit relative timecodes never overflow
  const all = samples.map((s) => ({ ...s, track: 1 }));
  if (A) all.push(...A.samples.map((s) => ({ ...s, key: true, track: 2 })));
  all.sort((a, b) => a.tsUs - b.tsUs || a.track - b.track);
  const clusters = [];
  let cur = null;
  for (const s of all) {
    const t = ms(s.tsUs);
    if (!cur || (s.track === 1 && s.key) || t - cur.t0 > 30000) { cur = { t0: t, blocks: [] }; clusters.push(cur); }
    const rel = t - cur.t0;
    cur.blocks.push(el(0xa3, Uint8Array.from([0x80 | s.track, (rel >> 8) & 255, rel & 255, s.key ? 0x80 : 0]), s.data));
  }
  const clusterBytes = clusters.map((c) => el(0x1f43b675, el(0xe7, uint(c.t0)), ...c.blocks));
  const segHead = concat([info, tracks]);
  const cuesFor = (offsets) => el(0x1c53bb6b, ...clusters.map((c, i) => el(0xbb, el(0xb3, uint(c.t0)), el(0xb7, el(0xf7, uint(1)), el(0xf1, uint(offsets[i], 4))))));
  const probe = cuesFor(clusters.map(() => 0));
  let pos = segHead.length + probe.length;
  const offsets = clusterBytes.map((b) => { const p = pos; pos += b.length; return p; });
  const cues = cuesFor(offsets);
  if (cues.length !== probe.length) throw new Error('muxWebm: cues size changed');
  return concat([ebml, el(0x18538067, segHead, cues, ...clusterBytes)]);
}
