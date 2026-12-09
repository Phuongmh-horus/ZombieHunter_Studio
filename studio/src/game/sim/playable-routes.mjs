import { insideOccluder } from './p2.mjs';

const LABELS = {
  zombieNorsuit: 'Zombie mặc vest', zombieNornurse: 'Zombie y tá', zombieNornursemix: 'Nhóm y tá',
  zombieNorwormanmixClim: 'Zombie leo', ZombieSuicide: 'Chó / zombie tự nổ',
  BossChainsaw: 'Big Hand', BossOgre: 'Ogre', eat: 'Zombie đang ăn', dogJump: 'Chó nhảy',
  bomber: 'Bomber', fall: 'Zombie rơi từ tầng trên',
};
const EN_LABELS = {
  zombieNorsuit: 'Zombie in a suit', zombieNornurse: 'Nurse zombie', zombieNornursemix: 'Nurse group',
  zombieNorwormanmixClim: 'Climbing zombie', ZombieSuicide: 'Exploding dog / zombie',
  BossChainsaw: 'Big Hand', BossOgre: 'Ogre', eat: 'Feeding zombie', dogJump: 'Jumping dog',
  bomber: 'Bomber', fall: 'Falling zombie',
};
export const routeTypeName = (type, lang = 'vi') => (lang === 'en' ? EN_LABELS : LABELS)[type] || type;
export const ROUTE_ZOMBIES = {
  dogJump: 'bot_zom_dog_suicide',
  fall: 'bot_zombie_nor_bikini_Fall',
  eat: 'bot_zombie_nor_woman_eat',
  bomber: 'bot_zom_bomber',
};


export function routeLane(point, geo) {
  const yaw = geo.forwardYaw * Math.PI / 180;
  const x = (point[0] - geo.eye[0]) * Math.cos(yaw) - (point[2] - geo.eye[2]) * Math.sin(yaw);
  return x < -4 ? 'left' : x > 4 ? 'right' : 'center';
}

function legacyApproach(route, meters) {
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

const colliderRadii = new WeakMap();
function segmentBlocked(a, b, colliders, pad) {
  const nearby = colliders?.filter((v) => {
    let radius = colliderRadii.get(v);
    if (radius == null) {
      radius = v.k === 'sphere' ? v.r : Math.hypot(...v.h);
      colliderRadii.set(v, radius);
    }
    const padding = radius + pad * Math.sqrt(3);
    return v.c.every((value, i) => value >= Math.min(a[i], b[i]) - padding && value <= Math.max(a[i], b[i]) + padding);
  });
  if (!nearby?.length) return false;
  const steps = Math.max(1, Math.ceil(Math.hypot(...b.map((v, i) => v - a[i])) / 0.2));
  for (let step = 1; step < steps; step++) {
    const p = a.map((v, i) => v + (b[i] - v) * step / steps);
    if (insideOccluder(p, nearby, pad)) return true;
  }
  return false;
}

const raised = (p) => [p[0], p[1] + 0.9, p[2]];

function shortenDetours(route, colliders) {
  if (!colliders?.length || route.spawn === 'roof' || route.spawn === 'pit') return route;
  const points = route.points.slice(), kinds = route.kinds?.slice();
  for (let i = 0; i < points.length - 2 && points.length > 3; i++) {
    const a = points[i];
    let distance = 0, far = i + 1;
    for (let j = i + 1; j < points.length; j++) {
      const b = points[j], prev = points[j - 1];
      if ((kinds && kinds[j - 1] !== 'walk') || Math.abs(b[1] - a[1]) > 0.1) break;
      distance += Math.hypot(b[0] - prev[0], b[2] - prev[2]);
      if (j > i + 1 && points.length - (j - i - 1) >= 3 &&
          distance - Math.hypot(b[0] - a[0], b[2] - a[2]) >= 0.15 &&
          !segmentBlocked(raised(a), raised(b), colliders, 0.35)) far = j;
    }
    const skipped = far - i - 1;
    points.splice(i + 1, skipped);
    kinds?.splice(i, skipped);
  }
  if (points.length === route.points.length) return route;
  return { ...route, points, kinds };
}

function concealed(point, geo) {
  const [x, , z] = point.map((v, i) => v - geo.eye[i]);
  const yaw = Math.atan2(x, z) * 180 / Math.PI - geo.forwardYaw;
  const angle = Math.abs(((yaw + 540) % 360) - 180);
  const halfWidth = Math.atan(Math.tan((geo.fov || 60) * Math.PI / 360) * (9 / 16)) * 180 / Math.PI;
  return angle > halfWidth + 7 || [0.65, 1.55].every((height) =>
    segmentBlocked(geo.eye, [point[0], point[1] + height, point[2]], geo.occluders, 0));
}

function routeCost(route, geo) {
  let distance = 0, backtracks = 0;
  const radius = (p) => Math.hypot(p[0] - geo.eye[0], p[2] - geo.eye[2]);
  let blocked = Number(insideOccluder(raised(route.points[0]), geo.occluders, 0.05));
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i], prev = route.points[i - 2];
    const kind = route.kinds?.[i - 1];
    distance += Math.hypot(...b.map((v, k) => v - a[k]));
    if (kind === 'jump') continue;
    backtracks += Math.max(0, radius(b) - radius(a) - 0.75);
    if (segmentBlocked(raised(a), raised(b), geo.occluders, 0.05)) blocked++;
    if (prev && route.kinds?.[i - 2] !== 'jump') {
      const dx = a[0] - prev[0], dz = a[2] - prev[2], ex = b[0] - a[0], ez = b[2] - a[2];
      if (dx * ex + dz * ez < -0.8 * Math.hypot(dx, dz) * Math.hypot(ex, ez)) backtracks += 2;
    }
  }
  const visible = route.spawn !== 'roof' && !concealed(route.points[0], geo);
  return { blocked, cost: distance + 1.25 * (route.points.length - 2) + 3 * backtracks + (visible ? 10 : 0) };
}

const compare = (a, b) => a.blocked - b.blocked || a.cost - b.cost;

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
    const candidates = (paths[type] || []).map((base, index) => {
      const src = base.src ?? index;
      const key = `${type}:${src}`;
      const authored = layout?.routePoints?.[key] || layout?.routeKinds?.[key];
      // Legacy waypoint overrides without a saved start were authored against the trimmed reference.
      const approach = base.preset ? base : authored ? legacyApproach(base, type === 'BossOgre' ? 28 : 19)
        : type.startsWith('Boss') || type === 'eat' ? base : shortenDetours(base, geo.occluders);
      const route = { ...approach, src, playable: true };
      return { route, ...routeCost(route, geo), lane: routeLane(route.points[0], geo) };
    });
    const ranked = candidates.filter(({ route }) => !removed.has(`${type}:${route.src}`)).sort(compare);
    const keep = new Set(overrides);
    if (!removed.has(`${type}:0`) && candidates[0]?.route.src === 0 && candidates[0].route.kinds?.includes('jump') && !candidates[0].blocked) keep.add(0);
    const presets = ranked.filter(({ route }) => route.preset);
    for (const { route } of presets) keep.add(route.src);
    const best = ranked[0];
    for (const lane of new Set(uses.map((bot) => bot.lane))) {
      if (!best || presets.length) break;
      const preferred = ranked.filter((item) => item.blocked === best.blocked && item.cost <= best.cost + 8);
      const matching = lane ? preferred.filter((item) => item.lane === lane) : preferred;
      const pool = matching.length ? matching : preferred;
      for (const { route } of pool.slice(0, 4)) keep.add(route.src);
    }
    const selected = candidates.filter(({ route }) => keep.has(route.src));
    if (selected.every(({ route }) => removed.has(`${type}:${route.src}`))) {
      const replacement = ranked[0] || candidates.slice().sort(compare)[0];
      if (replacement) selected.push(replacement);
    }
    paths[type] = selected.map(({ route }) => route);
  }
  return paths;
}
