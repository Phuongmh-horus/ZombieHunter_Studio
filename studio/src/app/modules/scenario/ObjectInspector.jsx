// Object inspector (Properties panel, top section): the gameplay object selected in the Scene view (pickup point, zombie spawn point, player camera).
// Transform edits go through the game's scene seam (one undo step each, scene/edit.js EditSession); "shared" values apply to every object of the kind
// (doc.rewardStats, player view), "this object" values to the selected one only. Nothing here exists only in the editor: every field is read by the sim.
import { useState } from 'preact/hooks';
import { t } from '../../core/i18n.js';
import { editor } from '../../core/editor.js';
import { useTopic } from '../../core/hooks.js';
import { Section, Field, NumberField, Select, Slider, Button, Chip, Badge } from '../../ui/kit.jsx';
import { sceneHook, keyOf } from '../scene/store.js';
import { EditSession } from '../scene/edit.js';
import { rewardOf, compileScenario, MAX_LIGHTS } from '../../../game/sim/scenario.mjs';
import { addWaypoint, resetRoute, isEdited, setLegKind } from '../../../game/sim/routes.mjs';
import { FPS_VIEW_DEFAULT } from '../../../game/engine/fps-views.mjs';
import { WEAPON_NAMES } from '../../../game/hud.mjs';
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
export const canRemove = (e) => !!e && (e.kind === 'reward' || e.kind === 'light' || e.kind === 'prop' || ((e.kind === 'spawn' || e.kind === 'waypoint') && e.removable));
export function removeEntry(e) {
  if (!canRemove(e)) { if (e && (e.kind === 'spawn' || e.kind === 'waypoint')) editor.toast(t(e.kind === 'spawn' ? 'oi.del.last' : 'oi.del.lastPoint'), { kind: 'warn' }); return; }
  editLayout(t('oi.del.undo', { name: e.label }), (lv) => sceneHook().remove(lv, keyOf(e)));
}
export const duplicateEntry = (e) => e && (e.kind === 'spawn' || e.kind === 'waypoint' || e.kind === 'light') && editLayout(t('oi.dup.undo', { name: e.label }), (lv) => sceneHook().duplicate(lv, keyOf(e)));

function moveTo(e, pos) {
  const s = new EditSession(t('oi.move', { name: e.label }), [e]);
  s.apply([{ key: keyOf(e), patch: { pos } }]);
  s.end();
}

/** drop the scenario's override of this point: back to where the map puts it */
function resetPoint(e) {
  const lay = L().layout || {};
  if (e.kind === 'spawn') { const o = { ...(lay.spawns || {}) }; delete o[`${e.type}:${e.route}`]; P('layout.spawns', Object.keys(o).length ? o : undefined, t('oi.reset')); }
  if (e.kind === 'waypoint') editLayout(t('oi.route.reset'), (lv) => resetRoute(lv, e.type, e.route) && spawnKey(lv, e));
  if (e.kind === 'reward') { const o = { ...(lay.rewardPoints || {}) }; delete o[e.type]; P('layout.rewardPoints', Object.keys(o).length ? o : undefined, t('oi.reset')); }
}
/** entry key of the spawn point of a waypoint's route (spawn ids do not change when waypoints are added or removed) */
const spawnKey = (lv, e) => { const s = sceneHook().entries(lv).find((x) => x.kind === 'spawn' && x.type === e.type && x.route === e.route); return s ? keyOf(s) : true; };
const moved = (e) => { const lay = L().layout || {}; return e.kind === 'waypoint' ? isEdited(L(), e.type, e.route) : e.kind === 'spawn' ? !!(lay.spawns && lay.spawns[`${e.type}:${e.route}`]) : e.kind === 'reward' ? !!(lay.rewardPoints && lay.rewardPoints[e.type]) : false; };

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
  const KIND = { prop: t('oi.k.prop'), reward: t('oi.k.reward'), spawn: t('oi.k.spawn'), waypoint: t('oi.k.waypoint'), light: t('oi.k.light'), player: t('oi.k.player') }[e.kind] || e.kind;
  return (
    <Section id="oi" title={t('oi.title')} icon="box" actions={<Button size="sm" variant="ghost" icon="x" tip={t('oi.deselect')} onClick={() => editor.select({ kind: 'none' })} />}>
      <div class="oi-head" data-oi={e.kind}><i class="oi-dot" style={{ background: e.color }} /><b class="grow ellipsis" title={e.description || e.label}>{e.label}</b><Chip>{KIND}</Chip></div>
      {e.description && <div class="hint">{e.description}</div>}
      <div class="sc-sub">{t('oi.transform')}</div>
      <Field label={t('oi.pos')} stack tip={e.kind === 'player' ? t('oi.pos.fixed') : t('oi.pos.tip')}>
        <Vec3 value={e.pos} disabled={e.kind === 'player'} onChange={(p) => moveTo(e, p)} />
      </Field>
      {e.kind === 'player' && <Field label={t('oi.rot')} stack tip={t('oi.rot.tip')}><Vec3 value={e.rot} disabled step={1} onChange={() => {}} /></Field>}
      <div class="sc-row">
        <span class="tx3 grow">{e.scalable === false ? t('oi.noScale') : ''}</span>
        {e.kind !== 'player' && e.kind !== 'light' && <Button size="sm" icon="undo" disabled={!moved(e)} onClick={() => resetPoint(e)} tip={t('oi.reset.tip')}>{t('oi.reset')}</Button>}
      </div>
      {e.kind !== 'player' && <div class="sc-row end" data-oi="ops">
        {(e.kind === 'spawn' || e.kind === 'light') && <Button size="sm" icon="copy" onClick={() => duplicateEntry(e)} tip={t('oi.dup.tip')} data-oi="dup">{t('oi.dup')} <kbd>Ctrl+D</kbd></Button>}
        {e.kind === 'waypoint' && <Button size="sm" icon="plus" onClick={() => duplicateEntry(e)} tip={t('oi.wp.add.tip')} data-oi="wp-add">{t('oi.wp.add')} <kbd>Ctrl+D</kbd></Button>}
        <Button size="sm" variant="danger" icon="trash" disabled={!canRemove(e)} onClick={() => removeEntry(e)} tip={e.kind === 'waypoint' ? (canRemove(e) ? t('oi.wp.del.tip') : t('oi.del.lastPoint')) : e.kind === 'spawn' ? (canRemove(e) ? t('oi.del.spawn.tip') : t('oi.del.last')) : t(e.kind === 'prop' ? 'oi.del.prop.tip' : 'oi.del.reward.tip')} data-oi="del">{t('oi.del')} <kbd>Del</kbd></Button>
      </div>}
      {e.kind === 'reward' && <RewardAttrs e={e} />}
      {e.kind === 'spawn' && <SpawnAttrs e={e} />}
      {e.kind === 'waypoint' && <RouteAttrs e={e} />}
      {e.kind === 'light' && <LightAttrs e={e} />}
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
      <RouteAttrs e={e} />
      <OpenPacing />
    </>
  );
}

/** the waypoints of the route of a spawn point / waypoint: pick one, add one at the end, back to the map's route (layout.routePoints, sim/routes.mjs) */
function RouteAttrs({ e }) {
  const A = sceneHook(), lv = L(), C = compileScenario(lv), route = (C.geo.paths[e.type] || []).find((r, i) => (r.src ?? i) === e.route);
  if (!A || !route) return null;
  const wps = A.entries(lv).filter((x) => x.kind === 'waypoint' && x.type === e.type && x.route === e.route);
  const meters = route.points.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - route.points[i - 1][0], p[2] - route.points[i - 1][2]) : 0), 0);
  const endAdd = () => editLayout(t('oi.wp.add.undo'), (l) => { const at = addWaypoint(l, e.type, e.route, route.points.length - 1); const w = at && A.entries(l).find((x) => x.kind === 'waypoint' && x.type === e.type && x.route === e.route && x.index === at); return w ? keyOf(w) : null; });
  return (
    <>
      <div class="sc-sub">{t('oi.route.title')}</div>
      <div class="hint">{t('oi.route.hint')}</div>
      <div class="oi-kv"><span>{t('oi.route.len')}</span><b>{meters.toFixed(1)} m</b></div>
      {C.mech.terrain.enabled && e.kind === 'waypoint' && <Field label={t('oi.route.kind')}>
        <Select value={route.kinds?.[e.index - 1] || 'walk'} options={['walk', 'ramp', 'jump'].map((value) => ({ value, label: t(`oi.route.${value}`) }))}
          onChange={(kind) => editLayout(t('oi.route.kind'), (l) => setLegKind(l, e.type, e.route, e.index, kind) && keyOf(e))} />
      </Field>}
      <div class="sc-row wrap" data-oi="route-points">
        <Chip on={e.kind === 'spawn'} onClick={() => { const s = A.entries(lv).find((x) => x.kind === 'spawn' && x.type === e.type && x.route === e.route); if (s) editor.selectItems([{ kind: 'spawn', id: s.id }], 'set'); }}>{t('oi.route.start')}</Chip>
        {wps.map((w) => <Chip key={w.id} on={e.kind === 'waypoint' && e.id === w.id} onClick={() => editor.selectItems([{ kind: 'waypoint', id: w.id }], 'set')} data-oi="wp-chip">{w.label}</Chip>)}
      </div>
      <div class="sc-row">
        <Button size="sm" icon="plus" onClick={endAdd} data-oi="wp-end">{t('oi.route.addEnd')}</Button>
        <Button size="sm" icon="undo" disabled={!isEdited(lv, e.type, e.route)} onClick={() => editLayout(t('oi.route.reset'), (l) => resetRoute(l, e.type, e.route) && keyOf(e.kind === 'spawn' ? e : A.entries(l).find((x) => x.kind === 'spawn' && x.type === e.type && x.route === e.route)))} tip={t('oi.route.reset.tip')} data-oi="route-reset">{t('oi.route.reset')}</Button>
      </div>
    </>
  );
}

/** one movable light: colour, strength and reach (doc.lighting.lights[n], render/lighting.js); it lights the zombies, the gun and the pickups, not the baked map */
function LightAttrs({ e }) {
  const l = ((L().lighting || {}).lights || [])[e.id - 1];
  if (!l) return null;
  const set = (patch, coalesce) => P(`lighting.lights.${e.id - 1}`, { ...l, ...patch }, t('oi.light.edit'), coalesce);
  return (
    <>
      <div class="hint">{t('oi.light.hint')}</div>
      <Field label={t('oi.light.color')}><input type="color" class="oi-color" data-oi="light-color" value={l.color || '#ffffff'} onInput={(ev) => set({ color: ev.currentTarget.value }, `light${e.id}c`)} /></Field>
      <Field label={t('oi.light.intensity')}><Slider value={l.intensity ?? 3} min={0} max={20} step={0.1} onInput={(x) => set({ intensity: x }, `light${e.id}i`)} /></Field>
      <Field label={t('oi.light.range')}><Slider value={l.range ?? 12} min={1} max={60} step={0.5} unit=" m" onInput={(x) => set({ range: x }, `light${e.id}r`)} /></Field>
    </>
  );
}

/** where the first-person gun sits on screen (level.weaponView[id]; the packs' default pose was tuned by eye, so it is editable per scenario) */
function GunPose() {
  const lv = L(), ids = [...new Set([(lv.player || {}).weapon, lv.mechanics && lv.mechanics.roundGift && lv.mechanics.roundGift.enabled && lv.mechanics.roundGift.weapon, lv.mechanics && lv.mechanics.softLose && lv.mechanics.softLose.enabled && lv.mechanics.softLose.gift].filter((w) => FPS_VIEW_DEFAULT[w]))];
  const [pick, setPick] = useState(null);
  if (!ids.length) return null;
  const id = ids.includes(pick) ? pick : ids[0], def = FPS_VIEW_DEFAULT[id], over = (lv.weaponView && lv.weaponView[id]) || {}, cur = { ...def, ...over };
  const set = (key, i, v) => { const next = { ...over, [key]: i == null ? v : Object.assign([...cur[key]], { [i]: v }) }; P(`weaponView.${id}`, next, t('oi.gun.edit'), `gun-${id}-${key}${i}`); };
  const reset = () => { const all = { ...(lv.weaponView || {}) }; delete all[id]; P('weaponView', Object.keys(all).length ? all : undefined, t('oi.gun.reset')); };
  return (
    <>
      <div class="sc-sub">{t('oi.gun.title')}</div>
      <div class="hint">{t('oi.gun.hint')}</div>
      <div class="sc-row wrap">{ids.map((w) => <Chip key={w} on={w === id} onClick={() => setPick(w)} data-oi="gun-chip">{WEAPON_NAMES[w]}{lv.weaponView && lv.weaponView[w] ? ' ✎' : ''}</Chip>)}</div>
      <Field label={t('oi.gun.x')}><Slider value={cur.pos[0]} min={-0.3} max={0.3} step={0.005} onInput={(x) => set('pos', 0, x)} /></Field>
      <Field label={t('oi.gun.y')}><Slider value={cur.pos[1]} min={-0.5} max={0.2} step={0.005} onInput={(x) => set('pos', 1, x)} /></Field>
      <Field label={t('oi.gun.z')}><Slider value={cur.pos[2]} min={0.15} max={1.2} step={0.01} onInput={(x) => set('pos', 2, x)} /></Field>
      <Field label={t('oi.gun.pitch')}><Slider value={cur.eulerDeg[0]} min={-30} max={15} step={0.5} unit="°" onInput={(x) => set('eulerDeg', 0, x)} /></Field>
      <Field label={t('oi.gun.yaw')}><Slider value={cur.eulerDeg[1]} min={-25} max={25} step={0.5} unit="°" onInput={(x) => set('eulerDeg', 1, x)} /></Field>
      <Field label={t('oi.gun.scale')}><Slider value={cur.scale} min={0.25} max={1.2} step={0.01} onInput={(x) => set('scale', null, x)} /></Field>
      <div class="sc-row"><Button size="sm" icon="undo" disabled={!Object.keys(over).length} onClick={reset} data-oi="gun-reset">{t('oi.gun.reset')}</Button></div>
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
      <GunPose />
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
      <div class="sc-sub">{t('oi.add.light')}</div>
      <div class="sc-row wrap"><Button size="sm" icon="plus" data-oi="add-light" disabled={!A.addLight || ((lv.lighting || {}).lights || []).length >= MAX_LIGHTS} onClick={() => editLayout(t('oi.add.undo', { name: t('oi.k.light') }), (lv2) => A.addLight(lv2))}>{t('oi.k.light')}</Button></div>
    </Section>
  );
}
