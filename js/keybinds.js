// Which key or mouse button does what in play mode, as the player set it: kept in the browser, changed in the settings
// (js/keysettings.js). Pure but for the storage it is given. A code is a KeyboardEvent.code, or "Mouse0" (left), "Mouse1"
// (middle), "Mouse2" (right), "Mouse3", "Mouse4" (the side buttons). Whatever the right button does, it first drops a smoke or
// flash being aimed.
import { KNIFE, RIFLE, SIDEARM } from "./weapons.js";

const KEPT = "arena.play.keys";
const KEPT_AGENTS = "arena.play.keys.agents"; // a game with the five agents has keys of its own

/** [action, what the settings call it, its codes at first (the first is the one shown)]. */
export const ACTIONS = [
  ["forward", "Forward", ["KeyW"]],
  ["left", "Left", ["KeyA"]],
  ["back", "Back", ["KeyS"]],
  ["right", "Right", ["KeyD"]],
  ["jump", "Jump", ["Space"]],
  ["crouch", "Crouch", ["KeyC", "ControlLeft"]],
  ["walk", "Walk quietly", ["ShiftLeft"]],
  ["fire", "Shoot", ["Mouse0"]],
  ["aim", "Look down the sights", ["Mouse2"]],
  ["reload", "Reload", ["KeyR"]],
  ["use", "Plant or defuse", ["KeyE"]],
  ["smoke", "Smoke", ["KeyQ"]],
  ["flash", "Flash", ["KeyF"]],
  ["rifle", "Rifle", ["Digit1"]],
  ["sidearm", "Sidearm", ["Digit2"]],
  ["knife", "Knife", ["Digit3"]],
  ["inspect", "Look your weapon over", ["KeyY"]],
  ["guns", "Choose a gun", ["KeyB"]],
  ["board", "Scoreboard", ["Tab"]],
];
/** The keys of a game with the five agents, Valorant's own: C Q E X are theirs, so crouch is Ctrl and the device F (or 4). */
export const AGENT_ACTIONS = [
  ...ACTIONS.filter(([a]) => ["forward", "left", "back", "right", "jump"].includes(a)),
  ["crouch", "Crouch", ["ControlLeft"]],
  ...ACTIONS.filter(([a]) => ["walk", "fire", "aim", "reload"].includes(a)),
  ["use", "Plant or defuse", ["KeyF", "Digit4"]],
  ["ability1", "First ability", ["KeyC"]],
  ["ability2", "Second ability", ["KeyQ"]],
  ["ability3", "Third ability", ["KeyE"]],
  ["ultimate", "Ultimate", ["KeyX"]],
  ...ACTIONS.filter(([a]) => ["rifle", "sidearm", "knife", "inspect", "guns", "board"].includes(a)),
];
/** The actions of an agent's abilities, and which. */
export const ABILITY_OF = { ability1: 0, ability2: 1, ability3: 2, ultimate: 3 };
/** The actions that take a weapon in hand, and which. */
export const WEAPON_OF = { rifle: RIFLE, sidearm: SIDEARM, knife: KNIFE };
/** What the page itself uses: the pause, the settings, the keys on screen, the sound. */
const TAKEN = new Set(["Escape", "KeyO", "KeyK", "KeyM"]);

const NAMES = {
  Space: "Space", Tab: "Tab", Enter: "Enter", Backspace: "Backspace", CapsLock: "Caps", ShiftLeft: "Shift", ShiftRight: "Right Shift",
  ControlLeft: "Ctrl", ControlRight: "Right Ctrl", AltLeft: "Alt", AltRight: "Right Alt", MetaLeft: "Cmd", MetaRight: "Right Cmd",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
  Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
  Mouse0: "Click", Mouse1: "Middle click", Mouse2: "Right click", Mouse3: "Mouse 4", Mouse4: "Mouse 5",
};

/** A code in a word: "W", "1", "Shift", "Mouse 4". */
export function codeName(code) {
  return NAMES[code] ?? code.replace(/^(Key|Digit)/, "").replace(/^Numpad/, "Num ");
}

export class KeyBinds {
  /** agents: the keys of a game with the five agents. */
  constructor(storage, agents = false) {
    this.storage = storage;
    this.actions = agents ? AGENT_ACTIONS : ACTIONS;
    this.kept = agents ? KEPT_AGENTS : KEPT;
    this.codes = Object.fromEntries(this.actions.map(([action, , codes]) => [action, [...codes]]));
    let kept = null;
    try {
      kept = JSON.parse(storage.getItem(this.kept) ?? "null");
    } catch { /* not ours: the first keys */ }
    if (kept && typeof kept === "object") {
      for (const [action] of this.actions) if (typeof kept[action] === "string" && !TAKEN.has(kept[action])) this.bind(action, kept[action], false);
    }
  }

  /** The action of a code, or null. */
  of(code) {
    for (const [action] of this.actions) if (this.codes[action].includes(code)) return action;
    return null;
  }

  /** Whether a code can be given to an action. */
  free(code) {
    return !TAKEN.has(code);
  }

  /**
   * Gives `action` this code alone. An action that had the code gets the one `action` gives up, so none is ever left
   * without: the two change places.
   */
  bind(action, code, keep = true) {
    if (!this.codes[action] || !this.free(code)) return false;
    const other = this.of(code);
    if (other === action) this.codes[action] = [code];
    else {
      const [given] = this.codes[action];
      this.codes[action] = [code];
      if (other) {
        const rest = this.codes[other].filter((c) => c !== code);
        this.codes[other] = rest.length ? rest : [given];
      }
    }
    if (keep) this.keep();
    return true;
  }

  /** The first keys again. */
  reset() {
    for (const [action, , codes] of this.actions) this.codes[action] = [...codes];
    this.keep();
  }

  keep() {
    const own = Object.fromEntries(this.actions.filter(([action, , codes]) => this.codes[action].join() !== codes.join()).map(([action]) => [action, this.codes[action][0]]));
    this.storage.setItem(this.kept, JSON.stringify(own));
  }

  name(action) {
    return this.codes[action] ? codeName(this.codes[action][0]) : "";
  }
}

let current = new KeyBinds({ getItem: () => null, setItem: () => {} });

/** The page's own binds: what the prompts and the lists of keys say from here on. */
export function useBinds(binds) {
  current = binds;
}

/** What to press for an action, in a word, as the player set it. */
export function keyFor(action) {
  return current.name(action);
}
