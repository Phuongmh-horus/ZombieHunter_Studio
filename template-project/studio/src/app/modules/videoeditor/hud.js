// HUD -> image for the Recorder (WebCodecs path, record.js): the PlayTest frame's DOM (everything but the game canvas: UI document, menus,
// joystick, tutorial hand, coins) is serialized into an SVG <foreignObject> with its CSS, images and fonts inlined, decoded as an image and
// drawn at the recording size (vector: the text stays sharp at 4K). Idea and font / url inlining from the video-recorder-4k module (hud-raster.js).
//   - fonts made with the FontFace API (how games load theirs) are invisible to an SVG image: their sources are remembered from page start
//   - what is hidden on screen (display / visibility, e.g. the video editor's MiniMap / joystick switches) is hidden in the clone
//   - running CSS animations are frozen at their current transform / opacity
//   - the DOM did not change and nothing animates: the last image is reused (most frames)
// Browser only.
const XHTML = 'http://www.w3.org/1999/xhtml';
const fonts = [];   // { family, src (string | bytes), d (descriptors) }
(() => {
  const Native = globalThis.FontFace;
  if (!Native || Native.__recorderTap) return;
  class TappedFontFace extends Native {
    constructor(family, src, d) { super(family, src, d); fonts.push({ family, src, d: d || {} }); }
  }
  TappedFontFace.__recorderTap = true;
  globalThis.FontFace = TappedFontFace;
})();

const dataCache = new Map();
// canvas pixels: a canvas with a content key (data-k, e.g. the UI runtime's 9-slice canvases) is encoded once per key and size; others every frame (minimap)
const canvasCache = new Map();   // by key: a HUD laid out again makes new canvases of the same picture every frame
function canvasUri(c) {
  const key = c.dataset && c.dataset.k ? `${c.dataset.k}|${c.width}x${c.height}` : null, hit = key && canvasCache.get(key);
  if (hit) return hit;
  let url = ''; try { url = c.toDataURL(); } catch (e) { /* tainted */ }
  if (key && url) { if (canvasCache.size > 300) canvasCache.clear(); canvasCache.set(key, url); }
  return url;
}
const blobUri = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
function toDataUri(url) {
  if (!url || url.startsWith('data:')) return Promise.resolve(url);
  if (!dataCache.has(url)) dataCache.set(url, fetch(url).then((r) => r.blob()).then(blobUri).catch(() => url));   // unreadable: that sprite is missing, the rest draws
  return dataCache.get(url);
}
const URL_RE = /url\(\s*(['"]?)(?!data:)([^'")]+)\1\s*\)/g;
async function inlineUrls(css) {
  const urls = new Set(); css.replace(URL_RE, (m, q, u) => { urls.add(u); return m; });
  if (!urls.size) return css;
  const map = new Map(await Promise.all([...urls].map(async (u) => [u, await toDataUri(u)])));
  return css.replace(URL_RE, (m, q, u) => `url("${map.get(u)}")`);
}
async function fontCss() {
  const out = [];
  for (const f of fonts) {
    let src = f.src;
    if (typeof src === 'string') src = await inlineUrls(src);
    else { const b = ArrayBuffer.isView(src) ? src : new Uint8Array(src); src = `url("${await blobUri(new Blob([b]))}")`; }
    const d = f.d;
    out.push(`@font-face{font-family:"${String(f.family).replace(/"/g, '')}";src:${src};${d.weight ? `font-weight:${d.weight};` : ''}${d.style ? `font-style:${d.style};` : ''}}`);
  }
  for (const sheet of document.styleSheets) {   // @font-face rules of the page too
    let rules; try { rules = sheet.cssRules; } catch (e) { continue; }
    for (const r of rules || []) if (r.type === CSSRule.FONT_FACE_RULE) out.push(await inlineUrls(r.cssText));
  }
  return out.join('\n');
}
/** the style rules that match something inside `root` now (the studio has thousands; the HUD needs a few dozen) */
async function rulesFor(root) {
  const out = [];
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch (e) { continue; }
    for (const r of rules || []) {
      if (!r.selectorText) continue;
      let hit = false; try { hit = !!root.querySelector(r.selectorText); } catch (e) { hit = false; }
      if (hit) out.push(r.cssText);
    }
  }
  return inlineUrls(out.join('\n'));
}

/**
 * @param {HTMLElement} holder  the PlayTest frame ([data-fs=playtest-screen]) of the game
 * @param {HTMLCanvasElement} gameCanvas  left out (the recorder draws the 3D itself)
 * @param {{ root: HTMLElement, mirror(clone, w, h): void }} [ui]  the game's document UI (`game.docUi`): for a frame of another size / aspect than `holder` its
 *   screens are laid out again for that frame (a portrait HUD in a landscape take is the landscape HUD, not the portrait one stretched)
 * @returns {Promise<{ snapshot(w?: number, h?: number): Promise<HTMLImageElement|null>, dispose() }>}
 */
export async function createHud(holder, gameCanvas, ui) {
  const head = await fontCss();
  let css = await rulesFor(holder), cssAt = performance.now(), dirty = true;
  const last = new Map();   // "WxH" -> image (one per frame size asked for)
  const mo = new MutationObserver(() => { dirty = true; });
  mo.observe(holder, { subtree: true, childList: true, attributes: true, characterData: true });
  const doc = holder.ownerDocument, view = doc.defaultView || window;   // the frame may live in a popup window
  const animated = () => doc.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.target && holder.contains(a.effect.target));
  return {
    /** the HUD as an image of w x h CSS px (default: the frame as it is) */
    async snapshot(fw, fh) {
      const hw = Math.max(1, holder.clientWidth), hh = Math.max(1, holder.clientHeight);
      const W = fw > 0 ? Math.round(fw) : hw, H = fh > 0 ? Math.round(fh) : hh, key = W + 'x' + H;
      const relayout = !!(ui && typeof ui.mirror === 'function' && (W !== hw || H !== hh));
      if (dirty) { last.clear(); dirty = false; }
      else if (last.has(key) && !animated()) return last.get(key);
      const T = globalThis.__hudStats = globalThis.__hudStats || { n: 0, css: 0, clone: 0, ser: 0, dec: 0, len: 0 }, a0 = performance.now(); T.n++;
      if (performance.now() - cssAt > 1000) { css = await rulesFor(holder); cssAt = performance.now(); }   // new screens / menus bring their rules
      const a1 = performance.now(); T.css += a1 - a0;
      // only what shows: hidden subtrees (other screens, closed menus) are left out; every sprite is inlined ONCE as a custom property --rN
      // on the root and referenced with var(--rN) (a sprite used 20 times would otherwise be 20 data URIs in every frame's SVG)
      const urls = new Map(), ref = (u) => { if (!urls.has(u)) urls.set(u, '--r' + urls.size); return `var(${urls.get(u)})`; };
      const refUrls = (str) => str.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => ref(u));
      const copy = (o) => {
        if (o.nodeType === 3) return o.cloneNode(false);
        if (o.nodeType !== 1 || o === gameCanvas || (o.dataset && o.dataset.pt === 'hud-mirror')) return null;
        const cs = view.getComputedStyle(o);
        if (cs.display === 'none' || cs.opacity === '0') return null;
        if (o.tagName === 'CANVAS') {
          if (relayout) {   // kept as a canvas until the layout is done; the UI's 9-slice canvases are drawn again for the new size
            if (o.classList.contains('su-9')) return null;
            const c = doc.createElement('canvas'); c.width = o.width; c.height = o.height;
            try { c.getContext('2d').drawImage(o, 0, 0); } catch (e) { /* tainted */ }
            c.className = o.className; c.style.cssText = o.style.cssText; c.style.width = cs.width; c.style.height = cs.height; return c;
          }
          const im = doc.createElement('img'); im.src = canvasUri(o);
          im.className = o.className; im.style.cssText = o.style.cssText; im.style.width = cs.width; im.style.height = cs.height; return im;
        }
        const n = o.cloneNode(false);
        if (cs.visibility === 'hidden') n.style.visibility = 'hidden';
        if (o.getAnimations && o.getAnimations().length) { n.style.animation = 'none'; n.style.transition = 'none'; n.style.transform = cs.transform; n.style.opacity = cs.opacity; }
        if (o.tagName === 'IMG' && o.src) n.dataset.recSrc = o.src;
        const st = n.getAttribute && n.getAttribute('style'); if (st && st.includes('url(')) n.setAttribute('style', refUrls(st));
        for (const c of o.childNodes) { const k = copy(c); if (k) n.appendChild(k); }
        return n;
      };
      const wrap = doc.createElement('div');
      let rest = null;   // what the UI runtime does not lay out (joystick, tutorial hand ...): the frame's picture scaled to fit
      for (const c of holder.childNodes) {
        const k = copy(c); if (!k) continue;
        if (!relayout || (ui && c === ui.root)) { wrap.appendChild(k); continue; }
        if (!rest) {
          const s = Math.min(W / hw, H / hh); rest = doc.createElement('div');
          rest.style.cssText = `position:absolute;left:0;top:0;width:${hw}px;height:${hh}px;transform-origin:0 0;overflow:hidden;transform:translate(${(W - hw * s) / 2}px,${(H - hh * s) / 2}px) scale(${s})`;
        }
        rest.appendChild(k);
      }
      if (relayout) {
        ui.mirror(wrap, W, H);
        if (rest) wrap.appendChild(rest);
        for (const c of [...wrap.querySelectorAll('canvas')]) {   // now the pixels: canvases cannot go into an SVG
          const im = doc.createElement('img'); im.src = canvasUri(c); im.className = c.className; im.style.cssText = c.style.cssText;
          c.replaceWith(im);
        }
      }
      for (const im of wrap.querySelectorAll('img[data-rec-src]')) { im.src = await toDataUri(im.dataset.recSrc); im.removeAttribute('data-rec-src'); }
      const rules = refUrls(css);
      const sprites = (await Promise.all([...urls].map(async ([u, v]) => `${v}:url('${await toDataUri(u)}')`))).join(';').replace(/"/g, '&quot;');
      const a2 = performance.now(); T.clone += a2 - a1;
      // the holder's own custom properties (--u ...) and box
      const vars = [...holder.style].filter((k) => k.startsWith('--')).map((k) => `${k}:${holder.style.getPropertyValue(k)}`).join(';').replace(/"/g, '&quot;');
      const body = new XMLSerializer().serializeToString(wrap).replace(/^<div xmlns="[^"]*">|<\/div>$/g, '');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">`
        + `<div xmlns="${XHTML}" class="${holder.className}" style="position:relative;width:${W}px;height:${H}px;overflow:hidden;${vars};${sprites}"><style>${(head + '\n' + rules).replace(/</g, '&lt;')}</style>${body}</div></foreignObject></svg>`;
      const a3 = performance.now(); T.ser += a3 - a2; T.len = svg.length;
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      try { await img.decode(); } catch (e) { return last.get(key) || null; }
      T.dec += performance.now() - a3;
      last.set(key, img);
      return img;
    },
    dispose() { mo.disconnect(); last.clear(); },
  };
}
