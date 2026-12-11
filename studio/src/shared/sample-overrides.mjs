// Saved sample content (data/sample-overrides/<id>.json) laid over a shipped sample (data/levels/<id>.json). One function for the studio (scenario/presets.js
// withSampleOverride) and the command line exporter (build/export-cli.mjs), so a batch export measures the same scenario the studio opens.
export const SCENARIO_KEYS = ['map', 'weapons', 'rewardStats', 'zombieStats', 'lighting', 'player', 'rounds', 'mechanics', 'tutorial', 'fx', 'effects', 'objective', 'camera', 'endcard', 'layout', 'weaponView', 'hud', 'hudDoc', 'targetRing', 'cleanHud'];

/** the sample with the scenario keys of `content` replacing its own (identity keys such as StageId / DraftName stay the sample's); no content = the document untouched */
export function applySampleContent(doc, content, replaceKeys = SCENARIO_KEYS) {
  if (!doc || !content) return doc;
  const out = { ...doc };
  for (const k of replaceKeys) delete out[k];
  for (const k of SCENARIO_KEYS) if (k in content) out[k] = structuredClone(content[k]);
  return out;
}
