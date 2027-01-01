// The looks of a map that has its places' colours (ascentlook.js): a painted hill town of our own making, the same town in
// winter, and one all in white. An original design, drawn by this code alone. What one can see and hit is the same in all
// three: the map's boxes, exactly; ornaments only high on the walls and behind them (ascentartplan.js).
// scene.js calls it in place of the stone world (stoneworld.js), whose methods it has.
import * as THREE from "../vendor/three.module.js";
import { KIND, dressTown, planTown } from "./ascentartplan.js";
import { flakes, groundPicture, paintedSky, townMaterial, townTextures } from "./ascentarttex.js";
import { LIGHT_SCALE, loadLight, markOf, ornamentUv, planLight, surfaceUv } from "./artlight.js";
import { propModels, withoutProps } from "./ascentprops.js";
import { placeLook } from "./placelook.js";

// ==================================================== TUNE HERE ====================================================
// Colours are as on a screen (sRGB).

// The town falls into four areas, so that one knows by colour where one is. Each has its own set:
//   where     its grounds [x0, z0, x1, z1] in metres; where two lists overlap the later area wins. The change falls at a
//             house's corner or a doorway
//   walls     what its houses are made of, one picked a house: "plaster" (smooth), "patched" (plaster off the brick in places), "brick"
//   plasters  the houses' colours as the sun shows them, one picked a house; shade: what the same wall is multiplied by in the shade
//   floor     "slabs", "slate" (square tiles) or "cobble" (round), and its tint
//   trim, stone, brick, shutters   ledges and window frames; corner stones, curbs and benches; the bricks; one colour picked a house
//   sign, band   its mark (0 sun, 1 leaf, 2 wave, 3 diamond) and the painted band over the ground floor: ground, mark
//   crate     its supply crates: panels, band, mark
//   and, if wanted: plain: true (no painted band); glass: [[x0, z0, x1, z1], ...] (the crates whose middle lies in one of
//   these are the supply crates; without it every third one is)
const HOME = {
  where: [[-999, -999, 999, 999]], // both spawns, and whatever no other area names
  walls: ["plaster", "patched", "plaster"], plasters: ["#e3b48c", "#dcc0a6", "#d9a67e"], shade: "#e6dcf0",
  floor: "slabs", floorTint: "#c9bcb6", trim: "#efe9dc", stone: "#e2dbcd", brick: "#d9a08c", shutters: ["#6d5a50", "#5d6a6e"],
  sign: 3, band: ["#e9e2d4", "#8d8aa0"], crate: ["#7d86a0", "#ece4d2", "#8a5a4c"], plain: true, glass: [],
};
const A_SIDE = { // rose plaster and pale stone, slate underfoot, the sun
  where: [[-54, -63, 0.6, -35.6], [-54, -37, -33.4, -20.5], [-11, -58, 30, -25.4]],
  walls: ["plaster", "patched", "plaster"], plasters: ["#dccbc3", "#d3c0bb", "#e2d1c6"], shade: "#ece4ee",
  floor: "slate", floorTint: "#b9b4ba", trim: "#e6d3ca", stone: "#dccdc6", brick: "#cfa79c", shutters: ["#6a5f64", "#74656a"],
  sign: 0, band: ["#f1e6d2", "#c9803f"], crate: ["#4f8088", "#f2e8d2", "#cf7f3c"], plain: true, glass: [[-29, -51, -26, -48.5]],
};
const MIDDLE = { // sage and grey-green washes, round cobbles, gardens, the leaf and the sundial
  where: [[-19.6, -35.8, -9.9, -11], [-33.5, -32.8, -19, -15.7], [-19.6, -27, 28.5, 23.5], [-44.2, -12.2, -18, 16.9]],
  walls: ["patched", "plaster", "patched"], plasters: ["#d6b297", "#dfc0a4", "#cba488"], shade: "#ece2ec",
  floor: "cobble", floorTint: "#cfc4be", trim: "#ecd9c4", stone: "#cfc3bc", brick: "#e6cfc4", shutters: ["#5c4a44", "#6b5148"],
  sign: 1, band: ["#eef0e2", "#5f8a62"], crate: ["#7f9473", "#f0ead2", "#4c6b3f"], plain: true, glass: [[19, -5, 22, -2.5], [-10, -10.5, -7, -8]],
};
const B_SIDE = { // brick and ochre, warm slabs, the wave
  where: [[-44.2, 16.9, -18, 62.6], [-20, 18.5, -2.6, 44.4], [-2.7, 22.7, 52, 44.4]],
  walls: ["brick", "brick", "patched", "brick", "plaster"], plasters: ["#deb184", "#e6c79f", "#d6a273"], shade: "#ece2ee",
  floor: "slate", floorTint: "#b5afb8", trim: "#e3cbb0", stone: "#cdbfb6", brick: "#e9e0e2", shutters: ["#6a4a40", "#5b5a5e"],
  sign: 2, band: ["#f3ead6", "#3f6d96"], crate: ["#a8583f", "#f2e4c6", "#3f6d96"], plain: true, glass: [[-34, 43, -29, 46.5], [-43, 40.5, -40, 43.5], [-26, 35.9, -23.5, 38.2]],
};
const AREAS = [HOME, A_SIDE, MIDDLE, B_SIDE];

/** What the whole town shares. */
const TOWN = {
  areas: AREAS,
  plasters: ["#efe5d2", "#ead9c4", "#e0ddd0", "#ecd0b4"], shutters: ["#5f8a80", "#6b7f96", "#8c5a4a"], // of the houses behind the walls
  trim: "#eee7d8", tile: "#cd9a82", dark: "#4a4552", brass: "#c79a4b", pot: "#c4805e", leaf: "#6f8c4a", flower: "#d9788a", cypress: "#58744f",
  tower: { wall: "#e6d6bd", band: "#c98a3c", roof: "#6f9a84", lamp: "#ffe9a8" }, // the sun tower, the town's own landmark
  cloth: ["#efe6d2", "#5d8f8a"], bench: "#c9a478", steel: ["#5f6873", "#98a1ac"], // the tables' striped cloths, the benches' seats, the low steel rims
  flowerBoxes: 0.3, belfries: 5, roofs: 26, trees: 16, // how many
  sunWall: 6.5, // m: how high the walls stand for the sun (lower: more of the streets lit)
  wells: [[1.7, 1.3, 3.9, 3.5], [-55.1, -6.7, -52.9, -4.5]],
  beds: [[-7.4, -7.5, -1.6, -5.3], [2.2, 7.6, 6.6, 9.8], [-15.6, -31.6, -11.2, -29.2], [-57, 0.2, -49, 2.4]], // flat gardens with a stone edge, each on one floor
  // Where earth and grass come up between the stones, and how much (0 to 1).
  green: [[-9.5, -7.5, 9.5, 20, 0.75], [-33.5, -32.8, -10.3, -16.5, 0.8], [-66, -14.7, -43.2, 3.1, 0.4], [31, -25, 66, 28, 0.45], [-10, -62, 0.8, -52, 0.4]],
};

const PAINTED = {
  name: "painted",
  sun: { colour: "#ffe5c6", strength: 3.5, direction: [0.66, 0.68, 0.34] },
  shadow: { sky: "#c6c6e2", ground: "#d2ccd2", strength: 2.55 }, // the light in the shade: from above, and thrown back by the ground
  haze: { colour: "#d9d3e2", near: 34, span: 250 },
  // For the stored light (artlight.js; bake again after a change here, of the sun or of a wall's colour): the sky's colours overhead and
  // at the horizon, how strong it is, and what is added everywhere so that nobody can hide in the dark.
  bake: { zenith: "#a9c0ec", horizon: "#eedbd0", sky: 0.9, fill: [0.06, 0.058, 0.066] },
  exposure: 1.0,
  shade: { deep: 0.5, foot: 0.7, fold: 0.74 }, // how dark: narrow lanes, the walls' feet, corners folded inward (1: not at all)
  texture: 0.8, // how much of the plaster's brush strokes shows (0: flat colour)
  brick: 1, // how much bare brick, 0 to 1.5
  ivy: true, crateGlass: "#8fd8b0", crateLight: "#d9fff0", crateFrame: "#4d4a50",
  door: { panel: "#d8b793", frame: "#b9b4ac" }, // the two doors that close: their plates, and the frame in the wall
  lamps: 0.06, lampGlow: 0.25, // windows with a lamp: how many of them (0 to 1), how bright
  sky: {
    zenith: "#5f8fd0", middle: "#a9bfe6", horizon: "#f3dccb", cloudLight: "#fff3e2", cloudShade: "#b7a9d2", hillsNear: "#7f8f9c", hillsFar: "#a9a8c8",
    sunColour: "#ffd9a0", cover: 0.47, haze: 0.42,
  },
  colours: {
    upper: "#fff8ee", earth: "#b39a80", grass: "#9fa888", grassDry: "#bdb592", ivy: "#8a9c70",
    wood: "#c4a07a", woodLight: "#dfc4a0", iron: "#5b5a66", metal: "#7a8594", pump: "#8b8790", brass: "#c79a4b", lamp: "#ffcf87",
    tile: "#fff0e4", glass: "#5d6b8a", glassSky: "#b9cbe8",
  },
};

const SNOW = {
  ...PAINTED,
  name: "snow",
  sun: { colour: "#fff0dc", strength: 2.5, direction: [0.62, 0.62, 0.36] },
  shadow: { sky: "#c4d1f4", ground: "#c9cfe0", strength: 2.6 },
  haze: { colour: "#ccd6e8", near: 22, span: 190 },
  bake: { zenith: "#98b8f4", horizon: "#dfe4f4", sky: 0.72, fill: [0.04, 0.045, 0.06] },
  exposure: 0.95,
  brick: 0.9, ivy: false,
  lamps: 0.62, lampGlow: 1.15,
  sky: {
    ...PAINTED.sky, zenith: "#7f99c4", middle: "#b3c1da", horizon: "#e6e3ea", cloudLight: "#f3f4fa", cloudShade: "#9ba9c8", hillsNear: "#a9b6cc", hillsFar: "#c3cde0",
    sunColour: "#ffe6c4", cover: 0.56, haze: 0.35,
  },
  colours: { ...PAINTED.colours, lamp: "#ffc06a", glass: "#4e5d80" },
  snow: { light: "#ffffff", shade: "#eef2fc", trodden: 0.78, keepColour: 0.82 },
  flakes: { count: 260, size: 9, colour: "#ffffff" },
};

const WHITE = {
  ...PAINTED,
  name: "white",
  plain: "#efeff0", // every surface
  door: { panel: "#d9dade", frame: "#b4b7be" },
  sun: { colour: "#ffffff", strength: 1.75, direction: [0.62, 0.78, 0.36] },
  shadow: { sky: "#ffffff", ground: "#e6e6e9", strength: 2.3 },
  haze: { colour: "#e9ebef", near: 45, span: 260 },
  bake: { zenith: "#ffffff", horizon: "#ffffff", sky: 0.62, fill: [0.08, 0.08, 0.085] },
  exposure: 1.0,
  shade: { deep: 0.62, foot: 0.72, fold: 0.74 },
  sky: {
    zenith: "#dfe3ea", middle: "#e8ebf0", horizon: "#f1f2f4", cloudLight: "#f7f8fa", cloudShade: "#e0e4ea", hillsNear: "#dfe2e8", hillsFar: "#e7e9ee", sunColour: "#ffffff", cover: 0.45, haze: 0.5,
  },
  lines: { colour: "#767c88", strength: 0.75 }, // the thin edges
};
// ===================================================================================================================

export const LOOKS = { painted: PAINTED, snow: SNOW, white: WHITE };

/** Whether a map can be drawn in these looks. */
export function hasLooks(map) {
  return placeLook(map) !== null;
}

/** Paints the map's doors (doors.js DoorsView, after its setup) for a look; their lights, which say how whole they are, stay. */
export function paintDoors(view, name) {
  const { door } = LOOKS[name] ?? PAINTED;
  const plate = new THREE.Color(0x8d8b88), dark = new THREE.Color(0x33363d); // what doors.js gives them
  const paint = (mesh, hex, from) => { const c = new THREE.Color(hex); mesh.material.color.setRGB(c.r / from.r, c.g / from.g, c.b / from.b); };
  for (const { panel } of view.doors) {
    paint(panel, door.panel, plate);
    for (const o of panel.parent.children) if (o !== panel) paint(o, door.frame, dark);
  }
}

const SHADOW_LAYER = 1; // the layer the sun's shadow camera draws: only the boxes made for it
const linear = (hex) => new THREE.Color(hex).toArray();
const PAINTS = {
  ...TOWN,
  plasters: TOWN.plasters.map(linear), shutters: TOWN.shutters.map(linear),
  areas: AREAS.map((a) => ({ ...a, plasters: a.plasters.map(linear), shutters: a.shutters.map(linear), trim: linear(a.trim) })),
  cloth: TOWN.cloth.map(linear), steel: TOWN.steel.map(linear), bench: linear(TOWN.bench),
  tower: Object.fromEntries(Object.entries(TOWN.tower).map(([k, v]) => [k, linear(v)])),
  ...Object.fromEntries(["trim", "tile", "dark", "brass", "pot", "leaf", "flower", "cypress"].map((k) => [k, linear(TOWN[k])])),
};

export class ArtWorld {
  /** @param {THREE.Scene} scene @param {THREE.WebGLRenderer|null} renderer null in tests @param {string} name a key of LOOKS */
  constructor(scene, renderer, name) {
    this.scene = scene;
    this.renderer = renderer;
    this.artLook = name in LOOKS ? name : "painted";
    this.look = LOOKS[this.artLook];
    const { sun, shadow, haze, sky } = this.look;
    this.direction = new THREE.Vector3(...sun.direction).normalize();
    this.center = new THREE.Vector3();
    this.radius = 0;
    this.time = 0;
    this.boxes = [];
    this.root = new THREE.Group();
    this.sky = paintedSky(renderer, sky, this.direction);
    this.sun = new THREE.DirectionalLight(sun.colour, sun.strength);
    this.sun.castShadow = true;
    const fine = Math.min(4096, renderer?.capabilities.maxTextureSize ?? 4096); // drawn once a map
    this.sun.shadow.mapSize.set(fine, fine);
    this.sun.shadow.radius = 1.4;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.camera.layers.set(SHADOW_LAYER);
    this.root.add(this.sky.mesh, this.sun, this.sun.target, new THREE.HemisphereLight(shadow.sky, shadow.ground, shadow.strength));
    this.flakes = this.look.flakes ? flakes(this.look.flakes) : null;
    if (this.flakes) this.root.add(this.flakes);
    this.fog = new THREE.Fog(haze.colour, haze.near, haze.near + haze.span);
  }

  /** Puts its sky, haze and lights in the scene, or takes them out. */
  show(on) {
    if (on) this.scene.add(this.root);
    else this.root.removeFromParent();
    this.scene.fog = on ? this.fog : null;
    if (on) this.scene.background.set(this.look.haze.colour);
  }

  dispose() {
    this.sun.shadow.dispose();
    this.sky.dispose();
    this.flakes?.geometry.dispose();
    this.flakes?.material.dispose();
  }

  /** Builds the map into `group` and returns its outer walls for scene.js updateWalls. */
  build(map, sites, group, outerSide) {
    const { look } = this;
    const { kinds } = placeLook(map);
    const boxy = withoutProps(map, kinds); // the moped and the barrels have models of their own
    group.add(propModels(map, kinds, look, SHADOW_LAYER));
    const town = planTown(boxy.map, boxy.kinds, PAINTS);
    this.town = town;
    const ornaments = dressTown(boxy.map, town, PAINTS, { icy: Boolean(look.snow) });
    this.ground = groundPicture(map, TOWN.green);
    const roofs = map.boxes.filter((b) => b.min[1] > 2 && b.max[0] - b.min[0] > 2 && b.max[2] - b.min[2] > 2).map((b) => [b.min[0], b.min[2], b.max[0], b.max[2], b.min[1], 0.42]);
    roofs.push(...town.rooms.map((q) => [...q, 0.13])); // the rooms stay light enough to see an enemy in
    this.lightUniforms = { artLightMap: { value: null }, artLightOn: { value: 0 }, artLightScale: { value: LIGHT_SCALE }, artSun: { value: this.direction } };
    const material = townMaterial(look, AREAS, townTextures(), this.ground, roofs, this.lightUniforms);
    const points = ornaments.position.length / 3, plan = planLight(town.surfaces, points, map.bounds, KIND.wall);
    const places = { town: surfaceUv(plan), ornaments: ornamentUv(plan, points) };
    const add = (geometry, name) => {
      geometry.setAttribute("artLight", new THREE.BufferAttribute(places[name], 2));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    this.surfaces = add(town.surfaces.geometry(), "town");
    this.ornaments = add(ornaments.geometry(), "ornaments");
    if (look.lines) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(town.lines, 3));
      this.edges = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: look.lines.colour, transparent: true, opacity: look.lines.strength }));
      this.edges.name = "edges";
      group.add(this.edges);
    }
    // Only the sun sees this one: the walls cut lower than they are.
    const caster = new THREE.Mesh(boxesGeometry(town.casters), new THREE.MeshBasicMaterial());
    caster.name = "caster";
    caster.castShadow = true;
    caster.layers.set(SHADOW_LAYER);
    group.add(caster);
    // The four walls round everything are hidden by the town's own; they show from outside, where they fade.
    this.outer = town.outer.map((box) => {
      const size = [0, 1, 2].map((k) => box.max[k] - box.min[k]);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshLambertMaterial({ color: look.plain ?? "#d8c8b0" }));
      mesh.position.set(...[0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2));
      mesh.name = "outer";
      group.add(mesh);
      return { mesh, edges: null, side: outerSide(box, map.bounds), bounds: map.bounds, faded: false };
    });
    this.placeSun(map);
    this.fetchLight(map, plan, markOf(town.surfaces, points));
    return this.outer.filter((w) => w.side);
  }

  /** The stored light (artlight.js) as soon as it is there; until then, and without one, the shade is worked out as before. */
  fetchLight(map, plan, mark) {
    if (!this.renderer) return;
    const uniforms = this.lightUniforms;
    this.lit = loadLight(map.name, this.artLook, plan, map.bounds, mark).then((light) => {
      if (!light) return;
      if (uniforms !== this.lightUniforms) { light.dispose(); return; } // another map or look meanwhile
      this.light = light;
      uniforms.artLightMap.value = light.texture;
      uniforms.artLightOn.value = 1;
    });
  }

  /** Aims the sun at the map's middle, fits its shadow to the map and asks for the shadows once: nothing that casts one moves. */
  placeSun(map) {
    const { min, max } = map.bounds;
    this.top = max[1];
    this.center.set((min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2);
    this.radius = Math.hypot(max[0] - min[0], max[2] - min[2]) / 2;
    const away = this.radius + 20;
    this.sun.position.copy(this.center).addScaledVector(this.direction, away);
    this.sun.target.position.copy(this.center);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -this.radius;
    cam.right = cam.top = this.radius;
    cam.near = 1;
    cam.far = away + this.radius + 10;
    cam.updateProjectionMatrix();
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  update(dt, _phase, eye) {
    this.time += dt;
    if (this.flakes) {
      this.flakes.material.uniforms.time.value = this.time % 3600;
      this.flakes.material.uniforms.eye.value.copy(eye);
    }
    const above = eye.y > this.top + 10; // a camera over the town, not somebody lifted off a roof
    if (above === this.above) return;
    this.above = above;
    for (const w of this.outer ?? []) w.mesh.visible = above;
    if (this.ornaments) this.ornaments.visible = !above; // from high up the roofs would lie over the streets' edges
  }

  /** Runs `draw` with the sky round the camera, the haze farther off for a camera outside the map, and its own exposure. */
  pass(camera, draw) {
    this.sky.mesh.position.copy(camera.position);
    const { near, span } = this.look.haze;
    this.fog.near = near + Math.max(0, camera.position.distanceTo(this.center) - this.radius);
    this.fog.far = this.fog.near + span;
    const r = this.renderer;
    const before = [r.toneMapping, r.toneMappingExposure];
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = this.look.exposure;
    const out = draw();
    [r.toneMapping, r.toneMappingExposure] = before;
    return out;
  }

  /** Builds every shader now, so that nothing's first appearance stalls a frame. */
  precompile(camera) {
    const r = this.renderer;
    const parallel = r.extensions.has("KHR_parallel_shader_compile");
    const built = this.pass(camera, () => (parallel ? r.compileAsync(this.scene, camera) : Promise.resolve(r.compile(this.scene, camera))));
    return built.then(() => { for (const program of r.info.programs) program.getUniforms(); });
  }

  /** The map's own pictures; the meshes go with the group's. */
  disposeMap() {
    this.ground?.texture.dispose();
    this.light?.dispose();
    this.light = this.lightUniforms = null;
    this.ground = this.town = this.surfaces = this.ornaments = this.edges = this.outer = null;
    this.above = undefined;
  }
}

/** Plain boxes in one geometry. */
function boxesGeometry(list) {
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const p = unit.attributes.position, n = unit.index.count;
  const position = new Float32Array(list.length * p.count * 3), index = new Uint32Array(list.length * n);
  list.forEach((b, k) => {
    for (let i = 0; i < p.count; i++) for (let a = 0; a < 3; a++) position[3 * (k * p.count + i) + a] = p.array[3 * i + a] > 0 ? b.max[a] : b.min[a];
    for (let i = 0; i < n; i++) index[k * n + i] = unit.index.array[i] + k * p.count;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  unit.dispose();
  return g;
}

export { KIND, PAINTS };
