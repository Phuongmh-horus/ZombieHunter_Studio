// Numeric oracle: our converted data vs Unity's own import (Library artifacts) and the source files.
// Prints Markdown tables (pasted into docs/ASSETS_UNITY.md) and writes data/unity/oracle.json.
// Usage: node tools/assets/oracle.mjs
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { ctx, OUT } from '../../pipeline/unity/lib/context.mjs';
import { decodeZMesh } from '../../src/game/engine/mesh-codec.js';

THREE.TextureLoader.prototype.load = () => new THREE.Texture();
const warn = console.warn;
console.warn = () => {};
const c = ctx('PLA');
const rd = (f) => JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8'));
const fbxCache = new Map();
function fbxCounts(rel, meshName) {
  const abs = path.join(c.root, rel);
  if (!fbxCache.has(abs)) {
    try {
      const b = fs.readFileSync(abs);
      fbxCache.set(abs, new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''));
    } catch { fbxCache.set(abs, null); }
  }
  const root = fbxCache.get(abs);
  let hit = null;
  root?.traverse((o) => { if (!hit && o.isMesh && o.name.replace(/\s/g, '_') === meshName.replace(/\s/g, '_')) hit = o; });
  if (!hit) return null;
  const g = hit.geometry;
  return { corners: g.index ? g.index.count : g.attributes.position.count, tris: (g.index ? g.index.count : g.attributes.position.count) / 3 };
}
const maxErr = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

const out = { models: [], scenes: [], clips: [], tiers: {} };
const rows = [];
for (const f of fs.readdirSync(path.join(OUT, 'models'))) {
  const m = rd(`models/${f}`);
  for (const [id, me] of Object.entries(m.meshes)) {
    const fbx = /\.fbx$/i.test(me.source) ? fbxCounts(me.source, me.name) : null;
    const prod = decodeZMesh(fs.readFileSync(path.join(OUT, me.tiers.production.file)));
    const pp = prod.attrs.position.array;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pp.length; i++) { mn[i % 3] = Math.min(mn[i % 3], pp[i]); mx[i % 3] = Math.max(mx[i % 3], pp[i]); }
    const prodCenter = mn.map((v, k) => (v + mx[k]) / 2), prodExt = mn.map((v, k) => (mx[k] - v) / 2);
    const part = m.parts.find((p) => p.id === id);
    const r = {
      model: m.id, mesh: me.name, via: me.via, fbxTris: fbx?.tris ?? null, unityVerts: me.via?.startsWith('artifact') ? me.verts : null, ourVerts: me.verts, ourTris: me.tris,
      liteTris: me.tiers.lite.tris, bones: me.bones, skinBones: part?.skin?.bones.length ?? null,
      aabbErrOriginal: me.aabbUnity ? +Math.max(maxErr(me.aabbUnity.center, me.aabbDecoded.center), maxErr(me.aabbUnity.extent, me.aabbDecoded.extent)).toExponential(2) : null,
      aabbErrProduction: me.aabbUnity ? +Math.max(maxErr(me.aabbUnity.center, prodCenter), maxErr(me.aabbUnity.extent, prodExt)).toExponential(2) : null,
      unityAabbExtent: me.aabbUnity?.extent ?? null,
    };
    out.models.push(r);
  }
  for (const [id, cl] of Object.entries(m.clips || {})) {
    if (out.clips.some((x) => x.id === id)) continue;
    out.clips.push({ id, model: m.id, name: cl.name, duration: cl.duration, loop: cl.loop, events: cl.events.length, tracks: cl.tracks, maxBakeError: cl.maxBakeError, weightedKeys: cl.weightedKeys, keysOriginal: cl.tiers.original.keys, keysProduction: cl.tiers.production.keys, keysLite: cl.tiers.lite.keys });
  }
}
// Unity .anim stop time oracle (independent re-read of the YAML) for every clip.
for (const cl of out.clips) {
  const p = c.project.pathOf(rd(`models/${cl.model}.json`).clips[cl.id].guid);
  const txt = fs.readFileSync(p, 'utf8');
  const start = Number(txt.match(/m_StartTime: (\S+)/)?.[1] ?? 0), stop = Number(txt.match(/m_StopTime: (\S+)/)?.[1] ?? 0);
  cl.unityDuration = +(stop - start).toFixed(6);
  cl.durationMatch = Math.abs(cl.unityDuration - cl.duration) < 1e-5;
}
for (const f of fs.readdirSync(path.join(OUT, 'scenes'))) {
  const s = rd(`scenes/${f}`);
  const r = s.render;
  const yamlPath = path.join(s.project === 'WWZ' ? ctx('WWZ').root : c.root, s.source.path);
  const yaml = fs.readFileSync(yamlPath, 'utf8');
  out.scenes.push({ id: s.id, project: s.project || 'PLA', yamlMeshRendererDocs: (yaml.match(/^--- !u!23 /gm) || []).length, yamlPrefabInstances: (yaml.match(/^--- !u!1001 /gm) || []).length, flattenedMeshRenderers: r.counts.meshRenderers, activeEnabled: r.counts.activeEnabled, exported: r.counts.exported, lightmapped: r.counts.lightmapped, lightingDataEntries: r.counts.lightingDataEntries, lightingDataUnmatched: r.counts.lightingDataUnmatched, missingMesh: r.counts.missingMesh, paths: s.gameplay?.paths.length ?? null, spawns: s.gameplay?.spawns.length ?? null });
}
const man = rd('manifest.json');
const byTier = {};
for (const [sec, rowsS] of Object.entries(man.sections)) for (const r0 of rowsS) {
  const k = `${r0.tier}`;
  byTier[k] = byTier[k] || { total: 0 };
  byTier[k].total += r0.bytes;
  byTier[k][r0.kind] = (byTier[k][r0.kind] || 0) + r0.bytes;
}
out.tiers = byTier;
fs.writeFileSync(path.join(OUT, 'oracle.json'), JSON.stringify(out, null, 1));
console.warn = warn;

const md = (cols, list) => [`| ${cols.join(' | ')} |`, `|${cols.map(() => '---').join('|')}|`, ...list.map((r) => `| ${cols.map((k) => (r[k] === null || r[k] === undefined ? '–' : Array.isArray(r[k]) ? r[k].join(', ') : r[k])).join(' | ')} |`)].join('\n');
console.log('### Mesh\n');
console.log(md(['model', 'mesh', 'via', 'fbxTris', 'unityVerts', 'ourVerts', 'ourTris', 'liteTris', 'bones', 'skinBones', 'aabbErrOriginal', 'aabbErrProduction', 'unityAabbExtent'], out.models));
console.log('\n### Clip\n');
console.log(md(['model', 'name', 'unityDuration', 'duration', 'durationMatch', 'loop', 'events', 'tracks', 'maxBakeError', 'weightedKeys', 'keysOriginal', 'keysProduction', 'keysLite'], out.clips));
console.log('\n### Scene\n');
console.log(md(['id', 'project', 'yamlMeshRendererDocs', 'yamlPrefabInstances', 'flattenedMeshRenderers', 'activeEnabled', 'exported', 'lightmapped', 'lightingDataEntries', 'lightingDataUnmatched', 'missingMesh', 'paths', 'spawns'], out.scenes));
console.log('\n### Tier bytes\n');
console.log(md(['tier', 'total', 'mesh', 'texture', 'clip', 'lightmap', 'audio', 'ui-sprite', 'model', 'scene', 'vfx'], Object.entries(byTier).map(([tier, v]) => ({ tier, ...v }))));
