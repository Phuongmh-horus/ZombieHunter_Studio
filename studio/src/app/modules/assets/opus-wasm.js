// Opus encoder without WebCodecs: libopus 1.4 compiled to WebAssembly (npm opusscript, MIT, build/COPYING.libopus), the wasm bytes inlined by the build.
// Used by assets/fx.js when the page has no AudioEncoder (plain HTTP = no secure context, Firefox, Safari). Same packets as WebCodecs: 20 ms frames at 48 kHz.
import factory from 'opusscript/build/opusscript_native_wasm.js';
import wasm from 'opusscript/build/opusscript_native_wasm.wasm';

const FRAME = 960, MAX_FRAME = 2880, MAX_PACKET = 1276 * 3, APP_AUDIO = 2049, CTL_BITRATE = 4002;
let ready = null;
const native = () => ready || (ready = (async () => { const m = factory({ wasmBinary: wasm }); await m.ready; return m; })());

/** true when the wasm module instantiates (it does everywhere WebAssembly runs) */
export const opusWasmReady = () => native().then(() => true, () => false);

/** pcm = [Float32Array] per channel (1 or 2) at 48 kHz -> Opus packets (Uint8Array, one per 20 ms; the last frame is zero padded) */
export async function encodeOpusWasm(pcm, ch, kbps) {
  const m = await native(), h = new m.OpusScriptHandler(48000, ch, APP_AUDIO);
  // The binding's calling convention (opusscript/index.js, which passes a Node Buffer): every BYTE of the little-endian int16 PCM sits in its own 16-bit slot, and the
  // native side packs them back in place. So the slots need 2 x 2 bytes per sample, and the pointer is the byte address of the first slot.
  const inLen = MAX_FRAME * ch * 2, inPtr = m._malloc(inLen * 2), outPtr = m._malloc(MAX_PACKET), packets = [];
  try {
    h._encoder_ctl(CTL_BITRATE, kbps * 1000);
    const N = pcm[0].length, i16 = new Int16Array(FRAME * ch);
    for (let s = 0; s < N; s += FRAME) {
      i16.fill(0);
      for (let c = 0; c < ch; c++) for (let i = 0, e = Math.min(FRAME, N - s); i < e; i++) { const v = Math.max(-1, Math.min(1, pcm[c][s + i])); i16[i * ch + c] = v < 0 ? v * 32768 : v * 32767; }
      const bytes = new Uint8Array(i16.buffer), view = m.HEAPU16.subarray(inPtr >> 1, (inPtr >> 1) + bytes.length);   // re-taken every frame: the wasm memory may have grown
      view.set(bytes);
      const len = h._encode(view.byteOffset, bytes.length, outPtr, FRAME);
      if (len < 0) throw new Error('Opus encode error ' + len);
      packets.push(m.HEAPU8.slice(outPtr, outPtr + len));
    }
  } finally { m.OpusScriptHandler.destroy_handler(h); m._free(inPtr); m._free(outPtr); }
  return packets;
}
