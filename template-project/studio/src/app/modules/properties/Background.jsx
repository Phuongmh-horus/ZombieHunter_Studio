// Ad background editor: the ONE component that writes settings.backgroundMode / background / backgroundImage. The Properties panel and the UI editor's
// Background tab both render it, so two editors never write the same keys differently (src/shared/background.mjs has the rules).
import { useEffect, useState } from 'preact/hooks';
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Field, Segmented, Select, Button } from '../../ui/kit.jsx';
import { BG_MODES, DEFAULT_BG, backgroundOf } from '../../../shared/background.mjs';
import { pickImage } from '../uiedit/webp.js';
import './strings.js';

const hex = (n) => '#' + (Number(n) >>> 0).toString(16).padStart(6, '0').slice(-6);
const URLISH = /^(data:|blob:|https?:)/;
const CUSTOM = '@custom';                                  // the Select value of an uploaded image (its own value would be a megabyte-long data URL)
const write = (map) => editor.patchMany('settings', map, { label: t('pr.bg.title') });

/** the CSS `background` of the stage preview: the colour (the game's default one in default mode) and, in image mode, the image */
export function useBackgroundStyle() {
  useTopic('settings');
  const b = backgroundOf(editor.settings), img = b.mode === 'image' ? b.image : '', [url, setUrl] = useState('');
  useEffect(() => {
    let live = true;
    if (!img) setUrl(''); else if (URLISH.test(img)) setUrl(img); else Promise.resolve(editor.assets.bank.url(img)).then((u) => live && setUrl(u)).catch(() => live && setUrl(''));
    return () => { live = false; };
  }, [img]);
  const A = editor.adapter, d = b.mode === 'default' && A && typeof A.defaultSettings === 'function' ? A.defaultSettings() : null;
  const color = b.mode === 'default' ? (d && Number.isInteger(d.background) ? d.background : DEFAULT_BG) : b.color;
  return `background:${hex(color)}${url ? ` url(${url}) center / cover no-repeat` : ''}`;
}

export function BackgroundEditor() {
  useTopic('settings');
  const S = editor.settings || {}, b = backgroundOf(S);
  const bank = editor.assets.bank.list('').filter((p) => /\.(webp|png|jpe?g)$/i.test(p) && !p.startsWith('levels/'));
  const custom = URLISH.test(b.image);
  const setMode = (mode) => write({ backgroundMode: mode, ...(mode === 'default' ? {} : { background: b.color }) });   // the colour shown is the colour exported
  const setImage = (v) => write({ backgroundMode: 'image', background: b.color, backgroundImage: v || undefined });
  const upload = async () => { const r = await pickImage(); if (r) setImage(r.dataUrl); };
  const options = [{ value: '', label: t('pr.bg.none') }, ...(custom ? [{ value: CUSTOM, label: t('pr.bg.custom', { kb: Math.round(b.image.length * 0.75 / 1024) }) }] : []), ...bank.map((p) => ({ value: p, label: p }))];
  const used = S.backgroundMode !== undefined || S.background !== undefined || S.backgroundImage !== undefined;
  return (
    <div data-pr="background">
      <Field label={t('pr.bg.mode')}><Segmented value={b.mode} onChange={setMode} options={BG_MODES.map((v) => ({ value: v, label: t('pr.bg.m.' + v) }))} /></Field>
      {b.mode === 'default' && <div class="hint">{t('pr.bg.default.hint')}</div>}
      {b.mode === 'image' && <Field label={t('pr.bg.image')}>
        <div class="pr-row">
          <Select value={custom ? CUSTOM : b.image} options={options} onChange={(v) => v !== CUSTOM && setImage(v)} />
          <Button size="sm" icon="upload" onClick={upload} data-pr="bg-upload">{t(custom ? 'pr.bg.replace' : 'pr.bg.upload')}</Button>
        </div>
      </Field>}
      {b.mode !== 'default' && <Field label={t('pr.bg.color')} tip={t('pr.bg.color.tip')}>
        <input type="color" data-pr="bg-color" value={hex(b.color)}
          onInput={(ev) => editor.patch('settings', 'background', parseInt(ev.currentTarget.value.slice(1), 16), { label: t('pr.bg.color'), coalesce: 'bg' })} />
      </Field>}
      {used && <div class="pr-row"><Button size="sm" variant="ghost" icon="restart" onClick={() => write({ backgroundMode: undefined, background: undefined, backgroundImage: undefined })} data-pr="bg-reset">{t('pr.bg.reset')}</Button></div>}
    </div>
  );
}
