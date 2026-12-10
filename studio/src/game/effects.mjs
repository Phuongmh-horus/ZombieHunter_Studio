// Presentation overrides are stored in the scenario. Missing fields retain the Unity-derived setup.
export const PARTICLE_LIFETIME = {
  BloodEffectZom: 1.2,
  MetalImpact: 0.5,
  ConcreteImpact: 1,
  BomberExplotion_1: 0.7,
  BomberExplotion_2: 0.65,
  ExplosionOgreOptimize: 1.1,
  Oxygen_tanks_02: 1.8,
  BigExplosion_Rocket: 0.5,
};

const PARTICLE_SCALE = { BomberExplotion_1: 0.24, BomberExplotion_2: 0.20, ExplosionOgreOptimize: 0.68, BloodExplotionHead: 0.65, BloodEffectZom: 0.8, Oxygen_tanks_02: 0.72 };

export function effectValue(value, fallback, min, max) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

export function particleSettings(overrides, id) {
  const base = overrides?.particles?.[id];
  return {
    enabled: base?.enabled !== false,
    scale: effectValue(base?.scale, PARTICLE_SCALE[id] ?? 1, 0.1, 4),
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

/** task4: the outline of living zombies (effects.screen.zombieOutline): on by default; colour = WWZ Fresnel.shader _Color (red), width x1 = about 3 px(reduce x0.5= about 1.5 px), opacity 1 */
export function zombieOutlineSettings(effects) {
  const base = effects?.screen?.zombieOutline;
  const color = typeof base?.color === 'string' && /^#[\da-f]{6}$/i.test(base.color) ? base.color : '#fd171e';
  return { enabled: base?.enabled !== false, color, width: effectValue(base?.width, 0.5, 0.2, 4), opacity: effectValue(base?.opacity, 1, 0.1, 1) };
}
