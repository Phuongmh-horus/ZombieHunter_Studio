// PLA Start states and WWZ BFMoveJump. Positions stay in Unity space.
const NORMAL = 'bot_zombie_nor_';
export const ARRIVALS = {
  [NORMAL + 'bikini_Fall']: { pose: 'fall', total: 4, bat: true, soundAt: 0.6, clips: [['zom_nhayxuong', 0], ['StandUp', 1.35]] },
  [NORMAL + 'woman_mixTestClim']: { pose: 'descend', total: 2.3, bat: true, clips: [['zom_nhayxuong', 0], ['Nhay', 1.87]] },
  [NORMAL + 'crawl_bikini']: { pose: 'emerge', total: 4, bat: true, requires: 'pit', clips: [['zom_nhayxuong', 0]] },
  [NORMAL + 'nurse_eat']: { pose: 'sleep', total: 11, bat: false, clips: [['Eat_StandUp', 0]] },
  [NORMAL + 'woman_eat']: { pose: 'sleep', total: 11, bat: false, clips: [['Eat_StandUpFix', 0]] },   // Start 11 s like nurse_eat (clip 12.2 s, docs/maps/02 §2.3)
};

export function arrivalFor(key, route, terrain) {
  const a = ARRIVALS[key];
  if (!a || terrain.arrival[a.pose] === false || route.spawn === 'roof' || (a.requires && a.requires !== route.spawn)) return null;
  return a;
}

export function jumpTime(a, b, jump) {
  const drop = a[1] - b[1];
  return Math.max(0.02, jump.freeFallAbove > 0 && drop > jump.freeFallAbove
    ? Math.sqrt(2 * drop / 9.81) : Math.hypot(b[0] - a[0], b[2] - a[2]) / jump.speed);
}

export function jumpPoint(a, b, u, jump) {
  const point = a.map((v, i) => v + (b[i] - v) * u);
  const drop = a[1] - b[1];
  if (jump.freeFallAbove > 0 && drop > jump.freeFallAbove) point[1] = a[1] - drop * u * u;
  else point[1] += jump.apex * (u < jump.apexAt ? u / jump.apexAt : (1 - u) / (1 - jump.apexAt));
  return point;
}
