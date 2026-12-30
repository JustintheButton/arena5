// Omen's Dark Cover while it is being aimed (the picture of it: phaseview.js; the keys: agentkeys.js). As in Valorant: the key
// puts the orb in his hand and him into a phased world, a marker stands in the way he looks at a distance of its own, at any
// height; holding fire takes it farther away, holding the right button nearer, the key again throws the orb to it, the reload
// key changes between the phased world and the usual picture. The cloud then falls to what is under it (core agents.cpp
// dark_rest). Pure: no DOM, no three.js. Every number of the marker is here; metres and seconds.
import { mapCell } from "./smokemap.js";

export const FOLLOW = true; // the phased picture is taken from behind the marker and travels with it (the wiki); false: from his own eyes
export const RANGE = 80; // the core's DARK_RANGE (the wiki)
export const RADIUS = 4.1; // ...and DARK_RADIUS (the wiki)
export const BEHIND = 10; // how far behind the marker the picture is taken from: the whole ball is in it (chosen: no source says)
export const FIRST = 10; // where the marker stands when the orb comes to hand (chosen)
export const LEAST = 2; // ...and the nearest it comes (chosen)
const SPEED = [12, 40]; // how fast it moves, at first and once the button has been down for a while (chosen)
const QUICKENS = 0.8; // that while (chosen)
export const STEP = 0.3; // the heights' step in the number sent, the core's DARK_STEP
const SLACK = 0.45; // the core's DARK_SLACK: this far inside a surface still counts as on it
const EASE = 12; // a second: the camera after the marker
const EDGE = 0.1; // the marker keeps this far inside the map's bounds

/**
 * The ground a point belongs to (core stand_at): the highest surface with room for somebody `tall` up to it, else the lowest
 * above it (it lies under the floor), else null (inside a wall). Box tops and the bounds' floor; a wall as high as the map is none.
 */
export function groundAt(map, tall, [x, y, z]) {
  const { min, max } = map.bounds;
  const here = map.boxes.filter((b) => x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2]);
  let [under, over] = [null, null];
  for (const g of [min[1], ...here.map((b) => b.max[1])]) {
    if (g >= max[1] - 0.5 || here.some((b) => g < b.max[1] && g + tall > b.min[1])) continue;
    if (g <= y + SLACK) under = Math.max(under ?? g, g);
    else over = Math.min(over ?? g, g);
  }
  return under ?? over;
}

/** The number that names a place in the air for the core (agents.h dark_place): a cell of the smoke map's grid, and over it the height. */
export function placeCode(map, cell, [x, y, z]) {
  const { min, max } = map.bounds;
  const cells = mapCell(map.bounds, cell, 1e9, 1e9) + 1;
  const high = Math.min(max[1], Math.max(min[1], y)) - min[1];
  return mapCell(map.bounds, cell, x, z) + cells * (1 + Math.round(high / STEP));
}

export class PhaseAim {
  constructor() {
    this.map = null;
    this.barred = false; // before the barriers fall and after the round: no aiming (play.js)
    this.open();
  }

  /** A hello: its map, the grid's cell, a standing body's height. */
  setup(hello) {
    this.map = hello.agents && hello.abilities?.smoke_map_cell ? hello.map : null;
    this.cell = hello.abilities?.smoke_map_cell;
    this.tall = hello.body?.stand_height ?? 1.8;
    this.open();
  }

  /** The orb comes to hand: the marker is at its first place, the picture the phased one. */
  open() {
    this.distance = FIRST;
    this.normal = false; // the usual picture of the world, with the marker in it
    this.at = null; // [x, y, z] of the marker, from the newest picture
    this.eye = null; // ...and where that picture is taken from
    this.trail = null; // the camera's own distance and its own lift, eased
    this.rest();
  }

  /** Nothing is held down. */
  rest() {
    this.farther = this.nearer = false;
    this.pressed = 0;
  }

  /** How far one may aim from `eye` along `dir`: the range, the map's outer walls and its top. */
  limit(eye, dir) {
    const { min, max } = this.map.bounds;
    let far = RANGE;
    for (const k of [0, 1, 2]) {
      if (dir[k] > 1e-6) far = Math.min(far, (max[k] - EDGE - eye[k]) / dir[k]);
      else if (dir[k] < -1e-6 && k !== 1) far = Math.min(far, (min[k] + EDGE - eye[k]) / dir[k]); // downward the ground stops it, below
    }
    return Math.max(0, far);
  }

  /** One picture: eye [x, y, z] and the view of the player's own body. Sets `at` and `eye`. */
  update(dt, eye, yaw, pitch) {
    if (!this.map) return;
    const c = Math.cos(pitch);
    const dir = [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
    const limit = this.limit(eye, dir);
    const way = Number(this.farther) - Number(this.nearer);
    if (way === 0) this.pressed = 0;
    else {
      const speed = SPEED[0] + (SPEED[1] - SPEED[0]) * Math.min(1, this.pressed / QUICKENS);
      this.distance = Math.max(LEAST, Math.min(limit, Math.min(this.distance, limit) + way * speed * dt));
      this.pressed += dt;
    }
    const far = Math.min(this.distance, limit);
    const at = eye.map((v, k) => v + dir[k] * far);
    const ray = at[1];
    at[1] = Math.max(at[1], groundAt(this.map, this.tall, at) ?? this.map.bounds.min[1]); // never under the floor: it slides along it
    this.at = at;
    // The camera: always as far behind the marker along the view (behind his own back for one nearer than that), so that the
    // whole ball is in the picture; lifted with the marker where the ground lifts it.
    const goal = [far - BEHIND, at[1] - ray];
    const k = 1 - Math.exp(-EASE * dt);
    this.trail = this.trail ? this.trail.map((v, i) => v + (goal[i] - v) * k) : goal;
    const [along, lift] = FOLLOW ? this.trail : [0, 0];
    const share = Math.min(1, Math.abs(along) / 6);
    this.eye = eye.map((v, i) => v + dir[i] * along + (i === 1 ? lift * share : 0));
  }

  /** What to tell the core: the marker's place, or null before a picture has shown it. */
  code() {
    return this.map && this.at ? placeCode(this.map, this.cell, this.at) : null;
  }
}
