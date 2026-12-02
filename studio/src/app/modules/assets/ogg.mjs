// Minimal Ogg Opus muxer (RFC 3533 pages, RFC 7845 OpusHead / OpusTags). Pure: no DOM, no WebCodecs, runs in node (tools/tests/ogg_mux_test.mjs).
// The packets come from a WebCodecs AudioEncoder (src/app/modules/assets/fx.js): Opus frames of 20 ms at 48 kHz.
export const FRAME = 960;   // samples of one 20 ms Opus frame at 48 kHz

const TABLE = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; t[i] = r >>> 0; } return t; })();
/** the Ogg page checksum: CRC-32 with polynomial 0x04c11db7, initial value 0, no reflection, no final xor */
export const crc = (u8) => { let c = 0; for (let i = 0; i < u8.length; i++) c = ((c << 8) ^ TABLE[((c >>> 24) ^ u8[i]) & 255]) >>> 0; return c; };
export const txt = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

/** one Ogg page; packets = [Uint8Array], granule = absolute sample position at the end of the page, flag: 2 = first page, 4 = last page */
export function oggPage(packets, granule, serial, seq, flag) {
  const lace = [];
  for (const p of packets) { let n = p.length; while (n >= 255) { lace.push(255); n -= 255; } lace.push(n); }
  const body = packets.reduce((a, p) => a + p.length, 0), out = new Uint8Array(27 + lace.length + body), dv = new DataView(out.buffer);
  out.set([0x4f, 0x67, 0x67, 0x53, 0, flag]); dv.setUint32(6, granule >>> 0, true); dv.setUint32(10, Math.floor(granule / 4294967296), true);
  dv.setUint32(14, serial, true); dv.setUint32(18, seq, true); out[26] = lace.length; out.set(lace, 27);
  let o = 27 + lace.length; for (const p of packets) { out.set(p, o); o += p.length; }
  dv.setUint32(22, crc(out), true);
  return out;
}

/** Opus packets (20 ms each) -> the bytes of an Ogg Opus file; preSkip = samples the decoder drops at the start (from the encoder's OpusHead, 312 by default) */
export function oggOpus(packets, ch, preSkip = 312, vendorName = 'studiocore') {
  const head = new Uint8Array(19), hv = new DataView(head.buffer); head.set(txt('OpusHead')); head[8] = 1; head[9] = ch; hv.setUint16(10, preSkip, true); hv.setUint32(12, 48000, true);
  const vendor = txt(vendorName), tags = new Uint8Array(8 + 4 + vendor.length + 4), tv = new DataView(tags.buffer); tags.set(txt('OpusTags')); tv.setUint32(8, vendor.length, true); tags.set(vendor, 12);
  const pages = [oggPage([head], 0, 1, 0, 2), oggPage([tags], 0, 1, 1, 0)];
  let seq = 2, i = 0, granule = preSkip;
  while (i < packets.length) {
    const grp = []; let segs = 0;
    while (i < packets.length && segs + Math.floor(packets[i].length / 255) + 1 <= 255) { segs += Math.floor(packets[i].length / 255) + 1; grp.push(packets[i++]); granule += FRAME; }
    if (!grp.length) throw new Error('ogg: an Opus packet does not fit one page');
    pages.push(oggPage(grp, granule, 1, seq++, i >= packets.length ? 4 : 0));
  }
  const out = new Uint8Array(pages.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of pages) { out.set(p, o); o += p.length; }
  return out;
}
