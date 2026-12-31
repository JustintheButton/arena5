// Where the four pieces of Sage's wall would stand: the engine's rule (core/src/agents.cpp ice_plan), for the marker the page
// draws while she aims it. The wall has the height of the place she looks at and follows the ground from there as one walks;
// a piece stands if any of the ground under it is at that height, so it goes through a crate beside it and hangs over an edge.
const PARTS = 4, LONG = 2.6, THICK = 1.5, HIGH = 3; // agents.h WALL_*
const STEP = 0.45, UP = 1.2, WALK = 0.13; // agents.cpp ICE_*

/** map: {boxes, bounds}; mid: the place looked at [x, y, z]; yaw: the wall's. The pieces that would stand, [x, y, z] each. */
export function icePlan(map, mid, yaw) {
  const [ux, uz] = [Math.cos(yaw), -Math.sin(yaw)], half = LONG / 2, thick = THICK / 2;
  const far = (PARTS * LONG) / 2 + thick, { min, max } = map.bounds;
  const near = map.boxes.filter((b) => b.min[0] < mid[0] + far && b.max[0] > mid[0] - far && b.min[2] < mid[2] + far && b.max[2] > mid[2] - far);
  const inside = (b, x, z) => x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2];
  // The top of what lies at (x, z) not above `most`, or null: inside a thing there, or outside the map.
  const ground = (x, z, most) => {
    if (x < min[0] || x > max[0] || z < min[2] || z > max[2]) return null;
    let g = min[1];
    for (const b of near) {
      if (b.max[1] > g && b.max[1] <= most && b.max[1] < max[1] - 0.5 && x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2]) g = b.max[1];
    }
    return near.some((b) => g + 0.1 > b.min[1] && g + 0.1 < b.max[1] && inside(b, x, z)) ? null : g;
  };
  const level = (x, z, y) => { const g = ground(x, z, y + STEP); return g !== null && g >= y - STEP ? g : null; };
  const out = new Array(PARTS).fill(null); // from one end of the wall to the other
  for (const side of [-1, 1]) {
    const [dx, dz] = [side * ux, side * uz], high = [];
    let y = mid[1], shut = far; // shut: how far out something higher than the wall begins
    for (let n = 0; high.length < PARTS / 2; n++) {
      const o = n * WALK, x = mid[0] + dx * o, z = mid[2] + dz * o;
      y = level(x, z, y) ?? y;
      if (o < shut && near.some((b) => b.min[1] < y + 0.5 && b.max[1] > y + HIGH && inside(b, x, z))) shut = o;
      if (o + WALK > (high.length + 0.5) * LONG) high.push(y);
    }
    high.forEach((h, k) => {
      const off = (k + 0.5) * LONG, x = mid[0] + dx * off, z = mid[2] + dz * off;
      let at = level(x, z, h);
      for (let a = -4; a <= 4 && at === null; a++) {
        const o = off + 0.24 * a * half;
        for (let b = -1; b <= 1 && at === null && o < shut; b++) {
          const w = 0.9 * b * thick;
          if (level(mid[0] + dx * o + uz * w, mid[2] + dz * o - ux * w, h) !== null) at = h;
        }
      }
      if (at === null) {
        const g = ground(x, z, h + UP);
        if (g !== null && g > h) at = g;
      }
      if (at !== null) out[side < 0 ? PARTS / 2 - 1 - k : PARTS / 2 + k] = [x, at, z];
    });
  }
  return out.filter((p) => p !== null);
}
