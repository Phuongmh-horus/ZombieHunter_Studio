// Unity import results (Library/Artifacts) as the source of truth for model assets: node tree with the real fileIDs,
// local transforms, renderers and the imported Mesh (vertex data, bind poses, AABB) exactly as Unity holds them.
// Artifact files are named by content hash, so they are indexed by the root GameObject name (= model file name),
// like AgeEvolution's ModelArtifactIndex; the index is cached in pipeline/unity/.cache.
import fs from 'fs';
import path from 'path';
import { openSerialized, readObject, objectsOf, pptrRef, CLASS } from './typetree.mjs';

const ROOT_GO = '919132149155446097';

/** Recursively turn artifact PPtrs into YAML-style refs. */
function yamlify(v, sf, selfGuid) {
  if (Array.isArray(v)) return v.map((x) => yamlify(x, sf, selfGuid));
  if (v && typeof v === 'object' && !(v instanceof Uint8Array)) {
    if ('m_FileID' in v && 'm_PathID' in v) return pptrRef(sf, v, selfGuid);
    const o = {};
    for (const k of Object.keys(v)) o[k] = yamlify(v[k], sf, selfGuid);
    return o;
  }
  return v;
}

export class ArtifactIndex {
  constructor(projectRoot, project, cacheDir) {
    this.root = path.join(projectRoot, 'Library', 'Artifacts');
    this.project = project;
    this.cacheFile = path.join(cacheDir, `artifacts-${path.basename(projectRoot)}.json`);
    this.available = fs.existsSync(this.root);
    this.byName = null;
    this.choice = new Map();
  }

  scan() {
    if (this.byName) return;
    this.byName = new Map();
    if (!this.available) return;
    let cache = {};
    try {
      cache = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
    } catch {}
    const next = {};
    for (const b of fs.readdirSync(this.root)) {
      const dir = path.join(this.root, b);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const n of fs.readdirSync(dir)) {
        if (n.includes('.')) continue;
        const f = path.join(dir, n);
        const key = `${b}/${n}`;
        let name = cache[key];
        if (name === undefined) {
          name = null;
          try {
            const sf = openSerialized(f);
            const go = sf.byId.get(ROOT_GO);
            if (go && go.classId === CLASS.GameObject && sf.objects.some((o) => o.classId === CLASS.Mesh)) name = readObject(sf, go).m_Name;
          } catch {}
        }
        next[key] = name;
        if (name) (this.byName.get(name) || this.byName.set(name, []).get(name)).push(f);
      }
    }
    fs.mkdirSync(path.dirname(this.cacheFile), { recursive: true });
    fs.writeFileSync(this.cacheFile, JSON.stringify(next));
  }

  /**
   * Artifact file of a model. Same-name candidates (old imports / same file name elsewhere) are ranked by how many of
   * the material GUIDs remapped in the .meta (externalObjects) the artifact references, then by newest mtime.
   */
  fileFor(modelPath) {
    if (this.choice.has(modelPath)) return this.choice.get(modelPath);
    this.scan();
    const name = path.basename(modelPath, path.extname(modelPath));
    const wanted = new Set();
    try {
      for (const e of this.project.meta(modelPath).ModelImporter?.externalObjects || []) if (e?.second?.guid) wanted.add(e.second.guid);
    } catch {}
    const cands = (this.byName.get(name) || []).map((f) => {
      const sf = openSerialized(f);
      const hits = sf.externals.filter((e) => wanted.has(e.guid)).length;
      return { f, hits, mtime: fs.statSync(f).mtimeMs };
    });
    cands.sort((a, b) => b.hits - a.hits || b.mtime - a.mtime);
    const pick = cands[0]?.f || null;
    this.choice.set(modelPath, { file: pick, candidates: cands.length });
    return this.choice.get(modelPath);
  }

  open(modelPath) {
    const { file } = this.fileFor(modelPath);
    return file ? openSerialized(file) : null;
  }

  /** Node tree (same shape as PrefabLoader nodes) with fileID index, read from the artifact. */
  modelTree(modelPath) {
    const sf = this.open(modelPath);
    if (!sf) return null;
    const guid = this.project.guidOf(modelPath);
    const read = (id) => yamlify(readObject(sf, id), sf, guid);
    const index = new Map();
    const nodes = new Map();
    for (const o of objectsOf(sf, CLASS.GameObject)) {
      const go = read(o);
      const node = { name: go.m_Name, go, tf: null, comps: [], children: [], fileId: o.pathId, fromModel: true };
      nodes.set(o.pathId, node);
      index.set(o.pathId, { node, kind: 'go' });
    }
    const tfs = new Map();
    for (const o of objectsOf(sf, CLASS.Transform)) {
      const tf = read(o);
      const node = nodes.get(String(tf.m_GameObject.fileID));
      node.tf = tf;
      node.tfId = o.pathId;
      tfs.set(o.pathId, node);
      index.set(o.pathId, { node, kind: 'transform' });
    }
    for (const o of sf.objects) {
      if ([CLASS.GameObject, CLASS.Transform].includes(o.classId)) continue;
      const b = read(o);
      const goRef = b?.m_GameObject;
      if (!goRef || !nodes.has(String(goRef.fileID))) continue;
      const comp = { classId: o.classId, fileId: o.pathId, script: null, body: b };
      nodes.get(String(goRef.fileID)).comps.push(comp);
      index.set(o.pathId, { node: nodes.get(String(goRef.fileID)), kind: 'comp', comp });
    }
    for (const node of nodes.values()) {
      for (const c of node.tf?.m_Children || []) {
        const child = tfs.get(String(c.fileID));
        if (child) node.children.push(child);
      }
    }
    const root = nodes.get(ROOT_GO);
    return { root, index, path: modelPath, artifact: sf.file };
  }

  /** Read Mesh object (pathId) of a model as Unity imported it. */
  mesh(modelPath, pathId) {
    const sf = this.open(modelPath);
    return sf ? readObject(sf, String(pathId)) : null;
  }

  /** All AnimationClip names/lengths stored in the model artifact (oracle for .meta clip ranges). */
  clipNames(modelPath) {
    const sf = this.open(modelPath);
    if (!sf) return [];
    return objectsOf(sf, CLASS.AnimationClip).map((o) => {
      const c = readObject(sf, o);
      return { name: c.m_Name, start: c.m_MuscleClip?.m_StartTime, stop: c.m_MuscleClip?.m_StopTime, sampleRate: c.m_SampleRate, loop: c.m_MuscleClip?.m_LoopTime };
    });
  }
}
