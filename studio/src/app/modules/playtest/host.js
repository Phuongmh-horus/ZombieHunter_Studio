// PlayableHost: the REAL ad runtime (PlayableGame -> adapter.createPlayable, the code of the export) inside a container of the studio, on a COPY of the current
// level and the export settings (exportSettingsFor = what the exporter ships, then the items of the slot `playtest.settings`). The popup and the tab share it:
// build / destroy, mute, bot, slow motion, a debounced rebuild on edits, the event log, the stats of adapter.playtestStats and the preview tracker.
import { autoUpdate } from './auto-update.js';
import { editor } from '../../core/editor.js';
import { registry } from '../../core/registry.js';
import { t } from '../../core/i18n.js';
import { PlayableGame } from '../../../playable/game-hook.js';
import { exportSettingsFor } from '../../../export/presets.js';
import { bankForPlaytest } from '../../../shared/modelopt/index.js';
import { playtestTracker } from '../publish/ptTracking.js';

export const FRAMES = [['9:16', 9 / 16, 'phone', 'pt.frame.phone'], ['9:19.5', 9 / 19.5, 'phone', 'pt.frame.tall'], ['3:4', 3 / 4, 'tablet', 'pt.frame.tablet'], ['16:9', 16 / 9, 'phoneLand', 'pt.frame.land']];
export const TAB_FRAMES = [...FRAMES, ['4:3', 4 / 3, 'tablet', 'pt.frame.tabletLand'], ['free', 0, 'frame', 'pt.frame.free']];
export const SPEEDS = [0.25, 0.5, 1, 2, 4];
export const REBUILD_MS = 700;
const LOG_KEEP = 300, BOT = { interval: 0.7 };
const clone = (o) => JSON.parse(JSON.stringify(o));
const TRACK = { ready: 'loaded', start: 'start', 'first-interaction': 'interaction', cta: 'cta', restart: 'retry' };   // the entry's event names -> ptTracking functions

/** what the ad is exported with, then the slot `playtest.settings` ({ settings(s, ctx) -> s | void }, ctx = { kind: 'popup' | 'tab', camId }) */
export function playtestSettings(kind, camId) {
  let s = exportSettingsFor({ adapter: editor.adapter, compiled: editor.compiled, settings: editor.settings });
  for (const it of registry.slotItems('playtest.settings', { kind, camId })) {
    try { const r = it.settings(s, { kind, camId }); if (r && typeof r === 'object') s = r; } catch (e) { console.error(`playtest.settings '${it.id}'`, e); }
  }
  return s;
}

/** the PlayTest tabs that run a game, by instance id (the copies draw the game of `playtest` through viewer.js) */
export const hosts = new Map();

export class PlayableHost {
  /** @param o { kind: 'popup'|'tab', camId? (a video editor camera id, default 'c1'), muted?, track? (send ad.tracking.preview events), onChange(state) } */
  constructor({ kind, inst = 'playtest', muted = false, track = false, camId = 'c1', onChange }) {
    this.kind = kind; this.inst = inst; this.camId = camId; this.muted = muted; this.track = track; this.onChange = onChange || (() => {});
    this.box = null; this.game = null; this.tracker = null; this.bot = false; this.speed = 1; this.seq = 0; this.timer = 0; this.previewTimer = 0; this.t0 = 0;
    this.state = { loading: true, info: null, error: '', log: [] };
  }
  patch(p) { this.state = { ...this.state, ...p }; this.onChange(this.state); }

  /** an event of the run, in the vocabulary of window.__playable.events (ready, start, first-interaction, end, end-card, cta, restart); t = ms since the build */
  note(type, data) {
    const e = { t: Math.round(performance.now() - this.t0), type, ...data };
    const trk = this.tracker, fn = trk && (type === 'end' ? 'end' : TRACK[type]);
    if (fn && trk[fn]) trk[fn](type === 'end' ? !!e.win : undefined);
    let info = this.state.info;
    if (type === 'end') info = { key: e.win ? 'pt.won' : 'pt.lost' };
    else if (type === 'cta') info = { key: 'pt.cta', params: { src: e.source } };
    else if (type === 'restart') info = null;
    this.patch({ log: [...this.state.log, e].slice(-LOG_KEEP), info });
  }

  /** attach to its container and run */
  mount(box) {
    this.box = box;
    if (this.kind === 'tab') hosts.set(this.inst, this);
    if (this.track) { const A = editor.adapter; this.tracker = playtestTracker(editor.ad, (A.levelId && editor.level ? A.levelId(editor.level) : '') || editor.levelName); }
    return this.build();
  }

  async build() {
    const my = ++this.seq, box = this.box, A = editor.adapter;
    this.disposeGame();
    if (!box || !editor.level) return;
    box.replaceChildren();
    this.t0 = performance.now();
    this.patch({ loading: true, info: null, error: '', log: [] });
    const note = (...a) => { if (my === this.seq) this.note(...a); };
    let touched = false, g = null;
    const preview = this.kind === 'preview';
    const settings = playtestSettings(preview ? 'tab' : this.kind, this.camId);
    if (preview) { settings.autoStart = false; settings.scenePreview = true; settings.quality = { ...settings.quality, antialias: false, maxPixelRatio: 1 }; }
    try {
      g = new PlayableGame({
        container: box, bank: bankForPlaytest(A, editor.assets.bank, editor.settings), level: clone(editor.level), settings,
        hooks: {
          onReady: () => note('ready'), onStart: () => note('start'), onEnd: (win, kind) => note('end', kind === 'time' ? { win, kind } : { win }), onEndCard: (win) => note('end-card', { win }),
          onInteraction: () => { if (!touched) { touched = true; note('first-interaction'); } }, onCTA: (source) => note('cta', { source: source || 'button' }), onRestart: () => note('restart'),
        },
      });
      const adv = g.advance;
      g.advance = (dt, draw) => adv.call(g, dt * this.speed, draw);   // slow motion: the host loop calls this.advance
      await g.init();
      if (my !== this.seq) { this.disposeRuntime(g); return; }
      this.game = g;
      g.resize();
      if (preview) {
        g.advance(0.125, true);
        // Converted models can finish loading after init. Draw their ready frame without stepping the simulation.
        this.previewTimer = setInterval(() => g.advance(0.125, true), 125);
      } else g.start();
      this.setMuted(this.muted); if (this.bot) this.setBot(true);
      this.patch({ loading: false });
    } catch (e) {
      console.error('playtest failed', e);
      if (g && g !== this.game) { try { this.disposeRuntime(g); } catch (x) { /* half built */ } }
      if (my === this.seq) this.patch({ error: String((e && e.message) || e), loading: false });
    }
  }
  /** rebuild after `ms` of quiet (every call restarts the wait) */
  rebuildSoon(ms = REBUILD_MS) { clearTimeout(this.timer); this.timer = setTimeout(() => { this.timer = 0; this.build(); }, ms); }

  /** rebuild on level / settings / asset edits; an edit of a path in adapter.liveSettingPaths goes to game.setLiveSettings(settings) first, and only a `false` answer (or no hook) rebuilds */
  watch() {
    let dirty = false;
    const refresh = (changed) => {
      if (!autoUpdate()) { dirty = true; return; }                      // changed = the settings paths that moved, or null (unknown: rebuild)
      const g = this.game, live = editor.adapter.liveSettingPaths;
      if (!(g && typeof g.setLiveSettings === 'function' && changed && changed.length && Array.isArray(live) && changed.every((q) => live.some((p) => String(q).startsWith(p))))) return this.rebuildSoon();
      let ok = false;
      try { ok = g.setLiveSettings(playtestSettings(this.kind, this.camId)) === true; } catch (x) { console.error('setLiveSettings', x); }
      if (!ok) this.rebuildSoon(150);
    };
    const onSettings = (e) => refresh(e && !e.full ? [String(e.path || '')] : null);
    // topic 'playtest.refresh' { paths? }: something a `playtest.settings` slot item reads changed (the video editor's camera): same rules as a settings edit of those paths
    const offs = [editor.on('level', () => refresh(null)), editor.on('settings', onSettings), editor.on('assetfx', () => refresh(null)), editor.on('playtest.refresh', (e) => refresh(e && e.paths))];
    offs.push(editor.on('playtest.autoUpdate', ({ enabled }) => {
      if (!enabled) { if (this.timer) dirty = true; clearTimeout(this.timer); this.timer = 0; }
      else if (dirty) { dirty = false; this.rebuildSoon(0); }
    }));
    return () => offs.forEach((f) => { if (typeof f === 'function') f(); });
  }

  setMuted(m) {
    this.muted = m;
    const g = this.game;
    if (g) { try { if (g.audio && g.audio.setMuted) g.audio.setMuted(m); if (g.ui && g.ui.setMuted) g.ui.setMuted(m); } catch (e) { /* the game decides */ } }
  }
  /** sims read what they know of the params; `begin()` starts the run without a tap */
  setBot(on) { this.bot = on; const g = this.game; if (g) { g.setBot(on ? BOT : null); if (on) g.begin(); } }
  setSpeed(v) { this.speed = v; }
  restart() { this.build(); }
  resize() { const g = this.game; if (g) requestAnimationFrame(() => g.resize()); }

  /** [{ icon, label, value }]: the time of play, then adapter.playtestStats(snapshot, game); null while there is no sim */
  stats() {
    const g = this.game, s = g && g.sim && g.sim.snapshot && g.sim.snapshot();
    if (!s) return null;
    const items = [{ icon: 'clock', label: t('pt.time'), value: `${Number(g.playT || s.time || 0).toFixed(1)} s` }], A = editor.adapter;
    if (A.playtestStats) {
      try { const more = A.playtestStats(s, g); if (Array.isArray(more)) items.push(...more.map((item) => item.labelKey ? { ...item, label: t(item.labelKey) } : item)); } catch (e) { console.error('playtestStats', e); }
    }
    return items;
  }

  disposeRuntime(game) {
    try { game.dispose(); }
    finally { if (this.kind === 'preview') game.gl?.forceContextLoss?.(); }
  }

  disposeGame() { clearInterval(this.previewTimer); if (this.game) { try { this.disposeRuntime(this.game); } catch (e) { /* already gone */ } this.game = null; } }
  destroy() {
    this.seq++; clearTimeout(this.timer);
    if (hosts.get(this.inst) === this) hosts.delete(this.inst);
    if (this.tracker && this.tracker.close) this.tracker.close();
    this.disposeGame();
  }
}
