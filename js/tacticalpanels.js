// The Tactical display's panels: the scoreboard while Tab is held, and the report of the round's fights while the player is
// out. Both say only what this player may know: the counts of the server's "tally", the damage of the hits they made or
// took; of the enemy no health, armour, weapon or place.
import { ABILITIES, AGENT_NAMES, abilityOf, agentRow } from "./agents.js";
import { icon, weaponKind, WEAPON_NAMES } from "./icons.js";
import { roundsOf } from "./moments.js";
import { PHASE_ROUND_OVER, ZONE_HEAD, teamOf } from "./protocol.js";
import { boardRows } from "./scoreboard.js";

function el(tag, className = "", ...inside) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.append(...inside);
  return e;
}

/** What a hit was made with: what it says itself, else (an older recording) from its frame: the gun that shot, the knife that swung, or null. */
export function hitWith(e, frame) {
  if (e.weapon !== undefined) return weaponKind(e.weapon);
  const same = (kind) => frame.events.some((s) => s.e === kind && s.actor === e.actor && s.target === e.target);
  if (same("swing")) return "knife";
  return same("shot") ? weaponKind(frame.players[e.actor].weapon) : null;
}

const ABILITY_NAMES = new Map(ABILITIES.flat().map(([name, words]) => [name, words]));

/**
 * The fights of the round so far as the player had them. note() takes the frames in order, rows() says what to show. The
 * game tells of a hit with all the bullet could do. The report counts what it took: never more than the player hit still
 * had, and nothing of a bullet that came in the same moment as the one that killed them.
 */
export class RoundReport {
  constructor(hello, you) {
    this.hello = hello;
    this.you = you;
    this.round = -1;
    this.fights = new Map();
    this.left = new Map(); // by slot: health and armour as the last frame had them
  }

  fight(slot) {
    const side = () => ({ damage: 0, hits: 0, with: [] });
    if (!this.fights.has(slot)) this.fights.set(slot, { slot, dealt: side(), taken: side(), killed: false, killer: false, head: false });
    return this.fights.get(slot);
  }

  note(frame) {
    const round = frame.score[0] + frame.score[1];
    if (round !== this.round && frame.phase !== PHASE_ROUND_OVER) { // what falls after the round's end still belongs to it
      this.round = round;
      this.fights.clear();
    }
    const left = this.left, out = new Set(); // out: killed in this frame
    this.left = new Map(frame.players.map((p, i) => [i, p.alive ? p.health + p.armor : 0]));
    for (const e of frame.events) {
      if (e.e !== "hit" && e.e !== "kill") continue;
      if (e.e === "hit" && out.has(e.target)) continue;
      if (e.e === "kill") out.add(e.target);
      const had = left.get(e.target) || Infinity; // not known (the first frame, a round's start): the hit as told
      const took = e.e === "hit" ? Math.min(e.damage ?? 0, had) : 0;
      if (e.e === "hit") left.set(e.target, had - took);
      const own = e.actor === this.you && e.target === this.you; // their own bolt or fire, or a fall
      const mine = e.actor === this.you && !own;
      if (!mine && e.target !== this.you) continue; // not the player's
      const other = mine ? e.target : e.actor;
      if (!Number.isInteger(other) || other < 0) continue;
      const f = this.fight(other);
      const side = mine ? f.dealt : f.taken;
      if (e.e === "hit") {
        side.damage += took;
        if (abilityOf(e.weapon) === null) side.hits++; // fire hurts many times a second: its damage says it
      } else {
        f[mine ? "killed" : "killer"] = true;
        if (!mine) f.head = e.zone === ZONE_HEAD;
      }
      const tool = e.e === "kill" ? weaponKind(e.weapon) : hitWith(e, frame);
      if (tool && !side.with.includes(tool)) side.with.push(tool);
    }
  }

  /** Whoever killed the player first, then by the damage between the two. */
  rows() {
    const whole = (side) => ({ ...side, damage: Math.round(side.damage) });
    return [...this.fights.values()]
      .map((f) => ({ ...f, name: f.slot === this.you ? "Yourself" : this.hello.slots[f.slot].name, dealt: whole(f.dealt), taken: whole(f.taken) }))
      .sort((a, b) => Number(b.killer) - Number(a.killer) || b.dealt.damage + b.taken.damage - a.dealt.damage - a.taken.damage || a.slot - b.slot);
  }
}

/** The report's element, on the right side while the player is out. */
export class ReportPanel {
  constructor() {
    this.root = el("section", "tc-report");
    this.root.hidden = true;
    this.key = "";
  }

  show(rows, on) {
    const key = on && rows.length ? JSON.stringify(rows) : "";
    if (key === this.key) return;
    this.key = key;
    this.root.hidden = key === "";
    if (!key) return;
    const line = (word, side) => [
      el("span", "", word), el("span", "tc-with", ...side.with.map((w) => icon(w, name(w)))),
      el("b", "tc-damage", String(side.damage)), el("span", "tc-hits", side.hits === 1 ? "1 hit" : side.hits ? `${side.hits} hits` : ""),
    ];
    const name = (w) => WEAPON_NAMES[w] ?? ABILITY_NAMES.get(w) ?? "";
    this.root.replaceChildren(el("h2", "", "This round"), ...rows.map((r) => el(
      "div", `tc-fight${r.killer ? " killer" : ""}`,
      el("b", "tc-foe", r.name),
      el("span", "tc-how", ...(r.killer ? [r.name === "Yourself" ? "Your own doing" : "Killed you", ...(r.head ? [icon("headshot", "Headshot")] : [])] : r.killed ? ["You killed them"] : [])),
      ...(r.name === "Yourself" ? [] : line("Given", r.dealt)), ...line("Taken", r.taken),
    )));
  }
}

/** The scoreboard's rows, own team first: of the enemy only the name and the counts, and who is alive. */
export function panelRows(hello, agents, frame, tally, you) {
  const mine = you === null ? 0 : teamOf(hello, you);
  return boardRows(hello, tally, you).map((rows) => rows.map((r) => {
    const own = teamOf(hello, r.slot) === mine;
    const p = frame.players[r.slot];
    const agent = agents ? agentRow(frame, r.slot) : null;
    return {
      name: r.name, me: r.me, own, alive: p.alive, kills: r.kills, deaths: r.deaths, assists: tally?.assists ? r.assists : null,
      agent: AGENT_NAMES[agent?.agent] ?? "",
      ultimate: own && agent ? (agent.points >= agent.cost ? "Ready" : `${agent.points} / ${agent.cost}`) : "",
      weapon: own && p.alive && hello.weapons ? weaponKind(p.weapon) : null,
      armor: own && p.alive ? Math.ceil(p.armor) : null,
    };
  }));
}

/** The scoreboard: own team, the rounds so far with who won each, the enemy. */
export class BoardPanel {
  constructor() {
    this.root = el("section", "tc-board");
    this.root.hidden = true;
    this.key = "";
  }

  show(on) {
    if (this.root.hidden === !on) return;
    this.root.hidden = !on;
    this.key = "";
  }

  /** tally: the server's counts, or null; story: who won which round (moments.js MatchStory), or null. */
  update(hello, agents, frame, { tally = null, story = null, you = null } = {}) {
    if (this.root.hidden) return;
    const mine = you === null ? 0 : teamOf(hello, you);
    const sides = panelRows(hello, agents, frame, tally, you);
    const rounds = roundsOf(frame.score, story);
    const key = JSON.stringify([sides, rounds]);
    if (key === this.key) return;
    this.key = key;
    const assists = Boolean(tally?.assists);
    this.root.classList.toggle("assists", assists);
    const row = (r) => el(
      "div", `tc-row ${r.own ? "own" : "enemy"}${r.me ? " me" : ""}${r.alive ? "" : " dead"}`,
      el("span", "tc-name", el("b", "", r.name), el("small", "", r.agent)), el("span", `tc-ultimate${r.ultimate === "Ready" ? " ready" : ""}`, r.ultimate),
      el("b", "", String(r.kills)), el("b", "", String(r.deaths)), ...(assists ? [el("b", "", String(r.assists))] : []),
      el("span", "", ...(r.weapon ? [icon(r.weapon, WEAPON_NAMES[r.weapon])] : [])), el("span", "", r.armor === null ? "" : String(r.armor)),
    );
    this.root.replaceChildren(
      el("div", "tc-row tc-head", el("span", "", "Player"), el("span", "", "Ultimate"), el("span", "", "Kills"), el("span", "", "Deaths"), ...(assists ? [el("span", "", "Assists")] : []), el("span", "", "Weapon"), el("span", "", "Armour")),
      ...sides[0].map(row),
      el("div", "tc-rounds", el("b", "own", String(frame.score[mine])), el("span", "tc-round-list", ...rounds.map((winner, k) => el("i", winner === mine ? "own" : "enemy", String(k + 1)))), el("b", "enemy", String(frame.score[1 - mine]))),
      ...sides[1].map(row),
    );
  }
}
