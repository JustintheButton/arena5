// The player's own kills: a sign over the abilities for a moment, one lit point more for each kill of the round, with what made
// it (a gun, the knife or an ability alike) and another crown for the head; all of them down is an ace. KillCount is pure: it
// reads the frames in order and says which kills to show and to sound (killsounds.js).
import { abilityOf } from "./agents.js";
import { icon, weaponKind, WEAPON_NAMES } from "./icons.js";
import { animate, HIT } from "./motion.js";
import { PHASE_ROUND_OVER, ZONE_HEAD, teamOf } from "./protocol.js";

export const SHOWN_MS = 1900;
export const MOST = 5; // points on the sign

/** The kills of a round by one player: of the enemy only, never their own death or a mate's. */
export class KillCount {
  constructor(hello, you) {
    this.hello = hello;
    this.you = you;
    this.foes = hello.slots.filter((_, slot) => teamOf(hello, slot) !== teamOf(hello, you)).length;
    this.round = null;
    this.clear();
  }

  clear() {
    this.count = 0;
    this.down = new Set();
  }

  /** What to show for this frame: {n, head, weapon (an event's id), ability, ace, target} a kill, in order. */
  note(frame) {
    const round = frame.score[0] + frame.score[1];
    if (round !== this.round && frame.phase !== PHASE_ROUND_OVER) { // the last kill's frame has the new score already
      this.round = round;
      this.clear();
    }
    const out = [];
    for (const e of frame.events) {
      if (e.e !== "kill" || e.actor !== this.you || teamOf(this.hello, e.target) === teamOf(this.hello, this.you)) continue;
      this.count++;
      this.down.add(e.target);
      out.push({ n: this.count, head: e.zone === ZONE_HEAD, weapon: e.weapon ?? 0, ability: abilityOf(e.weapon) !== null, ace: this.foes > 1 && this.down.size === this.foes, target: e.target });
    }
    return out;
  }
}

const SVG = "http://www.w3.org/2000/svg";
// 120 by 104, drawn for this game: a plate with cut corners, a crown of three blades for the head, two wings for an ace.
const PLATE = "M34 26H86L104 44V66L86 84H34L16 66V44Z";
const CROWN = "M60 0L66 20H54ZM44 8L52 21H42ZM76 8L78 21H68Z";
const WINGS = "M12 40L0 30V52L12 62ZM108 40L120 30V52L108 62ZM12 66L4 60V72L16 80ZM108 66L116 60V72L104 80Z";
const POINT = "M0 -5.5L5.5 0L0 5.5L-5.5 0Z";

function shape(tag, attributes) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
  return e;
}

export class KillBanner {
  constructor(root) {
    this.root = document.createElement("div");
    this.root.id = "killbanner";
    this.root.hidden = true;
    this.root.setAttribute("role", "status");
    root.append(this.root);
    this.last = null; // the kill on it, for tests
    this.shown = 0;
  }

  show(kill) {
    this.last = kill;
    this.shown++;
    this.root.className = `${kill.head ? "head" : ""}${kill.ace ? " ace" : ""}`.trim();
    this.root.dataset.kills = String(kill.n);
    const svg = shape("svg", { viewBox: "0 -2 120 108", class: "kb-sign", "aria-hidden": "true" });
    svg.append(shape("path", { d: PLATE, class: "kb-plate" }));
    if (kill.head || kill.ace) svg.append(shape("path", { d: CROWN, class: "kb-crown" }));
    if (kill.ace) svg.append(shape("path", { d: WINGS, class: "kb-wings" }));
    for (let k = 0; k < MOST; k++) svg.append(shape("path", { d: POINT, transform: `translate(${60 + 14 * (k - 2)} 94)`, class: k < kill.n ? "kb-on" : "kb-off" }));
    const kind = weaponKind(kill.weapon);
    const what = `${kill.ace ? "Ace, " : ""}kill ${kill.n}: ${WEAPON_NAMES[kind] ?? abilityOf(kill.weapon)?.name ?? ""}${kill.head ? ", headshot" : ""}`;
    this.root.replaceChildren(svg, icon(kind, what));
    this.root.hidden = false;
    this.playing?.cancel();
    this.playing = animate(this.root, [
      { opacity: 0, transform: "translateX(-50%) scale(1.5)", offset: 0 },
      { opacity: 1, transform: "translateX(-50%) scale(0.96)", offset: 0.06 },
      { opacity: 1, transform: "translateX(-50%) scale(1)", offset: 0.11 },
      { opacity: 1, transform: "translateX(-50%) scale(1)", offset: 0.82 },
      { opacity: 0, transform: "translateX(-50%) scale(1)", offset: 1 },
    ], { duration: kill.ace ? 1.6 * SHOWN_MS : SHOWN_MS, easing: HIT });
    const gone = () => { this.root.hidden = true; };
    if (this.playing) this.playing.onfinish = gone;
    else setTimeout(gone, SHOWN_MS);
  }

  clear() {
    this.playing?.cancel();
    this.root.hidden = true;
  }
}
