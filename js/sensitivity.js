// The mouse's sensitivity, as the page keeps it (degrees of turn for one count of the mouse) and as a player knows it from
// Valorant: that game turns 0.07 degrees a count times the player's number. The page asks the browser for the raw counts
// (play.js, unadjustedMovement), so the same number on the same mouse is the same turn. What is kept in the browser stays in
// degrees, under the key it always had: a setting made before is read as it was.
const KEY = "arena.play.sensitivity";
const SIGHTS_KEY = "arena.play.sensitivity.sights";
export const DEGREES = 0.07; // a count, at the number 1
export const NUMBER = { min: 0.01, max: 10 };
export const SIGHTS = { min: 0.1, max: 5, usual: 1 };
export const USUAL_DEGREES = 0.05;

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

export const numberOf = (degrees) => degrees / DEGREES;
export const degreesOf = (number) => clamp(number, NUMBER.min, NUMBER.max) * DEGREES;

/** A number to show: three places, without the noughts at the end. */
export const shown = (n) => String(Number(n.toFixed(3)));

/** What was typed as a number inside the limits, or null while it is none (an empty field, a lone point). */
export function typed(text, { min, max } = NUMBER) {
  const v = Number(String(text).trim().replace(",", ".") || NaN);
  return Number.isFinite(v) && v >= min && v <= max ? v : null;
}

/** Degrees a count, as kept in this browser. */
export function loadDegrees(storage) {
  const v = parseFloat(storage.getItem(KEY));
  return Number.isFinite(v) ? clamp(v, NUMBER.min * DEGREES, NUMBER.max * DEGREES) : USUAL_DEGREES;
}

export function keepDegrees(storage, degrees) {
  storage.setItem(KEY, String(degrees));
}

/** The share of the usual turn while looking down the sights, on top of the zoom's own: 1 feels the same on the screen. */
export function loadSights(storage) {
  return typed(storage.getItem(SIGHTS_KEY) ?? "", SIGHTS) ?? SIGHTS.usual;
}

export function keepSights(storage, share) {
  storage.setItem(SIGHTS_KEY, String(share));
}

/** A field to type a number in. value: the number to show; onNumber(v): called for every sound number typed. */
export function numberField(limits, value, onNumber) {
  const field = Object.assign(document.createElement("input"), { type: "text", inputMode: "decimal", autocomplete: "off", spellcheck: false, className: "sens-number", value: shown(value) });
  let last = field.value;
  field.addEventListener("input", () => {
    const v = typed(field.value, limits);
    field.classList.toggle("wrong", v === null);
    if (v === null) return;
    last = field.value;
    onNumber(v);
  });
  field.addEventListener("blur", () => { // what is no number goes back to the last one
    if (!field.classList.contains("wrong")) return;
    field.value = last;
    field.classList.remove("wrong");
  });
  field.addEventListener("keydown", (e) => {
    if (e.code !== "Escape") e.stopPropagation(); // a letter typed here is no key of the game
    if (e.code === "Enter") field.blur();
  });
  return field;
}
