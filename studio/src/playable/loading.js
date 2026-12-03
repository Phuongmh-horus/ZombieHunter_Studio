// Loading page of an exported ad (UI editor page "Loading", screen `loading` of the studio-ui/1 document). It is drawn over the CSS boot element (#pl-boot) with the same
// DOM runtime as every other screen, BEFORE the asset pack is unzipped, so it can only use what the config itself carries: colours, text, animations and images that were
// imported into the document (data URLs). Images that are bank paths are not readable yet and are simply not drawn. No `loading` elements (the default of a game that has none)
// = nothing is mounted and the boot element looks exactly as before. The mounted UI goes away with #pl-boot when the first frame is on screen.
import { getGameAdapter } from '../shared/game-adapter.mjs';
import { resolveUiDoc } from '../shared/ui/doc.mjs';
import { createUi } from '../shared/ui/runtime.js';

const TEXTS = { cta: 'INSTALL', win: 'YOU WIN', lose: 'TRY AGAIN', retry: 'RETRY', tap: 'TAP TO PLAY', timeUp: "TIME'S UP!", loading: 'LOADING...' };

/** the loading screen of the resolved document (settings.uiDoc over the game's default), or null when it has no elements */
export function loadingScreenOf(adapter, settings) {
  const doc = adapter ? resolveUiDoc(adapter, settings) : null;
  const list = doc && doc.screens && doc.screens.loading;
  return Array.isArray(list) && list.length ? { ...doc, screens: { loading: list } } : null;
}

/** mount the loading page into `boot`; returns { ui, destroy } or null (nothing to show / a failure: the CSS spinner stays) */
export function mountLoading({ boot, settings, win = window }) {
  try {
    const doc = loadingScreenOf(getGameAdapter(), settings);
    if (!doc || !boot) return null;
    const ui = createUi({ container: boot, doc, bank: null });
    const scope = { texts: { ...TEXTS, ...((settings && settings.ui && settings.ui.texts) || {}) }, phase: 'loading', time: 0 };
    const relayout = () => { try { ui.layout(); } catch (e) { /* the page keeps its last layout */ } };
    ui.ready.then(() => { ui.show('loading'); ui.update(1, scope); relayout(); }).catch(() => {});
    win.addEventListener('resize', relayout);
    const spinner = boot.querySelector(':scope>i'); if (spinner) spinner.style.display = 'none';   // the page replaces the CSS spinner
    return { ui, destroy() { win.removeEventListener('resize', relayout); try { ui.destroy(); } catch (e) { /* gone with the boot element */ } } };
  } catch (e) { return null; }
}
