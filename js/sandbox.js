// The sandbox (a hello with `sandbox`; `python -m arena.server --sandbox`): the keys, the panel's options and the read-outs.
// Pure: no DOM, no three.js. The one table of the sandbox's keys is SANDBOX_KEYS; the panel lists it and the key handler
// reads it, so they cannot differ.
//
// The hello's `sandbox`: {options: {auto_refill, no_damage, respawn, shoot_back}, max_dummies: {"0": teammates, "1": enemies}}.
// Every snap's `sandbox`: {options, dummies: [{slot, team, alive, crouch, slow, outline, blind, respawn}], last_damage:
//   {seq, amount, target, zone, killed} | null, notice: {seq, text} | null, full: [charges A, charges B]}.

/** Every sandbox key: {code, shift, label, text, msg}. `shift` true needs Shift held, false needs it not. */
export const SANDBOX_KEYS = [
  { code: "KeyN", shift: false, label: "N", text: "Place an enemy dummy where you look", msg: { t: "sandbox", op: "place", team: 1 } },
  { code: "KeyN", shift: true, label: "Shift+N", text: "Place a teammate dummy", msg: { t: "sandbox", op: "place", team: 0 } },
  { code: "KeyM", shift: false, label: "M", text: "Remove the dummy nearest the crosshair", msg: { t: "sandbox", op: "remove" } },
  { code: "KeyM", shift: true, label: "Shift+M", text: "Remove all dummies", msg: { t: "sandbox", op: "remove_all" } },
  { code: "KeyJ", shift: false, label: "J", text: "Dummy under the crosshair: stand / crouch", msg: { t: "sandbox", op: "stance" } },
  { code: "KeyL", shift: false, label: "L", text: "Hurt the dummy under the crosshair to half health", msg: { t: "sandbox", op: "hurt" } },
  { code: "KeyL", shift: true, label: "Shift+L", text: "Hurt yourself to half health", msg: { t: "sandbox", op: "hurt_me" } },
  { code: "KeyT", shift: false, label: "T", text: "Refill charges, cooldowns, health", msg: { t: "sandbox", op: "refill" } },
  { code: "KeyG", shift: false, label: "G", text: "Teleport to the floor under the crosshair", msg: { t: "sandbox", op: "teleport" } },
  { code: "KeyH", shift: false, label: "H", text: "Back to the spawn point", msg: { t: "sandbox", op: "home" } },
  { code: "KeyP", shift: false, label: "P", text: "Reset everything", msg: { t: "sandbox", op: "reset" } },
];

/** The panel's options, in order: {name, key (a KeyboardEvent.code), label, text}. Click a box, or press the key. */
export const SANDBOX_OPTIONS = [
  { name: "auto_refill", code: "KeyZ", label: "Z", text: "Auto-refill (a charge back 1 s after use)" },
  { name: "no_damage", code: "KeyX", label: "X", text: "No damage to me" },
  { name: "respawn", code: "KeyV", label: "V", text: "Dummies come back 2 s after dying" },
  { name: "shoot_back", code: "KeyU", label: "U", text: "Dummies shoot back" },
];

/** The sandbox keys that clash with the viewer's own (G debug, H hitboxes, M mute) and so take their keys over. */
export const TAKEN_OVER = ["KeyG", "KeyH", "KeyM"];

/** The hello's `sandbox`, or null (not a sandbox game). */
export function sandboxOf(hello) {
  return hello && hello.sandbox && typeof hello.sandbox === "object" ? hello.sandbox : null;
}

/** The message a key press sends, or null: {t: "sandbox", ...}. `options` (the snap's) gives an option key its new value. */
export function sandboxMessage(code, shiftKey, options = {}) {
  const key = SANDBOX_KEYS.find((k) => k.code === code && k.shift === Boolean(shiftKey));
  if (key) return { ...key.msg };
  if (shiftKey) return null;
  const opt = SANDBOX_OPTIONS.find((o) => o.code === code);
  return opt ? { t: "sandbox", op: "option", name: opt.name, value: !options[opt.name] } : null;
}

const ZONE_TEXT = { head: "head", body: "body", legs: "legs" };

/** The HUD line for the last damage the person dealt: "Last hit: 34.5 to Enemy dummy (body)", or null. */
export function damageLine(last, names) {
  if (!last) return null;
  const who = names?.[last.target] ?? `slot ${last.target}`;
  const amount = Number.isInteger(last.amount) ? String(last.amount) : last.amount.toFixed(1);
  return `Last hit: ${amount} to ${who} (${ZONE_TEXT[last.zone] ?? last.zone})${last.killed ? ", killed" : ""}`;
}

/** The label of a dummy over its head: its name and health, and a chip for each status with the seconds left. */
export function dummyLabel(row, player, names) {
  if (!row || !player) return null;
  const chips = [];
  if (row.alive) {
    if (row.outline > 0) chips.push(`Outlined ${row.outline.toFixed(1)}s`);
    if (row.slow > 0) chips.push(`Slowed ${row.slow.toFixed(1)}s`);
    if (row.blind > 0) chips.push(`Blind ${row.blind.toFixed(1)}s`);
  }
  const hp = Math.max(0, Math.round(player.health));
  const armor = Math.max(0, Math.round(player.armor));
  const head = row.alive
    ? `${names?.[row.slot] ?? "Dummy"}  ${hp} hp${armor > 0 ? ` +${armor}` : ""}${row.crouch ? "  (crouching)" : ""}`
    : `${names?.[row.slot] ?? "Dummy"}  down${row.respawn !== null && row.respawn !== undefined ? ` (back in ${row.respawn.toFixed(1)}s)` : ""}`;
  return { team: row.team, alive: row.alive, head, chips };
}

/** How long (seconds) the notice line shows after it appears. */
export const NOTICE_SECONDS = 2.5;

/** The panel lines for a snap's sandbox (for tests and the panel): {options, damage, notice (text or null)}. */
export function readout(sb, names) {
  if (!sb) return null;
  return { options: sb.options, damage: damageLine(sb.last_damage, names), notice: sb.notice ? sb.notice.text : null };
}
