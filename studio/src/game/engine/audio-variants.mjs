// One clip can ship under several tier-specific paths. Use its production path as the preference key.
export function audioVariants(catalog) {
  const keys = new Map();
  for (const { tiers } of catalog?.clips || []) {
    const base = tiers.production?.file;
    if (!base) continue;
    for (const { file } of Object.values(tiers)) keys.set('unity/' + file, 'unity/' + base);
  }
  return keys;
}
