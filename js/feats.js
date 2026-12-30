// What was special about a round, from its kills: an ace (one player took down the whole other team), a clutch (the last one
// of the team alive won it), a team ace (each of the team took down one, all of them), flawless (nobody of the team died).
// Pure: note() takes the frames in order, of() says it for the winners.
import { PHASE_ROUND_OVER, teamOf } from "./protocol.js";

export class RoundFeats {
  constructor(hello) {
    this.hello = hello;
    this.clear();
    this.round = null;
  }

  clear() {
    this.kills = new Map(); // by killer: whom
    this.deaths = new Set();
    this.last = [null, null]; // a team: who was its last one alive while the other team still had somebody
  }

  note(frame) {
    const round = frame.score[0] + frame.score[1];
    if (round !== this.round && frame.phase !== PHASE_ROUND_OVER) {
      this.round = round;
      this.clear();
    }
    for (const e of frame.events) {
      if (e.e !== "kill") continue;
      this.deaths.add(e.target);
      if (teamOf(this.hello, e.actor) === teamOf(this.hello, e.target)) continue;
      if (!this.kills.has(e.actor)) this.kills.set(e.actor, new Set());
      this.kills.get(e.actor).add(e.target);
    }
    if (frame.phase === PHASE_ROUND_OVER) return;
    const alive = [[], []];
    frame.players.forEach((p, slot) => p.alive && alive[teamOf(this.hello, slot)].push(slot));
    for (const team of [0, 1]) {
      if (this.size(team) > 1 && alive[team].length === 1 && alive[1 - team].length > 0) this.last[team] ??= alive[team][0];
      else if (alive[team].length > 1) this.last[team] = null; // somebody was brought back
    }
  }

  size(team) {
    return this.hello.slots.filter((_, slot) => teamOf(this.hello, slot) === team).length;
  }

  /** {kind: "ace" | "clutch" | "teamace" | "flawless", slot (whose, or null)}, or null for a round like any other. */
  of(winner) {
    if (winner !== 0 && winner !== 1) return null;
    const foes = this.size(1 - winner);
    const mine = [...this.kills].filter(([slot]) => teamOf(this.hello, slot) === winner);
    if (foes > 1) {
      const ace = mine.find(([, whom]) => whom.size === foes);
      if (ace) return { kind: "ace", slot: ace[0] };
    }
    if (this.last[winner] !== null) return { kind: "clutch", slot: this.last[winner] };
    if (foes > 1 && mine.length === this.size(winner) && new Set(mine.flatMap(([, whom]) => [...whom])).size === foes) return { kind: "teamace", slot: null };
    return [...this.deaths].some((slot) => teamOf(this.hello, slot) === winner) ? null : { kind: "flawless", slot: null };
  }
}

const TITLES = { ace: "Ace", clutch: "Clutch", teamace: "Team ace", flawless: "Flawless" };

/** The banner of a round's end: {title, line}. said: the plain title ("Round won"); reason: why it ended; you: the player's slot. */
export function endWords(said, reason, feat, hello, you) {
  if (!feat) return { title: said, line: reason };
  const who = feat.slot === null ? null : feat.slot === you ? "You" : hello.slots[feat.slot].name;
  const twice = who !== null && reason.startsWith(who); // "You took down all three of them" says who by itself
  return { title: TITLES[feat.kind], line: [twice ? null : who, said, reason].filter(Boolean).join("  ·  ") };
}
