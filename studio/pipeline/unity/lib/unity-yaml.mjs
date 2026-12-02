// Origin: AgeEvolution_Studio/pipeline/unity/unity-yaml.mjs (copied 2026-11-30), YAML lib vendored.
// Đọc file YAML của Unity (.asset/.prefab/.mat/.meta) thành object JS thuần.
// Phỏng theo Tools/BalanceSimulator/export/unity-yaml.mjs, bổ sung tra cứu GUID hai chiều
// và đọc .meta. Unity dùng YAML 1.1 với tag riêng (--- !u!114 &id); fileID có thể vượt quá
// 2^53 nên luôn giữ dạng chuỗi để không mất chính xác.
import fs from 'fs';
import path from 'path';
import YAML from '../vendor/yaml/index.js';

const DOC_HEADER = /^--- !u!(\d+) &(-?\d+)( stripped)?\s*$/;
const SCRIPT_GUID = /m_Script: \{fileID: -?\d+, guid: ([0-9a-f]{32})/;
const IGNORED_DIRS = new Set(['Library', 'Temp', 'node_modules', '.git']);

/** Quét toàn bộ .meta dưới các thư mục gốc để tra GUID -> đường dẫn asset (dùng dấu '/'). */
export function buildGuidMap(roots) {
  const map = new Map();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith('.meta')) {
        const head = fs.readFileSync(full, 'utf8').slice(0, 200);
        const match = head.match(/^guid: ([0-9a-f]{32})/m);
        if (match) {
          map.set(match[1], full.slice(0, -5).split(path.sep).join('/'));
        }
      }
    }
  };
  for (const root of roots) {
    walk(root);
  }
  return map;
}

/**
 * Chuỗi nhiều dòng của Unity (ví dụ `m_text: 'dòng 1<newline>dòng 2'`) có các dòng tiếp theo ở cột 0;
 * YAML yêu cầu chúng thụt sâu hơn khoá, nên thụt lại trước khi parse (dòng trống giữ nguyên).
 */
function indentMultilineScalars(text) {
  return text.replace(/^([ \t]*)[\w]+: '(?:[^']|'')*'[ \t]*$/gm, (block, indent) => {
    if (!block.includes('\n')) {
      return block;
    }
    const pad = `${indent}  `;
    return block.split('\n').map((line, i) => (i === 0 || line.trim() === '' ? line : pad + line)).join('\n');
  });
}

/** Bọc các giá trị dễ bị YAML hiểu sai (id lớn, chuỗi hex) trong dấu nháy. */
function protectScalars(text) {
  return indentMultilineScalars(text)
    .replace(/fileID: (-?\d+)/g, 'fileID: "$1"')
    // GUID trong flow map ({fileID, guid, type}) như 0000000000000000e000000000000000 bị YAML đọc thành số 0.
    .replace(/guid: ([0-9a-f]{32})\b/g, 'guid: "$1"')
    .replace(/^(\s*-?\s*rid: )(-?\d+)\s*$/gm, '$1"$2"')
    .replace(/^(\s*[\w]+: )([0-9a-f]{8,})\s*$/gm, (all, key, value) => (value.length % 8 === 0 ? `${key}"${value}"` : all));
}

/** Parse một document (cache trên chính document). */
export function parseDoc(doc, filePath = '') {
  if (doc.parsed) {
    return doc.parsed;
  }
  let parsed = {};
  try {
    parsed = YAML.parse(protectScalars(doc.raw), { uniqueKeys: false, maxAliasCount: -1 }) || {};
  } catch (error) {
    throw new Error(`Không đọc được YAML trong ${filePath} (fileID ${doc.fileId}): ${error.message}`);
  }
  const type = Object.keys(parsed)[0];
  doc.parsed = { type, body: parsed[type] || {} };
  return doc.parsed;
}

/** Tách file Unity thành các document thô; parse lười khi cần. */
export function splitUnityFile(filePath) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const docs = [];
  let current = null;
  for (const line of lines) {
    const header = line.match(DOC_HEADER);
    if (header) {
      current = { classId: Number(header[1]), fileId: header[2], stripped: Boolean(header[3]), lines: [] };
      docs.push(current);
      continue;
    }
    if (current) {
      current.lines.push(line);
    }
  }
  return docs.map((d) => {
    const raw = d.lines.join('\n');
    const typeMatch = raw.match(/^(\w+):/);
    const guidMatch = raw.match(SCRIPT_GUID);
    return {
      classId: d.classId,
      fileId: d.fileId,
      stripped: d.stripped,
      type: typeMatch ? typeMatch[1] : null,
      scriptGuid: guidMatch ? guidMatch[1] : null,
      raw,
    };
  });
}

/** Giải mã chuỗi hex little-endian của Unity thành mảng số nguyên. */
export function decodeHexInts(value, byteSize = 4) {
  if (Array.isArray(value)) {
    return value.map(Number);
  }
  if (value === null || value === undefined || value === '') {
    return [];
  }
  const hex = String(value);
  const width = byteSize * 2;
  const result = [];
  for (let i = 0; i + width <= hex.length; i += width) {
    let n = 0;
    for (let b = byteSize - 1; b >= 0; b--) {
      n = n * 256 + parseInt(hex.substr(i + b * 2, 2), 16);
    }
    const max = 2 ** (byteSize * 8);
    if (n >= max / 2) {
      n -= max;
    }
    result.push(n);
  }
  return result;
}

/** Danh sách số được Unity ghi dạng YAML list hoặc hex; luôn trả mảng số. */
export function numberList(value) {
  if (Array.isArray(value)) {
    return value.map(Number);
  }
  if (typeof value === 'string') {
    return decodeHexInts(value);
  }
  if (typeof value === 'number') {
    return [value];
  }
  return [];
}

/** Ánh xạ SerializeReference (rid) -> { className, data } của một document. */
export function referenceMap(body) {
  const map = new Map();
  const refs = body?.references?.RefIds || [];
  for (const ref of refs) {
    map.set(String(ref.rid), { className: ref.type?.class, data: ref.data || {} });
  }
  return map;
}

/** Bộ đọc project Unity có cache: tra GUID, đọc document, đọc .meta, đọc ScriptableObject. */
export class UnityProject {
  constructor(assetsRoot, scanRoots) {
    this.assetsRoot = assetsRoot;
    this.repoRoot = path.dirname(assetsRoot);
    this.guidMap = buildGuidMap(scanRoots);
    this.pathToGuid = new Map([...this.guidMap].map(([guid, p]) => [p, guid]));
    this.docCache = new Map();
    this.metaCache = new Map();
  }

  pathOf(guid) {
    return this.guidMap.get(guid) || null;
  }

  guidOf(assetPath) {
    return this.pathToGuid.get(assetPath) || null;
  }

  /** Đường dẫn tương đối so với thư mục repo (ổn định giữa các máy). */
  rel(assetPath) {
    return path.relative(this.repoRoot, assetPath).split(path.sep).join('/');
  }

  docs(filePath) {
    if (!this.docCache.has(filePath)) {
      this.docCache.set(filePath, splitUnityFile(filePath));
    }
    return this.docCache.get(filePath);
  }

  /** Đọc .meta (YAML thường, không phải document Unity). */
  meta(assetPath) {
    if (!this.metaCache.has(assetPath)) {
      const text = fs.readFileSync(`${assetPath}.meta`, 'utf8');
      this.metaCache.set(assetPath, YAML.parse(protectScalars(text), { uniqueKeys: false, maxAliasCount: -1 }) || {});
    }
    return this.metaCache.get(assetPath);
  }

  /** Tên file script (không đuôi) theo GUID của m_Script. */
  scriptNameOf(guid) {
    const p = guid ? this.pathOf(guid) : null;
    return p ? path.basename(p, '.cs') : null;
  }

  /** Đọc ScriptableObject: trả body của MonoBehaviour gốc. */
  readScriptable(filePath) {
    const doc = this.docs(filePath).find((d) => d.type === 'MonoBehaviour');
    if (!doc) {
      throw new Error(`File ${filePath} không có MonoBehaviour.`);
    }
    return parseDoc(doc, filePath).body;
  }

  /** Đọc ScriptableObject theo reference {fileID, guid}. */
  readRef(ref) {
    if (!ref || !ref.guid) {
      return null;
    }
    const p = this.pathOf(ref.guid);
    if (!p || !p.endsWith('.asset')) {
      return null;
    }
    return { path: p, body: this.readScriptable(p) };
  }
}
