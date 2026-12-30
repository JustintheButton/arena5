// Small signs over people's heads through the player's own eyes: a team-mate's name, where it helps to know who that is, and
// a closed eye over an enemy who cannot see (a flash, Omen's Paranoia) for as long as that lasts. An enemy's stands only
// where the player sees that enemy: never through a wall, a cloud or fire.
import { icon } from "./icons.js";

const NEAR = 14; // m: a mate in sight this near has their name on
const LOOKED = Math.cos((4 * Math.PI) / 180); // and farther off, or behind a wall, only when looked straight at
export const BLIND_FROM = 0.08; // seconds: less is not worth a sign

/** How long somebody still cannot see, seconds: a flash's white, or a near sight. */
export function blindFor(frame, slot) {
  if (!frame.players[slot]?.alive) return 0;
  return Math.max(frame.abilities?.players?.[slot]?.[2] ?? 0, frame.agents?.players?.[slot]?.[15] ?? 0);
}

/**
 * What stands over whom: [{slot, name (or null), blind (seconds, 0 for none)}]. you: the player's slot; eye and dir: the
 * camera's place and way; team: slot => team; seen: slot => whether the player sees that one now.
 */
export function marksOf(frame, names, you, { eye, dir, team, seen }) {
  const out = [];
  frame.players.forEach((p, slot) => {
    if (slot === you || !p.alive) return;
    if (team(slot) !== team(you)) {
      const blind = blindFor(frame, slot);
      if (blind > BLIND_FROM && seen(slot)) out.push({ slot, name: null, blind });
      return;
    }
    const to = [p.pos[0] - eye[0], p.pos[1] + 1 - eye[1], p.pos[2] - eye[2]];
    const far = Math.hypot(...to) || 1;
    const straight = (to[0] * dir[0] + to[1] * dir[1] + to[2] * dir[2]) / far;
    if (straight > LOOKED || (far < NEAR && seen(slot))) out.push({ slot, name: names[slot], blind: 0 });
  });
  return out;
}

/**
 * How many enemies the player's own flash has just caught: those who could not see since this frame and could before, while a
 * flash or a shade of theirs is about. thrown: whether one of the player's is in the world now or was a moment ago.
 */
export class Caught {
  constructor() {
    this.was = new Map();
    this.thrownAt = -Infinity;
  }

  /** things: the player's own flashes in the world now (agents.js thingsOf), the count of them. */
  note(frame, foes, things, rate) {
    if (things > 0) this.thrownAt = frame.tick;
    if (frame.tick < this.thrownAt) this.thrownAt = -Infinity; // another match
    const mine = frame.tick - this.thrownAt <= 0.5 * rate;
    let n = 0;
    for (const slot of foes) {
      const now = blindFor(frame, slot);
      if (mine && now > (this.was.get(slot) ?? 0) + 0.2) n++;
      this.was.set(slot, now);
    }
    return n;
  }
}

export class Marks {
  constructor(root) {
    this.root = document.createElement("div");
    this.root.id = "marks";
    root.prepend(this.root); // under everything else of the display
    this.items = new Map();
    this.caught = document.createElement("div");
    this.caught.id = "caught";
    this.caught.hidden = true;
    root.append(this.caught);
    this.caughtUntil = 0;
    this.caughtCount = 0;
  }

  /** list: marksOf's; at: slot => {x, y} on the screen, or null; whole: the longest a blindness lasts, for the line under the eye. */
  update(list, at, whole = 2) {
    const used = new Set();
    for (const m of list) {
      const place = at(m.slot);
      if (!place) continue;
      used.add(m.slot);
      let item = this.items.get(m.slot);
      const kind = m.name === null ? "blind" : "mate";
      if (item?.kind !== kind) {
        item?.root.remove();
        item = { kind, root: document.createElement("div"), fill: null };
        item.root.className = `mk ${kind}`;
        if (kind === "mate") item.root.textContent = m.name;
        else {
          item.fill = document.createElement("i");
          item.root.append(icon("blinded", "Cannot see"), item.fill);
        }
        this.root.append(item.root);
        this.items.set(m.slot, item);
      }
      item.root.style.transform = `translate(${Math.round(place.x)}px, ${Math.round(place.y)}px) translate(-50%, -100%)`;
      if (item.fill) item.fill.style.transform = `scaleX(${Math.min(1, m.blind / whole).toFixed(2)})`;
    }
    for (const [slot, item] of this.items) {
      if (used.has(slot)) continue;
      item.root.remove();
      this.items.delete(slot);
    }
  }

  /** The player's flash caught n more: the count stands by the crosshair for a moment. */
  flashed(n, now) {
    if (n > 0) {
      this.caughtCount = now < this.caughtUntil ? this.caughtCount + n : n;
      this.caughtUntil = now + 1.4;
      this.caught.replaceChildren(...Array.from({ length: this.caughtCount }, () => icon("blinded", "Enemy flashed")));
      this.caught.hidden = false;
    } else if (!this.caught.hidden && now >= this.caughtUntil) this.caught.hidden = true;
  }

  clear() {
    this.update([], () => null);
    this.caught.hidden = true;
  }
}
