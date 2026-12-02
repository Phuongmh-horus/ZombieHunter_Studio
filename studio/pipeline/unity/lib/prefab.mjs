// Flattens a Unity prefab or scene (Force Text YAML) into a node tree with every component body kept,
// applying nested PrefabInstance modifications. Model (FBX) instances are expanded from Unity's own import
// result in Library/Artifacts (exact fileIDs, transforms, meshes) instead of re-deriving them from the FBX.
// Origin: AgeEvolution_Studio/pipeline/unity/prefab.mjs (structure: expandInstance, nested fileID xor, stripped
// resolution, cloneTree, setPath). Changes: values stay in UNITY space (no axis flip), bodies kept for all
// components, FBX trees come from artifacts (lib/artifacts.mjs).
import path from 'path';
import { parseDoc } from './unity-yaml.mjs';

const CLASS = { gameObject: 1, transform: 4, rectTransform: 224, instance: 1001 };
const num = (v, d = 0) => (v === undefined || v === null || v === '' ? d : Number(v));
const idOf = (ref) => (ref && ref.fileID !== undefined ? String(ref.fileID) : '0');

export class PrefabLoader {
  /** artifacts: ArtifactIndex (lib/artifacts.mjs) used to expand model instances. */
  constructor(project, artifacts) {
    this.project = project;
    this.artifacts = artifacts;
    this.cache = new Map();
    this.warnings = new Map();
  }

  warn(key, detail) {
    const e = this.warnings.get(key) || { count: 0, samples: [] };
    e.count++;
    if (e.samples.length < 5) e.samples.push(detail);
    this.warnings.set(key, e);
  }

  load(file) {
    if (!this.cache.has(file)) this.cache.set(file, this.build(file));
    return this.cache.get(file);
  }

  static newNode(name) {
    return { name, go: { m_Name: name, m_IsActive: 1, m_Layer: 0 }, tf: { m_LocalPosition: { x: 0, y: 0, z: 0 }, m_LocalRotation: { x: 0, y: 0, z: 0, w: 1 }, m_LocalScale: { x: 1, y: 1, z: 1 } }, comps: [], children: [] };
  }

  build(file) {
    const project = this.project;
    const docs = project.docs(file);
    const byId = new Map(docs.map((d) => [d.fileId, d]));
    const body = (id) => {
      const d = byId.get(String(id));
      return d ? parseDoc(d, file).body : null;
    };
    const index = new Map();
    const nodeOfGo = new Map();
    const instances = new Map();

    const expand = (instanceId) => {
      if (instances.has(instanceId)) return instances.get(instanceId);
      const ex = this.expandInstance(file, instanceId, body(instanceId));
      instances.set(instanceId, ex);
      for (const [id, target] of ex.index) {
        index.set(nestedFileId(instanceId, id), target);
      }
      return ex;
    };

    const makeNode = (goId) => {
      if (nodeOfGo.has(goId)) return nodeOfGo.get(goId);
      const go = body(goId);
      const node = { name: go.m_Name || '', go, tf: null, comps: [], children: [], fileId: goId };
      nodeOfGo.set(goId, node);
      index.set(goId, { node, kind: 'go' });
      for (const entry of go.m_Component || []) {
        const compId = idOf(entry.component);
        const doc = byId.get(compId);
        if (!doc || doc.stripped) continue;
        if (doc.classId === CLASS.transform || doc.classId === CLASS.rectTransform) {
          node.tf = body(compId);
          node.tfId = compId;
          index.set(compId, { node, kind: 'transform' });
        } else {
          const comp = this.makeComp(doc, body(compId));
          node.comps.push(comp);
          index.set(compId, { node, kind: 'comp', comp });
        }
      }
      return node;
    };

    const attach = (parent, tfBody) => {
      for (const ref of tfBody.m_Children || []) {
        const cid = idOf(ref);
        const doc = byId.get(cid);
        if (!doc) continue;
        if (doc.stripped) {
          const ex = expand(idOf(body(cid).m_PrefabInstance));
          if (!parent.children.includes(ex.root)) parent.children.push(ex.root);
        } else {
          const child = makeNode(idOf(body(cid).m_GameObject));
          parent.children.push(child);
          attach(child, body(cid));
        }
      }
    };

    const roots = [];
    for (const doc of docs) {
      if (doc.stripped) continue;
      if (doc.classId === CLASS.transform || doc.classId === CLASS.rectTransform) {
        const b = body(doc.fileId);
        if (idOf(b.m_Father) === '0') {
          const n = makeNode(idOf(b.m_GameObject));
          attach(n, b);
          roots.push(n);
        }
      } else if (doc.classId === CLASS.instance) {
        const b = body(doc.fileId);
        if (idOf(b.m_Modification?.m_TransformParent) === '0') roots.push(expand(doc.fileId).root);
      }
    }
    // Instances parented under a scene/prefab transform that lists them only through m_TransformParent.
    for (const doc of docs) {
      if (doc.classId !== CLASS.instance || doc.stripped) continue;
      const b = body(doc.fileId);
      const parentId = idOf(b.m_Modification?.m_TransformParent);
      if (parentId === '0') continue;
      const ex = expand(doc.fileId);
      const parent = index.get(parentId)?.node || this.resolveStripped(body(parentId), expand);
      if (parent && !parent.children.includes(ex.root) && !isInside(ex.root, parent)) parent.children.push(ex.root);
    }
    // Objects added inside instances (children of stripped transforms, components on stripped GOs).
    for (const doc of docs) {
      if (doc.stripped) continue;
      if (doc.classId === CLASS.transform || doc.classId === CLASS.rectTransform) {
        const b = body(doc.fileId);
        const father = byId.get(idOf(b.m_Father));
        if (father && father.stripped) {
          const target = this.resolveStripped(body(father.fileId), expand);
          if (target) {
            const child = makeNode(idOf(b.m_GameObject));
            if (!target.children.includes(child)) {
              target.children.push(child);
              attach(child, b);
            }
          }
        }
      } else if (doc.classId !== CLASS.gameObject && doc.classId !== CLASS.instance) {
        const b = body(doc.fileId);
        const goDoc = b && byId.get(idOf(b.m_GameObject));
        if (goDoc && goDoc.stripped) {
          const target = this.resolveStripped(body(goDoc.fileId), expand);
          if (target) {
            const comp = this.makeComp(doc, b);
            target.comps.push(comp);
            index.set(doc.fileId, { node: target, kind: 'comp', comp });
          }
        }
      }
    }
    for (const doc of docs) {
      if (doc.stripped && !index.has(doc.fileId)) {
        const t = this.resolveStrippedTarget(body(doc.fileId), expand);
        if (t) index.set(doc.fileId, t);
      }
    }
    const root = roots.length === 1 && file.endsWith('.prefab') ? roots[0] : Object.assign(PrefabLoader.newNode(path.basename(file).replace(/\.\w+$/, '')), { children: roots, sceneRoot: true });
    return { path: file, root, index };
  }

  makeComp(doc, b) {
    return { classId: doc.classId, fileId: doc.fileId, script: doc.scriptGuid ? this.project.scriptNameOf(doc.scriptGuid) || `script:${doc.scriptGuid}` : null, scriptGuid: doc.scriptGuid, body: b || {} };
  }

  resolveStripped(b, expand) {
    return this.resolveStrippedTarget(b, expand)?.node || null;
  }

  resolveStrippedTarget(b, expand) {
    if (!b) return null;
    const ex = expand(idOf(b.m_PrefabInstance));
    return ex.index.get(idOf(b.m_CorrespondingSourceObject)) || null;
  }

  expandInstance(file, instanceId, instance) {
    const src = instance?.m_SourcePrefab?.guid ? this.project.pathOf(instance.m_SourcePrefab.guid) : null;
    if (!src) {
      this.warn('missing-source', `${path.basename(file)} instance ${instanceId}`);
      return { root: PrefabLoader.newNode('(missing)'), index: new Map() };
    }
    const isModel = /\.(fbx|obj|blend)$/i.test(src);
    const source = isModel ? this.modelTree(src) : this.load(src);
    const copy = cloneTree(source.root, source.index);
    // Local refs inside the source (bones, script fields) -> this file's id space (nested fileID), so they resolve
    // against the outer index like the instance's own objects. Done before overrides (those are already outer ids).
    const srcGuid = this.project.guidOf(src);
    const localize = (v) => {
      if (Array.isArray(v)) return v.map(localize);
      if (v && typeof v === 'object') {
        if ('fileID' in v && Object.keys(v).every((k) => ['fileID', 'guid', 'type', 'extPath'].includes(k))) {
          if (String(v.fileID) !== '0' && (!v.guid || v.guid === srcGuid) && source.index.has(String(v.fileID))) return { fileID: nestedFileId(instanceId, String(v.fileID)) };
          return v;
        }
        for (const k of Object.keys(v)) v[k] = localize(v[k]);
      }
      return v;
    };
    const walkLocalize = (n) => { for (const c of n.comps) c.body = localize(c.body); n.children.forEach(walkLocalize); };
    walkLocalize(copy.root);
    const mod = instance.m_Modification || {};
    for (const entry of mod.m_Modifications || []) {
      const target = copy.index.get(idOf(entry.target));
      if (!target) {
        this.warn('unresolved-override', `${path.basename(file)} -> ${path.basename(src)} #${idOf(entry.target)} ${entry.propertyPath}`);
        continue;
      }
      applyModification(target, entry);
    }
    for (const r of mod.m_RemovedComponents || []) {
      const t = copy.index.get(idOf(r));
      if (t?.comp) t.node.comps = t.node.comps.filter((c) => c !== t.comp);
    }
    for (const r of mod.m_RemovedGameObjects || []) {
      const t = copy.index.get(idOf(r));
      if (t?.kind === 'go') t.node.removed = true;
    }
    copy.root.instanceOf = this.project.rel(src);
    return { root: copy.root, index: copy.index, isModel };
  }

  /** Model asset tree as Unity imported it (Library artifact). */
  modelTree(modelPath) {
    if (!this.cache.has(modelPath)) {
      const tree = this.artifacts.modelTree(modelPath);
      if (!tree) {
        this.warn('model-no-artifact', path.basename(modelPath));
        this.cache.set(modelPath, { root: PrefabLoader.newNode(path.basename(modelPath)), index: new Map() });
      } else this.cache.set(modelPath, tree);
    }
    return this.cache.get(modelPath);
  }
}

function isInside(node, parent) {
  for (let p = parent; p; p = p.parentRef) if (p === node) return true;
  return false;
}

/** Apply one PropertyModification into the GO/Transform/component body (all paths go through setPath). */
function applyModification(target, entry) {
  const node = target.node;
  const pp = entry.propertyPath;
  if (target.kind === 'go') {
    setPath(node.go, pp, entry.value, entry.objectReference);
    if (pp === 'm_Name') node.name = String(entry.value);
  } else if (target.kind === 'transform') {
    setPath(node.tf, pp, entry.value, entry.objectReference);
  } else if (target.comp) {
    setPath(target.comp.body, pp, entry.value, entry.objectReference);
  }
}

export function nestedFileId(instanceId, sourceId) {
  return String((BigInt(instanceId) ^ BigInt(sourceId)) & 0x7fffffffffffffffn);
}

/** Write an override value at a Unity propertyPath (`a.b`, `x.Array.data[2]`, `x.Array.size`). */
export function setPath(target, propertyPath, value, objectReference) {
  const parts = propertyPath.replace(/\.Array\.data\[(\d+)\]/g, '.$1').replace(/\.Array\.size$/, '.__size').split('.');
  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (cur[k] === undefined || cur[k] === null || typeof cur[k] !== 'object') cur[k] = /^\d+$/.test(parts[i + 1]) || parts[i + 1] === '__size' ? [] : {};
    cur = cur[k];
  }
  const last = parts[parts.length - 1];
  if (last === '__size') {
    if (Array.isArray(cur)) cur.length = Number(value);
    return;
  }
  const hasRef = objectReference && idOf(objectReference) !== '0';
  if (hasRef) cur[last] = objectReference;
  else if (objectReference && idOf(objectReference) === '0' && (value === '' || value === undefined || value === null) && typeof cur[last] === 'object') cur[last] = { fileID: '0' };
  else cur[last] = value === '' || value === null || Number.isNaN(Number(value)) ? value : Number(value);
}

/** Deep copy of a node tree + its fileID index so each instance gets its own overrides. */
export function cloneTree(root, index) {
  const nodeMap = new Map();
  const compMap = new Map();
  const cloneNode = (n) => {
    const c = { ...n, go: structuredClone(n.go), tf: structuredClone(n.tf), comps: n.comps.map((x) => { const y = { ...x, body: structuredClone(x.body) }; compMap.set(x, y); return y; }), children: n.children.map(cloneNode) };
    nodeMap.set(n, c);
    return c;
  };
  const r = cloneNode(root);
  const idx = new Map();
  for (const [id, t] of index) idx.set(id, { ...t, node: nodeMap.get(t.node), comp: t.comp ? compMap.get(t.comp) : undefined });
  return { root: r, index: idx };
}

/** Local TRS of a node (Unity space). */
export function localTRS(node) {
  const t = node.tf || {};
  const p = t.m_LocalPosition || {};
  const q = t.m_LocalRotation || {};
  const s = t.m_LocalScale || {};
  return { pos: [num(p.x), num(p.y), num(p.z)], rot: [num(q.x), num(q.y), num(q.z), num(q.w, 1)], scl: [num(s.x, 1), num(s.y, 1), num(s.z, 1)] };
}

export const isActive = (node) => num(node.go?.m_IsActive, 1) === 1 && !node.removed;
export { num, idOf };
