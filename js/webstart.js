// The start page of the game that runs in the page itself: which agent, how the map looks, the keys, Play.
import { safeStorage } from "./storage.js";
import { toneOf } from "./tone.js";
import { keepLook, lookOf, lookRow } from "./maplook.js";
import { ABILITIES, AGENT_LINES, AGENT_NAMES } from "./agents.js";
import { EMBLEMS } from "./emblems.js";
import { icon } from "./icons.js";
import { KeyBinds, keyFor, useBinds } from "./keybinds.js";
import { keySettings } from "./keysettings.js";
import { showHowTo } from "./howto.js";
import { degreesOf, keepDegrees, loadDegrees, NUMBER, numberField, numberOf } from "./sensitivity.js";
import { MAPS, fileList } from "./webfiles.js";
import { AGENT_IDS, PLAIN } from "./webfeed.js";
import { choices, deletedWords, keepChoices, missing, playerNumber } from "./friendsapi.js";
import { collectAt, tell } from "./webcollect.js";

const $ = (id) => document.getElementById(id);
const KIND = "5v5";
const GAMES = { "5v5": { rounds: 7, half: 6, lead: 2, agents: AGENT_IDS, sights: true, guns: true, shots_through: true } }; // python/arena/web.py FORMATS and its game's file
const plain = new URLSearchParams(window.location.search).get("kit") === PLAIN; // ?kit=plain: one smoke, one flash, no agent to choose
const game = plain ? { ...GAMES[KIND], agents: [] } : GAMES[KIND];
const storage = safeStorage(() => window.localStorage);
const binds = new KeyBinds(storage, !plain);
useBinds(binds);
toneOf(window.location.search, storage);
const form = $("start");
let collect = null; // where the matches go, on a page that keeps them
let asked = false; // Play was pressed: from then on what is missing is said
const say = (text) => ($("notice").textContent = text);

/** An agent's sign in its circle. */
function emblem(k) {
  const e = document.createElement("span");
  e.className = "agent-emblem";
  e.append(icon(EMBLEMS[k]));
  return e;
}

const words = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

/** The agents to choose from, and the four abilities of the one chosen with their keys. */
function showAgents() {
  const kept = AGENT_IDS.indexOf(choices(storage).agent);
  AGENT_IDS.forEach((name, k) => {
    const label = document.createElement("label");
    const dot = Object.assign(document.createElement("input"), { type: "radio", name: "agent", value: name, checked: k === Math.max(0, kept) });
    label.append(dot, emblem(k), words("b", AGENT_NAMES[k]), words("small", AGENT_LINES[k]));
    $("agents").append(label);
  });
  $("agents").addEventListener("change", showKit);
  showKit();
}

function showKit() {
  if (plain) {
    $("kit-title").replaceChildren(words("b", "Plain kit"), words("small", "One smoke, one flash, no ultimate"));
    return;
  }
  const k = AGENT_IDS.indexOf(form.elements.agent.value);
  keepChoices(storage, { agent: AGENT_IDS[k] });
  $("kit-title").replaceChildren(emblem(k), words("b", AGENT_NAMES[k]), words("small", AGENT_LINES[k]));
  $("kit").replaceChildren(...ABILITIES[k].flatMap(([name, called, line], j) => {
    const text = document.createElement("span");
    text.append(words("b", `${called}. `), line);
    return [words("kbd", keyFor(["ability1", "ability2", "ability3", "ultimate"][j])), icon(name), text];
  }));
}

const [map] = MAPS[KIND];
$("map").textContent = map[0].toUpperCase() + map.slice(1);
form.append(lookRow(lookOf(window.location.search, storage), (look) => keepLook(storage, look), "looks"));
form.append($("record")); // the question about recording stands last
$("sens").append(numberField(NUMBER, numberOf(loadDegrees(storage)), (v) => keepDegrees(storage, degreesOf(v))));
if (plain) {
  $("agents").hidden = true;
  showKit();
} else showAgents();
showHowTo($("rules"), game);
$("how").append(keySettings(binds, () => {
  showHowTo($("rules"), game);
  showKit();
}, { fold: true }));

async function begin() {
  const { device, agreed } = choices(storage);
  form.elements.device.value = device ?? "mouse";
  collect = await collectAt();
  if (collect) { // a page that keeps the matches asks first
    if (!device) form.elements.device.forEach((e) => (e.checked = false));
    $("agreed").checked = agreed;
    $("record").hidden = false;
    $("forget").hidden = !agreed;
  }
  if (!window.matchMedia("(any-pointer: fine)").matches) say("You need a computer, with a keyboard and a mouse.");
  // The game's files come while the page is read, so Play has less to wait for.
  for (const f of await fileList()) fetch(f.url, { priority: "low" }).then((r) => r.arrayBuffer()).catch(() => {});
}

form.addEventListener("change", () => {
  if (asked && collect) say(missing(form, $("agreed")) ?? "");
});
form.addEventListener("submit", (e) => {
  e.preventDefault();
  asked = true;
  if (collect) {
    const said = missing(form, $("agreed"));
    if (said) {
      say(said);
      (form.elements.device.value ? $("agreed") : form.elements.device[0]).focus();
      return;
    }
    keepChoices(storage, { agreed: true });
  }
  keepChoices(storage, { device: form.elements.device.value });
  document.body.classList.add("leaving");
  setTimeout(() => window.location.assign(`play.html?web=${KIND}&map=${map}${plain ? `&agent=${PLAIN}` : `&agent=${form.elements.agent.value}&agents=1`}&play=0&friends=1`), 180);
});
window.addEventListener("pageshow", () => document.body.classList.remove("leaving"));

$("forget").addEventListener("click", async () => {
  const said = await tell(collect.url, { t: "forget", player: playerNumber(storage) });
  say(said ? deletedWords(said.deleted) : "That did not work. Check your connection, then try again.");
});

begin().catch(() => say("The game could not be loaded. Reload the page."));
