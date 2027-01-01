// VALORANT's crosshair codes ("0;P;c;5;h;0;0l;4;0o;2;0a;1;0f;0;1b;0"): reads one into what the page can draw, and draws it. A code is a
// list of keys and values; what it leaves out is the usual. Sections: P the crosshair, A down the sights, S a sniper's dot; only P is used here.
const COLOURS = ["#ffffff", "#00ff00", "#7fff00", "#dfff00", "#ffff00", "#00ffff", "#ff00ff", "#ff0000"];
const LONGEST = 1500; // characters: more is no code

/** key: [the name here, the usual, least, most]. A switch has only the usual, true or false. */
const GENERAL = { c: ["colour", 0, 0, 8], h: ["outline", true], t: ["outlineWidth", 1, 1, 6], o: ["outlineOpacity", 0.5, 0, 1], d: ["dot", false], z: ["dotSize", 2, 1, 6], a: ["dotOpacity", 1, 0, 1], b: ["own", false] };
const lines = (on, length, offset, opacity, moves) => ({
  b: ["show", on], t: ["width", 2, 0, 10], l: ["length", length, 0, 20], v: ["tall", null, 0, 20], g: ["apart", false], o: ["offset", offset, 0, 40], a: ["opacity", opacity, 0, 1],
  m: ["moves", moves], f: ["fires", true], s: ["moveScale", 1, 0, 3], e: ["fireScale", 1, 0, 3],
});
const INNER = lines(true, 6, 3, 0.8, false), OUTER = lines(true, 2, 10, 0.35, true);
const usual = (table) => Object.fromEntries(Object.values(table).map(([name, value]) => [name, value]));

function take(table, into, key, text) {
  const rule = table[key];
  if (!rule) return;
  const [name, standard, least, most] = rule, v = Number(text);
  if (text === "" || !Number.isFinite(v)) return;
  if (typeof standard === "boolean") into[name] = v !== 0;
  else if (v >= least && v <= most) into[name] = v;
}

/** The crosshair a code stands for, or null for what is no code. */
export function readCode(code) {
  if (typeof code !== "string" || code.length > LONGEST) return null;
  const parts = code.trim().split(";").map((s) => s.trim());
  if (parts[0] !== "0") return null;
  const out = { ...usual(GENERAL), hex: null, inner: usual(INNER), outer: usual(OUTER) };
  let section = "", known = parts.length === 1;
  for (let i = 1; i < parts.length; ) {
    if (/^[PAS]$/.test(parts[i])) { section = parts[i++]; known = true; continue; }
    const key = parts[i], text = parts[i + 1] ?? "";
    i += 2;
    if (section !== "P") continue;
    if (key === "u") { if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text)) out.hex = `#${text.slice(0, 6).toLowerCase()}`; }
    else if (key[0] === "0" && key.length === 2) take(INNER, out.inner, key[1], text);
    else if (key[0] === "1" && key.length === 2) take(OUTER, out.outer, key[1], text);
    else take(GENERAL, out, key, text);
  }
  return known ? out : null;
}

export const colourOf = (c) => ((c.own || c.colour === 8) && c.hex ? c.hex : COLOURS[Math.min(7, c.colour)]);

/** Its strokes as boxes round the middle: [{x, y, w, h (px), opacity, out: [x, y] the way it opens, fires, moves}]. */
export function strokesOf(c) {
  const out = [];
  if (c.dot) out.push({ x: -Math.ceil(c.dotSize / 2), y: -Math.ceil(c.dotSize / 2), w: c.dotSize, h: c.dotSize, opacity: c.dotOpacity, out: [0, 0], fires: 0, moves: 0 });
  for (const l of [c.inner, c.outer]) {
    if (!l.show || l.width <= 0 || l.opacity <= 0) continue;
    // A line of an odd width has no middle pixel: the one left over goes up and to the left. The offset counts from the very middle.
    const tall = l.apart && l.tall !== null ? l.tall : l.length, odd = l.width % 2, side = Math.floor(-l.width / 2), both = { opacity: l.opacity, fires: l.fires ? l.fireScale : 0, moves: l.moves ? l.moveScale : 0 };
    if (l.length > 0) for (const s of [-1, 1]) out.push({ x: s < 0 ? -l.offset - odd - l.length : l.offset, y: side, w: l.length, h: l.width, out: [s, 0], ...both });
    if (tall > 0) for (const s of [-1, 1]) out.push({ x: side, y: s < 0 ? -l.offset - odd - tall : l.offset, w: l.width, h: tall, out: [0, s], ...both });
  }
  return out;
}

/** Draws it into `root` (empty it with null). The lines open by --ch-more, as the page's own do. */
export function drawCode(root, c) {
  root.replaceChildren();
  if (!c) return;
  const colour = colourOf(c), edge = c.outline && c.outlineOpacity > 0 ? `0 0 0 ${c.outlineWidth}px rgb(0 0 0 / ${c.outlineOpacity})` : "none";
  for (const s of strokesOf(c)) {
    const e = document.createElement("b");
    Object.assign(e.style, { left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px`, background: colour, boxShadow: edge, opacity: String(s.opacity) });
    if (s.fires > 0) e.style.transform = `translate(calc(var(--ch-more, 0px) * ${s.out[0] * s.fires}), calc(var(--ch-more, 0px) * ${s.out[1] * s.fires}))`;
    root.append(e);
  }
}
