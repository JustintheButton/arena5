// How high the town's houses are (ascentartplan.js): the engine's own list of what stops things in flight (a map's `flight`,
// [x0, y0, z0, x1, y1, z1] each) laid over the walls of the map's boxes, which all reach the top of the bounds. Pure numbers.
// The houses are this project's own; only how high each stands comes from the engine, so that what is drawn is what stops.

/** The list's word for a wall nobody sees the top of: nothing flies over it, and it is drawn as high as its neighbours. */
export const CLOSED = 40;
const USUAL = 14.5; // m: how high it is drawn when it has none
export const TOWER = 30; // m: a house higher than this is a tower
const THIN = 1e-6;
const SLIVER = 0.3; // m: where the list's edge misses a wall's by less, the wall's edge is meant: no blade of a house is left standing

/**
 * Cuts a rectangle [x0, z0, x1, z1] at the edges of what lies in it and joins the cells with the same value again. firm: what
 * is cut round exactly; the edges of the others give way to it and to the rectangle's.
 */
function cells([x0, z0, x1, z1], others, value, firm = null) {
  const inside = (axis, lo, hi) => {
    const of = (list) => list.flatMap((q) => [q[axis], q[axis + 2]]).filter((v) => v > lo + 1e-4 && v < hi - 1e-4);
    const kept = [lo, hi, ...of(firm ?? others)];
    if (firm) kept.push(...of(others).filter((v) => kept.every((k) => Math.abs(k - v) > SLIVER)));
    return [...new Set(kept)].sort((a, b) => a - b);
  };
  const xs = inside(0, x0, x1), zs = inside(1, z0, z1);
  const rows = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const x = (xs[i] + xs[i + 1]) / 2, here = others.filter((q) => q[0] < x && q[2] > x), row = [];
    for (let j = 0; j + 1 < zs.length; j++) {
      const z = (zs[j] + zs[j + 1]) / 2, v = value(here.filter((q) => q[1] < z && q[3] > z), x, z), key = String(v), last = row.at(-1);
      if (last && last.key === key) last.z1 = zs[j + 1];
      else row.push({ z0: zs[j], z1: zs[j + 1], v, key });
    }
    const before = rows.at(-1);
    if (before && before.row.length === row.length && before.row.every((c, k) => c.key === row[k].key && c.z0 === row[k].z0 && c.z1 === row[k].z1)) before.x1 = xs[i + 1];
    else rows.push({ x0: xs[i], x1: xs[i + 1], row });
  }
  return rows.flatMap((r) => r.row.filter((c) => c.v !== null).map((c) => ({ rect: [r.x0, c.z0, r.x1, c.z1], v: c.v })));
}

const rectOf = (f) => [f[0], f[2], f[3], f[5]];
const meets = (a, b) => a[0] < b[2] - THIN && a[2] > b[0] + THIN && a[1] < b[3] - THIN && a[3] > b[1] + THIN;

/**
 * The walls of a map as houses of their true height: {blocks: [{min, max, from (its box), top (the engine's)}], slabs: [{min,
 * max}] (the roofs over rooms one can stand in), towers: [{x0, z0, x1, z1, foot, top, blocks}], rooms: [x0, z0, x1, z1, y] (the same, a room each),
 * gap(axis, sign, plane, mid, top)}, or null for a map
 * without the list. walls: the boxes that reach the top.
 */
export function trueHouses(map, walls) {
  if (!map.flight?.length) return null;
  const columns = map.flight.filter((f) => f[1] < 0.01).map((f) => [...rectOf(f), f[4]]);
  const plan = walls.map((b) => [b.min[0], b.min[2], b.max[0], b.max[2], null]);
  const blocks = walls.flatMap((from, i) => { // where two walls lie over each other the first one has the place
    const rect = plan[i].slice(0, 4);
    const taken = plan.slice(0, i).filter((c) => meets(c, rect));
    return cells(rect, [...columns.filter((c) => meets(c, rect)), ...taken], (over) => (over.some((c) => c[4] === null) ? null : over.length ? Math.max(...over.map((c) => c[4])) : from.max[1]), taken)
      .map(({ rect: [x0, z0, x1, z1], v }) => ({ min: [x0, from.min[1], z0], max: [x1, v, z1], from, top: v }));
  });
  for (const b of blocks.filter((q) => q.top === CLOSED)) { // the highest house that touches it, or that touches what it hangs together with
    const beside = blocks.filter((q) => q.top < TOWER && meets([q.min[0] - 1, q.min[2] - 1, q.max[0] + 1, q.max[2] + 1], [b.min[0], b.min[2], b.max[0], b.max[2]]));
    b.max[1] = beside.length ? Math.max(...beside.map((q) => q.top)) : USUAL;
  }
  // A tower's walls go up to the roofs round it; the plain shape over them is drawn in one piece (ascentartplan.js sunTower).
  const towers = [];
  for (const b of blocks.filter((q) => q.top > TOWER && q.top !== CLOSED)) {
    b.max[1] = USUAL;
    b.tower = true;
    let t = towers.find((q) => q.top === b.top && meets([q.x0 - 1, q.z0 - 1, q.x1 + 1, q.z1 + 1], [b.min[0], b.min[2], b.max[0], b.max[2]]));
    if (!t) towers.push(t = { top: b.top, foot: USUAL, blocks: [], x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity });
    t.blocks.push(b);
    Object.assign(t, { x0: Math.min(t.x0, b.min[0]), z0: Math.min(t.z0, b.min[2]), x1: Math.max(t.x1, b.max[0]), z1: Math.max(t.z1, b.max[2]) });
  }
  // The roofs: where two lie over each other one, and none where a house stands through it.
  const roofs = map.flight.filter((f) => f[1] >= 0.01).map((f) => [...rectOf(f), f[1], f[4]]);
  const rooms = [];
  for (const r of roofs) {
    const near = rooms.filter((q) => meets(q, [r[0] - 0.1, r[1] - 0.1, r[2] + 0.1, r[3] + 0.1]));
    const all = [r, ...near];
    for (const q of near) rooms.splice(rooms.indexOf(q), 1);
    rooms.push([Math.min(...all.map((q) => q[0])), Math.min(...all.map((q) => q[1])), Math.max(...all.map((q) => q[2])), Math.max(...all.map((q) => q[3])), Math.max(...all.map((q) => q[4]))]);
  }
  // A roof the map has as a box of its own is drawn from that box: twice on one plane would flicker.
  const drawnAlready = ({ min, max }) => map.boxes.some((b) => b.max[1] < map.bounds.max[1] - 1e-6 && Math.abs(b.min[1] - min[1]) < 0.02 && Math.abs(b.max[1] - max[1]) < 0.02
    && b.min[0] < min[0] + 0.02 && b.max[0] > max[0] - 0.02 && b.min[2] < min[2] + 0.02 && b.max[2] > max[2] - 0.02);
  const slabs = rooms.flatMap((room) => {
    const over = roofs.filter((r) => meets(r, room)), through = blocks.filter((b) => meets([b.min[0], b.min[2], b.max[0], b.max[2]], room)).map((b) => [b.min[0], b.min[2], b.max[0], b.max[2], null, b.max[1]]);
    return cells(room, [...over, ...through], (here) => {
      const mine = here.filter((q) => q[4] !== null);
      if (!mine.length) return null;
      const y0 = Math.min(...mine.map((q) => q[4])), y1 = Math.max(...mine.map((q) => q[5]));
      return here.some((q) => q[4] === null && q[5] > y0 + 0.01) ? null : [y0, y1];
    }).map(({ rect: [x0, z0, x1, z1], v: [y0, y1] }) => ({ min: [x0, y0, z0], max: [x1, y1, z1] }));
  }).filter((q) => !drawnAlready(q));
  // How far a wall's face at a place stands out past the list's edge (at most SLIVER): its eaves are shorter by that.
  const gap = (axis, sign, plane, mid, top) => {
    for (let d = 0.01; d < SLIVER + 0.02; d += 0.02) {
      const [x, z] = axis === 0 ? [plane - sign * d, mid] : [mid, plane - sign * d];
      if (columns.some((c) => c[4] >= top - 1e-6 && c[0] <= x && c[2] >= x && c[1] <= z && c[3] >= z)) return d - 0.01;
    }
    return 0; // its neighbours' height, not the list's
  };
  return { blocks, slabs, towers, gap, rooms: rooms.map((q) => q.slice(0, 5)) };
}

/** Whether a box is a wall over an opening that reaches the bounds' top, and one of the roofs stands for it at its true height. */
export function replacedByRoof(map, b) {
  const near = (p, q) => Math.abs(p - q) < 0.8; // the list may be cut a little otherwise
  return b.min[1] >= 0.01 && b.max[1] >= map.bounds.max[1] - 1e-6
    && (map.flight ?? []).some((f) => f[1] >= 0.01 && Math.abs(f[1] - b.min[1]) < 0.1 && near(f[0], b.min[0]) && near(f[2], b.min[2]) && near(f[3], b.max[0]) && near(f[5], b.max[2]));
}
