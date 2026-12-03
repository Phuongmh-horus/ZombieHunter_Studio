// Runtime performance hints of the playable, computed STATICALLY from the build's own documents (scene / model / vfx / audio json + the image headers). Every number is an
// estimate of the load the build asks of a phone, not a measurement: nothing here runs the game. The panel labels them so.
//
//   imageSize(u8)             -> { w, h } | null            header parse of webp (VP8 / VP8L / VP8X), png, jpeg
//   hintsOf({ files, docs, sizes, level })  -> { triangles, drawCalls, textures, audio, particles, enemies }
//
// Formats read (all optional; a document of another shape contributes nothing):
//   scene   { render: { objects: [{ id }], meshes: { [id]: { tris, submeshes } } } }       one object = one draw per submesh
//   model   { meshes: { [id]: { tris, bones, submeshes } } }                                 per instance
//   vfx     { systems: [{ modules: { InitialModule: { maxNumParticles } } }] }
//   audio   { clips: [{ id, duration, channels, sampleRate, tiers }] }

/** width / height from the first bytes of a webp, png or jpeg file (null when unknown) */
export function imageSize(u8) {
  if (!u8 || u8.length < 30) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return { w: dv.getUint32(16), h: dv.getUint32(20) };
  if (u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 && u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) {
    const tag = String.fromCharCode(u8[12], u8[13], u8[14], u8[15]);
    if (tag === 'VP8 ') return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff };
    if (tag === 'VP8L') { const b = dv.getUint32(21, true); return { w: (b & 0x3fff) + 1, h: ((b >>> 14) & 0x3fff) + 1 }; }
    if (tag === 'VP8X') return { w: 1 + (u8[24] | (u8[25] << 8) | (u8[26] << 16)), h: 1 + (u8[27] | (u8[28] << 8) | (u8[29] << 16)) };
    return null;
  }
  if (u8[0] === 0xff && u8[1] === 0xd8) {
    let p = 2;
    while (p + 9 < u8.length) {
      if (u8[p] !== 0xff) { p++; continue; }
      const m = u8[p + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: dv.getUint16(p + 5), w: dv.getUint16(p + 7) };
      p += 2 + dv.getUint16(p + 2);
    }
  }
  return null;
}

const MIP = 4 / 3;                       // a full mip chain adds a third (three generates mips unless the texture disables them)
/** GPU memory of an uncompressed RGBA8 texture */
export const textureBytes = (w, h, mips = true) => Math.round(w * h * 4 * (mips ? MIP : 1));

const isScene = (j) => j && j.render && Array.isArray(j.render.objects) && j.render.meshes;
const isModel = (j) => j && j.meshes && !j.render && !j.systems && !isAudioDoc(j);
const isVfx = (j) => j && Array.isArray(j.systems);
const isAudioDoc = (j) => j && Array.isArray(j.clips) && j.clips.some((c) => c && c.tiers);
const baseId = (p) => String(p).split('/').pop().replace(/\.[^.]+$/, '');

/**
 * @param a.files  paths of the build   a.docs  Map(path -> json)   a.sizes  Map(path -> { w, h }) of the image files   a.level  the scenario document (rounds[].bots[].quantity)
 */
export function hintsOf({ files, docs, sizes = new Map(), level = null }) {
  const present = new Set(files.map(baseId));
  const out = { triangles: { map: 0, characters: 0, props: 0, total: 0, models: [] }, drawCalls: { map: 0, objects: 0, perInstance: 0 }, textures: { count: 0, bytes: 0, top: [] },
    audio: { clips: 0, decodedBytes: 0, seconds: 0 }, particles: { effects: [], systems: 0, max: 0 }, enemies: { peak: null } };

  for (const [path, j] of docs) {
    if (isScene(j)) {
      for (const o of j.render.objects) {
        if (!o || !o.id || !present.has(o.id)) continue;               // the manifest only ships meshes of what the camera draws
        const m = j.render.meshes[o.id];
        if (!m) continue;
        out.triangles.map += m.tris || 0; out.drawCalls.map += m.submeshes || 1; out.drawCalls.objects++;
      }
    } else if (isModel(j)) {
      const ms = Object.entries(j.meshes).filter(([id]) => present.has(id));
      const tris = ms.reduce((n, [, m]) => n + (m.tris || 0), 0), bones = ms.reduce((n, [, m]) => Math.max(n, m.bones || 0), 0), draws = ms.reduce((n, [, m]) => n + (m.submeshes || 1), 0);
      if (!ms.length) continue;
      out.triangles.models.push({ id: baseId(path), tris, bones, draws, role: bones > 0 ? 'character' : 'prop' });
    } else if (isVfx(j)) {
      const max = j.systems.reduce((n, s) => n + (((s.modules || {}).InitialModule || {}).maxNumParticles || 0), 0);
      out.particles.effects.push({ id: baseId(path), systems: j.systems.length, max });
      out.particles.systems += j.systems.length; out.particles.max += max;
    } else if (isAudioDoc(j)) {
      for (const c of j.clips) {
        const inBuild = Object.values(c.tiers || {}).some((t) => t && t.file && files.some((f) => f === t.file || f.endsWith('/' + t.file)));
        if (!inBuild) continue;
        out.audio.clips++; out.audio.seconds += c.duration || 0;
        out.audio.decodedBytes += Math.round((c.duration || 0) * (c.sampleRate || 44100) * (c.channels || 1) * 4);     // decodeAudioData -> Float32 PCM
      }
    }
  }
  out.triangles.models.sort((a, b) => b.tris - a.tris);
  out.triangles.characters = out.triangles.models.filter((m) => m.role === 'character').reduce((n, m) => n + m.tris, 0);
  out.triangles.props = out.triangles.models.filter((m) => m.role === 'prop').reduce((n, m) => n + m.tris, 0);
  out.drawCalls.perInstance = out.triangles.models.reduce((n, m) => n + m.draws, 0);
  out.triangles.total = out.triangles.map + out.triangles.characters + out.triangles.props;

  for (const [p, s] of sizes) {
    if (!s || !s.w) continue;
    const b = textureBytes(s.w, s.h);
    out.textures.count++; out.textures.bytes += b; out.textures.top.push({ path: p, w: s.w, h: s.h, bytes: b });
  }
  out.textures.top.sort((a, b) => b.bytes - a.bytes); out.textures.top = out.textures.top.slice(0, 5);

  const rounds = level && Array.isArray(level.rounds) ? level.rounds : null;
  if (rounds) out.enemies.peak = rounds.reduce((m, r) => Math.max(m, (r.bots || []).filter((b) => !b.off).reduce((n, b) => n + (b.quantity | 0), 0)), 0);
  return out;
}
