// Start-up: picks the feed, wires the modules together and runs the animation loop.
//
// URL options: mock=1 uses the built-in mock feed instead of ws://<host>/ws;
// mock=replay is a 60 second recording with replay controls; mock=objective and mock=objective-replay are the same
// for the objective mode (plant and defuse), and mock=objective2 is the objective mock on a map with two sites;
// seed=<n> seeds the mock; team=1..5 gives the elimination mocks (mock=1, mock=replay) that many players a side
// (2 when absent; the objective mocks are 2v2 only); cam=top|free|1..10 picks the starting camera (a player number:
// one the game has); keys=1|0 shows or hides the keyboard overlay at the start (key K toggles it); mock=abilities is
// the objective mock with the smoke and the flash on, mock=abilities2 the same under the second flash rule,
// mock=abilities3 under the third (a flash live 2 s, blinding until it ends, shot out by one shot); mock=weapons is
// mock=abilities2 with the rifle, the sidearm and the knife (with team=N, the elimination mock with them).
//
// A game whose hello has `weapons` has a look of its own (armedfigure.js, viewmodel.js, bursts.js, device.js and the
// plain clouds of scene.js); any other game is drawn as it always was.
// mock=abilities3 under the third (a flash live 2 s, blinding until it ends, shot out by one shot); mock=chars is the
// objective mock as a characters game (every gadget type and every status bit in the snapshots; js/chars.js).
import * as THREE from "../vendor/three.module.js";
import { checkHello, checkSnap, checkDebug, MAX_PLAYERS, MAX_TEAM_SIZE } from "./protocol.js";
import { DebugPanel, chooseSubject, isStale } from "./debugview.js";
import { Timeline } from "./timeline.js";
import { World, Ghosts, AbilityView } from "./scene.js";
import { keepTone, toneOf } from "./tone.js";
import { keepLook, lookOf, lookRow } from "./maplook.js";
import { hasLooks, paintDoors } from "./ascentart.js";
import { PhaseView } from "./phaseview.js";
import { dressFigure, lightFigure, setSide, sideOf } from "./figuresides.js";
import { crewOf, wear } from "./townsfolk.js";
import { Figure, TEAM_COLORS } from "./figure.js";
import { ArmedFigure } from "./armedfigure.js";
import { ViewModel } from "./viewmodel.js";
import { Bursts, shotBoxes, wallsPassed } from "./bursts.js";
import { KNIFE, SIDEARM, drawnWeapons, gunOf, heldBy, isScope, silentHeard, weaponRule, weaponsOf, weaponsWith } from "./weapons.js";
import { Effects, WHITE_OUT_FADE, WhiteOut, spotOf } from "./effects.js";
import { CameraRig, isFirstPerson } from "./cameras.js";
import { followSlot, parseCamera, slotForKey, turnTo } from "./camview.js";
import { Hud } from "./hud.js";
import { connectLive, liveUrl } from "./net.js";
import { connectWeb, webGameOf } from "./webfeed.js";
import { collectAt, createCollector } from "./webcollect.js";
import { choices, playerNumber } from "./friendsapi.js";
import { startMockFeed, startMockReplay } from "./mock.js";
import { checkReplayState } from "./protocol.js";
import { ReplayBar } from "./replayui.js";
import { bodySizes, gaitDistance } from "./pose.js";
import { ZONE_HEAD } from "./protocol.js";
import { createPlay } from "./play.js";
import { safeStorage } from "./storage.js";
import { createAudio } from "./audio.js";
import { bulletDirection } from "./deathpose.js";
import { KeyTrace, KeysPanel, keysDefault } from "./keysview.js";
import { barrierEdges, objectiveOf, endReason, deviceView, deviceEffects, objectiveHud, feedLine, playHint } from "./objective.js";
import { PHASE_ROUND_OVER, PHASE_LIVE, teamOf } from "./protocol.js";
import { DeviceSounds } from "./devicesound.js";
import { KeyBinds, useBinds } from "./keybinds.js";
import { Sights } from "./sights.js";
import { ViewKick, errorPixels, followOf, kickOf, restOf } from "./viewkick.js";
import { GunMenu } from "./gunmenu.js";
import { KillCam, checkKillcam } from "./killcam.js";
import { Minimap } from "./minimap.js";
import { StepEase } from "./floorplan.js";
import { Scoreboard, checkTally } from "./scoreboard.js";
import { showResult } from "./matchover.js";
import { abilitiesOf, blindsUntilEnd, blindEyesOf, flashPoint, isBlind, sightClear, smokePoint } from "./abilities.js";
import { charsOf, hasStatus, outlineShown, pendingLine, playerChars, previewGhost, refusalLine } from "./chars.js";
import { CharsView } from "./charsview.js";
import { AGENT_NAMES, abilityOf, agentRow, agentsOf, droneOf, thingsOf, touched } from "./agents.js";
import { AgentBar, LATE, runView } from "./agentbar.js";
import { KillBanner, KillCount } from "./killbanner.js";
import { Caught, Marks, blindFor, marksOf } from "./marks.js";
import { DeviceKnown, cloudsOf, sees, shutOff } from "./mapsight.js";
import { TacticalHud, displayRow } from "./tacticalhud.js";
import { warmLight } from "./artlight.js";
import { crosshairRows, openCrosshair } from "./crosshair.js";
import { AgentsView } from "./agentsview.js";
import { AgentHands } from "./agenthands.js";
import { DoorsView, UseHint, droneLine, orbTaken, useHint } from "./doors.js";
import { keyFor } from "./keybinds.js";
import { AgentSounds } from "./agentsounds.js";
import { NearDark } from "./neardark.js";
import { TAKEN_OVER, sandboxMessage, sandboxOf } from "./sandbox.js";
import { SandboxView } from "./sandboxview.js";

const params = new URLSearchParams(window.location.search);
const mockParam = params.get("mock");
const feedName = mockParam === "1" || mockParam === "objective" || mockParam === "objective2" || mockParam === "abilities"
  || mockParam === "abilities2" || mockParam === "abilities3" || mockParam === "weapons" || mockParam === "chars"
  ? "mock"
  : mockParam === "replay" || mockParam === "objective-replay" ? "mock-replay" : "live";
const mockObjective = mockParam === "objective" || mockParam === "objective-replay"; // the objective mode's mock
const mockTwoSites = mockParam === "objective2"; // the objective mock on a map with two sites
const mockChars = mockParam === "chars"; // the objective mock as a characters game (MockCharsGame)
const mockAbilities = mockParam === "abilities" || mockParam === "abilities2" || mockParam === "abilities3" || mockChars; // the objective mock with the smoke and the flash on
const mockFlashRule2 = mockParam === "abilities2"; // ...under the second flash rule (team-safe, placed within 5 m)
const mockFlashRule3 = mockParam === "abilities3"; // ...under the third (live 2 s, blinding until it ends, can be shot out)
const mockWeapons = mockParam === "weapons"; // the rifle, the sidearm and the knife
// ?team=N: players a side in the elimination mocks (1 to 5; anything else is 2). The objective mocks are 2v2 only.
const teamParam = Number.parseInt(params.get("team") ?? "", 10);
const mockTeamSize = mockObjective || mockTwoSites || mockAbilities || !(teamParam >= 1 && teamParam <= MAX_TEAM_SIZE) ? 2 : teamParam;

// A friends match (the page /m/<match>/?play=0&friends=1 of python -m arena.server.friends): the replay of a death through
// the killer's eyes, a pause with the mouse let go, a result at the end, and no tools that show what the bots know.
const friends = feedName === "live" && params.get("friends") === "1" && params.get("play") === "0";
const webGame = friends ? webGameOf(params) : null; // ...that runs in this page, with no server (js/webfeed.js)
const bare = params.get("bare") === "1"; // the picture alone: behind the friends landing page
document.body.classList.toggle("friends", friends);
document.body.classList.toggle("bare", bare);
document.body.classList.toggle("loading", webGame !== null); // until the game is there (begin)

const canvas = document.getElementById("view");
const world = new World(canvas);
const rig = new CameraRig(canvas);
const effects = new Effects(world.scene);
const bursts = new Bursts(world.scene); // shots, hits, kills and the device in a game with the three weapons
const hands = new ViewModel(); // ...and the weapon in the hands of the player whose eyes the camera is at
const gunMenu = new GunMenu(); // the guns to choose from behind the barriers
const scope = document.getElementById("scope"); // a scope's round picture
const sights = new Sights(); // ...and that weapon at the eye, while the player holds the button for it
const viewKick = new ViewKick(); // ...and what of its kick the picture shows
const crosshair = document.getElementById("crosshair");
const lessMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
function calm() {
  hands.reduced = bursts.calm = Boolean(lessMotion?.matches);
}
lessMotion?.addEventListener?.("change", calm);
calm();
const abilityView = new AbilityView(world.scene); // the smoke and the flash: clouds, sparks and glares, the marker
const charsView = new CharsView(world.scene); // a characters game's gadgets
const agentsView = new AgentsView(world.scene); // the five agents: what their abilities put into the world,
const doorsView = new DoorsView(world.scene); // the map's doors, their switches and the ultimate orbs
const useLine = new UseHint(document.body); // what the use key does to them from here
const agentHands = new AgentHands(); // what is in the player's hands in the gun's place (it draws the gun while nothing is),
agentHands.gun = hands;
const nearDark = new NearDark(world.scene); // and the dark round somebody nearsighted
const phaseView = new PhaseView(world); // Omen's phased world, where his smoke is aimed
let agents = null; // the hello's agents, else null
let agentSounds = null;
let droneEye = null; // where the drone's picture is taken from, eased between two snaps
const whiteOut = new WhiteOut({ after: canvas }); // a blind player's white screen, under the HUD
let blindShown = 0; // the white-out's opacity on screen (for tests)
let blindLeft = 0; // seconds the player could not see for in the last frame drawn
let blindEyes = null; // through whose eyes that was
const hud = new Hud();
hud.friends = friends;
let agentBar = null; // their keys at the foot of the picture
const sandboxView = new SandboxView((m) => connection?.send(m)); // the sandbox's panel and dummy labels (hello.sandbox)

// Storage that never throws, even when the browser blocks it.
const storage = safeStorage(() => window.localStorage);
const binds = new KeyBinds(storage, params.get("agents") === "1"); // a game with the five agents has keys of its own
useBinds(binds);
agentBar = new AgentBar(document.getElementById("hud"), storage);
const tactical = friends ? new TacticalHud(document.getElementById("hud"), storage) : null; // the second display (the settings' "Display")
world.tone = toneOf(window.location.search, storage); // the stone world's: silver or dusk
world.look = lookOf(window.location.search, storage); // the painted looks of a map that has them
if (friends) warmLight("ascent", world.look);

// Play mode: /?play=<slot> on a live feed. Without it nothing below changes the spectator view.
// Sound never breaks the page: createAudio is silent when Web Audio is missing.
let audio = null;
try {
  if (!bare) audio = createAudio({ storage, root: document.body });
} catch (err) {
  console.warn(`Sound is off: ${err.message}`);
}

const wantsPlay = feedName === "live" && /^\d+$/.test(params.get("play") ?? "");
let connection = null;

// ---- a friends match: the clock and the replays ----
const REPLAYS_KEY = "arena.friends.replays";
const holds = { mouse: false, replay: false }; // why the match should stand still
let holding = false;
let matchOver = null;

/** Asks the server to stop or go on when that has changed. */
function syncHold() {
  const want = holds.mouse || holds.replay;
  if (!friends || matchOver || want === holding) return;
  holding = want;
  connection?.send({ t: "hold", on: want });
}

function replaysRow() {
  const row = document.createElement("label");
  row.className = "play-settings-check";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = storage.getItem(REPLAYS_KEY) !== "0";
  box.addEventListener("change", () => storage.setItem(REPLAYS_KEY, box.checked ? "1" : "0"));
  row.append(box, "Show my deaths through the bot's eyes");
  return row;
}

/** Another agent, from the next round on: five choices, shown once a game with agents begins (begin). */
function agentsRow() {
  const row = document.createElement("fieldset");
  row.className = "play-settings-choice agents-choice";
  row.hidden = true;
  const name = document.createElement("legend");
  name.textContent = "Agent, from the next round";
  row.append(name);
  AGENT_NAMES.forEach((text, k) => {
    const label = document.createElement("label");
    const dot = document.createElement("input");
    dot.type = "radio";
    dot.name = "agent";
    dot.value = String(k);
    dot.addEventListener("change", () => connection?.send({ t: "character", id: agents.first + k }));
    label.append(dot, text);
    row.append(label);
  });
  return row;
}

/** The world's tone, as two choices side by side. */
function toneRow() {
  const row = document.createElement("fieldset");
  row.className = "play-settings-choice tone-choice";
  const name = document.createElement("legend");
  name.textContent = "World";
  row.append(name);
  for (const [tone, text] of [["dusk", "Dusk"], ["silver", "Silver"]]) {
    const label = document.createElement("label");
    const dot = document.createElement("input");
    dot.type = "radio";
    dot.name = "tone";
    dot.value = tone;
    dot.checked = world.tone === tone;
    dot.addEventListener("change", () => {
      keepTone(storage, tone);
      world.setTone(tone);
      world.stone?.precompile(rig.camera).catch(() => {});
    });
    label.append(dot, text);
    row.append(label);
  }
  return row;
}

/** The look of a map that has several, changed at once; shown in place of the tone (begin). */
function mapLookRow() {
  const row = lookRow(world.look, (look) => {
    keepLook(storage, look);
    world.setLook(look);
    if (hello) markLook(hello.map);
    paintDoors(doorsView, look);
    world.stone?.precompile(rig.camera).catch(() => {});
  }, "play-settings-choice look-choice");
  row.hidden = true;
  return row;
}

const killcam = friends
  ? new KillCam({
      root: document.body,
      scene: world.scene,
      wanted: () => storage.getItem(REPLAYS_KEY) !== "0",
      hold: (on) => {
        holds.replay = on;
        syncHold();
      },
    })
  : null;
const minimap = friends ? new Minimap(document.getElementById("hud")) : null;
const marks = new Marks(document.getElementById("hud")); // names over mates, a closed eye over whoever cannot see
const killBanner = new KillBanner(document.getElementById("hud"));
let killCount = null; // the player's kills this round, for the banner and its sound
let caught = null; // whom their flashes catch
let deviceKnown = null; // whether they may know where the planted device is
let ticked = null; // Run it Back's last second heard
const board = friends ? new Scoreboard(document.getElementById("hud"))
  : feedName === "live" && !bare ? new Scoreboard(document.getElementById("hud"), { assists: true, names: ["Orange", "Blue"] }) : null;
for (const [type, skips] of [["mousedown", () => true], ["keydown", (e) => e.code === "Space"]]) {
  window.addEventListener(type, (e) => {
    if (!killcam?.active || !skips(e)) return;
    killcam.cancel();
    if (type === "mousedown") e.stopImmediatePropagation(); // this click ends the replay and does no more; the next one changes whose eyes these are (play.js)
  });
}

const play = wantsPlay
  ? createPlay({
      canvas,
      root: document.body,
      send: (m) => connection?.send(m),
      storage,
      binds,
      onBinds: () => { if (hello) hud.showControls(hello); },
      quiet: friends,
      runsOn: friends,
      onInspect: () => hands.inspect(),
      onBoard: (on) => {
        board?.show(on && !matchOver);
        tactical?.showBoard(on && !matchOver);
      },
      settingsExtras: [...(audio ? [audio.volumeRow()] : []), ...(friends ? [replaysRow(), agentsRow(), displayRow(storage, () => tactical.choose()), crosshairRows(storage)] : []), toneRow(), mapLookRow()],
      onLock: (locked) => {
        holds.mouse = !locked;
        syncHold();
        if (friends && !locked) play.setTitle("Paused");
      },
      teamColors: TEAM_COLORS.map((c) => `#${c.main.toString(16).padStart(6, "0")}`),
    })
  : null;
const debugPanel = new DebugPanel();
let debugOn = false; // G: the debug overlay
let hitboxesOn = false; // H: hitbox outlines
let debugOverride = null; // slot chosen with Shift+1..9 or Shift+0 (player 10), else the subject follows the camera
let debugSent = null; // the slot the server has been asked for (null: nothing)
let debugMsg = null; // latest debug message for debugSent
let ghosts = null;
const replayBar = new ReplayBar((m) => connection?.send(m));
const keysPanel = new KeysPanel();
let keyTrace = null; // the players' recent inputs, for the keyboard overlay
let keysChoice = null; // K: the overlay shown or hidden by hand, else null for keysDefault
let latestSnap = null;
let ownSwing = false; // the player's own knife swings from the press on (beginSwing)
let nextSwing = 0; // when it may swing again, seconds
let ownShots = 0; // tracers drawn for the player's own shots (read by the test hook)

const steps = new StepEase(); // stairs without shaking
const killLog = []; // recent kills with their fall direction, for tests
let hello = null;
let deviceSounds = null; // what the device sounds like in the frames (js/devicesound.js), null in an elimination game
let objective = null; // the objective mode's set-up (objective.js objectiveOf), null in an elimination game
let roundEndSeen = null; // the reason of the round_end event seen for the round that is over, if any
let objectiveState = null; // the objective's HUD state of the frame on screen (objectiveHud), for tests
let weapons = null; // what the new look draws from (drawnWeapons), null in a game with the older look
let handsAt = null; // where the player in first person stood in the last frame, for the stride of the hands
let phaseShown = null; // the phase of the last frame drawn, to see a round begin
let timeline = null;
let figures = [];
let lastFrame = null;
let feedState = "connecting";
const reported = new Set();
const muzzle = new THREE.Vector3();
const labelPoint = new THREE.Vector3();

// ---- messages ----

/** Reports a bad message in the console once per distinct list of problems. */
function report(kind, problems) {
  const key = `${kind}: ${problems.join("; ")}`;
  if (reported.has(key)) return;
  reported.add(key);
  console.warn(`Ignored ${kind} message: ${problems.join("; ")}`);
}

function onMessage(msg) {
  if (msg?.t === "snap") {
    if (!hello) return; // nothing to draw it with until the hello arrives
    const problems = checkSnap(msg, hello.slots.length, abilitiesOf(hello) !== null, weaponsOf(hello) !== null, charsOf(hello));
    if (problems.length) report("snap", problems);
    else {
      if (timeline.push(msg, performance.now() / 1000)) onJump();
      keyTrace.push(msg);
      latestSnap = msg;
      if (play) play.onSnap(msg);
    }
  } else if (msg?.t === "hello") {
    if (msg.skirmish && msg.map) Object.assign(msg.map, { site: null, sites: undefined }); // nothing to plant there
    const problems = checkHello(msg);
    if (problems.length) report("hello", problems);
    else begin(msg);
  } else if (msg?.t === "debug") {
    const problems = checkDebug(msg, slotCount());
    if (problems.length) report("debug", problems);
    else if (msg.slot === debugSent) debugMsg = msg;
  } else if (msg?.t === "replay_state") {
    const problems = checkReplayState(msg);
    if (problems.length) report("replay_state", problems);
    else if (timeline && hello.mode === "replay") {
      timeline.setPlayback(msg);
      replayBar.setState(msg);
    }
  } else if (friends && msg?.t === "killcam") {
    const problems = hello ? checkKillcam(msg, hello.slots.length) : ["no hello yet"];
    if (problems.length) report("killcam", problems);
    else killcam.onMessage(msg);
  } else if (msg?.t === "tally") {
    const problems = hello ? checkTally(msg, hello.slots.length) : ["no hello yet"];
    if (problems.length) report("tally", problems);
    else if (board) board.tally = msg;
  } else if (friends && msg?.t === "match_over") {
    endMatch(msg);
  } else {
    report("unknown", [`t must be "hello", "snap", "replay_state" or "debug" (got ${JSON.stringify(msg?.t)})`]);
  }
}

/** Sends the page's own match to whoever collects them, if its player agreed (the start page) and the page was built to. */
let collector = null;
async function collect() {
  const { device, agreed } = choices(storage);
  const to = agreed ? await collectAt() : null;
  if (to) collector = createCollector({ url: to.url, player: playerNumber(storage), about: { device, bot: to.bot, day: new Date().toISOString().slice(0, 10) } });
}

/** A friends match is over, or this page no longer has it: the result, and no more connecting. */
function endMatch(msg) {
  if (matchOver) return;
  matchOver = msg;
  killcam.cancel();
  connection?.();
  if (document.pointerLockElement) document.exitPointerLock();
  hud.showMessage(null);
  showResult({
    root: document.body, storage, msg, story: hud.story, table: msg.why === "played" ? tactical?.endBoard(lastFrame, board?.tally ?? null, hud.story) ?? null : null, against: hello?.skirmish ? "The bot" : "The bots",
    again: webGame ? async () => {
      await Promise.race([collector?.done(), new Promise((r) => setTimeout(r, 4000))]); // the match is still on its way
      window.location.reload();
    } : undefined,
  });
}

/** The stream jumped (a replay seek or a new match): forget what was drawn from before. */
function onJump() {
  killcam?.cancel();
  forgetEffects();
  phaseShown = null;
  whiteOut.reset();
  roundEndSeen = null;
  hud.clearKills();
  for (const f of figures) f.reset();
  replayBar.onJump();
}

/** Takes back everything in the air, and puts the hands at rest. */
function forgetEffects() {
  effects.clear();
  bursts.clear();
  hands.hide();
  handsAt = null;
  steps.reset();
  agentsView.clear();
  agentHands.hide();
  droneEye = null;
}

/** Starts drawing a game described by a hello: map, figures, HUD. */
function begin(h) {
  hello = h;
  document.body.classList.remove("loading");
  lastFrame = null;
  timeline = new Timeline({ tickRate: h.tick_rate, capacity: friends ? 8 * h.tick_rate : 128 }); // replays need the last seconds
  killcam?.setup(h);
  minimap?.setup(h);
  board?.setup(h, Number.isInteger(h.you) ? h.you : null);
  holding = false; // a new connection has no pause
  keyTrace = new KeyTrace({ tickRate: h.tick_rate, players: h.slots.length });
  keysPanel.setup(h, keyTrace);
  objective = objectiveOf(h);
  deviceSounds = objective ? new DeviceSounds(objective, h.tick_rate) : null;
  roundEndSeen = null;
  const playing = Number.isInteger(h.you) && h.mode === "play";
  killCount = playing ? new KillCount(h, h.you) : null;
  caught = new Caught();
  deviceKnown = objective ? new DeviceKnown(h) : null;
  killBanner.clear();
  marks.clear();
  weapons = drawnWeapons(h, friends);
  gunMenu.setup(h);
  phaseShown = null;
  world.setPlain(weapons !== null);
  bursts.setup(h);
  world.setMap(h.map, objective?.sites ?? null);
  world.setBarrier(barrierEdges(h.map));
  for (const f of figures) {
    world.scene.remove(f.root);
    f.dispose();
  }
  figures = h.slots.map((slot) => {
    const f = weapons
      ? new ArmedFigure(h.body, slot.team, h.map.boxes, { weapons })
      : new Figure(h.body, slot.team, h.map.boxes);
    world.scene.add(f.root);
    if (weapons) dressFigure(f, slot.team);
    f.setHitboxVisible(hitboxesOn);
    return f;
  });
  ghosts?.dispose();
  ghosts = new Ghosts(world.scene, h.body, h.slots.map((slot) => slot.team), TEAM_COLORS.map((c) => c.main));
  ghosts.setVisible(debugOn);
  debugSent = null; // a new connection has no subscription
  debugMsg = null;
  forgetEffects();
  abilityView.setup(h, TEAM_COLORS.map((c) => c.main), weapons !== null);
  charsView.setup(h, TEAM_COLORS.map((c) => c.main));
  agents = agentsOf(h);
  agentsView.setup(h, TEAM_COLORS.map((c) => c.main));
  doorsView.setup(h);
  if (hasLooks(h.map)) paintDoors(doorsView, world.look);
  markLook(h.map);
  agentHands.setup(h);
  agentHands.prepare(world.renderer);
  agentBar.setup(agents);
  agentSounds = agents ? new AgentSounds(h) : null;
  droneEye = null;
  const choice = document.querySelector(".agents-choice");
  if (choice) choice.hidden = agents === null || params.get("agents") !== "1"; // the plain kit (webfeed.js PLAIN) stays plain
  for (const [row, on] of [[".look-choice", hasLooks(h.map)], [".tone-choice", !hasLooks(h.map)]]) {
    const line = document.querySelector(row);
    if (line) line.hidden = !on;
  }
  sandboxView.setup(h);
  whiteOut.reset();
  if (!rig.free) rig.resetFree(h.map.bounds);
  hud.setup(h);
  tactical?.setup(h, Number.isInteger(h.you) ? h.you : null);
  if (h.mode === "replay") replayBar.setup(h);
  else replayBar.teardown();
  if (play) {
    const wasPlaying = document.body.classList.contains("play");
    play.onHello(h);
    const playing = play.slot !== null;
    document.body.classList.toggle("play", playing);
    // The slot was taken after all (a reconnect while the old connection still held it):
    // give the spectator cameras back.
    if (wasPlaying && !playing) setCamera(parseCamera(params.get("cam")) ?? "top");
  }
  // A camera or debug subject on a player the game does not have (cam=, a key before the hello, a bigger game
  // before a reconnect) goes back to the top-down camera and to following the camera.
  if (isFirstPerson(rig.mode) && rig.mode >= h.slots.length) setCamera("top");
  if (debugOverride !== null && debugOverride >= h.slots.length) debugOverride = null;
  world.stone?.precompile(rig.camera).catch(() => {}); // every shader now, in the background
}

if (feedName === "mock-replay") {
  const seed = Number.parseInt(params.get("seed") ?? "1", 10) || 1;
  connection = startMockReplay(onMessage, { seed, verified: params.get("verified") !== "0", objective: mockObjective, teamSize: mockTeamSize });
  feedState = "open";
} else if (feedName === "mock") {
  const seed = Number.parseInt(params.get("seed") ?? "1", 10) || 1;
  connection = startMockFeed(onMessage, { seed, objective: mockObjective, twoSites: mockTwoSites, abilities: mockAbilities, flashRule2: mockFlashRule2, flashRule3: mockFlashRule3, weapons: mockWeapons, chars: mockChars, teamSize: mockTeamSize });
  feedState = "open";
} else {
  if (webGame) collect();
  connection = webGame ? connectWeb(webGame, {
    onMessage,
    onRecord: (record) => collector?.take(record),
    onProgress: (share) => { if (!hello) hud.showMessage(share < 1 ? `Loading ${Math.floor(100 * share)}%` : "Starting"), document.body.style.setProperty("--loaded", share); },
    onFailed: (why) => {
      console.error(why);
      hud.showMessage("The game could not start. Reload the page, or try another browser.");
    },
  }) : connectLive(liveUrl(window.location), {
    onMessage,
    onBadMessage: (text, err) => report("unreadable", [`not JSON (${err.message}): ${text.slice(0, 60)}`]),
    onState: (state) => {
      feedState = state;
      if (state === "taken") endMatch({ why: "elsewhere" });
      if (state === "closed" && hello) hud.showMessage("connection lost, reconnecting…");
      if (state === "open" && hello) hud.showMessage(null);
    },
  });
}

// ---- cameras ----

/** The game's slots: the hello's, or the most a game has before one arrives (begin drops a choice past the game's). */
function slotCount() {
  return hello ? hello.slots.length : MAX_PLAYERS;
}

function setCamera(mode) {
  rig.setMode(mode);
  hud.setActiveCamera(mode);
}

setCamera(parseCamera(params.get("cam")) ?? "top");

window.addEventListener("keydown", (e) => {
  if (play && play.slot !== null) return; // in play mode the camera follows the game
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return; // Shift+number picks the debug subject
  // T, F, and the number keys for the players: 1 to 9, and 0 for player 10 (camview.js slotForKey).
  const mode = e.code === "KeyT" ? "top" : e.code === "KeyF" ? "free" : slotForKey(e.code, slotCount());
  if (mode !== undefined) setCamera(mode);
});

// Someone who watches clicks through the living players: left the next one, right the last (the free camera drags instead).
canvas.addEventListener("mousedown", (e) => {
  if ((play && play.slot !== null) || !lastFrame || rig.mode === "free" || (e.button !== 0 && e.button !== 2)) return;
  const now = isFirstPerson(rig.mode) ? followSlot(lastFrame.players, rig.mode, hello) : null;
  const next = turnTo(lastFrame.players, lastFrame.players.map((_, i) => i), now, e.button === 0 ? 1 : -1);
  if (next !== null) setCamera(next);
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

// The scoreboard for someone who watches, while Tab is held (a player's key is play.js's).
if (board && !play) {
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Tab" || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // Tab would walk through the buttons
    board.show(true);
  });
  window.addEventListener("keyup", (e) => { if (e.code === "Tab") board.show(false); });
  window.addEventListener("blur", () => board.show(false)); // the key's own letting go may never be heard
}

// ---- debug overlay ----

/** The slot the overlay describes now. */
function debugSubject() {
  return chooseSubject({ override: debugOverride, cameraMode: rig.mode, playSlot: play ? play.slot : null, hello });
}

/** Keeps the server's subscription equal to what the overlay wants; a changed subject drops the old message. */
function syncDebug() {
  const want = hello && debugOn ? debugSubject() : null;
  if (want === debugSent) return;
  debugSent = want;
  debugMsg = null;
  connection?.send({ t: "debug", slot: want });
}

window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.target instanceof HTMLInputElement && e.target.type !== "range") return;
  if (friends) return; // not in a match against them
  if (document.body.classList.contains("sandbox") && TAKEN_OVER.includes(e.code)) return; // the sandbox's own G, H, M
  // In a game with the three weapons 1, 2 and 3 are the player's (Shift walks: Shift+3 is a switch while walking).
  const digit = weaponsOf(hello) && play && play.slot !== null ? undefined : slotForKey(e.code, slotCount());
  if (e.shiftKey && digit !== undefined) {
    debugOverride = digit;
    debugOn = true;
  } else if (e.shiftKey) {
    return;
  } else if (e.code === "KeyG") {
    debugOn = !debugOn;
    if (!debugOn) debugOverride = null;
  } else if (e.code === "KeyH") {
    hitboxesOn = !hitboxesOn;
    for (const f of figures) f.setHitboxVisible(hitboxesOn);
  } else {
    return;
  }
  ghosts?.setVisible(debugOn);
  debugPanel.show(debugOn);
  document.body.classList.toggle("debug", debugOn); // the kill feed makes room for the panel
  syncDebug();
});

// ---- the sandbox's keys (a hello with `sandbox`; sandbox.js SANDBOX_KEYS and SANDBOX_OPTIONS) ----

window.addEventListener("keydown", (e) => {
  if (!sandboxOf(hello) || !play || play.slot === null) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.target instanceof HTMLInputElement && e.target.type !== "range" && e.target.type !== "checkbox") return;
  const msg = sandboxMessage(e.code, e.shiftKey, latestSnap?.sandbox?.options ?? {});
  if (!msg) return;
  connection?.send(msg);
  e.preventDefault();
});

// ---- keyboard overlay ----

const keysParam = params.get("keys");

/** Whether the keyboard overlay is wanted: K's choice, else ?keys=, else on unless a person is playing. */
function keysShown() {
  return keysChoice ?? keysDefault(keysParam, play !== null && play.slot !== null);
}

window.addEventListener("keydown", (e) => {
  if (e.code !== "KeyK" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return;
  if (e.target instanceof HTMLInputElement && e.target.type !== "range") return;
  keysChoice = !keysShown();
});

// The camera buttons: the HUD builds one per player for each hello (hud.js setupCameras), so the clicks are taken
// on their box.
document.getElementById("cams").addEventListener("click", (e) => {
  const button = e.target instanceof Element ? e.target.closest("button[data-cam]") : null;
  if (!button) return;
  const mode = parseCamera(button.dataset.cam);
  if (mode !== null) setCamera(mode);
  button.blur();
});

// ---- drawing ----

let width = 1;
let height = 1;
function resize() {
  width = window.innerWidth;
  height = window.innerHeight;
  world.resize(width, height);
}
window.addEventListener("resize", resize);
resize();

/**
 * Play mode camera: own first-person view while alive (angles from the local aim plus the
 * snapshot's recoil), a living teammate's view when dead (play.js: a click goes to the next), the top-down view when the
 * whole team is dead.
 */
function chooseCamera(frame) {
  const mode = play.active || frame.players[play.slot].alive ? play.slot : play.watching()?.slot ?? "top"; // the picture is a moment behind the game: one's own eyes until one falls in it
  if (rig.mode !== mode) setCamera(mode);
  return play.active ? frame.players[play.slot] : null;
}

/** replay: the picture is of the killer's replay (killcam.js frame), not the match as it is now; else null. */
function draw(frame, dt, now, replay = null) {
  const chars = charsOf(hello);
  const eased = steps.update(frame.players, dt);
  if (eased.some((y) => y !== 0)) {
    frame = { ...frame, players: frame.players.map((p, i) => (eased[i] ? { ...p, pos: [p.pos[0], p.pos[1] + eased[i], p.pos[2]] } : p)) };
  }
  if (replay && rig.mode !== replay.killer) setCamera(replay.killer);
  const own = !replay && play && play.slot !== null ? chooseCamera(frame) : null;
  sights.rule = weaponsWith(weaponsOf(hello), own ? frame.guns?.[play.slot] : null)?.sights ?? null;
  sights.step = own ? play.aimStep : 1;
  sights.update(dt, Boolean(weapons && own && play.aiming && !(frame.objective?.use[play.slot] > 0)), weapons ? own : null, hands.reduced);
  rig.zoom = sights.zoom;
  play?.setLookScale(1 / sights.zoom);
  const view = rig.update(dt, frame, hello, width / height);
  const kicks = weapons?.view_kick && isFirstPerson(rig.mode); // the picture shows only part of the kick (viewkick.js)
  const kickIn = (slot) => kickOf(heldBy(frame.players[slot]), gunOf(weapons, frame.guns?.[slot], heldBy(frame.players[slot])));
  if (own) {
    const fired = frame.events.some((e) => e.e === "shot" && e.actor === play.slot && !abilityOf(e.weapon));
    const kick = kicks ? viewKick.update(dt, own.recoil_yaw, own.recoil_pitch, kickIn(play.slot), sights.share, fired, hands.reduced) : [own.recoil_yaw, own.recoil_pitch];
    hands.aim(...restOf(kicks ? kickIn(play.slot) : null, sights.share, viewKick.at), rig.camera.fov);
    view.yaw = play.view().yaw + kick[0];
    view.pitch = Math.max(-1.55, Math.min(1.55, play.view().pitch + kick[1]));
    rig.apply(view, width / height);
    if (frame.aim_error) openCrosshair(errorPixels(frame.aim_error[play.slot][1], rig.camera.fov, height), crosshair, storage);
  } else if (kicks && kickIn(view.slot)) { // another's eyes
    const p = frame.players[view.slot], less = 1 - followOf(kickIn(view.slot));
    hands.aim(less * p.recoil_yaw, less * p.recoil_pitch, rig.camera.fov);
    view.yaw -= less * p.recoil_yaw;
    view.pitch -= less * p.recoil_pitch;
    rig.apply(view, width / height);
  } else hands.aim(0, 0, rig.camera.fov);
  const drone = agents && isFirstPerson(rig.mode) ? droneOf(frame, agents, view.slot) : null;
  if (drone) flyDrone(view, drone, own, dt);
  else droneEye = null;
  const fpSlot = isFirstPerson(rig.mode) ? view.slot : null;
  if (weapons) {
    rig.camera.updateMatrixWorld(); // the shots below start from this picture's camera
    followHands(frame, fpSlot);
    roundBegins(frame, fpSlot, replay);
  }

  // Deaths first, so the figure knows which way to fall when it is posed below.
  for (const e of frame.events) {
    if (e.e !== "kill") continue;
    const dir = bulletDirection(e, frame.events, frame.players);
    figures[e.target].startDeath({ dir, headshot: e.zone === ZONE_HEAD });
    const v = frame.players[e.target];
    if (!replay) killLog.push({ tick: frame.tick, actor: e.actor, target: e.target, pos: [...v.pos], yaw: v.yaw, dir, headshot: e.zone === ZONE_HEAD });
    if (killLog.length > 50) killLog.shift();
    effects.ring(frame.players[e.target].pos, "death", TEAM_COLORS[hello.slots[e.target].team].main);
    if (weapons && (e.actor === fpSlot || seen(frame, fpSlot, chestOf(v)))) {
      bursts.kill(v.pos, bodySizes(hello.body, v.crouch).height, dir);
    }
  }

  const crew = agents && weapons ? crewOf(frame.players.map((_, i) => agentRow(frame, i)?.agent ?? null), hello.slots.map((s) => s.team)) : null; // the body of the kit they play
  const shades = new Set(agents ? thingsOf(frame, agents, "shade").map((t) => t.owner) : []);
  frame.players.forEach((p, i) => {
    const f = figures[i];
    if (frame.guns) f.weapons = weaponsWith(weapons, frame.guns[i]);
    if (weapons) f.using = frame.phase === PHASE_LIVE && frame.objective?.use[i] > 0;
    if (crew) wear(f, crew[i]);
    setSide(f, sideOf(hello.slots[i].team, p.alive, f.faint, playTeam()));
    f.update(p, dt, now); // the legs follow the distance moved, so a paused picture holds still
    lightFigure(f, world.stone?.light ?? null, dt);
    if (agents) {
      const hit = touched(frame, i);
      f.setOutline(outlineShown({ status: hit.outlined ? ["outlined"] : [] }, hello.slots[i].team, p.alive, playTeam()), bodySizes(hello.body, p.crouch).height, TEAM_COLORS[hello.slots[i].team].main);
    }
    if (chars) {
      // A phased player is drawn faint; an outlined enemy shows through walls as an outline (all of them when spectating).
      const info = playerChars(frame, chars, i);
      f.setFaint(Boolean(p.alive && hasStatus(info, "phased")));
      f.setOutline(outlineShown(info, hello.slots[i].team, p.alive, playTeam()), bodySizes(hello.body, p.crouch).height, TEAM_COLORS[hello.slots[i].team].main);
    }
    // The sandbox draws only the person and the dummies placed (an unused slot is a dead body parked below the floor).
    const unused = sandboxOf(hello) !== null && play && i !== play.slot && !frame.sandbox?.dummies?.some((d) => d.slot === i);
    f.setHidden((i === fpSlot && !drone) || unused || shades.has(i)); // whoever flies a drone sees their own body stand; a shade is drawn by agentsview.js
    f.root.updateMatrixWorld(true);
    if (f.landed && i !== fpSlot && seen(frame, fpSlot, p.pos)) bursts.dust(p.pos, 3, 0.13, 1.2);
  });

  for (const e of frame.events) {
    if (weapons && (e.e === "shot" || e.e === "swing")) {
      strike(e, frame, fpSlot, replay);
    } else if (e.e === "shot") {
      const f = figures[e.actor];
      effects.tracer(f.muzzlePosition(muzzle), e.to);
      if (play && !replay && e.actor === play.slot) ownShots++;
      effects.flash(f);
      if (e.target >= 0) effects.marker(e.to, e.zone);
    } else if (e.e === "hit" && play && e.actor === (replay ? replay.killer : play.slot)) {
      hud.flashHit(e, frame.events);
    } else if (replay) {
      continue; // the feed and the round's end were shown when they happened
    } else if (e.e === "kill") {
      hud.addKill(e, now, frame.events);
    } else if (e.e === "round_end") {
      roundEndSeen = e.reason;
    } else if (e.e === "plant" || e.e === "defuse") {
      if (!friends) hud.addFeedLine(feedLine(e), now, e.e); // there the banner and the sound say it
    }
  }
  if (!replay && frame.phase !== PHASE_ROUND_OVER) roundEndSeen = null;
  objectiveState = null;
  world.showBarrier(frame.hold_left > 0);
  if (objective) {
    const reason = endReason(frame, roundEndSeen, objective);
    world.setDevice(deviceView(frame, objective, reason), defuseShown(frame, reason));
    for (const fx of deviceEffects(frame)) {
      if (!weapons) effects.burst(fx.pos, fx.kind);
      else if (fx.kind === "detonation") bursts.detonation(fx.pos);
      else bursts[fx.kind](fx.pos);
    }
    const playSlot = play && play.slot !== null ? play.slot : null;
    objectiveState = objectiveHud(frame, objective, { fpSlot, playSlot, reason });
    if (playSlot !== null) play.setHint(playHint(objectiveState?.side?.side ?? null, objective.sites.length));
    const orb = agents ? orbTaken(frame, hello, fpSlot) : null;
    if (orb !== null) objectiveState = { ...objectiveState, progress: { label: "Taking the orb", value: orb, mark: null }, prompt: null };
  }
  const listener = rig.mode === "top"
    ? { pos: view.pos, yaw: 0, topDown: true }
    : { pos: view.pos, yaw: view.yaw };
  if (hello.rules.jump_radius) listener.hearing = hello.rules;
  for (const s of frame.sounds) {
    const voice = voiceOf(s, frame, view.pos);
    if (audio && voice) audio.play(s, listener, fpSlot !== null && s.source === fpSlot, voice);
    if (weapons && s.source !== fpSlot) stepDust(s, frame, fpSlot);
    if (s.kind === "footstep" || s.kind === "landing") {
      effects.ring(s.pos, s.kind, TEAM_COLORS[hello.slots[s.source].team].main);
    }
  }
  if (agentSounds) audio?.agents(agentSounds.update(frame), listener, fpSlot);
  for (const s of deviceSounds?.update(frame) ?? []) {
    const heard = deviceHeard(s, frame, listener);
    if (heard) audio?.play(heard, listener, fpSlot !== null && s.source === fpSlot);
  }
  syncDebug();
  const stale = debugMsg !== null && isStale(debugMsg.tick, frame.tick);
  ghosts.update(debugOn && debugMsg && !stale ? debugMsg.believed : null, frame.players);
  if (debugOn) {
    const subject = debugSubject();
    debugPanel.update(debugMsg, subject, { names: hello.slots.map((s) => s.name), roundTime: hello.rules.round_time, stale, dead: !frame.players[subject].alive });
  }
  effects.setRingsVisible(fpSlot === null);
  effects.update(dt, rig.camera.position);
  blindness(frame, replay ? null : fpSlot);
  if (weapons) {
    drawHands(frame, fpSlot, own, dt, replay);
    bursts.update(dt, rig.camera);
    phaseShown = replay ? phaseShown : frame.phase;
  }
  world.updateWalls(rig.camera.position);
  world.stone?.update(dt, frame.phase, rig.camera.position);
  drawAbilities(frame, own);
  if (agents) {
    agentsView.aimTurn = own ? play.ability?.turn ?? 0 : 0;
    agentsView.update(frame, {
      dt, time: now, cameraPosition: rig.camera.position, cameraQuaternion: rig.camera.quaternion, viewerTeam: playTeam(),
      viewerSlot: fpSlot, calm: hands.reduced,
    });
    doorsView.update(frame, dt, rig.camera.position);
    phaseView.update(dt, frame, hello, rig.camera, { aim: own ? play.ability?.phase : null, yaw: view.yaw, pitch: view.pitch, slot: fpSlot, figures });
    nearDark.update(dt, fpSlot !== null && Boolean(frame.players[fpSlot]?.alive) && touched(frame, fpSlot).near > 0, rig.camera.position);
  }
  if (chars) {
    charsView.cameraPosition = rig.camera.position;
    charsView.update(frame);
  }

  if (replay) {
    useLine.update(null);
    hud.crosshair.hidden = false;
    hud.updateLabels(frame.players.map(() => null), frame.players, 0);
    const you = frame.players[replay.victim];
    rig.camera.updateMatrixWorld(); // the tag belongs to this picture, not the last one: a bot's flick is fast
    killcam.tag(you.alive ? labelAt(you) : null);
    return;
  }
  agentBar.update(frame, fpSlot, own ? play.ability : null);
  if (own && agents && fpSlot === play.slot) {
    const flying = droneLine(frame, hello, fpSlot);
    useLine.root.classList.toggle("runs", flying !== null); // it has a time that runs out: it stands with the others
    useLine.update(flying ?? (objectiveState?.prompt ? null : useHint(frame, hello, fpSlot)), keyFor(flying ? "ability1" : "use"));
  } else useLine.update(null);
  hud.update(frame, fpSlot, isFirstPerson(rig.mode) ? rig.mode : null, now, objectiveState);
  minimap?.update(frame, fpSlot, deviceKnown?.update(frame, play?.slot ?? null) ?? true);
  drawMarks(frame, own, now);
  runClock(own ? runView(agentRow(frame, play.slot)) : null);
  tactical?.update(frame, fpSlot, { held: own ? play.ability?.index ?? null : null, tally: board?.tally ?? null, story: hud.story });
  board?.update(frame);
  const held = own ? play.placing() : null;
  const heldAbility = held && (held.kind === "A" || held.kind === "B") ? held : null;
  hud.updateAbilities(frame, { fpSlot, viewerTeam: playTeam(), placing: heldAbility ? null : held });
  // Task K6: the ghost where a held placed ability would land (the server's preview), and the HUD's note: why the
  // last press did nothing (about a second), else the character chosen for the next round.
  const mine = own && fpSlot === play.slot;
  if (chars) {
    const smokeRadius = abilitiesOf(hello)?.smoke_radius ?? 2.5;
    charsView.updatePreview(mine && heldAbility ? previewGhost(frame, chars, play.slot, heldAbility.kind, heldAbility.dist, smokeRadius) : null);
  }
  const note = mine && chars
    ? refusalLine(playerChars(frame, chars, play.slot), hello.tick_rate) ?? pendingLine(frame, chars, play.slot)
    : null;
  hud.updateChars(frame, { fpSlot, placing: heldAbility, note });
  keysPanel.update(keyTrace, frame, fpSlot, keysShown());
  if (sandboxOf(hello) && frame.sandbox) {
    sandboxView.update(frame, frame.sandbox, hello.slots.map((s) => s.name), (p) => {
      const at = labelAt(p);
      return at ? { x: at.x, y: at.y - 4 } : null;
    }, now);
  }
  // Seen from straight above, "above the head" is on top of the figure, so the label
  // is lifted further to keep it clear of the rifle.
  const lift = rig.mode === "top" ? 22 : 4;
  hud.updateLabels(frame.players.map((p) => (fpSlot === null ? labelAt(p) : null)), frame.players, lift, objectiveState?.bars ?? null);
}

// ---- a game with the three weapons ----

const vec3 = new THREE.Vector3();

function chestOf(p) {
  return [p.pos[0], p.pos[1] + 0.5 * bodySizes(hello.body, p.crouch).bodyTop, p.pos[2]];
}

/**
 * Whether what happens at a place may be drawn. The overview cameras show everything; through a player's eyes only
 * what lies in clear sight of them (no box, no formed cloud between), so a casing, a puff of dust or a spark
 * that flies out past a corner never gives away somebody who is behind it.
 */
function seen(frame, fpSlot, at) {
  if (fpSlot === null) return true;
  const eye = rig.camera.position;
  const clouds = (frame.abilities?.smokes ?? []).filter((s) => s.formed).map((s) => [s.pos[0], s.pos[2], s.pos[1]]);
  return sightClear(hello.map, [eye.x, eye.y, eye.z], [at[0], at[1] + 0.05, at[2]], clouds, abilitiesOf(hello)?.smoke_radius);
}

/** A shot or a swing: the weapon that made it, its way through the air and what it met. */
function strike(e, frame, fpSlot, replay) {
  const mine = e.actor === fpSlot;
  const f = figures[e.actor];
  const team = e.target >= 0 ? hello.slots[e.target].team : 0;
  const way = [e.to[0] - e.from[0], e.to[2] - e.from[2]];
  const flat = Math.hypot(way[0], way[1]) || 1;
  way[0] /= flat;
  way[1] /= flat;
  if (e.e === "swing") {
    const begun = mine && !replay && ownSwing; // seen and heard since the press (beginSwing)
    if (!mine) f.swung(e.back || Boolean(e.second));
    else if (!begun) hands.strike(e.back || Boolean(e.second));
    if (handsHeard(fpSlot, replay) && mine) {
      if (!begun) audio?.hands("swing");
      if (e.target >= 0) audio?.hands("cut");
    }
  } else if (abilityOf(e.weapon)) { // a knife of Blade Storm: no casing, no flash
    bursts.tracer(mine ? hands.muzzleInWorld(rig.camera, muzzle) : f.muzzlePosition(muzzle), e.to);
    if (!mine) f.swung(false);
  } else {
    const small = e.weapon === SIDEARM;
    const unseen = gunOf(weapons, frame.guns?.[e.actor], e.weapon)?.silent && fpSlot !== null && hello.slots[e.actor].team !== hello.slots[fpSlot].team;
    if (mine) {
      hands.fire();
      if (!replay) sights.shot();
      bursts.tracer(hands.muzzleInWorld(rig.camera, muzzle), e.to);
      bursts.casing(hands.portInWorld(rig.camera, muzzle), frame.players[e.actor].yaw, small, true);
    } else {
      f.fired();
      if (!unseen) bursts.tracer(f.muzzlePosition(muzzle), e.to); // a silent gun leaves none for the enemy
      bursts.muzzle(f, !small);
      const port = f.portPosition(muzzle);
      if (seen(frame, fpSlot, port.toArray())) bursts.casing(port, frame.players[e.actor].yaw, small);
    }
    if (play && !replay && e.actor === play.slot) ownShots++;
  }
  if (hello.map.panels && e.e === "shot") {
    for (const wall of wallsPassed(shotBoxes(hello.map), e.from, e.to)) {
      if (mine || seen(frame, fpSlot, nearSide(e.from, wall.in))) bursts.hole(wall.in);
      if (seen(frame, fpSlot, nearSide(e.to, wall.out))) bursts.hole(wall.out);
    }
  }
  if (!mine && !seen(frame, fpSlot, nearSide(e.from, e.to))) return;
  if (e.target >= 0) bursts.hit(e.to, team, way, e.zone === ZONE_HEAD || e.e === "swing");
  else {
    bursts.impact(e.from, e.to, e.e === "swing");
    if (mine && e.e === "swing" && handsHeard(fpSlot, replay) && Math.hypot(way[0] * flat, e.to[1] - e.from[1], way[1] * flat) < weapons.knife.range - 0.02) audio?.hands("scrape");
  }
  if (e.target >= 0 && fpSlot === null) effects.marker(e.to, e.zone);
}

/** A game in which the knife cuts some time after the press (hello.weapons.cut.time): the player's own swing begins at once. */
function beginSwing(own, id, drawLeft, replay) {
  const t = performance.now() / 1000;
  ownSwing = Boolean(own && weapons?.cut?.time > 0);
  const how = ownSwing && id === KNIFE && !(drawLeft > 0) ? play.cutting : 0;
  if (!how || t < nextSwing) return;
  nextSwing = t + (how === 2 ? weapons.cut.interval : weapons.knife.interval);
  hands.strike(how === 2);
  if (handsHeard(play.slot, replay)) audio?.hands("swing");
}

/** A point just short of where a shot stopped: the wall it hit is not in its own way. */
function nearSide(from, to) {
  vec3.set(from[0] - to[0], from[1] - to[1], from[2] - to[2]).setLength(0.06);
  return [to[0] + vec3.x, to[1] + vec3.y, to[2] + vec3.z];
}

/** A step at a knife's run and a landing raise dust. */
function stepDust(s, frame, fpSlot) {
  const p = frame.players[s.source];
  const step = s.kind === "footstep" && heldBy(p) === KNIFE && Math.hypot(p.vel[0], p.vel[2]) > weapons.rifle.speed + 0.3;
  if ((step || s.kind === "landing") && seen(frame, fpSlot, s.pos)) bursts.dust(s.pos, step ? 1 : 3, 0.1, step ? 0.2 : 1);
}

/** The voice of a sound: a gunshot from a sidearm has its own, and one from a silent gun, null where `ear` does not hear it. */
function voiceOf(s, frame, ear) {
  if (s.kind === "jump") return "footstep"; // the push of a take-off
  if (!weapons || s.kind !== "gunshot") return s.kind;
  const shot = frame.events.find((e) => e.e === "shot" && e.actor === s.source);
  if (shot && gunOf(weapons, frame.guns?.[s.source], shot.weapon)?.silent) {
    return silentHeard(shot.from, shot.to, ear, weapons.guns.silent_radius) ? "silenced" : null;
  }
  return shot?.weapon === SIDEARM ? "sidearm" : s.kind;
}

/**
 * How far a defuse is, for the arc round the device: for the defenders, and for anybody only watching. An attacker is
 * not told that somebody is on it.
 */
function defuseShown(frame, reason) {
  const o = frame.objective;
  if (weapons && frame.phase === PHASE_ROUND_OVER) return reason === "defuse" ? 1 : 0;
  if (!weapons || !o?.planted || frame.phase !== PHASE_LIVE || playTeam() === o.attacker) return 0;
  return Math.max(...o.use);
}

const BEEP_HEARD = 40; // m: how far a defender hears a device nobody of theirs has found

/** A sound of the device as the player may hear it: for a defender the plant is told without a direction, and its beep only near by. */
function deviceHeard(s, frame, listener) {
  if (s.source !== -1 || !play || play.slot === null || frame.phase !== PHASE_LIVE || playTeam() === frame.objective?.attacker) return s;
  if (s.kind === "planted") return { ...s, pos: [...listener.pos] };
  const far = Math.hypot(...s.pos.map((v, k) => v - listener.pos[k]));
  return far > BEEP_HEARD && (s.kind === "beep" || s.kind === "beeplast" || s.kind === "defusehalf") ? null : s;
}

/** Run it Back's last seconds are heard, one tick a second. */
function runClock(run) {
  const second = run?.kind === "runs" && run.late ? Math.ceil(Number(run.text)) : null;
  if (second !== null && second !== ticked && second > 0 && second <= LATE) audio?.tick(second === 1);
  ticked = second;
}

/** Whether the page plays the sounds of the hands on screen: the player's own, or those of whom a spectator follows. */
function handsHeard(fpSlot, replay) {
  if (replay || fpSlot === null) return false;
  return play && play.slot !== null ? play.active && fpSlot === play.slot : true;
}

/** Whose hands these are in this frame, before its shots. */
function followHands(frame, fpSlot) {
  const p = fpSlot === null ? null : frame.players[fpSlot];
  if (!p?.alive) {
    hands.hide();
    agentHands.hide();
    handsAt = null;
    return;
  }
  if (hands.slot !== fpSlot) {
    agentHands.hide();
    handsAt = null;
  }
  const folk = agents ? agentRow(frame, fpSlot)?.agent ?? null : null; // their own gloves and sleeves
  hands.follow(fpSlot, hello.slots[fpSlot].team, heldBy(p), folk);
  agentHands.setTeam(hello.slots[fpSlot].team, folk);
}

/** Tells the style sheets that the map is drawn all white: what is white on the picture then has a firmer outline (css/tactical.css). */
function markLook(map) {
  document.body.classList.toggle("map-white", hasLooks(map) && world.look === "white");
}

/** A round begins: no marks from the last one, weapons up, and a ring round those the viewer may see start. */
function roundBegins(frame, fpSlot, replay) {
  if (replay || phaseShown !== PHASE_ROUND_OVER || frame.phase === PHASE_ROUND_OVER) return;
  bursts.clear();
  hands.reset();
  hands.raise();
  const team = playTeam();
  frame.players.forEach((p, i) => {
    if (i !== fpSlot && p.alive && (team === null || hello.slots[i].team === team)) bursts.spawn(p.pos);
  });
}

/** The weapon and the hands of the player whose eyes the camera is at. */
function drawHands(frame, fpSlot, own, dt, replay) {
  if (hands.slot === null) return;
  const p = frame.players[fpSlot];
  const s = hands.input;
  const id = heldBy(p);
  const rule = weaponRule(weaponsWith(weapons, frame.guns?.[fpSlot]), id);
  const since = Math.max(0, frame.renderTick - frame.tick) / hello.tick_rate; // the clocks between two snaps
  s.weapon = id;
  s.wanted = own ? play.wantedWeapon() : null;
  s.drawLeft = Math.max(0, (p.draw_left ?? 0) - since);
  s.drawTime = rule.draw ?? 1;
  s.reloadLeft = Math.max(0, p.reload_left - since);
  s.reloadTime = rule.reload ?? hello.rules.reload_time;
  s.empty = id === SIDEARM ? p.sidearm_ammo === 0 : p.ammo === 0;
  beginSwing(own, id, s.drawLeft, replay);
  const { yaw, pitch } = own ? play.view() : p;
  s.yaw = yaw;
  s.pitch = pitch;
  s.right = p.vel[0] * Math.cos(yaw) - p.vel[2] * Math.sin(yaw);
  s.forward = -p.vel[0] * Math.sin(yaw) - p.vel[2] * Math.cos(yaw);
  s.moved = gaitDistance(handsAt, p.pos);
  s.vy = p.vel[1];
  s.onGround = p.on_ground;
  s.crouch = p.crouch;
  handsAt = p.pos;
  const using = frame.phase === PHASE_LIVE && frame.objective?.use[fpSlot] > 0;
  const map = Boolean(own && play.smokeMap);
  if (map) fitMapBoard();
  const hold = map ? "map" : using ? (frame.objective.planted ? "defuse" : "plant") : agents && orbTaken(frame, hello, fpSlot) !== null ? "orb" : null;
  hands.stored = world.stone?.light ?? null;
  hands.update(dt, hold, own ? play.placing()?.kind ?? null : null, rig.camera, own ? sights.up : 0);
  if (agents) {
    const mine = own ? play.ability : null;
    const held = agentHands.holding;
    agentHands.draw = mine?.bow?.power ?? 0;
    agentHands.stored = hands.stored;
    agentHands.update(dt, frame.agents?.players[fpSlot] ?? null, hello.tick_rate, { calm: hands.reduced, body: hands.input, camera: rig.camera });
    if (held && !agentHands.holding) hands.raise(); // the gun comes up again once the ability has left the hand
  }
  hud.crosshair.classList.toggle("sights", Boolean(own) && sights.up > 0.5);
  // Behind the white of a flash there is no scope to see: it comes back with the picture.
  const scoped = Boolean(own) && isScope(sights.rule) && sights.up > 0.7 && blindShown === 0;
  if (scope.hidden === scoped) scope.hidden = !scoped;
  if (scoped || (own && isScope(sights.rule) && sights.up > 0.7)) hands.gun.visible = hands.handL.visible = hands.armR.visible = hands.armL.visible = false; // the eye is at the glass
  gunMenu.update(Boolean(own) && play.canChoose, Boolean(own) && play.choosing, frame.guns?.[fpSlot]);
  if (audio && handsHeard(fpSlot, replay)) for (const cue of hands.cues) audio.hands(cue);
}

/** The picture of somebody who flies a drone: from the drone, along the view. */
function flyDrone(view, drone, own, dt) {
  const [x, y, z] = drone.pos;
  if (!droneEye || Math.hypot(x - droneEye[0], y - droneEye[1], z - droneEye[2]) > 3) droneEye = [x, y, z];
  const k = 1 - Math.exp(-28 * dt);
  droneEye = [droneEye[0] + (x - droneEye[0]) * k, droneEye[1] + (y - droneEye[1]) * k, droneEye[2] + (z - droneEye[2]) * k];
  view.pos = [...droneEye];
  if (own) {
    view.yaw = play.view().yaw;
    view.pitch = play.view().pitch;
  }
  rig.apply(view, width / height);
}

/** The board in the hands is cut to the page's drawn map (smokemap.js) and stays behind it, wherever the page puts it. */
function fitMapBoard() {
  const box = document.querySelector(".smoke-map canvas")?.getBoundingClientRect();
  if (!(box?.height > 0)) return;
  hands.fitMap(box.width / height, box.height / height, (box.left + box.width / 2 - width / 2) / height, (height / 2 - box.top - box.height / 2) / height);
}

/** The played player's team in play mode, else null (spectating and replays see every team's clouds and counts). */
function playTeam() {
  return play && play.slot !== null && hello ? teamOf(hello, play.slot) : null;
}

/**
 * The smoke and the flash (a game with abilities): the clouds, sparks and glares (a person playing does not see the
 * other team's forming clouds), the marker where a held place would land (computed as the core does, from the
 * player's own position and aim), and the white-out, shown only to a person playing, alive, in the live phase (the
 * core's clock, so its blindness, stands still between rounds).
 */
function drawAbilities(frame, own) {
  if (!abilitiesOf(hello)) return;
  const held = own ? play.placing() : null;
  let marker = null;
  if (held && (held.kind === "smoke" || held.kind === "flash")) {
    const yaw = play.view().yaw;
    const at = held.kind === "smoke" ? smokePoint : flashPoint;
    marker = { kind: held.kind, point: at(hello.map, own.pos, yaw, held.dist, hello.abilities) };
  }
  abilityView.update(frame, {
    viewerTeam: playTeam(), marker, cameraPosition: rig.camera.position,
    facing: rig.camera.quaternion, time: frame.renderTick / hello.tick_rate,
  });
  for (const at of abilityView.popped) bursts.pop(at);
}

/** The white-out of a player who cannot see, and on it where the flash went off: their own, or once they are out that of the mate through whose eyes (`fpSlot`) they watch. */
function blindness(frame, fpSlot) {
  if (!abilitiesOf(hello)) return;
  const slot = play && play.slot !== null ? blindEyesOf(play.slot, play.active, fpSlot) : null;
  if (slot !== blindEyes) {
    whiteOut.reset(); // the last one's white does not go over to the next
    [blindEyes, blindLeft] = [slot, 0];
  }
  const shown = slot !== null && frame.phase === PHASE_LIVE && Boolean(frame.players[slot]?.alive);
  // Under the third flash rule's flash_blind_mode 1 the white-out clears on the tick the flash ends (no fade).
  const fade = blindsUntilEnd(abilitiesOf(hello)) ? 0 : WHITE_OUT_FADE;
  const left = shown ? frame.abilities?.players?.[slot]?.[2] ?? 0 : 0;
  if (left > blindLeft + 0.1) whiteOut.mark(flashPlace(frame, slot)); // a flash has just caught them
  blindLeft = left;
  blindShown = whiteOut.update({ shown, blind: shown && isBlind(frame, slot, PHASE_LIVE), fade }, frame.renderTick / hello.tick_rate);
}

/** Where on the screen the newest flash went off (effects.js spotOf), or null. */
function flashPlace(frame, slot) {
  const flashes = agents ? thingsOf(frame, agents, "flashed").filter((t) => t.state === 0) : [];
  const event = frame.events.find((e) => e.e === "blind" && e.target === slot);
  const at = flashes.length ? flashes.reduce((a, b) => (b.age < a.age ? b : a)).pos : event?.pos;
  if (!at) return null;
  rig.camera.updateMatrixWorld();
  vec3.set(at[0], at[1], at[2]).applyMatrix4(rig.camera.matrixWorldInverse);
  const ahead = vec3.z < 0;
  vec3.applyMatrix4(rig.camera.projectionMatrix);
  return spotOf({ x: vec3.x, y: vec3.y, ahead });
}

/** Through the player's own eyes: names over mates, a closed eye over enemies in sight who cannot see, and whom a flash of theirs caught. */
function drawMarks(frame, own, now) {
  if (!own || !friends) return marks.clear();
  const slot = play.slot;
  const eye = rig.camera.position;
  rig.camera.getWorldDirection(vec3);
  const clouds = cloudsOf(frame, agents), shut = shutOff(frame, hello);
  const fov = hello.rules.hfov_deg ?? 103;
  const me = { ...frame.players[slot], yaw: play.view().yaw };
  const list = blindShown > 0 ? [] : marksOf(frame, hello.slots.map((s) => s.name), slot, {
    eye: eye.toArray(), dir: vec3.toArray(), team: (i) => hello.slots[i].team, seen: (i) => sees(hello.map, hello.body, fov, me, frame.players[i], clouds, null, shut),
  });
  marks.update(list, (i) => labelAt(frame.players[i]));
  const foes = frame.players.map((_, i) => i).filter((i) => hello.slots[i].team !== hello.slots[slot].team);
  const mine = agents ? [...thingsOf(frame, agents, "flashed"), ...thingsOf(frame, agents, "curveball"), ...thingsOf(frame, agents, "paranoia")].filter((t) => t.owner === slot).length : 0;
  marks.flashed(caught?.note(frame, foes, mine, hello.tick_rate) ?? 0, now);
}

/** Screen position just above a player's head, or null when off screen. */
function labelAt(p) {
  const top = p.alive ? bodySizes(hello.body, p.crouch).height + 0.35 : 0.6;
  labelPoint.set(p.pos[0], p.pos[1] + top, p.pos[2]).project(rig.camera);
  if (labelPoint.z < -1 || labelPoint.z > 1 || Math.abs(labelPoint.x) > 1 || Math.abs(labelPoint.y) > 1) return null;
  return { x: ((labelPoint.x + 1) / 2) * width, y: ((1 - labelPoint.y) / 2) * height };
}

let last = performance.now() / 1000;
let fps = 0;
let fpsFrames = 0;
let fpsSince = last;
let replayDrawn = false; // the last picture was of a killer's replay
const missed = { events: [], sounds: [] };

function loop() {
  const now = performance.now() / 1000;
  world.easeResolution(now - last);
  const dt = Math.min(0.1, Math.max(0, now - last));
  last = now;
  fpsFrames++;
  if (now - fpsSince >= 0.5) {
    fps = Math.round(fpsFrames / (now - fpsSince));
    fpsFrames = 0;
    fpsSince = now;
  }

  const frame = timeline ? timeline.sample(now) : null;
  if (frame && killCount) for (const kill of killCount.note(frame)) { // before anything else: it is told with the shot itself
    killBanner.show(kill);
    audio?.kill(kill);
  }
  if (frame && killcam) {
    frame.events.unshift(...missed.events.splice(0));
    frame.sounds.unshift(...missed.sounds.splice(0));
    if (killcam.begin(timeline, frame)) for (const f of figures) f.reset(); // the dead stand again
  }
  const wasReplay = killcam?.active;
  const replay = killcam && frame ? killcam.frame(dt) : null;
  if (replay) {
    lastFrame = frame;
    missed.events.push(...frame.events); // what still arrived before the match stood still: shown after the replay
    draw(replay.frame, replay.dt, now, replay);
  } else if (frame) {
    if (wasReplay || replayDrawn) {
      for (const f of figures) f.reset();
      forgetEffects();
    }
    lastFrame = frame;
    if (frame.jumped) onJump(); // the tab was hidden: bodies lie settled, nothing old is replayed
    draw(frame, dt, now);
    replayBar.update(frame.tick, now);
  } else if (hello) {
    rig.update(dt, null, hello, width / height);
  }
  replayDrawn = replay !== null;
  if (!phaseView.render()) world.render(rig.camera, !weapons || !hello || droneEye ? null : agents ? agentHands : hands);

  if (!hello) hud.setStatus(`${feedName} · ${feedState === "closed" ? "reconnecting…" : "connecting…"}`);
  else hud.setStatus(`${feedName} · tick ${lastFrame ? lastFrame.tick : "–"} · ${fps} fps`);
}

world.renderer.setAnimationLoop(loop);

// Read-only state for tests and the console.
window.viewer = {
  get feed() { return feedName; },
  /** A match that runs in this page: the ticks it has run and what they cost, in ms. */
  get webStats() { return webGame ? connection.stats : null; },
  get tick() { return lastFrame ? lastFrame.tick : -1; },
  get debug() { return { on: debugOn, hitboxes: hitboxesOn, subject: debugSent, tick: debugMsg ? debugMsg.tick : null, believed: debugMsg ? debugMsg.believed : null, ghosts: ghosts ? ghosts.entries.map((e, slot) => (e.mesh.visible && ghosts.root.visible ? { slot, pos: e.mesh.position.toArray() } : null)).filter(Boolean) : [] }; },
  /** Test hook: the players of the frame on screen. */
  get players() { return lastFrame ? lastFrame.players : null; },
  get paused() { return timeline ? timeline.paused : false; },
  get phase() { return lastFrame ? lastFrame.phase : -1; },
  get camera() { return rig.mode; },
  get fps() { return fps; },
  get kills() { return killLog; },
  /** The keyboard overlay: wanted (on), what it shows (null, "full" or "compact"). */
  get keys() { return { on: keysShown(), shown: keysPanel.mode }; },
  /** The objective's HUD state on screen (objective.js objectiveHud), null in an elimination game. */
  get objective() { return objectiveState; },
  /** Whether the device is drawn, and where. */
  get device() { return { visible: world.device.root.visible, pos: world.device.root.position.toArray() }; },
  /**
   * The smoke and the flash on screen (null in a game without them): the clouds, rings, sparks, glares and marker drawn
   * (scene.js AbilityView), whether the camera is inside a cloud, the white-out's opacity, and the cloud's size.
   */
  get abilities() {
    return abilityView.ab ? { ...abilityView.state, whiteOut: blindShown, cloud: abilityView.cloudSize() } : null;
  },
  /** A game with the three weapons: the hands on screen (null: none) and what is in the air (bursts.js). */
  get hands() {
    if (!weapons || !hands.visible) return null;
    const m = hands.motion;
    return { slot: hands.slot, shown: m.shown, swing: m.swing, lowered: m.lowered, held: hands.held.visible ? hands.heldKind : null };
  },
  get bursts() { return weapons ? bursts.state : null; },
  /** A friends match: the replay of a death (running, begun so far), whether the match is asked to stand, its result. */
  get friends() {
    return friends ? { replay: killcam.active, replays: killcam.shown, holding, over: matchOver } : null;
  },
  /**
   * A characters game (null otherwise): the gadgets drawn (chars.js gadgetsToDraw as charsview.js draws them), and each
   * figure's faint and outline state.
   */
  get chars() {
    return charsOf(hello)
      ? {
        gadgets: charsView.state.gadgets,
        faint: figures.map((f) => Boolean(f.faint)),
        outlined: figures.map((f) => Boolean(f.outline?.visible)),
        hud: document.getElementById("charhud")?.hidden === false ? document.getElementById("charhud").textContent : null,
        preview: charsView.previewState, // task K6: the ghost drawn, or null
        note: document.querySelector("#charhud .cnote")?.hidden === false ? document.querySelector("#charhud .cnote").textContent : null,
      }
      : null;
  },
  /** The sandbox (null in any other game): the panel's keys, options and read-outs, the dummies' labels. */
  get sandbox() { return sandboxOf(hello) ? sandboxView.state : null; },
  /** Test hook: puts the free camera at a place (it takes effect in free mode). */
  setFree(pos, yaw, pitch) { rig.free = { ...rig.free, pos, yaw, pitch }; },
};

// Test hook for scripts: drives play mode without pointer lock.
if (play) {
  window.__arena = {
    ...window.__arena,
    play: {
      feedMouse: (dx, dy) => play.feedMouse(dx, dy),
      setHeld: (names) => play.setHeld(names),
      aim: () => play.view(),
      snap: () => latestSnap,
      get shots() { return ownShots; },
      get active() { return play.active; },
      get slot() { return play.slot; },
      watching: () => play.watching(),
      // The smoke and the flash: hold a place key, step the distance, let go (places), or cancel; as the keys do.
      pressPlace: (kind) => play.pressPlace(kind),
      releasePlace: (kind) => play.releasePlace(kind),
      wheelPlace: (deltaY) => play.wheelPlace(deltaY),
      cancelPlace: () => play.cancelPlace(),
      placing: () => play.placing(),
      // The three weapons: 1, 2, 3 (by the weapon's id) and the wheel.
      pressWeapon: (id) => play.pressWeapon(id),
      wheelWeapon: (deltaY) => play.wheelWeapon(deltaY),
      wantedWeapon: () => play.wantedWeapon(),
      // Looking down the sights, as the right button does.
      pressAim: (on) => play.pressAim(on),
      // An agent's keys (0 to 3) and the two buttons, as play.js takes them; what is in the hand.
      agent: play.agent,
      // The scoreboard, as its key shows it.
      board: (on) => {
        board?.show(on);
        tactical?.showBoard(on);
      },
      ability: () => play.ability,
      get sights() { return { up: sights.up, zoom: sights.zoom }; },
      /** Where the player aims; the picture may stand above it (viewkick.js). */
      view: () => play.view(),
      /** The camera of the picture on screen. */
      get eye() { return { pos: rig.camera.position.toArray(), fov: rig.camera.fov, aspect: rig.camera.aspect, pitch: Math.asin(rig.camera.getWorldDirection(vec3).y) }; },
      get smokeMap() { return play.smokeMap; },
      get phase() { return phaseView.state; },
      chooseOnMap: () => play.chooseOnMap(),
      get placesSent() { return play.placesSent; },
      /** A characters game: the played player's character (chars.js playerChars), else null. */
      get character() { return play.character; },
    },
  };
}

if (audio) window.__arena = { ...window.__arena, audio: audio.hook };
