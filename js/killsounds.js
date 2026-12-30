// What a kill of the player's own sounds like: a short heavy blow with steel over it, the same one every time; the steel comes out
// brighter and a touch higher with every kill of the round. The head adds a hard clear crack of metal, an ability a breath of air,
// and an ace is a gate falling shut that takes its time to die away. And the clock of Run it Back's last seconds. All of them are
// recordings (js/audiomath.js RECORDINGS, sounds/SOURCES.md).

export const MOST_KILLS = 5; // from here on it does not grow any more
const GAIN = 0.62;
const AFTER = 0.045; // seconds: it follows the shot that killed instead of drowning in it

/** The recordings a kill's sound is laid of: [{kind, gain, rate, at}]. kill: killbanner.js KillCount's. */
export function killParts({ n = 1, head = false, ability = false, ace = false }) {
  const step = Math.min(Math.max(n, 1), MOST_KILLS) - 1;
  const parts = [
    { kind: ace ? "killace" : "kill", gain: (head ? 0.6 : 0.85) + 0.03 * step, rate: 1, at: AFTER },
    { kind: "killring", gain: 0.5 + 0.08 * step, rate: 1 + 0.025 * step, at: AFTER },
  ];
  if (head) parts.push({ kind: "killhead", gain: 1, rate: 1, at: AFTER - 0.015 });
  if (ability) parts.push({ kind: "killair", gain: 0.6, rate: 1, at: 0 });
  return parts;
}

/** Plays it. tools: audio.js's {voice, layered, thump, noiseBurst}. */
export function playKill(tools, kill) {
  const params = { gain: GAIN, pan: 0, brightness: 1, far: 0 };
  tools.layered(killParts(kill), params, 0.1) ?? knock(tools, params, kill.ace ? 0.3 : 0.14);
}

/** A tick of Run it Back's last seconds; last: the one on which it ends. */
export function playTick(tools, last = false) {
  const params = { gain: 0.45, pan: 0, brightness: 1, far: 0 };
  tools.layered([{ kind: last ? "ticklast" : "tick" }], params) ?? knock(tools, params, 0.05);
}

/** What stands in until the recordings have come: a dull knock. */
function knock(tools, params, decay) {
  tools.voice(params, decay + 0.05, (t, dest, start) => {
    tools.thump(t, dest, start)(150, 55, 0.5, decay);
    tools.noiseBurst(t, dest, start, { type: "lowpass", freq: 900, peak: 0.3, attack: 0.002, decay: 0.5 * decay });
  });
}
