// Where a sound sits for a listener: gain, stereo pan and brightness. Pure: no DOM, no Web Audio.
//
// Rules (from the simulation): footsteps and landings carry 15 m; gunshots carry across the whole
// map; walls do not block sound. Yaw 0 looks along -Z and positive yaw turns left.

/** How far footsteps and landings carry, in metres. */
export const STEP_RANGE = 15;

const BASE = {
  footstep: 0.6, landing: 1.0, jump: 0.7,
  // Somebody at work on the device (devicesound.js), heard as far as a step: what the bots are told of a defuse.
  plantstart: 0.95, planting: 0.7, defusestart: 1.0, defusing: 0.75, defusehalf: 0.8,
};
const WORK = new Set(["plantstart", "planting", "defusestart", "defusing", "defusehalf"]);
/**
 * Work on the device stays plain to hear up to its range, unlike a step: it is a cue somebody waits for, under a beep that
 * the whole map hears. fade: 1 beside it, 0 at STEP_RANGE; the last tenth of the range takes it down to nothing.
 */
const workFade = (fade) => (0.25 + 0.75 * fade) * Math.min(1, fade / 0.1);
// What the whole map hears: [the gain beside it, the least of it far away]. The page tells everybody of these anyway.
const FAR = { beep: [0.5, 0.09], beeplast: [0.6, 0.14], planted: [0.75, 0.42], defused: [0.8, 0.5], blast: [1.0, 0.6] };
// What the player hears of their own sounds: centred, at a fixed level.
const OWN_GAIN = { footstep: 0.37, landing: 0.65, jump: 0.45, gunshot: 0.6, plantstart: 0.55, planting: 0.4, defusestart: 0.6, defusing: 0.42 };
/**
 * A game that says how far these are heard (its hello's rules; listener.hearing): then, as in Valorant, one is as loud as
 * can be up to FULL_TO metres, an eighth of that at the end of its range, and nothing beyond.
 */
const RANGE_OF = { footstep: "step_radius", landing: "land_radius", jump: "jump_radius" };
const FULL_TO = 2;
const AT_END = 1 / 8;
/**
 * The sounds of a player's own hands (a game with the three weapons), with their gains. They have no place in the world
 * and are played for the player they belong to and nobody else: a switch and a knife are silent by the game's rule.
 */
export const HAND_SOUNDS = {
  switch: 0.3, rack: 0.5, slide: 0.45, blade: 0.32, magout: 0.42, magin: 0.52, swing: 0.4, cut: 0.6, scrape: 0.34,
};
/**
 * The recordings (viewer/sounds, sources in its SOURCES.md): how many of each kind there are (one: "beep.wav"; more:
 * "footstep1.wav" on) and how loud they are played at a gain of 1. `steady` ones keep their pitch: a device does not waver.
 *
 * The loudest 50 ms of a rifle's shot are 0.18 at a gain of 1. With these levels a step is 12 dB under a shot from the same
 * place up to 20 m off and 21 dB at 45 m, a take-off is as loud as a step, a landing 7 dB louder than one, a silent gun 10 dB
 * under a rifle, and the abilities, doors and panes (js/agentsounds.js) are under a rifle wherever they are.
 */
export const RECORDINGS = {
  footstep: { files: 8, level: 0.32 }, landing: { files: 3, level: 0.25 }, jump: { files: 3, level: 0.28 },
  gunshot: { files: 5, level: 0.52 }, sidearm: { files: 3, level: 0.46 }, silenced: { files: 3, level: 0.27 },
  switch: { files: 2, level: 0.7 }, rack: { files: 1, level: 0.6 }, slide: { files: 2, level: 0.85 }, blade: { files: 2, level: 1 },
  magout: { files: 2, level: 0.75 }, magin: { files: 2, level: 0.75 },
  swing: { files: 4, level: 0.7 }, cut: { files: 2, level: 0.6 }, scrape: { files: 2, level: 0.8 },
  // The device. Work on it is a cue somebody waits for: louder than a step, not lost under the beep, still under a shot.
  plantstart: { files: 1, level: 0.28 }, planting: { files: 6, level: 0.51 }, planted: { files: 1, level: 0.59, steady: true },
  beep: { files: 1, level: 0.45, steady: true }, beeplast: { files: 1, level: 0.45, steady: true },
  defusestart: { files: 1, level: 0.52 }, defusing: { files: 4, level: 0.48 },
  defusehalf: { files: 1, level: 0.47, steady: true }, defused: { files: 1, level: 0.48, steady: true },
  blast: { files: 1, level: 1 },
  // A kill of the player's own and the clock of Run it Back (js/killsounds.js).
  kill: { files: 1, level: 0.55 }, killring: { files: 1, level: 0.46 }, killhead: { files: 1, level: 0.63 },
  killair: { files: 1, level: 0.46 }, killace: { files: 1, level: 0.38 }, tick: { files: 1, level: 0.81 },
  ticklast: { files: 1, level: 0.78 },
  // The map's doors, panes and orbs, and the agents' abilities (js/agentsounds.js AGENT_VOICES says how far each is heard).
  doormove: { files: 1, level: 0.36 }, doorstop: { files: 2, level: 0.3 }, doorbreak: { files: 2, level: 0.32 },
  glassbreak: { files: 2, level: 0.37 }, orbtake: { files: 1, level: 0.23 }, orbtaken: { files: 1, level: 0.56 },
  cloudthrow: { files: 2, level: 0.52 }, cloudland: { files: 1, level: 0.43 }, updraft: { files: 1, level: 0.48 },
  tailwind: { files: 1, level: 0.48 }, dash: { files: 2, level: 0.58 }, knivesup: { files: 1, level: 0.46 },
  knife: { files: 2, level: 0.62 },
  bow: { files: 3, level: 0.67 }, bounce: { files: 3, level: 0.85 }, shock: { files: 2, level: 0.73 },
  reconstick: { files: 2, level: 0.89 }, reconpulse: { files: 1, level: 0.36, steady: true }, reconbreak: { files: 1, level: 0.71 },
  dronestart: { files: 1, level: 0.52 }, droneend: { files: 1, level: 0.65 }, dart: { files: 2, level: 0.62 },
  revealed: { files: 1, level: 0.53 }, furyup: { files: 1, level: 0.71 }, furycharge: { files: 1, level: 0.51 },
  fury: { files: 1, level: 0.38 },
  stepout: { files: 1, level: 0.48 }, teleport: { files: 1, level: 0.53 }, paranoia: { files: 1, level: 0.49 },
  nearsight: { files: 1, level: 0.53 }, darkcast: { files: 1, level: 0.47 }, darkland: { files: 1, level: 0.47 },
  shadows: { files: 1, level: 0.42 }, shade: { files: 1, level: 0.45 },
  wall: { files: 1, level: 0.83 }, icebreak: { files: 2, level: 0.58 }, orbcast: { files: 1, level: 0.46 },
  throw: { files: 2, level: 0.57 }, slowland: { files: 1, level: 0.49 }, slowed: { files: 2, level: 1.08 },
  heal: { files: 1, level: 0.39 }, revivecast: { files: 1, level: 0.39 }, revive: { files: 1, level: 0.46 },
  blaze: { files: 1, level: 0.59 }, fireland: { files: 2, level: 0.53 }, curveball: { files: 1, level: 0.53 },
  curvepop: { files: 2, level: 0.54 }, runback: { files: 1, level: 0.49 }, runreturn: { files: 1, level: 0.45 },
  ultready: { files: 1, level: 0.55 }, refused: { files: 1, level: 0.72 },
  drone: { files: 1, level: 0.53 }, fire: { files: 1, level: 0.72 }, drift: { files: 1, level: 0.44 }, icerun: { files: 1, level: 1.15 },
  paranoiapass: { files: 1, level: 0.45 },
};
/** The share of a sound that goes into the shared room beside the listener; the rest of the whole-map sounds' comes with distance. */
const ROOM = { gunshot: 0.16, sidearm: 0.14, blast: 0.22, planted: 0.1, defused: 0.1 };
const ROOM_FAR = 0.65;
const FAR_HALF = 30; // metres at which a whole-map sound is half "far"

/** The file names of a kind's recordings. */
export function recordingNames(kind) {
  const { files } = RECORDINGS[kind];
  return files === 1 ? [`${kind}.wav`] : Array.from({ length: files }, (_, i) => `${kind}${i + 1}.wav`);
}

/** One of n at random, never `last` again unless it is the only one. rnd is in [0, 1). */
export function pickOther(n, last, rnd) {
  if (!(last >= 0 && last < n) || n < 2) return Math.floor(rnd * n);
  const k = Math.floor(rnd * (n - 1));
  return k < last ? k : k + 1;
}

/** Where the treble stops, in Hz: lower behind the listener, and lower far away (soundParams `far`). */
export function cutoff({ brightness, far = 0 }) {
  return Math.max(700, (400 + 17600 * brightness ** 2) * (1 - far) ** 1.6);
}

/** How much of a sound the room gives back, as a share of its own gain. */
export function roomShare(kind, far = 0) {
  return ROOM[kind] === undefined ? 0 : ROOM[kind] + ROOM_FAR * far;
}

// Behind the listener a sound is this much quieter and its brightness drops to this.
const BEHIND_GAIN = 0.8;
const BEHIND_BRIGHTNESS = 0.45;

/**
 * @param {{pos: number[], yaw: number, topDown?: boolean, hearing?: object}} listener
 *   hearing: the game's rules when they give step_radius, land_radius and jump_radius.
 *   topDown: the listener is a camera looking straight down with screen-up along -Z; height is
 *   ignored, pan follows screen left and right, and there is no front/back difference.
 * @param {{kind: string, pos: number[]}} sound
 * @param {{own?: boolean}} [options] own: the sound comes from the player the listener is.
 * @returns {{gain: number, pan: number, brightness: number, far: number} | null} null when out of range.
 *   gain is 0..1, pan -1 (left) to 1 (right), brightness 0..1 (1 = unfiltered), far 0..1: how far off a sound the whole
 *   map hears is (duller, and more of the room in it); 0 for the sounds that carry 15 m.
 */
export function soundParams(listener, sound, options = {}) {
  const dx = sound.pos[0] - listener.pos[0];
  const dz = sound.pos[2] - listener.pos[2];
  const dy = listener.topDown ? 0 : sound.pos[1] - listener.pos[1];
  const dist = Math.hypot(dx, dy, dz);
  const gunshot = sound.kind === "gunshot";

  if (options.own) {
    return { gain: OWN_GAIN[sound.kind] ?? 0.3, pan: 0, brightness: 1, far: 0 };
  }

  let gain;
  const far = gunshot || FAR[sound.kind] ? dist / (dist + FAR_HALF) : 0;
  if (gunshot) {
    gain = 0.2 + 0.8 / (1 + dist / 5) ** 1.2;
  } else if (FAR[sound.kind]) {
    const [near, least] = FAR[sound.kind];
    gain = least + (near - least) / (1 + dist / 6) ** 1.2;
  } else if (listener.hearing?.[RANGE_OF[sound.kind]] > FULL_TO) {
    const range = listener.hearing[RANGE_OF[sound.kind]];
    if (dist >= range) return null;
    gain = BASE[sound.kind] * AT_END ** (Math.max(0, dist - FULL_TO) / (range - FULL_TO));
  } else {
    if (dist >= STEP_RANGE) return null;
    const fade = 1 - dist / STEP_RANGE;
    gain = (BASE[sound.kind] ?? 0.6) * (WORK.has(sound.kind) ? workFade(fade) : fade * fade);
  }

  // Direction on the floor plane: right is (cos yaw, 0, -sin yaw), forward is (-sin yaw, 0, -cos yaw).
  const flat = Math.hypot(dx, dz);
  let pan = 0;
  let brightness = 1;
  if (flat > 0.3) {
    const s = Math.sin(listener.yaw);
    const c = Math.cos(listener.yaw);
    pan = (dx * c - dz * s) / flat;
    if (!listener.topDown) {
      const front = (-dx * s - dz * c) / flat;
      const behind = (1 - front) / 2; // 0 in front, 1 directly behind
      gain *= 1 - (1 - BEHIND_GAIN) * behind;
      brightness = 1 - (1 - BEHIND_BRIGHTNESS) * behind;
    }
    pan = Math.max(-1, Math.min(1, pan));
  }
  return { gain, pan: Math.abs(pan) < 1e-12 ? 0 : pan, brightness, far };
}
