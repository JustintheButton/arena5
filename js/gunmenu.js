// The guns to choose from behind the barriers (a hello with `weapons.guns`): a list with a number each, open while the key for it
// says so (play.js), else one line with that key, and only as long as the barriers stand. What is taken is the server's to say: the list marks what the
// frame's `guns` says the player has.
import { GUN_KINDS, WEAPON_NAMES, icon } from "./icons.js";
import { keyFor } from "./keybinds.js";
import { RIFLE } from "./weapons.js";

/** The rows in their order, the rifles first: {name, shape, gun (what the server is asked for), slot, number (in a frame's `guns`)}. */
export function gunRows(guns, names = ["Vandal", "Classic"]) {
  const own = (slot) => ({ name: names[slot], shape: slot === RIFLE ? "rifle" : "sidearm", gun: slot === RIFLE ? 0 : guns.own_sidearm, slot, number: 0 });
  const others = guns.list.map((g, k) => ({ name: g.name, shape: GUN_KINDS[k], gun: k + 1, slot: g.slot, number: k + 1 }));
  return [0, 1].flatMap((slot) => [own(slot), ...others.filter((r) => r.slot === slot)]);
}

export class GunMenu {
  constructor(parent = document.getElementById("fpstats")) {
    this.root = document.createElement("div");
    this.root.id = "guns";
    this.root.hidden = true;
    parent.append(this.root);
    this.rows = [];
  }

  setup(hello) {
    this.rows = hello.weapons?.guns ? gunRows(hello.weapons.guns) : [];
    this.lines = this.rows.map((r, k) => {
      const line = document.createElement("div");
      line.append(Object.assign(document.createElement("kbd"), { textContent: String(k + 1) }), icon(r.shape), Object.assign(document.createElement("span"), { textContent: r.name || WEAPON_NAMES[r.shape] }));
      return line;
    });
    this.hint = document.createElement("div");
    this.hint.append(Object.assign(document.createElement("kbd"), { textContent: keyFor("guns") }), "Guns");
    this.root.replaceChildren(this.hint, ...this.lines);
    this.root.hidden = true;
    this.open = null;
  }

  /** `can`: guns can be chosen now; `open`: the player looks at the list; `mine`: the player's row of the frame's `guns`. */
  update(can, open, mine) {
    if (this.root.hidden === can) this.root.hidden = !can;
    if (!can) return;
    if (this.open !== open) {
      this.open = open;
      this.hint.hidden = open;
      for (const line of this.lines) line.hidden = !open;
    }
    if (open) this.rows.forEach((r, k) => this.lines[k].classList.toggle("on", (mine?.[r.slot] ?? 0) === r.number));
  }
}
