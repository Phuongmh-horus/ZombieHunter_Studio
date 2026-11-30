// Generic reader for Unity SerializedFile v22 (Unity 2022.3 Library/Artifacts) using the embedded type trees.
// Gives the objects exactly as Unity imported them (Mesh, Transform, Avatar, AnimationClip ...), used both as the
// geometry source and as the numeric oracle. Header/object-table layout follows AgeEvolution's unity-artifacts.mjs;
// the type-tree walk follows the public SerializedFile format (same algorithm as UnityPy / AssetStudio).
import fs from 'fs';

// Unity's built-in "common strings" buffer (offset | 0x80000000 in the type tree points here).
const COMMON = ['AABB', 'AnimationClip', 'AnimationCurve', 'AnimationState', 'Array', 'Base', 'BitField', 'bitset', 'bool', 'char', 'ColorRGBA', 'Component', 'data', 'deque', 'double', 'dynamic_array', 'FastPropertyName', 'first', 'float', 'Font', 'GameObject', 'Generic Mono', 'GradientNEW', 'GUID', 'GUIStyle', 'int', 'list', 'long long', 'map', 'Matrix4x4f', 'MdFour', 'MonoBehaviour', 'MonoScript', 'm_ByteSize', 'm_Curve', 'm_EditorClassIdentifier', 'm_EditorHideFlags', 'm_Enabled', 'm_ExtensionPtr', 'm_GameObject', 'm_Index', 'm_IsArray', 'm_IsStatic', 'm_MetaFlag', 'm_Name', 'm_ObjectHideFlags', 'm_PrefabInternal', 'm_PrefabParentObject', 'm_Script', 'm_StaticEditorFlags', 'm_Type', 'm_Version', 'Object', 'pair', 'PPtr<Component>', 'PPtr<GameObject>', 'PPtr<Material>', 'PPtr<MonoBehaviour>', 'PPtr<MonoScript>', 'PPtr<Object>', 'PPtr<Prefab>', 'PPtr<Sprite>', 'PPtr<TextAsset>', 'PPtr<Texture>', 'PPtr<Texture2D>', 'PPtr<Transform>', 'Prefab', 'Quaternionf', 'Rectf', 'RectInt', 'RectOffset', 'second', 'set', 'short', 'size', 'SInt16', 'SInt32', 'SInt64', 'SInt8', 'staticvector', 'string', 'TextAsset', 'TextMesh', 'Texture', 'Texture2D', 'Transform', 'TypelessData', 'UInt16', 'UInt32', 'UInt64', 'UInt8', 'unsigned int', 'unsigned long long', 'unsigned short', 'vector', 'Vector2f', 'Vector3f', 'Vector4f', 'm_ScriptingClassIdentifier', 'Gradient', 'Type*', 'int2_storage', 'int3_storage', 'BoundsInt', 'm_CorrespondingSourceObject', 'm_PrefabInstance', 'm_PrefabAsset', 'FileSize', 'Hash128', 'RenderingLayerMask'];
const COMMON_AT = new Map();
{
  let off = 0;
  for (const s of COMMON) {
    COMMON_AT.set(off, s);
    off += s.length + 1;
  }
}

class Cursor {
  constructor(buf, little) {
    this.buf = buf;
    this.dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    this.le = little;
    this.p = 0;
  }
  align(n = 4) { this.p = (this.p + n - 1) & ~(n - 1); }
  u8() { return this.dv.getUint8(this.p++); }
  i8() { return this.dv.getInt8(this.p++); }
  u16() { const v = this.dv.getUint16(this.p, this.le); this.p += 2; return v; }
  i16() { const v = this.dv.getInt16(this.p, this.le); this.p += 2; return v; }
  u32() { const v = this.dv.getUint32(this.p, this.le); this.p += 4; return v; }
  i32() { const v = this.dv.getInt32(this.p, this.le); this.p += 4; return v; }
  i64() { const v = this.dv.getBigInt64(this.p, this.le); this.p += 8; return v; }
  u64() { const v = this.dv.getBigUint64(this.p, this.le); this.p += 8; return v; }
  f32() { const v = this.dv.getFloat32(this.p, this.le); this.p += 4; return v; }
  f64() { const v = this.dv.getFloat64(this.p, this.le); this.p += 8; return v; }
  bytes(n) { const b = this.buf.subarray(this.p, this.p + n); this.p += n; return b; }
  cstr() { const e = this.buf.indexOf(0, this.p); const s = this.buf.toString('utf8', this.p, e); this.p = e + 1; return s; }
}

function readTree(c) {
  const count = c.i32();
  const strSize = c.i32();
  const raw = [];
  for (let i = 0; i < count; i++) {
    raw.push({ version: c.u16(), level: c.u8(), flags: c.u8(), typeOff: c.u32(), nameOff: c.u32(), size: c.i32(), index: c.i32(), meta: c.i32(), ref: c.u64() });
  }
  const strings = c.bytes(strSize);
  const str = (off) => (off & 0x80000000 ? COMMON_AT.get(off & 0x7fffffff) ?? `?${off & 0x7fffffff}` : strings.toString('utf8', off, strings.indexOf(0, off)));
  const nodes = raw.map((n) => ({ type: str(n.typeOff), name: str(n.nameOff), size: n.size, level: n.level, isArray: (n.flags & 1) !== 0, align: (n.meta & 0x4000) !== 0, children: [] }));
  const stack = [];
  for (const n of nodes) {
    while (stack.length && stack[stack.length - 1].level >= n.level) stack.pop();
    if (stack.length) stack[stack.length - 1].children.push(n);
    stack.push(n);
  }
  return nodes[0];
}

/** Parse header, types (with trees) and the object table. */
export function openSerialized(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32BE(8) !== 22) throw new Error(`${file}: SerializedFile version ${buf.readUInt32BE(8)} not supported`);
  const little = buf[16] === 0;
  const dataOffset = Number(buf.readBigUInt64BE(32));
  const c = new Cursor(buf, little);
  c.p = 48;
  c.cstr();
  c.i32();
  const hasTree = c.u8() !== 0;
  const types = [];
  const typeCount = c.i32();
  for (let i = 0; i < typeCount; i++) {
    const classId = c.i32();
    c.u8();
    c.i16();
    if (classId === 114) c.p += 16;
    c.p += 16;
    let tree = null;
    if (hasTree) {
      tree = readTree(c);
      const deps = c.i32();
      c.p += deps * 4;
    }
    types.push({ classId, tree });
  }
  const objectCount = c.i32();
  const objects = [];
  for (let i = 0; i < objectCount; i++) {
    c.align();
    const pathId = c.i64();
    const start = Number(c.i64()) + dataOffset;
    const size = c.u32();
    const type = types[c.i32()];
    objects.push({ pathId: String(pathId), start, size, classId: type.classId, tree: type.tree });
  }
  // Script types then externals (fileID k>0 in a PPtr -> externals[k-1]).
  const scriptCount = c.i32();
  for (let i = 0; i < scriptCount; i++) {
    c.i32();
    c.align();
    c.i64();
  }
  const externals = [];
  const extCount = c.i32();
  for (let i = 0; i < extCount; i++) {
    c.cstr();
    const g = c.bytes(16);
    let guid = '';
    for (const b of g) guid += (b & 15).toString(16) + (b >> 4).toString(16);
    c.i32();
    externals.push({ guid, path: c.cstr() });
  }
  return { file, buf, little, objects, externals, byId: new Map(objects.map((o) => [o.pathId, o])) };
}

const PRIM = {
  bool: (c) => c.u8() !== 0, char: (c) => c.u8(), UInt8: (c) => c.u8(), SInt8: (c) => c.i8(),
  SInt16: (c) => c.i16(), short: (c) => c.i16(), UInt16: (c) => c.u16(), 'unsigned short': (c) => c.u16(),
  SInt32: (c) => c.i32(), int: (c) => c.i32(), UInt32: (c) => c.u32(), 'unsigned int': (c) => c.u32(), Type: (c) => c.i32(),
  SInt64: (c) => String(c.i64()), 'long long': (c) => String(c.i64()), UInt64: (c) => String(c.u64()), 'unsigned long long': (c) => String(c.u64()), FileSize: (c) => String(c.u64()),
  float: (c) => c.f32(), double: (c) => c.f64(),
};

function readNode(c, node) {
  let value;
  if (node.type === 'string') {
    const n = c.i32();
    value = c.buf.toString('utf8', c.p, c.p + n);
    c.p += n;
    c.align();
    return value;
  }
  if (node.type === 'TypelessData') {
    const n = c.i32();
    value = c.bytes(n);
    c.align();
    return value;
  }
  if (PRIM[node.type] && !node.children.length) {
    value = PRIM[node.type](c);
  } else if (node.children.length === 1 && node.children[0].isArray) {
    value = readArray(c, node.children[0]);
  } else if (node.isArray) {
    value = readArray(c, node);
  } else {
    value = {};
    for (const child of node.children) value[child.name] = readNode(c, child);
  }
  if (node.align) c.align();
  return value;
}

function readArray(c, arr) {
  const n = c.i32();
  const elem = arr.children[1];
  // Fast paths for big primitive arrays.
  if (elem.type === 'UInt8' || elem.type === 'char') {
    const b = c.bytes(n);
    if (arr.align || elem.align) c.align();
    return b;
  }
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = readNode(c, elem);
  if (arr.align) c.align();
  return out;
}

/** Read one object (by pathId string) into a plain JS object using its type tree. */
export function readObject(sf, pathId) {
  const o = typeof pathId === 'string' ? sf.byId.get(pathId) : pathId;
  if (!o) return null;
  const c = new Cursor(sf.buf.subarray(o.start, o.start + o.size), sf.little);
  const v = readNode(c, o.tree);
  return v;
}

export const CLASS = { GameObject: 1, Transform: 4, MeshRenderer: 23, MeshFilter: 33, Mesh: 43, AnimationClip: 74, Animator: 95, Avatar: 90, SkinnedMeshRenderer: 137, Material: 21 };

/** All objects of a class id. */
export function objectsOf(sf, classId) {
  return sf.objects.filter((o) => o.classId === classId);
}

/** Artifact PPtr {m_FileID, m_PathID} -> YAML-style {fileID, guid} (selfGuid for local objects). */
export function pptrRef(sf, ptr, selfGuid) {
  if (!ptr || ptr.m_PathID === '0') return { fileID: '0' };
  if (ptr.m_FileID === 0) return { fileID: ptr.m_PathID, guid: selfGuid };
  const ext = sf.externals[ptr.m_FileID - 1];
  return { fileID: ptr.m_PathID, guid: ext?.guid ?? null, extPath: ext?.path };
}
