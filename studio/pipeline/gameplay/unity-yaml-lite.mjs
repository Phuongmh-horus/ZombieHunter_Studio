// Minimal reader for Unity Force-Text YAML (MonoBehaviour / ScriptableObject documents).
// Handles block maps, block lists (Unity writes `key:\n- item` at the key's own indent), flow maps `{fileID: 1, guid: x, type: 3}`.
// shortcut: no multi-line scalars, anchors or quoted keys; enough for SO assets and component blocks.
import fs from 'node:fs';
import path from 'node:path';

export function scalar(s) {
  s = s.trim();
  if (s === '') return null;
  if (s.startsWith('[') && s.endsWith(']')) return s.slice(1, -1).trim() ? s.slice(1, -1).split(',').map(scalar) : [];
  if (s.startsWith('{') && s.endsWith('}')) {
    const o = {};
    for (const part of s.slice(1, -1).split(',')) { const i = part.indexOf(':'); if (i > 0) o[part.slice(0, i).trim()] = scalar(part.slice(i + 1)); }
    return o;
  }
  if (/^0\d/.test(s)) return s;   // hex-packed arrays (e.g. int[] as 0200000001000000) start with a zero digit
  if (/^-?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s)) { const n = Number(s); return Number.isInteger(n) && !Number.isSafeInteger(n) ? s : n; }   // 64-bit fileIDs stay strings
  return s;
}

const ind = (l) => l.length - l.trimStart().length;
const KV = /^([^:{}]+?):(?:\s+(.*))?$/;

/** Parse lines (one document body) into an object. */
export function parseBlock(all) {
  const lines = all.filter((l) => l.trim() && !l.trimStart().startsWith('#'));
  let i = 0;
  function value(keyIndent) {
    if (i >= lines.length) return null;
    const n = ind(lines[i]), t = lines[i].trim();
    if ((t === '-' || t.startsWith('- ')) && n >= keyIndent) return list(n);
    if (n > keyIndent) return map(n);
    return null;
  }
  function map(at) {
    const o = {};
    while (i < lines.length && ind(lines[i]) === at && !lines[i].trim().startsWith('- ')) {
      const m = KV.exec(lines[i].trim()); i++;
      if (!m) continue;
      o[m[1].trim()] = m[2] !== undefined && m[2].trim() !== '' ? scalar(m[2]) : value(at);
    }
    return o;
  }
  function list(at) {
    const a = [];
    while (i < lines.length && ind(lines[i]) === at && (lines[i].trim() === '-' || lines[i].trim().startsWith('- '))) {
      const rest = lines[i].trim().slice(1).trim();
      const m = rest.startsWith('{') ? null : KV.exec(rest);
      i++;
      if (m) {
        const item = {};
        item[m[1].trim()] = m[2] !== undefined && m[2].trim() !== '' ? scalar(m[2]) : value(at + 2);
        if (i < lines.length && ind(lines[i]) === at + 2 && !lines[i].trim().startsWith('- ')) Object.assign(item, map(at + 2));
        a.push(item);
      } else a.push(scalar(rest));
    }
    return a;
  }
  return lines.length ? map(ind(lines[0])) : {};
}

/** Split a Unity YAML file into documents: [{classId, fileId, type, body}] */
export function readDocs(file) {
  const text = fs.readFileSync(file, 'utf8');
  const out = [];
  const parts = text.split(/^--- !u!(\d+) &(-?\d+)( stripped)?[ \t]*$/m);
  for (let i = 1; i < parts.length; i += 4) {
    const lines = parts[i + 3].split(/\r?\n/);
    const head = lines.findIndex((l) => /^\w+:\s*$/.test(l));
    if (head < 0) continue;
    out.push({ classId: +parts[i], fileId: parts[i + 1], type: lines[head].replace(':', '').trim(), body: parseBlock(lines.slice(head + 1)) });
  }
  return out;
}

/** guid -> path relative to the project root, from every .meta under root/Assets. */
export function guidMap(root) {
  const map = new Map();
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.meta')) {
        const fd = fs.openSync(p, 'r'); const buf = Buffer.alloc(200); fs.readSync(fd, buf, 0, 200, 0); fs.closeSync(fd);
        const m = /guid: ([0-9a-f]{32})/.exec(buf.toString('utf8'));
        if (m) map.set(m[1], path.relative(root, p.slice(0, -5)));
      }
    }
  };
  walk(path.join(root, 'Assets'));
  return map;
}

/** First MonoBehaviour body of an asset file (ScriptableObject). */
export const readSO = (file) => readDocs(file).find((d) => d.type === 'MonoBehaviour')?.body;
