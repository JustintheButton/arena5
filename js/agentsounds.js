// The five agents' abilities, heard: what sounds in a frame and where (AgentSounds, pure), how loud it is for a listener
// (agentSoundParams, pure), and how js/audio.js makes each sound (AGENT_VOICES: synthesis, no files).
//
// Only what the frames say is heard: a row of frame.agents.players that changed (core/include/arena/agents.h,
// write_agent_slots), a thing of frame.agents.things that is new, changed or is gone (write_agent_things). Everything stays under a
// gunshot. What goes on (the drone's hum, a fire, Paranoia on its way) is a loop: it is named again in every frame it sounds in, and
// ends by itself when it is not (AgentLoops), so nothing can go on for ever.
import { PHASE_ROUND_OVER } from "./protocol.js";
import { abilityOf } from "./agents.js";
import { soundParams } from "./audiomath.js";

const JETT = 0;
const SOVA = 1;
const OMEN = 2;
const SAGE = 3;
const PHOENIX = 4;
const JUMP = 0.5; // a step of the clock longer than this (a seek, a replay's beginning) starts nothing
// A player's row.
const AGENT = 0;
const CHARGE_C = 1;
const CHARGE_Q = 2;
const CHARGE_E = 3;
const POINTS = 4;
const COST = 5;
const WIND_INDEX = 10;
const WIND = 11;
const MODE = 12;
const SHOTS = 14;
const NEAR = 15;
const SLOW = 16;
const BITS = 18;
const LOCK = 19;
const HEAL = 20;
const DART = 21;
const REFUSED = 22;
const REFUSED_AGE = 23;
const DASHING = 1;
const OUTLINED = 2;
const BLAST_WINDING = 16;
const BRINGING_BACK = 64;
const KNIVES = 1; // the modes
const FURY = 2;
const RUN = 3;
// A thing's row: type, team, owner, x, y, z, yaw, hp, state, radius, seconds left, age, pitch.
const TYPE = 0;
const OWNER = 2;
const STATE = 8;
const TIED_TO = 2; // of a door: which of the map's it is; of an orb: who takes it (-1 nobody)
const LEFT = 10;
const AGE = 11;
const ARROW_SLOW = 18; // m/s of an arrow at no draw and at a full one (agents.h)
const ARROW_FAST = 41;
const DART_AGAIN = 5;
const DRIFT = 2.1; // m/s: how fast Jett sinks on her wind (agents.h DRIFT_FALL)
const ICE_RUN = 2.1; // m/s on a Slow Orb's ground from which the ice is heard: a run there is 2.7, a walk 1.6
/** The names of hello.agents.things this file listens for; a hello that lacks one leaves it silent. */
const THINGS = ["cloud_shot", "jett_cloud", "dark_cloud", "shock_bolt", "recon_bolt", "drone", "paranoia", "ice", "slow_shot", "slow_field", "fireball",
  "fire_field", "curveball", "shade", "beacon", "blast", "flashed", "flame", "door", "orb"];

const place = (row) => [row[3], row[4], row[5]];

export class AgentSounds {
  /** hello: the server's; without `agents` nothing ever sounds. */
  constructor(hello) {
    this.on = Boolean(hello?.agents);
    this.rate = hello?.tick_rate ?? 64;
    this.body = hello?.body ?? { stand_eye: 1.6, crouch_eye: 1.1 };
    this.type = {}; // name -> its number
    for (const name of THINGS) this.type[name] = -1;
    for (const [number, name] of Object.entries(hello?.agents?.things ?? {})) if (name in this.type) this.type[name] = Number(number);
    this.last = null; // the tick of the frame before...
    this.phase = null;
    this.rows = null; // ...its players' rows...
    this.at = []; // ...where they stood...
    this.going = []; // ...what their way sounds like: "drift", "icerun" or null...
    this.things = new Map(); // ...and its things, by what stays the same about each
    this.spare = new Map(); // the other of the two maps, so that none is made per frame
  }

  /** What sounds in this frame: [{kind, source (the slot in whose hands it is, or -1), pos, loop?, power?, along?}]. */
  update(frame) {
    const out = [];
    const agents = this.on ? frame.agents : null;
    if (!agents) {
      this.last = this.rows = null;
      this.things.clear();
      return out;
    }
    const step = this.last === null ? Infinity : frame.tick - this.last;
    // A first picture, a jump, or a round that begins: what is under way did not begin now, what is gone did not break now.
    const joined = step < 0 || step > JUMP * this.rate || (this.phase === PHASE_ROUND_OVER && frame.phase !== PHASE_ROUND_OVER);
    if (step !== 0) {
      if (!joined && this.rows) agents.players.forEach((row, slot) => this.player(out, frame, row, this.rows[slot], slot));
      if (!joined) this.knives(out, frame);
      this.follow(out, frame, agents.things, joined);
      this.rows = agents.players;
      this.last = frame.tick;
      this.phase = frame.phase;
      for (let k = 0; k < frame.players.length; k++) {
        this.going[k] = joined || !this.at[k] ? null : this.goes(frame.players[k], agents.players[k], this.at[k], step / this.rate);
        this.at[k] = frame.players[k].pos;
      }
    }
    this.loops(out, agents.things);
    frame.players.forEach((p, slot) => {
      if (this.going[slot]) out.push({ kind: this.going[slot], source: slot, pos: p.pos, loop: `${this.going[slot]}${slot}` });
    });
    return out;
  }

  /** What a player's own way sounds like, from two places and the time between: Jett sinking on her wind, a run over ice. */
  goes(p, row, was, dt) {
    if (!p.alive || !row) return null;
    const down = (was[1] - p.pos[1]) / dt;
    if (row[AGENT] === JETT && Math.abs(down - DRIFT) < 0.25) return "drift";
    const fast = Math.hypot(p.pos[0] - was[0], p.pos[2] - was[2]) / dt;
    return row[SLOW] > 0 && fast > ICE_RUN && Math.abs(down) < 1 ? "icerun" : null;
  }

  /** What one player's row says that it did not say a moment ago. */
  player(out, frame, row, was, slot) {
    const agent = row[AGENT];
    if (!was || was[AGENT] !== agent) return;
    const p = frame.players[slot];
    const pos = [p.pos[0], p.pos[1] + 1.2, p.pos[2]];
    const say = (kind, source = slot, at = pos) => out.push({ kind, source, pos: at });
    const less = (k) => row[k] < was[k];
    const begun = (k) => row[k] > 0 && !(was[k] > 0);
    const bit = (b) => (row[BITS] & b) !== 0 && (was[BITS] & b) === 0;
    // What was done to them, whoever they play (the row of somebody who plays no agent has these too).
    if (begun(NEAR)) say("nearsight");
    if (begun(SLOW)) say("slowed");
    if (row[HEAL] > was[HEAL] + 1) say("heal");
    if (bit(BRINGING_BACK)) say("revive");
    if (bit(OUTLINED)) say("revealed");
    if (row[COST] > 0 && row[POINTS] >= row[COST] && was[POINTS] < was[COST]) say("ultready");
    if (row[REFUSED] !== 0 && (row[REFUSED] !== was[REFUSED] || row[REFUSED_AGE] < was[REFUSED_AGE])) say("refused");
    if (agent < 0 || !p.alive) return;
    // The use of an ability that takes its time (wind) is heard as it begins.
    const winds = row[WIND_INDEX] > 0 && begun(WIND) ? row[WIND_INDEX] : 0;
    switch (agent) {
      case JETT:
        if (less(CHARGE_Q)) say("updraft");
        if (less(CHARGE_E)) say("tailwind");
        if (bit(DASHING)) say("dash");
        if (row[MODE] === KNIVES && was[MODE] !== KNIVES) say("knivesup");
        break;
      case SOVA:
        if (row[MODE] === FURY && was[MODE] !== FURY) say("furyup");
        if (bit(BLAST_WINDING)) say("furycharge");
        if (row[DART] > was[DART] + 0.5 * DART_AGAIN) say("dart", slot, this.droneOf(slot) ?? pos);
        break;
      case OMEN:
        if (winds === 1) say("stepout");
        if (winds === 4) say("shadows");
        if (row[LOCK] > 0 && was[WIND_INDEX] === 1 && row[WIND_INDEX] === 0) say("teleport");
        if (was[LOCK] > 0 && !(row[LOCK] > 0) && Math.hypot(p.pos[0] - this.at[slot][0], p.pos[2] - this.at[slot][2]) > 1) say("teleportfar"); // X
        break;
      case SAGE:
        if (winds === 2) say("orbcast");
        if (winds === 4) say("revivecast");
        break;
      case PHOENIX:
        if (row[MODE] === RUN && was[MODE] !== RUN) say("runback");
        if (was[MODE] === RUN && row[MODE] !== RUN) say("runreturn");
        break;
      default:
    }
  }

  /** Blade Storm's throws, by the shots themselves: a kill fills the five up on the same tick, so their number does not tell. */
  knives(out, frame) {
    let threw = 0; // who, as bits: five at once are one sound
    for (const e of frame.events ?? []) {
      if (e.e !== "shot" || threw >> e.actor & 1) continue;
      const a = abilityOf(e.weapon);
      if (a?.agent !== JETT || a.index !== 3) continue;
      threw |= 1 << e.actor;
      const p = frame.players[e.actor];
      if (p) out.push({ kind: "knife", source: e.actor, pos: [p.pos[0], p.pos[1] + 1.2, p.pos[2]] });
    }
  }

  droneOf(slot) {
    for (const was of this.things.values()) if (was[TYPE] === this.type.drone && was[OWNER] === slot) return place(was);
    return null;
  }

  /** The things: which are new, which changed, which are gone. */
  follow(out, frame, rows, joined) {
    const type = this.type;
    const now = this.spare;
    now.clear();
    let ice = null; // a wall's parts of this frame sound once, in their middle
    let parts = 0;
    for (const row of rows) {
      const kind = row[TYPE];
      const born = Math.round(frame.tick - row[AGE] * this.rate);
      let key = kind + 64 * (row[OWNER] + 1) + 1024 * (born + 4096);
      if (kind === type.ice) key = `${key}|${Math.round(row[3] * 4)}|${Math.round(row[5] * 4)}`;
      if (kind === type.flame) { // a wall of fire is many points: one thing
        key = -1 - row[OWNER];
        if (now.has(key)) continue;
      }
      if (kind === type.door || kind === type.orb) key = `${kind}|${row[3].toFixed(1)}|${row[5].toFixed(1)}`; // it stays the same one all round
      const was = this.things.get(key);
      now.set(key, row);
      if (joined) continue;
      if (was) this.changed(out, row, was);
      else if (kind === type.ice) {
        ice ??= [0, 0, 0];
        for (let i = 0; i < 3; i++) ice[i] += row[3 + i];
        parts++;
      } else this.begins(out, frame, row);
    }
    if (parts > 0) out.push({ kind: "wall", source: -1, pos: ice.map((v) => v / parts) });
    if (!joined) this.ended(out, now);
    this.spare = this.things;
    this.things = now;
  }

  /** A thing that was not there in the frame before. */
  begins(out, frame, row) {
    const type = this.type;
    const pos = place(row);
    const owner = row[OWNER];
    const say = (kind, source = -1) => out.push({ kind, source, pos });
    switch (row[TYPE]) {
      case type.cloud_shot: say("cloudthrow", owner); break;
      case type.jett_cloud: say("cloudland"); break;
      case type.dark_cloud: out.push({ kind: "darkcast", source: owner, pos: frame.players[owner]?.pos ?? pos }); break;
      case type.shock_bolt:
      case type.recon_bolt: out.push({ kind: "bow", source: owner, pos, power: this.drawn(frame.players[owner], row) }); break;
      case type.drone: say("dronestart", owner); break;
      case type.paranoia: say("paranoia", owner); break;
      case type.slow_shot:
      case type.fireball: say("throw", owner); break;
      case type.slow_field: say("slowland"); break;
      case type.fire_field: say("fireland"); break;
      case type.curveball: say("curveball", owner); break;
      case type.shade: say("shade"); break;
      case type.blast: say("fury", owner); break;
      case type.flashed: say(row[STATE] === 1 ? "shock" : "curvepop"); break;
      case type.flame: say("blaze", owner); break;
      default: // the beacon: "runback" is said of its player
    }
  }

  /** How far the bow was drawn, 0 to 1: from the way the arrow has come since the eye it left (0.3 m from it). */
  drawn(p, row) {
    if (!p) return 0.5;
    const eye = p.pos[1] + this.body.stand_eye + (this.body.crouch_eye - this.body.stand_eye) * (p.crouch ?? 0);
    const way = Math.hypot(row[3] - p.pos[0], row[4] - eye, row[5] - p.pos[2]) - 0.3;
    const speed = way / (Math.max(0, row[AGE]) + 1 / this.rate);
    return Math.min(1, Math.max(0, (speed - ARROW_SLOW) / (ARROW_FAST - ARROW_SLOW)));
  }

  changed(out, row, was) {
    const type = this.type;
    const say = (kind) => out.push({ kind, source: -1, pos: place(row) });
    if (row[TYPE] === type.door) {
      if (row[LEFT] > 0 && !(was[LEFT] > 0)) say("doormove");
      else if (was[LEFT] > 0 && !(row[LEFT] > 0)) say("doorstop");
    }
    if (row[TYPE] === type.orb && row[TIED_TO] >= 0 && was[TIED_TO] < 0) say("orbtake");
    if (row[TYPE] === type.dark_cloud && row[AGE] >= 0 && was[AGE] < 0) out.push({ kind: "darkland", source: row[OWNER], pos: place(row) });
    if ((row[TYPE] === type.shock_bolt || row[TYPE] === type.recon_bolt) && row[STATE] < was[STATE]) {
      if (row[STATE] >= 0) say("bounce");
      else say(row[STATE] === -1 ? "reconstick" : "reconpulse");
    }
  }

  /** The things of the frame before that this one has no more. */
  ended(out, now) {
    const type = this.type;
    const soon = 3 / this.rate; // its own time was up: it did not break
    let ice = null;
    for (const [key, was] of this.things) {
      if (now.has(key)) continue;
      if (was[TYPE] === type.ice) ice ??= place(was);
      else if (was[TYPE] === type.door) out.push({ kind: "doorbreak", source: -1, pos: place(was) });
      else if (was[TYPE] === type.orb && was[TIED_TO] >= 0) out.push({ kind: "orbtaken", source: -1, pos: place(was) });
      else if (was[TYPE] === type.drone) out.push({ kind: "droneend", source: -1, pos: place(was) });
      else if (was[TYPE] === type.recon_bolt && was[STATE] < 0) { // the last pulse takes it along
        out.push({ kind: was[LEFT] <= soon ? "reconpulse" : "reconbreak", source: -1, pos: place(was) });
      }
    }
    if (ice) out.push({ kind: "icebreak", source: -1, pos: ice });
  }

  /** What goes on sounding: named in every frame. A wall of fire sounds from its point nearest to the listener (`along`: its rows). */
  loops(out, rows) {
    const type = this.type;
    let walls = 0; // the owners whose wall of fire is named already, as bits
    for (const row of rows) {
      const owner = row[OWNER];
      if (row[TYPE] === type.drone) out.push({ kind: "drone", source: -1, pos: place(row), loop: `drone${owner}` });
      else if (row[TYPE] === type.paranoia) out.push({ kind: "paranoiapass", source: -1, pos: place(row), loop: `paranoia${owner}` });
      else if (row[TYPE] === type.fire_field) out.push({ kind: "fire", source: -1, pos: place(row), loop: `fire${owner}` });
      else if (row[TYPE] === type.flame && !(walls >> owner & 1)) {
        walls |= 1 << owner;
        const along = rows.filter((r) => r[TYPE] === type.flame && r[OWNER] === owner);
        out.push({ kind: "fire", source: -1, pos: place(row), loop: `blaze${owner}`, along });
      }
    }
  }
}

// ---- how each is made ----
//
// `play(k, params)` builds one sound from audio.js's own pieces (k: {t, dest, start, thump, noiseBurst, click, ringing, note, air}),
// `seconds` long. `level` makes them all equally loud at a gain of 1 (the loudest 50 ms about 0.15; a gunshot's recording as it is
// played: 0.18), so the gains can be compared: `own` for the player in whose hands it is; `near` and `range` beside it and how far it
// carries, in metres (near 0: nobody else hears it); `least`: the whole map hears it, at least this loud; `wet`: its share in the room.
export const AGENT_VOICES = {
  // ---- the map's doors and orbs ----
  doormove: { seconds: 3.1, level: 1.2, own: 0.45, near: 0.7, range: 45, wet: 0.08, play(k) { // two warning tones, then plates that run down their rails
    for (const at of [0, 0.22]) k.at(at).note({ type: "square", freq: 740, peak: 0.14, attack: 0.005, decay: 0.16 });
    for (let i = 0; i < 9; i++) { k.at(0.35 + 0.28 * i).thump(105, 60, 0.4, 0.13); k.at(0.35 + 0.28 * i).click(900, 0.35, 0.03); }
    k.at(0.3).air({ freq: 240, to: 190, q: 1.4, peak: 0.6, attack: 0.3, decay: 2.3 });
  } },
  doorstop: { seconds: 0.6, level: 1.5, own: 0.5, near: 0.8, range: 45, wet: 0.1, play(k) {
    k.thump(85, 38, 1, 0.32);
    k.ringing(310, 0.3, 0.35);
    k.click(1200, 0.7, 0.04);
  } },
  doorbreak: { seconds: 0.9, level: 1.5, own: 0.5, near: 0.85, range: 50, wet: 0.1, play(k) {
    k.thump(120, 36, 1, 0.35);
    for (const [at, f] of [[0, 520], [0.05, 830], [0.11, 410], [0.2, 640]]) k.at(at).ringing(f, 0.28, 0.3);
    k.air({ type: "highpass", freq: 1400, to: 700, peak: 0.6, attack: 0.004, decay: 0.45 });
  } },
  orbtake: { seconds: 2.0, level: 0.7, own: 0.35, near: 0.5, range: 25, play(k) { // it winds up for as long as it takes
    k.note({ freq: 220, to: 660, peak: 0.3, attack: 1.7, decay: 0.25 });
    k.air({ freq: 500, to: 2400, q: 3, peak: 0.4, attack: 1.6, decay: 0.3 });
  } },
  orbtaken: { seconds: 0.9, level: 0.9, own: 0.4, near: 0.55, range: 25, play(k) {
    for (const [at, f] of [[0, 784], [0.07, 1175], [0.14, 1568]]) k.at(at).note({ freq: f, peak: 0.3, attack: 0.004, decay: 0.5 });
  } },
  // ---- Jett: moving air ----
  cloudthrow: { seconds: 0.3, level: 1.4, own: 0.3, near: 0.45, range: 15, play(k) {
    k.air({ freq: 700, to: 1900, q: 1.1, peak: 0.8, attack: 0.05, decay: 0.2 });
  } },
  cloudland: { seconds: 0.8, level: 1.1, own: 0.35, near: 0.55, range: 22, play(k) { // a soft burst that spreads
    k.air({ type: "lowpass", freq: 1500, to: 260, peak: 1, attack: 0.04, decay: 0.7 });
    k.air({ freq: 2600, to: 900, q: 0.8, peak: 0.25, attack: 0.02, decay: 0.35 });
  } },
  updraft: { seconds: 0.75, level: 0.93, own: 0.36, near: 0.6, range: 22, play(k) { // from below upwards
    k.air({ freq: 260, to: 1700, q: 1.3, peak: 1, attack: 0.09, decay: 0.55 });
    k.note({ freq: 150, to: 330, peak: 0.18, attack: 0.06, decay: 0.4 });
  } },
  tailwind: { seconds: 0.95, level: 0.75, own: 0.3, near: 0.4, range: 12, play(k) { // the wind gathers
    k.air({ freq: 500, to: 1300, q: 2.4, peak: 0.8, attack: 0.5, decay: 0.4 });
    k.note({ freq: 392, to: 523, peak: 0.08, attack: 0.45, decay: 0.4 });
  } },
  dash: { seconds: 0.55, level: 1.35, own: 0.42, near: 0.75, range: 26, play(k) { // a gust that goes by
    k.air({ freq: 2400, to: 420, q: 0.9, peak: 1, attack: 0.02, decay: 0.42 });
    k.air({ type: "highpass", freq: 3800, to: 2200, peak: 0.22, attack: 0.01, decay: 0.16 });
    k.thump(120, 55, 0.4, 0.14);
  } },
  knivesup: { seconds: 1.1, level: 1.05, own: 0.32, near: 0.55, range: 26, play(k) { // five blades, one after another
    [1865, 2093, 2349, 2794, 3136].forEach((freq, i) => k.at(0.1 * i).ringing(freq, 0.14, 0.42));
    k.air({ freq: 900, to: 2400, q: 1.6, peak: 0.4, attack: 0.3, decay: 0.4 });
  } },
  knife: { seconds: 0.35, level: 2.2, own: 0.38, near: 0.6, range: 28, play(k) {
    const v = k.vary(0.06);
    k.air({ freq: 3200 * v, to: 1300 * v, q: 1.5, peak: 0.9, attack: 0.006, decay: 0.13 });
    k.ringing(2960 * v, 0.2, 0.2);
  } },
  // ---- Sova: wood, string and a clear tone ----
  bow: { seconds: 0.5, level: 1.8, own: 0.42, near: 0.6, range: 26, play(k, { power = 0.5 }) { // the string, lower and harder the farther it was drawn
    const f = 190 - 60 * power;
    k.note({ type: "triangle", freq: f * 1.5, to: f, peak: 0.45 + 0.4 * power, attack: 0.002, decay: 0.16 });
    k.click(1500, 0.5 + 0.4 * power, 0.02);
    k.air({ freq: 2100 + 1900 * power, to: 900, q: 1.1, peak: 0.25 + 0.55 * power, attack: 0.012, decay: 0.2 + 0.16 * power });
  } },
  bounce: { seconds: 0.2, level: 4, own: 0.3, near: 0.45, range: 18, play(k) {
    k.click(2300, 0.8, 0.02);
    k.ringing(1760, 0.16, 0.13);
  } },
  shock: { seconds: 0.7, level: 1.4, own: 0.42, near: 0.8, range: 32, wet: 0.08, play(k) { // a bolt of electricity
    for (const at of [0, 0.05, 0.085, 0.15, 0.24]) k.at(at).click(3400 - 6000 * at, 1.1 - 2.5 * at, 0.025);
    k.air({ type: "highpass", freq: 1800, to: 3400, peak: 0.45, attack: 0.002, decay: 0.3 });
    k.note({ type: "sawtooth", freq: 420, to: 90, peak: 0.28, attack: 0.002, decay: 0.32 });
    k.thump(130, 48, 0.55, 0.2);
  } },
  reconstick: { seconds: 0.3, level: 2.2, own: 0.35, near: 0.5, range: 22, play(k) {
    k.click(1100, 0.9, 0.03);
    k.note({ freq: 1318, peak: 0.25, attack: 0.02, decay: 0.2 });
  } },
  reconpulse: { seconds: 1.2, level: 0.58, own: 0.4, near: 0.6, range: 34, wet: 0.1, play(k) { // a sonar's ping
    k.note({ freq: 1244, to: 1175, peak: 0.5, attack: 0.006, decay: 1.0 });
    k.note({ freq: 2489, to: 2350, peak: 0.14, attack: 0.004, decay: 0.5 });
    k.air({ freq: 1244, to: 700, q: 6, peak: 0.4, attack: 0.03, decay: 0.6 });
  } },
  reconbreak: { seconds: 0.3, level: 4, own: 0.35, near: 0.5, range: 24, play(k) {
    k.click(2600, 0.8, 0.03);
    k.note({ type: "sawtooth", freq: 900, to: 180, peak: 0.2, decay: 0.2 });
  } },
  dronestart: { seconds: 0.6, level: 0.67, own: 0.32, near: 0.5, range: 24, play(k) { // the wings open and it spins up
    k.click(1700, 0.6, 0.025);
    k.at(0.07).click(2200, 0.6, 0.025);
    k.note({ type: "triangle", freq: 120, to: 330, peak: 0.4, attack: 0.1, decay: 0.42 });
  } },
  droneend: { seconds: 0.6, level: 2.8, own: 0.35, near: 0.55, range: 26, play(k) {
    k.note({ type: "sawtooth", freq: 330, to: 60, peak: 0.24, attack: 0.01, decay: 0.45 });
    k.click(1400, 0.8, 0.05);
  } },
  dart: { seconds: 0.25, level: 2.6, own: 0.36, near: 0.5, range: 24, play(k) {
    k.air({ freq: 3600, to: 1500, q: 1.4, peak: 0.8, attack: 0.003, decay: 0.12 });
    k.note({ freq: 700, to: 320, peak: 0.3, attack: 0.002, decay: 0.09 });
  } },
  revealed: { seconds: 0.6, level: 0.75, own: 0.3, near: 0, range: 1, play(k) {
    k.note({ freq: 932, peak: 0.4, attack: 0.004, decay: 0.16 });
    k.at(0.12).note({ freq: 740, peak: 0.4, attack: 0.004, decay: 0.3 });
  } },
  furyup: { seconds: 1.0, level: 0.8, own: 0.34, near: 0.55, range: 30, play(k) {
    for (const [i, freq] of [294, 440, 587].entries()) k.at(0.12 * i).note({ type: "triangle", freq, peak: 0.28, attack: 0.05, decay: 0.55 });
    k.air({ freq: 600, to: 2600, q: 2, peak: 0.4, attack: 0.45, decay: 0.3 });
  } },
  furycharge: { seconds: 1.1, level: 0.55, own: 0.34, near: 0.6, least: 0.1, play(k) { // the second in which it can be stepped out of
    k.note({ type: "sawtooth", freq: 110, to: 440, peak: 0.16, attack: 0.85, decay: 0.2 });
    k.note({ freq: 330, to: 1320, peak: 0.26, attack: 0.9, decay: 0.15 });
    k.air({ freq: 500, to: 3200, q: 2.6, peak: 0.6, attack: 0.9, decay: 0.15 });
  } },
  fury: { seconds: 1.3, level: 0.95, own: 0.5, near: 0.85, least: 0.2, wet: 0.16, play(k) { // a beam through everything
    k.air({ type: "lowpass", freq: 3800, to: 300, peak: 0.8, attack: 0.004, decay: 0.9 });
    k.note({ type: "sawtooth", freq: 700, to: 110, peak: 0.24, attack: 0.003, decay: 0.7 });
    k.note({ freq: 1400, to: 520, peak: 0.22, attack: 0.003, decay: 0.5 });
    k.thump(105, 38, 0.8, 0.4);
  } },
  // ---- Omen: low, breathed, backwards ----
  stepout: { seconds: 0.8, level: 0.58, own: 0.32, near: 0.45, range: 16, play(k) { // drawn in
    k.air({ freq: 1300, to: 260, q: 1.8, peak: 0.9, attack: 0.5, decay: 0.24 });
    k.note({ freq: 196, to: 98, peak: 0.24, attack: 0.5, decay: 0.24 });
  } },
  teleport: { seconds: 0.75, level: 1.3, own: 0.4, near: 0.65, range: 12.5, play(k) { // and let go
    k.air({ type: "lowpass", freq: 300, to: 1500, peak: 0.9, attack: 0.03, decay: 0.3 });
    k.air({ freq: 900, to: 280, q: 2, peak: 0.6, attack: 0.02, decay: 0.55 });
    k.thump(92, 40, 0.6, 0.3);
  } },
  teleportfar: { seconds: 0.75, level: 1.3, own: 0.4, near: 0.65, range: 22.5, play(k) { // and let go
    k.air({ type: "lowpass", freq: 300, to: 1500, peak: 0.9, attack: 0.03, decay: 0.3 });
    k.air({ freq: 900, to: 280, q: 2, peak: 0.6, attack: 0.02, decay: 0.55 });
    k.thump(92, 40, 0.6, 0.3);
  } },
  paranoia: { seconds: 1.0, level: 1.1, own: 0.4, near: 0.7, range: 30, play(k) {
    k.air({ freq: 240, to: 1050, q: 1.6, peak: 1, attack: 0.05, decay: 0.7 });
    k.note({ type: "sawtooth", freq: 82, to: 123, peak: 0.2, attack: 0.05, decay: 0.7 });
    k.note({ type: "sawtooth", freq: 87, to: 131, peak: 0.16, attack: 0.05, decay: 0.7 });
  } },
  nearsight: { seconds: 1.3, level: 0.7, own: 0.4, near: 0, range: 1, play(k) { // it went through you: the world dulls
    k.air({ type: "lowpass", freq: 1600, to: 160, peak: 0.9, attack: 0.02, decay: 1.1 });
    k.note({ freq: 233, to: 116, peak: 0.4, attack: 0.02, decay: 0.9 });
  } },
  darkcast: { seconds: 0.5, level: 1.05, own: 0.32, near: 0.35, range: 14, play(k) {
    k.air({ freq: 420, to: 1200, q: 1.5, peak: 0.8, attack: 0.06, decay: 0.32 });
    k.note({ freq: 147, to: 220, peak: 0.25, attack: 0.04, decay: 0.3 });
  } },
  darkland: { seconds: 1.1, level: 0.55, own: 0.35, near: 0, range: 0, play(k) { // the dark sphere closes: for his own ears (11.00)
    k.air({ type: "lowpass", freq: 900, to: 150, peak: 1, attack: 0.08, decay: 0.95 });
    k.note({ freq: 110, to: 73, peak: 0.4, attack: 0.06, decay: 0.8 });
  } },
  shadows: { seconds: 1.8, level: 0.5, own: 0.36, near: 0.6, least: 0.16, wet: 0.2, play(k) { // the whole map is told that he is coming
    k.air({ freq: 1000, to: 200, q: 2.2, peak: 0.8, attack: 1.0, decay: 0.7 });
    for (const freq of [98, 147, 156]) k.note({ type: "triangle", freq, to: freq * 0.94, peak: 0.24, attack: 0.7, decay: 1.0 });
  } },
  shade: { seconds: 1.6, level: 0.5, own: 0.35, near: 0.65, range: 22.5, play(k) {
    k.air({ freq: 300, to: 760, q: 3, peak: 0.9, attack: 0.7, decay: 0.8 });
    k.note({ freq: 156, to: 147, peak: 0.3, attack: 0.5, decay: 1.0 });
  } },
  // ---- Sage: glass, bells and ice ----
  wall: { seconds: 1.5, level: 0.8, own: 0.42, near: 0.75, range: 32, wet: 0.08, play(k) { // stone-hard ice grows out of the ground
    k.thump(85, 36, 0.8, 0.5);
    k.air({ type: "lowpass", freq: 420, to: 1500, peak: 0.6, attack: 0.25, decay: 0.7 });
    [1568, 1760, 2093, 2637, 3136].forEach((freq, i) => k.at(0.09 * i + 0.04).ringing(freq, 0.1, 0.5));
    for (let i = 0; i < 6; i++) k.at(0.1 * i + 0.03).click(2400 + 350 * i, 0.45, 0.03);
  } },
  icebreak: { seconds: 0.8, level: 1.7, own: 0.42, near: 0.75, range: 28, play(k) {
    k.air({ type: "highpass", freq: 2200, to: 4200, peak: 0.5, attack: 0.001, decay: 0.24 });
    for (let i = 0; i < 7; i++) k.at(0.045 * i).ringing(1900 + ((i * 1117) % 2300), 0.16 - 0.016 * i, 0.22);
    k.thump(150, 60, 0.5, 0.12);
  } },
  orbcast: { seconds: 0.7, level: 0.55, own: 0.28, near: 0.3, range: 10, play(k) {
    k.note({ freq: 660, to: 880, peak: 0.3, attack: 0.3, decay: 0.3 });
    k.air({ freq: 1700, to: 3000, q: 4, peak: 0.4, attack: 0.3, decay: 0.3 });
  } },
  throw: { seconds: 0.25, level: 2.2, own: 0.3, near: 0.4, range: 14, play(k) {
    k.air({ freq: 800, to: 1700, q: 1.2, peak: 0.8, attack: 0.04, decay: 0.15 });
  } },
  slowland: { seconds: 1.3, level: 0.78, own: 0.38, near: 0.6, range: 24, play(k) { // it freezes outwards
    k.ringing(1245, 0.22, 0.6);
    k.air({ type: "highpass", freq: 3000, to: 5200, peak: 0.3, attack: 0.1, decay: 0.9 });
    for (let i = 0; i < 9; i++) k.at(0.03 + 0.012 * i * i * 0.9).click(2700 + ((i * 731) % 1500), 0.5 - 0.035 * i, 0.02);
  } },
  slowed: { seconds: 0.35, level: 3, own: 0.3, near: 0, range: 1, play(k) { // the ice under one's own feet
    for (let i = 0; i < 4; i++) k.at(0.05 * i).click(1900 + 420 * i, 0.6, 0.022);
  } },
  heal: { seconds: 1.5, level: 0.65, own: 0.34, near: 0.5, range: 18, play(k) {
    [523, 659, 784, 1047].forEach((freq, i) => k.at(0.11 * i).note({ freq, peak: 0.26, attack: 0.05, decay: 0.8 }));
    k.at(0.33).note({ freq: 2093, peak: 0.08, attack: 0.05, decay: 0.7 });
  } },
  revivecast: { seconds: 2.0, level: 0.5, own: 0.34, near: 0.5, range: 22, play(k) { // two seconds of gathering
    [262, 392, 523].forEach((freq, i) => k.at(0.3 * i).note({ freq, peak: 0.24, attack: 0.9, decay: 0.7 }));
    k.air({ freq: 900, to: 2600, q: 3, peak: 0.45, attack: 1.6, decay: 0.3 });
  } },
  revive: { seconds: 2.2, level: 0.58, own: 0.42, near: 0.7, range: 36, wet: 0.12, play(k) { // rises for 1.3 s, then he stands
    k.note({ freq: 262, to: 523, peak: 0.3, attack: 1.2, decay: 0.3 });
    k.air({ freq: 700, to: 3400, q: 2.4, peak: 0.5, attack: 1.2, decay: 0.3 });
    for (const freq of [523, 784, 1047, 1319]) k.at(1.25).note({ freq, peak: 0.22, attack: 0.01, decay: 0.8 });
  } },
  // ---- Phoenix: fire ----
  blaze: { seconds: 1.0, level: 1.2, own: 0.4, near: 0.65, range: 26, play(k) { // runs away along the ground
    k.air({ type: "lowpass", freq: 380, to: 2300, peak: 0.9, attack: 0.12, decay: 0.75 });
    k.air({ freq: 700, to: 1500, q: 0.8, peak: 0.4, attack: 0.05, decay: 0.7 });
    k.thump(100, 45, 0.5, 0.2);
  } },
  fireland: { seconds: 0.9, level: 1.1, own: 0.42, near: 0.7, range: 28, play(k) {
    k.thump(120, 42, 0.7, 0.22);
    k.air({ type: "lowpass", freq: 2600, to: 420, peak: 0.9, attack: 0.02, decay: 0.75 });
    for (let i = 0; i < 6; i++) k.at(0.06 + 0.09 * i).click(1700 + ((i * 911) % 1600), 0.45, 0.016);
  } },
  curveball: { seconds: 0.7, level: 0.85, own: 0.32, near: 0.55, range: 24, play(k) { // the warning before the flash
    k.note({ freq: 880, to: 1760, peak: 0.24, attack: 0.04, decay: 0.55 });
    k.air({ freq: 1500, to: 3200, q: 2, peak: 0.6, attack: 0.05, decay: 0.5 });
  } },
  curvepop: { seconds: 0.7, level: 1.6, own: 0.45, near: 0.8, range: 34, wet: 0.08, play(k) {
    k.noiseBurst({ type: "highpass", freq: 1900, peak: 0.6, attack: 0.001, decay: 0.09 });
    k.thump(240, 70, 0.7, 0.12);
    k.note({ freq: 2637, to: 2350, peak: 0.2, attack: 0.002, decay: 0.55 });
  } },
  runback: { seconds: 1.4, level: 0.75, own: 0.4, near: 0.65, least: 0.12, wet: 0.1, play(k) {
    k.air({ type: "lowpass", freq: 300, to: 2400, peak: 0.8, attack: 0.3, decay: 0.8 });
    [294, 370, 440, 587].forEach((freq, i) => k.at(0.13 * i).note({ type: "triangle", freq, peak: 0.26, attack: 0.02, decay: 0.6 }));
  } },
  runreturn: { seconds: 1.4, level: 0.8, own: 0.42, near: 0.7, range: 34, wet: 0.1, play(k) { // the same notes, back down
    k.air({ type: "lowpass", freq: 2400, to: 280, peak: 0.9, attack: 0.04, decay: 1.0 });
    [587, 440, 370, 294].forEach((freq, i) => k.at(0.1 * i).note({ type: "triangle", freq, peak: 0.26, attack: 0.01, decay: 0.55 }));
    k.thump(110, 48, 0.6, 0.25);
  } },
  // ---- all of them ----
  ultready: { seconds: 1.0, level: 0.75, own: 0.26, near: 0, range: 1, play(k) {
    k.note({ type: "triangle", freq: 784, peak: 0.32, attack: 0.006, decay: 0.3 });
    k.at(0.13).note({ type: "triangle", freq: 1175, peak: 0.36, attack: 0.006, decay: 0.7 });
  } },
  refused: { seconds: 0.18, level: 1.3, own: 0.22, near: 0, range: 1, play(k) {
    k.note({ type: "triangle", freq: 196, peak: 0.5, attack: 0.003, decay: 0.05 });
    k.at(0.07).note({ type: "triangle", freq: 185, peak: 0.5, attack: 0.003, decay: 0.07 });
  } },
  // ---- what goes on: `loop(k)` starts it, AgentLoops ends it ----
  drone: { own: 0.15, near: 0.2, range: 22, loop(k) {
    const beat = k.tremble(23, 0.35);
    for (const [type, freq, peak] of [["triangle", 164, 0.6], ["triangle", 167, 0.5], ["sine", 986, 0.05]]) k.hold({ type, freq, peak, into: beat });
    k.wind({ type: "bandpass", freq: 620, q: 1.4, peak: 0.5, into: beat });
  } },
  fire: { own: 0.3, near: 0.42, range: 11, loop(k) {
    k.crackle(0.9);
    k.wind({ type: "lowpass", freq: 420, q: 0.5, peak: 0.55, into: k.tremble(3.1, 0.2) });
  } },
  drift: { own: 0.2, near: 0.26, range: 14, loop(k) { // Jett sinks on her wind
    k.wind({ type: "bandpass", freq: 820, q: 1.1, peak: 1.1, into: k.tremble(5, 0.25) });
  } },
  icerun: { own: 0.3, near: 0.42, range: 25, loop(k) { // ice breaking under feet that run
    k.crackle(1.4);
    k.wind({ type: "highpass", freq: 3200, q: 0.5, peak: 0.12, into: k.tremble(6, 0.6) });
  } },
  paranoiapass: { own: 0.2, near: 0.3, range: 20, loop(k) {
    k.wind({ type: "bandpass", freq: 330, q: 1.4, peak: 1.3, into: k.tremble(7, 0.3) });
    for (const freq of [73, 77]) k.hold({ type: "triangle", freq, peak: 0.45, into: k.dest });
  } },
};

/**
 * Where a sound of these sits for a listener: what audiomath.js soundParams gives (gain, pan, brightness, far), or null when
 * it is too far off or for somebody else's ears only. `listener` and `own` as there.
 */
export function agentSoundParams(listener, sound, { own = false } = {}) {
  const voice = AGENT_VOICES[sound.kind];
  if (!voice) return null;
  const power = sound.power ?? 0.5;
  if (own) return { gain: voice.own, pan: 0, brightness: 1, far: 0, power };
  if (!(voice.near > 0)) return null;
  const away = Math.hypot(sound.pos[0] - listener.pos[0], listener.topDown ? 0 : sound.pos[1] - listener.pos[1], sound.pos[2] - listener.pos[2]);
  if (voice.least === undefined && away >= voice.range) return null;
  // The direction is reckoned as a gunshot's is: a sound the whole map hears, so never null.
  const p = soundParams(listener, { kind: "gunshot", pos: sound.pos });
  const behind = (1 - p.brightness) / 0.55; // 0 in front, 1 directly behind
  const everywhere = voice.least !== undefined;
  const gain = everywhere ? voice.least + (voice.near - voice.least) / (1 + away / 6) ** 1.2 : voice.near * (1 - away / voice.range) ** 1.5;
  return { gain: gain * (1 - 0.2 * behind), pan: p.pan, brightness: p.brightness, far: p.far * (everywhere ? 1 : 0.5), power };
}

/** Noise through a filter that glides from `freq` to `to` Hz: moving air. */
function airOf(tools, t, dest, start) {
  return ({ type = "bandpass", freq, to = freq, q = 0.7, peak, attack = 0.02, decay }) => {
    const ctx = tools.context();
    const s = tools.noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak * (type === "bandpass" ? 1 + 0.5 * q : 1), t + attack); // a narrow band lets less through
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    s.connect(f);
    f.connect(g);
    g.connect(dest);
    start(s, Math.random() * 0.5);
  };
}

/** audio.js's pieces, bound to one voice; `at(s)`: the same pieces, s seconds later. */
function pieces(tools, t, dest, start) {
  return {
    at: (seconds) => pieces(tools, t + seconds, dest, start),
    vary: (share) => 1 + share * (2 * Math.random() - 1),
    air: airOf(tools, t, dest, start),
    thump: (freq, end, peak, decay) => tools.thump(t, dest, start)(freq, end, peak, decay),
    noiseBurst: (o) => tools.noiseBurst(t, dest, start, o),
    click: (freq, peak, decay) => tools.click(t, dest, start, freq, peak, decay),
    ringing: (freq, peak, decay) => tools.ringing(t, dest, start, freq, peak, decay),
    note: (o) => tools.note(t, dest, start, o),
  };
}

/**
 * The voices as audio.js's own `synth` has them: kind -> (params) => stop. tools: audio.js's {context: () => ctx, voice,
 * noiseSource, thump, noiseBurst, click, ringing, note}.
 */
export function agentSynth(tools) {
  const out = {};
  for (const [kind, v] of Object.entries(AGENT_VOICES)) {
    if (v.loop) continue;
    out[kind] = (params) => {
      const build = (t, dest, start) => v.play(pieces(tools, t, dest, start), params);
      return tools.voice({ ...params, gain: params.gain * v.level }, v.seconds, build, v.wet ?? 0);
    };
  }
  return out;
}

const MAX_LOOPS = 6;
const REFRESH = 0.08; // seconds between two looks at where a loop is
const HOLD = 0.35; // a loop nobody named for this long fades...
const GLIDE = 0.06;
const GONE = 0.8; // ...and is over by then, even if the page stands still

/** The sounds that go on. Each is told its place again and again; one that is not told ends by itself. */
export class AgentLoops {
  /** tools: as agentSynth's; out: () => the node they go into. */
  constructor(tools, out) {
    this.tools = tools;
    this.out = out;
    this.on = new Map(); // loop id -> its nodes
    this.grain = null; // the fire's crackling, made once
  }

  /** One frame: `sounds` as AgentSounds.update gives them (those without `loop` are passed over), `slot` the listener's own or null. */
  update(sounds, listener, slot = null) {
    const ctx = this.tools.context();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const s of sounds) {
      if (!s.loop) continue;
      const at = s.along ? { ...s, pos: nearest(s.along, listener.pos) } : s;
      const params = agentSoundParams(listener, at, { own: slot !== null && s.source === slot });
      if (!params) continue; // out of earshot: it fades
      const l = this.on.get(s.loop) ?? this.begin(s, params, now);
      if (!l || now - l.told < REFRESH) continue;
      l.told = now;
      this.tell(l, params, now);
    }
    for (const [id, l] of this.on) if (l.over || now - l.told > GONE) this.on.delete(id);
  }

  tell(l, params, now) {
    const g = l.gain.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(params.gain, now, GLIDE);
    g.setTargetAtTime(0, now + HOLD, GLIDE);
    l.pan?.pan.setTargetAtTime(params.pan, now, GLIDE);
    l.tone.frequency.setTargetAtTime(Math.max(700, 400 + 17600 * params.brightness ** 2), now, GLIDE);
    for (const src of l.sources) src.stop(now + GONE);
  }

  begin(s, params, now) {
    const voice = AGENT_VOICES[s.kind];
    if (!voice?.loop || this.on.size >= MAX_LOOPS) return null;
    const ctx = this.tools.context();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    const pan = ctx.createStereoPanner?.() ?? null;
    if (pan) tone.connect(pan).connect(gain);
    else tone.connect(gain);
    gain.connect(this.out());
    const l = { gain, tone, pan, sources: [], told: -Infinity, over: false };
    const run = (src, offset) => {
      l.sources.push(src);
      src.start(now, offset ?? 0);
    };
    voice.loop(this.steady(ctx, tone, run));
    l.sources[0].onended = () => {
      l.over = true;
      gain.disconnect();
    };
    if (pan) pan.pan.value = params.pan;
    this.on.set(s.loop, l);
    return l;
  }

  /** What a loop is made of. */
  steady(ctx, dest, run) {
    const level = (peak, into) => {
      const g = ctx.createGain();
      g.gain.value = peak;
      g.connect(into);
      return g;
    };
    return {
      dest,
      hold: ({ type, freq, peak, into }) => { // a tone
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = freq;
        o.connect(level(peak, into));
        run(o);
      },
      wind: ({ type, freq, q, peak, into }) => { // noise through a filter
        const n = this.tools.noiseSource();
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q;
        n.connect(f).connect(level(peak, into));
        run(n, Math.random() * 0.5);
      },
      tremble: (freq, share) => { // a level that goes up and down `freq` times a second
        const g = level(1 - share, dest);
        const o = ctx.createOscillator();
        o.frequency.value = freq;
        const depth = ctx.createGain();
        depth.gain.value = share;
        o.connect(depth).connect(g.gain);
        run(o);
        return g;
      },
      crackle: (peak) => {
        const n = ctx.createBufferSource();
        n.buffer = this.grain ??= crackling(ctx);
        n.loop = true;
        n.connect(level(peak, dest));
        run(n, Math.random());
      },
    };
  }

  /** Ends all of them: the page goes away, or a replay begins. */
  clear() {
    const ctx = this.tools.context();
    if (ctx) {
      for (const l of this.on.values()) {
        l.gain.gain.cancelScheduledValues(ctx.currentTime);
        l.gain.gain.setTargetAtTime(0, ctx.currentTime, GLIDE / 2);
        for (const src of l.sources) src.stop(ctx.currentTime + 0.25);
      }
    }
    this.on.clear();
  }
}

function nearest(rows, pos) {
  let best = rows[0];
  let least = Infinity;
  for (const r of rows) {
    const d = (r[3] - pos[0]) ** 2 + (r[4] - pos[1]) ** 2 + (r[5] - pos[2]) ** 2;
    if (d < least) [best, least] = [r, d];
  }
  return place(best);
}

/** Two seconds of small dry snaps, uneven in time and size. */
function crackling(ctx) {
  const n = 2 * ctx.sampleRate;
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buffer.getChannelData(0);
  let seed = 977;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let k = 0; k < 46; k++) {
    const at = Math.floor(random() * (n - 0.03 * ctx.sampleRate));
    const size = 0.12 + 0.6 * random() ** 3;
    const long = (0.0015 + 0.006 * random()) * ctx.sampleRate;
    for (let i = 0; i < 6 * long && at + i < n; i++) d[at + i] += size * Math.exp(-i / long) * (2 * random() - 1);
  }
  return buffer;
}
