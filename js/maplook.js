// Which of the map looks (ascentart.js LOOKS) this browser draws on a map that has them: picked on the start page, in
// the match's settings or with ?look=snow, and kept for the next match. Pure but for lookRow: the caller passes the storage.

/** The looks and their names on the page; the first is the default. */
export const MAP_LOOKS = [["painted", "Painted"], ["snow", "Snow"], ["white", "White"]];
const KEY = "arena.map.look";
const NAMES = MAP_LOOKS.map(([id]) => id);

export function lookOf(search, storage) {
  const asked = new URLSearchParams(search).get("look");
  if (NAMES.includes(asked)) {
    keepLook(storage, asked);
    return asked;
  }
  const kept = storage.getItem(KEY);
  return NAMES.includes(kept) ? kept : NAMES[0];
}

export function keepLook(storage, look) {
  storage.setItem(KEY, look);
}

/** The looks as a row of choices; change(look) is called with the one picked. */
export function lookRow(chosen, change, className = "") {
  const row = document.createElement("fieldset");
  row.className = className;
  const legend = document.createElement("legend");
  legend.textContent = "Map look";
  row.append(legend);
  for (const [id, text] of MAP_LOOKS) {
    const label = document.createElement("label");
    const dot = Object.assign(document.createElement("input"), { type: "radio", name: "maplook", value: id, checked: id === chosen });
    dot.addEventListener("change", () => change(id));
    label.append(dot, Object.assign(document.createElement("span"), { textContent: text }));
    row.append(label);
  }
  return row;
}
