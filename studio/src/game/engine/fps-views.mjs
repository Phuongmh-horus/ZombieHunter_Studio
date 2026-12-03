// Default on-screen pose of the first-person weapon packs (the `view` of data/unity/models/play_*.json), kept here so the studio's Player camera inspector can
// show it without loading the model. tools/tests/zh_playable_test.mjs checks both copies agree. Override per scenario: level.weaponView[id] = { pos, eulerDeg, scale }.
export const FPS_VIEW_DEFAULT = {
  play_carbine: { pos: [0.02, -0.14, 0.38], eulerDeg: [-6, -4, 0], scale: 0.507 },
  play_lmg: { pos: [0.02, -0.14, 0.45], eulerDeg: [-6, -4, 0], scale: 0.507 },
  play_minigun: { pos: [0.02, -0.13, 0.42], eulerDeg: [-6, -4, 0], scale: 0.507 },
};
