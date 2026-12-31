// A map with floors at heights (stairs, raised sites, a walk above a passage), seen from above: every floor in silver, the
// higher the lighter, the walls left dark. A flat map keeps the older picture (walls light on a dark floor): on this one
// nearly every box is a floor, and that picture would show nothing but walls.

import { boxKinds } from "./placelook.js";

const SHARE = 0.25; // of the ground under low boxes: from there on the boxes are floors, not covers

/** Whether the map's boxes are floors: a map with heights. */
export function hasHeights(map) {
  const { min, max } = map.bounds;
  let low = 0;
  for (const b of map.boxes) {
    if (b.min[1] > min[1] + 0.05 && !isWall(map, b)) return true; // something one walks under
    if (!isWall(map, b)) low += (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]);
  }
  return low > SHARE * (max[0] - min[0]) * (max[2] - min[2]);
}

function isWall(map, box) {
  return box.max[1] - map.bounds.min[1] >= 0.9 * (map.bounds.max[1] - map.bounds.min[1]);
}

/** The silver of a floor at a height, 0 the lowest and 1 the highest of the map. */
export function floorShade(share, strength = 1) {
  const k = Math.max(0, Math.min(1, share));
  const c = Math.round(78 + 118 * k);
  return `rgba(${c}, ${c + 3}, ${c + 9}, ${(strength * (0.72 + 0.2 * k)).toFixed(3)})`;
}

/**
 * Paints it: at(x, z) -> [px, py]. The walls' places are cleared to `wall` (a CSS colour) whatever lay there. Boxes go from
 * the lowest to the highest, so what is seen is what one would stand on, coming from above. On a map that says what its boxes
 * are, a low wall is a wall here too, and a roof (a piece of wall that hangs in the air) is left out: one sees what is under it.
 */
export function paintFloors(g, map, at, { wall = "rgba(12, 13, 15, 0.62)", strength = 1 } = {}) {
  const rect = (b) => {
    const [x0, y0] = at(b.min[0], b.min[2]);
    const [x1, y1] = at(b.max[0], b.max[2]);
    return [x0, y0, x1 - x0, y1 - y0];
  };
  const kinds = boxKinds(map);
  const built = (b) => kinds?.get(b) === "solid";
  const hangs = (b) => b.min[1] > map.bounds.min[1] + 0.05;
  const floors = map.boxes.filter((b) => !isWall(map, b) && !built(b)).sort((a, b) => a.max[1] - b.max[1]);
  const top = Math.max(1, ...floors.map((b) => b.max[1]));
  const base = map.bounds.min[1];
  const paint = (r, color) => {
    g.clearRect(...r); // silver over silver would add up
    g.fillStyle = color;
    g.fillRect(...r);
  };
  paint(rect(map.bounds), floorShade(0, strength));
  for (const b of floors) paint(rect(b), floorShade((b.max[1] - base) / (top - base), strength));
  for (const b of map.boxes) if ((isWall(map, b) || built(b)) && !(kinds && hangs(b))) paint(rect(b), wall);
}

const EASE = 16; // a second: how fast a step is caught up with, as by a spring that does not swing over
const STEP = 0.62; // metres: a rise or a drop larger than this is no step (a new place, a fall)
const CAUGHT = 0.03; // metres: who was coming down and is this much higher has caught an edge (the core's air_edge_catch)

/**
 * Stairs without shaking: the game puts a body a stair higher or lower from one tick to the next; the picture follows in a
 * eighth of a second. One value a player, added to the height it is drawn at.
 */
export class StepEase {
  constructor() {
    this.reset();
  }

  reset() {
    this.last = [];
    this.off = [];
    this.pace = []; // how fast each `off` changes now, m/s: up a stair the picture climbs evenly, not once a step
    this.flew = [];
    this.falls = []; // whether the last picture of a flight went down
  }

  /** The heights to add this picture, by slot. */
  update(players, dt) {
    players.forEach((p, i) => {
      const y = p.pos[1];
      const was = this.last[i];
      // The exact motion of a critically damped spring over dt.
      const x = this.off[i] ?? 0, b = (this.pace[i] ?? 0) + EASE * x, less = Math.exp(-EASE * dt);
      this.off[i] = (x + b * dt) * less;
      this.pace[i] = (this.pace[i] ?? 0) * less - EASE * b * dt * less;
      const stands = p.standing ?? p.on_ground;
      if (was !== undefined && p.alive && stands) {
        const d = y - was;
        const jump = Math.abs(d);
        // On the ground the height changes only by steps; anything larger is another place. A take-off and the last of a
        // landing are drawn as they are, but not an edge caught on the way down: that lifts the body like a step.
        const caught = this.falls[i] && d > CAUGHT && d < STEP;
        if (this.flew[i] && !caught) this.flew[i] = false;
        else if (jump > 1e-4 && jump < STEP) this.off[i] = Math.max(-STEP, Math.min(STEP, this.off[i] - d));
        else if (jump >= STEP) this.off[i] = this.pace[i] = 0;
        this.flew[i] = this.falls[i] = false;
      } else if (was !== undefined && p.alive) { // a picture between the tick in the air and the one on the edge
        const d = y - was;
        if (this.falls[i] && d > CAUGHT && d < STEP) this.off[i] -= d;
        else if (d !== 0) this.falls[i] = d < 0;
      }
      if (!stands) this.flew[i] = true;
      this.last[i] = y;
      if (Math.abs(this.off[i]) < 1e-3 && Math.abs(this.pace[i]) < 0.02) this.off[i] = this.pace[i] = 0;
    });
    return this.off;
  }
}
