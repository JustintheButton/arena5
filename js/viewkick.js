// How much of a weapon's kick the player's own picture shows, in a game that asks for it (hello.weapons.view_kick), by the numbers
// of a hobby trainer's copy of Valorant's files; nobody else has published any. The picture follows only part of the kick, so the
// later bullets of a spray land above the crosshair; the kick rises over the time to the next bullet instead of at once; and each
// shot makes the picture jump a little and fall back. The aim itself is the game's: at the next bullet everything is where it
// would be without this. Pure: no DOM, no three.js.
import { RIFLE, SIDEARM } from "./weapons.js";

const RAD = Math.PI / 180;

// follow, sights: the share of the kick from the hip and at the eye. every: seconds between two shots. pop: the jump up and aside,
// a share of the kick held between least and most degrees; at: when it is largest, a share of `every`; ends: how it falls back
// (the slopes at both ends; none: a straight line).
const VANDAL = { follow: 0.5, sights: 0.8, every: 0.1026, at: 0.01, pop: [0.15, 0.15], up: [5, 7], side: [0, 2], ends: [-0.0594, -0.2994] };
const CLASSIC = { follow: 0.8, every: 0.1481, at: 0.025, pop: [0.15, 0.15], up: [5, 6], side: [0, 6] };
const NAMED = {
  Phantom: { ...VANDAL, every: 0.0909, up: [5, 6] },
  Spectre: { follow: 0.5, every: 0.075, at: 0.05, pop: [0.15, 0.15], up: [4, 6], side: [0, 6], ends: [-0.0371, -0.1722] },
  Operator: { follow: 0.5, every: 1.6667, at: 0.025, pop: [1.25, 0.75], up: [3, 6], side: [0.5, 6] },
  Ghost: { ...CLASSIC, up: [8, 6] },
  Sheriff: { follow: 0.8, every: 0.25, at: 0.025, pop: [0.5, 0.25], up: [8, 6], side: [0, 6] },
};

/** The numbers of the gun in hand: `gun` one of the other guns ({name}) or null for the game's own; null for the knife. */
export const kickOf = (weapon, gun = null) => (gun ? NAMED[gun.name] ?? null : weapon === RIFLE ? VANDAL : weapon === SIDEARM ? CLASSIC : null);

/** The share of its kick the picture follows, sights: 0 from the hip to 1 at the eye. */
export const followOf = (kick, sights = 0) => kick.follow + ((kick.sights ?? kick.follow) - kick.follow) * sights;

/** What is left over, [yaw, pitch]: how far from the middle of the picture the next bullet goes. at: the kick now. */
export const restOf = (kick, sights, at) => at.map((v) => (kick ? (1 - followOf(kick, sights)) * v : 0));

/** How far the jump is, 0 to 1 of its largest, at t (0 to 1) of the time to the next shot. */
export function popAt(kick, t) {
  if (t <= 0 || t >= 1) return 0;
  if (t < kick.at) return t / kick.at;
  const width = 1 - kick.at, u = (t - kick.at) / width;
  if (!kick.ends) return 1 - u;
  const [a, b] = kick.ends.map((m) => (m * width) / kick.pop[0]);
  return (2 * u ** 3 - 3 * u * u + 1) + (u ** 3 - 2 * u * u + u) * a + (u ** 3 - u * u) * b;
}

const jump = (kickDeg, [least, most]) => (kickDeg < 0 ? -1 : 1) * Math.max(Math.min(Math.abs(kickDeg), most), least) * RAD;

/** How far `deg` from the middle of the picture is, in its pixels: fov its angle up and down (degrees), height its height. */
export const errorPixels = (deg, fov, height) => (Math.tan(deg * RAD) / Math.tan((fov * RAD) / 2)) * (height / 2);

export class ViewKick {
  constructor() {
    this.since = Infinity;
    this.from = [0, 0];
    this.at = [0, 0];
  }

  /**
   * One frame: what to add to the aim for the picture, [yaw, pitch] in radians. yaw, pitch: the kick now (the snap's); kick: kickOf;
   * sights: 0 to 1; shot: the player fired in this frame; still: without the jump (prefers-reduced-motion).
   */
  update(dt, yaw, pitch, kick, sights = 0, shot = false, still = false) {
    if (!kick) {
      this.since = Infinity;
      this.at = [yaw, pitch];
      return [yaw, pitch];
    }
    if (shot) {
      this.from = this.at;
      this.since = dt / 2; // it was fired some time since the last frame
    } else this.since += dt;
    const t = Math.min(1, this.since / kick.every);
    this.at = [yaw, pitch].map((v, k) => this.from[k] + (v - this.from[k]) * t);
    const share = followOf(kick, sights), pop = still ? 0 : popAt(kick, t);
    return [this.at[0] * share + (yaw === 0 && kick.side[0] === 0 ? 0 : jump(yaw / RAD, kick.side) * kick.pop[1] * pop),
      this.at[1] * share + jump(pitch / RAD, kick.up) * kick.pop[0] * pop];
  }
}
