// Ad background settings (pure, no DOM): settings.background (RGB int), settings.backgroundImage (bank path | data URL) and the editor's settings.backgroundMode.
//   default  the game's own background (the host's colour 0x101820 unless the game's defaultSettings say otherwise)
//   image    settings.backgroundImage over settings.background
//   color    settings.background only
// The generic host (playable/host.js) only knows the two keys; exportSettingsFor (src/export/presets.js) resolves the mode before an export, so the ad runtime does not change.
export const BG_MODES = Object.freeze(['default', 'image', 'color']);
export const DEFAULT_BG = 0x101820;
export const isBgMode = (m) => BG_MODES.includes(m);

/** the background a settings object stands for: { mode, color (RGB int), image ('' = none), explicit (true when backgroundMode is set) } */
export function backgroundOf(settings) {
  const s = settings || {};
  const image = typeof s.backgroundImage === 'string' ? s.backgroundImage : '';
  const hasColor = Number.isInteger(s.background);
  const explicit = isBgMode(s.backgroundMode);
  const mode = explicit ? s.backgroundMode : image ? 'image' : hasColor ? 'color' : 'default';   // older projects have no mode: the keys they carry decide
  return { mode, color: hasColor ? s.background : DEFAULT_BG, image, explicit };
}
