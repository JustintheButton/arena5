// What the minimap may say beyond the team's own places: how far each of them sees (a wedge cut off by the walls), which
// enemies one of them sees now, and where one was seen last. The page is sent everybody's place; an enemy goes on the map
// only when a living player of the team has them in view with nothing between, or an ability of the team's shows them.
// Pure: no DOM. The minimap asks for it at most TIMES_A_SECOND.
import { sightClear } from "./abilities.js";
import { thingsOf, touched } from "./agents.js";
import { blockers, meetsBox } from "./phaseview.js";
import { teamOf } from "./protocol.js";

export const TIMES_A_SECOND = 10;
export const REMEMBERED = 4; // seconds the last seen place stays
const RAYS = 28;
const FAR = 45; // metres a wedge is drawn
const CLOUDS = ["jett_cloud", "dark_cloud"];
const DEG = Math.PI / 180;

export const eyeOf = (p, body) => [p.pos[0], p.pos[1] + body.stand_eye + (body.crouch_eye - body.stand_eye) * (p.crouch ?? 0), p.pos[2]];

/** How far a level ray from x, z along dx, dz (length 1) goes before one of the boxes [x0, z0, x1, z1]; `far` when none is met. */
export function reach(rects, x, z, dx, dz, far) {
  let best = far;
  for (const [x0, z0, x1, z1] of rects) {
    let near = 0, end = best;
    if (dx !== 0) {
      const a = (x0 - x) / dx, b = (x1 - x) / dx;
      near = Math.max(near, Math.min(a, b));
      end = Math.min(end, Math.max(a, b));
    } else if (x < x0 || x > x1) continue;
    if (dz !== 0) {
      const a = (z0 - z) / dz, b = (z1 - z) / dz;
      near = Math.max(near, Math.min(a, b));
      end = Math.min(end, Math.max(a, b));
    } else if (z < z0 || z > z1) continue;
    if (near <= end && near > 0) best = near;
  }
  return best;
}

/** The boxes that stand in the way at a height, as rectangles on the floor. */
export const inTheWay = (map, y) => map.boxes.filter((b) => b.min[1] < y && b.max[1] > y).map((b) => [b.min[0], b.min[2], b.max[0], b.max[2]]);

/** The outline of what somebody at `eye` looking along `yaw` sees, [[x, z], ...], the eye first. fov: degrees, side to side. */
export function wedge(rects, eye, yaw, fov, { rays = RAYS, far = FAR } = {}) {
  const out = [[eye[0], eye[2]]];
  for (let k = 0; k <= rays; k++) {
    const a = yaw + (0.5 - k / rays) * fov * DEG;
    const [dx, dz] = [-Math.sin(a), -Math.cos(a)];
    const d = reach(rects, eye[0], eye[2], dx, dz, far);
    out.push([eye[0] + d * dx, eye[2] + d * dz]);
  }
  return out;
}

/** The clouds that stand now: {pos, radius}. */
export function cloudsOf(frame, agents) {
  const own = CLOUDS.flatMap((name) => thingsOf(frame, agents, name)).filter((t) => t.age >= 0).map((t) => ({ pos: t.pos, radius: t.radius }));
  return own.filter((c) => c.radius > 0);
}

/** Whether a point lies behind a round cloud for somebody at `eye`. */
export function clouded(eye, at, { pos, radius }) {
  const d = at.map((v, k) => v - eye[k]);
  const long = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  const t = long === 0 ? 0 : Math.max(0, Math.min(1, d.reduce((s, v, k) => s + v * (pos[k] - eye[k]), 0) / long));
  return Math.hypot(...eye.map((v, k) => v + t * d[k] - pos[k])) < radius;
}

/** What else stands in the way now, besides the map and the clouds: doors as far as they are down, Sage's ice, fire. [[min, max], ...]. */
export const shutOff = (frame, hello) => (hello.agents ? blockers(frame, hello).boxes : []);

/** Whether `p` has `other` in view: in front of them, no wall, no cloud and nothing of `shut` (shutOff) between. near: how far a nearsighted player sees, or null. */
export function sees(map, body, fov, p, other, clouds, near = null, shut = []) {
  const eye = eyeOf(p, body);
  const away = [other.pos[0] - eye[0], other.pos[2] - eye[2]];
  const flat = Math.hypot(...away);
  if (near !== null && flat > near) return false;
  if (flat > 0.5 && (-Math.sin(p.yaw) * away[0] - Math.cos(p.yaw) * away[1]) / flat < Math.cos((fov / 2) * DEG)) return false;
  const head = eyeOf(other, body);
  const chest = [other.pos[0], (other.pos[1] + head[1]) / 2, other.pos[2]];
  return [head, chest].some((at) => sightClear(map, eye, at) && !clouds.some((c) => clouded(eye, at, c)) && !shut.some(([min, max]) => meetsBox(eye, at, min, max)));
}

/** Whether a flash has a player all white now. */
const blinded = (frame, i) => (frame.abilities?.players?.[i]?.[2] ?? 0) > 0;

const NEAR = 5; // metres: about what a nearsighted player still makes out

/**
 * Whether the player may be told where the planted device is. The attackers know, and so does somebody only watching; a
 * defender not before they or a living team-mate have had it in sight this round. Its light and its beep stay in the world.
 */
export class DeviceKnown {
  constructor(hello) {
    this.hello = hello;
    this.fov = hello.rules.hfov_deg ?? 103;
    this.round = null;
    this.found = false;
  }

  /** slot: whose eyes, or null for somebody who only watches. */
  update(frame, slot) {
    const o = frame.objective;
    const { hello } = this;
    const round = `${frame.score}`;
    if (round !== this.round || !o?.planted) {
      this.round = round;
      this.found = false;
    }
    if (!o?.planted || !o.device) return false;
    if (slot === null || slot === undefined || teamOf(hello, slot) === o.attacker) return true;
    if (this.found) return true;
    const clouds = cloudsOf(frame, hello.agents), shut = shutOff(frame, hello);
    const lying = { pos: o.device, crouch: 1 }; // seen as something of about a crouching player's height is
    this.found = frame.players.some((p, i) => p.alive && teamOf(hello, i) === teamOf(hello, slot) && !blinded(frame, i)
      && sees(hello.map, hello.body, this.fov, p, lying, clouds, touched(frame, i).near > 0 ? NEAR : null, shut));
    return this.found;
  }
}

export class TeamSight {
  constructor(hello) {
    this.hello = hello;
    this.fov = hello.rules.hfov_deg ?? 103;
    this.last = new Map(); // by enemy slot: {pos, tick, seen}
    this.round = null;
    this.at = -Infinity;
    this.looks = new Map(); // by the team's slots: {at, enemies, points}
    this.wedges = [];
    this.clouds = [];
    this.shut = [];
    this.rects = new Map(); // by height, a tenth of a metre
    sightClear(hello.map, [0, 1, 0], [0, 2, 0]); // the walls are put in order once, now and not in the first drawn frame
  }

  walls(y) {
    const key = Math.round(10 * y);
    if (!this.rects.has(key)) {
      if (this.rects.size > 60) this.rects.clear();
      this.rects.set(key, inTheWay(this.hello.map, key / 10));
    }
    return this.rects.get(key);
  }

  /**
   * Looks again when it is time. slot: whose team. Each of the team looks TIMES_A_SECOND, one after the other, so that no
   * drawn frame carries all of it; an enemy in view is followed on every frame. wedges: {slot, points}.
   */
  update(frame, slot, now) {
    const { hello } = this;
    const team = teamOf(hello, slot);
    const round = `${frame.score}|${team}`;
    if (round !== this.round || now < this.at) { // a new round, or another side: nothing seen counts any more
      this.round = round;
      this.last.clear();
      this.looks.clear();
      this.at = -Infinity;
    }
    const mates = [];
    frame.players.forEach((p, i) => {
      if (p.alive && teamOf(hello, i) === team) mates.push(i);
      else this.looks.delete(i);
    });
    this.clouds = cloudsOf(frame, hello.agents);
    this.shut = shutOff(frame, hello);
    const step = 1 / (TIMES_A_SECOND * Math.max(1, mates.length));
    const due = Math.min(mates.length, Math.floor((now - this.at) / step + 1e-6));
    if (due > 0) {
      this.at = now;
      const waiting = mates.sort((a, b) => (this.looks.get(a)?.at ?? -Infinity) - (this.looks.get(b)?.at ?? -Infinity)); // the longest ago first
      for (const i of waiting.slice(0, due)) this.looks.set(i, this.look(frame, i, team, now));
    }
    this.wedges = [...this.looks].map(([i, l]) => ({ slot: i, points: l.points }));
    frame.players.forEach((other, i) => {
      if (teamOf(hello, i) === team) return;
      if (!other.alive) this.last.delete(i);
      else if (touched(frame, i).outlined || [...this.looks.values()].some((l) => l.enemies.has(i))) this.last.set(i, { pos: [...other.pos], tick: frame.tick, seen: true });
      else if (this.last.has(i)) this.last.get(i).seen = false;
    });
    return this;
  }

  /** One player's look round: the wedge, and which enemies are in it. */
  look(frame, i, team, now) {
    const { hello } = this;
    const p = frame.players[i];
    const eye = eyeOf(p, hello.body);
    const near = blinded(frame, i) ? 0 : touched(frame, i).near > 0 ? NEAR : null; // all white: they see nobody
    const enemies = new Set();
    frame.players.forEach((other, k) => {
      if (other.alive && teamOf(hello, k) !== team && sees(hello.map, hello.body, this.fov, p, other, this.clouds, near, this.shut)) enemies.add(k);
    });
    const across = this.shut.filter(([min, max]) => min[1] < eye[1] && max[1] > eye[1]).map(([min, max]) => [min[0], min[2], max[0], max[2]]);
    return { at: now, enemies, points: wedge([...this.walls(eye[1]), ...across], eye, p.yaw, this.fov, near === null ? {} : { far: near }) };
  }

  /** The enemies to draw: {slot, pos, seen, share} (share: 1 when just lost, 0 when forgotten). */
  enemies(tick) {
    const out = [];
    for (const [slot, e] of this.last) {
      const age = (tick - e.tick) / this.hello.tick_rate;
      if (e.seen || age < REMEMBERED) out.push({ slot, pos: e.pos, seen: e.seen, share: e.seen ? 1 : 1 - age / REMEMBERED });
    }
    return out;
  }
}
