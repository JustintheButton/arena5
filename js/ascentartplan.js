// The painted town's shapes (ascentart.js): the surfaces of the map's own boxes, cut to what can be seen and never moved,
// and the ornaments, all of them higher than three metres over any floor beside them or behind the walls. Pure geometry.
import * as THREE from "../vendor/three.module.js";
import { replacedByRoof, trueHouses } from "./ascentheights.js";
import { random } from "./mapart.js";
import { onePlane } from "./oneface.js";

/** What a surface is made of; the shader (ascentarttex.js) paints by these numbers. */
export const KIND = {
  wall: 0, stone: 1, paving: 2, cobble: 3, wood: 4, supply: 5, metal: 6, tile: 7, trim: 8, shutter: 9, glass: 10, leaf: 11, iron: 12, board: 13, well: 14, slate: 15, bed: 16, frieze: 17, dial: 18,
};
export const SKIN = { plaster: 0, patched: 1, brick: 2 }; // what a wall is made of
const FLOORS = { slabs: KIND.paving, slate: KIND.slate, cobble: KIND.cobble };
export const DECOR_CLEAR = 3; // m: nothing is added to a wall lower than this over the highest floor or box beside it
export const DECOR_PROUD = 0.3; // m: the most an ornament on a wall under the roofs stands out from it
const FAR = 60; // m: "no edge near"
const EPS = 0.02;
const HOUSE = { min: 6.5, max: 12 }; // m: how long a house of a row is
const NARROW = 1.9; // m: a house narrower than this has no corner stones (a slanted wall is many small steps)
const BESIDE = 0.4; // m: what stands this near a wall counts as beside it
const STOREY = 3.35; // m over the highest floor beside a house to its first ledge
const LOW = 4; // m: a wall lower than this over the ground beside it is a plain wall with a cap: no eaves, no windows
const BEAM = 1.7; // m from one beam to the next under a roof

const right = (axis, sign) => (axis === 0 ? [0, 0, -sign] : [sign, 0, 0]);

/** A growing list of quads and triangles with everything the shader wants to know of each point. */
export class Batch {
  constructor() {
    this.position = [];
    this.normal = [];
    this.color = [];
    this.edge = [];
    this.info = [];
    this.fold = [];
    this.area = [];
    this.index = [];
    this.where = 0; // the area what is added next belongs to
    this.skin = 0;
  }

  vertex(p, n, kind, tint, edge, base, storey, seed, fold) {
    this.position.push(p[0], p[1], p[2]);
    this.normal.push(n[0], n[1], n[2]);
    this.color.push(tint[0], tint[1], tint[2]);
    this.edge.push(edge[0], edge[1], edge[2], edge[3]);
    this.info.push(kind, base, storey, seed);
    this.fold.push(fold[0], fold[1]);
    this.area.push(this.where, this.skin);
    return this.position.length / 3 - 1;
  }

  /** p: left-bottom, right-bottom, right-top, left-top as seen from outside. edge: how far the true edges (left, right, bottom, top) lie past the quad's. */
  quad(p, n, kind, tint, { edge = [FAR, FAR, FAR, FAR], base = 0, storey = FAR, seed = 0, fold = [FAR, FAR] } = {}) {
    const w = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]);
    const h = Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]);
    const at = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v], k) => this.vertex(p[k], n, kind, tint,
      [edge[0] + u * w, edge[1] + (1 - u) * w, edge[2] + v * h, edge[3] + (1 - v) * h], base, storey, seed, [fold[0] + u * w, fold[1] + (1 - u) * w]));
    this.index.push(at[0], at[1], at[2], at[0], at[2], at[3]);
  }

  tri(p, n, kind, tint, seed = 0) {
    const at = p.map((q) => this.vertex(q, n, kind, tint, [FAR, FAR, FAR, FAR], 0, FAR, seed, [FAR, FAR]));
    this.index.push(...at);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    const put = (name, list, size) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    put("position", this.position, 3);
    put("normal", this.normal, 3);
    put("color", this.color, 3);
    put("artEdge", this.edge, 4);
    put("artInfo", this.info, 4);
    put("artFold", this.fold, 2);
    put("artArea", this.area, 2);
    g.setIndex(this.position.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.index, 1) : new THREE.Uint16BufferAttribute(this.index, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const normalOf = (p) => unit(cross(p[1].map((x, k) => x - p[0][k]), p[2].map((x, k) => x - p[0][k])));

/** Whether a point is inside any of the boxes. */
export function solidAt(boxes, x, y, z) {
  for (const b of boxes) if (x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2] && y > b.min[1] && y < b.max[1]) return true;
  return false;
}

/**
 * The parts of a box's four sides that can be seen: {axis, sign, plane, a, b, y0, y1, base}: a to b along the other
 * axis, base the top of what stands or lies in front of its foot, ground the floor there (floors: a set of boxes; what
 * stands on a floor is none). What another box covers is left out.
 */
export function openSides(boxes, box, floors = null) {
  const out = [];
  for (const axis of [0, 2]) {
    const o = 2 - axis;
    for (const sign of [-1, 1]) {
      const plane = sign > 0 ? box.max[axis] : box.min[axis];
      const x = plane + sign * EPS;
      const front = boxes.filter((q) => q !== box && q.min[axis] < x && q.max[axis] > x && q.min[o] < box.max[o] - 1e-4 && q.max[o] > box.min[o] + 1e-4);
      const cuts = [box.min[o], box.max[o]];
      for (const q of front) for (const v of [q.min[o], q.max[o]]) if (v > box.min[o] && v < box.max[o]) cuts.push(v);
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const [a, b] = [cuts[i], cuts[i + 1]];
        if (b - a < 0.004) continue;
        const mid = (a + b) / 2;
        const over = front.filter((q) => q.min[o] < mid && q.max[o] > mid).sort((p, q) => p.min[1] - q.min[1]);
        let y = box.min[1], ground = box.min[1], on = null; // on: the box it stands on
        for (const q of over) {
          if (q.min[1] > y + 1e-4) out.push({ axis, sign, plane, a, b, y0: y, y1: Math.min(q.min[1], box.max[1]), base: y, ground, on });
          if (q.max[1] > y) on = q;
          y = Math.max(y, q.max[1]);
          if (!floors || floors.has(q)) ground = Math.max(ground, q.max[1]);
          if (y >= box.max[1] - 1e-4) break;
        }
        if (y < box.max[1] - 1e-4) out.push({ axis, sign, plane, a, b, y0: y, y1: box.max[1], base: y, ground, on });
      }
    }
  }
  return out.filter((p) => p.y1 - p.y0 > 1e-3);
}

/** The corners of a side's piece as Batch.quad takes them. */
function corners({ axis, sign, plane }, a, b, y0, y1) {
  const at = (v, y) => (axis === 0 ? [plane, y, v] : [v, y, plane]);
  const [l, r] = right(axis, sign)[2 - axis] > 0 ? [a, b] : [b, a];
  return [at(l, y0), at(r, y0), at(r, y1), at(l, y1)];
}

/** Joins the walls' pieces into runs: stretches of one plane without a break, whichever boxes they belong to. */
function wallRuns(pieces) {
  const planes = new Map();
  for (const p of pieces) {
    const key = `${p.axis}:${p.sign}:${p.plane.toFixed(2)}`;
    if (!planes.has(key)) planes.set(key, []);
    planes.get(key).push(p);
  }
  const runs = [];
  for (const list of planes.values()) {
    list.sort((p, q) => p.a - q.a || p.y0 - q.y0);
    let run = null;
    const done = []; // what is drawn on this plane already: two boxes may share a face
    for (const p of list) {
      let a = p.a;
      for (const q of done) if (q.a <= a + 1e-4 && q.b > a && Math.abs(q.y0 - p.y0) < 1e-3 && Math.abs(q.y1 - p.y1) < 1e-3) a = q.b;
      if (p.b - a < 0.004) continue;
      const piece = { ...p, a };
      done.push(piece);
      if (!run || piece.a > run.b + 0.01) {
        run = { axis: p.axis, sign: p.sign, plane: p.plane, a: piece.a, b: piece.b, pieces: [] };
        runs.push(run);
      }
      run.b = Math.max(run.b, piece.b);
      run.pieces.push(piece);
    }
  }
  return runs;
}

/** Cuts a run's houses also where the top changes, or what a wall stands on: `cuts` grows in place. */
function splitByTop(run, cuts, roofed) {
  const at = [...new Set([run.a, run.b, ...run.pieces.flatMap((p) => [p.a, p.b])])].sort((a, b) => a - b);
  let last = null;
  for (let i = 0; i + 1 < at.length; i++) {
    if (at[i + 1] - at[i] < 0.004) continue;
    const mid = (at[i] + at[i + 1]) / 2, here = run.pieces.filter((p) => p.a < mid && p.b > mid);
    const high = here.find((p) => p.y1 >= p.box.max[1] - 1e-6), upper = high && roofed.has(high.on);
    const now = high ? `${high.box.max[1].toFixed(1)} ${upper ? high.base.toFixed(1) : ""}` : "none";
    if (last !== null && now !== last) cuts.push(at[i]);
    last = now;
  }
  cuts.sort((a, b) => a - b);
  for (let i = cuts.length - 2; i > 0; i--) if (cuts[i + 1] - cuts[i] < 0.004) cuts.splice(i, 1);
}

/** The tops that are the caps of low walls and not roofs: of walls that hang together at one height all sides are low. */
function cappedTops(whole, houses) {
  const group = new Map(whole.map((b) => [b, b]));
  const root = (b) => { while (group.get(b) !== b) b = group.get(b); return b; };
  whole.forEach((p, i) => {
    for (let j = 0; j < i; j++) {
      const q = whole[j];
      if (Math.abs(p.max[1] - q.max[1]) < 0.05 && p.min[0] < q.max[0] + 0.01 && p.max[0] > q.min[0] - 0.01 && p.min[2] < q.max[2] + 0.01 && p.max[2] > q.min[2] - 0.01) group.set(root(p), root(q));
    }
  });
  const low = new Set(), high = new Set();
  for (const h of houses) for (const p of h.pieces) if (p.b > h.a + 1e-3 && p.a < h.b - 1e-3 && p.y1 >= p.box.max[1] - 1e-6) (h.low ? low : high).add(root(p.box));
  return new Set(whole.filter((b) => low.has(root(b)) && !high.has(root(b))));
}

/** What is at an end of a run at height y: a free corner, a corner folded inward, or neither. */
function endOf(boxes, run, end, dir, y) {
  const at = (off, v) => (run.axis === 0 ? [run.plane + off, y, v] : [v, y, run.plane + off]);
  if (!solidAt(boxes, ...at(-run.sign * 0.06, end + dir * 0.06))) return "corner";
  return solidAt(boxes, ...at(run.sign * 0.06, end + dir * 0.06)) ? "fold" : "none";
}

/**
 * The town over a map: {houses, walls (Batch), rest (Batch), lines (the edges, for the white look), casters (boxes cut
 * lower, for the sun)}. kinds: a letter a box (ascentlook.js). dress: ascentart.js TOWN with its areas.
 */
/**
 * A plant's box from the foot up, as [y0, y1, kind, tint]: clipped leaves in tiers that fill it to its faces, so that nobody
 * seems to be seen behind it who is not. Higher than 2 m it is a tree in a glazed pot, else a bush.
 */
export function plantLayers(box, foot, dress) {
  const top = box.max[1], tall = top - foot > 2, leaf = (tall ? dress.cypress : dress.leaf).map((v) => v * 1.5), dark = leaf.map((v) => v * 0.55);
  const layers = [];
  let y = -FAR;
  const add = (to, kind, tint) => { layers.push([y, to, kind, tint]); y = to; };
  if (tall && box.min[1] < 0.01) { // else it stands on a pot of its own
    add(foot + 0.5, KIND.trim, dress.tower.roof);
    add(foot + 0.6, KIND.trim, dress.trim);
  } else y = Math.max(box.min[1], foot);
  const from = y, tiers = Math.max(1, Math.round((top - from) / 1.2));
  for (let k = 0; k < tiers; k++) { add(y + 0.12, KIND.leaf, dark); add(from + ((top - from) * (k + 1)) / tiers, KIND.leaf, leaf); }
  layers[0][0] = -FAR;
  return layers;
}

/**
 * What a box is drawn as when its letter alone does not say it, by its size and how high it stands over the floor beside it:
 * "table", "bench", "bed" (earth), "pot" (a plant stands on it), "rim" (a low steel edge), or null. Never by its number.
 */
export function pieceOf(box, letter, rise, plants = []) {
  const [w, d] = [box.max[0] - box.min[0], box.max[2] - box.min[2]], thin = Math.min(w, d), long = Math.max(w, d);
  if (letter === "c") return rise > 0.6 && rise < 0.85 && thin > 0.8 && long < 1.6 ? "table" : null;
  if (letter === "m") return rise < 0.7 ? "rim" : null;
  if (letter !== "b") return null;
  if (plants.some((q) => Math.abs(q.min[1] - box.max[1]) < 0.02 && q.min[0] > box.min[0] - 0.1 && q.max[0] < box.max[0] + 0.1 && q.min[2] > box.min[2] - 0.1 && q.max[2] < box.max[2] + 0.1)) return "pot";
  if (rise > 0.35 && rise < 0.56 && thin > 0.8 && thin < 1.3 && long > 2.5) return "bench";
  return rise < 1.6 && thin > 1.05 && (w * d > 8 || long > 2 * thin) ? "bed" : null;
}

/** A piece's sides from the foot up, as plantLayers has a plant's; its top's kind and tint. stripe: [m, tint], every second stretch of a cloth. */
function pieceLayers(piece, box, foot, dress) {
  const top = box.max[1], upTo = (...rows) => { let y = -FAR; return rows.map(([to, kind, tint]) => { const row = [y, to, kind, tint]; y = to; return row; }); };
  if (piece === "table") return { layers: upTo([top, KIND.trim, dress.cloth[0]]), cap: KIND.trim, tint: dress.cloth[0], stripe: [0.2, dress.cloth[1]] };
  if (piece === "bench") return { layers: upTo([top - 0.14, KIND.stone, [1, 1, 1]], [top, KIND.board, dress.bench]), cap: KIND.board, tint: dress.bench };
  if (piece === "rim") return { layers: upTo([top - 0.55, KIND.stone, [1, 1, 1]], [top - 0.1, KIND.iron, dress.steel[0]], [top, KIND.iron, dress.steel[1]]), cap: KIND.iron, tint: dress.steel[1] };
  if (piece === "pot") return { layers: upTo([foot + 0.1, KIND.trim, dress.trim], [top - 0.14, KIND.trim, dress.tower.roof], [top, KIND.trim, dress.trim]), cap: KIND.bed, tint: [1, 1, 1] };
  return { layers: null, cap: KIND.bed, tint: [1, 1, 1] };
}

export function planTown(map, kinds, dress, seed = 5) {
  const rand = random(seed);
  const limit = map.bounds.max[1];
  const isOuter = (b) => b.min[0] >= map.bounds.max[0] - 1e-6 || b.max[0] <= map.bounds.min[0] + 1e-6 || b.min[2] >= map.bounds.max[2] - 1e-6 || b.max[2] <= map.bounds.min[2] + 1e-6;
  const reaches = (b) => b.min[1] < 0.01 && b.max[1] >= limit - 1e-6;
  // The walls all reach the bounds' top; where the map says how high its houses are (ascentheights.js) they are cut to that.
  const heights = trueHouses(map, map.boxes.filter((b) => reaches(b) && !isOuter(b)));
  const parts = map.boxes.map((b, i) => ({ b, kind: kinds[i], i })).filter(({ b }) => !heights || isOuter(b) || (!reaches(b) && !replacedByRoof(map, b)));
  if (heights) for (const [list, kind] of [[heights.blocks, "w"], [heights.slabs, "r"]]) for (const b of list) parts.push({ b, kind, i: parts.length });
  const boxes = parts.map((q) => q.b);
  const tall = new Set(heights ? [...heights.blocks, ...map.boxes.filter((b) => reaches(b))] : map.boxes.filter(reaches));
  const full = (b) => tall.has(b);
  const surfaces = new Batch();
  const lines = [];
  const line = (p, q, n) => lines.push(...p.map((v, k) => v + n[k] * 0.012), ...q.map((v, k) => v + n[k] * 0.012));
  const white = [1, 1, 1];
  const areaAt = (x, z) => { let k = 0; dress.areas.forEach((a, i) => { if (a.where.some(([x0, z0, x1, z1]) => x >= x0 && x < x1 && z >= z0 && z < z1)) k = i; }); return k; };
  const pick = (list) => list[Math.floor(rand() * list.length)];

  // The walls, as rows of houses.
  const whole = boxes.filter((b) => full(b) && !isOuter(b));
  const floors = new Set(parts.filter((q) => q.kind === "f" || q.kind === "s").map((q) => q.b));
  const roofs = new Set(heights?.slabs ?? []);
  const roofed = new Set([...whole, ...(heights?.slabs ?? [])]); // a wall that stands on one of these is an upper one, behind a lower house
  const wallPieces = whole.flatMap((b) => openSides(boxes, b, floors).map((p) => ({ ...p, box: b })));
  const runs = wallRuns(wallPieces);
  const houses = [];
  for (const run of runs) {
    const length = run.b - run.a;
    const front = (v) => (run.axis === 0 ? areaAt(run.plane + run.sign * 0.6, v) : areaAt(v, run.plane + run.sign * 0.6));
    const stretches = [[run.a]]; // one an area: a house belongs to one only
    for (let v = run.a + 0.3; v < run.b - 0.3; v += 0.1) if (front(v) !== front(v - 0.1) && v - stretches.at(-1)[0] > 0.8 && run.b - v > 0.8) { stretches.at(-1).push(v); stretches.push([v]); }
    stretches.at(-1).push(run.b);
    const cuts = [run.a];
    for (const [from, to] of stretches) {
      const count = to - from < HOUSE.max * 1.25 ? 1 : Math.max(2, Math.round((to - from) / ((HOUSE.min + HOUSE.max) / 2)));
      for (let k = 1; k < count; k++) cuts.push(from + ((to - from) * (k + (rand() - 0.5) * 0.35)) / count);
      cuts.push(to);
    }
    if (heights) splitByTop(run, cuts, roofed);
    const n = cuts.length - 1;
    for (let k = 0; k < n; k++) {
      const [a, b] = [cuts[k], cuts[k + 1]];
      const own = run.pieces.filter((p) => p.b > a + 1e-3 && p.a < b - 1e-3);
      if (!own.length) continue;
      const top = Math.max(...own.map((p) => p.box.max[1]));
      const high = own.filter((p) => p.y1 >= top - 1e-6);
      const upper = high.length > 0 && high.every((p) => roofed.has(p.on));
      const ends = [endOf(boxes, run, a, -1, top - 0.3), endOf(boxes, run, b, 1, top - 0.3)];
      const near = [run.plane, run.plane + run.sign * BESIDE].sort((p, q) => p - q);
      const beside = boxes.filter((q) => !full(q) && q.max[1] < top && q.max[run.axis] > near[0] && q.min[run.axis] < near[1] && q.max[2 - run.axis] > a - 0.1 && q.min[2 - run.axis] < b + 0.1);
      const base = high.length ? Math.max(...high.map((p) => p.base), ...beside.map((q) => Math.min(q.max[1], top))) : top;
      const low = top - Math.min(...own.map((p) => p.ground)) < LOW || top - base < 1.2;
      const reach = [run.plane, run.plane + run.sign * 0.6].sort((p, q) => p - q);
      const stand = Math.max(upper ? -Infinity : base, ...boxes.filter((q) => !full(q) && !roofs.has(q) && q.max[1] < top && q.max[run.axis] > reach[0] && q.min[run.axis] < reach[1] && q.max[2 - run.axis] > a - 0.1 && q.min[2 - run.axis] < b + 0.1).map((q) => q.max[1]));
      const tower = own.some((p) => p.box.tower); // the shaft goes on over it: no eaves
      const bare = tower || top - stand < DECOR_CLEAR + 0.65; // somebody can stand too near its top for eaves
      const area = front((a + b) / 2), own_ = dress.areas[area];
      const house = {
        ...run, a, b, base, area, skin: tower ? SKIN.plaster : SKIN[pick(own_.walls)], trim: own_.trim, foot: high.length ? Math.min(...high.map((p) => p.base)) : top, top, upper, low, bare, stand, out: heights ? 0.36 - Math.max(0, heights.gap(run.axis, run.sign, run.plane, (a + b) / 2, top) - 0.12) : 0.55, storey: low ? top + 1 : upper ? base : base + STOREY,
        tint: tower ? dress.tower.wall : pick(own_.plasters), shutter: pick(own_.shutters),
        seed: rand(), corner: [0, 1].map((e) => (ends[e] === "corner" || (e ? k < n - 1 : k > 0)) && b - a > NARROW && !low),
        fold: ends.map((e) => e === "fold"),
      };
      houses.push(house);
      surfaces.where = area;
      surfaces.skin = house.skin;
      const flip = right(run.axis, run.sign)[2 - run.axis] < 0;
      const normal = run.axis === 0 ? [run.sign, 0, 0] : [0, 0, run.sign];
      for (const p of own) {
        const [pa, pb] = [Math.max(a, p.a), Math.min(b, p.b)];
        const past = [pa - a, b - pb]; // from the piece to the house's ends, along the axis
        const sides = [0, 1].map((i) => (house.corner[i] ? past[i] : FAR));
        const folds = [0, 1].map((i) => (house.fold[i] ? past[i] : FAR));
        const c = corners(run, pa, pb, p.y0, p.y1);
        surfaces.quad(c, normal, KIND.wall, house.tint, {
          edge: [...(flip ? [sides[1], sides[0]] : sides), 0, 0], fold: flip ? [folds[1], folds[0]] : folds, base: p.ground, storey: house.storey, seed: house.seed,
        });
        if (Math.abs(pa - a) < 1e-3 && ends[0] !== "none") line(corners(run, pa, pa, p.y0, p.y1)[0], corners(run, pa, pa, p.y0, p.y1)[2], normal);
        if (Math.abs(pb - b) < 1e-3 && ends[1] !== "none") line(corners(run, pb, pb, p.y0, p.y1)[0], corners(run, pb, pb, p.y0, p.y1)[2], normal);
        line(c[0], c[1], normal);
        if (heights && p.y1 >= p.box.max[1] - 1e-6) line(c[3], c[2], normal);
      }
    }
  }

  // Everything else: floors, stairs, crates, steel, benches, low walls.
  const inside = (list, b) => list.some(([x0, z0, x1, z1]) => (b.min[0] + b.max[0]) / 2 > x0 && (b.min[0] + b.max[0]) / 2 < x1 && (b.min[2] + b.max[2]) / 2 > z0 && (b.min[2] + b.max[2]) / 2 < z1);
  const once = onePlane(boxes.filter((b) => !isOuter(b)), full); // no stretch of a plane is drawn twice
  let crates = 0;
  const plants = parts.filter((q) => q.kind === "p").map((q) => q.b);
  parts.forEach(({ b, kind: letter, i }) => {
    if (full(b)) return;
    let side = KIND.stone, cap = KIND.trim, tint = white;
    const area = areaAt((b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2), own_ = dress.areas[area];
    surfaces.where = area;
    surfaces.skin = SKIN[own_.walls[0]];
    if (letter === "f") cap = FLOORS[own_.floor];
    else if (letter === "s") cap = KIND.paving;
    else if (letter === "c") {
      const well = inside(dress.wells, b);
      side = cap = well ? KIND.well : (own_.glass ? inside(own_.glass, b) : crates++ % 3 === 1) ? KIND.supply : KIND.wood;
      tint = well ? white : [0.94 + rand() * 0.12, 0.94 + rand() * 0.1, 0.92 + rand() * 0.1];
    } else if (letter === "m") side = cap = KIND.metal;
    else if (letter === "p") { side = cap = KIND.leaf; tint = b.max[1] - b.min[1] > 2 ? dress.cypress : dress.leaf; }
    else if (letter === "w" || letter === "r") { side = KIND.wall; cap = KIND.tile; tint = own_.plasters[0]; }
    const pile = letter === "c" && parts.some(({ b: q, kind: other }) => q !== b && other === "c" && q.max[1] < b.max[1] - 0.5 && q.min[0] < b.max[0] - 0.05 && q.max[0] > b.min[0] + 0.05 && q.min[2] < b.max[2] - 0.05 && q.max[2] > b.min[2] + 0.05);
    const seen = openSides(boxes, b, floors);
    const stands = seen.length ? Math.min(...seen.map((p) => p.base)) : b.min[1];
    const over = letter === "m" && seen.length ? Math.max(...seen.map((p) => p.base)) : stands; // a rim stands on the edge of the higher floor
    const piece = pieceOf(b, letter, b.max[1] - over, plants), as = piece ? pieceLayers(piece, b, stands, dress) : null;
    if (as) [cap, tint] = [as.cap, as.tint];
    const boxy = (letter === "c" || letter === "m") && !piece;
    const piled = pile && !piece;
    const layers = letter === "p" && seen.length ? plantLayers(b, stands, dress) : as?.layers ?? null;
    if (letter === "p" && layers) tint = layers.at(-1)[3];
    const strips = (a, e, o) => { // a cloth's stripes along its edge: [from, to, whether it is a dark one]
      if (!as?.stripe) return [[a, e, false]];
      const n = Math.round((b.max[o] - b.min[o]) / as.stripe[0] / 2) * 2 + 1, w = (b.max[o] - b.min[o]) / n;
      return Array.from({ length: n }, (_, k) => [Math.max(a, b.min[o] + k * w), Math.min(e, b.min[o] + (k + 1) * w), k % 2 === 1]).filter(([p, q]) => q - p > 1e-4);
    };
    const foot = boxy ? Math.min(...seen.map((p) => p.y0)) : null; // a crate is painted as one, wherever its foot is hidden
    for (const p of isOuter(b) ? seen : seen.flatMap((s) => once.side(b, s))) {
      const o = 2 - p.axis;
      const flip = right(p.axis, p.sign)[o] < 0;
      const normal = p.axis === 0 ? [p.sign, 0, 0] : [0, 0, p.sign];
      const y = (p.y0 + p.y1) / 2;
      const run = { ...p, a: b.min[o], b: b.max[o] };
      const ends = boxy ? ["corner", "corner"] : [endOf(boxes, run, run.a, -1, y), endOf(boxes, run, run.b, 1, y)];
      const past = [p.a - run.a, run.b - p.b];
      const sides = [0, 1].map((k) => (ends[k] === "corner" ? past[k] : FAR));
      const c = corners(p, p.a, p.b, p.y0, p.y1);
      const kind = piled && p.ground === p.base && side !== KIND.supply ? KIND.wood : side; // under the top one of a pile only a gap shows: plain wood
      if (layers) {
        for (const [from, to, what, colour] of layers) {
          const [y0, y1] = [Math.max(from, p.y0), Math.min(to, p.y1)];
          if (y1 - y0 > 1e-4) for (const [s0, s1, dark] of strips(p.a, p.b, o)) surfaces.quad(corners(p, s0, s1, y0, y1), normal, what, dark ? as.stripe[1] : colour, { edge: as?.stripe ? undefined : [...(flip ? [sides[1], sides[0]] : sides), y0 - from, to - y1], base: what === KIND.stone ? p.base : -FAR, seed: (i * 0.618) % 1 });
        }
      } else surfaces.quad(c, normal, kind, tint, { edge: [...(flip ? [sides[1], sides[0]] : sides), boxy ? p.y0 - foot : 0, b.max[1] - p.y1], base: letter !== "w" && letter !== "r" ? p.base : b.min[1] > 1 ? -FAR : p.ground, seed: (i * 0.618) % 1 });
      line(c[0], c[1], normal);
      if (past[0] < 1e-3 && ends[0] !== "none") line(corners(p, p.a, p.a, p.y0, p.y1)[0], corners(p, p.a, p.a, p.y0, p.y1)[2], normal);
      if (past[1] < 1e-3 && ends[1] !== "none") line(corners(p, p.b, p.b, p.y0, p.y1)[0], corners(p, p.b, p.b, p.y0, p.y1)[2], normal);
      if (Math.abs(p.y1 - b.max[1]) < 1e-3) line(c[3], c[2], normal);
    }
    const [x0, y0, z0, x1, y1, z1] = [...b.min, ...b.max];
    const drop = (x, z) => boxy || !solidAt(boxes, x, y1 - 0.12, z); // the surface falls away past this edge
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const edge = [drop(x0 - 0.06, mz), drop(x1 + 0.06, mz), drop(mx, z1 + 0.06), drop(mx, z0 - 0.06)].map((d) => (d ? 0 : FAR));
    for (const [a0, c0, a1, c1] of isOuter(b) ? [[x0, z0, x1, z1]] : once.level(b, "max")) {
      for (const [s0, s1, dark] of strips(a0, a1, 0)) surfaces.quad([[s0, y1, c1], [s1, y1, c1], [s1, y1, c0], [s0, y1, c0]], [0, 1, 0], cap, dark ? as.stripe[1] : tint, { edge: as?.stripe ? undefined : [edge[0] + a0 - x0, edge[1] + x1 - a1, edge[2] + z1 - c1, edge[3] + c0 - z0], base: as && cap !== KIND.bed ? -FAR : y1, seed: (i * 0.618) % 1 });
    }
    if (y0 > 0.01) for (const [a0, c0, a1, c1] of isOuter(b) ? [[x0, z0, x1, z1]] : once.level(b, "min")) surfaces.quad([[a0, y0, c0], [a1, y0, c0], [a1, y0, c1], [a0, y0, c1]], [0, -1, 0], KIND.board, white, { base: y0 });
  });
  surfaces.where = surfaces.skin = 0;
  // The ground under everything, and the walls' tops.
  const { min, max } = map.bounds;
  surfaces.quad([[min[0], min[1], max[2]], [max[0], min[1], max[2]], [max[0], min[1], min[2]], [min[0], min[1], min[2]]], [0, 1, 0], KIND.paving, white, { base: min[1] });
  const lowTops = cappedTops(whole, houses);
  for (const b of whole) {
    const top = b.max[1];
    surfaces.quad([[b.min[0], top, b.max[2]], [b.max[0], top, b.max[2]], [b.max[0], top, b.min[2]], [b.min[0], top, b.min[2]]], [0, 1, 0], lowTops.has(b) ? KIND.trim : KIND.tile, white, { base: top });
  }

  // What the sun meets: the walls cut lower than they are, so that it reaches the streets.
  const cutOf = new Map(); // a box of the map's, whatever pieces it is cut into, stands equally high for the sun
  for (const p of wallPieces) {
    if (p.y1 < p.box.max[1] - 1e-6 || roofed.has(p.on)) continue;
    const from = p.box.from ?? p.box, c = cutOf.get(from) ?? [Infinity, -Infinity];
    cutOf.set(from, [Math.min(c[0], p.base), Math.max(c[1], p.base)]);
  }
  const casters = boxes.filter((b) => !isOuter(b)).map((b) => {
    if (!full(b)) return b;
    const c = cutOf.get(b.from ?? b);
    return c ? { min: b.min, max: [b.max[0], Math.min(b.max[1], Math.max(c[0] + dress.sunWall, c[1] + 3)), b.max[2]] } : null;
  }).filter(Boolean);
  return { surfaces, houses, lines, casters, outer: boxes.filter(isOuter), slabs: heights?.slabs ?? [], towers: heights?.towers ?? [], rooms: heights?.rooms ?? [], heights: heights !== null };
}

// ---- the ornaments ----

/** A place on a wall: u along it (to the right as seen from outside), y up, d out of it. */
class Face {
  constructor(batch, run) {
    this.batch = batch;
    this.r = right(run.axis, run.sign);
    this.n = run.axis === 0 ? [run.sign, 0, 0] : [0, 0, run.sign];
    const flip = this.r[2 - run.axis] < 0;
    this.width = run.b - run.a;
    const from = flip ? run.b : run.a;
    this.o = run.axis === 0 ? [run.plane, 0, from] : [from, 0, run.plane];
  }

  at(u, y, d) {
    return [this.o[0] + this.r[0] * u + this.n[0] * d, y, this.o[2] + this.r[2] * u + this.n[2] * d];
  }

  box(u0, u1, y0, y1, d1, kind, tint, { d0 = 0, seed = 0, edges = false } = {}) {
    const { batch: q, r, n } = this;
    const edge = edges ? [0, 0, 0, 0] : undefined;
    const minus = (v) => v.map((x) => -x);
    q.quad([this.at(u0, y0, d1), this.at(u1, y0, d1), this.at(u1, y1, d1), this.at(u0, y1, d1)], n, kind, tint, { edge, seed, base: -FAR });
    q.quad([this.at(u0, y1, d1), this.at(u1, y1, d1), this.at(u1, y1, d0), this.at(u0, y1, d0)], [0, 1, 0], kind, tint, { seed, base: -FAR });
    q.quad([this.at(u0, y0, d0), this.at(u1, y0, d0), this.at(u1, y0, d1), this.at(u0, y0, d1)], [0, -1, 0], kind, tint, { seed, base: -FAR });
    q.quad([this.at(u0, y0, d0), this.at(u0, y0, d1), this.at(u0, y1, d1), this.at(u0, y1, d0)], minus(r), kind, tint, { seed, base: -FAR });
    q.quad([this.at(u1, y0, d1), this.at(u1, y0, d0), this.at(u1, y1, d0), this.at(u1, y1, d1)], r, kind, tint, { seed, base: -FAR });
  }

  /** A half round over (u, y): the filled part, or a band of `thick` round it. */
  arch(u, y, r0, r1, d, kind, tint, parts = 8) {
    const p = (r, k) => { const a = Math.PI - (Math.PI * k) / parts; return this.at(u + Math.cos(a) * r, y + Math.sin(a) * r, d); };
    for (let k = 0; k < parts; k++) {
      if (r0 <= 0) this.batch.tri([this.at(u, y, d), p(r1, k + 1), p(r1, k)], this.n, kind, tint);
      else this.batch.quad([p(r0, k + 1), p(r1, k + 1), p(r1, k), p(r0, k)].reverse(), this.n, kind, tint, { base: -FAR });
    }
  }
}

function window_(f, u, y, house, dress, rand, icy) {
  const w = 0.5, h = 1.55, trim = house.trim ?? dress.trim;
  const arched = house.seed > 0.4;
  const seed = rand();
  f.batch.quad([f.at(u - w, y, 0.025), f.at(u + w, y, 0.025), f.at(u + w, y + h, 0.025), f.at(u - w, y + h, 0.025)], f.n, KIND.glass, [1, 1, 1], { edge: [0, 0, 0, 0], seed, base: -FAR });
  if (arched) {
    f.arch(u, y + h, 0, w, 0.025, KIND.glass, [1, 1, 1]);
    f.arch(u, y + h, w, w + 0.15, 0.06, KIND.trim, trim);
  } else f.box(u - w - 0.2, u + w + 0.2, y + h, y + h + 0.17, 0.12, KIND.trim, trim);
  f.box(u - w - 0.13, u - w, y, y + h, 0.06, KIND.trim, trim);
  f.box(u + w, u + w + 0.13, y, y + h, 0.06, KIND.trim, trim);
  f.box(u - w - 0.25, u + w + 0.25, y - 0.11, y, 0.18, KIND.trim, trim);
  for (const s of [-1, 1]) {
    const c = u + s * (w + 0.13 + 0.29);
    f.box(c - 0.27, c + 0.27, y + 0.02, y + h, 0.055, KIND.shutter, house.shutter, { edges: true, seed });
  }
  if (rand() < dress.flowerBoxes) {
    f.box(u - w, u + w, y, y + 0.2, 0.26, KIND.trim, dress.pot);
    for (let k = 0; k < 6; k++) blob(f.batch, f.at(u - w + 0.12 + k * 0.152, y + 0.27 + rand() * 0.06, 0.15), 0.11 + rand() * 0.035, k % 3 === 1 ? dress.flower : dress.leaf);
  }
  if (icy) icicles(f, u - w - 0.2, u + w + 0.2, y - 0.11, 0.15, rand, 0.2);
}

/** A small ball of eight faces: leaves, a finial. */
function blob(batch, c, r, tint, kind = KIND.leaf, tall = 1) {
  const p = [[r, 0, 0], [0, 0, r], [-r, 0, 0], [0, 0, -r]].map((v) => v.map((x, k) => x + c[k]));
  for (const s of [1, -1]) {
    const tip = [c[0], c[1] + s * r * tall, c[2]];
    for (let k = 0; k < 4; k++) {
      const t = s > 0 ? [p[(k + 1) % 4], p[k], tip] : [p[k], p[(k + 1) % 4], tip];
      batch.tri(t, normalOf(t), kind, tint);
    }
  }
}

function icicles(f, u0, u1, y, d, rand, long) {
  for (let u = u0 + rand() * 0.2; u < u1; u += 0.09 + rand() * 0.34) {
    const l = long * (0.4 + rand() * 0.9), r = 0.022 + 0.03 * rand();
    const t = [f.at(u - r, y, d), f.at(u, y - l, d), f.at(u + r, y, d)];
    f.batch.tri(t, normalOf(t), KIND.trim, [0.86, 0.95, 1.05]);
  }
}

/** Four slopes over a rectangle, meeting in a ridge (or a point), with eaves. */
function hip(batch, x0, z0, x1, z1, y, height, eave, tint) {
  [x0, z0, x1, z1] = [x0 - eave, z0 - eave, x1 + eave, z1 + eave];
  const w = x1 - x0, d = z1 - z0, half = Math.min(w, d) / 2;
  const [a, b] = w >= d ? [[x0 + half, y + height, (z0 + z1) / 2], [x1 - half, y + height, (z0 + z1) / 2]] : [[(x0 + x1) / 2, y + height, z0 + half], [(x0 + x1) / 2, y + height, z1 - half]];
  const c = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
  const put = (p) => { const n = normalOf(p); if (p.length === 3) batch.tri(p, n, KIND.tile, tint); else batch.quad(p, n, KIND.tile, tint); };
  if (w >= d) { put([c[3], c[2], b, a]); put([c[1], c[0], a, b]); put([c[2], c[1], b]); put([c[0], c[3], a]); }
  else { put([c[2], c[1], a, b]); put([c[0], c[3], b, a]); put([c[1], c[0], a]); put([c[3], c[2], b]); }
  batch.quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, -1, 0], KIND.board, [0.7, 0.62, 0.55], { base: -FAR });
}

/** A block of masonry standing free: its four walls. */
function block(batch, x0, z0, x1, z1, y0, y1, tint, seed) {
  const sides = [[0, 1, x1, z0, z1], [0, -1, x0, z0, z1], [2, 1, z1, x0, x1], [2, -1, z0, x0, x1]];
  return sides.map(([axis, sign, plane, a, b]) => {
    const n = axis === 0 ? [sign, 0, 0] : [0, 0, sign];
    batch.quad(corners({ axis, sign, plane }, a, b, y0, y1), n, KIND.wall, tint, { edge: [0, 0, FAR, 0], base: y0 - 20, storey: FAR, seed });
    return new Face(batch, { axis, sign, plane, a, b });
  });
}

function belfry(batch, x, z, y, tall, dress, rand, deep = 1) {
  const h = 1.7, tint = dress.plasters[Math.floor(rand() * dress.plasters.length)];
  const faces = block(batch, x - h, z - h, x + h, z + h, y - deep, y + tall, tint, rand());
  for (const f of faces) {
    f.box(-0.15, 2 * h + 0.15, y + tall - 3.7, y + tall - 3.4, 0.16, KIND.trim, dress.trim);
    f.box(-0.25, 2 * h + 0.25, y + tall - 0.35, y + tall, 0.25, KIND.trim, dress.trim);
    f.batch.quad([f.at(h - 0.55, y + tall - 3.1, 0.03), f.at(h + 0.55, y + tall - 3.1, 0.03), f.at(h + 0.55, y + tall - 1.6, 0.03), f.at(h - 0.55, y + tall - 1.6, 0.03)], f.n, KIND.iron, dress.dark, { base: -FAR });
    f.arch(h, y + tall - 1.6, 0, 0.55, 0.03, KIND.iron, dress.dark);
    f.arch(h, y + tall - 1.6, 0.55, 0.75, 0.08, KIND.trim, dress.trim);
  }
  hip(batch, x - h, z - h, x + h, z + h, y + tall, 2.6, 0.4, dress.tile);
  blob(batch, [x, y + tall + 2.9, z], 0.2, dress.brass, KIND.iron, 1.8);
}

function cypress(batch, x, z, y, tall, dress) {
  const r = tall * 0.11, parts = 7;
  const ring = (k, s, at) => { const a = (k / parts) * Math.PI * 2; return [x + Math.cos(a) * r * s, y + tall * at, z + Math.sin(a) * r * s]; };
  const rows = [[0.55, 0], [1, 0.22], [0.82, 0.55], [0.35, 0.86], [0, 1]];
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let k = 0; k < parts; k++) {
      const [s0, a0] = rows[i], [s1, a1] = rows[i + 1];
      const p = [ring(k + 1, s0, a0), ring(k, s0, a0), ring(k, s1, a1), ring(k + 1, s1, a1)];
      batch.quad(p, normalOf([p[0], p[1], [x, y + tall * a1 + 0.01, z]].map((v, j) => (j < 2 ? v : ring(k + 0.5, Math.max(s1, 0.02), a1)))), KIND.leaf, dress.cypress, { base: -FAR });
    }
  }
}

/** Every ornament: windows, ledges, eaves, and the roofs and towers that stand behind the walls. */
export function dressTown(map, town, dress, { icy = false, seed = 17 } = {}) {
  const rand = random(seed);
  const batch = new Batch();
  // The two wide houses nearest its place carry an area's sundial.
  const away = (h, [x, z]) => { const m = (h.a + h.b) / 2; return h.axis === 0 ? Math.hypot(h.plane - x, m - z) : Math.hypot(m - x, h.plane - z); };
  const dials = new Set(dress.areas.flatMap((a, k) => (a.sundial ? town.houses.filter((h) => h.area === k && h.b - h.a > 5.6 && h.storey < h.top - 5.5).sort((p, q) => away(p, a.sundial) - away(q, a.sundial)).slice(0, 2) : [])));
  for (const house of town.houses) {
    const f = new Face(batch, house);
    const w = f.width, trim = house.trim, top = house.top;
    batch.where = house.area;
    batch.skin = house.skin;
    if (house.low || house.bare || house.base >= top - 1 || (town.heights && w < 0.6)) continue;
    // The eaves, over the whole length: a moulding, then the tiles.
    f.box(0, w, top - 0.62, top - 0.36, 0.1, KIND.trim, trim);
    const out = house.out;
    f.box(0, w, top - 0.36, top - 0.08, Math.min(0.22, out - 0.02), KIND.trim, trim);
    const over = town.heights ? 0.02 : 0.05; // nothing stands higher than the house itself: the tiles come down to the eaves
    const slope = town.heights ? [f.at(-over, top - 0.2, out), f.at(w + over, top - 0.2, out), f.at(w + over, top - 0.004, -0.06), f.at(-over, top - 0.004, -0.06)]
      : [f.at(-over, top - 0.04, out), f.at(w + over, top - 0.04, out), f.at(w + over, top + 1.15, -2), f.at(-over, top + 1.15, -2)];
    const [under, lip] = town.heights ? [top - 0.28, top - 0.2] : [top - 0.12, top - 0.04];
    batch.quad(slope, normalOf(slope), KIND.tile, dress.tile, { edge: [FAR, FAR, 0, FAR] });
    batch.quad([f.at(-over, under, 0), f.at(w + over, under, 0), f.at(w + over, under, out), f.at(-over, under, out)], [0, -1, 0], KIND.board, [0.7, 0.62, 0.55], { base: -FAR });
    batch.quad([f.at(-over, under, out), f.at(w + over, under, out), f.at(w + over, lip, out), f.at(-over, lip, out)], f.n, KIND.tile, dress.tile, { base: -FAR });
    if (icy) icicles(f, 0, w, under, out - 0.02, rand, 0.45);
    // The ledge over the ground floor and the windows over it.
    if (house.storey > top - 1.4) continue;
    if (w > 1 && !house.upper) {
      f.box(0, w, house.storey, house.storey + 0.17, 0.09, KIND.trim, trim);
      if (icy) icicles(f, 0, w, house.storey, 0.07, rand, 0.26);
    }
    const roomy = house.storey <= top - 3.9;
    if (w > 1 && roomy && !house.upper && !dress.areas[house.area].plain) { // the area's own painted band
      f.batch.quad([f.at(0, house.storey + 0.17, 0.02), f.at(w, house.storey + 0.17, 0.02), f.at(w, house.storey + 0.57, 0.02), f.at(0, house.storey + 0.57, 0.02)], f.n, KIND.frieze, [1, 1, 1], { edge: [FAR, FAR, 0, 0], base: -FAR });
    }
    if (w < 2.6) continue;
    const dial = dials.has(house) ? house.storey + 1.05 : null;
    if (dial !== null) sundial(f, w / 2, dial, trim);
    const n = Math.max(1, Math.floor((w - 0.6) / (house.seed > 0.7 ? 3.7 : 2.9)));
    for (let y = Math.max(house.storey + (roomy ? 0.85 : 0.42), house.stand + DECOR_CLEAR + 0.42); y + 2.2 < top - 0.62; y += 3.4) {
      for (let k = 0; k < n; k++) {
        if (rand() < 0.12) continue;
        if (dial !== null && y < dial + 3 && Math.abs((w * (k + 0.5)) / n - w / 2) < 2.7) continue;
        window_(f, (w * (k + 0.5)) / n, y, house, dress, rand, icy);
      }
    }
  }
  batch.where = batch.skin = 0;
  beams(town.slabs, map.boxes, batch);
  for (const t of town.towers) sunTower(batch, t, dress);
  skyline(map, town, dress, rand, batch);
  gardens(map, dress, batch);
  return batch;
}

/** A square panel of painted tiles that tells the time by the sun: the hours round a half circle, a rod's shadow. */
function sundial(f, u, y, trim) {
  const r = 1.4;
  f.batch.quad([f.at(u - r, y, 0.03), f.at(u + r, y, 0.03), f.at(u + r, y + 2 * r, 0.03), f.at(u - r, y + 2 * r, 0.03)], f.n, KIND.dial, [1, 1, 1], { edge: [0, 0, 0, 0], base: -FAR });
  for (const s of [-1, 1]) f.box(u + s * (r + 0.07) - 0.07, u + s * (r + 0.07) + 0.07, y - 0.14, y + 2 * r + 0.14, 0.09, KIND.trim, trim);
  for (const v of [y - 0.14, y + 2 * r]) f.box(u - r, u + r, v, v + 0.14, 0.09, KIND.trim, trim);
  f.box(u - 0.025, u + 0.025, y + 2.02, y + 2.07, 0.28, KIND.iron, [0.35, 0.22, 0.1]);
}

/**
 * The town's own landmark, the sun tower: a plain plastered shaft with a sundial on each wide side and a stair turret where
 * its ground plan has one, an open storey with a lamp in it, a low roof of green tiles, a brass ball. Nothing of it is higher
 * than what stops there.
 */
function sunTower(batch, t, dress) {
  const { wall, band, roof, lamp } = dress.tower, trim = dress.trim;
  const size = (b) => (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]);
  const main = t.blocks.reduce((p, b) => (size(b) > size(p) ? b : p));
  const past = t.blocks.filter((b) => b.max[0] > main.max[0] + 0.5); // the rest of the plan, beside the widest block
  const next = past.length ? past.reduce((p, b) => (size(b) > size(p) ? b : p)) : main;
  const [x0, z0, x1, z1] = [t.x0, main.min[2], t.x1, Math.min(main.max[2], next.max[2])];
  const open = t.top - 7.2, sill = open + 1.1, cornice = t.top - 2.1;
  for (const f of block(batch, x0, z0, x1, z1, t.foot, open, wall, 0.31)) {
    f.box(0, f.width, t.foot + 1.2, t.foot + 1.5, 0.12, KIND.trim, trim);
    f.batch.quad([f.at(0, open - 1.5, 0.02), f.at(f.width, open - 1.5, 0.02), f.at(f.width, open - 0.7, 0.02), f.at(0, open - 0.7, 0.02)], f.n, KIND.trim, band, { base: -FAR });
    f.box(0, f.width, open - 0.3, open, 0.3, KIND.trim, trim);
    sundial(f, f.width / 2, open - 6.2, trim);
    for (let y = t.foot + 4; y < open - 8; y += 5.5) f.batch.quad([f.at(f.width / 2 - 0.2, y, 0.03), f.at(f.width / 2 + 0.2, y, 0.03), f.at(f.width / 2 + 0.2, y + 1.5, 0.03), f.at(f.width / 2 - 0.2, y + 1.5, 0.03)], f.n, KIND.iron, dress.dark, { base: -FAR });
  }
  for (const [a0, b0, a1, b1] of [[x0, z1, main.max[0], main.max[2]], [next.min[0], next.min[2], x1, z0]]) { // the stair turrets
    if (b1 - b0 < 0.4 || a1 - a0 < 0.4) continue;
    for (const f of block(batch, a0, b0, a1, b1, t.foot, open - 2.4, wall, 0.62)) f.box(0, f.width, open - 2.7, open - 2.4, 0.12, KIND.trim, trim);
    hip(batch, a0, b0, a1, b1, open - 2.4, 0.5, 0.15, roof);
  }
  // The open storey: the dark behind, slim posts before it, the lamp between them.
  const deep = 0.9;
  block(batch, x0 + deep, z0 + deep, x1 - deep, z1 - deep, open, cornice, dress.dark, 0.5);
  batch.quad([[x0, open, z1], [x1, open, z1], [x1, open, z0], [x0, open, z0]], [0, 1, 0], KIND.stone, trim, { base: -FAR });
  for (const [axis, sign, plane, a, b] of [[0, 1, x1, z0, z1], [0, -1, x0, z0, z1], [2, 1, z1, x0, x1], [2, -1, z0, x0, x1]]) {
    const f = new Face(batch, { axis, sign, plane, a, b }), n = Math.max(2, Math.round(f.width / 1.7));
    f.box(0, f.width, open, sill, 0, KIND.trim, wall, { d0: -0.3 });
    for (let k = 0; k <= n; k++) { const u = 0.22 + ((f.width - 0.44) * k) / n; f.box(u - 0.22, u + 0.22, sill, cornice - 0.5, 0, KIND.trim, trim, { d0: -0.44 }); }
    f.box(0, f.width, cornice - 0.5, cornice, 0.05, KIND.trim, trim, { d0: -0.5 });
    f.box(-0.3, f.width + 0.3, cornice, cornice + 0.2, 0.3, KIND.trim, trim, { d0: -0.5 });
    f.batch.quad([f.at(f.width / 2 - 0.35, sill + 0.5, -0.6), f.at(f.width / 2 + 0.35, sill + 0.5, -0.6), f.at(f.width / 2 + 0.35, sill + 1.5, -0.6), f.at(f.width / 2 - 0.35, sill + 1.5, -0.6)], f.n, KIND.trim, lamp, { base: -FAR });
  }
  hip(batch, x0, z0, x1, z1, cornice + 0.2, 1.2, 0.3, roof);
  blob(batch, [(x0 + x1) / 2, t.top - 0.42, (z0 + z1) / 2], 0.38, dress.brass, KIND.iron, 1.05);
}

/** Beams under the roofs of the rooms (not in a low one), across their shorter way, in line from one piece of a roof to the next. */
function beams(slabs, boxes, batch) {
  for (const { min, max } of slabs) {
    const [w, d] = [max[0] - min[0], max[2] - min[2]];
    if (w < 0.8 || d < 0.8) continue;
    const floor = Math.max(0, ...boxes.filter((b) => b.max[1] < min[1] - 1 && b.min[0] < max[0] && b.max[0] > min[0] && b.min[2] < max[2] && b.max[2] > min[2]).map((b) => b.max[1]));
    if (min[1] - floor < DECOR_CLEAR + 0.2) continue;
    const axis = w > d ? 0 : 2; // they follow each other along the longer way
    for (let k = Math.ceil((min[axis] + 0.2) / BEAM); k * BEAM < max[axis] - 0.2; k++) {
      const v = k * BEAM, y1 = min[1], y0 = y1 - 0.16, tint = [0.62, 0.5, 0.4];
      const at = (s, y, end) => (axis === 0 ? [v + s * 0.09, y, end ? max[2] : min[2]] : [end ? max[0] : min[0], y, v + s * 0.09]);
      for (const p of [[at(-1, y0, 0), at(1, y0, 0), at(1, y0, 1), at(-1, y0, 1)], [at(1, y0, 0), at(1, y1, 0), at(1, y1, 1), at(1, y0, 1)], [at(-1, y0, 0), at(-1, y1, 0), at(-1, y1, 1), at(-1, y0, 1)]]) {
        const n = normalOf(p), out_ = axis === 0 ? [Math.sign(p[0][0] - v), 0, 0] : [0, 0, Math.sign(p[0][2] - v)];
        const want = p.every((q) => Math.abs(q[1] - y0) < 1e-6) ? [0, -1, 0] : out_;
        const right_ = n[0] * want[0] + n[1] * want[1] + n[2] * want[2] > 0;
        batch.quad(right_ ? p : [...p].reverse(), want, KIND.wood, tint, { base: -FAR });
      }
    }
  }
}

/** Flat beds of earth and grass with a stone edge, painted on the ground a finger over it: nothing to stand behind. */
function gardens(map, dress, batch) {
  for (const [x0, z0, x1, z1] of dress.beds) {
    const under = map.boxes.filter((b) => b.min[1] < 0.01 && b.max[1] < map.bounds.max[1] && b.min[0] <= x0 + 1e-3 && b.max[0] >= x1 - 1e-3 && b.min[2] <= z0 + 1e-3 && b.max[2] >= z1 - 1e-3);
    if (!under.length) continue; // not all on one floor
    const y = Math.max(...under.map((b) => b.max[1])) + 0.012;
    batch.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], KIND.bed, [1, 1, 1], { edge: [0, 0, 0, 0], base: y });
  }
}

/**
 * Roofs, belfries and trees. Where the map's houses have their true heights nothing is added on its own ground, so that
 * nothing drawn hides what can be seen: the rest of the town stands beyond the bounds, a far background.
 */
function skyline(map, town, dress, rand, batch) {
  const { min, max } = map.bounds;
  const limit = max[1];
  const walls = map.boxes.filter((b) => b.max[1] >= limit - 1e-6 && b.min[1] < 0.01);
  const filled = (x, z) => walls.some((b) => x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2]);
  const deep = (x, z, r) => { for (let i = -r; i <= r; i += r / 2) for (let j = -r; j <= r; j += r / 2) if (!filled(x + i, z + j)) return false; return true; };
  const taken = [];
  const free = (x, z, r) => taken.every(([a, b, q]) => Math.hypot(a - x, b - z) > r + q);
  const spots = [];
  if (town.heights) { // round the bounds: far enough that nobody takes it for a place of the map
    const near = 7, far = 34;
    for (let x = min[0] - far; x <= max[0] + far; x += 2.5) for (let z = min[2] - far; z <= max[2] + far; z += 2.5) {
      const off = Math.max(min[0] - x, x - max[0], min[2] - z, z - max[2]);
      if (off >= near) spots.push([x + rand() - 0.5, z + rand() - 0.5, rand() + off / far]);
    }
  }
  else for (let x = min[0] + 4; x < max[0] - 4; x += 2) for (let z = min[2] + 4; z < max[2] - 4; z += 2) spots.push([x + rand(), z + rand(), rand()]);
  spots.sort((a, b) => a[2] - b[2]);
  const beyond = (x, z) => x < min[0] || x > max[0] || z < min[2] || z > max[2];
  const put = (count, r, apart, make) => {
    for (const [x, z] of spots) {
      if (count <= 0) return;
      const out = beyond(x, z);
      if (!free(x, z, apart) || (!out && !deep(x, z, r))) continue;
      taken.push([x, z, apart]);
      make(x, z, out ? 0 : limit);
      count--;
    }
  };
  const more = town.heights ? 2.2 : 1; // the ring round the map is longer than the blocks in it
  put(Math.round(dress.belfries * (town.heights ? 1.6 : 1)), 4.5, 11, (x, z, y) => belfry(batch, x, z, y || 17, 6.5 + rand() * 3.5, dress, rand, y ? 1 : 18));
  put(Math.round(dress.roofs * more), 5, 5.5, (x, z, y) => {
    const w = 3.4 + rand() * 1.4, d = 3.4 + rand() * 1.4, h = y ? 3 + rand() * 4 : 15.5 + rand() * 5;
    const tint = dress.plasters[Math.floor(rand() * dress.plasters.length)];
    const house = { seed: rand(), shutter: dress.shutters[Math.floor(rand() * dress.shutters.length)] };
    for (const f of block(batch, x - w, z - d, x + w, z + d, y ? y - 0.5 : 0, y + h, tint, house.seed)) {
      f.box(0, f.width, y + h - 0.35, y + h, 0.2, KIND.trim, dress.trim);
      if (h > 3.4) for (let k = 0; k < 2; k++) window_(f, (f.width * (k + 0.5)) / 2, y + h - 2.9, house, { ...dress, flowerBoxes: 0 }, rand, false);
    }
    hip(batch, x - w, z - d, x + w, z + d, y + h, Math.min(w, d) * 0.55, 0.5, dress.tile);
    if (rand() < 0.7) for (const f of block(batch, x - 0.4, z - d * 0.5 - 0.3, x + 0.3, z - d * 0.5 + 0.4, y + h, y + h + 2.6, dress.trim, 0)) f.box(-0.06, f.width + 0.06, y + h + 2.4, y + h + 2.6, 0.08, KIND.trim, dress.trim);
  });
  put(Math.round(dress.trees * more), 2, 1.8, (x, z, y) => { for (let k = 0; k < 2; k++) cypress(batch, x + (k - 0.5) * 1.6, z + (rand() - 0.5) * 1.4, y ? y - 0.2 : 8, (y ? 5 : 8) + rand() * 4.5, dress); });
}
