// An agent's four abilities at the foot of the picture, C Q E X from the left: what is left of each, what is in the hand, how
// far the last one is; over them, for as long as it lasts, what touches the player (slowed, seen through walls) and what runs
// (the dash held ready, Run it Back). Under the crosshair the bow's draw and its bounces, the knives and the shots left; and
// for the first few times an ability is out, how it is used. The DOM is touched only where something changed.
import { ABILITIES, AGENT_NAMES, agentRow, refusedText, touched } from "./agents.js";
import { icon } from "./icons.js";
import { keyFor } from "./keybinds.js";

const ACTIONS = ["ability1", "ability2", "ability3", "ultimate"];
const TAUGHT = "arena.agents.taught"; // how often each ability's line was shown
const TIMES = 3;

/** How to use what is in the hand, as [key's name or a word, what it does] pairs: the keys as the player set them. */
export function usesOf(name) {
  const fire = "Click";
  const alt = "Right click";
  return {
    blade_storm: [[fire, "one"], [alt, "all"]], owl_drone: [[fire, "send"]], shock_bolt: [[fire, "hold to draw"], [alt, "bounces"]], recon_bolt: [[fire, "hold to draw"], [alt, "bounces"]],
    hunters_fury: [[fire, "shoot"]], shrouded_step: [[fire, "go there"]], paranoia: [[fire, "send"]], dark_cover: [[fire, "hold: farther"], [alt, "hold: nearer"], [keyFor("ability3"), "throw"], [keyFor("reload"), "other view"]], from_the_shadows: [[fire, "go there"]],
    barrier_orb: [[fire, "raise"], [alt, "turn"]], slow_orb: [[fire, "throw"]], healing_orb: [[fire, "team-mate"], [alt, "yourself"]], resurrection: [[fire, "bring back"]],
    blaze: [[fire, "hold to bend"]], hot_hands: [[fire, "throw"], [alt, "lob"]], curveball: [[fire, "left"], [alt, "right"]],
  }[name] ?? [];
}

/** The short words over the bar, [word, seconds left or null] each. */
export function statesOf(row, hit) {
  const out = [];
  if (hit.near > 0) out.push(["Nearsighted", hit.near]);
  if (hit.slow > 0) out.push(["Slowed", hit.slow]);
  if (hit.outlined) out.push(["They see you", null]);
  if (hit.healing > 0) out.push(["Healing", null]);
  if (row?.armed > 0) out.push([row.dashReady ? "Dash ready" : "Getting ready", row.armed]);
  if (row?.mode === 2) out.push(["Hunter's Fury", row.modeLeft]);
  return out;
}

const RUN_TIME = 10, RUN_BACK = 2.4; // seconds (core agents.h)
export const LATE = 3; // the last seconds of Run it Back: red, and heard

/**
 * Run it Back's own clock: {kind: "runs" (how long it still lasts) or "back" (he stands at his marker and cannot act yet), text,
 * share (0 to 1 of the time left), late}, or null.
 */
export function runView(row) {
  if (row?.agent !== PHOENIX) return null;
  if (row.mode === 3) return { kind: "runs", text: Math.max(0, row.modeLeft).toFixed(1), share: Math.min(1, row.modeLeft / RUN_TIME), late: row.modeLeft <= LATE };
  if (row.safe && row.lock > 0) return { kind: "back", text: row.lock.toFixed(1), share: Math.min(1, row.lock / RUN_BACK), late: false };
  return null;
}
const PHOENIX = 4;

function el(tag, className, ...inside) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.append(...inside);
  return e;
}

export class AgentBar {
  constructor(root, storage) {
    this.storage = storage;
    this.root = el("div", "");
    this.root.id = "agentbar";
    this.states = el("div", "ag-states");
    this.cells = ACTIONS.map(() => {
      const art = el("span", "ag-art");
      const left = el("span", "ag-left");
      const key = el("kbd", "");
      const box = el("div", "ag-cell", left, art, key);
      return { box, art, left, key };
    });
    this.runTime = el("b", "");
    this.runWord = el("span", "");
    this.runFill = el("i", "");
    this.run = el("div", "ag-run", this.runWord, this.runTime, el("span", "ag-run-line", this.runFill));
    this.run.hidden = true;
    this.root.append(this.run, this.states, el("div", "ag-row", ...this.cells.map((c) => c.box)));
    this.aim = el("div", ""); // under the crosshair
    this.aim.id = "agentaim";
    this.draw = el("i", "");
    this.drawLine = el("span", "thin", this.draw);
    this.marks = el("span", "ag-marks");
    this.uses = el("span", "ag-uses");
    this.note = el("span", "ag-note");
    this.aim.append(this.drawLine, this.marks, this.uses, this.note);
    root.append(this.root, this.aim);
    this.setup(null);
  }

  setup(agents) {
    this.agents = agents;
    this.root.hidden = this.aim.hidden = true;
    this.seen = {};
    this.taught = {};
    try {
      this.taught = JSON.parse(this.storage?.getItem(TAUGHT) ?? "{}") ?? {};
    } catch { /* not ours */ }
  }

  changed(part, value) {
    if (this.seen[part] === value) return false;
    this.seen[part] = value;
    return true;
  }

  /** slot: whose eyes these are, or null; keys: agentkeys.js view() when they are the player's own, else null. */
  update(frame, slot, keys = null) {
    const row = this.agents ? agentRow(frame, slot) : null;
    const hit = this.agents ? touched(frame, slot) : null;
    const alive = slot !== null && Boolean(frame.players[slot]?.alive);
    if (this.changed("on", Boolean(this.agents && slot !== null && alive))) this.root.hidden = this.aim.hidden = !this.seen.on;
    if (!this.seen.on) return;
    if (this.changed("agent", row ? row.agent : -1)) this.setAgent(row);
    this.root.classList.toggle("none", row === null);
    if (row) this.updateCells(row, keys);
    const states = statesOf(row, hit);
    if (this.changed("states", states.map(([w, s]) => `${w}${s === null ? "" : Math.ceil(10 * s)}`).join("|"))) {
      this.states.replaceChildren(...states.map(([word, s]) => el("span", "", word, ...(s === null ? [] : [el("b", "", s >= 10 ? String(Math.ceil(s)) : s.toFixed(1))]))));
    }
    this.updateRun(runView(row));
    this.updateAim(row, keys);
  }

  updateRun(view) {
    if (this.changed("run", view?.kind ?? null)) {
      this.run.hidden = view === null;
      this.run.dataset.kind = view?.kind ?? "";
      this.runWord.textContent = view?.kind === "back" ? "Coming back" : "Run it Back";
    }
    if (!view) return;
    if (this.changed("runtext", view.text)) this.runTime.textContent = view.text;
    if (this.changed("runlate", view.late)) this.run.classList.toggle("late", view.late);
    this.runFill.style.transform = `scaleX(${view.share.toFixed(3)})`;
  }

  setAgent(row) {
    if (!row) return;
    this.cells.forEach((cell, k) => {
      const [name, words] = ABILITIES[row.agent][k];
      cell.art.replaceChildren(icon(name, `${AGENT_NAMES[row.agent]}: ${words}`));
      for (const part of ["left", "key", "held", "ready"]) this.seen[`${part}${k}`] = undefined;
    });
  }

  updateCells(row, keys) {
    const held = keys ? keys.index : row.held >= 0 ? row.held : null;
    this.cells.forEach((cell, k) => {
      const last = k === 3;
      const count = last ? row.points : row.charges[k];
      const running = last && row.mode !== 0;
      const ready = running || (last ? count >= row.cost : count > 0) || (k === 2 && row.armed > 0);
      const back = k === 2 && row.charges[2] === 0 && row.back > 0 ? Math.ceil(row.back) : null;
      if (this.changed(`left${k}`, `${count}|${last ? row.cost : 0}|${back}|${running}`)) {
        if (back !== null) cell.left.replaceChildren(el("b", "", String(back)));
        else if (last && !running && count < row.cost) cell.left.replaceChildren(...Array.from({ length: row.cost }, (_, i) => el("i", i < count ? "on" : "")));
        else cell.left.replaceChildren(...Array.from({ length: last ? 0 : count }, () => el("i", "on")));
        cell.left.classList.toggle("points", last);
      }
      if (this.changed(`ready${k}`, ready)) cell.box.classList.toggle("spent", !ready);
      if (this.changed(`full${k}`, last && ready)) cell.box.classList.toggle("full", last && ready);
      if (this.changed(`held${k}`, held === k)) cell.box.classList.toggle("held", held === k);
      if (this.changed(`key${k}`, keyFor(ACTIONS[k]))) cell.key.textContent = keyFor(ACTIONS[k]);
    });
  }

  updateAim(row, keys) {
    const index = keys ? keys.index : null;
    const bow = keys?.bow ?? null;
    if (this.changed("bow", bow !== null)) this.drawLine.hidden = bow === null;
    if (bow && this.changed("power", bow.power.toFixed(3))) this.draw.style.transform = `scaleX(${bow.power.toFixed(3)})`;
    const count = bow ? bow.bounces : row && index === 3 && row.mode !== 0 ? row.shots : 0;
    if (this.changed("marks", `${count}|${bow !== null}`)) this.marks.replaceChildren(...Array.from({ length: count }, () => el("i", bow ? "bounce" : "")));
    const name = row && index !== null ? ABILITIES[row.agent][index][0] : null;
    if (this.changed("uses", name)) this.teach(name);
    const note = keys ? refusedText(row) : null;
    if (this.changed("note", note)) this.note.textContent = note ?? "";
  }

  /** How an ability is used, the first few times it is out. */
  teach(name) {
    this.uses.replaceChildren();
    if (!name || (this.taught[name] ?? 0) >= TIMES) return;
    this.taught[name] = (this.taught[name] ?? 0) + 1;
    this.storage?.setItem(TAUGHT, JSON.stringify(this.taught));
    this.uses.append(...usesOf(name).map(([key, word]) => el("span", "", el("kbd", "", key), word)));
  }
}
