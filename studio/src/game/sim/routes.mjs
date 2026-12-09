// Zombie route (waypoint) edits of a scenario: pure functions over `level.layout.routePoints` (docs/CONTRACTS.md section 3, ADR 0007).
// A route is `points[0]` (the spawn point: layout.spawns / routesAdd) followed by waypoints; the sim walks them in order and the zombie attacks after the last.
// Every function edits `level` IN PLACE (the studio records one undo step around it) and returns true when something changed.
import { compileScenario } from './scenario.mjs';

export const MIN_WAYPOINTS = 1;   // a route keeps at least one waypoint after the spawn point (the sim has nothing to walk to otherwise)
const key = (type, src) => `${type}:${src}`;
const round = (p) => p.map((v) => Math.round(v * 1000) / 1000);

/** the compiled route {points, src} of a bot type, by src (map index or 'a<n>') */
export function routeOf(level, type, src) {
  const list = compileScenario(level).geo.paths[type] || [];
  return list.find((r, i) => (r.src ?? i) === src) || null;
}
/** current waypoints (without the spawn point) as fresh arrays */
export const tailOf = (level, type, src) => { const r = routeOf(level, type, src); return r ? r.points.slice(1).map((p) => p.slice()) : null; };

function write(level, type, src, tail, kinds, route) {
  level.layout = level.layout || {};
  level.layout.routePoints = { ...(level.layout.routePoints || {}), [key(type, src)]: tail.map(round) };
  if (route?.playable && Number.isInteger(src) && !level.layout.spawns?.[key(type, src)]) {
    level.layout.routeStarts = { ...level.layout.routeStarts, [key(type, src)]: route.points[0].slice() };
  }
  if (kinds) level.layout.routeKinds = { ...level.layout.routeKinds, [key(type, src)]: kinds };
}

/** move waypoint `index` (1-based in the route's points: 1 = first waypoint) to `pos` */
export function setWaypoint(level, type, src, index, pos) {
  const route = routeOf(level, type, src), tail = route?.points.slice(1);
  if (!tail || index < 1 || index > tail.length || !Array.isArray(pos) || pos.length !== 3 || !pos.every(Number.isFinite)) return false;
  tail[index - 1] = pos.slice(); write(level, type, src, tail, route.kinds, route); return true;
}

/** insert a waypoint after point `index` (0 = after the spawn point): halfway to the next one, or 2 m further along the last leg (never nearer to the player than it was). Returns the new index. */
export function addWaypoint(level, type, src, index) {
  const r = routeOf(level, type, src);
  if (!r || index < 0 || index > r.points.length - 1) return null;
  const pts = r.points.map((p) => p.slice()), a = pts[index], b = pts[index + 1];
  let p;
  if (b) p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  else { const prev = pts[index - 1] || a, d = [a[0] - prev[0], 0, a[2] - prev[2]], l = Math.hypot(d[0], d[2]) || 1; p = [a[0] + d[0] / l * 2, a[1], a[2] + d[2] / l * 2]; }
  pts.splice(index + 1, 0, p);
  const kinds = r.kinds?.slice();
  kinds?.splice(index, 0, 'walk');
  write(level, type, src, pts.slice(1), kinds, r);
  return index + 1;
}

/** remove waypoint `index`; refused (false) when it is the last one left */
export function removeWaypoint(level, type, src, index) {
  const route = routeOf(level, type, src), tail = route?.points.slice(1);
  if (!tail || tail.length <= MIN_WAYPOINTS || index < 1 || index > tail.length) return false;
  const kinds = route.kinds?.slice();
  kinds?.splice(index - 1, 1);
  tail.splice(index - 1, 1); write(level, type, src, tail, kinds, route); return true;
}

/** drop the scenario's override: the route goes back to the map's waypoints */
export function resetRoute(level, type, src) {
  const rp = level.layout && level.layout.routePoints;
  const rk = level.layout?.routeKinds, id = key(type, src);
  if (!rp?.[id] && !rk?.[id]) return false;
  const next = { ...rp }; delete next[id];
  if (rk?.[id]) { const kinds = { ...rk }; delete kinds[id]; level.layout.routeKinds = kinds; }
  if (level.layout.routeStarts?.[id]) {
    const starts = { ...level.layout.routeStarts }; delete starts[id];
    if (Object.keys(starts).length) level.layout.routeStarts = starts; else delete level.layout.routeStarts;
  }
  if (Object.keys(next).length) level.layout.routePoints = next; else delete level.layout.routePoints;
  return true;
}
export const isEdited = (level, type, src) => !!(level.layout?.routePoints?.[key(type, src)] || level.layout?.routeKinds?.[key(type, src)]);

export function setLegKind(level, type, src, index, kind) {
  const route = routeOf(level, type, src);
  if (!route || index < 1 || index >= route.points.length || !['walk', 'ramp', 'jump'].includes(kind)) return false;
  const kinds = route.points.slice(1).map((_, i) => route.kinds?.[i] || 'walk');
  kinds[index - 1] = kind;
  if (route.playable) write(level, type, src, route.points.slice(1), kinds, route);
  else {
    level.layout ||= {};
    level.layout.routeKinds = { ...level.layout.routeKinds, [key(type, src)]: kinds };
  }
  return true;
}

/** a duplicated route (routesAdd entry `a<n>`) starts as a copy of the waypoints the source route has now */
export function copyRoute(level, type, fromSrc, toSrc) {
  if (!isEdited(level, type, fromSrc)) return false;
  const route = routeOf(level, type, fromSrc);
  write(level, type, toSrc, route.points.slice(1), route.kinds?.slice());
  return true;
}
