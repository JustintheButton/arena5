// The few things of Ascent that are no boxes to the eye: the moped at the shop beside A Main's door and the barrels on the
// crate there. For the engine each is a box of the map (ascentlook.js: v and k); here it is a model of our own that fills it.
import * as THREE from "../vendor/three.module.js";
import { Pieces } from "./weaponmodels.js";

const PROPS = "vk";
const [PAINT, CREAM, DARK, RUBBER, CHROME, SEAT, LAMP] = [0xb4573f, 0xe0d2b4, 0x3a3a40, 0x26262a, 0xa9adb3, 0x4a5a78, 0xf4e7bd];
const [STAVE, STAVE_DARK, HOOP] = [0xa9764a, 0x8d5f3a, 0x55525a];

/** A map without the boxes that have a model: {map, kinds}, for whoever draws the others by their faces. */
export function withoutProps(map, kinds) {
  if (![...kinds].some((k) => PROPS.includes(k))) return { map, kinds };
  const keep = map.boxes.map((_, i) => !PROPS.includes(kinds[i]));
  const props = map.boxes.filter((_, i) => !keep[i]);
  const flight = map.flight?.filter((f) => !props.some((b) => [0, 1, 2].every((k) => Math.abs(f[k] - b.min[k]) < 0.02 && Math.abs(f[k + 3] - b.max[k]) < 0.02))); // one that hangs over the ground would be taken for a roof
  return { map: { ...map, boxes: map.boxes.filter((_, i) => keep[i]), ...(flight ? { flight } : {}) }, kinds: [...kinds].filter((_, i) => keep[i]).join("") };
}

const circle = (f, y, r, n = 18) => Array.from({ length: n }, (_, k) => [f + r * Math.cos((2 * Math.PI * k) / n), y + r * Math.sin((2 * Math.PI * k) / n)]);

/** A moped, its foot's middle at the origin, looking along -z: 1.75 m long, its seat and tank 0.75 m high, where one stands. */
export function mopedShape() {
  const p = new Pieces(), r = 0.275;
  for (const f of [-0.59, 0.59]) {
    p.slab(circle(f, r, r), 0.085, RUBBER, { bevel: 0.02 });
    p.slab(circle(f, r, 0.2), 0.092, CREAM, { bevel: 0.004 });
    p.slab(circle(f, r, 0.06, 10), 0.16, CHROME, { bevel: 0.01 });
  }
  // Mudguards, a rear one that runs up under the seat.
  p.slab([[-0.9, 0.36], [-0.86, 0.5], [-0.72, 0.6], [-0.5, 0.62], [-0.3, 0.56], [-0.3, 0.5], [-0.5, 0.56], [-0.7, 0.54], [-0.82, 0.46], [-0.86, 0.36]], 0.15, PAINT);
  p.slab([[0.32, 0.5], [0.42, 0.58], [0.6, 0.62], [0.78, 0.56], [0.88, 0.42], [0.84, 0.42], [0.75, 0.52], [0.6, 0.57], [0.44, 0.54], [0.36, 0.48]], 0.13, PAINT);
  // The frame: a low body from the engine up to the tank, a chain case, the engine and its pipe.
  p.slab([[-0.42, 0.34], [-0.42, 0.62], [0.3, 0.62], [0.44, 0.8], [0.52, 0.8], [0.36, 0.4], [0.2, 0.3], [-0.2, 0.28]], 0.09, PAINT, { bevel: 0.015 });
  p.slab([[-0.16, 0.2], [-0.18, 0.42], [0.1, 0.46], [0.2, 0.36], [0.16, 0.2]], 0.24, DARK, { bevel: 0.02 });
  p.slab([[-0.64, 0.24], [-0.64, 0.33], [-0.1, 0.36], [-0.1, 0.22]], 0.03, CREAM, { x: 0.09 });
  p.rod(-0.72, 0.1, 0.035, 0.03, 8, CHROME, -0.12, 0.2);
  // The tank, the seat, the rack behind it.
  p.slab([[-0.02, 0.6], [-0.02, 0.74], [0.3, 0.75], [0.42, 0.7], [0.38, 0.6]], 0.22, CREAM, { bevel: 0.03 });
  p.slab([[0.02, 0.63], [0.02, 0.69], [0.34, 0.7], [0.34, 0.63]], 0.226, PAINT, { bevel: 0.004 });
  p.slab([[-0.56, 0.66], [-0.58, 0.75], [-0.04, 0.75], [-0.02, 0.67]], 0.25, SEAT, { bevel: 0.03 });
  p.block([-0.1, 0.68, -0.86], [0.1, 0.7, -0.56], CHROME);
  for (const x of [-0.09, 0.09]) p.block([x - 0.01, 0.46, -0.84], [x + 0.01, 0.69, -0.82], CHROME, { bevel: 0.002 });
  // The fork, the lamp and the bars, higher than the box: nobody stands on those.
  for (const x of [-0.075, 0.075]) p.slab([[0.57, 0.26], [0.61, 0.26], [0.49, 0.98], [0.45, 0.98]], 0.03, CHROME, { x });
  p.slab([[0.43, 0.76], [0.4, 0.98], [0.48, 1.0], [0.54, 0.78]], 0.12, PAINT, { bevel: 0.015 });
  p.rod(0.48, 0.62, 0.06, 0.085, 12, DARK, 0, 0.9);
  p.rod(0.62, 0.635, 0.078, 0.07, 12, LAMP, 0, 0.9);
  p.block([-0.3, 1.0, 0.36], [0.3, 1.03, 0.39], CHROME, { bevel: 0.01 });
  for (const s of [-1, 1]) p.block([s * 0.3, 0.995, 0.24], [s * 0.265, 1.035, 0.385], RUBBER, { bevel: 0.008 });
  p.block([0.1, 0.06, -0.12], [0.13, 0.28, -0.09], CHROME, { rz: -0.35, bevel: 0.004 }); // its stand
  return p.build();
}

/** A barrel standing on the origin, `h` high and `r` thick at its belly. */
export function barrelShape(h, r) {
  const p = new Pieces(), n = 14, up = new THREE.Matrix4();
  const ring = (y0, y1, r0, r1, hex) => p.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, n, 1), hex, up.makeTranslation(0, (y0 + y1) / 2, 0));
  const at = (t) => r * (1 - 0.2 * (2 * t - 1) ** 2); // the belly
  for (let k = 0; k < 6; k++) ring((h * k) / 6, (h * (k + 1)) / 6, at(k / 6), at((k + 1) / 6), k % 2 ? STAVE : STAVE_DARK);
  for (const t of [0.06, 0.3, 0.7, 0.94]) ring(h * t - 0.022, h * t + 0.022, at(t - 0.02) + 0.009, at(t + 0.02) + 0.009, HOOP);
  return p.build();
}

const BARREL = 0.35; // m, its belly
const MOPED_TURN = 0.17; // it leans in with its back wheel nearer to the shop

/** The models of a map's boxes: a group, each named "moped" or "barrel". look: ascentart.js LOOKS. layer: the sun's. */
export function propModels(map, kinds, look, layer) {
  const group = new THREE.Group();
  group.name = "props";
  const material = new THREE.MeshLambertMaterial(look.plain ? { color: look.plain } : { vertexColors: true });
  const line = look.lines ? new THREE.LineBasicMaterial({ color: look.lines.colour, transparent: true, opacity: look.lines.strength }) : null;
  map.boxes.forEach((b, i) => {
    if (!PROPS.includes(kinds[i])) return;
    const moped = kinds[i] === "v", floor = moped ? standsOn(map, b) : b.min[1];
    const mesh = new THREE.Mesh(moped ? mopedShape() : barrelShape(b.max[1] - floor, BARREL), material);
    mesh.name = moped ? "moped" : "barrel";
    if (moped) {
      mesh.position.set((b.min[0] + b.max[0]) / 2, floor, (b.min[2] + b.max[2]) / 2 + 0.03);
      mesh.rotation.y = Math.PI / 2 + MOPED_TURN; // its lamp towards A Main (-x), a little away from the shop
    } else mesh.position.set(b.max[0] - BARREL + 0.03, floor, b.max[2] - BARREL + 0.03); // as far as its box to the lobby's side
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.enable(layer);
    if (line) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 25), line));
    group.add(mesh);
  });
  return group;
}

/** The floor a box that reaches down to the lowest ground stands on: the highest top under its middle that is not its own. */
function standsOn(map, box) {
  const x = (box.min[0] + box.max[0]) / 2, z = (box.min[2] + box.max[2]) / 2;
  return Math.max(map.bounds.min[1], ...map.boxes.filter((b) => b !== box && b.max[1] < box.max[1] && b.min[0] <= x && b.max[0] >= x && b.min[2] <= z && b.max[2] >= z).map((b) => b.max[1]));
}
