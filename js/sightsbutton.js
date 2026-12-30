// The button for the sights: whether the player has them up. In a game with sights of its own a press may keep them up until
// the next one (stays: a scope always, the rifle's if the player asked for that); else they are up while the button is down.
// What takes the gun out of the hands brings them down: kept ones for good, held ones until the gun is back; a dash both, so
// that after it only a new press brings them up. Pure: play.js gives it the button and the snaps.

/**
 * Whether something other than a weapon has the hands, by the newest snap: an ability in hand or just used (busy: also the dash
 * and its 0.2 s after), Omen on his way, a player standing up again. agent: agents.js agentRow, or null; busy in seconds.
 */
export function handsTaken(agent, busy = 0) {
  return busy > 0 || Boolean(agent && (agent.held >= 0 || agent.dashing || agent.lock > 0));
}

export class SightsButton {
  constructor() {
    this.reset();
  }

  /** The keys are let go, a new game: down. */
  reset() {
    this.up = false;
    this.step = 1; // a scope's: 2 the nearer one
    this.pressed = false; // the button itself
    this.dashing = false;
    this.gun = null;
  }

  /** The button went down. scope: the gun in hand has one, with its second step. */
  press(stays, scope) {
    this.pressed = true;
    const more = stays && scope && this.up && this.step === 1; // the hip, the scope, the scope's second step, the hip
    this.step = more ? 2 : 1;
    this.up = !stays || more || !this.up;
  }

  /** ...and up. */
  letGo(stays) {
    this.pressed = false;
    if (!stays) this.up = false;
  }

  /**
   * Every snap of a living player. gun: which rifle is theirs; away: it is not in the hands (another weapon, a reload,
   * handsTaken, the use key at work), or a round begins; dashing: Jett's Tailwind.
   */
  seen({ stays, gun = null, away = false, dashing = false }) {
    const begins = dashing && !this.dashing, other = gun !== this.gun;
    this.dashing = dashing;
    this.gun = gun;
    if (begins || (stays ? away || other : !this.pressed)) this.up = false;
  }
}
