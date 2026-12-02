// Top-bar entry of the docking system: the Window menu ("Cửa sổ": every panel open / closed, grouped by function, plus reset), on the generic
// menu of ui/overlay.jsx.
import { t } from '../../core/i18n.js';
import { useTopic, useLang } from '../../core/hooks.js';
import { IconButton } from '../../ui/kit.jsx';
import { showMenu } from '../../ui/overlay.jsx';
import { layout } from './store.js';
import { GROUPS } from './presets.mjs';

export function WindowButton() {
  useTopic('layout', 'registry');
  useLang();
  const open = (e) => {
    const cat = layout.catalog();
    const items = [{ header: t('layout.window') }];
    for (const g of GROUPS) {
      const list = cat.filter((p) => p.group === g);
      if (!list.length) continue;
      items.push({ header: t('layout.g.' + g) });
      for (const p of list) items.push({ label: t(p.title), icon: p.icon, checked: p.open, onClick: () => layout.toggle(p.id) });
    }
    items.push({ divider: true });
    items.push({ label: t('layout.reset'), icon: 'restart', onClick: () => layout.reset() });
    showMenu(e.currentTarget, items, { minWidth: 260, align: 'right' });
  };
  return <IconButton icon="layers" size="sm" data-tour="window" tip={t('layout.window')} onClick={open} />;
}
