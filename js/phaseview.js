// Omen's phased world: the picture while Dark Cover is being aimed (the marker and its numbers: phaseaim.js). The map as a dark,
// see-through copy of itself in one colour: the floors solid, the walls only a breath with their edges drawn, no roofs, nobody
// of his own side; the marker, a ball of the cloud's size with a blue rim, and the picture taken from behind it. The other
// picture (the reload key) is the world as always with the same marker in it.
//
// An enemy shows there, red, only when the eyes in his own body see him now: the lines from them to the enemy's body meet no
// wall, door, ice, smoke or fire (inSight). Never what the travelling camera would see.
//
// The copy is a scene of its own out of the very shapes the world on screen is made of (ascentart.js: surfaces and edges, already
// on the graphics card), so all three looks give the same one. It is drawn once, into one pixel, before the first ordinary
// picture of a map: opening it then costs nothing.
import * as THREE from "../vendor/three.module.js";
import { touched, thingsOf } from "./agents.js";
import { doorsNow } from "./doors.js";
import { closeNormals } from "./figuresides.js";
import { siteFloor } from "./mysticplan.js";
import { PHASE_ROUND_OVER, teamOf } from "./protocol.js";
import { bodySizes } from "./pose.js";
import { RADIUS } from "./phaseaim.js";
import { shotBoxes } from "./bursts.js";

// ==================================================== TUNE HERE ====================================================
const TONE = { // colours as on a screen
  far: "#05060c", floor: "#1b2238", floorHigh: "#36426a", line: "#3c4a76", wall: "#6377b8", edge: "#a9bcf5", site: "#dfe6ff",
  marker: "#5fa8ff", mine: "#8b7fd6", foe: "#ff3b45", foeIn: "#3a0a12", shade: "#04030a",
};
const HAZE = 62; // m: how far off things are half lost
const WALL = [0.1, 0.19]; // how much of a wall there is, by the way it faces
const WALLS_FADE = [4, 11]; // m over the floor they stand on, about: from here to there walls and edges thin out: no roofs
const OPENS = 0.22; // s
// ===================================================================================================================

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const colour = (name) => ({ value: rgb(TONE[name]) });
const eyeAt = { value: new THREE.Vector3() }; // where the picture is taken from
const floorAt = { value: 0 }; // the ground at the marker: walls thin out over it

const seenFrom = `
varying vec3 vAt;
varying vec3 vFace;
void main() {
  vAt = position;
  vFace = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const lost = `
uniform vec3 eyeAt;
uniform float floorAt;
varying vec3 vAt;
float left() { return exp(-pow(distance(vAt, eyeAt) / ${HAZE.toFixed(1)}, 1.4) * 0.7); }
float low() { return 1.0 - smoothstep(${WALLS_FADE.map((v) => v.toFixed(1)).join(", ")}, vAt.y - floorAt); }`;

const floorMaterial = () => new THREE.ShaderMaterial({
  uniforms: { eyeAt, floorAt, far: colour("far"), floor: colour("floor"), high: colour("floorHigh"), line: colour("line") },
  vertexShader: seenFrom,
  fragmentShader: `${lost}
uniform vec3 far, floor, high, line;
varying vec3 vFace;
void main() {
  if (vFace.y < 0.5 || vAt.y > floorAt + 12.0) discard;
  vec2 g = abs(fract(vAt.xz / 2.0 - 0.5) - 0.5) * 2.0 / max(fwidth(vAt.xz), vec2(1e-4)); // a line every two metres
  vec3 c = mix(floor, high, clamp((vAt.y - floorAt) / 5.0 + 0.35, 0.0, 1.0));
  c = mix(c, line, 0.7 * (1.0 - min(1.0, min(g.x, g.y))) * exp(-distance(vAt, eyeAt) / 30.0));
  gl_FragColor = vec4(mix(far, c, left()), 1.0);
}`,
});
const wallMaterial = () => new THREE.ShaderMaterial({
  uniforms: { eyeAt, floorAt, wall: colour("wall") },
  vertexShader: seenFrom,
  fragmentShader: `${lost}
uniform vec3 wall;
varying vec3 vFace;
void main() {
  if (abs(vFace.y) > 0.5) discard;
  float a = mix(${WALL.map((v) => v.toFixed(2)).join(", ")}, abs(vFace.x)) * left() * low() * smoothstep(0.5, 4.0, distance(vAt, eyeAt));
  if (a < 0.004) discard;
  gl_FragColor = vec4(wall, a);
}`,
  transparent: true, depthWrite: false,
});
const edgeMaterial = (name, strength) => new THREE.ShaderMaterial({
  uniforms: { eyeAt, floorAt, edge: colour(name) },
  vertexShader: "varying vec3 vAt;\nvoid main() {\n  vAt = position;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}",
  fragmentShader: `${lost}
uniform vec3 edge;
void main() {
  gl_FragColor = vec4(edge, ${strength.toFixed(2)} * left() * low());
}`,
  transparent: true, depthWrite: false,
});

/** A ball with a bright rim, its middle's height as a thin line round it. behind: the part of it that something hides, fainter. */
function ballMaterial(name, strength, behind) {
  return new THREE.ShaderMaterial({
    uniforms: { rim: colour(name), strength: { value: strength } },
    vertexShader: `
varying vec3 vN;
varying vec3 vV;
varying float vY;
void main() {
  vec4 v = modelViewMatrix * vec4(position, 1.0);
  vN = normalMatrix * normal;
  vV = -v.xyz;
  vY = position.y;
  gl_Position = projectionMatrix * v;
}`,
    fragmentShader: `
uniform vec3 rim;
uniform float strength;
varying vec3 vN;
varying vec3 vV;
varying float vY;
void main() {
  float e = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float line = 1.0 - min(1.0, abs(vY) / max(1.2 * fwidth(vY), 1e-4));
  float a = strength * (0.07 + 0.22 * e * e + 0.85 * smoothstep(0.7, 0.93, e) + 0.35 * line);
  gl_FragColor = vec4(mix(rim, vec3(1.0), 0.35 * smoothstep(0.85, 1.0, e)), min(a, 1.0));
}`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    depthFunc: behind ? THREE.GreaterDepth : THREE.LessEqualDepth,
  });
}

const figureMaterial = (name, wide) => new THREE.ShaderMaterial({
  uniforms: { tint: colour(name) },
  vertexShader: `
#include <common>
#include <skinning_pars_vertex>
${wide > 0 ? "attribute vec3 edgeNormal;" : ""}
void main() {
  vec3 objectNormal = ${wide > 0 ? "edgeNormal" : "normal"};
  vec3 transformed = position;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 v = modelViewMatrix * vec4(transformed, 1.0);
  ${wide > 0 ? `v.xyz += normalize(normalMatrix * objectNormal) * ${(2 * wide).toFixed(5)} * max(-v.z, 0.5) / projectionMatrix[1][1];` : ""}
  gl_Position = projectionMatrix * v;
}`,
  fragmentShader: "uniform vec3 tint;\nvoid main() { gl_FragColor = vec4(tint, 1.0); }",
  side: wide > 0 ? THREE.BackSide : THREE.FrontSide,
});

/** Over the whole picture: darker toward its corners, and all dark for a blink as it opens. */
const veilMaterial = () => new THREE.ShaderMaterial({
  uniforms: { shade: colour("shade"), whole: { value: 0 } },
  vertexShader: "varying vec2 vUv;\nvoid main() {\n  vUv = position.xy;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}",
  fragmentShader: "uniform vec3 shade;\nuniform float whole;\nvarying vec2 vUv;\nvoid main() {\n  gl_FragColor = vec4(shade, max(whole, 0.62 * smoothstep(0.55, 1.45, length(vUv))));\n}",
  transparent: true, depthTest: false, depthWrite: false,
});

// ---- who may be seen ----

/** Whether the way from a to b (points) meets the box between them. */
export function meetsBox(a, b, min, max) {
  let [near, end] = [0, 1];
  for (let k = 0; k < 3; k++) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] < min[k] || a[k] > max[k]) return false;
      continue;
    }
    const [p, q] = [(min[k] - a[k]) / d, (max[k] - a[k]) / d];
    near = Math.max(near, Math.min(p, q));
    end = Math.min(end, Math.max(p, q));
    if (near > end) return false;
  }
  return true;
}

/** ...or the surface of the ball (hollow: from within one still sees who else is in it; else its inside hides too). */
function meetsBall(a, b, at, r, hollow) {
  const d = b.map((v, k) => v - a[k]), o = a.map((v, k) => v - at[k]);
  const A = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, B = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], C = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - r * r;
  const disc = B * B - A * C;
  if (disc <= 0 || A < 1e-12) return !hollow && C < 0;
  const [p, q] = [(-B - Math.sqrt(disc)) / A, (-B + Math.sqrt(disc)) / A];
  return hollow ? (p >= 0 && p <= 1) || (q >= 0 && q <= 1) : q >= 0 && p <= 1;
}

const ICE = { long: 2.6, thick: 1.5, cuts: 6 }; // a piece of Sage's wall (agents.h WALL_LONG, WALL_THICK, GADGET_BOXES)

/** The boxes one piece of ice is to the game: one when it stands square to the map, else slices across it (agents.cpp agent_wall_boxes). */
export function iceBoxes(t) {
  const ux = Math.cos(t.yaw), uz = -Math.sin(t.yaw), ax = Math.abs(ux), az = Math.abs(uz);
  const n = Math.min(ax, az) * ICE.long < 0.06 ? 1 : ICE.cuts, main = n === 1 ? 1 : Math.max(ax, az);
  const along = (ICE.long / 2) * main / n, deep = ICE.thick / 2 / main, [hx, hz] = ax >= az ? [along, deep] : [deep, along];
  return Array.from({ length: n }, (_, q) => {
    const off = n === 1 ? 0 : ((q + 0.5) / n - 0.5) * ICE.long, x = t.pos[0] + ux * off, z = t.pos[2] + uz * off;
    return [[x - hx, t.pos[1], z - hz], [x + hx, t.pos[1] + Math.max(t.radius, 0.01), z + hz]];
  });
}

/** What stands in the way of sight besides the map: doors as far as they are down, ice, clouds, fire. */
export function blockers(frame, hello) {
  const boxes = doorsNow(frame, hello).filter((d) => d.down > 0 && d.hp > 0).map((d) => [[d.box.min[0], d.box.max[1] - d.down, d.box.min[2]], d.box.max]);
  const balls = [];
  const flat = (t, half, high, low = 0) => boxes.push([[t.pos[0] - half, t.pos[1] - low, t.pos[2] - half], [t.pos[0] + half, t.pos[1] + high, t.pos[2] + half]]);
  for (const t of thingsOf(frame, hello.agents, "ice")) boxes.push(...iceBoxes(t));
  for (const t of thingsOf(frame, hello.agents, "flame")) flat(t, 0.6, t.hp, 0.5);
  for (const t of thingsOf(frame, hello.agents, "jett_cloud")) if (t.age >= -0.3) balls.push([t.pos, t.radius, false]);
  for (const t of thingsOf(frame, hello.agents, "dark_cloud")) if (t.age >= 0) balls.push([t.pos, t.radius, true]);
  return { boxes, balls };
}

/** Whether the eyes at `eye` see any of a body: its head, chest, sides, hips or knees. body: the hello's; p: a player; far: how far they see. */
export function inSight(map, blocks, eye, body, p, far = Infinity) {
  const s = bodySizes(body, p.crouch ?? 0);
  const [x, y, z] = p.pos;
  const [ax, az] = [z - eye[2], eye[0] - x], l = Math.hypot(ax, az) || 1, half = 0.8 * (body.body_radius ?? 0.25);
  const side = [(ax / l) * half, (az / l) * half];
  const points = [[x, y + s.headY, z], [x, y + 0.8 * s.bodyTop, z], [x + side[0], y + 0.8 * s.bodyTop, z + side[1]], [x - side[0], y + 0.8 * s.bodyTop, z - side[1]], [x, y + s.legsTop, z], [x, y + 0.45 * s.legsTop, z]];
  return points.some((to) => Math.hypot(to[0] - eye[0], to[1] - eye[1], to[2] - eye[2]) <= far
    && !shotBoxes(map).some((b) => meetsBox(eye, to, b.min, b.max)) && !blocks.boxes.some(([min, max]) => meetsBox(eye, to, min, max))
    && !blocks.balls.some(([at, r, hollow]) => meetsBall(eye, to, at, r, hollow)));
}

// ---- the picture ----

/** The map's boxes as surfaces and edges, for a world that has none of its own (the stone one). */
function plainShapes(map) {
  const position = [], normal = [], edges = [];
  const quad = (a, b, c, d, n) => { for (const p of [a, b, c, a, c, d]) { position.push(...p); normal.push(...n); } };
  const { min, max } = map.bounds;
  quad([min[0], min[1], max[2]], [max[0], min[1], max[2]], [max[0], min[1], min[2]], [min[0], min[1], min[2]], [0, 1, 0]);
  for (const { min: [x0, y0, z0], max: [x1, y1, z1] } of map.boxes) {
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    for (const y of [y0 + 0.01, y1 + 0.01]) edges.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) edges.push(x, y0, z, x, y1, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  return { surfaces: g, edges };
}

const lineShape = (points) => new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3));

export class PhaseView {
  /** world: scene.js World, whose map this is a copy of. */
  constructor(world) {
    this.world = world;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(TONE.far);
    this.camera = new THREE.PerspectiveCamera();
    this.camera.rotation.order = "YXZ";
    this.aim = null; // the marker while there is one to show (phaseaim.js)
    this.age = 0;
    this.warm = false;
    const still = (o, order) => { o.frustumCulled = false; o.renderOrder = order; this.scene.add(o); return o; };
    this.floors = still(new THREE.Mesh(new THREE.BufferGeometry(), floorMaterial()), 0);
    this.walls = still(new THREE.Mesh(this.floors.geometry, wallMaterial()), 1);
    this.edges = still(new THREE.LineSegments(new THREE.BufferGeometry(), edgeMaterial("edge", 0.8)), 2);
    this.sites = still(new THREE.LineSegments(new THREE.BufferGeometry(), edgeMaterial("site", 1)), 3);
    this.veil = still(new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), veilMaterial()), 20);
    const ball = new THREE.SphereGeometry(1, 64, 40);
    const pair = (scene, name, strength) => {
      const g = new THREE.Group();
      [[strength, false], [0.4 * strength, true]].forEach(([s, behind], k) => {
        const m = new THREE.Mesh(ball, ballMaterial(name, s, behind));
        m.renderOrder = 10 + k;
        g.add(m);
      });
      g.visible = false;
      scene.add(g);
      return g;
    };
    this.marker = pair(this.scene, "marker", 1);
    this.mine = Array.from({ length: 4 }, () => pair(this.scene, "mine", 0.6)); // his side's clouds that stand
    this.inWorld = pair(world.scene, "marker", 1); // the marker in the usual picture
    this.foe = { edge: figureMaterial("foe", 0.0034), body: figureMaterial("foeIn", 0), gun: figureMaterial("foe", 0) };
    this.pieces = { plain: [], skinned: [] }; // the red ones' parts, as many as were ever needed
    this.used = { plain: 0, skinned: 0 };
    this.samples = this.sampleParts();
  }

  /** One part of each kind and material, drawn only into the first pixel (render): so the first enemy costs no shader. */
  sampleParts() {
    const g = new THREE.BoxGeometry(0.1, 0.1, 0.1), n = g.attributes.position.count;
    g.setAttribute("edgeNormal", g.attributes.normal);
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(4 * n), 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(Array.from({ length: 4 * n }, (_, k) => (k % 4 ? 0 : 1)), 4));
    return Object.values(this.foe).flatMap((material) => {
      const skinned = new THREE.SkinnedMesh(g, material);
      skinned.bind(new THREE.Skeleton([new THREE.Bone()]));
      return [new THREE.Mesh(g, material), skinned].map((m) => {
        m.visible = m.frustumCulled = false;
        this.scene.add(m);
        return m;
      });
    });
  }

  /** The copy follows the world on screen: another map or another look is another set of shapes. */
  link() {
    const { drawn, stone } = this.world;
    const from = stone?.surfaces ?? drawn?.map ?? null;
    if (from === this.from) return;
    this.from = from;
    this.warm = false;
    this.own?.dispose();
    this.edges.geometry.dispose();
    this.sites.geometry.dispose();
    this.own = null;
    if (!from) return;
    const plain = stone?.surfaces ? null : plainShapes(drawn.map);
    if (plain) this.own = plain.surfaces; // the others belong to the world
    this.floors.geometry = this.walls.geometry = plain?.surfaces ?? stone.surfaces.geometry;
    this.edges.geometry = lineShape(plain?.edges ?? stone.town.lines);
    const lines = [];
    for (const s of [drawn.sites ?? []].flat()) {
      const y = siteFloor(drawn.map, s) + 0.06;
      const c = [[s.minX, s.minZ], [s.maxX, s.minZ], [s.maxX, s.maxZ], [s.minX, s.maxZ]];
      c.forEach(([x, z], k) => { const [u, v] = c[(k + 1) % 4]; lines.push(x, y, z, u, y, v); });
    }
    this.sites.geometry = lineShape(lines);
  }

  /**
   * One picture, after the world's: camera: at the player's own eyes; aim: his marker (play.js ability.phase) or null; slot: his;
   * figures: the page's, posed.
   */
  update(dt, frame, hello, camera, { aim = null, yaw = 0, pitch = 0, slot = null, figures = [] } = {}) {
    this.link();
    if (frame.phase === PHASE_ROUND_OVER || !this.from) aim = null;
    this.age = aim && this.aim ? this.age + dt : 0;
    this.aim = aim;
    this.inWorld.visible = Boolean(aim?.normal);
    if (!aim) return;
    const eye = camera.position.toArray();
    aim.update(dt, eye, yaw, pitch);
    const at = aim.normal ? this.inWorld : this.marker;
    at.position.set(...aim.at);
    at.scale.setScalar(RADIUS);
    at.visible = true;
    if (aim.normal) {
      this.age = OPENS; // back from the usual picture without the blink
      return;
    }
    this.camera.copy(camera);
    this.camera.position.set(...aim.eye);
    eyeAt.value.copy(this.camera.position);
    const { bounds } = hello.map;
    const low = frame.players[slot].pos[1];
    floorAt.value += (Math.min(bounds.max[1], Math.min(low, aim.at[1])) - floorAt.value) * Math.min(1, 6 * dt);
    this.veil.material.uniforms.whole.value = Math.max(0, 1 - this.age / OPENS) ** 2;
    const team = teamOf(hello, slot);
    const mine = thingsOf(frame, hello.agents, "dark_cloud").filter((t) => t.team === team && t.age >= -1);
    this.mine.forEach((m, k) => {
      m.visible = k < mine.length;
      if (!m.visible) return;
      m.position.set(...mine[k].pos);
      m.scale.setScalar(mine[k].radius);
    });
    this.enemies(frame, hello, camera, eye, slot, figures);
  }

  /** The enemies his own eyes see now, in red. */
  enemies(frame, hello, camera, eye, slot, figures) {
    const team = teamOf(hello, slot);
    const near = touched(frame, slot).near > 0 ? 7.5 : Infinity;
    const blocks = blockers(frame, hello);
    this.enemiesShown = [];
    this.used.plain = this.used.skinned = 0;
    frame.players.forEach((p, i) => {
      if (!p.alive || i === slot || teamOf(hello, i) === team || !figures[i]?.root.visible) return;
      const chest = new THREE.Vector3(p.pos[0], p.pos[1] + 1, p.pos[2]).project(camera);
      if (chest.z > 1 || Math.abs(chest.x) > 1.05 || Math.abs(chest.y) > 1.3 || !inSight(hello.map, blocks, eye, hello.body, p, near)) return;
      this.enemiesShown.push(i);
      const { fall, skin, rifle, sides } = figures[i];
      const edged = Boolean(sides?.edges?.length); // it has the skin of its side's edge (figuresides.js): that one, wider
      const draw = (o) => {
        if (!o.isMesh || o.name === "mark" || !o.material.visible) return;
        if (o.name === "edge") this.part(o, this.foe.edge, 4);
        else if (o === rifle || o.parent === rifle) this.part(o, this.foe.gun, 5);
        else {
          this.part(o, this.foe.body, 5);
          if (edged) return;
          closeNormals(o.geometry);
          this.part(o, this.foe.edge, 4);
        }
      };
      fall.traverseVisible(draw);
      skin?.traverseVisible(draw); // a townsperson's body is one skin beside its bones (townsfolk.js)
    });
    for (const kind of ["plain", "skinned"]) this.pieces[kind].forEach((m, k) => { m.visible = k < this.used[kind]; });
  }

  /** A part of a figure once more, where it is, in one of the red materials. */
  part(o, material, order) {
    const kind = o.isSkinnedMesh ? "skinned" : "plain";
    let m = this.pieces[kind][this.used[kind]];
    if (!m) {
      m = new THREE[o.isSkinnedMesh ? "SkinnedMesh" : "Mesh"](o.geometry, material);
      m.matrixAutoUpdate = m.matrixWorldAutoUpdate = m.frustumCulled = false;
      this.scene.add(m);
      this.pieces[kind].push(m);
    }
    this.used[kind]++;
    m.geometry = o.geometry;
    m.material = material;
    m.renderOrder = order;
    m.matrixWorld.copy(o.matrixWorld);
    if (o.isSkinnedMesh) { // its bones are the figure's own, in the world's places
      m.skeleton = o.skeleton;
      m.bindMatrix.copy(o.bindMatrix);
      m.bindMatrixInverse.copy(o.matrixWorld).invert();
    }
  }

  /** Whether the picture is the phased one now. */
  get on() {
    return this.aim !== null && !this.aim.normal && this.aim.at !== null;
  }

  /** Draws it in place of the world. False: it is not on, the world is to be drawn. */
  render() {
    const { renderer } = this.world;
    if (this.on) {
      renderer.render(this.scene, this.camera);
      return true;
    }
    if (!this.warm && this.from) { // into one pixel, once a map: the shaders are built and the shapes are on the card
      this.warm = true;
      const all = [this.marker, ...this.mine, ...this.samples];
      for (const o of all) o.visible = true;
      renderer.setScissor(0, 0, 1, 1);
      renderer.setScissorTest(true);
      renderer.render(this.scene, this.camera);
      renderer.setScissorTest(false);
      for (const o of all) o.visible = false;
    }
    return false;
  }

  /** What the tests read. */
  get state() {
    return this.aim?.at ? { on: this.on, at: [...this.aim.at], eye: [...this.aim.eye], distance: this.aim.distance, enemies: this.on ? this.enemiesShown : null } : null;
  }
}
