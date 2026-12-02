import { editor } from '../core/editor.js';
import { registry } from '../core/registry.js';
import { t } from '../core/i18n.js';
import { useTopic } from '../core/hooks.js';
import { Icon } from '../ui/icons.jsx';
import { Progress, Spinner, cx } from '../ui/kit.jsx';
import { Safe } from './Safe.jsx';

function Issues() {
  useTopic('analysis');
  const v = editor.analysis.validation;
  if (!v) return <span class="muted">…</span>;
  const err = v.issues.filter((i) => i.severity === 'error').length, warn = v.issues.filter((i) => i.severity === 'warning' || i.severity === 'warn').length;
  const go = () => { editor.setUi({ dockOpen: true, dockTab: 'validation' }); };
  return (
    <button type="button" class="sb-btn" onClick={go} data-tip={t('status.issues')}>
      {err ? <><Icon name="xCircle" size={13} /><b class="err">{err}</b></> : null}
      {warn ? <><Icon name="alert" size={13} /><b class="warn">{warn}</b></> : null}
      {!err && !warn ? <><Icon name="checkCircle" size={13} /><span class="ok">{t('status.noIssues')}</span></> : null}
    </button>
  );
}

export function StatusBar() {
  useTopic('hover', 'view', 'tasks', 'project', 'level', 'analysis', 'registry');
  const h = editor.hover, L = editor.level;
  const fr = editor.frame;
  const left = registry.list('status', (x) => x.align === 'left');
  const right = registry.list('status', (x) => x.align !== 'left');
  const task = editor.tasks[editor.tasks.length - 1];
  return (
    <footer class="statusbar">
      <span class="sb-item mono" style="min-width:150px">{h ? `${t('status.cell')} ${h.cx}, ${h.cy}` : '—'}</span>
      <span class="sb-item mono muted" style="min-width:112px">{h ? `${h.x.toFixed(2)}, ${h.y.toFixed(2)}` : ''}</span>
      <span class="sb-item muted" style="min-width:90px">{L ? `${fr.cols}\u00d7${fr.rows}` : ''}</span>
      {left.map((it) => <Safe key={it.id} id={it.id} inline><it.component /></Safe>)}
      <div class="grow" />
      {task && <div class="sb-task"><Spinner size={12} /><span class="ellipsis">{task.label}</span>{task.progress != null && <Progress value={task.progress} class="mini" />}</div>}
      <div class="grow" />
      {right.map((it) => <Safe key={it.id} id={it.id} inline><it.component /></Safe>)}
      <Issues />
      <span class="sb-item muted" data-tip={t('status.ppu')}>{Math.round(editor.view.ppu)} px/u</span>
      {!editor.service('workspace.saveChip') && <span class={cx('sb-item', editor.project.dirty ? 'warn' : 'muted')}><Icon name={editor.project.dirty ? 'cloud' : 'checkCircle'} size={13} />{editor.project.dirty ? t('top.unsaved') : t('top.saved')}</span>}
    </footer>
  );
}
