import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { registry } from '../core/registry.js';
import { editor } from '../core/editor.js';
import { t, tIn, hasString } from '../core/i18n.js';
import { shortcutLabel } from '../core/util.js';
import { Icon } from '../ui/icons.jsx';
import { openModal } from '../ui/overlay.jsx';
import { shownInMode } from '../core/uimode.js';

const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

function Body({ close }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const ref = useRef(null);
  const list = useMemo(() => {
    const all = [...registry.list('commands'), ...registry.list('tools').map((tl) => ({ ...tl, id: 'tool.' + tl.id, label: tl.label, icon: tl.icon, shortcut: tl.shortcut, group: 'tools', run: () => editor.setTool(tl.id) }))]
      .filter((c) => shownInMode(c) && (!c.when || c.when(editor)));
    const f = fold(q.trim());
    if (!f) return all.filter((c) => !c.hidden);                       // `hidden` commands (one per palette item / layer / aspect) show up in searches only
    return all.map((c) => { const text = fold(`${t(c.label, c.labelArgs)} ${tIn('en', c.label)} ${tIn('vi', c.label)} ${c.keywords || ''} ${c.group || ''} ${tIn('vi', 'group.' + c.group)} ${tIn('en', 'group.' + c.group)} ${c.id}`); const i = text.indexOf(f); return { c, score: i < 0 ? -1 : i === 0 ? 2 : 1 }; })
      .filter((x) => x.score >= 0).sort((a, b) => b.score - a.score).map((x) => x.c);
  }, [q]);
  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => setSel(0), [q]);
  const run = (c) => { close(); setTimeout(() => { try { c.run(editor); } catch (e) { console.error(e); } }, 30); };
  const key = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(list.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Enter' && list[sel]) { e.preventDefault(); run(list[sel]); }
  };
  useEffect(() => { document.querySelector('.cp-list .on')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  return (
    <div class="cp" role="dialog" aria-modal="true" aria-label={t('top.palette')}>
      <div class="cp-in"><Icon name="search" size={18} /><input ref={ref} value={q} placeholder={t('palette.placeholder')} onInput={(e) => setQ(e.currentTarget.value)} onKeyDown={key} /></div>
      <div class="cp-list">
        {!list.length && <div class="empty">{t('palette.none')}</div>}
        {list.map((c, i) => (
          <button type="button" key={c.id} class={i === sel ? 'on' : ''} data-command={c.id} onMouseEnter={() => setSel(i)} onClick={() => run(c)}>
            <Icon name={c.icon || 'dots'} size={16} /><span class="grow ellipsis">{t(c.label, c.labelArgs)}</span>
            {c.group && <span class="muted" style="font-size:13px">{hasString('group.' + c.group) ? t('group.' + c.group) : c.group}</span>}
            {c.shortcut && String(c.shortcut).split('|')[0] && <span class="kbd">{shortcutLabel(String(c.shortcut).split('|')[0])}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
export const openPalette = () => openModal(Body, {}, { chrome: false, size: 'md' });
