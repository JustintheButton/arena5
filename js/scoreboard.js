// The scoreboard of a live match, up while Tab is held: the rounds, and every player's kills and deaths; with assists and
// KDA where the server counts assists (a match to watch or play in, python/arena/server/tally.py; a friends match,
// match.py, has none). The counts are the server's ("tally" messages), so a page loaded again has them all.
import { teamOf } from "./protocol.js";

/** The problems of a tally message for `players` players: none when it is fine. */
export function checkTally(msg, players) {
  const good = (v) => Array.isArray(v) && v.length === players && v.every((n) => Number.isInteger(n) && n >= 0);
  return ["kills", "deaths", ...(msg.assists === undefined ? [] : ["assists"])].filter((k) => !good(msg[k])).map((k) => `${k} must be a count a player`);
}

/** Kills and assists a death (a player who has not died: as if once), to two places. */
export function kda(row) {
  return ((row.kills + row.assists) / Math.max(1, row.deaths)).toFixed(2);
}

/** The two teams' rows, the player's own team first, the most kills first in each: [[{slot, name, kills, deaths, assists, me}]]. */
export function boardRows(hello, tally, you) {
  const mine = you === null ? 0 : teamOf(hello, you);
  return [mine, 1 - mine].map((team) => hello.slots
    .map((slot, i) => ({ slot: i, name: slot.name, kills: tally?.kills[i] ?? 0, deaths: tally?.deaths[i] ?? 0, assists: tally?.assists?.[i] ?? 0, me: i === you }))
    .filter((row) => teamOf(hello, row.slot) === team)
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.slot - b.slot));
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class Scoreboard {
  /** `names`: the heads of the two teams for someone who watches; without them the player's team is "Your team". */
  constructor(root, { assists = false, names = null } = {}) {
    this.root = el("div", `board${assists ? " full" : ""}`);
    this.assists = assists;
    this.names = names;
    this.root.hidden = true;
    root.append(this.root);
    this.hello = this.tally = null;
    this.you = null;
    this.key = "";
  }

  setup(hello, you) {
    this.hello = hello;
    this.you = you;
    this.tally = null; // the server says the counts again after its hello
    this.key = "";
  }

  show(on) {
    this.root.hidden = !on || !this.hello;
  }

  /** The counts or the picture changed: writes the board again when it is up and something on it is new. */
  update(frame) {
    if (this.root.hidden) return;
    const alive = frame.players.map((p) => p.alive);
    const key = JSON.stringify([this.tally, frame.score, alive]);
    if (key === this.key) return;
    this.key = key;
    this.root.replaceChildren(...boardRows(this.hello, this.tally, this.you).map((rows, k) => {
      const team = teamOf(this.hello, rows[0].slot);
      const side = el("section", `board-side team${team}`);
      const head = el("div", "board-row board-head");
      const watched = this.names && this.you === null ? this.names[team] : null;
      head.append(el("b", "", watched ?? (this.hello.skirmish ? (k ? "The bot" : "You") : k ? "The bots" : "Your team")), el("b", "board-score", String(frame.score[team])), el("span", "", "Kills"), el("span", "", "Deaths"), ...(this.assists ? [el("span", "", "Assists"), el("span", "", "KDA")] : []));
      side.append(head, ...rows.map((row) => {
        const line = el("div", `board-row${row.me ? " me" : ""}${alive[row.slot] ? "" : " dead"}`);
        line.append(el("span", "board-name", this.names ? `${row.slot + 1} ${row.name}` : row.name), el("span"), el("b", "", String(row.kills)), el("b", "", String(row.deaths)), ...(this.assists ? [el("b", "", String(row.assists)), el("b", "", kda(row))] : []));
        return line;
      }));
      return side;
    }));
  }
}
