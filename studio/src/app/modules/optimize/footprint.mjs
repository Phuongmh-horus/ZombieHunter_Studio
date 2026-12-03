// What a build really contains and why, derived ONLY from the game's own answer (GameAdapter.assetManifest(compiled, settings, { bank })) and the JSON documents inside it.
// Pure functions + two thin async helpers that take the adapter and the bank as arguments (node tests, the CLI and the panel share them). Nothing here knows a weapon id, a map
// or a folder of one game: the files are the manifest's, the dependency graph is read from the documents, so a pack that another agent adds to unityFilesFor / prefabsFor later
// is audited the same way.
//
//   manifestOf({ adapter, level, settings, bank })  -> { files, reasons, replace, compiled }          the set the exporter packs (plus level.json)
//   loadDocs(bank, files)                           -> Map(path -> json)                              the JSON documents of the build
//   buildRefs(docs, files)                          -> Map(file -> Set(doc paths that name it))       dependency graph (who needs this file)
//   ownerOf(file, refs)                             -> 'Weapon87' | 'map: wwz02_section1' | ''       the pack a file belongs to
//   auditFootprint(...)                             -> [{ code, severity, path, message }]            what should not be there
//   diffFiles(before, after)                        -> { dropped, added }                             what a setting changes in the build

const isDoc = (p) => /\.json$/i.test(p);

/** the manifest of a scenario through the game's own adapter (the exporter calls the same hook) */
export async function manifestOf({ adapter, level, settings = {}, bank, compiled }) {
  const C = compiled || adapter.compileLevel(level);
  const m = (await adapter.assetManifest(C, settings, { bank })) || {};
  return { files: [...new Set(m.files || [])].sort(), reasons: m.reasons || {}, replace: m.replace || {}, compiled: C };
}

/** { dropped, added } between two path lists */
export function diffFiles(before, after) {
  const a = new Set(before), b = new Set(after);
  return { dropped: [...a].filter((p) => !b.has(p)).sort(), added: [...b].filter((p) => !a.has(p)).sort() };
}

/** parse every JSON document of the build (a document the bank cannot read is skipped) */
export async function loadDocs(bank, files) {
  const docs = new Map();
  for (const p of files) {
    if (!isDoc(p) || p === 'level.json') continue;
    try { const j = await bank.json(p); if (j && typeof j === 'object') docs.set(p, j); } catch { /* not a readable document */ }
  }
  return docs;
}

/** suffix keys of a path with at least two segments ('unity/lite/textures/x.webp' -> itself, 'lite/textures/x.webp', 'textures/x.webp'): documents name files relative to a folder */
function keyTable(files) {
  const keys = new Map(), dup = new Set();
  for (const f of files) {
    const parts = f.split('/');
    for (let i = 0; i < parts.length - 1; i++) {
      const k = parts.slice(i).join('/');
      if (keys.has(k) && keys.get(k) !== f) dup.add(k); else keys.set(k, f);
    }
    keys.set(f, f);
  }
  for (const k of dup) if (!files.includes(k)) keys.delete(k);      // ambiguous suffixes name no file
  return keys;
}

/** Map(file -> Set(doc paths)): a document "names" a file when one of its string values is the file's path (or a folder-relative tail of it) */
export function buildRefs(docs, files) {
  const keys = keyTable(files), refs = new Map(files.map((f) => [f, new Set()]));
  const walk = (v, doc) => {
    if (typeof v === 'string') { const f = keys.get(v); if (f && f !== doc) refs.get(f).add(doc); }
    else if (Array.isArray(v)) { for (const x of v) walk(x, doc); }
    else if (v && typeof v === 'object') { for (const x of Object.values(v)) walk(x, doc); }
  };
  for (const [doc, j] of docs) walk(j, doc);
  return refs;
}

/** short name of a document as a "pack": models/Weapon87.json -> Weapon87, scenes/x.json -> map: x, vfx/Y.json -> vfx: Y */
export function packLabel(doc) {
  const m = /(?:^|\/)(models|vfx|scenes)\/([^/]+)\.json$/.exec(doc);
  if (m) return m[1] === 'scenes' ? `map: ${m[2]}` : m[1] === 'vfx' ? `vfx: ${m[2]}` : m[2];
  return /(?:^|\/)([^/]+)\.json$/.exec(doc) ? doc.split('/').pop().replace(/\.json$/, '') : doc;
}
/** the pack a file belongs to: itself when it is a document, else the first document that names it ('' = named by nobody) */
export function ownerOf(file, refs) {
  if (isDoc(file)) return packLabel(file);
  const r = refs.get(file);
  if (!r || !r.size) return '';
  return packLabel([...r].sort()[0]);
}

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
/** the ways a pack id can be written in a scenario: itself, the letter + number form (Weapon87 -> w87), its last '_' part (play_lmg -> lmg) */
export function idTokens(id) {
  const n = norm(id), out = new Set([n]);
  const m = /^([a-z])[a-z]*?(\d+)$/.exec(n);
  if (m) out.add(m[1] + m[2]);
  const tail = String(id).split('_').pop();
  if (tail && tail !== id) out.add(norm(tail));
  out.delete('');
  return out;
}
/** every key and string value of the given objects, normalised (alphanumeric, lower case): what the scenario says by name */
export function scenarioStrings(...objects) {
  const out = new Set();
  const walk = (v, d) => {
    if (d > 8) return;
    if (typeof v === 'string') { if (v.length < 80) out.add(norm(v)); }
    else if (Array.isArray(v)) { for (const x of v) walk(x, d + 1); }
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(norm(k)); walk(x, d + 1); }
  };
  for (const o of objects) walk(o, 0);
  out.delete('');
  return out;
}

/**
 * Things that should not be in a build, found without knowing the game:
 *   ORPHAN_FILE            a non-document file that no shipped document names (dead bytes)                                   warning
 *   LOSSLESS_SHIPPED       a file of the lossless 'original' tier is in the build                                           error
 *   MISSING_FILE           a listed file the bank does not hold (when `has` is given)                                       error
 *   HEAVY_PACK_UNREFERENCED a model / vfx pack of >= `heavy` stored bytes whose id the scenario never mentions               info (the game may pull it in indirectly, e.g. a pickup that swaps the gun)
 * @param a.files  paths of the build   a.docs / a.refs  loadDocs / buildRefs   a.rows  buildRows() (stored bytes)   a.scenario  scenarioStrings(...)
 */
export function auditFootprint({ files, docs, refs, rows = [], scenario = new Set(), has = null, heavy = 100000, allowOriginal = false }) {
  const out = [], packed = new Map(rows.map((r) => [r.path, r.packed]));
  for (const f of files) {
    if (f === 'level.json') continue;
    if (!allowOriginal && /(?:^|\/)original\//.test(f)) out.push({ code: 'LOSSLESS_SHIPPED', severity: 'error', path: f, message: `${f} belongs to the lossless tier and must not ship` });
    if (has && !has(f)) out.push({ code: 'MISSING_FILE', severity: 'error', path: f, message: `${f} is listed by the manifest but the bank does not hold it` });
    if (!isDoc(f) && !(refs.get(f) && refs.get(f).size)) out.push({ code: 'ORPHAN_FILE', severity: 'warning', path: f, message: `${f} is not named by any document of the build` });
  }
  for (const [doc] of docs) {
    if (!/(?:^|\/)(models|vfx)\/[^/]+\.json$/.test(doc)) continue;
    const id = doc.split('/').pop().replace(/\.json$/, '');
    let bytes = packed.get(doc) || 0;
    for (const [f, r] of refs) if (r.size === 1 && r.has(doc)) bytes += packed.get(f) || 0;
    if (bytes < heavy) continue;
    if ([...idTokens(id)].some((t) => scenario.has(t))) continue;
    out.push({ code: 'HEAVY_PACK_UNREFERENCED', severity: 'info', path: doc, message: `${id} (${bytes} stored bytes) is in the build but the scenario never mentions it by name`, bytes });
  }
  return out;
}

/** pack sizes of a build: [{ pack, files, bytes }] by owner, biggest first (stored bytes; files named by several packs go to the first) */
export function packSizes(rows, refs) {
  const m = new Map();
  for (const r of rows) {
    const o = ownerOf(r.path, refs) || '-';
    const e = m.get(o) || { pack: o, files: 0, bytes: 0 };
    e.files++; e.bytes += r.bytes; m.set(o, e);
  }
  return [...m.values()].sort((a, b) => b.bytes - a.bytes);
}
