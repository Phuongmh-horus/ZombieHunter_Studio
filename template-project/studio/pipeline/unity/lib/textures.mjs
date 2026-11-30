// Texture tiers. original: lossless PNG at source resolution. production: WebP, max = min(importer max size, 1024),
// q85 for colour maps, lossless WebP for data maps (normal/mask/noise). lite: max = Luna rule of the shipped PLA ad
// (luna.json assets.rules.texture: 512 default, per-file overrides), same encoding rules.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { decodeTga } from './tga.mjs';

const DATA_ROLES = /^(_BumpMap|_DetailNormalMap|_SpecialMask|_DissolveNoise|_MetallicGlossMap|_OcclusionMap|_DetailMask|_ParallaxMap|_Mask.*|_Noise.*)$/;

export class TextureLibrary {
  /** c: project context; out: data/unity; luna: parsed luna.json texture rules (or null). */
  constructor(c, out, luna) {
    this.c = c;
    this.out = out;
    this.luna = luna;
    this.entries = new Map();
  }

  /** Register a texture by GUID; returns a stable id (guid prefix) or null when the source is missing. */
  idFor(guid, role = '') {
    const src = this.c.project.pathOf(guid);
    if (!src || !fs.existsSync(src)) return null;
    const id = `${this.c.tag.toLowerCase()}-${guid.slice(0, 12)}`;
    const e = this.entries.get(id) || { id, guid, src, roles: new Set() };
    e.roles.add(role);
    this.entries.set(id, e);
    return id;
  }

  importer(src) {
    let imp = {};
    try {
      imp = this.c.project.meta(src).TextureImporter || {};
    } catch {}
    const platforms = Array.isArray(imp.platformSettings) ? imp.platformSettings : [];
    const android = platforms.find((p) => p.buildTarget === 'Android' && Number(p.overridden) === 1);
    const def = platforms.find((p) => p.buildTarget === 'DefaultTexturePlatform');
    return { maxSize: Number((android ?? def)?.maxTextureSize ?? imp.maxTextureSize ?? 2048), textureType: Number(imp.textureType ?? 0), sRGB: Number(imp.sRGBTexture ?? 1) === 1, wrap: Number(imp.textureSettings?.wrapU ?? imp.wrapU ?? 0), filter: Number(imp.textureSettings?.filterMode ?? 1), alphaIsTransparency: Number(imp.alphaIsTransparency ?? 0) === 1, mipmaps: Number(imp.mipmaps?.enableMipMap ?? 1) === 1 };
  }

  lunaMax(src) {
    const rules = this.luna;
    if (!rules) return 512;
    const rel = this.c.project.rel(src);
    const o = (rules.overrides || []).find((r) => r.name === rel || rel.endsWith(r.name));
    return Math.min(Number((o || rules.default).maxWidth || 512), Number((o || rules.default).maxHeight || 512));
  }

  async decode(src) {
    const ext = path.extname(src).toLowerCase();
    const bytes = fs.readFileSync(src);
    if (ext === '.tga') {
      const t = decodeTga(bytes);
      return sharp(t.data, { raw: { width: t.width, height: t.height, channels: 4 } });
    }
    return sharp(bytes);
  }

  /** Write all tiers; returns { id: {width,height,..., tiers:{original,production,lite}:{file,bytes,width,height}} }. */
  async writeAll(manifest, Manifest) {
    const result = {};
    for (const e of this.entries.values()) {
      const imp = this.importer(e.src);
      const isData = imp.textureType === 1 || [...e.roles].some((r) => DATA_ROLES.test(r)) || !imp.sRGB;
      const base = await this.decode(e.src);
      const meta = await base.metadata();
      const raw = await base.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const W = raw.info.width, H = raw.info.height;
      let opaque = true;
      for (let i = 3; i < raw.data.length; i += 4) if (raw.data[i] !== 255) { opaque = false; break; }
      const img = () => sharp(raw.data, { raw: { width: W, height: H, channels: 4 } });
      const tiers = {};
      const write = async (tier, max, fmt) => {
        const s = Math.min(1, max / Math.max(W, H));
        const w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s));
        let pipe = img();
        if (s < 1) pipe = pipe.resize(w, h, { kernel: 'lanczos3' });
        if (opaque) pipe = pipe.removeAlpha();
        const buf = fmt === 'png' ? await pipe.png({ compressionLevel: 9 }).toBuffer() : await pipe.webp(isData ? { lossless: true, effort: 6 } : { quality: 85, alphaQuality: 90, effort: 6 }).toBuffer();
        const file = path.join(this.out, tier, 'textures', `${e.id}.${fmt}`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, buf);
        manifest.add(file, { tier, kind: 'texture', id: e.id, width: w, height: h, source: Manifest.source(this.c, e.src) });
        tiers[tier] = { file: path.relative(this.out, file).split(path.sep).join('/'), bytes: buf.length, width: w, height: h };
      };
      await write('original', Infinity, 'png');
      const prodMax = Math.min(imp.maxSize, 1024);
      await write('production', prodMax, 'webp');
      await write('lite', Math.min(this.lunaMax(e.src), prodMax), 'webp');
      result[e.id] = { source: this.c.project.rel(e.src), guid: e.guid, srcWidth: W, srcHeight: H, srcFormat: meta.format, roles: [...e.roles], data: isData, alpha: !opaque, sRGB: imp.sRGB, importerMaxSize: imp.maxSize, lunaMaxSize: this.lunaMax(e.src), wrap: imp.wrap, filter: imp.filter, mipmaps: imp.mipmaps, tiers };
    }
    return result;
  }
}

export function lunaTextureRules(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'luna.json'), 'utf8')).assets.rules.texture;
  } catch {
    return null;
  }
}

export const hash = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 12);
