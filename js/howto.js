// How the game goes, in a line each, for a start page: the match itself says none of it.
import { keyFor } from "./keybinds.js";

/** [word, line] each. rounds, half, lead: the match; weapons: false without the knife; skirmish: one against one.
 * sights, guns, shots_through: what the game has of these (Config). */
export function howTo({ rounds, half = 1, lead = 1, weapons = true, skirmish = false, agents = [], sights = false, guns = false, shots_through = false }) {
  const run = weapons === false ? "" : "You run fastest with the knife out. ";
  return [
    ...(skirmish ? [
      ["Win", `First to ${rounds} kills. No bomb, no team.`],
    ] : [
      ["Attack", `Hold ${keyFor("use")} on A or B to plant the bomb, then keep them off it until it goes off.`],
      ["Defend", `Stop the plant. If the bomb is down, hold ${keyFor("use")} on it to defuse. Half a defuse stays done.`],
      ["Win", `First to ${rounds} rounds${lead > 1 ? `, ${lead} ahead` : ""}. You swap sides after ${half}.`],
    ]),
    ...(agents.length ? [
      ["Ultimate", "A kill, a death, a plant and a defuse each bring it a point nearer. The points stay from round to round."],
    ] : [
      ["Smoke", `Hold ${keyFor("smoke")} for the map and click a spot.`],
      ["Flash", `Hold ${keyFor("flash")} to aim, let go to throw.`],
    ]),
    ...(weapons === false ? [] : sights ? [
      ["Second fire", `${keyFor("aim")}: the rifle looks down its sights, steadier but slower. The Classic fires three bullets at once, the knife cuts deeper.`],
    ] : [["Sights", `Hold ${keyFor("aim")} to look closer. Your shots are the same either way.`]]),
    ...(guns ? [["Guns", `Before the barriers fall, ${keyFor("guns")} shows the other guns.`]] : []),
    ...(shots_through ? [["Walls", "Bullets go through thin walls and crates, and lose strength there. A dark hole: it went through. A pale mark: it did not."]] : []),
    ["Move", `${run}Walking is silent. Crouching steadies your shots.`],
  ];
}

/** Puts them into a <dl>. */
export function showHowTo(list, game) {
  list.replaceChildren(...howTo(game).flatMap(([word, line]) => [["dt", word], ["dd", line]]).map(([tag, words]) => {
    const e = document.createElement(tag);
    e.textContent = words;
    return e;
  }));
}
