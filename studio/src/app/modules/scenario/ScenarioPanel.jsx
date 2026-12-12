// Scenario editor (dock Right, tab "Kịch bản"): edits the open zh-scenario document with undoable editor.patch calls.
// Tabs: Library (built-in scenarios + own presets), Pacing (rounds timeline + bot check), Player (controls, camera, weapon and zombie numbers), Mechanics (switches),
// Events (tutorial + event -> effect rules), Ending (end card timing, soft lose, store link). Only existing mechanics; presentation never changes the sim.
import { EffectsPanel } from './EffectsPanel.jsx';
import { useState, useEffect } from 'preact/hooks';
import { getLang, hasString, t } from '../../core/i18n.js';
import { DockTabs } from '../../shell/layout/Dock.jsx';
import { layout } from '../../shell/layout/store.js';
import { locate } from '../../shell/layout/model.mjs';
import { editor } from '../../core/editor.js';
import { useTopic } from '../../core/hooks.js';
import { Section, Field, Slider, NumberField, TextField, Select, Toggle, Check, Segmented, Button, IconButton, Chip, Badge, Empty } from '../../ui/kit.jsx';
import { routeTypeName, ROUTE_ZOMBIES } from '../../../game/sim/playable-routes.mjs';
import { MECHANICS, WEAPON_IDS, weaponSource, compileScenario, plaBaseScenario, STEP, weapon as weaponOf, zombieType, lightingOf, withMap, MAX_LIGHTS, setExplosivesCount } from '../../../game/sim/scenario.mjs';
import { createZhSim } from '../../../game/sim/sim.mjs';
import { WEAPON_NAMES } from '../../../game/hud.mjs';
import PLA from '../../../../data/gameplay/pla.json' with { type: 'json' };
import { ARRIVALS } from '../../../game/sim/terrain.mjs';
import { mapSetupOf, saveMapSetup, clearMapSetup, loadPresets, savePreset, deletePreset, renamePreset, updatePreset, duplicatePreset, freeName, downloadJson, readJsonFile, presetContent, withScenePreset, SCENARIO_KEYS, hasSampleOverride, saveSampleOverride, clearSampleOverride } from './presets.js';
import { showMenu, openModal, confirmDialog } from '../../ui/overlay.jsx';

// zombies and pickups with a converted Unity model (data/unity/models); the others exist in PLA data but would render as placeholders
const ZOMBIE_IDS = [
  'bot_zombie_nor_nurse', 'bot_zombie_nor_suit', 'bot_zombie_nor_nurse_mix', 'bot_zombie_nor_woman_mix',
  'bot_zombie_nor_bikini', ...Object.keys(ARRIVALS),
  'bot_zom_dog_suicide', 'bot_zom_bomber', 'boss_zom_ogre_optimize', 'bot_zom_bighand',
];
const REWARD_IDS = ['powerup_reward_hitable', 'Powerup_Lazer'];
export const zombieName = (id) => hasString('sc.z.name.' + id) ? t('sc.z.name.' + id) : id;
export const rewardName = (id) => hasString('sc.reward.' + id) ? t('sc.reward.' + id) : id;
const zombieOptions = () => ZOMBIE_IDS.map((value) => ({ value, label: zombieName(value) }));
const rewardOptions = () => REWARD_IDS.map((value) => ({ value, label: rewardName(value) }));
const weaponOptions = () => WEAPON_IDS.map((value) => {
  const { damage, bulletCount } = weaponSource(value);
  return { value, label: t('sc.weapon.option', { name: WEAPON_NAMES[value], damage, count: bulletCount }) };
});
export const EVENTS = ['roundStart', 'roundClear', 'spawn', 'kill', 'multiKill', 'lastZombie', 'hit', 'booster', 'rewardSpawn', 'playerHit', 'hpLow', 'undying', 'playerDown', 'respawn', 'softLose', 'explode', 'fewLeft', 'slowMo', 'support', 'missileBlast', 'missileUnlock', 'getMore', 'giftDrop', 'giftTaken', 'reload', 'aimMove', 'shot', 'win', 'lose', 'cutscene', 'rewardCollect', 'rewardApply', 'death', 'weakBurst', 'bossHit', 'ogreBlast', 'propExplode'];
const FX_KINDS = ['banner'];   // ADR 0005: screen effects are PLA's own (renderer), a rule only shows text
const FX_PARAMS = { banner: { text: 'NICE!', dur: 1.5 } };
const ORIGIN = (o) => (/^PLA/.test(o) ? 'PLA' : /^WWZ/.test(o) ? 'WWZ' : /^sample/.test(o) ? 'sample' : /^ref/.test(o) ? 'ref' : 'studio');

const P = (path, value, label, coalesce) => editor.patch('level', path, value, { label: label || path, coalesce });
const L = () => editor.level || {};
const clone = (v) => JSON.parse(JSON.stringify(v));
const isScenario = (l) => l && l.format === 'zh-scenario';

export const SCENARIO_TABS = [
  { key: 'map', icon: 'image', component: () => <><MapPicker /><LightingSection /></> },
  { key: 'lib', icon: 'folder', component: Library },
  { key: 'pace', icon: 'clock', component: Pacing },
  { key: 'player', icon: 'target', component: Player },
  { key: 'mech', icon: 'sliders', component: Mechanics },
  { key: 'fx', icon: 'sparkle', component: Events },
  { key: 'effects', icon: 'sliders', component: EffectsPanel },
  { key: 'end', icon: 'flag', component: Ending },
].map((tab) => ({ ...tab, id: 'scenario.' + tab.key, title: 'sc.tab.' + tab.key, parentPanel: 'scenario' }));

let wantTab = null;
const takeTab = () => { const x = wantTab; wantTab = null; return x; };
/** Open a scenario section in its current dock, including when it lives inside the Kịch bản panel. */
export function openScenarioTab(tab) {
  const id = 'scenario.' + tab;
  const state = layout.get();
  if (state && locate(state, id)) { layout.reveal(id); return; }
  wantTab = id;
  layout.reveal('scenario');
  window.dispatchEvent(new CustomEvent('sc:tab'));
}

export function returnScenarioTab(tab) {
  layout.close(tab.id);
  openScenarioTab(tab.key);
}

export function ScenarioDockedTab({ tab }) {
  useTopic('level', 'ad');
  return (
    <div class="sc-panel" data-sc="panel">
      <div class="sc-tab-actions">
        <Button size="sm" icon="undo" onClick={() => returnScenarioTab(tab)}>{t('sc.tab.return')}</Button>
      </div>
      <ScenarioBody tab={tab} />
    </div>
  );
}

function ScenarioBody({ tab }) {
  return <div class="sc-body" data-sc-tab={tab.key}><tab.component /></div>;
}

export function ScenarioPanel() {
  useTopic('level', 'ad', 'layout');
  const [selected, setTab] = useState(() => takeTab() || SCENARIO_TABS[0].id);
  useEffect(() => {
    const on = () => { const x = takeTab(); if (x) setTab(x); };
    window.addEventListener('sc:tab', on);
    return () => window.removeEventListener('sc:tab', on);
  }, []);
  if (!isScenario(editor.level)) return <Empty icon="alert" title={t('sc.notScenario')} />;
  const state = layout.get();
  const tabs = SCENARIO_TABS.filter((tab) => !state || !locate(state, tab.id));
  const active = tabs.find((tab) => tab.id === selected) || tabs[0];
  return (
    <div class="sc-panel" data-sc="panel">
      <DockTabs defs={tabs} active={active} onSelect={setTab} parentPanel="scenario" class="sc-tabs" />
      {active ? <ScenarioBody tab={active} /> : <Empty icon="sliders" title={t('sc.tab.allDocked')} />}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ library
function contentOf(doc) { const o = {}; for (const k of SCENARIO_KEYS) if (doc[k] !== undefined) o[k] = clone(doc[k]); return o; }
function applyPreset(doc, name, source) {
  editor.replaceLevel({ ...withScenePreset(L(), doc), presetSource: source }, `Áp dụng preset: ${name}`);
  editor.toast(t('sc.lib.applied', { name }), { kind: 'ok' });
}

export function applyScenario(doc, name, source = null) {
  const cur = L(), next = { ...cur };
  for (const k of SCENARIO_KEYS) delete next[k];
  Object.assign(next, contentOf(doc));
  if (source) next.presetSource = source; else delete next.presetSource;   // { id, name } of "my preset" it came from: Library offers to save changes back (stripped on export)
  editor.replaceLevel(next, `Áp dụng kịch bản: ${name}`);
  if (doc.endcard && typeof doc.endcard.afterSeconds === 'number') editor.patch('ad', 'endCardAfterSeconds', doc.endcard.afterSeconds, { label: t('sc.end.cap') });
  editor.toast(t('sc.lib.applied', { name }), { kind: 'ok' });
}
export function diffFromBase(doc) {
  const base = plaBaseScenario();
  return SCENARIO_KEYS.filter((k) => JSON.stringify(doc[k] ?? null) !== JSON.stringify(base[k] ?? null) && !(doc[k] === undefined && base[k] === undefined));
}

async function overwriteSample(id, name, content) {
  if (!await confirmDialog({ title: t('sc.lib.overSample.t'), message: t('sc.lib.overSample.q', { name }), confirm: t('sc.lib.overSample.ok'), danger: true })) return;
  if (!await saveSampleOverride(id, content)) { editor.toast(t('sc.lib.writeFail'), { kind: 'error' }); return; }
  editor.emit('scenario.samples');
  editor.toast(t('sc.lib.sampleSaved', { name }), { kind: 'ok' });
}

export async function openOverwriteSampleMenu(anchor) {
  const content = contentOf(L());
  const samples = await Promise.all(editor.assets.templates().map(async ({ id }) => {
    try { return { id, doc: await editor.assets.templateJson(id) }; } catch { return null; }
  }));
  const items = samples.filter((sample) => isScenario(sample?.doc)).map(({ id, doc }) => {
    const name = doc.DraftName || doc.name;
    return { label: name, icon: 'star', onClick: () => overwriteSample(id, name, content) };
  });
  if (items.length) showMenu(anchor, items);
  else editor.toast(t('sc.lib.writeFail'), { kind: 'error' });
}

function Library() {
  const [mine, setMine] = useState(loadPresets());
  const [name, setName] = useState('');
  const [builtins, setBuiltins] = useState(null);
  const [maps, setMaps] = useState(null);
  const [tick, setTick] = useState(0);   // bumped when a sample override is saved / removed: the samples are read again (assets.templateJson returns the saved version)
  useEffect(() => editor.on('scenario.samples', () => setTick((n) => n + 1)), []);
  useEffect(() => {
    let live = true;
    Promise.all(editor.assets.templates().map(async (tp) => { try { return { id: tp.id, doc: await editor.assets.templateJson(tp.id) }; } catch { return null; } }))
      .then((l) => { if (live) setBuiltins(l.filter((x) => x && isScenario(x.doc))); });
    return () => { live = false; };
  }, [tick]);
  useEffect(() => { let live = true; loadCatalog().then((l) => live && setMaps(l)); return () => { live = false; }; }, []);
  const refresh = (saved) => {
    if (!saved) { editor.toast(t('sc.lib.writeFail'), { kind: 'error' }); return false; }
    setMine(loadPresets());
    return true;
  };
  const diff = diffFromBase(L());
  // the scenario open came from a preset of mine or from a shipped sample (`sample:<id>`): both can take the changes back
  const src = L().presetSource, sampleId = src && /^sample:/.test(src.id) ? src.id.slice(7) : null;
  const sample = sampleId != null && (builtins || []).find((b) => String(b.id) === sampleId);
  const srcP = sampleId != null ? (sample ? { id: src.id, name: src.name, doc: sample.doc, sample: true } : null) : src && mine.find((p) => p.id === src.id);
  const sourceContent = srcP?.sample ? contentOf : presetContent;
  const srcDirty = srcP && JSON.stringify(sourceContent(L())) !== JSON.stringify(sourceContent(srcP.doc));
  const applyMine = (p) => applyPreset(p.doc, p.name, { id: p.id, name: p.name });
  const saveNew = async () => {
    const n = name.trim() || L().DraftName || 'preset', old = mine.find((p) => p.name === n);
    if (old && !await confirmDialog({ title: t('sc.lib.overwrite.t'), message: t('sc.lib.overwrite', { name: n }), confirm: t('sc.lib.overwrite.ok'), danger: true })) return;
    if (!refresh(savePreset(n, L()))) return;
    setName(''); editor.toast(t('sc.lib.saved', { name: n }), { kind: 'ok' });
  };
  const applyBack = async (p) => {
    if (p.sample) {   // the sample opens with these changes from now on (the original stays restorable)
      if (!await saveSampleOverride(sampleId, contentOf(L()))) { editor.toast(t('sc.lib.writeFail'), { kind: 'error' }); return; }
      setTick((n) => n + 1); editor.toast(t('sc.lib.sampleSaved', { name: p.name }), { kind: 'ok' }); return;
    }
    if (!refresh(updatePreset(p.id, L()))) return; editor.toast(t('sc.lib.updated', { name: p.name }), { kind: 'ok' });
  };
  const restoreSample = async (id, name) => {
    if (!await confirmDialog({ title: t('sc.lib.restore'), message: t('sc.lib.restore.q', { name }), confirm: t('sc.lib.restore'), danger: true })) return;
    if (!await clearSampleOverride(id)) { editor.toast(t('sc.lib.writeFail'), { kind: 'error' }); return; }
    setTick((n) => n + 1); editor.toast(t('sc.lib.restored', { name }), { kind: 'ok' });
  };
  const pickSample = (anchor, p) => showMenu(anchor, (builtins || []).map(({ id, doc }) => ({ label: doc.DraftName || doc.name, icon: 'star', onClick: () => overwriteSample(id, doc.DraftName || doc.name, contentOf(withScenePreset(doc, p.doc))) })), { align: 'right' });
  const saveAsMapDefault = async (p) => {
    const map = p.doc.map || 'wwz02', name = (maps || []).find((m) => m.id === map)?.name || map;
    if (!await confirmDialog({ title: t('sc.lib.mapDefault.t'), message: t('sc.lib.mapDefault.q', { preset: p.name, map: name }), confirm: t('sc.lib.mapDefault.ok'), danger: true })) return;
    if (!saveMapSetup(p.doc, p.name)) { editor.toast(t('sc.lib.writeFail'), { kind: 'error' }); return; }
    setTick((n) => n + 1); editor.toast(t('sc.lib.mapDefault.done', { map: name }), { kind: 'ok' });
  };
  const clearMapDefault = (p) => {
    const map = p.doc.map || 'wwz02';
    if (!clearMapSetup(map)) { editor.toast(t('sc.lib.writeFail'), { kind: 'error' }); return; }
    setTick((n) => n + 1); editor.toast(t('sc.lib.mapDefault.cleared', { map }), { kind: 'ok' });
  };
  const myMenu = (e, p) => {
    const anchor = e.currentTarget; return showMenu(anchor, [
      { label: t('sc.lib.apply'), icon: 'check', onClick: () => applyMine(p) },
      { label: t('sc.lib.update'), icon: 'save', onClick: () => applyBack(p) },
      { divider: true },
      { label: t('sc.lib.rename'), onClick: async () => { const n = await askName(t('sc.lib.rename'), p.name); if (n && n !== p.name) { refresh(renamePreset(p.id, freeName(n))); } } },
      { label: t('sc.lib.duplicate'), icon: 'copy', onClick: () => { const c = duplicatePreset(p.id); if (refresh(c)) editor.toast(t('sc.lib.saved', { name: c.name }), { kind: 'ok' }); } },
      { label: t('sc.lib.toSample'), icon: 'star', onClick: () => setTimeout(() => pickSample(anchor, p), 0) },
      { label: t('sc.lib.toMapDefault'), icon: 'image', onClick: () => saveAsMapDefault(p) },
      ...(mapSetupOf(p.doc.map || 'wwz02') ? [{ label: t('sc.lib.clearMapDefault'), icon: 'undo', onClick: () => clearMapDefault(p) }] : []),
      { label: t('sc.lib.export'), icon: 'download', onClick: () => downloadJson(`${p.name}.zhpreset.json`, { format: 'zh-scenario', version: 1, name: p.name, ...p.doc }) },
      { divider: true },
      { label: t('sc.lib.delete'), icon: 'trash', danger: true, onClick: async () => { if (await confirmDialog({ title: t('sc.lib.delete'), message: t('sc.lib.delete.q', { name: p.name }), confirm: t('sc.lib.delete'), danger: true })) { refresh(deletePreset(p.id)); } } },
    ], { align: 'right' });
  };
  const sampleSrc = (id, doc) => ({ id: `sample:${id}`, name: doc.DraftName || doc.name });
  const builtinMenu = (e, id, doc) => showMenu(e.currentTarget, [
    { label: t('sc.lib.apply'), icon: 'check', onClick: () => applyScenario(doc, doc.DraftName || doc.name, sampleSrc(id, doc)) },
    { label: t('sc.lib.toMine'), icon: 'copy', onClick: () => { const c = duplicatePreset(null, doc, doc.DraftName || doc.name || 'preset'); if (refresh(c)) editor.toast(t('sc.lib.saved', { name: c.name }), { kind: 'ok' }); } },
    ...(hasSampleOverride(id) ? [{ divider: true }, { label: t('sc.lib.restore'), icon: 'undo', danger: true, onClick: () => restoreSample(id, doc.DraftName || doc.name) }] : []),
  ], { align: 'right' });
  const more = (fn) => <IconButton icon="dots" size="sm" tip={t('sc.lib.more')} onClick={fn} data-sc="preset-more" />;
  return (
    <div>
      <div class="sc-diff">{diff.length ? <>{t('sc.lib.diff')}: {diff.map((k) => <Chip key={k} on>{k}</Chip>)} <Button size="sm" onClick={() => applyScenario(plaBaseScenario(), 'PLA')}>{t('sc.lib.reset')}</Button></> : <Badge kind="ok">{t('sc.lib.same')}</Badge>}</div>
      {srcP && <div class="sc-diff" data-sc="preset-source">{t(srcP.sample ? 'sc.lib.fromSample' : 'sc.lib.from', { name: srcP.name })}{srcDirty
        ? <><Badge kind="warn">{t('sc.lib.changed')}</Badge><Button size="sm" variant="primary" icon="save" onClick={() => applyBack(srcP)} data-sc="source-save">{t(srcP.sample ? 'sc.lib.updateSample' : 'sc.lib.update')}</Button><Button size="sm" onClick={() => srcP.sample ? applyScenario(srcP.doc, srcP.name, src) : applyMine(srcP)}>{t('sc.lib.revert')}</Button></>
        : <Badge kind="ok">{t('sc.lib.unchanged')}</Badge>}
        {srcP.sample && hasSampleOverride(sampleId) && <Button size="sm" variant="ghost" icon="undo" onClick={() => restoreSample(sampleId, srcP.name)} data-sc="source-restore">{t('sc.lib.restore')}</Button>}</div>}
      <Section id="sc-lib-builtin" title={t('sc.lib.builtin')} icon="star">
        <div class="hint">{t('sc.lib.builtin.hint')}</div>
        <div class="sc-cards">
          {(builtins || []).map(({ id, doc }) => <PresetCard key={id} doc={doc} maps={maps} edited={hasSampleOverride(id)} current={sampleId === String(id)} sampleId={id} onApply={() => applyScenario(doc, doc.DraftName || doc.name, sampleSrc(id, doc))} extra={more((e) => builtinMenu(e, id, doc))} />)}
        </div>
      </Section>
      <Section id="sc-lib-mine" title={t('sc.lib.mine')} icon="save">
        <div class="sc-row">
          <TextField value={name} onChange={setName} placeholder={t('sc.lib.saveName')} commit="input" />
          <Button variant="primary" icon="save" onClick={saveNew}>{t('sc.lib.save')}</Button>
        </div>
        {!mine.length && <div class="hint">{t('sc.lib.mine.empty')}</div>}
        <div class="sc-cards">
          {mine.map((p) => <PresetCard key={p.id} doc={{ ...p.doc, name: p.name }} maps={maps} current={src && src.id === p.id} onApply={() => applyMine(p)} extra={more((e) => myMenu(e, p))} />)}
        </div>
        <div class="sc-row">
          <label class="btn sm"><input type="file" accept=".json,application/json" style="display:none" onChange={async (e) => {
            const f = e.currentTarget.files[0]; if (!f) return;
            e.currentTarget.value = '';
            const doc = await readJsonFile(f);
            if (!isScenario(doc)) { editor.toast(t('sc.lib.importBad'), { kind: 'error' }); return; }
            refresh(savePreset(freeName(doc.name || f.name), doc));
          }} />{t('sc.lib.import')}</label>
          <Button size="sm" icon="download" onClick={() => downloadJson(`${L().DraftName || 'scenario'}.zhpreset.json`, { format: 'zh-scenario', version: 1, name: L().DraftName, ...presetContent(L()) })}>{t('sc.lib.export')}</Button>
        </div>
        <div class="hint">{t('sc.lib.storage')}</div>
      </Section>
    </div>
  );
}
/** a one-field name dialog -> the trimmed name, or null */
function askName(title, value) {
  const Body = ({ close }) => {
    const [v, setV] = useState(value);
    return (
      <div style="padding:16px 18px;display:flex;flex-direction:column;gap:12px">
        <TextField value={v} onChange={setV} commit="input" autoFocus onEnter={(x) => close(String(x).trim() || null)} />
        <div class="row" style="justify-content:flex-end;gap:8px"><Button onClick={() => close(null)}>{t('common.cancel')}</Button><Button variant="primary" onClick={() => close(v.trim() || null)}>{t('common.ok')}</Button></div>
      </div>
    );
  };
  return openModal(Body, {}, { title, size: 'sm' });
}
function PresetCard({ doc, onApply, extra, current, maps, edited, sampleId }) {
  const rounds = doc.rounds || [], n = rounds.reduce((s, r) => s + (r.bots || []).filter((b) => !b.off).reduce((a, b) => a + (b.quantity | 0), 0), 0);
  const on = Object.entries(doc.mechanics || {}).filter(([, v]) => v && v.enabled).map(([k]) => t(`sc.m.${k}`));
  const map = (maps || []).find((m) => m.id === (doc.map || 'wwz02')), en = /^en/.test(document.documentElement.lang || '');
  return (
    <div class={'sc-card' + (current ? ' cur' : '')} data-sc="preset" data-sample={sampleId != null ? String(sampleId) : undefined}>
      {map && <div class="sc-card-img" data-sc="preset-map" title={(en && map.nameEn) || map.name}><MapThumb m={map} /><span>{(en && map.nameEn) || map.name}</span></div>}
      <div class="sc-card-h"><b>{doc.DraftName || doc.name}{edited && <span data-sc="sample-edited"> <Badge kind="warn">{t('sc.lib.edited')}</Badge></span>}</b>{sampleId != null && <span class="tx3">{t('sc.lib.summary', { rounds: rounds.length, count: n })}</span>}</div>
      {on.length > 0 && <div class="sc-card-tags">{on.map((x) => <Chip key={x}>{x}</Chip>)}</div>}
      <div class="sc-row end">{extra}<Button size="sm" variant="primary" onClick={onApply}>{t('sc.lib.apply')}</Button></div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ pacing
function spanOf(b) { return (b.wait || 0) + Math.max(0, (b.quantity || 1) - 1) * (b.interval || 0); }
function Pacing() {
  const rounds = L().rounds || [], C = compileScenario(L());
  const paths = Object.entries(C.geo.paths).map(([value, list]) => ({ value, label: t('sc.pace.routeOption', { name: routeTypeName(value, getLang()), count: list.length }) }));
  const [check, setCheck] = useState(null);
  const setRounds = (next, label) => P('rounds', next, label);
  return (
    <div>
      {rounds.map((r, i) => <Round key={i} r={r} i={i} n={rounds.length} setRounds={setRounds} rounds={rounds} paths={paths} actual={C.rounds[i].bots} />)}
      <div class="sc-row"><Button icon="plus" onClick={() => setRounds([...rounds, { bots: [{ zombie: 'bot_zombie_nor_nurse', botType: 'zombieNornurse', quantity: 4, wait: 0.5, interval: 0.8, onKill: null, notCount: false, off: false }], rewards: [] }], t('sc.pace.addRound'))}>{t('sc.pace.addRound')}</Button></div>
      <Section id="sc-check" title={t('sc.pace.check')} icon="activity">
        <div class="hint">{t('sc.pace.check.hint')}</div>
        <Button variant="primary" icon="play" data-sc="check" onClick={() => setCheck(runCheck(L()))}>{t('sc.pace.check')}</Button>
        {check && <table class="sc-table" data-sc="checkTable"><thead><tr><th>{t('sc.pace.col.who')}</th><th>{t('sc.pace.col.result')}</th><th>{t('sc.pace.col.time')}</th><th>{t('sc.pace.col.minhp')}</th></tr></thead>
          <tbody>{check.map((row) => <tr key={row.who}><td>{row.who}</td><td class={row.won === row.n ? 'ok' : row.won ? 'warn' : 'bad'}>{row.won}/{row.n} {t('sc.pace.won')}</td><td>{row.time}</td><td>{row.minHp}</td></tr>)}</tbody></table>}
      </Section>
    </div>
  );
}
export function runCheck(doc) {
  const C = compileScenario(doc), rows = [];
  for (const who of [{ s: 1 }, { s: 0.6 }, { s: 0.3 }, { s: null }]) {
    let won = 0, ts = [], minHp = 1;
    for (const seed of [1, 2, 3]) {
      const sim = createZhSim(C, { seed });
      if (who.s != null) sim.setBot({ skill: who.s, heal: true });
      while (!sim.done && sim.time < 120) { sim.step(STEP); const h = sim.snapshot().hpPct; if (h < minHp) minHp = h; }
      if (sim.result === 'won') won++;
      ts.push(sim.done ? sim.time : 120);
    }
    rows.push({ who: who.s == null ? t('sc.pace.idle') : t('sc.pace.skill', { s: who.s }), won, n: 3, time: `${Math.min(...ts).toFixed(1)}–${Math.max(...ts).toFixed(1)} s`, minHp: `${Math.round(minHp * 100)} %` });
  }
  return rows;
}
function Round({ r, i, n, rounds, setRounds, paths, actual }) {
  const upd = (patch, label) => setRounds(rounds.map((x, k) => (k === i ? { ...x, ...patch } : x)), label);
  const bots = r.bots || [], rewards = r.rewards || [];
  const counted = bots.filter((b) => !b.off && !b.notCount).reduce((s, b) => s + (b.quantity | 0), 0);
  const last = Math.max(0, ...bots.filter((b) => b.onKill == null).map(spanOf));
  const maxT = Math.max(4, last + 1, ...rewards.map((w) => (w.wait || 0) + 1));
  const move = (d) => { const a = rounds.slice();[a[i], a[i + d]] = [a[i + d], a[i]]; setRounds(a, 'move round'); };
  return (
    <Section id={`sc-round-${i}`} title={t('sc.pace.round', { n: i + 1 })} icon="wave" actions={<>
      <IconButton icon="duplicate" tip={t('sc.pace.dupRound')} onClick={() => setRounds([...rounds.slice(0, i + 1), clone(r), ...rounds.slice(i + 1)], t('sc.pace.dupRound'))} />
      {i > 0 && <IconButton icon="chevDown" class="flip" tip={t('sc.pace.up')} onClick={() => move(-1)} />}
      {i < n - 1 && <IconButton icon="chevDown" tip={t('sc.pace.down')} onClick={() => move(1)} />}
      {n > 1 && <IconButton icon="trash" danger tip={t('sc.pace.delRound')} onClick={() => setRounds(rounds.filter((_, k) => k !== i), t('sc.pace.delRound'))} />}
    </>}>
      <div class="sc-sum" data-sc="summary">{t('sc.pace.summary', { n: counted, t: last.toFixed(1) })}</div>
      <Timeline bots={bots} rewards={rewards} maxT={maxT} />
      <div class="sc-sub">{t('sc.pace.zombies')}</div>
      {bots.map((b, k) => (
        <div class="sc-grp" key={k} data-sc="group">
          <div class="sc-row"><Select value={b.zombie} options={zombieOptions()} onChange={(v) => {
              const matching = Object.keys(ROUTE_ZOMBIES).find((route) => ROUTE_ZOMBIES[route] === v && paths.some((p) => p.value === route));
              const botType = matching || (ROUTE_ZOMBIES[b.botType] ? 'zombieNornurse' : b.botType);
              upd({ bots: bots.map((x, j) => (j === k ? { ...x, zombie: v, botType, terrainRole: undefined } : x)) }, 'zombie type');
            }} />
            <Select value={b.botType} options={paths} onChange={(v) => upd({ bots: bots.map((x, j) => (j === k ? { ...x, botType: v, zombie: ROUTE_ZOMBIES[v] || (v === 'zombieNorwormanmixClim' && Object.values(ROUTE_ZOMBIES).includes(x.zombie) ? 'bot_zombie_nor_nurse' : x.zombie), terrainRole: undefined } : x)) }, 'path')} />
            <IconButton icon="trash" danger onClick={() => upd({ bots: bots.filter((_, j) => j !== k) }, 'delete group')} /></div>
          {b.terrainRole && !b.off && (() => {
            const live = actual[bots.slice(0, k).filter((x) => !x.off).length];
            return live && <div class="hint">{t('sc.pace.resolved', { zombie: zombieName(live.zombie), path: routeTypeName(live.botType, getLang()) })}</div>;
          })()}
          <div class="sc-grid4">
            <Field label={t('sc.pace.qty')} stack><NumberField value={b.quantity} min={1} max={60} onChange={(v) => upd({ bots: bots.map((x, j) => (j === k ? { ...x, quantity: v } : x)) }, 'count')} /></Field>
            <Field label={t('sc.pace.wait')} stack><NumberField value={b.wait} min={0} max={120} step={0.1} precision={2} onChange={(v) => upd({ bots: bots.map((x, j) => (j === k ? { ...x, wait: v } : x)) }, 'wait')} /></Field>
            <Field label={t('sc.pace.interval')} stack><NumberField value={b.interval} min={0} max={30} step={0.05} precision={2} onChange={(v) => upd({ bots: bots.map((x, j) => (j === k ? { ...x, interval: v } : x)) }, 'interval')} /></Field>
            <Field label={t('sc.pace.onKill')} tip={t('sc.pace.onKill.tip')} stack><NumberField value={b.onKill || 0} min={0} max={200} onChange={(v) => upd({ bots: bots.map((x, j) => (j === k ? { ...x, onKill: v > 0 ? v : null } : x)) }, 'on kill')} /></Field>
          </div>
          <Check value={!b.notCount} label={t('sc.pace.count')} onChange={(v) => upd({ bots: bots.map((x, j) => (j === k ? { ...x, notCount: !v } : x)) }, 'counts')} />
        </div>
      ))}
      <Button size="sm" icon="plus" onClick={() => upd({ bots: [...bots, { zombie: 'bot_zombie_nor_nurse', botType: 'zombieNornurse', quantity: 3, wait: 0, interval: 0.5, onKill: null, notCount: false, off: false }] }, t('sc.pace.addBot'))}>{t('sc.pace.addBot')}</Button>
      <div class="sc-sub">{t('sc.pace.rewards')}</div>
      {rewards.map((w, k) => (
        <div class="sc-row" key={k} data-sc="reward">
          <Select value={w.reward} options={rewardOptions()} onChange={(v) => upd({ rewards: rewards.map((x, j) => (j === k ? { ...x, reward: v } : x)) }, 'pickup')} />
          <NumberField value={w.wait} min={0} max={120} step={0.5} precision={1} unit="s" onChange={(v) => upd({ rewards: rewards.map((x, j) => (j === k ? { ...x, wait: v } : x)) }, 'pickup wait')} />
          <NumberField value={w.onKill || 0} min={0} max={200} unit="kill" onChange={(v) => upd({ rewards: rewards.map((x, j) => (j === k ? { ...x, onKill: v > 0 ? v : null } : x)) }, 'pickup on kill')} />
          <IconButton icon="trash" danger onClick={() => upd({ rewards: rewards.filter((_, j) => j !== k) }, 'delete pickup')} />
        </div>
      ))}
      <Button size="sm" icon="plus" onClick={() => upd({ rewards: [...rewards, { reward: 'powerup_reward_hitable', quantity: 1, interval: 0, wait: 3, onKill: null, off: false }] }, t('sc.pace.addReward'))}>{t('sc.pace.addReward')}</Button>
    </Section>
  );
}
const ZCOL = { bot_zombie_nor_nurse: '#9fb08a', bot_zom_dog_suicide: '#d08a5a', bot_zom_bomber: '#e05a4a', bot_zom_bighand: '#c18cff' };
function Timeline({ bots, rewards, maxT }) {
  const W = 300, rowH = 12, rows = bots.length + rewards.length, H = Math.max(1, rows) * rowH + 16, x = (s) => 4 + (s / maxT) * (W - 8);
  return (
    <svg class="sc-tl" viewBox={`0 0 ${W} ${H}`} data-sc="timeline" aria-label={t('sc.pace.timeline')}>
      {Array.from({ length: Math.floor(maxT) + 1 }, (_, s) => <line key={s} x1={x(s)} x2={x(s)} y1={0} y2={H - 12} class="sc-tl-grid" />)}
      {bots.map((b, k) => {
        const y = k * rowH + 2;
        if (b.onKill != null) return <text key={k} x={4} y={y + 9} class="sc-tl-kill">{t('sc.pace.killMarker', { n: b.onKill, count: b.quantity })}</text>;
        return Array.from({ length: b.quantity | 0 }, (_, q) => <circle key={`${k}-${q}`} cx={x((b.wait || 0) + q * (b.interval || 0))} cy={y + 5} r={3.2} fill={ZCOL[b.zombie] || '#aaa'} />);
      })}
      {rewards.map((w, k) => { const y = (bots.length + k) * rowH + 2; return w.onKill != null ? <text key={`r${k}`} x={4} y={y + 9} class="sc-tl-kill">◆ @{w.onKill} kill</text> : <rect key={`r${k}`} x={x(w.wait || 0) - 4} y={y + 1} width={8} height={8} transform={`rotate(45 ${x(w.wait || 0)} ${y + 5})`} fill="#ffd34d" />; })}
      {Array.from({ length: Math.floor(maxT / 2) + 1 }, (_, s) => <text key={`t${s}`} x={x(s * 2)} y={H - 2} class="sc-tl-t">{s * 2}s</text>)}
    </svg>
  );
}

// ------------------------------------------------------------------------------------------------ player
function Player() {
  const p = L().player || {}, v = p.view || {}, cam = L().camera || {};
  const setHud = async (hud) => {
    const level = L();
    try {
      const hudDoc = hud === 'p2' ? level.hudDoc || (await editor.assets.bank.json('levels/3.json')).hudDoc : level.hudDoc;
      if (L() === level) editor.patchMany('level', { hud, hudDoc }, { label: t('sc.pl.hud') });
    } catch {
      editor.toast(t('sc.lib.writeFail'), { kind: 'error' });
    }
  };
  return (
    <div>
      <Section id="sc-pl-ctl" title={t('sc.pl.control')} icon="target">
        <Field label={t('sc.pl.hud')} stack><Select value={L().hud || 'classic'} options={[{ value: 'classic', label: 'Order 1' }, { value: 'p2', label: 'Order 2' }]} onChange={setHud} class="sc-hud-style" /></Field>
        <Field label={t('sc.pl.control')} tip={t('sc.pl.ctl.tip')} stack><Segmented block value={p.control || 'hold'} options={[{ value: 'hold', label: t('sc.pl.ctl.hold') }, { value: 'button', label: t('sc.pl.ctl.button') }]} onChange={(x) => P('player.control', x, 'controls')} /></Field>
        <Field label={t('sc.pl.sens')}><Slider value={v.sensitivity ?? 1} min={0.3} max={3} step={0.05} onInput={(x) => P('player.view.sensitivity', x, 'sensitivity', 'sens')} /></Field>
        <Field label={t('sc.pl.yaw')}><Slider value={(v.yaw || [-37, 37])[1]} min={10} max={90} step={1} unit="°" onInput={(x) => P('player.view.yaw', [-x, x], 'yaw limit', 'yaw')} /></Field>
        <Field label={t('sc.pl.pitch')}><Slider value={(v.pitch || [-30, 30])[1]} min={5} max={80} step={1} unit="°" onInput={(x) => P('player.view.pitch', [-x, x], 'pitch limit', 'pitch')} /></Field>
        <Field label={t('sc.pl.fov')} tip={t('sc.pl.fov.tip')}><Slider value={cam.fov ?? editor.compiled?.presentation?.camera?.fov ?? 37} min={25} max={70} step={1} unit="°" onInput={(x) => P('camera.fov', x, 'fov', 'fov')} /></Field>
      </Section>
      <Section id="sc-pl-stats" title={t('sc.pl.hp')} icon="heart">
        <Field label={t('sc.pl.hp')}><NumberField value={p.hp ?? 500} min={1} max={100000} step={50} onChange={(x) => P('player.hp', x, 'max hp')} /></Field>
        <Field label={t('sc.pl.startHp')} tip={t('sc.pl.startHp.tip')}><Slider value={p.startHpPct ?? 100} min={5} max={100} step={1} unit="%" onInput={(x) => P('player.startHpPct', x, 'start hp', 'shp')} /></Field>
        <Field label={t('sc.pl.weapon')} stack><Select value={p.weapon || 'w50'} options={weaponOptions()} onChange={(x) => P('player.weapon', x, 'weapon')} /></Field>
        <Field label={t('sc.pl.objective')} stack><TextField value={L().objective || 'KILL THEM ALL'} onChange={(x) => P('objective', x, 'objective')} /></Field>
        <Field label={t('sc.pl.map')}><span class="tx2">{L().map || 'wwz02'}</span> <Button size="sm" onClick={() => openScenarioTab('map')}>{t('sc.map.change')}</Button></Field>
      </Section>
      <WeaponStats />
      <ZombieStats />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ mechanics
function Mechanics() {
  const m = L().mechanics || {};
  const placed = compileScenario(L()).props.length;
  return (
    <div>
      <div class="hint">{t('sc.m.hint')}</div>
      {Object.entries(MECHANICS).map(([k, def]) => {
        const cur = { ...def, ...(m[k] || {}) }, origin = ORIGIN(def.origin);
        return (
          <div class={`sc-mech ${cur.enabled ? 'on' : ''}`} key={k} data-sc-mech={k}>
            <div class="sc-row"><Toggle value={cur.enabled} onChange={(x) => P(`mechanics.${k}`, { ...cur, enabled: x }, `${k} ${x ? 'on' : 'off'}`)} />
              <b class="grow">{t(`sc.m.${k}`)}</b><span title={def.origin}><Badge kind={origin === 'studio' ? 'warn' : 'info'}>{t(`sc.m.origin.${origin}`)}</Badge></span></div>
            {cur.enabled && <div class="sc-grid3">{Object.entries(def).filter(([p, dv]) => !['enabled', 'origin'].includes(p) && (dv === null || typeof dv !== 'object')).map(([p, dv]) => (
              <Field key={p} label={t(k === 'gasProps' && p === 'count' ? 'sc.m.props.count' : `sc.m.p.${p}`)} stack={typeof dv !== 'boolean'} class={typeof dv === 'boolean' ? 'sc-wide' : undefined}>
                {p === 'gift' || p === 'weapon' ? <Select value={cur[p]} options={weaponOptions()} onChange={(x) => P(`mechanics.${k}`, { ...cur, [p]: x }, p)} />
                  : p === 'reward' ? <Select value={cur.reward} options={rewardOptions()} onChange={(x) => P(`mechanics.${k}`, { ...cur, reward: x }, p)} />
                    : k === 'gasProps' && p === 'count' ? <NumberField value={Array.isArray(L().layout?.explosives) ? placed : cur.count} min={0} max={99} step={1} onChange={(x) => {
                      const next = structuredClone(L());
                      setExplosivesCount(next, x);
                      editor.replaceLevel(next, t('sc.m.props.count'));
                    }} />
                      : p === 'count' ? <div class="sc-row"><Check value={cur.count == null} label={t('sc.m.p.unlimited')} onChange={(x) => P(`mechanics.${k}`, { ...cur, count: x ? null : 2 }, p)} />{cur.count != null && <NumberField value={cur.count} min={1} max={99} step={1} onChange={(x) => P(`mechanics.${k}`, { ...cur, count: x }, p)} />}</div>
                        : k === 'gasProps' && p === 'barrels' ? <Toggle value={cur.barrels} onChange={(x) => {   // the switch decides the type of EVERY prop: drop the per-prop types stored with the placed positions
                          const next = structuredClone(L());
                          next.mechanics = { ...next.mechanics, gasProps: { ...cur, barrels: x } };
                          if (next.layout) delete next.layout.explosiveBarrels;
                          editor.replaceLevel(next, t('sc.m.p.barrels'));
                        }} />
                        : typeof dv === 'boolean' ? <Toggle value={cur[p]} onChange={(x) => P(`mechanics.${k}`, { ...cur, [p]: x }, p)} />
                          : <NumberField value={cur[p]} min={0} max={100000} step={dv < 1 ? 0.05 : 1} precision={dv < 1 ? 2 : 0} onChange={(x) => P(`mechanics.${k}`, { ...cur, [p]: x }, p)} />}
              </Field>))}</div>}
            {k === 'gasProps' && cur.enabled && placed < cur.count && <div class="hint">{t('sc.m.props.placed', { placed })}</div>}
            {k === 'terrain' && cur.enabled && <div class="sc-grid3">
              {['fall', 'sleep'].map((pose) => <Field key={pose} label={t(`sc.terrain.${pose}`)} class="sc-wide">
                <Toggle value={cur.arrival?.[pose] !== false} onChange={(value) => P('mechanics.terrain', { ...cur, arrival: { ...cur.arrival, [pose]: value } }, pose)} />
              </Field>)}
            </div>}
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ events: tutorial + fx rules
const TEMPLATES = {
  multi: { on: 'multiKill', do: [{ kind: 'banner', text: 'MULTI KILL x{n}!', dur: 1.2 }] },
  head: { on: 'hit', match: { weak: true }, every: 1, do: [{ kind: 'banner', text: 'WEAK POINT!', dur: 0.8 }] },
  last: { on: 'lastZombie', do: [{ kind: 'banner', text: 'CLEARED!', dur: 2 }] },
};
function Events() {
  const tut = L().tutorial || { enabled: true, steps: [{ id: 'swipe', text: 'SWIPE TO KILL ZOMBIES', until: 'aimMove' }, { id: 'tap', text: 'TAP TO SHOOT', until: 'shot' }] };
  const rules = (L().fx && L().fx.rules) || [];
  const setRules = (next, label) => P('fx', { rules: next }, label);
  const setTut = (next, label) => P('tutorial', next, label);
  return (
    <div>
      <Section id="sc-tut" title={t('sc.fx.tut')} icon="help">
        <div class="sc-row"><Toggle value={tut.enabled !== false} onChange={(x) => setTut({ ...tut, enabled: x }, 'tutorial')} /><span>{t('sc.fx.tut.on')}</span></div>
        {tut.enabled !== false && tut.steps.map((s, k) => (
          <div class="sc-row" key={k} data-sc="tutStep">
            <Chip>{s.id}</Chip>
            <TextField value={s.text} onChange={(x) => setTut({ ...tut, steps: tut.steps.map((q, j) => (j === k ? { ...q, text: x } : q)) }, 'tutorial text')} />
            <Select value={s.until} options={['aimMove', 'shot', 'fireButton', 'kill'].map((value) => ({ value, label: t('sc.tut.until.' + value) }))} onChange={(x) => setTut({ ...tut, steps: tut.steps.map((q, j) => (j === k ? { ...q, until: x } : q)) }, 'tutorial until')} />
          </div>))}
      </Section>
      <Section id="sc-rules" title={t('sc.fx.rules')} icon="sparkle">
        <div class="hint">{t('sc.fx.rules.hint')}</div>
        <div class="sc-row wrap"><span class="tx3">{t('sc.fx.templates')}:</span>{Object.keys(TEMPLATES).map((k) => <Chip key={k} onClick={() => setRules([...rules, clone(TEMPLATES[k])], t(`sc.fx.tpl.${k}`))}>{t(`sc.fx.tpl.${k}`)}</Chip>)}</div>
        {rules.map((r, i) => {
          const setR = (patch, label) => setRules(rules.map((x, j) => (j === i ? { ...x, ...patch } : x)), label);
          return (
            <div class="sc-rule" key={i} data-sc="rule">
              <div class="sc-row"><span class="tx3">{t('sc.fx.on')}</span><Select value={r.on} options={EVENTS.map((value) => ({ value, label: t('pt.event.' + value) }))} onChange={(x) => setR({ on: x }, 'rule event')} />
                <Check value={!!r.once} label={t('sc.fx.once')} onChange={(x) => setR({ once: x }, 'once')} />
                {r.on === 'hit' && <Check value={!!(r.match && r.match.weak)} label={t('sc.fx.weakOnly')} onChange={(x) => setR({ match: x ? { weak: true } : undefined }, 'match')} />}
                {r.on === 'spawn' && <Select value={(r.match && r.match.zombie) || ''} options={[{ value: '', label: t('sc.fx.anyZombie') }, ...zombieOptions()]} onChange={(x) => setR({ match: x ? { zombie: x } : undefined }, 'match')} />}
                <span class="grow" /><IconButton icon="trash" danger tip={t('sc.fx.del')} onClick={() => setRules(rules.filter((_, j) => j !== i), 'delete rule')} /></div>
              {(r.do || []).map((a, k) => {
                const setA = (patch, label) => setR({ do: r.do.map((x, j) => (j === k ? { ...x, ...patch } : x)) }, label);
                return (
                  <div class="sc-act" key={k}>
                    <Select value={a.kind} options={FX_KINDS.map((x) => ({ value: x, label: t(`sc.fx.k.${x}`) }))} onChange={(x) => setR({ do: r.do.map((q, j) => (j === k ? { kind: x, ...FX_PARAMS[x] } : q)) }, 'effect kind')} />
                    {a.kind === 'banner' && <TextField value={a.text} onChange={(x) => setA({ text: x }, 'banner text')} />}
                    {a.kind === 'shake' && <NumberField value={a.amp} min={0} max={1} step={0.01} precision={2} onChange={(x) => setA({ amp: x }, 'shake')} />}
                    {a.kind === 'flash' && <input type="color" value={a.color} onInput={(e) => setA({ color: e.currentTarget.value }, 'flash colour')} />}
                    {a.kind === 'zoom' && <NumberField value={a.fov} min={-30} max={30} step={1} unit="°" onChange={(x) => setA({ fov: x }, 'zoom')} />}
                    <NumberField value={a.dur} min={0.05} max={10} step={0.05} precision={2} unit="s" onChange={(x) => setA({ dur: x }, 'duration')} />
                    <IconButton icon="x" onClick={() => setR({ do: r.do.filter((_, j) => j !== k) }, 'delete effect')} />
                  </div>);
              })}
              <Button size="sm" icon="plus" onClick={() => setR({ do: [...(r.do || []), { kind: 'banner', ...FX_PARAMS.banner }] }, t('sc.fx.addAction'))}>{t('sc.fx.addAction')}</Button>
            </div>);
        })}
        <Button icon="plus" onClick={() => setRules([...rules, { on: 'kill', do: [{ kind: 'banner', ...FX_PARAMS.banner }] }], t('sc.fx.add'))}>{t('sc.fx.add')}</Button>
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ ending
function Ending() {
  const ad = editor.ad || {}, m = (L().mechanics || {}).softLose || MECHANICS.softLose;
  const store = (ad.storeUrls && (ad.storeUrls.android || ad.storeUrls.default)) || '—';
  return (
    <div>
      <Section id="sc-end" title={t('sc.end.when')} icon="flag">
        <Field label={t('sc.end.cap')} tip={t('sc.end.cap.tip')}><NumberField value={ad.endCardAfterSeconds || 0} min={0} max={180} step={1} unit="s" onChange={(x) => editor.patch('ad', 'endCardAfterSeconds', x, { label: t('sc.end.cap') })} /></Field>
        <div class="sc-row"><Toggle value={!!m.enabled} onChange={(x) => P('mechanics.softLose', { ...MECHANICS.softLose, ...m, enabled: x }, 'soft lose')} /><span>{t('sc.end.soft')}</span></div>
        {m.enabled && <Field label={t('sc.m.p.gift')} stack><Select value={m.gift} options={weaponOptions()} onChange={(x) => P('mechanics.softLose', { ...m, gift: x }, 'gift')} /></Field>}
      </Section>
      <Section id="sc-tier" title={t('sc.end.tier')} icon="image">
        <Segmented block value={(editor.settings.quality && editor.settings.quality.assetTier) || 'lite'} options={[{ value: 'ad', label: t('sc.end.tier.ad') }, { value: 'lite', label: t('sc.end.tier.lite') }]}
          onChange={(x) => editor.patch('settings', 'quality.assetTier', x, { label: t('sc.end.tier') })} />
        <div class="hint">{t((editor.settings.quality && editor.settings.quality.assetTier) !== 'ad' ? 'sc.end.tier.lite.hint' : 'sc.end.tier.ad.hint')}</div>
        <div class="sc-row"><Button size="sm" icon="cube" onClick={() => editor.run('modellab.open')}>{t('sc.end.modellab')}</Button><Button size="sm" icon="image" onClick={() => editor.run('module.assets.open')}>{t('sc.end.assetlab')}</Button></div>
      </Section>
      <Section id="sc-store" title={t('sc.end.store')} icon="link">
        <div class="hint">{t('sc.end.store.tip')} <code>{store}</code></div>
        <div class="sc-row"><Button size="sm" icon="download" onClick={() => editor.run('module.publish.open')}>{t('sc.end.openPublish')}</Button>
          <Button size="sm" icon="layers" onClick={() => editor.run('uiedit.open')}>{t('sc.end.openUi')}</Button></div>
        <div class="hint">{t('sc.end.ui')}</div>
      </Section>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ map presets (data/gameplay/maps/catalog.json)
const FALLBACK_MAPS = [{ id: 'wwz02', name: 'PLA · wwz02 khu 1', nameEn: 'PLA · wwz02 section 1', mapNo: 2, section: 1, thumb: null }];
let catalogP = null;
export function loadCatalog() {
  if (!catalogP) catalogP = editor.assets.bank.json('gameplay/maps/catalog.json').then((l) => (Array.isArray(l) && l.length ? l : FALLBACK_MAPS)).catch(() => FALLBACK_MAPS);
  return catalogP;
}
/** one undo step: switch the map, take its camera FOV, drop pickup / spawn points moved on the old map */
export function applyMap(m) {
  const setup = mapSetupOf(m.id), next = setup ? withScenePreset(L(), setup.doc) : withMap(L(), m);   // a saved default setup of the map wins over the bare switch
  if (setup && m.camera && m.camera.fov && !(next.camera && next.camera.fov)) next.camera = { ...(next.camera || {}), fov: m.camera.fov };
  editor.replaceLevel(next, `Bản đồ: ${m.name || m.id}`);
  setTimeout(() => { const sc = editor.service('scene'); if (sc && sc.frame) sc.frame(); }, 400);   // the new map is somewhere else: show it whole
  editor.toast(t('sc.map.applied', { name: m.name || m.id }), { kind: 'ok' });
}
/** lighting of the open scenario (doc.lighting, render/lighting.js): exposure of the picture, the light on zombies / gun / pickups, and the movable lights (Scene view) */
function LightingSection() {
  const lv = L(), raw = lv.lighting || {}, cur = lightingOf(raw);
  const write = (patch, label, coalesce) => {
    const next = { ...raw, ...patch };
    for (const k of ['lightmap', 'brightness', 'ambient']) if (next[k] === 1 || next[k] === undefined) delete next[k];
    if (!next.lights || !next.lights.length) delete next.lights;
    P('lighting', Object.keys(next).length ? next : undefined, label, coalesce);
  };
  const addLight = () => {
    const A = editor.adapter && editor.adapter.scene, next = clone(lv), key = A && A.addLight && A.addLight(next);
    if (!key) { editor.toast(t('sc.light.max', { n: MAX_LIGHTS }), { kind: 'warn' }); return; }
    editor.replaceLevel(next, t('sc.light.add'));
    const [kind, id] = key.split(':'); editor.selectItems([{ kind, id: +id }], 'set');
  };
  const changed = cur.lightmap !== 1 || cur.brightness !== 1 || cur.ambient !== 1;
  return (
    <Section id="sc-light" class="sc-sec-light" title={t('sc.light.title')} icon="sparkle" actions={changed ? <Button size="sm" onClick={() => write({ lightmap: undefined, brightness: undefined, ambient: undefined }, t('sc.light.reset'))} data-sc="light-reset">{t('sc.light.reset')}</Button> : null}>
      <div class="hint">{t('sc.light.hint')}</div>
      <Field label={t('sc.light.lightmap')} tip={t('sc.light.lightmap.tip')}><Slider value={cur.lightmap} min={0.25} max={4} step={0.05} onInput={(x) => write({ lightmap: x }, t('sc.light.lightmap'), 'lt-l')} data-sc="light-lightmap" /></Field>
      <Field label={t('sc.light.brightness')} tip={t('sc.light.brightness.tip')}><Slider value={cur.brightness} min={0.5} max={2} step={0.05} onInput={(x) => write({ brightness: x }, t('sc.light.brightness'), 'lt-b')} /></Field>
      <Field label={t('sc.light.ambient')} tip={t('sc.light.ambient.tip')}><Slider value={cur.ambient} min={0} max={3} step={0.05} onInput={(x) => write({ ambient: x }, t('sc.light.ambient'), 'lt-a')} /></Field>
      <div class="sc-row"><Button size="sm" icon="plus" onClick={addLight} disabled={cur.lights.length >= MAX_LIGHTS} data-sc="light-add">{t('sc.light.add')}</Button><span class="tx3">{t('sc.light.count', { n: cur.lights.length, max: MAX_LIGHTS })}</span></div>
      <div class="hint">{t('sc.light.moveHint')}</div>
    </Section>
  );
}
function MapThumb({ m }) {
  const [src, setSrc] = useState(null);
  useEffect(() => { let live = true; if (m.thumb) editor.assets.url(m.thumb).then((u) => live && setSrc(u)).catch(() => { }); return () => { live = false; }; }, [m.thumb]);
  return src ? <img src={src} alt="" loading="lazy" /> : <div class="sc-map-ph">{m.mapNo ? `M${m.mapNo}` : m.id}</div>;
}
function MapPicker() {
  const [maps, setMaps] = useState(null);
  const [q, setQ] = useState('all');
  useEffect(() => { let live = true; loadCatalog().then((l) => live && setMaps(l)); return () => { live = false; }; }, []);
  if (!maps) return null;
  const cur = L().map || 'wwz02', en = /^en/.test(document.documentElement.lang || '');
  const nums = [...new Set(maps.map((m) => m.mapNo).filter(Boolean))].sort((a, b) => a - b);
  const shown = maps.filter((m) => q === 'all' || m.mapNo === +q);
  return (
    <Section id="sc-maps" title={t('sc.map.title')} icon="image">
      <div class="hint">{t('sc.map.hint')}</div>
      {nums.length > 1 && <div class="sc-row wrap"><Chip on={q === 'all'} onClick={() => setQ('all')}>{t('sc.map.all')}</Chip>{nums.map((n) => <Chip key={n} on={q === String(n)} onClick={() => setQ(String(n))}>{t('sc.map.number', { n })}</Chip>)}</div>}
      <div class="sc-maps" role="listbox" aria-label={t('sc.map.title')}>
        {shown.map((m) => (
          <button key={m.id} type="button" role="option" aria-selected={m.id === cur} class={`sc-map ${m.id === cur ? 'on' : ''}`} data-sc-map={m.id}
            title={[(en && m.nameEn) || m.name, m.source && m.source.path, m.bytes && m.bytes.ad ? `${(m.bytes.ad / 1e6).toFixed(2)} MB` : ''].filter(Boolean).join('\n')}
            onClick={() => m.id !== cur && applyMap(m)}>
            <MapThumb m={m} /><span>{(en && m.nameEn) || m.name || m.id}</span>
          </button>))}
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------------------------------------ weapons + zombies (Player tab)
const WFIELDS = [
  { k: 'damage', min: 1, max: 5000, step: 5, precision: 0 },
  { k: 'mag', min: 1, max: 999, step: 1, precision: 0 },
  { k: 'fireRate', min: 0.02, max: 2, step: 0.01, precision: 2, unit: 's' },
  { k: 'reloadTime', min: 0.1, max: 10, step: 0.1, precision: 1, unit: 's' },
];
function usedWeapons(doc) {
  const m = doc.mechanics || {}, out = [(doc.player && doc.player.weapon) || 'w50'];
  if (m.softLose && m.softLose.enabled && m.softLose.gift) out.push(m.softLose.gift);
  if (m.roundGift && m.roundGift.enabled && m.roundGift.weapon) out.push(m.roundGift.weapon);
  if ((doc.rounds || []).some((r) => (r.rewards || []).some((w) => !w.off && w.reward === 'Powerup_Lazer'))) out.push('w87');
  return [...new Set(out)];
}
function WeaponStats() {
  const doc = L(), used = usedWeapons(doc);
  const [id, setId] = useState(used[0]);
  const wid = WEAPON_IDS.includes(id) ? id : used[0];
  const over = (doc.weapons && doc.weapons[wid]) || {}, base = weaponOf(wid), cur = weaponOf(wid, over);
  const setOver = (patch, label) => {
    const o = { ...over, ...patch };
    for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === base[k]) delete o[k];
    const all = { ...(doc.weapons || {}) };
    if (Object.keys(o).length) all[wid] = o; else delete all[wid];
    P('weapons', Object.keys(all).length ? all : undefined, label);
  };
  const dps = cur.damage / cur.fireRate, nurse = zombieType('bot_zombie_nor_nurse', doc.zombieStats).health;
  return (
    <Section id="sc-weapons" class="sc-sec-weapons" title={t('sc.w.title')} icon="target" actions={Object.keys(over).length ? <Button size="sm" onClick={() => setOver(Object.fromEntries(Object.keys(over).map((k) => [k, undefined])), t('sc.w.reset'))}>{t('sc.w.reset')}</Button> : null}>
      <div class="sc-row wrap">{WEAPON_IDS.map((w) => <Chip key={w} on={w === wid} onClick={() => setId(w)} data-sc-weapon={w}>{WEAPON_NAMES[w]}{used.includes(w) ? ' •' : ''}{doc.weapons && doc.weapons[w] ? ' ✎' : ''}</Chip>)}</div>
      <div class="sc-grid2">
        {WFIELDS.map((f) => (
          <Field key={f.k} stack label={<>{t(`sc.w.${f.k}`)}{over[f.k] !== undefined && <span class="sc-changed" title={t('sc.w.orig', { v: base[f.k] })}> ●</span>}</>} tip={t(`sc.w.${f.k}.tip`)}>
            <NumberField value={cur[f.k]} min={f.min} max={f.max} step={f.step} precision={f.precision} unit={f.unit} disabled={f.k === 'mag' && cur.infinite} onChange={(v) => setOver({ [f.k]: v }, `${wid} ${f.k}`)} />
          </Field>))}
      </div>
      <Check value={cur.infinite} label={t('sc.w.infinite')} onChange={(v) => setOver({ infinite: v === base.infinite ? undefined : v }, `${wid} infinite`)} />
      <Field label={<>{t('sc.pl.reserve')}{over.reserve !== undefined && <span class="sc-changed" title={t('sc.w.orig', { v: base.reserve == null ? '∞' : base.reserve })}> ●</span>}</>} tip={t('sc.pl.reserve.tip')}>
        <div class="sc-row"><Check value={cur.reserve == null} label={t('sc.pl.reserve.inf')} onChange={(x) => setOver({ reserve: x ? null : (base.reserve ?? 300) }, `${wid} reserve`)} data-sc="reserve-inf" />
          {cur.reserve != null && <NumberField value={cur.reserve} min={0} max={9999} step={10} onChange={(x) => setOver({ reserve: x }, `${wid} reserve`)} />}</div>
      </Field>
      <div class="sc-sum" data-sc="weaponStats">{t('sc.w.stats', { dps: Math.round(dps), shots: Math.ceil(nurse / cur.damage), mag: cur.infinite ? '∞' : cur.mag, magT: cur.infinite ? '∞' : (cur.mag * cur.fireRate).toFixed(1) })}</div>
    </Section>
  );
}

const ZFIELDS = [
  { k: 'health', min: 1, max: 100000, step: 10, precision: 0 },
  { k: 'damage', min: 1, max: 1000, step: 1, precision: 0 },
  { k: 'moveSpeed', min: 0.1, max: 20, step: 0.1, precision: 1, unit: 'm/s' },
  { k: 'timeReload', min: 0.1, max: 20, step: 0.1, precision: 1, unit: 's' },
];
/** zombie kinds the scenario spawns (rounds, not switched off), first the ones in use, then the other kinds the studio has a model for */
function usedZombies(doc) {
  const out = [];
  for (const r of doc.rounds || []) for (const b of r.bots || []) if (!b.off && !out.includes(b.zombie)) out.push(b.zombie);
  return out;
}
/** numbers of one zombie kind, same pattern as the weapon numbers: stored in doc.zombieStats[kind], only what differs from the PLA value */
function ZombieStats() {
  const doc = L(), used = usedZombies(doc), all = ZOMBIE_IDS, list = [...used, ...all.filter((z) => !used.includes(z))];
  const [id, setId] = useState(list[0]);
  const zid = list.includes(id) ? id : list[0];
  const stats = doc.zombieStats || {}, over = stats[zid] || {}, base = zombieType(zid), cur = zombieType(zid, stats);
  const setOver = (patch, label) => {
    const o = { ...over, ...patch };
    for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === base[k]) delete o[k];
    const next = { ...stats };
    if (Object.keys(o).length) next[zid] = o; else delete next[zid];
    P('zombieStats', Object.keys(next).length ? next : undefined, label);
  };
  const wid = (doc.player && doc.player.weapon) || 'w50', dmg = weaponOf(wid, (doc.weapons || {})[wid]).damage;
  const name = (z) => zombieName(z);
  const total = (doc.rounds || []).reduce((n, r) => n + (r.bots || []).filter((b) => !b.off && b.zombie === zid).reduce((m, b) => m + (b.quantity | 0), 0), 0);
  return (
    <Section id="sc-zombies" class="sc-sec-zombies" title={t('sc.z.title')} icon="skull" actions={Object.keys(over).length ? <Button size="sm" onClick={() => setOver(Object.fromEntries(Object.keys(over).map((k) => [k, undefined])), t('sc.z.reset'))}>{t('sc.z.reset')}</Button> : null}>
      <div class="sc-row wrap">{list.map((z) => <Chip key={z} on={z === zid} onClick={() => setId(z)} data-sc-zombie={z}>{name(z)}{used.includes(z) ? ' •' : ''}{stats[z] ? ' ✎' : ''}</Chip>)}</div>
      <div class="hint">{t('sc.z.hint')}</div>
      <div class="sc-grid2">
        {ZFIELDS.map((f) => (
          <Field key={f.k} stack label={<>{t(`sc.z.${f.k}`)}{over[f.k] !== undefined && <span class="sc-changed" title={t('sc.w.orig', { v: base[f.k] })}> ●</span>}</>} tip={t(`sc.z.${f.k}.tip`)}>
            <NumberField value={cur[f.k]} min={f.min} max={f.max} step={f.step} precision={f.precision} unit={f.unit} onChange={(v) => setOver({ [f.k]: v }, `${zid} ${f.k}`)} />
          </Field>))}
      </div>
      <div class="sc-sum" data-sc="zombieStats">{t('sc.z.stats', { shots: Math.ceil(cur.health / dmg), weapon: WEAPON_NAMES[wid] || wid, n: total, hp: Math.round(cur.health * total) })}</div>
    </Section>
  );
}
