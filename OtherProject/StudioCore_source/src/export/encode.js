// Binary -> text codecs for embedding the asset pack in HTML (browser + Node, no Buffer / no node APIs).
//   base64  : universal, +33 %
//   base85  : +25 %. Alphabet = printable ASCII 35..126 without  $ & ' < > \ `  (85 symbols), so the text is safe inside <script> blocks
//             and inside "double quoted" JS strings (no escapes, no '</script', no '<!--').
// The decoder (fromBase85) is also what the in-ad entry bundles.

const A85 = (() => {
  let s = '';
  for (let c = 35; c <= 126; c++) if (![36, 38, 39, 60, 62, 92, 96].includes(c)) s += String.fromCharCode(c);
  return s;
})();
export const BASE85_ALPHABET = A85;

const REV85 = (() => { const t = new Int16Array(128).fill(-1); for (let i = 0; i < 85; i++) t[A85.charCodeAt(i)] = i; return t; })();

export function toBase64(u8) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}

export function toBase85(u8) {
  const n = u8.length, full = n - (n % 4);
  const out = new Array(Math.ceil(n / 4) * 5);
  let o = 0;
  for (let i = 0; i < full; i += 4) {
    let v = ((u8[i] << 24) | (u8[i + 1] << 16) | (u8[i + 2] << 8) | u8[i + 3]) >>> 0;
    const c4 = v % 85; v = (v - c4) / 85; const c3 = v % 85; v = (v - c3) / 85; const c2 = v % 85; v = (v - c2) / 85; const c1 = v % 85; const c0 = (v - c1) / 85;
    out[o++] = A85[c0] + A85[c1] + A85[c2] + A85[c3] + A85[c4];
  }
  const rest = n - full;
  if (rest) {
    let v = 0;
    for (let k = 0; k < 4; k++) v = v * 256 + (k < rest ? u8[full + k] : 0);
    const c4 = v % 85; v = (v - c4) / 85; const c3 = v % 85; v = (v - c3) / 85; const c2 = v % 85; v = (v - c2) / 85; const c1 = v % 85; const c0 = (v - c1) / 85;
    out[o++] = (A85[c0] + A85[c1] + A85[c2] + A85[c3] + A85[c4]).slice(0, rest + 1);
  }
  return out.slice(0, o).join('');
}

/** inverse of toBase85 (whitespace is ignored) */
export function fromBase85(str) {
  const t = REV85;
  const s = str.replace(/\s+/g, '');
  const n = s.length, groups = Math.floor(n / 5), rest = n - groups * 5;
  const out = new Uint8Array(groups * 4 + (rest ? rest - 1 : 0));
  let o = 0, i = 0;
  for (let g = 0; g < groups; g++, i += 5) {
    const v = (((t[s.charCodeAt(i)] * 85 + t[s.charCodeAt(i + 1)]) * 85 + t[s.charCodeAt(i + 2)]) * 85 + t[s.charCodeAt(i + 3)]) * 85 + t[s.charCodeAt(i + 4)];
    out[o++] = (v >>> 24) & 255; out[o++] = (v >>> 16) & 255; out[o++] = (v >>> 8) & 255; out[o++] = v & 255;
  }
  if (rest) {
    let v = 0;
    for (let k = 0; k < 5; k++) v = v * 85 + (k < rest ? t[s.charCodeAt(i + k)] : 84);
    for (let k = 0; k < rest - 1; k++) out[o++] = (v >>> (24 - 8 * k)) & 255;
  }
  return out;
}
