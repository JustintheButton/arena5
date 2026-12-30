// Looking down the sights: what the player's own picture does while they hold the button for it. In a game without sights of
// its own the picture alone: the shots, the speed and the spread are what they are without it. In a game with them
// (hello.weapons.sights) the game is told too (weapons.js fireKey), and the picture goes by its numbers: the rifle's alone, in
// a straight line up and down. A scope (weapons.js isScope) has a second step, twice as near, and comes down for a while after
// each shot. Pure: no DOM, no three.js.
import { KNIFE, RIFLE, SIDEARM } from "./weapons.js";

/** How much nearer the picture is, by weapon. */
export const ZOOM = { [RIFLE]: 1.25, [SIDEARM]: 1.15 };
const UP = 0.16; // seconds to bring the weapon up to the eye...
const DOWN = 0.12; // ...and to let it down again

export class Sights {
  constructor() {
    this.rule = null; // the game's own sights: {zoom, up, down, lock}
    this.step = 1; // 2: a scope's second step
    this.locked = 0; // seconds a shot keeps them down for
    this.share = 0; // 0: from the hip, 1: at the eye
    this.weapon = RIFLE;
  }

  /**
   * One frame. held: the button is down and the hands are free for it; p: the player ({weapon, draw_left, reload_left,
   * alive}) or null when the picture is not their own; still: without the movement (prefers-reduced-motion).
   */
  update(dt, held, p, still = false) {
    if (this.locked > 0) {
      this.locked -= dt;
      held = false;
    }
    const weapon = p?.weapon ?? RIFLE;
    const ready = Boolean(p?.alive) && (this.rule ? weapon === RIFLE : weapon !== KNIFE) && !(p.draw_left > 0) && !(p.reload_left > 0);
    if (!p?.alive) this.share = 0; // another's eyes, or none: no zoom left over from before
    else if (held && ready) {
      this.weapon = weapon;
      this.share = still ? 1 : Math.min(1, this.share + dt / (this.rule?.up ?? UP));
    } else this.share = still ? 0 : Math.max(0, this.share - dt / (this.rule?.down ?? DOWN));
    return this;
  }

  /** The player's own shot. */
  shot() {
    this.locked = this.rule?.lock ?? 0;
  }

  /** How far up the weapon is, eased: 0 to 1. */
  get up() {
    return this.share * this.share * (3 - 2 * this.share);
  }

  /** How many times nearer the picture is. A mouse move turns the view by so much less: on the screen it goes as far as ever. */
  get zoom() {
    return this.rule ? 1 + (this.rule.zoom * this.step - 1) * this.share : 1 + (ZOOM[this.weapon] - 1) * this.up;
  }
}

/** The field of view (degrees, up and down) with the picture `zoom` times nearer. */
export function zoomedFov(fov, zoom) {
  return zoom === 1 ? fov : (Math.atan(Math.tan((fov * Math.PI) / 360) / zoom) * 360) / Math.PI;
}
