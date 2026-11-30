// Unity .mat -> plain material description (shader name + every saved property). The runtime maps shader names to
// three.js materials (src/game/engine/materials.js); nothing is approximated here.
import fs from 'fs';
import { num } from './prefab.mjs';
import { parseDoc } from './unity-yaml.mjs';

import fs0 from 'fs';
const BUILTIN_SHADERS = JSON.parse(fs0.readFileSync(new URL('./builtin-shaders.json', import.meta.url), 'utf8'));

const shaderNames = new Map();
export function shaderOf(project, ref) {
  if (!ref) return null;
  if (ref.guid === '0000000000000000f000000000000000' || ref.guid === '0000000000000000e000000000000000') return { name: BUILTIN_SHADERS[num(ref.fileID)] || `builtin:${ref.fileID}`, builtin: true, fileID: String(ref.fileID) };
  const p = project.pathOf(ref.guid);
  if (!p) return { name: `missing:${ref.guid}`, guid: ref.guid };
  if (!shaderNames.has(p)) {
    let name = null;
    try {
      name = fs.readFileSync(p, 'utf8').match(/Shader\s+"([^"]+)"/)?.[1] ?? null;
    } catch {}
    shaderNames.set(p, name);
  }
  return { name: shaderNames.get(p) || p.split('/').pop(), path: project.rel(p), guid: ref.guid };
}

/** Read a material. textureId(guid, role) registers the texture and returns its id (or null). */
export function readMaterial(project, matPath, textureId) {
  const doc = project.docs(matPath).find((d) => d.classId === 21);
  const b = doc ? parseDoc(doc, matPath).body : {};
  const sp = b.m_SavedProperties || {};
  const list = (arr) => Object.assign({}, ...(arr || []).map((e) => e || {}));
  const textures = {};
  for (const [k, v] of Object.entries(list(sp.m_TexEnvs))) {
    const t = v?.m_Texture;
    const id = t && t.guid && String(t.fileID) !== '0' ? textureId(t.guid, k) : null;
    if (id) textures[k] = { tex: id, st: [num(v.m_Scale?.x, 1), num(v.m_Scale?.y, 1), num(v.m_Offset?.x), num(v.m_Offset?.y)] };
  }
  const colors = {};
  for (const [k, v] of Object.entries(list(sp.m_Colors))) colors[k] = [num(v.r), num(v.g), num(v.b), num(v.a, 1)];
  return {
    name: b.m_Name,
    path: project.rel(matPath),
    guid: project.guidOf(matPath),
    shader: shaderOf(project, b.m_Shader),
    keywords: [...(b.m_ValidKeywords || []), ...(b.m_InvalidKeywords || [])].concat(typeof b.m_ShaderKeywords === 'string' ? b.m_ShaderKeywords.split(' ').filter(Boolean) : []),
    renderQueue: num(b.m_CustomRenderQueue, -1),
    textures,
    floats: list(sp.m_Floats),
    colors,
  };
}
