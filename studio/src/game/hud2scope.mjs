// Scope of the playable-2 HUD (the keys its elements read: hud2.mjs generates the elements, the scenario document carries them as `hudDoc`). Every key is false / empty for a scenario that is not P2.
const MEDALS = 5;

/** scope keys of the P2 elements (merged into hudScope; every key is false / empty when the scenario is not a P2 one) */
export function p2Scope(snap, dir, C, on) {
  const out = { hudP2: on };
  for (let i = 0; i < MEDALS; i++) { out[`medalHas${i}`] = false; out[`medalCnt${i}`] = ''; }
  if (!on) return out;
  const live = snap.phase !== 'end', frozen = snap.frozen || null, medals = snap.medals || [];
  const arOn = !!(C && C.mech.activeReload.enabled), reloading = !!snap.reloading && !snap.infinite;
  for (let i = 0; i < MEDALS; i++) { out[`medalHas${i}`] = (medals[i] || 0) > 0; out[`medalCnt${i}`] = String(medals[i] || 0); }
  return Object.assign(out, {
    killPct: snap.totalAll ? Math.min(1, snap.killsAll / snap.totalAll) : 0, killText: `${snap.killsAll} / ${snap.totalAll}`,
    ammoP2: `${snap.ammo} | ${snap.reserve ?? '∞'}`, reloadingP2: live && reloading, arOn: live && arOn && reloading && !frozen, perfectFrac: snap.perfectFrac ?? 0.25, reloadFrac: snap.reloadFrac || 0,
    reloadLeft: ((1 - (snap.reloadFrac || 0)) * (snap.reloadDuration || 0)).toFixed(1),
    tutHold: live && !!(dir && dir.tut === 'hold') && !frozen, tutReload: live && frozen === 'reload', tutFastReload: live && reloading && !!snap.tutorialReload && !frozen, tutRocketFz: live && frozen === 'rocket', dimOn: live && (!!frozen || (reloading && !!snap.tutorialReload)),
    cutscene: !!snap.cutscene, missileOnP2: live && !!snap.missileUnlocked && !snap.missileMore && !!(C && C.mech.missileSupport.enabled), missileMoreP2: live && !!snap.missileMore,
    ctaP2: true,
  });
}
