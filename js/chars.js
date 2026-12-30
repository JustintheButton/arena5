// Characters (a game whose hello has `chars`): what the snapshot says about each player's character and the gadgets in
// play, and how to show it. Pure: no DOM, no three.js. The viewer draws from the snapshot only; it does not mirror the
// simulation (the one piece of geometry here, a wall piece's box, is the core's gadget_box: across the placer's view).
//
// The hello's `chars`: {names, abilities, gadgets, status_bits, place: {A, B}, sizes?}. Every snap's `chars`:
//   players: per slot [character, charges_A, charges_B, cooldown_A_s, cooldown_B_s, status_bits, refusal, its age in core ticks]
//            (task K6: the last refused press of A or B, 0 none: 1 no room, 2 pool full, 3 no charges, 4 not ready)
//   gadgets: each live gadget [type, team, owner, x, y, z, yaw, hp, state]
//   pending (task K6, optional): [[slot, character], ...] a person's character for the next round
//   preview (task K6, optional): [[slot, ability 0/1, dist, placed 1/0, refusal, aimed 1/0, x, y, z, yaw], ...] where
//            a press would land and whether it would be taken (the core's own rule, computed by the server)

/** The status effects, in the order the HUD lists them, with the words shown. */
export const STATUS_ORDER = ["phased", "pullout", "lifesteal", "slowed", "outlined"];
export const STATUS_TEXT = {
  phased: "Phased", pullout: "Pull-out", lifesteal: "Lifesteal", slowed: "Slowed", outlined: "Outlined",
};
/** The status bits when a hello has none (core kit.h). */
export const DEFAULT_STATUS_BITS = { phased: 1, pullout: 2, lifesteal: 4, slowed: 8, outlined: 16 };

/** The abilities that are placed at a distance (the wheel sets it): the others act the moment their key goes down. */
export const PLACED_ABILITIES = ["heal_area", "smokes3", "patch", "wall_piece"];

/** The sizes of the gadgets and their hit points, when a hello gives none (the config defaults, data/variants). */
export const DEFAULT_SIZES = {
  heal_area_radius: 3, patch_radius: 2, wall_piece_width: 3, wall_piece_thickness: 0.4, wall_piece_height: 2.5,
  wall_piece_hp: 150, patch_hp: 20, recall_marker_hp: 20, scan_orb_hp: 20,
};

/** How each gadget type is drawn, by the hello's name for it: a ball, a ground disc, a marker or a box. */
export const GADGET_SHAPES = {
  marker: "marker", arc_flash: "ball", scan_orb: "ball", heal_area: "disc", slow_orb: "ball", patch: "disc",
  wall_piece: "box",
};
/** A ball's radius in metres. */
export const BALL_RADIUS = { arc_flash: 0.16, scan_orb: 0.2, slow_orb: 0.18 };
/** The tint of each gadget type apart from its team colour (0xRRGGBB). */
export const GADGET_TINT = {
  marker: 0xffffff, arc_flash: 0xfff2a8, scan_orb: 0x7fe3ff, heal_area: 0x58e07a, slow_orb: 0xb48cff, patch: 0xffffff,
  wall_piece: 0xc9ccd4,
};

/** The hello's `chars`, or null (not a characters game). */
export function charsOf(hello) {
  if (hello?.agents && !hello.sandbox) return null; // the five agents have a page of their own (js/agents.js)
  return hello && hello.chars && typeof hello.chars === "object" ? hello.chars : null;
}

/** The sizes to draw with: the hello's, over the defaults. */
export function sizesOf(chars) {
  return { ...DEFAULT_SIZES, ...(chars?.sizes ?? {}) };
}

/** "scan_orb" as it is shown: "Scan orb". */
export function abilityText(name) {
  const s = String(name).replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The status names set in `bits` (a number), in STATUS_ORDER. */
export function statusList(bits, chars = null) {
  const table = chars?.status_bits ?? DEFAULT_STATUS_BITS;
  return STATUS_ORDER.filter((name) => (table[name] ?? 0) > 0 && (bits & table[name]) !== 0);
}

/**
 * A player's character in a frame: {slot, character, name, abilities: [nameA, nameB] ([] for classic], charges: [a, b],
 * cooldown: [a, b] (seconds), bits, status: [names], placed: [boolA, boolB]}, or null when the frame has none.
 */
export function playerChars(frame, chars, slot) {
  const row = frame?.chars?.players?.[slot];
  if (!row || !chars) return null;
  const character = row[0];
  const abilities = chars.abilities?.[character] ?? [];
  return {
    slot,
    character,
    name: chars.names?.[character] ?? `character ${character}`,
    abilities: [...abilities],
    charges: [row[1], row[2]],
    cooldown: [row[3], row[4]],
    bits: row[5],
    status: statusList(row[5], chars),
    placed: abilities.map((a) => PLACED_ABILITIES.includes(a)),
    refusal: row.length > 7 ? row[6] : 0,
    refusalAge: row.length > 7 ? row[7] : 0, // core ticks since (the snap's own tick also counts the pauses)
  };
}

/** Task K6: the words for a refused press, by the snap's refusal code. */
export const REFUSAL_TEXT = { 1: "No room here", 2: "No room here", 3: "No charges", 4: "Not ready" };
/** How long (seconds) the HUD shows a refusal after it happened. */
export const REFUSAL_SECONDS = 1.0;

/**
 * Task K6: the HUD line for a refused press of the played player's, or null: its words while the refusal is at most
 * REFUSAL_SECONDS old, at `tickRate` ticks a second. The age is the snap's own, in the core's ticks (the snap's tick
 * is not the core's after a round's pause).
 */
export function refusalLine(info, tickRate) {
  if (!info || !info.refusal || !REFUSAL_TEXT[info.refusal]) return null;
  const age = info.refusalAge;
  if (!(age >= 0 && age <= REFUSAL_SECONDS * tickRate)) return null;
  return REFUSAL_TEXT[info.refusal];
}

/** Task K6: the character a person chose for the next round (its id), or null. */
export function pendingOf(frame, slot) {
  const rows = frame?.chars?.pending;
  if (!Array.isArray(rows)) return null;
  const row = rows.find((r) => r[0] === slot);
  return row ? row[1] : null;
}

/** Task K6: the HUD line for a pending character: "Scout from next round", or null. */
export function pendingLine(frame, chars, slot) {
  const id = pendingOf(frame, slot);
  if (id === null || !chars) return null;
  const name = chars.names?.[id] ?? `character ${id}`;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} from next round`;
}

/**
 * Task K6: the ghost to draw where a held placed ability would land, from the snap's preview (the server's, from the
 * core's own rule), or null: {shape: "box" | "disc", ok, pos, yaw, box?, radius?, type}. kind is "A" or "B", dist the
 * distance aimed. smokeRadius: the smoke's radius (the hello's abilities, else 2.5).
 */
export function previewGhost(frame, chars, slot, kind, dist, smokeRadius = 2.5) {
  const rows = frame?.chars?.preview;
  const info = playerChars(frame, chars, slot);
  if (!Array.isArray(rows) || !info || (kind !== "A" && kind !== "B")) return null;
  const index = kind === "A" ? 0 : 1;
  const type = info.abilities[index];
  if (!PLACED_ABILITIES.includes(type)) return null;
  const row = rows.find((r) => r[0] === slot && r[1] === index && Math.abs(r[2] - dist) < 1e-3);
  if (!row || !row[5]) return null;
  const sizes = sizesOf(chars);
  const g = { type, ok: row[3] === 1, refusal: row[4], pos: [row[6], row[7], row[8]], yaw: row[9] };
  if (type === "wall_piece") return { ...g, shape: "box", box: wallBox(g, sizes) };
  const radius = type === "heal_area" ? sizes.heal_area_radius : type === "patch" ? sizes.patch_radius : smokeRadius;
  return { ...g, shape: "disc", radius };
}

/** Whether a player of a characters game has a character (not classic): then the ability keys are his A and B. */
export function hasCharacter(info) {
  return info !== null && info !== undefined && info.character > 0;
}

/** Whether a player's status has `name` set. */
export function hasStatus(info, name) {
  return Boolean(info && info.status.includes(name));
}

/**
 * Whether a player is drawn with an outline through walls for the person watching: outlined, alive, and an enemy of
 * `viewerTeam` (play mode), or anyone when `viewerTeam` is null (spectating shows everything).
 */
export function outlineShown(info, team, alive, viewerTeam) {
  return Boolean(alive && hasStatus(info, "outlined") && (viewerTeam === null || team !== viewerTeam));
}

/** A wall piece's box from its gadget: its centre on the floor, and the sizes along x, y and z (core gadget_box). */
export function wallBox(g, sizes = DEFAULT_SIZES) {
  const spansX = Math.abs(Math.cos(g.yaw)) >= Math.abs(Math.sin(g.yaw));
  const w = sizes.wall_piece_width;
  const t = sizes.wall_piece_thickness;
  return { center: [g.pos[0], g.pos[1], g.pos[2]], size: spansX ? [w, sizes.wall_piece_height, t] : [t, sizes.wall_piece_height, w] };
}

/** The hit points a gadget starts with, by type name (for how worn it looks), or 0 when it has none. */
export function fullHp(type, sizes = DEFAULT_SIZES) {
  return type === "wall_piece" ? sizes.wall_piece_hp : type === "patch" ? sizes.patch_hp
    : type === "marker" ? sizes.recall_marker_hp : type === "scan_orb" ? sizes.scan_orb_hp : 0;
}

/**
 * The gadgets of a frame to draw: {index, type (name), shape, team, owner, pos, yaw, hp, state, radius?, box?, health}.
 * `health` is hp over its full hit points, 0 to 1 (1 for a type without hit points). Unknown types are left out.
 */
export function gadgetsToDraw(frame, chars) {
  const rows = frame?.chars?.gadgets;
  if (!rows || !chars) return [];
  const sizes = sizesOf(chars);
  const out = [];
  rows.forEach((r, index) => {
    const type = chars.gadgets?.[r[0]];
    const shape = GADGET_SHAPES[type];
    if (!shape) return;
    const g = { index, type, shape, team: r[1], owner: r[2], pos: [r[3], r[4], r[5]], yaw: r[6], hp: r[7], state: r[8], health: 1 };
    const full = fullHp(type, sizes);
    if (full > 0) g.health = Math.max(0, Math.min(1, g.hp / full));
    if (shape === "ball") g.radius = BALL_RADIUS[type];
    if (type === "heal_area") g.radius = sizes.heal_area_radius;
    if (type === "patch") g.radius = sizes.patch_radius;
    if (type === "wall_piece") g.box = wallBox(g, sizes);
    out.push(g);
  });
  return out;
}

/** A wall piece's shade for its health: a factor 1 (whole) down to 0.35 (nearly gone) on its colour. */
export function wearShade(health) {
  const h = Math.max(0, Math.min(1, Number.isFinite(health) ? health : 1));
  return 0.35 + 0.65 * h;
}
