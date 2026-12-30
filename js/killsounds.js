// What a kill of the player's own sounds like: a struck bar of steel over a low knock, one step higher with every kill of the
// round; the head adds a bright ring on top, an ability a breath of air before it, and an ace a chord that stays. And the
// clock of Run it Back's last seconds. Made here from the page's own synthesiser (audio.js), no recordings.

export const NOTES = [392, 466.2, 523.3, 622.3, 698.5]; // Hz: the first kill to the fifth

/** The parts of a kill's sound: {notes: [[Hz, seconds from the start]], ring, air, seconds}. kill: killbanner.js KillCount's. */
export function killParts({ n = 1, head = false, ability = false, ace = false }) {
  const step = Math.min(Math.max(n, 1), NOTES.length) - 1;
  const main = NOTES[step];
  const notes = ace ? [[NOTES[0], 0], [NOTES[2], 0.09], [NOTES[4], 0.18], [2 * NOTES[0], 0.27]] : [[main, 0], [1.5 * main, 0.055]];
  return { notes, ring: head ? 2637 : 0, air: ability, seconds: ace ? 1.7 : 0.75 };
}

/** Plays it. tools: audio.js's {voice, thump, noiseBurst, click, ringing, note}. */
export function playKill(tools, kill) {
  const parts = killParts(kill);
  tools.voice({ gain: 0.6, pan: 0, brightness: 1, far: 0 }, parts.seconds, (t, dest, start) => {
    tools.thump(t, dest, start)(170, 62, 0.75, 0.13);
    tools.click(t, dest, start, 2300, 0.5, 0.02);
    if (parts.air) tools.noiseBurst(t, dest, start, { type: "bandpass", freq: 1400, q: 0.8, peak: 0.34, attack: 0.03, decay: 0.22 });
    const long = kill.ace ? 1.1 : 0.42;
    for (const [freq, after] of parts.notes) {
      tools.note(t + after, dest, start, { type: "triangle", freq, peak: 0.36, attack: 0.003, decay: long });
      tools.note(t + after, dest, start, { freq: 2.76 * freq, peak: 0.1, attack: 0.002, decay: 0.4 * long }); // a bar's own overtone
    }
    if (parts.ring) tools.ringing(t + 0.01, dest, start, parts.ring, 0.2, 0.34);
  }, 0.12);
}

/** A tick of Run it Back's last seconds; last: the one on which it ends. */
export function playTick(tools, last = false) {
  tools.voice({ gain: 0.5, pan: 0, brightness: 1, far: 0 }, 0.2, (t, dest, start) => {
    tools.click(t, dest, start, last ? 1500 : 2100, 0.7, 0.03);
    tools.note(t, dest, start, { type: "triangle", freq: last ? 440 : 660, peak: 0.45, attack: 0.002, decay: last ? 0.16 : 0.09 });
  });
}
