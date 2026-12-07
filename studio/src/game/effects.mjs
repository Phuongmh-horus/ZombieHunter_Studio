// Presentation overrides are stored in the scenario. Missing fields retain the Unity-derived setup.
export const PARTICLE_LIFETIME = {
  BloodEffectZom: 1.2,
  MetalImpact: 0.5,
  ConcreteImpact: 1,
  BomberExplotion_1: 2,
  Oxygen_tanks_02: 5,
  BigExplosion_Rocket: 0.5,
};

export function effectValue(value, fallback, min, max) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

export function particleSettings(overrides, id) {
  const base = overrides?.particles?.[id];
  return {
    enabled: base?.enabled !== false,
    scale: effectValue(base?.scale, 1, 0.1, 4),
    lifetime: effectValue(base?.lifetime, PARTICLE_LIFETIME[id] ?? Infinity, 0.05, 30),
  };
}

export function lowHealthActive(snap, compiled, soundEnabled = false) {
  const settings = compiled?.presentation?.effects?.screen?.lowHp;
  if (!settings && !soundEnabled) return !!snap.lowHp;
  const mechanic = compiled?.mech?.lowHp;
  return !!(soundEnabled || (settings?.enabled ?? mechanic?.enabled)) && snap.hpPct > 0
    && snap.hpPct * 100 <= effectValue(settings?.threshold, mechanic?.pct ?? 30, 1, 100);
}
