// The five agents of a game whose hello has `agents` (python/arena/server/protocol.py agents_hello; core agents.h): Jett,
// Sova, Omen, Sage and Phoenix. What a snap's rows say, and what each ability is called and does, in a line. Pure: no DOM.

export const KEYS = ["C", "Q", "E", "X"]; // an ability's index, 0 to 3, and Valorant's own key for it
/** By agent, then C Q E X: the icon and event name, the name, what it does and how it is used. */
export const ABILITIES = [
  [["cloudburst", "Cloudburst", "Throws a cloud that blocks sight for a moment. Hold the key to steer it."],
    ["updraft", "Updraft", "Lifts you four and a half metres. Hold jump to fall slowly."],
    ["tailwind", "Tailwind", "Press once to be ready, again to dash the way you walk. Two kills give it back."],
    ["blade_storm", "Blade Storm", "Five knives. Click throws one, right click all of them. A kill gives them back."]],
  [["owl_drone", "Owl Drone", "Click to send it and fly it. Click again to mark an enemy, press the key to leave it."],
    ["shock_bolt", "Shock Bolt", "Hold click to draw the bow, let go to shoot. Right click: how often it bounces."],
    ["recon_bolt", "Recon Bolt", "Shot like the other one. Where it lands it shows every enemy it can see, twice."],
    ["hunters_fury", "Hunter's Fury", "Three shots along your view that pass every wall."]],
  [["shrouded_step", "Shrouded Step", "Look where you want to stand, up to 15 metres away, and click."],
    ["paranoia", "Paranoia", "A wave that passes walls. Who it touches sees no farther than a few steps."],
    ["dark_cover", "Dark Cover", "Hold click to move the marker away, right click to bring it back, the key again to send the smoke."],
    ["from_the_shadows", "From the Shadows", "Opens the map. Click where you want to be."]],
  [["barrier_orb", "Barrier Orb", "Click raises a wall of ice. Its key turns it by a quarter, holding right click turns it freely."],
    ["slow_orb", "Slow Orb", "Ground that halves the speed of whoever walks on it."],
    ["healing_orb", "Healing Orb", "Click heals the team-mate you look at, right click heals you."],
    ["resurrection", "Resurrection", "Look at a team-mate who is out and click: they stand up again."]],
  [["blaze", "Blaze", "A wall of fire. Keep holding click to bend it."],
    ["hot_hands", "Hot Hands", "Click throws the fire, right click lobs it. Your own fire heals you."],
    ["curveball", "Curveball", "Blinds round a corner. Click curves left, right click right."],
    ["run_it_back", "Run it Back", "For ten seconds, dying brings you back here whole."]],
];
export const AGENT_NAMES = ["Jett", "Sova", "Omen", "Sage", "Phoenix"];
export const AGENT_LINES = ["Fast: up, away and back again", "Finds them before you do", "Blocks sight and moves unseen", "Slows them, heals and brings back", "Goes in first, burns and blinds"];
/** Each one's own colour, for what their abilities look like. */
export const AGENT_COLORS = ["#a9d6e8", "#5aa2e6", "#8b7fd6", "#5fd3b4", "#f0893a"];

/** The charges each one has when a round begins (core agents.cpp HANDS), C Q E; X goes by points. */
export const CHARGES = [[2, 1, 1], [1, 2, 1], [2, 1, 2], [1, 2, 1], [1, 1, 2]];
/** Two kills give Jett her Tailwind and Phoenix a Curveball back; the others' come back with time, or not. */
export const KILLS_BACK = 2;
export const backByKills = (agent, index) => index === 2 && (agent === 0 || agent === 4);

const FIRST_WEAPON = 3; // an event's `weapon`: 0 to 2 the guns and the knife, then 4 an agent (core WEAPON_AGENT)

/** The hello's agents, or null in any other game. */
export function agentsOf(hello) {
  return hello?.agents && Array.isArray(hello.agents.names) ? hello.agents : null;
}

/** The ability an event's weapon id names, {agent, index, icon, name}, or null for a gun. */
export function abilityOf(weapon) {
  const k = (weapon ?? 0) - FIRST_WEAPON;
  const row = k >= 0 ? ABILITIES[Math.floor(k / 4)]?.[k % 4] : null;
  return row ? { agent: Math.floor(k / 4), index: k % 4, icon: row[0], name: row[1] } : null;
}

/** A player's row of a snap's `agents` (agents.h write_agent_slots) by name, or null when that player has no agent. */
export function agentRow(frame, slot) {
  const r = slot === null || slot === undefined ? null : frame?.agents?.players?.[slot];
  if (!r || r[0] < 0) return null;
  const bits = r[18];
  return {
    agent: r[0], charges: [r[1], r[2], r[3]], points: r[4], cost: r[5], back: r[6], kills: r[7],
    held: r[8] - 1, // 0 to 3: what is in the hand; -1: nothing, the gun is
    ready: r[9], using: r[10] - 1, windup: r[11], mode: r[12], modeLeft: r[13], shots: r[14], near: r[15], slow: r[16], armed: r[17],
    dashing: Boolean(bits & 1), outlined: Boolean(bits & 2), safe: Boolean(bits & 4), steering: Boolean(bits & 8), winding: Boolean(bits & 16),
    dashReady: Boolean(bits & 32), reviving: Boolean(bits & 64), lock: r[19], healing: r[20], dart: r[21], refused: r[22], refusedAge: r[23],
  };
}

/** What touches a player whoever they play: how long they see badly or walk slowly, and whether the enemy sees them through walls. */
export function touched(frame, slot) {
  const r = slot === null || slot === undefined ? null : frame?.agents?.players?.[slot];
  return { near: r?.[15] ?? 0, slow: r?.[16] ?? 0, outlined: Boolean((r?.[18] ?? 0) & 2), healing: r?.[20] ?? 0 };
}

/** The things of one kind (hello.agents.things names the types), as objects. */
export function thingsOf(frame, agents, name) {
  const type = Number(Object.keys(agents?.things ?? {}).find((k) => agents.things[k] === name) ?? -1);
  return (frame?.agents?.things ?? []).filter((t) => t[0] === type).map((t) => ({
    team: t[1], owner: t[2], pos: [t[3], t[4], t[5]], yaw: t[6], hp: t[7], state: t[8], radius: t[9], left: t[10], age: t[11], pitch: t[12],
  }));
}

/** The drone a player is flying, or null. */
export function droneOf(frame, agents, slot) {
  return thingsOf(frame, agents, "drone").find((t) => t.owner === slot) ?? null;
}

const REFUSED = { 1: "Not there", 2: "Too much at once", 3: "None left", 4: "Not ready" }; // the core's KitRefusal
const REFUSED_SHOWN = 1; // seconds

/** Why the last press did nothing, for a second after it, or null. */
export function refusedText(row) {
  if (!row || !row.refused || !(row.refusedAge < REFUSED_SHOWN)) return null;
  if (AGENT_NAMES[row.agent] === "Sage" && row.held >= 2 && REFUSED[row.refused] === "Not there") return row.held === 2 ? "Nobody to heal" : "Nobody to bring back";
  return REFUSED[row.refused] ?? null;
}

/** What is wrong with a snap's `agents`, [] when it is sound: rows of the right length and all numbers. */
export function checkAgents(agents, players) {
  const rows = (list, length, name) => (!Array.isArray(list) ? [`agents.${name} must be a list`]
    : list.flatMap((r, i) => (Array.isArray(r) && r.length === length && r.every(Number.isFinite) ? [] : [`agents.${name}[${i}] must be ${length} numbers`])));
  if (!agents || typeof agents !== "object") return ["agents: missing (the game has agents)"];
  return [
    ...(agents.players?.length === players ? [] : [`agents.players must have ${players} rows`]),
    ...rows(agents.players, 24, "players"), ...rows(agents.things, 13, "things"), ...(agents.aim === undefined ? [] : rows(agents.aim, 8, "aim")),
  ];
}
