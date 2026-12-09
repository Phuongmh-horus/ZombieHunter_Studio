import { registry } from '../core/registry.js';
import { t, hasString } from '../core/i18n.js';
import { shortcutLabel } from '../core/util.js';
import { Icon } from '../ui/icons.jsx';
import { openModal } from '../ui/overlay.jsx';
import { shownInMode } from '../core/uimode.js';

function Body() {
  const groups = new Map();
  for (const c of registry.list('commands', (x) => x.shortcut && shownInMode(x))) { const g = c.group || 'app'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
  for (const tl of registry.list('tools', (x) => x.shortcut && shownInMode(x))) { if (!groups.has('tools')) groups.set('tools', []); groups.get('tools').push({ ...tl, icon: tl.icon }); }
  return (
    <div class="pad" style="display:grid;grid-template-columns:repeat(2,1fr);gap:18px 28px">
      <div style="grid-column:1/-1" class="hint row"><Icon name="info" size={15} />{t('help.panTip')}</div>
      {[...groups].map(([g, list]) => (
        <div key={g}>
          <div class="muted" style="font-size:12.5px;letter-spacing:.07em;text-transform:uppercase;font-weight:700;margin-bottom:6px">{hasString('group.' + g) ? t('group.' + g) : g}</div>
          {list.map((c) => (
            <div class="row" key={c.id} style="height:26px"><Icon name={c.icon || 'dots'} size={14} /><span class="grow">{t(c.label, c.labelArgs)}</span>
              {String(c.shortcut).split('|').map((s) => <span class="kbd" key={s}>{shortcutLabel(s)}</span>)}</div>
          ))}
        </div>
      ))}
    </div>
  );
}
export const openShortcuts = () => openModal(Body, {}, { title: t('help.title'), size: 'md' });
