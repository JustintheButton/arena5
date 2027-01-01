// Play mode controller: pointer lock, keyboard and mouse, the 64 Hz input sender,
// local aim, death state and the settings box. It touches the page only through the
// elements it is given and the ones it creates itself. No camera, no HUD.
//
// createPlay(options) -> controller
//   options.canvas   the element that takes pointer lock
//   options.root     an element the controller appends its overlay elements to
//   options.send     send(msg): one message object to the server (caller serialises it)
//   options.storage  { getItem, setItem }
//   options.settingsExtras  elements appended to the settings box (the audio volume row)
//   options.now      () -> milliseconds; defaults to performance.now
//   options.quiet    few words on the picture (a friends match): whom a player who is out watches, by name alone
//   options.runsOn   the pause after a round goes on for the player (a friends match): they look about and change weapons in it
//   options.onLock   onLock(locked): called when the mouse is taken or let go (a friends match pauses with it)
//   controller: onHello, onSnap, active, slot, view(), watching(), placing(), wantedWeapon(), feedMouse, setHeld,
//     pressPlace, releasePlace, wheelPlace, cancelPlace, pressWeapon, wheelWeapon, setHint, dispose
//
// The smoke and the flash (a hello with `abilities`): hold Q (smoke) or F (flash) to aim, the wheel steps the
// distance through the hello's place_dist, let go to place, the right button cancels (input.js Placer). The place
// goes out at once, in the `place` field of an input message ([kind, dist]); the server's core decides whether it
// lands. A game without the rule never sends the field.
//
// In a game with the map smoke (the hello's smoke_map_time) Q holds a map of the level instead (smokemap.js): the mouse
// moves its ring and not the view, a click sends the smoke to that point, letting go or the right button puts it away.
//
// The three weapons (a hello with `weapons`): 1, 2 and 3 take the rifle, the sidearm and the knife in hand, and so does
// the wheel while no place key is held (weapons.js). The switch rides in the reload key of the messages until a snap
// shows it done. With the smoke map in the hands it is left alone, as the core leaves it.

import { keysFromState, mouseToTurn, Placer, MouseButtons } from "./input.js";
import { ABILITY_OF, KeyBinds, WEAPON_OF } from "./keybinds.js";
import { AgentKeys } from "./agentkeys.js";
import { PhaseAim } from "./phaseaim.js";
import { agentRow, agentsOf, droneOf } from "./agents.js";
import { keySettings } from "./keysettings.js";
import { degreesOf, keepDegrees, keepSights, loadDegrees, loadSights, NUMBER, numberField, numberOf, shown, SIGHTS } from "./sensitivity.js";
import { LocalAim } from "./aim.js";
import { turnTo } from "./camview.js";
import { PHASE_ROUND_OVER, matesOf } from "./protocol.js";
import { SmokeMap, mapRuleOf } from "./smokemap.js";
import { RIFLE, WeaponSwitch, WeaponWheel, fireKey, isScope, weaponsOf, weaponsWith } from "./weapons.js";
import { gunRows } from "./gunmenu.js";
import { SightsButton, handsTaken } from "./sightsbutton.js";
import { FIRST_DISTANCE, PLACE_DISTANCES, PLACE_KINDS, abilitiesOf, playerAbilities } from "./abilities.js";

const SEND_HZ = 64;
const KEEP_ALIVE_MS = 250;
const MAX_TURN = (45 * Math.PI) / 180;
const SENS_MIN = 0.01;
const SENS_MAX = 0.3;
const AIM_KEY = "arena.play.sights";
const TAKEN_SHOWN_MS = 8000;

const AIM_HINT = "Hold Q (smoke) or F (flash) to aim, the wheel sets 5 to 20 m, let go to place, right button cancels";
const MAP_HINT = "Hold Q for the smoke map and click where you want it. Hold F to aim a flash, let go to throw it";

const WEAPON_HINT = "1 rifle, 2 sidearm, 3 knife, or turn the wheel";

const ZERO_KEYS = [0, 0, 0, 0, 0, 0, 0, 0];
const FIRE_KEY = 5; // the fire key's place among the eight: the right button goes there too, in a game with a use for it
const RUN_IT_BACK = 3; // an agent row's mode (core agents.h MODE_RUN)
const RELOAD_KEY = 6; // the reload key's place among the eight: a switch goes there too

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function createPlay(options) {
  const { canvas, root, send, storage } = options;
  const now = options.now || (() => performance.now());
  const binds = options.binds ?? new KeyBinds(storage);

  const aim = new LocalAim();
  const held = new Set(); // logical names
  const down = new Set(); // key codes physically down
  let sens = loadDegrees(storage); // degrees a count
  let sightsShare = loadSights(storage);

  let playMode = false;
  let slot = null;
  let names = [];
  let teams = null; // the hello, when every slot in it names its team (matesOf); null: two equal teams by slot order
  let locked = false;
  const sights = new SightsButton(); // whether they are asked for (aimingNow: and can be up)
  let handsFull = false; // a game with sights: the newest snap shows something other than a weapon in the hands
  let choosing = false; // the list of guns is open (gunmenu.js)
  let aimStays = storage.getItem(AIM_KEY) === "press"; // a game with sights: one press up, the next down; else while held
  let lookScale = 1; // the picture's nearness slows the mouse as much (setLookScale)
  const buttons = new MouseButtons();
  let clickMenu = false; // the left button went down with Ctrl: on a Mac that raises a context menu
  let driven = false; // a test hook is feeding input, standing in for pointer lock
  let dead = false;
  let mate = null; // the teammate's slot while we are dead, else null
  let lastTick = null;
  let lastPhase = null;
  let pendingYaw = 0;
  let pendingPitch = 0;
  let lastKeys = ZERO_KEYS.join();
  let lastSend = 0;
  let timer = null;
  let takenTimer = null;
  let disposed = false;
  let ran = false; // the newest snap had the player in Run it Back
  let skipMove = false; // the first movement after a lock can be a spurious jump
  let abilities = null; // the hello's abilities (the smoke and the flash on), else null
  const placer = new Placer(PLACE_DISTANCES, FIRST_DISTANCE);
  let pendingPlace = null; // {kind, dist} let go and not yet sent
  let charges = null; // own {smokes, flashes, blind, busy} from the last snap
  let placesSent = 0; // places sent (read by the test hook)
  let mapRule = null; // the map smoke's {time, cell}, else null (a smoke is aimed)
  let lastSnap = null;
  let weapons = null; // the hello's weapons (the three of them in the game), else null
  const change = new WeaponSwitch();
  const wheel = new WeaponWheel();
  let agents = null; // the hello's five agents, else null
  const words = []; // what the ability keys said and no message has carried yet: one a message, in order
  const phase = new PhaseAim(); // where Omen's smoke is being aimed
  const abilityKeys = new AgentKeys({
    phase,
    say(index, dist) {
      words.push([agents.place[index], dist]);
      if (engaged()) sendNow(true);
    },
    openMap() {
      smokeMap.open(lastSnap?.players[slot] ?? null, now(), { radius: 0.8, wait: 0, hint: "Click where you want to be" });
      drawMap();
    },
    closeMap: () => smokeMap.close(),
  });

  // ---- elements ----
  const overlay = el("div", "play-overlay");
  const retryLine = el("div", "play-overlay-retry", "Try again in a moment");
  retryLine.hidden = true;
  // The keys line; in an objective game the page names what E does for the player's side (setHint).
  const keysHint = el("div", "play-overlay-hint", "W A S D move, Space jump, Shift walk, R reload, E use, click to fire");
  // Shown only in a game with the smoke and the flash.
  const placeHint = el("div", "play-overlay-hint", AIM_HINT);
  placeHint.hidden = true;
  const weaponHint = el("div", "play-overlay-hint", WEAPON_HINT); // only in a game with the three weapons
  weaponHint.hidden = true;
  const overlayTitle = el("div", "play-overlay-title", "Click to play");
  overlay.append(
    overlayTitle,
    retryLine,
    keysHint,
    weaponHint,
    placeHint,
    el("div", "play-overlay-hint", "C crouches (Ctrl also works, but a browser may take Ctrl+W for closing the tab, so C is safer)"),
    el("div", "play-overlay-hint", "Esc releases the mouse, O opens the settings, K shows your keys"),
  );
  const outLine = el("div", "play-line play-out");
  const smokeMap = new SmokeMap(root, options.teamColors);
  const takenLine = el("div", "play-line play-taken", "That player cannot be played here. Watching instead.");
  const gear = el("button", "play-gear", "⚙");
  gear.type = "button";
  gear.title = "Settings (O)";
  gear.setAttribute("aria-label", "Settings");
  const settings = el("div", "play-settings");
  const sliderId = "play-sens-slider";
  const label = el("label", "play-settings-label", "Mouse sensitivity, the number you use in Valorant");
  label.htmlFor = sliderId;
  const slider = el("input", "play-slider");
  slider.id = sliderId;
  slider.type = "range";
  slider.min = String(SENS_MIN);
  slider.max = String(SENS_MAX);
  slider.step = "0.01";
  const aimRow = el("label", "play-settings-check"); // shown in a game with sights
  const aimBox = el("input");
  aimBox.type = "checkbox";
  aimBox.checked = aimStays;
  aimBox.addEventListener("change", () => {
    aimStays = aimBox.checked;
    sights.reset();
    storage.setItem(AIM_KEY, aimStays ? "press" : "hold");
  });
  aimRow.append(aimBox, "Sights: one press up, the next down");
  aimRow.hidden = true;
  const readout = el("span", "play-readout");
  const unit = el("div", "play-settings-unit");
  const sensField = numberField(NUMBER, numberOf(sens), (v) => setSensitivity(degreesOf(v)));
  sensField.setAttribute("aria-label", "Mouse sensitivity");
  readout.append(sensField);
  const sightsField = numberField(SIGHTS, sightsShare, (v) => {
    sightsShare = v;
    keepSights(storage, v);
  });
  const sightsRow = el("label", "play-settings-sights", "Down the sights");
  sightsRow.append(sightsField);
  settings.append(label, slider, readout, unit, sightsRow, aimRow, ...(options.settingsExtras || []), keySettings(binds, () => {
    releaseAll();
    options.onBinds?.();
  }));
  for (const e of [overlay, outLine, takenLine, gear, settings]) e.hidden = true;
  root.append(overlay, outLine, takenLine, gear, settings);
  showSensitivity();

  function showSensitivity() {
    slider.value = String(sens);
    unit.textContent = `${shown(sens)} degrees per count`;
  }

  function setSensitivity(degrees) {
    sens = degrees;
    keepDegrees(storage, sens);
    showSensitivity();
  }

  function refreshOverlay() {
    overlay.hidden = !(playMode && !locked);
  }

  // ---- sending ----
  function engaged() {
    return playMode && (locked || driven);
  }

  function sendNow(force) {
    const t = now();
    const keys = dead ? ZERO_KEYS : keysFromState(held);
    if (weapons && !dead) {
      keys[RELOAD_KEY] = change.value(t, keys[RELOAD_KEY]);
      keys[FIRE_KEY] = fireKey(mine(), change.held, keys[FIRE_KEY], aimingNow());
    }
    const id = keys.join();
    const dyaw = clamp(pendingYaw, -MAX_TURN, MAX_TURN);
    const dpitch = clamp(pendingPitch, -MAX_TURN, MAX_TURN);
    const changed = id !== lastKeys || pendingYaw !== 0 || pendingPitch !== 0 || pendingPlace !== null || words.length > 0;
    if (!force && !changed && t - lastSend < KEEP_ALIVE_MS) return;
    // Whatever was clamped off never reaches the server, so take it back out of the local view.
    if (pendingYaw !== dyaw || pendingPitch !== dpitch) aim.apply(dyaw - pendingYaw, dpitch - pendingPitch, t);
    pendingYaw = 0;
    pendingPitch = 0;
    lastKeys = id;
    lastSend = t;
    const msg = { t: "input", keys, dyaw, dpitch };
    if (lastTick !== null) msg.seen = lastTick; // a turn made before the game itself turned the player is dropped there too
    // Only a game with the smoke and the flash gets a place, and only on the message that carries it.
    if (pendingPlace !== null && abilities && !dead) {
      msg.place = [placeNumber(pendingPlace.kind), pendingPlace.dist];
      placesSent++;
    }
    pendingPlace = null;
    if (msg.place === undefined && words.length && !dead) msg.place = words.shift();
    if (dead) words.length = 0;
    send(msg);
  }

  /** Between two rounds of a game that stands still there: it ignores input, and the view holds still with it. */
  function stands() {
    return lastPhase === PHASE_ROUND_OVER && !options.runsOn;
  }

  // ---- the three weapons ----
  /** 1, 2, 3 or the wheel: the switch goes out with the next message and stays in it until it is done. */
  function wantWeapon(id) {
    if (!weapons || !playMode || dead || stands()) return;
    if (agents) abilityKeys.weapon(now()); // an ability in the hand, or its map, goes back
    if (smokeMap.isOpen) return;
    change.want(id, now());
  }

  function turnWheel(deltaY, deltaMode) {
    if (!weapons || smokeMap.isOpen) return;
    const id = wheel.turn(deltaY, deltaMode, change.current(now()), now());
    if (id !== null) wantWeapon(id);
  }

  // ---- the smoke and the flash ----
  /** The number of a place's kind in an input message: 1 smoke, 2 flash, and a character's A and B as the hello says. */
  function placeNumber(kind) {
    return PLACE_KINDS[kind];
  }

  /** Whether a place key may aim now: the rule on, playing, alive, between round ends, and a charge of it held. */
  function mayPlace(kind) {
    if (!abilities || !playMode || dead || lastPhase === PHASE_ROUND_OVER) return false;
    if (charges === null) return true; // no snap yet: the server decides
    return (kind === "smoke" ? charges.smokes : charges.flashes) > 0;
  }

  function pressPlace(kind) {
    if (!mayPlace(kind) || smokeMap.isOpen) return;
    if (kind === "smoke" && mapRule) {
      placer.cancel();
      smokeMap.open(lastSnap?.players[slot] ?? null, now());
      sendPlace({ kind: "map", dist: 1 });
      drawMap();
    } else {
      placer.press(kind);
    }
  }

  function sendPlace(place) {
    pendingPlace = place;
    if (engaged()) sendNow(true);
  }

  /** The click on the smoke map: the smoke goes to the ring; the map stays until it is on its way. */
  function chooseOnMap() {
    const cell = smokeMap.choose(now());
    if (cell !== null && abilityKeys.mapFor !== null) abilityKeys.choose(cell);
    else if (cell !== null) sendPlace({ kind: "point", dist: cell });
    drawMap();
  }

  /** Puts the smoke map away; the server is told unless a point was chosen (that smoke still goes). */
  function closeMap() {
    if (!smokeMap.isOpen) return;
    if (abilityKeys.mapFor !== null) return abilityKeys.putAway(now());
    const chosen = smokeMap.state.chosen !== null;
    smokeMap.close();
    if (!chosen && !dead) sendPlace({ kind: "map", dist: 0 });
  }

  function drawMap() {
    smokeMap.draw(lastSnap, slot, aim.yaw, now());
  }

  function releasePlace(kind) {
    if (kind === "smoke" && smokeMap.isOpen) {
      if (smokeMap.state.chosen === null) closeMap(); // a chosen smoke is on its way: the map closes with it
      return;
    }
    const place = placer.release(kind);
    if (place === null || !mayPlace(kind)) return;
    pendingPlace = place;
    if (engaged()) sendNow(true);
  }

  function tick() {
    if (engaged()) sendNow(false);
  }

  // The keep-alive clock starts when control starts, so the first message is the first change.
  function beforeEngaging() {
    if (!engaged()) lastSend = now();
  }

  // ---- input ----
  function onMouse(dx, dy) {
    if (dead || !playMode || stands()) return;
    if (smokeMap.isOpen) { // the hands are on the map: the view holds still
      smokeMap.move(dx, dy);
      drawMap();
      return;
    }
    if (agents && abilityKeys.mouse(dx, now())) return; // it turns the ice wall
    const { dyaw, dpitch } = mouseToTurn(dx, dy, sens * lookScale);
    aim.apply(dyaw, dpitch, now());
    pendingYaw += dyaw;
    pendingPitch += dpitch;
  }

  function releaseAll() {
    buttons.clear();
    clickMenu = false;
    held.clear();
    down.clear();
    sights.reset();
    placer.cancel();
    closeMap();
    abilityKeys.stop();
    phase.rest();
    options.onBoard?.(false); // the key's own letting go may never be heard
  }

  function setHeld(list) {
    beforeEngaging();
    driven = true;
    releaseAll();
    for (const n of list) held.add(n);
  }

  function feedMouse(dx, dy) {
    beforeEngaging();
    driven = true;
    onMouse(dx, dy);
  }

  function onKeyDown(e) {
    if (e.code === "KeyO" && playMode && !e.repeat) {
      toggleSettings();
      e.preventDefault();
      return;
    }
    if (locked && press(e.code, e.repeat)) e.preventDefault();
  }

  function onKeyUp(e) {
    if (locked && letGo(e.code)) e.preventDefault();
  }

  /** A key or a button went down. True when it does something in this game (keybinds.js says what). */
  function press(code, repeat = false) {
    const action = binds.of(code);
    if (action === null && !choosing) return false;
    if (action === "board") options.onBoard?.(true);
    else if (action in ABILITY_OF) {
      if (!agents) return false;
      if (!repeat && !dead && lastPhase !== PHASE_ROUND_OVER) abilityKeys.press(ABILITY_OF[action], now());
    }
    else if (action === "smoke" || action === "flash") {
      if (!abilities) return false;
      if (!repeat) pressPlace(action);
    } else if (action === "guns") {
      if (!weapons?.guns) return false;
      if (!repeat) choosing = !choosing && gunsOpen();
    } else if (choosing && gunsOpen() && /^Digit[1-9]$/.test(code)) {
      const row = gunRows(weapons.guns)[Number(code.slice(5)) - 1];
      if (row && !repeat) {
        words.push([weapons.guns.place, row.gun]);
        choosing = false;
      }
    } else if (action in WEAPON_OF) {
      if (!weapons) return false;
      if (!repeat) wantWeapon(WEAPON_OF[action]);
    } else if (action === "inspect") {
      if (!weapons) return false;
      if (!repeat && !dead) options.onInspect?.(); // the picture alone: nobody else sees or hears it
    } else if (action === "aim") {
      if (!weapons) return false;
      if (agents && !dead && !repeat && abilityKeys.secondary(now())) return true;
      // The picture alone (sights.js), unless the game has sights of its own.
      if (!repeat) sights.press(stays(), isScope(mine().sights));
    } else if (action === "reload" && agents && !dead && !repeat && abilityKeys.reload(now())) {
      return true; // Omen's other picture, not a magazine
    } else if (action === "fire" && smokeMap.isOpen) {
      if (!repeat) chooseOnMap();
    } else if (action === "fire" && agents && !dead && !repeat && abilityKeys.primary(true, now())) {
      return true; // the ability's click, not a shot
    } else {
      down.add(code);
      held.add(action);
    }
    return true;
  }

  /** The weapons' numbers with the guns the player has. */
  function mine() {
    return weaponsWith(weapons, lastSnap?.guns?.[slot]);
  }

  /** Whether a press of the right button keeps the sights up: with the rifle in hand, if the player asked for that; a scope always. */
  function stays() {
    return Boolean(weapons?.sights) && change.held === RIFLE && (aimStays || isScope(mine().sights));
  }

  /** Whether guns can be chosen now: behind the barriers (or before the round). */
  function gunsOpen() {
    return playMode && !dead && Boolean(weapons?.guns) && lastSnap?.hold_left > 0;
  }

  /** Whether the player holds the button for the sights with the hands free for it. */
  function aimingNow() {
    return playMode && !dead && sights.up && !handsFull && !smokeMap.isOpen && placer.holding === null && (!agents || abilityKeys.held(now()) === null);
  }

  function letGo(code) {
    const action = binds.of(code);
    if (action === null) return false;
    if (action === "board") options.onBoard?.(false);
    else if (action === "aim") {
      sights.letGo(stays());
      if (agents) abilityKeys.secondaryUp();
    }
    else if (action in ABILITY_OF) {
      if (!agents) return false;
      abilityKeys.letGo(ABILITY_OF[action]);
    }
    else if (action === "smoke" || action === "flash") {
      if (!abilities) return false;
      releasePlace(action);
    } else {
      if (action === "fire" && agents) abilityKeys.primary(false, now());
      // Two keys can share an action (crouch); let it go only when neither is still down.
      down.delete(code);
      if (![...down].some((c) => binds.of(c) === action)) held.delete(action);
    }
    return true;
  }

  function onMouseDown(e) {
    if (!locked) return;
    const button = buttons.press(e); // on a Mac not always the one the browser names: Ctrl is crouch
    if (dead && lastSnap && (button === 0 || button === 2)) watch(turnTo(lastSnap.players, matesOf(teams, slot, lastSnap.players.length), mate, button === 0 ? 1 : -1)); // left: the next team-mate's eyes, right: the last's
    clickMenu = button === 0 && e.ctrlKey;
    if (button === 2 && (smokeMap.isOpen || placer.holding !== null)) { // the right button drops a smoke or flash being aimed
      placer.cancel();
      if (abilityKeys.mapFor !== null) abilityKeys.putAway(now());
      else if (smokeMap.isOpen && smokeMap.state.chosen === null) closeMap();
    } else if (button === 0 && smokeMap.isOpen) chooseOnMap(); // a click on the map, whatever shoots
    else press(`Mouse${button}`);
    // The middle button would start the browser's autoscroll, a side button leave the page.
    if (button !== 2) e.preventDefault();
  }

  // The wheel steps the distance while a place key is held; otherwise it goes through the weapons, in a game with them.
  function onWheel(e) {
    if (!locked) return;
    if (placer.holding !== null) placer.wheel(e.deltaY, e.deltaMode);
    else if (weapons) turnWheel(e.deltaY, e.deltaMode);
    else return;
    e.preventDefault();
  }

  // The menu of a Ctrl+click on a Mac never comes up, and the shooting goes on: who crouches with Ctrl sprays as anybody does.
  // Should it swallow the mouseup all the same, onMouseMove sees that the button is up.
  function onContextMenu(e) {
    if (!locked) return;
    e.preventDefault();
  }

  // Ctrl+W (crouch while walking) closes a tab and the browser does not let a page cancel it;
  // asking first is the most a page can do. Installed only while the pointer is locked.
  function onBeforeUnload(e) {
    e.preventDefault();
    e.returnValue = "";
  }

  function onMouseUp(e) {
    clickMenu = false;
    letGo(`Mouse${buttons.release(e)}`);
  }

  function onMouseMove(e) {
    if (!locked) return;
    if (clickMenu && !(e.buttons & 1)) {
      clickMenu = false;
      buttons.down.delete(0);
      letGo("Mouse0");
    }
    if (skipMove) {
      skipMove = false;
      return;
    }
    onMouse(e.movementX || 0, e.movementY || 0);
  }

  function onBlur() {
    if (held.size === 0 && down.size === 0) return;
    releaseAll();
    if (engaged()) sendNow(true);
  }

  function onLockChange() {
    const now_ = document.pointerLockElement === canvas;
    if (now_ === locked) return;
    if (now_) beforeEngaging();
    locked = now_;
    if (locked) {
      skipMove = true;
      retryLine.hidden = true;
      closeSettings();
      window.addEventListener("beforeunload", onBeforeUnload);
    } else {
      window.removeEventListener("beforeunload", onBeforeUnload);
      const wasEngaged = playMode;
      releaseAll();
      if (wasEngaged) sendNow(true);
    }
    refreshOverlay();
    options.onLock?.(locked);
  }

  function requestLock() {
    if (!playMode || locked) return;
    if (!canvas.requestPointerLock) return;
    // Raw mouse input first; a browser that rejects or does not know the option gets the plain call.
    const plain = () => attempt(() => canvas.requestPointerLock(), () => (retryLine.hidden = false));
    attempt(() => canvas.requestPointerLock({ unadjustedMovement: true }), plain);
  }

  function attempt(request, onFail) {
    let r;
    try {
      r = request();
    } catch {
      onFail();
      return;
    }
    if (r && typeof r.catch === "function") r.catch(onFail);
  }

  function onLockError() {
    if (playMode && !locked) retryLine.hidden = false;
  }

  // ---- settings ----
  function openSettings() {
    settings.hidden = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function closeSettings() {
    settings.hidden = true;
  }

  function toggleSettings() {
    if (settings.hidden) openSettings();
    else closeSettings();
  }

  function onSlider() {
    const v = parseFloat(slider.value);
    if (!Number.isFinite(v)) return;
    setSensitivity(clamp(v, SENS_MIN, SENS_MAX));
    sensField.value = shown(numberOf(sens));
  }

  // ---- listeners ----
  const on = [
    [window, "keydown", onKeyDown],
    [window, "keyup", onKeyUp],
    [window, "mousedown", onMouseDown],
    [window, "mouseup", onMouseUp],
    [window, "mousemove", onMouseMove],
    [window, "wheel", onWheel, { passive: false }],
    [window, "blur", onBlur],
    [window, "contextmenu", onContextMenu],
    [document, "pointerlockchange", onLockChange],
    [document, "pointerlockerror", onLockError],
    [overlay, "click", requestLock],
    [gear, "click", toggleSettings],
    [slider, "input", onSlider],
  ];
  for (const [target, type, fn, opts] of on) target.addEventListener(type, fn, opts);

  // ---- messages from the server ----
  function onHello(hello) {
    if (disposed) return;
    names = (hello.slots || []).map((s) => s.name);
    teams = Array.isArray(hello.slots) && hello.slots.length && hello.slots.every((s) => Number.isInteger(s.team)) ? hello : null;
    // Every hello starts a fresh connection: nothing from the old one carries over.
    lastTick = null;
    lastPhase = null;
    ran = false;
    dead = false;
    mate = null;
    pendingYaw = 0;
    pendingPitch = 0;
    lastKeys = ZERO_KEYS.join(); // the new connection knows no keys: the first message carries the ones held
    abilities = abilitiesOf(hello);
    placer.setDistances(abilities?.place_dist ?? PLACE_DISTANCES, FIRST_DISTANCE, abilities?.flash_place_dist ?? null);
    placer.cancel();
    mapRule = mapRuleOf(abilities);
    lastSnap = null;
    smokeMap.setup(hello);
    pendingPlace = null;
    charges = null;
    weapons = weaponsOf(hello);
    agents = agentsOf(hello);
    phase.setup(hello);
    abilityKeys.reset();
    words.length = 0;
    weaponHint.hidden = weapons === null;
    aimRow.hidden = !weapons?.sights;
    choosing = false;
    document.body.classList.toggle("with-guns", Boolean(weapons?.guns)); // its key in the settings
    change.reset();
    placeHint.hidden = abilities === null;
    placeHint.textContent = mapRule ? MAP_HINT : AIM_HINT;
    outLine.hidden = true;
    if (takenTimer !== null) clearTimeout(takenTimer);
    takenTimer = null;
    // The controller exists only because the page asked to play, so a hello that does not give
    // a slot (the server sends a spectator hello when the slot is taken) means "taken".
    if (hello.mode === "play" && Number.isInteger(hello.you)) {
      playMode = true;
      slot = hello.you;
      takenLine.hidden = true;
      gear.hidden = false;
      refreshOverlay();
      if (timer === null) timer = setInterval(tick, 1000 / SEND_HZ); // a reconnect sends a new hello
    } else {
      playMode = false;
      slot = null;
      releaseAll();
      if (timer !== null) clearInterval(timer);
      timer = null;
      closeSettings();
      gear.hidden = true;
      refreshOverlay();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      // The hello does not say why (the slot may be in use or not a human slot), except in a replay.
      takenLine.textContent = hello.mode === "replay"
        ? "A replay is playing; nobody can play in it. Watching instead."
        : "That player cannot be played here. Watching instead.";
      takenLine.hidden = false;
      takenTimer = setTimeout(() => {
        takenLine.hidden = true;
      }, TAKEN_SHOWN_MS);
    }
  }

  function setDead(p) {
    dead = true;
    if (aimStays || stays()) sights.reset();
    change.reset();
    pendingYaw = 0;
    pendingPitch = 0;
    placer.cancel();
    abilityKeys.reset();
    words.length = 0;
    smokeMap.close();
    pendingPlace = null;
    // The team-mate chosen by a click stays while alive; else the next living one in slot order, going round the team.
    watch(mate !== null && p.players[mate]?.alive ? mate : turnTo(p.players, matesOf(teams, slot, p.players.length), mate, 1));
  }

  /** Out of the round: sees through the eyes of team-mate m, or from above (null). */
  function watch(m) {
    if (m !== null) {
      outLine.textContent = options.quiet ? names[m] ?? "" : `You are out. Watching ${names[m] ?? `player ${m}`}.`;
    } else {
      outLine.textContent = options.quiet ? "" : "You are out. Watching from above.";
    }
    outLine.hidden = false;
    mate = m;
  }

  function onSnap(snap) {
    if (!playMode || disposed) return;
    const p = snap.players[slot];
    if (!p) return;
    const t = now();
    const gap = lastTick !== null && snap.tick !== lastTick + 1;
    // A round starts when the pause after the last one ends, with or without a countdown: the player is at a spawn again.
    const newRound = lastPhase === PHASE_ROUND_OVER && snap.phase !== PHASE_ROUND_OVER;
    const first = lastTick === null;
    lastTick = snap.tick;
    lastPhase = snap.phase;
    lastSnap = snap;
    charges = abilities ? playerAbilities(snap.abilities, slot) : null;
    if (agents) {
      phase.barred = abilityKeys.barred = snap.hold_left > 0 || lastPhase === PHASE_ROUND_OVER;
      abilityKeys.seen(p.alive ? agentRow(snap, slot) : null, droneOf(snap, agents, slot) !== null, t);
      if (lastPhase === PHASE_ROUND_OVER && abilityKeys.mapFor !== null) abilityKeys.shutMap();
      if (abilityKeys.mapFor !== null) drawMap();
    }
    if (lastPhase === PHASE_ROUND_OVER) { // the game ignores input between rounds
      placer.cancel();
      smokeMap.close();
    }
    if (smokeMap.isOpen && abilityKeys.mapFor === null) {
      const { chosen } = smokeMap.state;
      // The chosen smoke has gone (its charge is spent), or the server never took it: the hands are free again.
      if (chosen && (!(charges?.smokes > 0) || t - chosen.t > 1000 * (mapRule.time + 1))) smokeMap.close();
      else drawMap();
    }

    if (!p.alive) {
      setDead(snap);
      return;
    }
    if (weapons) {
      const agent = agents ? agentRow(snap, slot) : null;
      handsFull = Boolean(weapons.sights) && handsTaken(agent, charges?.busy);
      const away = p.weapon !== RIFLE || p.reload_left > 0 || handsFull || newRound || snap.objective?.use?.[slot] > 0;
      sights.seen({ stays: stays(), gun: snap.guns?.[slot]?.[0] ?? null, away, dashing: Boolean(agent?.dashing) });
      change.seen(p.weapon, t);
    }
    if (newRound) change.reset();
    const running = agents !== null && agentRow(snap, slot)?.mode === RUN_IT_BACK;
    const returned = ran && !running; // back at his marker, looking where he looked when he set it
    ran = running;
    const revived = dead;
    if (dead) {
      dead = false;
      mate = null;
      outLine.hidden = true;
    }
    if (first || gap || newRound || revived || returned) {
      aim.reset(p.yaw, p.pitch);
      pendingYaw = 0;
      pendingPitch = 0;
    } else {
      aim.reconcile(p.yaw, p.pitch, t);
    }
  }

  return {
    onHello,
    onSnap,
    get active() {
      return playMode && !dead;
    },
    get slot() {
      return playMode ? slot : null;
    },
    view() {
      return { yaw: aim.yaw, pitch: aim.pitch };
    },
    watching() {
      if (!playMode || !dead) return null;
      return mate === null ? { slot: null } : { slot: mate, name: names[mate] };
    },
    /** The smoke or flash being aimed, {kind, dist}, or null (none held, or not playing, or dead). */
    placing() {
      return playMode && !dead && abilities ? placer.aimed() : null;
    },
    /** Whether the player holds the button for the sights with the hands free for it. */
    get aiming() {
      return aimingNow();
    },
    /** A scope's step, 1 or 2 (twice as near). */
    get aimStep() {
      return sights.step;
    },
    /** Whether the list of guns is open. */
    get choosing() {
      return choosing && gunsOpen();
    },
    get canChoose() {
      return gunsOpen();
    },
    /** What the player does with the knife now: 0 nothing, 1 the first attack, 2 the second (the right button's). */
    get cutting() {
      if (!playMode || dead) return 0;
      return weapons?.cut && aimingNow() ? 2 : held.has("fire") ? 1 : 0;
    },
    /** The turn of a mouse move, as a share of the usual one: less while the picture is nearer. */
    setLookScale(share) {
      lookScale = share === 1 ? 1 : share * sightsShare; // 1: from the hip
    },
    /** The weapon asked for and not yet in the hand (its id), or null. */
    wantedWeapon() {
      if (!weapons || !playMode || dead) return null;
      const id = change.wanted(now());
      return id === change.held ? null : id;
    },
    /** Places sent so far (each an input message with `place`). */
    get placesSent() {
      return placesSent;
    },
    feedMouse,
    setHeld,
    /** Test hooks standing in for Q / F down and up, the wheel and the right button (no pointer lock needed). */
    pressPlace(kind) {
      beforeEngaging();
      driven = true;
      pressPlace(kind);
    },
    releasePlace(kind) {
      beforeEngaging();
      driven = true;
      releasePlace(kind);
    },
    wheelPlace(deltaY, deltaMode = 0) {
      return placer.wheel(deltaY, deltaMode);
    },
    cancelPlace() {
      placer.cancel();
      closeMap();
    },
    /** ...for the button of the sights, */
    pressAim(on) {
      beforeEngaging();
      driven = true;
      sights.up = sights.pressed = on;
    },
    /** ...and for 1, 2 and 3 (a weapon's id) and the wheel through the weapons. */
    pressWeapon(id) {
      beforeEngaging();
      driven = true;
      wantWeapon(id);
    },
    wheelWeapon(deltaY, deltaMode = 0) {
      beforeEngaging();
      driven = true;
      if (placer.holding !== null) placer.wheel(deltaY, deltaMode);
      else turnWheel(deltaY, deltaMode);
    },
    /** An agent's hand: what is in it, the bow's draw and bounces, the wall's turn (agentkeys.js view), or null. */
    get ability() {
      return agents && playMode && !dead ? abilityKeys.view(now()) : null;
    },
    /** Test hooks for an agent: a key down and up (0 to 3), the two buttons. */
    agent: {
      press(index) { beforeEngaging(); driven = true; abilityKeys.press(index, now()); },
      letGo(index) { abilityKeys.letGo(index); },
      primary(down) {
        beforeEngaging();
        driven = true;
        if (smokeMap.isOpen) { if (down) chooseOnMap(); }
        else if (!abilityKeys.primary(down, now())) down ? held.add("fire") : held.delete("fire");
      },
      secondary() { return abilityKeys.secondary(now()); },
      secondaryUp() { abilityKeys.secondaryUp(); },
      reload() { return abilityKeys.reload(now()); },
    },
    /** The smoke map: {at, chosen} while it is open, else null; and a click on it (a test hook, as the ones above). */
    get smokeMap() {
      return smokeMap.state;
    },
    chooseOnMap,
    /** Replaces the overlay's title. */
    setTitle(text) {
      overlayTitle.textContent = text;
    },
    /** Replaces the overlay's keys line (objective.js playHint). */
    setHint(text) {
      if (keysHint.textContent !== text) keysHint.textContent = text;
    },
    dispose() {
      disposed = true;
      window.removeEventListener("beforeunload", onBeforeUnload);
      for (const [target, type, fn] of on) target.removeEventListener(type, fn);
      if (timer !== null) clearInterval(timer);
      if (takenTimer !== null) clearTimeout(takenTimer);
      for (const e of [overlay, outLine, takenLine, gear, settings, smokeMap]) (e.dispose ?? e.remove).call(e);
    },
  };
}
