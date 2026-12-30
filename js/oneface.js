// Boxes of a map may overlap with faces in one plane (two floors of one height, a low wall inside a block): drawn twice,
// the two flicker through one another. Here each stretch of such a plane gets one owner. Pure geometry.

const SAME = 0.005; // m: planes nearer to one another than this are one

/** A rectangle [a0, b0, a1, b1] without the holes, as rectangles. */
export function without(rect, holes) {
  let left = [rect];
  for (const [p0, q0, p1, q1] of holes) {
    left = left.flatMap(([a0, b0, a1, b1]) => {
      const [c0, d0, c1, d1] = [Math.max(a0, p0), Math.max(b0, q0), Math.min(a1, p1), Math.min(b1, q1)];
      if (c1 - c0 < 1e-4 || d1 - d0 < 1e-4) return [[a0, b0, a1, b1]];
      return [[a0, b0, c0, b1], [c1, b0, a1, b1], [c0, b0, c1, d0], [c0, d1, c1, b1]].filter(([x0, y0, x1, y1]) => x1 - x0 > 1e-4 && y1 - y0 > 1e-4);
    });
  }
  return left;
}

/**
 * Who draws a stretch that several boxes share: a wall up to the roofs (full) before anything else, then the box with
 * the smaller plan (a landing before the square around it), then the first in the list.
 */
export function onePlane(boxes, full) {
  const rank = new Map(boxes.map((b, i) => [b, [full(b) ? 0 : 1, (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]), i]]));
  const before = (p, q) => { const [a, b] = [rank.get(p), rank.get(q)]; const k = a.findIndex((v, n) => v !== b[n]); return a[k] < b[k]; };
  const touch = (p, q, k) => p.min[k] < q.max[k] - 1e-4 && p.max[k] > q.min[k] + 1e-4;
  const owners = (box, axis, end) => boxes.filter((q) => q !== box && Math.abs(q[end][axis] - box[end][axis]) < SAME && [0, 1, 2].every((k) => k === axis || touch(q, box, k)) && before(q, box));
  return {
    /** The parts [x0, z0, x1, z1] of a box's top (end "max") or underside ("min") that it draws itself. */
    level: (box, end) => without([box.min[0], box.min[2], box.max[0], box.max[2]], owners(box, 1, end).map((q) => [q.min[0], q.min[2], q.max[0], q.max[2]])),
    /** The parts of a side's piece (ascentartplan.js openSides) that its box draws itself. */
    side: (box, piece) => {
      const o = 2 - piece.axis;
      return without([piece.a, piece.y0, piece.b, piece.y1], owners(box, piece.axis, piece.sign > 0 ? "max" : "min").map((q) => [q.min[o], q.min[1], q.max[o], q.max[1]]))
        .map(([a, y0, b, y1]) => ({ ...piece, a, b, y0, y1 }));
    },
  };
}
