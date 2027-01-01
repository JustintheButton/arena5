// The Tactical display's crosshair as the player sets it: colour, the four lines, the outline, the dot. Kept in the browser.
import { drawCode, readCode } from "./crosscode.js";

const KEY = "arena.crosshair";
export const COLOURS = { white: "#ffffff", green: "#4dff6a", cyan: "#4de8ff", yellow: "#fff04d", pink: "#ff6ad5", red: "#ff4d4d" };
export const LIMITS = { length: [0, 20], width: [1, 6], gap: [0, 20] };
export const DEFAULT = { colour: "white", length: 7, width: 2, gap: 4, outline: true, dot: true, opens: true, code: "" }; // code: a VALORANT crosshair code, which then stands in place of the rest

/** A kept crosshair made sound: whatever is missing or out of its limits is the default's. */
export function soundCrosshair(kept) {
  const out = { ...DEFAULT };
  if (!kept || typeof kept !== "object") return out;
  if (Object.hasOwn(COLOURS, kept.colour)) out.colour = kept.colour;
  for (const [name, [low, high]] of Object.entries(LIMITS)) if (Number.isInteger(kept[name]) && kept[name] >= low && kept[name] <= high) out[name] = kept[name];
  for (const name of ["outline", "dot", "opens"]) if (typeof kept[name] === "boolean") out[name] = kept[name];
  if (typeof kept.code === "string" && readCode(kept.code)) out.code = kept.code;
  return out;
}

export function loadCrosshair(storage) {
  try {
    return soundCrosshair(JSON.parse(storage.getItem(KEY) ?? "null"));
  } catch {
    return { ...DEFAULT };
  }
}

/** Its CSS variables (css/tactical.css #crosshair). */
export function crosshairVars(c) {
  return {
    "--ch-colour": COLOURS[c.colour], "--ch-length": `${c.length}px`, "--ch-width": `${c.width}px`,
    "--ch-size": `${2 * (c.length + c.gap) + c.width}px`, "--ch-outline": c.outline ? "0.6px" : "0px", "--ch-dot": c.dot ? "1" : "0",
  };
}

export function applyCrosshair(c, style = document.body.style) {
  for (const [name, value] of Object.entries(crosshairVars(c))) style.setProperty(name, value);
  const root = globalThis.document?.getElementById("crosshair");
  if (!root) return;
  let own = root.querySelector(".ch-code");
  if (!own && c.code) root.append(own = Object.assign(document.createElement("span"), { className: "ch-code" }));
  if (own) drawCode(own, c.code ? readCode(c.code) : null);
  root.classList.toggle("coded", Boolean(c.code));
}

/** Moves the lines `px` further out, by how far the shots stray, where the player wants to see that (`opens`). */
export function openCrosshair(px, element, storage) {
  const more = px > 0 && loadCrosshair(storage).opens ? Math.round(px * 2) / 2 : 0;
  if (element.dataset.more === String(more)) return;
  element.dataset.more = String(more);
  element.style.setProperty("--ch-more", `${more}px`);
}

/** The rows of the settings box. */
export function crosshairRows(storage) {
  const c = loadCrosshair(storage);
  applyCrosshair(c);
  const set = (name, value) => {
    c[name] = value;
    storage.setItem(KEY, JSON.stringify(c));
    applyCrosshair(c);
  };
  const make = (tag, props, ...inside) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...inside);
    return e;
  };
  const colours = make("span", { className: "ch-colours" }, ...Object.entries(COLOURS).map(([name, value]) => {
    const dot = make("input", { type: "radio", name: "ch-colour", value: name, checked: c.colour === name, title: name });
    dot.setAttribute("aria-label", name);
    dot.style.setProperty("--swatch", value);
    dot.addEventListener("change", () => set("colour", name));
    return dot;
  }));
  const slider = ([name, words]) => {
    const said = make("output", { value: String(c[name]) });
    const range = make("input", { type: "range", min: LIMITS[name][0], max: LIMITS[name][1], step: 1, value: c[name], className: "play-slider" });
    range.addEventListener("input", () => {
      set(name, Number(range.value));
      said.value = range.value;
    });
    return make("label", { className: "ch-row" }, words, range, said);
  };
  const tick = ([name, words]) => {
    const box = make("input", { type: "checkbox", checked: c[name] });
    box.addEventListener("change", () => set(name, box.checked));
    return make("label", { className: "ch-tick" }, box, words);
  };
  const own = make("fieldset", { className: "ch-own", disabled: c.code !== "" });
  const field = make("input", { type: "text", className: "ch-codefield", value: c.code, placeholder: "0;P;c;5;h;0;…", spellcheck: false, autocomplete: "off" });
  field.setAttribute("aria-label", "VALORANT crosshair code");
  const said = make("small", { className: "ch-said" });
  const say = () => {
    const text = field.value.trim(), good = text === "" || readCode(text) !== null;
    said.textContent = good ? "" : "That is not a crosshair code.";
    if (!good) return;
    own.disabled = text !== "";
    set("code", text);
  };
  field.addEventListener("input", say);
  for (const name of ["keydown", "keyup"]) field.addEventListener(name, (e) => { if (e.key !== "Escape") e.stopPropagation(); }); // typing moves nobody
  own.append(colours,
    ...[["length", "Length"], ["width", "Thickness"], ["gap", "Gap"]].map(slider),
    make("span", { className: "ch-ticks" }, ...[["outline", "Outline"], ["dot", "Centre dot"], ["opens", "Opens while firing"]].map(tick)));
  return make("div", { className: "ch-settings" }, make("b", {}, "Crosshair"), make("label", { className: "ch-row ch-coderow" }, "VALORANT code", field), said, own);
}
