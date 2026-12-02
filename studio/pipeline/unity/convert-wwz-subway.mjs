// WWZ subway set (second map candidate) -> data/unity/scenes/<id>.json, static render only, project = WWZ.
// Prefabs carry no baked lighting (lightmaps belong to the scenes that use them), so `lightmaps` is empty.
// Usage: node pipeline/unity/convert-wwz-subway.mjs
import path from 'path';
import * as THREE from 'three';
import { ctx, OUT, Manifest, writeJson } from './lib/context.mjs';
import { computeWorld, allNodes } from './lib/xform.mjs';
import { exportStaticScene } from './lib/scene-render.mjs';
import { ready } from './lib/mesh-tiers.mjs';

await ready;
const c = ctx('WWZ');
const SETS = [
  { id: 'wwz_subway_001', file: 'Assets/Map/Map WWZombie1/Prefab/Asset_Subway_001.prefab' },
  { id: 'wwz_subway_ench_001', file: 'Assets/Map/Map WWZombie1/Prefab/Asset_SubwayEnch_001.prefab' },
];
const manifest = new Manifest('wwz-subway');
for (const def of SETS) {
  const t = Date.now();
  const abs = path.join(c.root, def.file);
  const tree = c.loader.load(abs);
  computeWorld(tree.root, new THREE.Matrix4());
  const nodes = allNodes(tree.root);
  const render = await exportStaticScene(c, def, tree, nodes, manifest, 0.7);
  const out = { format: 'zh-unity-scene', version: 1, id: def.id, project: 'WWZ', source: Manifest.source(c, abs), coords: 'unity (prefab root at origin)', gameplay: null, render: { fog: null, ambient: null, cameras: [], lights: [], ...render } };
  const file = writeJson(path.join(OUT, 'scenes', `${def.id}.json`), out, true);
  manifest.add(file, { tier: 'data', kind: 'scene', id: def.id, source: out.source });
  const shaders = {};
  for (const m of Object.values(render.materials)) shaders[m.shader?.name] = (shaders[m.shader?.name] || 0) + 1;
  console.log(`${def.id}: ${render.counts.meshRenderers} renderers, ${render.counts.exported} exported, ${render.counts.missingMesh} missing mesh (${Date.now() - t} ms)`, JSON.stringify(shaders));
}
manifest.save();
for (const [k, v] of c.loader.warnings) console.log('warn', k, v.count, v.samples[0]);
