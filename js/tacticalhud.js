// The "Tactical" display: this game's own second display, the default on Ascent (js/hud.js stays the "Plain" one).
// Flat square plates with a line in the colour of the role: own side and enemy, whichever team the player is on.
// The functions at the top are pure; TacticalHud builds its own layer and touches the DOM only where something changed.
// Every number is the game's own state; what a player may not know (enemies' health, unseen enemies) is not here.
// The kill feed, the banner and the plant and defuse bars stay js/hud.js's own; css/tactical.css dresses them.
import { ABILITIES, AGENT_NAMES, CHARGES, KILLS_BACK, agentRow, agentsOf, backByKills } from "./agents.js";
import { EMBLEMS } from "./emblems.js";
import { handsView, LOW_HEALTH } from "./hands.js";

const GUNS_MS = 3200; // how long the three weapons stand after a switch
const FEW = 0.3; // of the magazine: from here on the count is red
import { icon, WEAPON_KINDS, WEAPON_NAMES } from "./icons.js";
import { keyFor } from "./keybinds.js";
import { ASCENT_PLACES } from "./ascentplaces.js";
import { objectiveOf, sideOf, sitesOf } from "./objective.js";
import { PHASE_ROUND_OVER, teamOf } from "./protocol.js";
import { BoardPanel, ReportPanel, RoundReport } from "./tacticalpanels.js";

const KEY = "arena.display";
export const DISPLAYS = { tactical: "Tactical", plain: "Plain" };
const ACTIONS = ["ability1", "ability2", "ability3", "ultimate"];

/** Which display this browser shows on a map: what was picked, else Tactical on Ascent and Plain elsewhere. */
export function displayOf(storage, mapName) {
  const kept = storage?.getItem(KEY);
  if (mapName !== "ascent") return "plain";
  return kept in DISPLAYS ? kept : "tactical";
}

/** "own" or "enemy" for a slot, as somebody of `team` sees it. */
export function roleOf(hello, team, slot) {
  return teamOf(hello, slot) === team ? "own" : "enemy";
}

/** 1:40, and the last ten seconds with a tenth: 9.4. */
export function clockText(seconds) {
  const left = Math.max(0, seconds);
  if (left < 10) return (Math.floor(left * 10) / 10).toFixed(1);
  const s = Math.ceil(left - 1e-6);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** What stands in the clock's plate: {kind: "hold" | "round" | "planted", text}. */
export function clockView(frame) {
  if (frame.objective?.planted) return { kind: "planted", text: "" };
  if (frame.hold_left > 0) return { kind: "hold", text: clockText(frame.hold_left) };
  return { kind: "round", text: clockText(frame.time_left) };
}

/** The name of the place at x, z: from the map's list of names, else its sites, or "". */
export function placeAt(map, x, z) {
  const named = map.name === "ascent" ? ASCENT_PLACES.find(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1) : null;
  if (named) return named[4];
  const site = sitesOf(map).findIndex((s) => x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ);
  return site < 0 ? "" : `${"AB"[site]} site`;
}

/** All of a row that abilityCells shows, as one short text: a new one means the cells are to be built again. */
export function kitKey(row, held = null) {
  if (!row) return "";
  const wait = row.charges[2] === 0 && row.back > 0 ? Math.ceil(row.back) : 0;
  return `${row.agent}|${row.charges}|${row.points}/${row.cost}|${wait}|${row.kills}|${row.mode !== 0}|${row.armed > 0}|${held ?? row.held}|${ACTIONS.map(keyFor)}`;
}

/**
 * The four abilities of a row (agents.js agentRow): {name, words, key, marks, of, last, ready, held, wait, kills}. kills: how many
 * of the two that bring a charge back are done, while one is missing; null where kills bring none.
 */
export function abilityCells(row, held = null) {
  return ABILITIES[row.agent].map(([name, words], k) => {
    const last = k === 3;
    const marks = last ? Math.min(row.points, row.cost) : row.charges[k];
    return {
      name, words, key: keyFor(ACTIONS[k]), marks, of: last ? row.cost : Math.max(marks, CHARGES[row.agent][k]), last,
      ready: last ? row.points >= row.cost || row.mode !== 0 : marks > 0 || (k === 2 && row.armed > 0),
      held: (held ?? (row.held >= 0 ? row.held : null)) === k,
      wait: k === 2 && marks === 0 && row.back > 0 ? Math.ceil(row.back) : null,
      kills: backByKills(row.agent, k) && marks < CHARGES[row.agent][k] ? row.kills : null,
    };
  });
}

function el(tag, className = "", ...inside) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.append(...inside);
  return e;
}

/** The two displays to choose from, a row for the settings box. */
export function displayRow(storage, onChange) {
  const row = el("fieldset", "play-settings-choice display-choice", el("legend", "", "Display"));
  for (const [value, words] of Object.entries(DISPLAYS)) {
    const dot = Object.assign(document.createElement("input"), { type: "radio", name: "display", value, checked: displayOf(storage, "ascent") === value });
    dot.addEventListener("change", () => {
      storage.setItem(KEY, value);
      onChange();
    });
    row.append(el("label", "", dot, words));
  }
  return row;
}

/** The bullets left beside those in the gun; without end for a player who has no count. */
export const spareText = (n) => (n < 0 ? "\u221e" : String(n));

export class TacticalHud {
  constructor(root, storage) {
    this.storage = storage;
    this.root = el("div");
    this.root.id = "tactical";
    this.root.hidden = true;
    this.clock = el("b", "tc-time");
    this.clockPlate = el("div", "tc-clock", this.clock, icon("device", "Device planted"));
    this.side = el("span", "tc-side");
    this.teams = ["own", "enemy"].map((role) => {
      const faces = el("span", "tc-faces");
      const score = el("b", "tc-score", "0");
      return { role, faces, score, plate: el("div", `tc-team ${role}`, ...(role === "own" ? [faces, score] : [score, faces])) };
    });
    this.place = el("div", "tc-place");
    this.health = el("b", "tc-health");
    this.armor = el("b", "tc-armor");
    this.healthFill = el("i");
    this.vitals = el("div", "tc-vitals", el("span", "tc-shield", icon("armor", "Armour"), this.armor), this.health, el("span", "tc-line", this.healthFill));
    this.kit = el("div", "tc-kit");
    this.count = el("b", "tc-count");
    this.whole = el("span", "tc-whole");
    this.ammo = el("div", "tc-ammo", this.count, this.whole);
    this.guns = el("div", "tc-guns");
    this.watch = el("div", "tc-watch"); // whose eyes these are once the player is out
    this.watch.hidden = true;
    this.board = new BoardPanel();
    this.report = new ReportPanel();
    this.root.append(
      el("div", "tc-hurt"),
      el("div", "tc-top", this.teams[0].plate, el("div", "tc-middle", this.clockPlate, this.side), this.teams[1].plate),
      this.place, this.vitals, this.kit, this.ammo, this.guns, this.watch, this.report.root, this.board.root,
    );
    root.prepend(this.root);
    this.hello = null;
    this.seen = {};
  }

  setup(hello, you) {
    this.hello = hello;
    this.you = you;
    this.objective = objectiveOf(hello);
    this.agents = agentsOf(hello);
    this.fights = you === null ? null : new RoundReport(hello, you);
    this.seen = {};
    this.guns.replaceChildren(...(hello.weapons ? WEAPON_KINDS : []).map((kind, k) => el("div", "tc-gun", icon(kind, WEAPON_NAMES[kind]), el("kbd", "", String(k + 1)))));
    this.choose();
  }

  /** Puts the display picked for this map on the page. */
  choose() {
    this.on = Boolean(this.hello) && displayOf(this.storage, this.hello.map.name) === "tactical";
    this.now = "";
    document.body.classList.toggle("tactical", this.on);
    this.root.hidden = !this.on;
  }

  changed(part, value) {
    if (this.seen[part] === value) return false;
    this.seen[part] = value;
    return true;
  }

  /** The scoreboard as the match ended, for its result (matchover.js); null in the other display. */
  endBoard(frame, tally, story) {
    if (!this.on || !frame) return null;
    const board = new BoardPanel();
    board.root.classList.add("end");
    board.show(true);
    board.update(this.hello, this.agents, { ...frame, players: frame.players.map((p) => ({ ...p, alive: true })) }, { tally, story, you: this.you });
    return board.root;
  }

  /** The scoreboard, up while its key is held. */
  showBoard(on) {
    this.board.show(on && this.on);
  }

  /**
   * slot: whose eyes these are, or null; held: the ability in the player's own hand (0 to 3), or null; tally: the server's
   * counts, story: who won which round, both for the scoreboard.
   */
  update(frame, slot, { held = null, tally = null, story = null } = {}) {
    if (frame.events.length || this.phase !== frame.phase) this.fights?.note(frame);
    this.phase = frame.phase;
    if (!this.on) return;
    // Between two ticks of the game nothing here can change: most drawn frames end at this line.
    const now = `${frame.tick}|${slot}|${held}|${this.board.root.hidden}`;
    if (now === this.now && !frame.events.length) return;
    this.now = now;
    this.board.update(this.hello, this.agents, frame, { tally, story, you: this.you });
    if (this.fights) {
      const out = !frame.players[this.you].alive || frame.phase === PHASE_ROUND_OVER; // and for who lives on, once the round is over
      this.report.show(out ? this.fights.rows() : [], out);
    }
    const viewer = this.you ?? slot ?? 0;
    const team = teamOf(this.hello, viewer);
    if (this.changed("team", team)) this.setTeam(team);
    this.updateTop(frame, viewer, team);
    this.updateWatch(frame, slot, team);
    const me = slot === null ? null : frame.players[slot];
    if (this.changed("out", !me?.alive)) this.root.classList.toggle("out", !me?.alive);
    if (!me) return;
    const place = placeAt(this.hello.map, me.pos[0], me.pos[2]);
    if (this.changed("place", place)) this.place.textContent = place;
    this.updateVitals(me);
    this.updateHands(me, frame.spare?.[slot]);
    this.updateKit(this.agents ? agentRow(frame, slot) : null, held);
  }

  /** What is coloured by role follows the viewer's team: the faces' places, and the names in the feed and the banner. */
  setTeam(team) {
    document.body.dataset.own = String(team);
    this.faces = this.hello.slots.map(() => el("i", "tc-face"));
    this.teams.forEach((t) => t.faces.replaceChildren(...this.faces.filter((_, slot) => roleOf(this.hello, team, slot) === t.role)));
    for (const key of Object.keys(this.seen)) if (/^(face|score)/.test(key)) delete this.seen[key];
  }

  updateTop(frame, viewer, mine) {
    [mine, 1 - mine].forEach((team, k) => {
      if (this.changed(`score${k}`, frame.score[team])) this.teams[k].score.textContent = String(frame.score[team]);
    });
    frame.players.forEach((p, slot) => {
      const agent = this.agents ? agentRow(frame, slot)?.agent ?? -1 : -1;
      if (this.changed(`faceis${slot}`, agent)) this.faces[slot].replaceChildren(icon(EMBLEMS[agent] ?? "person", AGENT_NAMES[agent] ?? ""));
      if (this.changed(`face${slot}`, p.alive)) this.faces[slot].classList.toggle("dead", !p.alive);
    });
    const view = clockView(frame);
    if (this.changed("clock", view.text)) this.clock.textContent = view.text;
    if (this.changed("clockkind", view.kind)) this.clockPlate.dataset.kind = view.kind;
    const late = view.kind === "round" && frame.time_left < 10;
    if (this.changed("late", late)) this.clockPlate.classList.toggle("late", late);
    const side = this.objective ? sideOf(frame, viewer, this.objective) : null;
    if (this.changed("side", side)) this.side.textContent = side === "attack" ? "Attack" : side ? "Defend" : "";
  }

  /** Who is being watched: a living team-mate's name, agent, health and what is left of the abilities. */
  updateWatch(frame, slot, team) {
    const other = this.you !== null && slot !== null && slot !== this.you && teamOf(this.hello, slot) === team && frame.players[slot].alive;
    const row = other && this.agents ? agentRow(frame, slot) : null;
    const health = other ? Math.ceil(frame.players[slot].health) : 0;
    const more = other && frame.players.some((p, i) => p.alive && i !== slot && i !== this.you && teamOf(this.hello, i) === team); // another to click to
    if (!this.changed("watch", other ? `${slot}|${health}|${kitKey(row)}|${more}` : "")) return;
    this.watch.hidden = !other;
    if (!other) return;
    this.watch.replaceChildren(
      el("i", "tc-watch-face", icon(EMBLEMS[row?.agent] ?? "person")),
      el("span", "tc-watch-name", el("b", "", this.hello.slots[slot].name), ...(row ? [el("small", "", AGENT_NAMES[row.agent])] : [])),
      el("b", `tc-watch-health${health <= LOW_HEALTH ? " few" : ""}`, String(health)),
      ...(row ? [el("span", "tc-watch-kit", ...abilityCells(row).map((c) => el("i", c.ready ? "" : "spent", icon(c.name, c.words))))] : []),
      ...(more ? [el("small", "tc-watch-turn", "Click to switch")] : []),
    );
  }

  updateVitals(p) {
    const health = Math.ceil(p.health);
    if (this.changed("health", health)) {
      this.health.textContent = String(health);
      this.healthFill.style.transform = `scaleX(${Math.max(0, Math.min(1, p.health / this.hello.rules.max_health)).toFixed(3)})`;
      if (health < (this.hadHealth ?? 0)) this.health.animate?.([{ transform: "scale(1.22)", color: "var(--tc-alarm)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" });
      this.hadHealth = health;
      this.root.classList.toggle("low", health > 0 && health <= LOW_HEALTH);
    }
    const armor = Math.ceil(p.armor);
    if (this.changed("armor", armor)) {
      this.armor.textContent = String(armor);
      this.vitals.classList.toggle("bare", armor <= 0);
    }
  }

  updateHands(p, spare = null) {
    const view = handsView(p, this.hello);
    if (this.changed("gun", view.kind)) this.gunsSince = performance.now();
    if (this.changed("gunsQuiet", performance.now() - this.gunsSince > GUNS_MS)) this.guns.classList.toggle("quiet", performance.now() - this.gunsSince > GUNS_MS);
    if (this.changed("gunOn", view.kind)) [...this.guns.children].forEach((g, k) => g.classList.toggle("on", WEAPON_KINDS[k] === view.kind));
    if (this.changed("ammo", `${view.ammo}|${view.magazine}|${spare}|${view.kind}`)) {
      this.ammo.classList.toggle("none", view.magazine === null);
      this.ammo.classList.toggle("few", view.magazine !== null && view.ammo > 0 && view.ammo <= FEW * view.magazine);
      if (this.hadAmmo?.kind === view.kind && view.ammo > this.hadAmmo.ammo) this.count.animate?.([{ transform: "scale(1)", color: "var(--tc-own)" }, { transform: "scale(1.45)", color: "var(--tc-own)", offset: 0.2 }, { transform: "scale(1)" }], { duration: 420, easing: "ease-out" }); // the magazine is full again
      this.hadAmmo = { kind: view.kind, ammo: view.ammo };
      this.count.textContent = String(view.ammo ?? "");
      this.whole.textContent = view.magazine === null ? "" : spare ? spareText(spare[view.kind === "sidearm" ? 1 : 0]) : `/ ${view.magazine}`;
    }
    const loading = view.reload !== null;
    if (this.changed("loading", loading)) this.ammo.classList.toggle("loading", loading);
    if (this.changed("empty", view.empty)) this.ammo.classList.toggle("empty", view.empty);
  }

  updateKit(row, held) {
    if (!this.changed("kit", kitKey(row, held))) return;
    const cells = row ? abilityCells(row, held) : [];
    this.kit.replaceChildren(...cells.map((c) => el(
      "div", `tc-cell${c.ready ? "" : " spent"}${c.held ? " held" : ""}${c.last ? " last" : ""}`,
      icon(c.name, c.words),
      ...(c.kills === null ? [] : [el("span", "tc-kills", `${c.kills}/${KILLS_BACK} kills`)]),
      c.wait === null ? el("span", "tc-marks", ...Array.from({ length: c.of }, (_, i) => el("i", i < c.marks ? "on" : ""))) : el("span", "tc-wait", String(c.wait)),
      el("kbd", "", c.key),
    )));
  }
}
