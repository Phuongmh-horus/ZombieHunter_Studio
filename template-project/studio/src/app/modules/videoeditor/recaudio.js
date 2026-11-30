// Recorder sound: the game reports every sound it plays (game.audio.tap, see src/game/*/audio.js) and the recorder stamps it with the VIDEO
// time of the frame being made. At STOP the log is mixed offline (OfflineAudioContext) and encoded (WebCodecs AudioEncoder), so the sound
// matches the picture even when a 4K constant-rate take runs slower than real time. Browser only (WebAudio + WebCodecs).
export const RATE = 48000;

/** the sound log of a take: add(event, videoSeconds); render(seconds) -> AudioBuffer (stereo, 48 kHz) */
export function createAudioLog() {
  const evs = [];
  let loop = null;
  return {
    add(e, t) {
      if (!e) return;
      t = Number.isFinite(t) && t > 0 ? t : 0;   // a non-finite time would make AudioBufferSourceNode.start throw at STOP
      if (e.loop === true) { if (loop) evs.push({ ...loop, t1: t }); loop = { buffer: e.buffer, gain: e.gain, t0: t, loop: true }; }
      else if (e.loop === false) { if (loop) evs.push({ ...loop, t1: t }); loop = null; }
      else if (e.buffer) evs.push({ buffer: e.buffer, gain: e.gain, rate: e.rate || 1, t });
    },
    get count() { return evs.length + (loop ? 1 : 0); },
    async render(seconds) {
      if (loop) { evs.push({ ...loop, t1: seconds }); loop = null; }
      const oc = new OfflineAudioContext(2, Math.max(1, Math.ceil(seconds * RATE)), RATE);
      for (const e of evs) {
        const s = oc.createBufferSource(), g = oc.createGain();
        s.buffer = e.buffer; g.gain.value = Math.max(0, e.gain ?? 1);
        s.connect(g); g.connect(oc.destination);
        if (e.loop) { s.loop = true; s.start(Math.max(0, e.t0)); s.stop(Math.max(e.t0, e.t1)); } else { s.playbackRate.value = e.rate; s.start(Math.max(0, e.t)); }
      }
      return oc.startRendering();
    },
  };
}

/** the AudioEncoder config for a container: MP4 = AAC-LC (else Opus in MP4), WebM = Opus; null when this browser has none */
export async function pickAudio(container) {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;
  for (const codec of container === 'webm' ? ['opus'] : ['mp4a.40.2', 'opus']) {
    const config = { codec, sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 };
    try { if ((await AudioEncoder.isConfigSupported(config)).supported) return config; } catch (e) { /* unknown codec */ }
  }
  return null;
}

const copyBytes = (d) => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)) : new Uint8Array(d.slice(0)));
/** AudioBuffer -> { codec: 'aac'|'opus', sampleRate, channels, config, bitrate, samples } for mux.mjs */
export async function encodeAudio(buf, config) {
  const samples = [];
  let desc = null, err = null;
  const enc = new AudioEncoder({
    output(chunk, meta) {
      if (meta && meta.decoderConfig && meta.decoderConfig.description) desc = copyBytes(meta.decoderConfig.description);
      const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
      samples.push({ data, tsUs: chunk.timestamp, durUs: chunk.duration || 0 });
    },
    error(e) { err = e; },
  });
  enc.configure(config);
  const ch0 = buf.getChannelData(0), ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0, N = 4800;
  for (let o = 0; o < buf.length; o += N) {
    const n = Math.min(N, buf.length - o), data = new Float32Array(n * 2);
    data.set(ch0.subarray(o, o + n), 0); data.set(ch1.subarray(o, o + n), n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: buf.sampleRate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(o * 1e6 / buf.sampleRate), data });
    enc.encode(ad); ad.close();
  }
  await enc.flush(); enc.close();
  if (err) throw err;
  const aac = config.codec !== 'opus', frame = aac ? 1024 * 1e6 / config.sampleRate : 20000;
  for (let i = 0; i < samples.length; i++) if (!(samples[i].durUs > 0)) samples[i].durUs = samples[i + 1] ? samples[i + 1].tsUs - samples[i].tsUs : frame;
  return { codec: aac ? 'aac' : 'opus', sampleRate: config.sampleRate, channels: 2, config: desc, bitrate: config.bitrate, samples };
}
