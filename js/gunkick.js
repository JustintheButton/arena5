// What a shot does to the weapon in the hands: a sharp push that is never twice the same, a shoulder that gives way under a
// spray and comes forward again after it, and a barrel that points where the next bullet goes. The game's recoil is not here:
// bullets, spread and the picture's own kick (viewkick.js) are what they are without this. Pure: no DOM, no three.js.
//
// Poses are viewmotion.js's: [x, y, z, rx, ry, rz], metres and radians.
import { Spring, Springs } from "./springs.js";
import { RIFLE, SIDEARM } from "./weapons.js";

// push: the speeds a shot gives; response, damping: how they die away; first: how much harder the first shot of a burst is;
// lean: where a long spray presses the weapon to; warm: how much of the way to it each shot goes.
const FEEL = {
  [RIFLE]: { push: [0.18, 0.4, 3.2, 5.4, 1.8, 3.2], response: 0.1, damping: 0.55, first: 1.3, lean: [0.004, 0.005, 0.024, 0.02, -0.012, -0.05], warm: 0.24 },
  [SIDEARM]: { push: [0.1, 0.62, 2.0, 9.5, 1.2, 2.4], response: 0.15, damping: 0.52, first: 1.1, lean: [0.002, 0.008, 0.016, 0.05, 0, -0.03], warm: 0.3 },
};
const HOLDS = 0.14; // seconds after a shot that the lean stays...
const COOLS = 0.13; // ...and how quickly it then goes (to a third)
const MOST = 0.09; // radians: the barrel never points farther off than this

/** 0 to 1, another for every shot, the same ones every time. */
const chance = (k) => {
  const v = Math.sin(k * 12.9898 + 4.137) * 43758.5453;
  return v - Math.floor(v);
};

export class GunKick {
  constructor() {
    this.fast = new Springs(6);
    this.slow = new Springs(6);
    this.leads = [new Spring(), new Spring()];
    this.pose = new Float64Array(6); // what to add to the weapon's pose
    this.lead = [0, 0]; // [yaw, pitch]: how far from the middle of the picture the barrel points
    this.goal = [0, 0];
    this.zero = new Float64Array(6);
    this.target = new Float64Array(6);
    this.count = 0;
    this.reset();
  }

  reset() {
    this.fast.set(this.zero);
    this.slow.set(this.zero);
    for (const s of this.leads) s.set(0);
    this.goal[0] = this.goal[1] = this.lead[0] = this.lead[1] = 0;
    this.heat = 0; // 0 cold, 1 in the middle of a long spray
    this.since = Infinity;
    this.pose.fill(0);
  }

  /** A shot of weapon `id`. */
  fire(id) {
    const f = FEEL[id];
    if (!f) return;
    const k = ++this.count;
    const hard = (this.since > 0.3 ? f.first : 1) * (0.86 + 0.28 * chance(k));
    const side = chance(k + 57) < 0.5 ? -1 : 1, aside = (0.45 + 0.75 * chance(k + 113)) * side;
    const turn = this.goal[0] - this.leads[0].x; // the way the spray is going
    const p = f.push, l = this.fast.list;
    l[0].kick(p[0] * aside * hard);
    l[1].kick(p[1] * hard * (0.6 + 0.8 * chance(k + 29)));
    l[2].kick(p[2] * hard);
    l[3].kick(p[3] * hard);
    l[4].kick(p[4] * (-aside + (turn > 0.002 ? 0.6 : turn < -0.002 ? -0.6 : 0)) * hard);
    l[5].kick(p[5] * aside * hard);
    this.heat += (1 - this.heat) * f.warm;
    this.since = 0;
  }

  /** Any other push on the weapon: a magazine driven home, a landing. `i`: which of the pose's six. */
  knock(i, speed) {
    this.fast.list[i].kick(speed);
  }

  /** Where the next bullet goes, from the middle of the picture: radians, left and up. */
  aim(yaw, pitch) {
    this.goal[0] = Math.max(-MOST, Math.min(MOST, yaw));
    this.goal[1] = Math.max(-MOST, Math.min(MOST, pitch));
  }

  step(id, dt, still = false) {
    const f = FEEL[id] ?? FEEL[RIFLE];
    this.since += dt;
    if (this.since > HOLDS) this.heat *= Math.exp(-dt / COOLS);
    for (let i = 0; i < 6; i++) this.target[i] = still ? 0 : f.lean[i] * this.heat;
    const fast = this.fast.step(this.zero, f.response, f.damping, dt);
    const slow = this.slow.step(this.target, 0.3, 0.62, dt); // comes forward a little too far, then rests
    for (let i = 0; i < 6; i++) this.pose[i] = fast[i] + slow[i];
    for (let k = 0; k < 2; k++) this.lead[k] = this.leads[k].step(still || !FEEL[id] ? 0 : this.goal[k], 0.075, 1, dt);
    return this.pose;
  }
}
