// What the keys and the mouse do with an agent's abilities, as in Valorant: a key takes the ability in hand, a click uses it, the
// right button does its other way, the same key again or a weapon puts it away. Some need no hand and act on the key. What it
// says to the game is an ability's index and a number (core agents.h: -1 in the hand, -2 away, -3 let go, 0 or more used).
// Pure: no DOM; play.js gives it the keys and the snaps.
import { ABILITIES } from "./agents.js";

export const EQUIP = -1;
export const AWAY = -2;
export const RELEASE = -3;
export const DRAW_MS = 900; // the bow, from the click to its full draw
const TRUST_MS = 350; // how long the hand is taken for what was asked before a snap says so
const KNIVES = 1;
const FURY = 2;

const at = (name) => {
  for (let agent = 0; agent < ABILITIES.length; agent++) {
    const index = ABILITIES[agent].findIndex(([id]) => id === name);
    if (index >= 0) return `${agent}/${index}`;
  }
  return null;
};
const set = (...names) => new Set(names.map(at));
const AT_ONCE = set("cloudburst", "updraft", "tailwind", "run_it_back"); // on the key, no hand
const BEGINS = set("blade_storm", "hunters_fury"); // the key itself begins it
const BOWS = set("shock_bolt", "recon_bolt");
const ON_MAP = set("from_the_shadows");
const PHASED = at("dark_cover"); // aimed in a world of its own (phaseaim.js): the buttons move its marker, its key throws
const TWO_WAYS = set("healing_orb", "hot_hands", "curveball"); // the right button is the second way
const STEERED = set("blaze");
const TURNED = set("barrier_orb"); // its own key turns it by a quarter, the mouse as far as one likes while the right button is down
const COUNTS = 300; // of the mouse for a quarter turn of the wall
const CLOUD = at("cloudburst");
const KNIFE = at("blade_storm");

export class AgentKeys {
  /** say(index, dist): tells the game; openMap(index), closeMap(): the map Omen chooses on; phase: his smoke's marker (phaseaim.js PhaseAim). */
  constructor({ say, openMap = () => {}, closeMap = () => {}, phase = null }) {
    this.say = say;
    this.phase = phase;
    this.barred = false; // the barriers stand, or the round is over: the bow is held and its bounces set, its string stays (play.js, every snap)
    this.openMap = openMap;
    this.closeMap = closeMap;
    this.reset();
  }

  /** A new game, a death: nothing held, nothing awaited. */
  reset() {
    this.row = null; // the newest snap's (agents.js agentRow)
    this.flying = false; // a drone is in the air: the keys and the mouse are its
    this.want = null; // {index, until}: what was asked into the hand and no snap has shown yet
    this.drawn = null; // when the string began to be pulled
    this.bounces = 0;
    this.turn = 0; // the ice wall, in quarter turns: 0 across the view, 1 along it
    this.turning = false; // the right button is down: the mouse turns the wall, not the view
    this.steering = false; // a cloud or a fire wall bends after the view while its button is down
    this.mapFor = null;
    this.throwing = false; // the smoke's key was pressed before the orb was ready: it goes as soon as it is
    this.phase?.rest();
  }

  /** Every snap: row null when the player has no agent. */
  seen(row, flying, t) {
    this.row = row;
    this.flying = flying;
    if (this.want && (row?.held === this.want.index || t >= this.want.until)) this.want = null;
    const held = this.held(t);
    if (this.barred || !BOWS.has(this.id(held))) this.drawn = null;
    if (this.mapFor !== null && held !== this.mapFor) this.shutMap();
    if (this.id(held) !== PHASED) this.throwing = false;
    else if (this.throwing) this.throwOrb(held, t);
  }

  /** The ability in the hand, 0 to 3, or null. */
  held(t) {
    if (!this.row) return null;
    const index = this.want && t < this.want.until ? this.want.index : this.row.held;
    return index >= 0 ? index : null;
  }

  id(index) {
    return this.row && index !== null && index !== undefined ? `${this.row.agent}/${index}` : null;
  }

  expect(index, t) {
    this.want = { index, until: t + TRUST_MS };
  }

  shutMap() {
    this.mapFor = null;
    this.closeMap();
  }

  has(index) {
    return index === 3 ? this.row.points >= this.row.cost : this.row.charges[index] > 0;
  }

  /** An ability's key went down. */
  press(index, t) {
    if (!this.row) return;
    if (this.flying) {
      if (index === 0) this.say(0, 0); // out of the drone
      return;
    }
    const id = this.id(index);
    if (AT_ONCE.has(id)) {
      if (this.mapFor !== null) this.shutMap();
      this.say(index, 0);
      if (id === CLOUD) this.steering = true;
      return;
    }
    if (this.held(t) === index) {
      if (id === PHASED && !this.phase.barred) this.throwOrb(index, t);
      else if (TURNED.has(id)) this.turn = this.turn === 0 ? 1 : 0; // also from any angle back to a square one
      else if (!BEGINS.has(id)) this.putAway(t);
      return;
    }
    if (this.mapFor !== null) this.shutMap();
    this.drawn = null;
    this.turn = 0;
    if (BEGINS.has(id)) {
      this.say(index, 0);
      if (this.has(index) || this.row.mode !== 0) this.expect(index, t);
      return;
    }
    this.say(index, EQUIP); // without a charge the game says so itself
    if (!this.has(index)) return;
    this.expect(index, t);
    if (id === PHASED) this.phase.open();
    if (ON_MAP.has(id)) {
      this.mapFor = index;
      this.openMap(index);
    }
  }

  /** ...and up. */
  letGo(index) {
    if (this.row && this.steering && this.id(index) === CLOUD) {
      this.steering = false;
      this.say(index, RELEASE);
    }
  }

  /** Omen's orb to its marker, once it is ready in the hand. The hand is free with it: his next cloud wants the key again. */
  throwOrb(index, t) {
    const code = this.row.held === index && this.row.ready <= 0 && !this.phase.barred ? this.phase.code() : null;
    this.throwing = code === null;
    if (code === null) return;
    this.say(index, code);
    this.expect(-1, t);
    this.phase.rest();
  }

  /** The reload key: with Omen's orb in hand it changes the picture. True when it did. */
  reload(t) {
    if (!this.row || this.flying || this.id(this.held(t)) !== PHASED) return false;
    this.phase.normal = !this.phase.normal;
    return true;
  }

  putAway(t) {
    const index = this.held(t);
    if (index === null) return;
    this.say(index, AWAY);
    this.expect(-1, t);
    this.drawn = null;
    if (this.mapFor !== null) this.shutMap();
  }

  /** A weapon's key: the ability goes back. */
  weapon(t) {
    if (this.row && !this.flying) this.putAway(t);
  }

  /** The left button. True when it was the ability's; false: it is a shot (also of the knives, the bow's fury, the drone's dart). */
  primary(down, t) {
    if (!down && this.phase) this.phase.farther = false;
    if (!this.row || this.flying) return false;
    const index = this.held(t);
    const id = this.id(index);
    if (index === null || this.row.mode === KNIVES || this.row.mode === FURY || BEGINS.has(id)) {
      return !down && this.stop();
    }
    if (id === PHASED) {
      if (down) this.phase.farther = true;
    } else if (BOWS.has(id)) {
      if (down) this.drawn = this.barred ? null : t;
      else if (this.drawn !== null) {
        this.say(index, Math.round(1000 * this.power(t)) / 1000 + 10 * this.bounces);
        this.drawn = null;
      }
    } else if (!down) this.stop();
    else if (STEERED.has(id)) {
      this.say(index, 0);
      this.steering = true;
    } else if (!ON_MAP.has(id)) this.say(index, TURNED.has(id) ? Math.round(1000 * this.turn) / 1000 : 0); // on the map the click is play.js's
    return true;
  }

  /** The button that bent a fire wall was let go. */
  stop() {
    if (!this.steering || !this.row) return false;
    this.steering = false;
    this.say(0, RELEASE);
    return false;
  }

  /** The right button went down. True when it was the ability's; false: it looks down the sights. */
  secondary(t) {
    if (!this.row || this.flying) return false;
    const index = this.held(t);
    const id = this.id(index);
    if (index === null) return false;
    if (id === KNIFE) this.say(index, 1); // all that are left
    else if (BEGINS.has(id)) return true;
    else if (id === PHASED) this.phase.nearer = true;
    else if (BOWS.has(id)) this.bounces = (this.bounces + 1) % 3;
    else if (TURNED.has(id)) this.turning = true;
    else if (TWO_WAYS.has(id)) this.say(index, 1);
    else this.putAway(t);
    return true;
  }

  /** ...and up. */
  secondaryUp() {
    if (this.phase) this.phase.nearer = false;
    this.turning = false;
  }

  /** The mouse moved by dx counts. True when it turned the wall: the view stays. */
  mouse(dx, t) {
    if (!this.turning) return false;
    if (!TURNED.has(this.id(this.held(t)))) return (this.turning = false);
    this.turn = (((this.turn - dx / COUNTS) % 2) + 2) % 2; // the mouse to the right turns it clockwise, seen from above
    return true;
  }

  /** The click on the map: a cell of its grid. */
  choose(cell) {
    if (this.mapFor !== null) this.say(this.mapFor, cell);
  }

  /** How far the bow is drawn, 0 to 1 (0: it is not). */
  power(t) {
    return this.drawn === null ? 0 : Math.min(1, Math.max(0, (t - this.drawn) / DRAW_MS));
  }

  /** What the page shows of it: {index, bow: {power, bounces} or null, turn, phase: the smoke's marker while it is aimed, or null}. */
  view(t) {
    const index = this.held(t);
    return { phase: this.phase && this.id(index) === PHASED && !this.phase.barred ? this.phase : null, index, bow: BOWS.has(this.id(index)) ? { power: this.power(t), bounces: this.bounces } : null, turn: this.turn };
  }
}
