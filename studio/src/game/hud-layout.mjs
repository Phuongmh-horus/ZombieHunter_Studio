// Wide-screen HUD layout shared by the HUD document (hud.mjs) and the fire-button hit test (sim/sim.mjs inFireZone): both must agree where the button is.
/** unit multiplier of the `hud` screen on landscape / square frames (doc.screenScale.hud) */
export const HUD_SCALE = { landscape: 1.5, square: 1.5 };
/** gap (design px) between a control and the screen edge once it is anchored to the edge on those frames */
export const HUD_EDGE = 40;
/** same rule as shared/ui/runtime.js aspectClass, from width / height */
export const hudAspect = (aspect) => (aspect <= 1 / 1.1 ? 'portrait' : aspect > 1.1 ? 'landscape' : 'square');
