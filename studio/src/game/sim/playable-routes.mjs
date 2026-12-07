// WWZ routes were authored for full encounters. Use a shorter approach and a small,
// visible selection for playable waves while retaining the map's terrain and attack stops.
const LABELS = {
  zombieNorsuit: 'Zombie mặc vest', zombieNornurse: 'Zombie y tá', zombieNornursemix: 'Nhóm y tá',
  zombieNorwormanmixClim: 'Zombie leo', zombieNorCrawl: 'Zombie bò', ZombieSuicide: 'Chó / zombie tự nổ',
  BossChainsaw: 'Big Hand', BossOgre: 'Ogre', eat: 'Zombie đang ăn', dogJump: 'Chó nhảy',
  bomber: 'Bomber', sewer: 'Zombie từ cống',
};
export const routeTypeName = (type) => LABELS[type] || type;

export function routeLane(point, geo) {
  const yaw = geo.forwardYaw * Math.PI / 180;
  const x = (point[0] - geo.eye[0]) * Math.cos(yaw) - (point[2] - geo.eye[2]) * Math.sin(yaw);
  return x < -4 ? 'left' : x > 4 ? 'right' : 'center';
}

function fitApproach(route, meters) {
  // A climb, jump or pit arrival depends on the route's spawn and transition points.
  if (route.spawn === 'roof' || route.spawn === 'pit' || route.kinds?.includes('jump')) return route;
  const { points, kinds } = route;
  let remaining = meters;
  for (let i = points.length - 1; i > 0; i--) {
    const a = points[i - 1], b = points[i];
    const length = Math.hypot(...a.map((v, k) => b[k] - v));
    if (length <= remaining) { remaining -= length; continue; }
    const start = b.map((v, k) => v + (a[k] - v) * remaining / length);
    const tail = points.slice(i);
    const legs = kinds?.slice(i - 1);
    if (tail.length === 1 && points.length > 2) {
      tail.unshift(start.map((v, k) => (v + b[k]) / 2));
      if (legs) legs.unshift(legs[0]);
    }
    return { ...route, points: [start, ...tail], kinds: legs };
  }
  return route;
}

export function playablePaths(geo, bots, layout) {
  const groups = new Map();
  for (const bot of bots) {
    if (bot.quantity <= 0) continue;
    const list = groups.get(bot.botType) || [];
    list.push(bot);
    groups.set(bot.botType, list);
  }
  const paths = { ...geo.paths };
  for (const [type, uses] of groups) {
    const overrides = new Set((layout?.routesAdd?.[type] || []).map((entry) => entry.from));
    for (const overridesByKey of [layout?.spawns, layout?.routePoints, layout?.routeKinds]) {
      for (const key of Object.keys(overridesByKey || {})) if (key.startsWith(type + ':')) overrides.add(+key.split(':')[1]);
    }
    const removed = new Set(layout?.routesOff || []);
    const maxApproach = type === 'BossOgre' ? 28 : 19;
    const candidates = (paths[type] || []).map((base, src) => {
      const route = { ...fitApproach(base, maxApproach), src, playable: true };
      const point = route.points[0], [x, , z] = point.map((v, k) => v - geo.eye[k]);
      const yaw = Math.atan2(x, z) * 180 / Math.PI - geo.forwardYaw;
      const score = Math.abs(((yaw + 540) % 360) - 180);
      return { route, score, lane: routeLane(point, geo) };
    });
    if (!candidates.length) continue;
    const ranked = [...candidates].sort((a, b) => a.score - b.score);
    const keep = new Set(overrides);
    if (candidates[0].route.kinds?.includes('jump')) keep.add(0);
    for (const lane of new Set(uses.map((bot) => bot.lane))) {
      const matching = lane ? ranked.filter((item) => item.lane === lane) : ranked;
      const pool = matching.length ? matching : ranked;
      for (const { route } of pool.slice(0, 4)) keep.add(route.src);
    }
    const selected = candidates.filter(({ route }) => keep.has(route.src));
    if (selected.every(({ route }) => removed.has(`${type}:${route.src}`))) {
      const replacement = ranked.find(({ route }) => !removed.has(`${type}:${route.src}`));
      if (replacement) selected.push(replacement);
    }
    paths[type] = selected.map(({ route }) => route);
  }
  return paths;
}
