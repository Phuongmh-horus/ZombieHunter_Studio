// Object inspector (Properties panel, top section): the gameplay object selected in the Scene view (pickup point, zombie spawn point, player camera).
// Transform edits go through the game's scene seam (one undo step each, scene/edit.js EditSession); "shared" values apply to every object of the kind
// (doc.rewardStats, player view), "this object" values to the selected one only. Nothing here exists only in the editor: every field is read by the sim.
import { t } from '../../core/i18n.js';
import { editor } from '../../core/editor.js';
import { useTopic } from '../../core/hooks.js';
import { Section, Field, NumberField, Slider, Button, Chip, Badge } from '../../ui/kit.jsx';
import { sceneHook, keyOf } from '../scene/store.js';
import { EditSession } from '../scene/edit.js';
import { rewardOf, compileScenario } from '../../../game/sim/scenario.mjs';
import { ZOMBIES, REWARDS, openScenarioTab } from './ScenarioPanel.jsx';

const L = () => editor.level || {};
const P = (path, value, label, coalesce) => editor.patch('level', path, value, { label, coalesce });
const zName = (k) => (ZOMBIES.find((z) => z.value === k) || { label: k }).label;
const rName = (k) => (REWARDS.find((z) => z.value === k) || { label: k }).label;
const REWARD_KEYS = { RapidFire: ['powerup_reward_hitable'], ChangeMachineGun: ['Powerup_Lazer', 'Powerup_MachineGun'] };

/** the one scene entry selected, or null */
export function selectedEntry() {
  const A = sceneHook(), lv = editor.level;
  if (!A || !lv || lv.format !== 'zh-scenario') return null;
  const sel = editor.selectedItems();
  if (sel.length !== 1) return null;
  let list = []; try { list = A.entries(lv); } catch (e) { return null; }
  return list.find((e) => keyOf(e) === keyOf(sel[0])) || null;
}

/** one undo step around an in-place level edit of the scene seam (remove / duplicate / addReward); `then(key)` selects what was made */
export function editLayout(label, fn) {
  const next = JSON.parse(JSON.stringify(L())), key = fn(next);
  if (!key) return null;
  editor.replaceLevel(next, label);
  if (typeof key === 'string') { const [kind, id] = key.split(':'); editor.selectItems([{ kind, id: +id }], 'set'); } else editor.select({ kind: 'none' });
  return key;
}
export const canRemove = (e) => !!e && (e.kind === 'reward' || (e.kind === 'spawn' && e.removable));
export function removeEntry(e) {
  if (!canRemove(e)) { if (e && e.kind === 'spawn') editor.toast(t('oi.del.last'), { kind: 'warn' }); return; }
  editLayout(t('oi.del.undo', { name: e.label }), (lv) => sceneHook().remove(lv, keyOf(e)));
}
export const duplicateEntry = (e) => e && e.kind === 'spawn' && editLayout(t('oi.dup.undo', { name: e.label }), (lv) => sceneHook().duplicate(lv, keyOf(e)));

function moveTo(e, pos) {
  const s = new EditSession(t('oi.move', { name: e.label }), [e]);
  s.apply([{ key: keyOf(e), patch: { pos } }]);
  s.end();
}

/** drop the scenario's override of this point: back to where the map puts it */
function resetPoint(e) {
  const lay = L().layout || {};
  if (e.kind === 'spawn') { const o = { ...(lay.spawns || {}) }; delete o[`${e.type}:${e.route}`]; P('layout.spawns', Object.keys(o).length ? o : undefined, t('oi.reset')); }
  if (e.kind === 'reward') { const o = { ...(lay.rewardPoints || {}) }; delete o[e.type]; P('layout.rewardPoints', Object.keys(o).length ? o : undefined, t('oi.reset')); }
}
const moved = (e) => { const lay = L().layout || {}; return e.kind === 'spawn' ? !!(lay.spawns && lay.spawns[`${e.type}:${e.route}`]) : e.kind === 'reward' ? !!(lay.rewardPoints && lay.rewardPoints[e.type]) : false; };

function Vec3({ value, disabled, onChange, step = 0.1 }) {
  return (
    <div class="oi-vec">
      {['X', 'Y', 'Z'].map((ax, i) => (
        <label key={ax} class={`oi-ax oi-ax-${ax.toLowerCase()}`}><span>{ax}</span>
          <NumberField value={+(+value[i]).toFixed(3)} step={step} precision={2} scrub disabled={disabled} onChange={(v) => { const n = value.slice(); n[i] = v; onChange(n); }} />
        </label>))}
    </div>
  );
}

export function ObjectInspector() {
  useTopic('selection', 'level');
  const e = selectedEntry();
  if (!e) return null;
  const KIND = { reward: t('oi.k.reward'), spawn: t('oi.k.spawn'), player: t('oi.k.player') }[e.kind] || e.kind;
  return (
    <Section id="oi" title={t('oi.title')} icon="box" actions={<Button size="sm" variant="ghost" icon="x" tip={t('oi.deselect')} onClick={() => editor.select({ kind: 'none' })} />}>
      <div class="oi-head" data-oi={e.kind}><i class="oi-dot" style={{ background: e.color }} /><b class="grow ellipsis">{e.label}</b><Chip>{KIND}</Chip></div>
      <div class="sc-sub">{t('oi.transform')}</div>
      <Field label={t('oi.pos')} stack tip={e.kind === 'player' ? t('oi.pos.fixed') : t('oi.pos.tip')}>
        <Vec3 value={e.pos} disabled={e.kind === 'player'} onChange={(p) => moveTo(e, p)} />
      </Field>
      {e.kind === 'player' && <Field label={t('oi.rot')} stack tip={t('oi.rot.tip')}><Vec3 value={e.rot} disabled step={1} onChange={() => {}} /></Field>}
      <div class="sc-row">
        <span class="tx3 grow">{e.scalable === false ? t('oi.noScale') : ''}</span>
        {e.kind !== 'player' && <Button size="sm" icon="undo" disabled={!moved(e)} onClick={() => resetPoint(e)} tip={t('oi.reset.tip')}>{t('oi.reset')}</Button>}
      </div>
      {e.kind !== 'player' && <div class="sc-row end" data-oi="ops">
        {e.kind === 'spawn' && <Button size="sm" icon="copy" onClick={() => duplicateEntry(e)} tip={t('oi.dup.tip')} data-oi="dup">{t('oi.dup')} <kbd>Ctrl+D</kbd></Button>}
        <Button size="sm" variant="danger" icon="trash" disabled={!canRemove(e)} onClick={() => removeEntry(e)} tip={e.kind === 'spawn' ? (canRemove(e) ? t('oi.del.spawn.tip') : t('oi.del.last')) : t('oi.del.reward.tip')} data-oi="del">{t('oi.del')} <kbd>Del</kbd></Button>
      </div>}
      {e.kind === 'reward' && <RewardAttrs e={e} />}
      {e.kind === 'spawn' && <SpawnAttrs e={e} />}
      {e.kind === 'player' && <PlayerAttrs />}
    </Section>
  );
}

function RewardAttrs({ e }) {
  const doc = L(), keys = REWARD_KEYS[e.type] || [e.type];
  const uses = (doc.rounds || []).flatMap((r, i) => (r.rewards || []).filter((w) => !w.off && keys.includes(w.reward)).map((w) => ({ round: i + 1, ...w })));
  const key = (uses[0] && uses[0].reward) || keys[0], stats = doc.rewardStats || {}, base = rewardOf(key), cur = rewardOf(key, stats);
  const set = (k, v) => {
    const o = { ...(stats[key] || {}), [k]: v };
    if (v === base[k]) delete o[k];
    const all = { ...stats }; if (Object.keys(o).length) all[key] = o; else delete all[key];
    P('rewardStats', Object.keys(all).length ? all : undefined, `${key} ${k}`);
  };
  return (
    <>
      <div class="sc-sub">{t('oi.shared', { kind: rName(key) })}</div>
      <div class="sc-grid2">
        <Field label={t('oi.r.hp')} stack tip={t('oi.r.hp.tip')}><NumberField value={cur.maxHealth} min={1} max={10000} step={10} onChange={(v) => set('maxHealth', v)} /></Field>
        {e.type === 'RapidFire' && <Field label={t('oi.r.value')} stack tip={t('oi.r.value.tip')}><NumberField value={cur.value} min={0.01} max={1} step={0.01} precision={2} unit="s" onChange={(v) => set('value', v)} /></Field>}
        <Field label={t('oi.r.spin')} stack><NumberField value={cur.spin} min={0} max={1000} step={10} unit="°/s" onChange={(v) => set('spin', v)} /></Field>
      </div>
      <div class="sc-sub">{t('oi.this')}</div>
      {uses.length ? uses.map((u, i) => <div class="oi-use" key={i}>{t('oi.r.use', { round: u.round, name: rName(u.reward), when: u.onKill != null ? t('oi.atKill', { n: u.onKill }) : t('oi.atSec', { s: u.wait || 0 }) })}</div>)
        : <div class="hint">{t('oi.r.unused')}</div>}
      <OpenPacing />
    </>
  );
}

function SpawnAttrs({ e }) {
  const doc = L(), C = compileScenario(doc), route = (C.geo.paths[e.type] || []).find((r, i) => (r.src ?? i) === e.route);   // src: routes keep their map index after a removal; added ones are 'a<n>'
  const groups = (doc.rounds || []).flatMap((r, i) => (r.bots || []).filter((b) => !b.off && b.botType === e.type).map((b) => ({ round: i + 1, ...b })));
  const dist = route ? Math.hypot(route.points[0][0] - C.geo.eye[0], route.points[0][2] - C.geo.eye[2]) : 0;
  return (
    <>
      <div class="sc-sub">{t('oi.shared', { kind: e.type })}</div>
      <div class="hint">{t('oi.s.routes', { n: (C.geo.paths[e.type] || []).length })}</div>
      {groups.map((g, i) => <div class="oi-use" key={i}>{t('oi.s.group', { round: g.round, name: zName(g.zombie), n: g.quantity })}</div>)}
      <div class="sc-sub">{t('oi.this')}</div>
      <div class="oi-kv"><span>{t('oi.s.points')}</span><b>{route ? route.points.length : 0}</b><span>{t('oi.s.dist')}</span><b>{dist.toFixed(1)} m</b></div>
      <OpenPacing />
    </>
  );
}

function PlayerAttrs() {
  const p = L().player || {}, v = p.view || {}, cam = L().camera || {};
  return (
    <>
      <div class="sc-sub">{t('oi.p.view')}</div>
      <Field label={t('sc.pl.fov')}><Slider value={cam.fov ?? editor.compiled?.presentation?.camera?.fov ?? 37} min={25} max={70} step={1} unit="°" onInput={(x) => P('camera.fov', x, 'fov', 'fov')} /></Field>
      <Field label={t('sc.pl.sens')}><Slider value={v.sensitivity ?? 1} min={0.3} max={3} step={0.05} onInput={(x) => P('player.view.sensitivity', x, 'sensitivity', 'sens')} /></Field>
      <Field label={t('sc.pl.yaw')}><Slider value={(v.yaw || [-37, 37])[1]} min={10} max={90} step={1} unit="°" onInput={(x) => P('player.view.yaw', [-x, x], 'yaw limit', 'yaw')} /></Field>
      <Field label={t('sc.pl.pitch')}><Slider value={(v.pitch || [-30, 30])[1]} min={5} max={80} step={1} unit="°" onInput={(x) => P('player.view.pitch', [-x, x], 'pitch limit', 'pitch')} /></Field>
      <div class="hint">{t('oi.p.hint')} <Badge kind="info">{L().map || 'wwz02'}</Badge></div>
    </>
  );
}

const OpenPacing = () => <Button size="sm" icon="clock" onClick={() => openScenarioTab('pace')}>{t('oi.openPacing')}</Button>;

/** Properties with nothing picked: add a zombie spawn route (a copy of the first route of a type the scenario sends) or a pickup type it does not spawn yet */
export function AddObjects() {
  useTopic('level', 'selection');
  const A = sceneHook(), lv = L();
  if (!A || !A.addableRewards || lv.format !== 'zh-scenario') return null;
  const types = [...new Map(A.entries(lv).filter((x) => x.kind === 'spawn').map((x) => [x.type, x])).values()];
  const rewards = A.addableRewards(lv);
  return (
    <Section id="oi-add" title={t('oi.add.title')} icon="plus">
      <div class="hint">{t('oi.add.hint')}</div>
      <div class="sc-sub">{t('oi.add.spawn')}</div>
      <div class="sc-row wrap">{types.map((x) => <Button key={x.type} size="sm" icon="plus" data-oi="add-spawn" onClick={() => duplicateEntry(x)}>{x.label.replace(/ · .*$/, '')}</Button>)}</div>
      <div class="sc-sub">{t('oi.add.reward')}</div>
      <div class="sc-row wrap">{rewards.length ? rewards.map((r) => <Button key={r.key} size="sm" icon="plus" data-oi="add-reward" onClick={() => editLayout(t('oi.add.undo', { name: r.label }), (lv2) => A.addReward(lv2, r.key))}>{r.label}</Button>) : <span class="tx3">{t('oi.add.none')}</span>}</div>
    </Section>
  );
}
