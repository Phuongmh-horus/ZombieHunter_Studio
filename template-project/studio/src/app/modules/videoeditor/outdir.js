// The folder the Recorder writes its files to (Output File > Path). A browser never gives a real path: the user picks a folder once (File System Access API),
// the handle is kept in IndexedDB and reused by every take; without one (or in a browser without the API) the file goes to the downloads folder as before.
import { editor } from '../../core/editor.js';
import { freeName } from './recorder.mjs';
import studioConfig from '../../../../studio.config.json';

const DB = 'studio-recorder.v1:' + encodeURIComponent(studioConfig.id), STORE = 'kv', KEY = 'outdir';
let cur = null;   // the stored FileSystemDirectoryHandle

export const dirSupported = () => typeof globalThis.showDirectoryPicker === 'function';
export const dirName = () => (cur ? cur.name : '');

const idb = () => new Promise((res, rej) => {
  const q = indexedDB.open(DB, 1);
  q.onupgradeneeded = () => q.result.createObjectStore(STORE);
  q.onsuccess = () => res(q.result);
  q.onerror = () => rej(q.error);
});
async function kv(mode, fn) {
  const db = await idb();
  try { return await new Promise((res, rej) => { const tx = db.transaction(STORE, mode), r = fn(tx.objectStore(STORE)); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); } finally { db.close(); }
}
if (typeof indexedDB !== 'undefined' && dirSupported()) kv('readonly', (s) => s.get(KEY)).then((h) => { if (h) { cur = h; editor.emit('recorder'); } }).catch(() => {});

/** ask for the folder; `win` = the window of the click (the picker needs that window's user gesture). Returns the handle, null when the user cancels */
export async function chooseDir(win = globalThis) {
  const pick = win.showDirectoryPicker || globalThis.showDirectoryPicker;
  if (typeof pick !== 'function') return null;
  try {
    const h = await pick.call(win, { id: 'recorder-out', mode: 'readwrite', startIn: 'videos' });
    cur = h;
    try { await kv('readwrite', (s) => s.put(h, KEY)); } catch (e) { /* kept for this session only */ }
    editor.emit('recorder');
    return h;
  } catch (e) { return null; }
}
export async function clearDir() {
  cur = null;
  try { await kv('readwrite', (s) => s.delete(KEY)); } catch (e) { /* nothing stored */ }
  editor.emit('recorder');
}

/** the folder to write to: the saved one (permission asked again when the browser dropped it), else the picker. null = use a download.
 *  Call it from the click that stops the take: the permission prompt and the picker both need the user's gesture. */
export async function ensureDir(win = globalThis) {
  if (!dirSupported()) return null;
  if (cur) {
    try {
      const o = { mode: 'readwrite' };
      if ((await cur.queryPermission(o)) === 'granted' || (await cur.requestPermission(o)) === 'granted') return cur;
    } catch (e) { /* the folder is gone: pick another */ }
  }
  return chooseDir(win);
}

/** write `bytes` as a new file of `dir` (never over an existing one); returns the name used */
export async function writeToDir(dir, bytes, name) {
  const taken = async (n) => { try { await dir.getFileHandle(n); return true; } catch (e) { return false; } };
  const file = await freeName(taken, name);
  const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
  try { await w.write(bytes); } finally { await w.close(); }
  return file;
}
