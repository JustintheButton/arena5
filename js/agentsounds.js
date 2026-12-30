// The five agents' abilities, heard: what sounds in a frame and where (AgentSounds, pure), how loud it is for a listener
// (agentSoundParams, pure), and how far each carries (AGENT_VOICES). The sounds themselves are recordings: js/audiomath.js RECORDINGS.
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
  "fire_field", "curveball", "shade", "beacon", "blast", "flashed", "flame", "door", "orb", "glass"];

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
      else if (was[TYPE] === type.glass) out.push({ kind: "glassbreak", source: -1, pos: place(was) });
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

// ---- how far each is heard ----
//
// The recordings are all equally loud at a gain of 1 (RECORDINGS' levels: the loudest 50 ms about 0.15, what carries far a little
// less; a gunshot's: 0.18), so the gains can be compared: `own` for the player in whose hands it is; `near` and `range` beside it and
// how far it carries, in metres (near 0: nobody else hears it); `least`: the whole map hears it, at least this loud; `wet`: its share
// in the room. `seconds`: how long it lasts; `like`: it has the recordings of another; `loop`: it goes on (AgentLoops ends it).
export const AGENT_VOICES = {
  // ---- the map's doors and orbs ----
  doormove: { seconds: 3.1, own: 0.45, near: 0.7, range: 45, wet: 0.08 }, // a shutter of heavy plates that runs along its rails
  doorstop: { seconds: 0.6, own: 0.5, near: 0.8, range: 45, wet: 0.1 },
  doorbreak: { seconds: 0.9, own: 0.5, near: 0.85, range: 50, wet: 0.1 },
  glassbreak: { seconds: 1.12, own: 0.5, near: 0.85, range: 45, wet: 0.12 }, // a window's pane bursts
  orbtake: { seconds: 2.0, own: 0.35, near: 0.5, range: 25 }, // it winds up for as long as it takes
  orbtaken: { seconds: 0.9, own: 0.4, near: 0.55, range: 25 },
  // ---- Jett: moving air ----
  cloudthrow: { seconds: 0.3, own: 0.3, near: 0.45, range: 15 },
  cloudland: { seconds: 0.8, own: 0.35, near: 0.55, range: 22 },
  updraft: { seconds: 0.75, own: 0.36, near: 0.6, range: 22 },
  tailwind: { seconds: 0.95, own: 0.3, near: 0.4, range: 12 },
  dash: { seconds: 0.55, own: 0.42, near: 0.75, range: 26 },
  knivesup: { seconds: 1.1, own: 0.32, near: 0.55, range: 26 }, // five blades, one after another
  knife: { seconds: 0.35, own: 0.38, near: 0.6, range: 28 },
  // ---- Sova: wood, string and current ----
  bow: { seconds: 0.5, own: 0.42, near: 0.6, range: 26 }, // the string, lower and harder the farther it was drawn (`power`)
  bounce: { seconds: 0.2, own: 0.3, near: 0.45, range: 18 },
  shock: { seconds: 0.7, own: 0.42, near: 0.8, range: 32, wet: 0.08 },
  reconstick: { seconds: 0.3, own: 0.35, near: 0.5, range: 22 },
  reconpulse: { seconds: 1.2, own: 0.4, near: 0.6, range: 34, wet: 0.1 },
  reconbreak: { seconds: 0.3, own: 0.35, near: 0.5, range: 24 },
  dronestart: { seconds: 0.6, own: 0.32, near: 0.5, range: 24 },
  droneend: { seconds: 0.6, own: 0.35, near: 0.55, range: 26 },
  dart: { seconds: 0.25, own: 0.36, near: 0.5, range: 24 },
  revealed: { seconds: 0.6, own: 0.3, near: 0, range: 1 },
  furyup: { seconds: 1.0, own: 0.34, near: 0.55, range: 30 },
  furycharge: { seconds: 1.1, own: 0.34, near: 0.6, least: 0.1 }, // the second in which it can be stepped out of
  fury: { seconds: 1.3, own: 0.5, near: 0.85, least: 0.2, wet: 0.16 },
  // ---- Omen: low, breathed, backwards ----
  stepout: { seconds: 0.8, own: 0.32, near: 0.45, range: 16 },
  teleport: { seconds: 0.75, own: 0.4, near: 0.65, range: 12.5 },
  teleportfar: { seconds: 0.75, own: 0.4, near: 0.65, range: 22.5, like: "teleport" },
  paranoia: { seconds: 1.0, own: 0.4, near: 0.7, range: 30 },
  nearsight: { seconds: 1.3, own: 0.4, near: 0, range: 1 }, // it went through you: the world dulls
  darkcast: { seconds: 0.5, own: 0.32, near: 0.35, range: 14 },
  darkland: { seconds: 1.1, own: 0.35, near: 0, range: 0 }, // the dark sphere closes: for his own ears (11.00)
  shadows: { seconds: 1.8, own: 0.36, near: 0.6, least: 0.16, wet: 0.2 }, // the whole map is told that he is coming
  shade: { seconds: 1.6, own: 0.35, near: 0.65, range: 22.5 },
  // ---- Sage: ice, stone, glass and breath ----
  wall: { seconds: 1.5, own: 0.42, near: 0.75, range: 32, wet: 0.08 },
  icebreak: { seconds: 0.8, own: 0.42, near: 0.75, range: 28 },
  orbcast: { seconds: 0.7, own: 0.28, near: 0.3, range: 10 },
  throw: { seconds: 0.25, own: 0.3, near: 0.4, range: 14 },
  slowland: { seconds: 1.3, own: 0.38, near: 0.6, range: 24 },
  slowed: { seconds: 0.35, own: 0.3, near: 0, range: 1 }, // the ice under one's own feet
  heal: { seconds: 1.5, own: 0.34, near: 0.5, range: 18 },
  revivecast: { seconds: 2.0, own: 0.34, near: 0.5, range: 22 }, // two seconds of gathering
  revive: { seconds: 2.2, own: 0.42, near: 0.7, range: 36, wet: 0.12 }, // rises for 1.3 s, then he stands
  // ---- Phoenix: fire ----
  blaze: { seconds: 1.0, own: 0.4, near: 0.65, range: 26 },
  fireland: { seconds: 0.9, own: 0.42, near: 0.7, range: 28 },
  curveball: { seconds: 0.7, own: 0.32, near: 0.55, range: 24 }, // the warning before the flash
  curvepop: { seconds: 0.7, own: 0.45, near: 0.8, range: 34, wet: 0.08 },
  runback: { seconds: 1.4, own: 0.4, near: 0.65, least: 0.12, wet: 0.1 },
  runreturn: { seconds: 1.4, own: 0.42, near: 0.7, range: 34, wet: 0.1 },
  // ---- all of them ----
  ultready: { seconds: 1.0, own: 0.26, near: 0, range: 1 },
  refused: { seconds: 0.18, own: 0.22, near: 0, range: 1 },
  // ---- what goes on ----
  drone: { own: 0.15, near: 0.2, range: 22, loop: true },
  fire: { own: 0.3, near: 0.42, range: 11, loop: true },
  drift: { own: 0.2, near: 0.26, range: 14, loop: true }, // Jett sinks on her wind
  icerun: { own: 0.3, near: 0.42, range: 25, loop: true }, // ice breaking under feet that run
  paranoiapass: { own: 0.2, near: 0.3, range: 20, loop: true },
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

/** How a bow's shot changes with how far it was drawn (0 to 1): {rate, gain} of its recording. */
export function drawnBow({ power = 0.5 }) {
  return { rate: 1.1 - 0.16 * power, gain: 0.7 + 0.45 * power };
}

/**
 * What stands in for each until its recording has come: kind -> (params) => stop, as audio.js's own `synth` has them. One dull
 * puff of air, the same for all of them. tools: audio.js's {voice, noiseBurst}.
 */
export function agentSynth(tools) {
  const out = {};
  for (const [kind, v] of Object.entries(AGENT_VOICES)) {
    if (v.loop) continue;
    const decay = Math.min(0.5, 0.8 * v.seconds);
    out[kind] = (params) => tools.voice({ ...params, gain: 0.5 * params.gain }, decay + 0.05, (t, dest, start) => {
      tools.noiseBurst(t, dest, start, { type: "lowpass", freq: 520, peak: 0.8, attack: 0.02, decay });
    }, v.wet ?? 0);
  }
  return out;
}

const MAX_LOOPS = 6;
const REFRESH = 0.08; // seconds between two looks at where a loop is
const HOLD = 0.35; // a loop nobody named for this long fades...
const GLIDE = 0.06;
const GONE = 0.8; // ...and is over by then, even if the page stands still
const SPARE = 0.04; // seconds before and after a loop's recording that are its own end and beginning again: no click where it turns

/** The sounds that go on. Each is told its place again and again; one that is not told ends by itself. */
export class AgentLoops {
  /** tools: audio.js's {context: () => ctx, clip: (kind) => {buffer, level} or null}; out: () => the node they go into. */
  constructor(tools, out) {
    this.tools = tools;
    this.out = out;
    this.on = new Map(); // loop id -> its nodes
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
    const clip = AGENT_VOICES[s.kind]?.loop ? this.tools.clip(s.kind) : null;
    if (!clip || this.on.size >= MAX_LOOPS) return null; // not one of these, not there yet, or too many
    const ctx = this.tools.context();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    const pan = ctx.createStereoPanner?.() ?? null;
    if (pan) tone.connect(pan).connect(gain);
    else tone.connect(gain);
    gain.connect(this.out());
    const source = ctx.createBufferSource();
    source.buffer = clip.buffer;
    source.loop = true;
    source.loopStart = SPARE;
    source.loopEnd = clip.buffer.duration - SPARE;
    const level = ctx.createGain();
    level.gain.value = clip.level;
    source.connect(level).connect(tone);
    source.start(now, Math.random() * clip.buffer.duration); // two fires do not crackle together
    const l = { gain, tone, pan, sources: [source], told: -Infinity, over: false };
    source.onended = () => {
      l.over = true;
      gain.disconnect();
    };
    if (pan) pan.pan.value = params.pan;
    this.on.set(s.loop, l);
    return l;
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
