// Styles and fonts shared by every window of the studio. A panel in its own window (windows.jsx) has its own document, but a game adds its CSS (<style> in
// document.head: UI runtime, joystick, menus) and fonts to whichever document it runs in, and PlayTest copies / the Recorder's HUD draw that markup in yet
// another one. Without the same rules there the HUD collapses (elements lose their position and size). Every document gets a marked copy of the styles of
// the others (data-sync-key); a copy is never copied again, a removed or edited source updates its copies.
const ids = new WeakMap();
let seq = 0;
const idOf = (o) => { let i = ids.get(o); if (!i) { i = ++seq; ids.set(o, i); } return i; };
const SOURCES = 'head > style, head > link[rel~=stylesheet], body > style, body > link[rel~=stylesheet]';

/** make `to` hold a copy of every stylesheet of `from` and of its JS-loaded fonts */
export function syncDoc(from, to) {
  if (!from || !to || from === to || !from.head || !to.head) return;
  const tag = idOf(from) + '-', seen = new Set(), have = new Map();
  for (const c of to.head.querySelectorAll('[data-sync-key]')) if (c.dataset.syncKey.startsWith(tag)) have.set(c.dataset.syncKey, c);
  for (const el of from.querySelectorAll(SOURCES)) {
    if (el.dataset && el.dataset.syncKey) continue;   // itself a copy
    const key = tag + idOf(el); seen.add(key);
    const c = have.get(key);
    if (!c) { const n = el.cloneNode(true); n.dataset.syncKey = key; to.head.appendChild(n); }
    else if (el.tagName === 'STYLE' && c.textContent !== el.textContent) c.textContent = el.textContent;
  }
  for (const [key, c] of have) if (!seen.has(key)) c.remove();   // its source is gone
  try { from.fonts.forEach((f) => { if (!to.fonts.has(f)) to.fonts.add(f); }); } catch (e) { /* no FontFaceSet */ }
}

/** every document with every other one; `docs` = [document, ...popup documents] */
export function syncAll(docs) { for (const a of docs) for (const b of docs) if (a !== b) syncDoc(a, b); }

/** call `fn` (once per frame at most) when a stylesheet or font appears, changes or goes in `doc` */
export function watchDoc(doc, fn) {
  let queued = false;
  const run = () => { queued = false; fn(); };
  const kick = () => { if (queued) return; queued = true; (doc.defaultView || window).requestAnimationFrame(run); };
  const mo = new MutationObserver(kick);
  mo.observe(doc.head, { childList: true, subtree: true, characterData: true });
  if (doc.body) mo.observe(doc.body, { childList: true });
  if (doc.fonts && doc.fonts.addEventListener) doc.fonts.addEventListener('loadingdone', kick);
  return () => { mo.disconnect(); if (doc.fonts && doc.fonts.removeEventListener) doc.fonts.removeEventListener('loadingdone', kick); };
}
