// REFERENCE (not runnable alone): how the ad runtime of StudioCore (src/playable/host.js, GenericPlayable) drives the UI document.
// Port these hooks into the project's own playable host / game loop. `createUi` and `resolveUiDoc` come from scripts/ (copied to src/shared/ui/).
import { resolveUiDoc } from '../shared/ui/doc.mjs';
import { createUi } from '../shared/ui/runtime.js';

export const UiHostMixin = {
  // init(): after the scene / sim exist and the built-in HUD is built
  async buildDocUi() {
    const doc = resolveUiDoc(this.adapter, this.settings);       // null when the game declares no `ui`: keep the old UI, do nothing
    if (!doc) return;
    for (const s of ['.pl-tap', '.pl-ctaw']) this.ui.querySelector(s).classList.add('pl-hide');   // hide (do not delete) the hard-coded widgets: tests / networks may query them
    this.docUi = createUi({ container: this.container, doc, bank: this.bank, onAction: (action, el, screen) => this.uiAction(action, el, screen) });
    await this.docUi.ready;
    this.docUi.update(1, this.uiScope());
    this.docUi.show('hud'); this.docUi.show('start');
  },
  uiAction(action, el, screen) {
    if (this.hooks.onInteraction) this.hooks.onInteraction();
    if (action === 'cta') this.cta(screen === 'win' || screen === 'lose' ? 'endcard' : 'button');   // user taps only: never an automatic CTA source
    else if (action === 'retry') this.restart();
    else if (this.sim && this.sim.input) this.sim.input({ type: 'ui', action, id: el.id });
  },
  uiScope() {
    const A = this.adapter.ui, snap = this.sim && this.sim.snapshot ? this.sim.snapshot() : null;
    let hud = {};
    try { hud = (A && A.hud && A.hud(snap, this)) || {}; } catch (e) { hud = {}; }
    const max = this.settings.maxRetries || 0;
    return { texts: this.texts, time: this.playT, phase: this.phase, attempt: this.attempt, canRetry: !max || (this.losses || 0) < max, ...hud };
  },
  // background image behind a transparent canvas: WebGLRenderer({ alpha: !!settings.backgroundImage }), setClearColor(color, bgImage ? 0 : 1), then
  async background(src) {
    let url = src;
    if (!/^(data:|blob:|https?:)/.test(src)) { try { url = await this.bank.url(src); } catch { url = ''; } }
    const hex = '#' + ((this.settings.background ?? 0x101820) >>> 0).toString(16).padStart(6, '0').slice(-6);
    this.container.style.background = url ? `${hex} url(${url}) center / cover no-repeat` : hex;
  },
};
// Call sites in the host:
//   begin():     if (this.docUi) this.docUi.hide('start');
//   each frame:  after the GL render  -> if (this.docUi) this.docUi.update(dt, this.uiScope());
//   end card:    if (this.docUi && doc.screens[win ? 'win' : 'lose'].length) { this.docUi.update(1, this.uiScope()); this.docUi.show(win ? 'win' : 'lose'); hooks.onEndCard(win); return; }
//   restart():   if (this.docUi) { this.docUi.hide('win'); this.docUi.hide('lose'); }
//   resize():    if (this.docUi) this.docUi.layout();
//   dispose():   if (this.docUi) this.docUi.destroy();
// Export: pack docAssetPaths(resolveUiDoc(adapter, settings)) + settings.backgroundImage (bank path) with the level's files; keep settings.uiDoc in the ad config.
