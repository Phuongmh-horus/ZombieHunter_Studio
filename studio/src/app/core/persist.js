// Persistence: IndexedDB key/value store (memory fallback), autosave of the open project, project files (.scproj.json), UI prefs (localStorage).
import { editor } from './editor.js';
import { debounce, downloadText, slug, deepClone, uid } from './util.js';
import studioConfig from '../../../studio.config.json';

export const PROJECT_FORMAT = studioConfig.id + '-project';
const PROJECT_EXTENSION = studioConfig.projectExtension || 'scproj';
// Stable product identity, independent of HTML file name, URL/query and adapter implementation.
// Never auto-adopt the old shared database: its records have no trustworthy owner.
export const STUDIO_ID = studioConfig.id;
if (typeof STUDIO_ID !== 'string' || !/^[a-z][a-z0-9-]*$/.test(STUDIO_ID)) {
  throw new Error('studio.config.json.id must be a unique, stable kebab-case Studio id');
}
const DB = 'studio-projects.v2:' + encodeURIComponent(STUDIO_ID), STORE = 'kv';
let _db = null;
const mem = new Map();

function openDb() {
  if (_db) return _db;
  _db = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (e) { resolve(null); }
  });
  return _db;
}
const tx = (db, mode, fn) => new Promise((resolve, reject) => {
  const t = db.transaction(STORE, mode); const s = t.objectStore(STORE); const r = fn(s);
  t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
});
export const kv = {
  async get(k) { const db = await openDb(); if (!db) return mem.get(k); try { return await tx(db, 'readonly', (s) => s.get(k)); } catch (e) { return mem.get(k); } },
  async set(k, v, allowed = () => true) {
    const db = await openDb();
    if (!allowed()) return;
    if (!db) { mem.set(k, v); return; }
    try { await tx(db, 'readwrite', (s) => s.put(v, k)); } catch (e) { if (allowed()) mem.set(k, v); }
  },
  async del(k) { const db = await openDb(); mem.delete(k); if (db) try { await tx(db, 'readwrite', (s) => s.delete(k)); } catch (e) { /* ignore */ } },
  async keys(prefix = '') {
    const db = await openDb();
    if (!db) return [...mem.keys()].filter((k) => k.startsWith(prefix));
    try { const ks = await tx(db, 'readonly', (s) => s.getAllKeys()); return ks.filter((k) => String(k).startsWith(prefix)); } catch (e) { return []; }
  },
};

// ------------------------------------------------------------------------------------------------------------------ UI prefs
const UI_KEY = studioConfig.flat + '.ui.v1';
export function loadUiPrefs() {
  try { const j = JSON.parse(localStorage.getItem(UI_KEY) || 'null'); if (j && typeof j === 'object') return j; } catch (e) { /* ignore */ }
  return null;
}
const saveUi = debounce(() => {
  try {
    const { lang, inspectorW, dockH, inspectorOpen, dockOpen, inspectorTab, dockTab, collapsed, hudTips } = editor.ui;
    localStorage.setItem(UI_KEY, JSON.stringify({ lang, inspectorW, dockH, inspectorOpen, dockOpen, inspectorTab, dockTab, collapsed, hudTips, layers: editor.view.layers, network: editor.network }));
  } catch (e) { /* ignore */ }
}, 400);

// ------------------------------------------------------------------------------------------------------------------ projects
/** plain-object snapshot of the document */
export function projectSnapshot() {
  const L = editor.level;
  return {
    format: PROJECT_FORMAT, version: 1, studioId: STUDIO_ID, id: editor.project.id, savedAt: Date.now(), name: editor.levelName,
    source: editor.project.source, network: editor.network,
    level: JSON.parse(JSON.stringify(L)),               // the stage JSON, lossless
    levelText: stageText(L),                            // same stage as Unity text: keeps the original number lexemes across reloads (workspace module)
    settings: deepClone(editor.settings), ad: deepClone(editor.ad),
  };
}
function stageText(L) { try { const A = editor.adapter; return A.serializeLevel ? A.serializeLevel(L) : undefined; } catch (e) { return undefined; } }
export async function saveCurrent() {
  if (!editor.level) return;
  const project = editor.project, snap = projectSnapshot();
  const active = () => editor.project === project;
  await kv.set('project:' + snap.id, snap);
  if (!active()) return;
  await kv.set('current', snap.id, active);
  if (!active()) return;
  project.savedAt = snap.savedAt;
  project.dirty = false;
  editor.emit('project');
}
export async function listProjects() {
  const keys = await kv.keys('project:');
  const out = [];
  for (const k of keys) {
    const p = await kv.get(k);
    if (p && p.level && ownsProject(p)) out.push({ id: p.id, name: p.name || p.level.DraftName || ('Stage ' + p.level.StageId), savedAt: p.savedAt, rows: p.level.Grid && p.level.Grid.Rows, source: p.source });
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}
export async function loadProject(id) {
  const p = await kv.get('project:' + id);
  if (!p || !ownsProject(p)) return false;
  applyProject(p, id);
  return true;
}
// Untagged files are accepted only through explicit file import for legacy recovery.
const ownsProject = (p) => p.studioId === STUDIO_ID;
export function applyProject(p, id) {
  if (p.studioId != null && !ownsProject(p)) throw new Error('This project belongs to another Studio: ' + p.studioId);
  editor.loadLevel(p.levelText || p.level, { source: p.source || '', settings: p.settings || null, ad: p.ad || null, network: p.network, projectId: id || p.id });
  editor.project.savedAt = p.savedAt || 0;
}
/** rename a saved project: its list name and the stage's DraftName (what levelName shows); the open project is renamed in the editor too (one undo step) */
export async function renameProject(id, name) {
  const p = await kv.get('project:' + id);
  if (!p || !ownsProject(p) || !name) return false;
  p.name = name; p.level.DraftName = name;
  if (p.levelText !== undefined) p.levelText = stageText(p.level);   // loading prefers the text: keep it in step
  await kv.set('project:' + id, p);
  if (editor.project.id === id && editor.level) editor.patch('level', 'DraftName', name, { label: 'rename project' });
  return true;
}
/** a copy of a saved project under a new id (" (copy)" name); returns the new id */
export async function duplicateProject(id, name) {
  const p = await kv.get('project:' + id);
  if (!p || !ownsProject(p)) return null;
  const c = deepClone(p), nid = uid('p');
  c.id = nid; c.savedAt = Date.now(); c.name = name || `${p.name} (copy)`; c.level.DraftName = c.name;
  if (c.levelText !== undefined) c.levelText = stageText(c.level);
  await kv.set('project:' + nid, c);
  return nid;
}
export async function deleteProject(id) {
  if (editor.project.id === id) {
    editor.project = { ...editor.project, id: uid('p'), savedAt: 0, dirty: true };
    editor.emit('project');
  }
  const key = 'project:' + id;
  mem.delete(key);
  if (mem.get('current') === id) mem.delete('current');
  const db = await openDb();
  if (db) try {
    await tx(db, 'readwrite', (store) => {
      store.delete(key);
      const current = store.get('current');
      current.onsuccess = () => { if (current.result === id) store.delete('current'); };
    });
  } catch (e) { /* storage unavailable */ }
}
/** restore the last open project; false when there is none */
export async function restoreCurrent() {
  try {
    const id = await kv.get('current');
    if (!id) return false;
    return await loadProject(id);
  } catch (e) { console.warn('restore failed', e); return false; }
}
/** download the document as a project file */
export function downloadProject() {
  const snap = projectSnapshot();
  downloadText(JSON.stringify(snap), `${slug(snap.name)}.${PROJECT_EXTENSION}.json`, 'application/json');
}
export function downloadLevelJson() {
  downloadText(JSON.stringify(editor.level), `${slug(editor.levelName)}.level.json`, 'application/json');
}
/** open a file chosen by the user: a project (.scproj.json) or a plain level JSON. Throws with a readable message. */
export async function openFile(file) {
  const text = await file.text();
  let j;
  try { j = JSON.parse(text); } catch (e) { throw new Error('File is not valid JSON'); }
  const project = j && (j.format === PROJECT_FORMAT || (j.studioId != null && j.format === j.studioId + '-project'));
  const level = j && ((j.Grid && (j.StageId != null || j.Strips)) || editor.adapter.acceptLevelFile?.(j));
  if (project || level) {
    if (editor.dirty) await saveCurrent();
    if (project) { applyProject(j, uid('p')); return 'project'; }
    editor.loadLevel(j, { source: 'file:' + file.name, settings: null, ad: null });
    return 'level';
  }
  throw new Error('Not a Studio Core project or level file');
}
export function pickFile(accept = '.json,.scproj.json,application/json') {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.style.display = 'none';
    i.onchange = () => { resolve(i.files[0] || null); i.remove(); };
    document.body.appendChild(i); i.click();
  });
}

// ------------------------------------------------------------------------------------------------------------------ autosave
/** autosave delay in ms (the workspace settings panel changes it) */
export const autosave = { ms: 1800 };
export function startAutosave() {
  const save = debounce((project) => {
    if (editor.project === project) saveCurrent().catch((e) => console.warn('autosave failed', e));
  }, () => autosave.ms);
  for (const t of ['level', 'settings', 'ad']) editor.on(t, (e) => { if (e && e.kind === 'load') return; save(editor.project); });
  for (const t of ['ui', 'view', 'project']) editor.on(t, saveUi);
  window.addEventListener('beforeunload', () => { save.flush(); saveUi.flush(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save.flush(); saveUi.flush(); } });
  return save;
}
