// Image import of the UI editor: any browser-decodable image -> WebP data URL (canvas encoder), PNG when the browser cannot encode WebP.
// The original is kept when it is already WebP and smaller. Size policy (src/shared/ui/ops.mjs checkUpload): > 300 KB warns, > 3 MB is refused.
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { checkUpload } from '../../../shared/ui/ops.mjs';

const readUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const kb = (n) => Math.max(1, Math.round(n / 1024));

/** file -> { dataUrl, type, before, after, w, h } ; maxSide caps the longest side (0 = keep) */
export async function toWebp(file, { quality = 0.82, maxSide = 2048 } = {}) {
  const bmp = await createImageBitmap(file);
  const k = maxSide && Math.max(bmp.width, bmp.height) > maxSide ? maxSide / Math.max(bmp.width, bmp.height) : 1;
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); if (bmp.close) bmp.close();
  let dataUrl = cv.toDataURL('image/webp', quality), type = 'image/webp';
  if (!dataUrl.startsWith('data:image/webp')) { dataUrl = cv.toDataURL('image/png'); type = 'image/png'; }
  let after = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
  if (file.type === 'image/webp' && k === 1 && file.size <= after) { dataUrl = await readUrl(file); type = file.type; after = file.size; }
  return { dataUrl, type, before: file.size, after, w: cv.width, h: cv.height };
}

/** convert a File, toast the size change; null when unreadable or too big */
export async function importImage(f) {
  try {
    const r = await toWebp(f), c = checkUpload(r.after);
    if (c === 'refuse') { editor.toast(t('ue.webp.big', { name: f.name, b: kb(r.after) }), { kind: 'error' }); return null; }
    editor.toast(t('ue.webp.done', { name: f.name, a: kb(r.before), b: kb(r.after), type: r.type.slice(6) }), { kind: c === 'warn' ? 'warning' : 'info' });
    return { ...r, name: f.name };
  } catch (e) { editor.toast(t('ue.webp.fail', { name: f.name }), { kind: 'error' }); return null; }
}

/** open a file picker; resolves { dataUrl, name, w, h, ... } or null */
export function pickImage() {
  return new Promise((ok) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
    document.body.appendChild(inp);   // attached: some browsers (and automation) ignore clicks on a detached file input
    inp.onchange = async () => { inp.remove(); const f = inp.files[0]; ok(f ? await importImage(f) : null); };
    inp.oncancel = () => { inp.remove(); ok(null); };
    inp.click();
  });
}
