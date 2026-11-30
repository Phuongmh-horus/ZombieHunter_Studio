// Dock "Auto Test": bots that imitate player types (the game's own, or the Core defaults on sim.setBot) play every level of the scenario and the panel rates the
// difficulty of each (engine.mjs). The run lives in store.js; the result stays until the next run.
import { editor } from '../../core/editor.js';
import { t, hasString } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Button, NumberField, Field, Check, Segmented, Empty, Progress, Spinner } from '../../ui/kit.jsx';
import { Icon } from '../../ui/icons.jsx';
import { MAX_TRIALS, profilesOf } from './engine.mjs';
import { O, R, setO, chosen, run, cancel } from './store.js';

const labelOf = (p) => p.label || (hasString('at.p.' + p.id) ? t('at.p.' + p.id) : p.id);

export function AutoTestPanel() {
  useTopic('level', 'settings', 'autotest');
  if (!editor.level) return <Empty icon="activity" title={t('vx.empty.title')} />;
  const all = profilesOf(editor.adapter), on = chosen().map((p) => p.id), rows = R.rows;
  const toggle = (id) => setO({ off: on.includes(id) ? [...O.off, id] : O.off.filter((x) => x !== id) });
  const shown = all.filter((p) => R.profiles.includes(p.id));
  return (
    <div class="at" data-at="panel">
      <div class="at-head">
        <div class="at-opts" data-at="profiles">{all.map((p) => <Check key={p.id} value={on.includes(p.id)} label={labelOf(p)} disabled={R.running} onChange={() => toggle(p.id)} />)}</div>
        <Field label={t('at.trials')} tip={t('at.trials.tip')}><NumberField value={O.trials} min={1} max={MAX_TRIALS} step={1} disabled={R.running} onChange={(v) => setO({ trials: Math.max(1, Math.min(MAX_TRIALS, v | 0)) })} /></Field>
        <Field label={t('at.scope')} tip={t('at.scope.tip')}><Segmented value={O.scope} options={[{ value: 'all', label: t('at.scope.all') }, { value: 'open', label: t('at.scope.open') }]} onChange={(v) => !R.running && setO({ scope: v })} /></Field>
        {R.running ? <Button size="sm" icon="stop" onClick={cancel} data-at="stop">{t('at.stop')}</Button>
          : <Button size="sm" variant="primary" icon="play" disabled={!on.length} onClick={run} data-at="run">{t('at.run')}</Button>}
      </div>
      {R.running && <div class="at-prog" data-at="progress"><Progress value={R.k / R.n} /><span class="muted">{t('at.running', { k: Math.min(R.k + 1, R.n), n: R.n })}</span></div>}
      {!rows && <div class="hint at-pad">{t('at.hint')}</div>}
      {rows && rows.length > 0 && (
        <table class="at-tab" data-at="result">
          <thead><tr><th>{t('at.level')}</th><th>{t('at.diff')}</th>{shown.map((p) => <th key={p.id}>{labelOf(p)}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id + r.name} data-at-level={r.id}>
                <td class="ellipsis" data-tip={r.name}>{r.name}</td>
                {r.error ? <td colSpan={1 + shown.length} class="at-err"><Icon name="alert" size={13} />{r.error}</td>
                  : !r.result ? <td colSpan={1 + shown.length}><Spinner size={13} /></td>
                    : <>
                      <td><div class={'at-score ' + r.result.rating} data-score={r.result.score}><i style={{ width: r.result.score + '%' }} /><b>{r.result.score}</b><span>{t('at.r.' + r.result.rating)}</span></div></td>
                      {shown.map((p) => {
                        const c = r.result.profiles[p.id];
                        return <td key={p.id} class="mono" data-tip={c.shots == null ? t('at.cell', { time: c.time.toFixed(0) }) : t('at.cell.shots', { s: c.shots.toFixed(1), n: c.shotsTotal, time: c.time.toFixed(0) })}>{Math.round(c.winRate * 100)}%</td>;
                      })}
                    </>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
