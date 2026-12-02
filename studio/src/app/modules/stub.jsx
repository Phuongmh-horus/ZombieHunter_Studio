// Placeholder panel shared by the empty module skeletons. Real modules replace their panel component and keep the same registration ids.
import { editor } from '../core/editor.js';
import { t } from '../core/i18n.js';
import { useTopic } from '../core/hooks.js';
import { Icon } from '../ui/icons.jsx';

/** `{ module, feature, what }`: what = i18n key describing what lands here */
export function stubPanel({ module, feature, what, icon = 'sliders' }) {
  return function StubPanel() {
    useTopic('level', 'registry');
    const fr = editor.frame;
    return (
      <div class="empty" data-stub={module} style="padding:22px;gap:10px;text-align:center">
        <Icon name={icon} size={30} stroke={1.4} />
        <b>{t('stub.' + module + '.title')}</b>
        <div class="muted">{t(what)}</div>
        <span class="chip">{t('stub.feature', { id: feature })}</span>
        {editor.level && <div class="hint mono">{editor.levelName} · {fr.cols}×{fr.rows} · {t('stub.cell')} {fr.cell}</div>}
      </div>
    );
  };
}
