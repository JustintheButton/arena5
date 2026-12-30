// The figures by side, while the page wears the tactical display (body.tactical). A townsperson (townsfolk.js) keeps their
// own colours: the player's own side has a thin teal edge and a small mark over the head, the other side a thin red edge.
// The plain figure of a game without kits is recoloured for the own side, as before. The edge is a second skin a pixel or
// two wide behind the body. Edge and mark are tested against depth like the body: they never show anybody through a wall.
import * as THREE from "../vendor/three.module.js";
import { TEAM } from "./weaponmodels.js";

export const OWN = { main: 0x66cdb0, dark: 0x44967f };
export const EDGE = 0xec5d5a;
const WIDTH = 0.0017; // of the picture's height

const edgeMaterial = (hex) => new THREE.ShaderMaterial({
  uniforms: { colour: { value: new THREE.Color(hex) } },
  vertexShader: `
#include <common>
#include <skinning_pars_vertex>
attribute vec3 edgeNormal;
void main() {
  vec3 objectNormal = edgeNormal;
  vec3 transformed = position;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 v = modelViewMatrix * vec4(transformed, 1.0);
  v.xyz += normalize(normalMatrix * objectNormal) * ${(2 * WIDTH).toFixed(5)} * max(-v.z, 0.5) / projectionMatrix[1][1];
  gl_Position = projectionMatrix * v;
}`,
  fragmentShader: "uniform vec3 colour;\nvoid main() {\n  gl_FragColor = vec4(colour, 1.0);\n  #include <colorspace_fragment>\n}",
  side: THREE.BackSide,
});
const EDGES = { enemy: edgeMaterial(EDGE), own: edgeMaterial(OWN.main) };

// The mark: a small arrowhead pointing down at its player, turned to the eye, the same size near and far within limits.
const MARK_ABOVE = 0.3; // m over the middle of the head
const markShape = new THREE.BufferGeometry();
markShape.setAttribute("position", new THREE.Float32BufferAttribute([-1, 1, 0, 0, -0.5, 0, 0, 0.45, 0, 0, 0.45, 0, 0, -0.5, 0, 1, 1, 0], 3));
markShape.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
const markMaterial = new THREE.ShaderMaterial({
  uniforms: { colour: { value: new THREE.Color(OWN.main) } },
  vertexShader: `
void main() {
  vec4 v = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float size = clamp(0.0075 * -v.z / projectionMatrix[1][1] * 2.0, 0.045, 0.3);
  v.xy += position.xy * size + vec2(0.0, size * 0.5);
  gl_Position = projectionMatrix * v;
}`,
  fragmentShader: "uniform vec3 colour;\nvoid main() {\n  gl_FragColor = vec4(colour, 1.0);\n  #include <colorspace_fragment>\n}",
});

/** One normal a corner of the shape instead of one a face, so that the skin stays closed. */
export function closeNormals(geometry) {
  if (geometry.attributes.edgeNormal) return;
  const p = geometry.attributes.position, n = geometry.attributes.normal;
  const sums = new Map();
  const key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  for (let i = 0; i < p.count; i++) {
    const s = sums.get(key(i)) ?? [0, 0, 0];
    s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i);
    sums.set(key(i), s);
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const s = sums.get(key(i)), l = Math.hypot(...s) || 1;
    out.set(s.map((v) => v / l), 3 * i);
  }
  geometry.setAttribute("edgeNormal", new THREE.BufferAttribute(out, 3));
}

/** Readies an armed figure for setSide; before it is first drawn. */
export function dressFigure(figure, team) {
  const own = { value: 0 }, rim = { value: 0 };
  const uniforms = {
    sideOwn: own,
    folkRim: rim,
    sideFrom: { value: [TEAM[team].main, TEAM[team].dark].map((c) => new THREE.Color(c)) },
    sideTo: { value: [OWN.main, OWN.dark].map((c) => new THREE.Color(c)) },
  };
  const dye = (material) => {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float sideOwn;\nuniform vec3 sideFrom[2];\nuniform vec3 sideTo[2];")
        .replace("#include <color_vertex>", `#include <color_vertex>
for (int i = 0; i < 2; i++) if (distance(color.rgb, sideFrom[i]) < 0.004) vColor.rgb = mix(vColor.rgb, sideTo[i], sideOwn);`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float folkRim;")
        .replace("#include <opaque_fragment>", `float folkEdge = 1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0);
outgoingLight += folkRim * folkEdge * folkEdge * folkEdge * (0.35 * diffuseColor.rgb + vec3(0.10, 0.11, 0.13));
#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => "figureSide";
  };
  dye(figure.material);
  figure.sides = { own, rim, dye, team, now: "none", edges: null };
}

/** The skins behind the body's parts, made once; the weapon has none, it changes its shape in the hands. */
function skins(figure) {
  if (figure.skin) { // a townsperson's body is one piece, and so is its edge
    const edge = new THREE.SkinnedMesh(figure.skinEdge, EDGES.enemy);
    edge.name = "edge";
    edge.bind(figure.skin.skeleton, figure.skin.bindMatrix);
    edge.boundingSphere = figure.skin.boundingSphere;
    figure.skin.add(edge);
    return [edge];
  }
  const parts = [];
  const walk = (o) => {
    if (o === figure.rifle) return;
    if (o.isMesh && o.material === figure.material) parts.push(o);
    o.children.forEach(walk);
  };
  walk(figure.fall);
  return parts.map((part) => {
    closeNormals(part.geometry);
    const edge = new THREE.Mesh(part.geometry, EDGES.enemy);
    edge.name = "edge";
    part.add(edge);
    return edge;
  });
}

function mark(figure) {
  const m = new THREE.Mesh(markShape, markMaterial);
  m.name = "mark";
  m.position.y = MARK_ABOVE;
  figure.head.add(m);
  return m;
}

/** side: "own", "enemy" or "none" (as the page has always drawn it). */
export function setSide(figure, side) {
  const s = figure.sides;
  const folk = figure.folk !== undefined; // a townsperson keeps their own colours
  if (!s || (s.now === side && s.folk === folk)) return;
  s.now = side;
  s.folk = folk;
  s.rim.value = folk ? 1 : 0;
  const edged = side === "enemy" || (side === "own" && folk);
  s.own.value = side === "own" && !folk ? 1 : 0;
  figure.discMaterial.color.setHex(side === "own" ? OWN.main : side === "enemy" && folk ? EDGE : TEAM[s.team].main);
  if (edged && !s.edges) s.edges = skins(figure);
  for (const e of s.edges ?? []) {
    e.visible = edged;
    if (edged) e.material = EDGES[side];
  }
  if (side === "own" && folk && !s.mark) s.mark = mark(figure);
  if (s.mark) s.mark.visible = side === "own" && folk;
}

/** The body changed its shapes (townsfolk.js wear): its skins go with them. */
export function refitSide(figure) {
  const s = figure.sides;
  if (!s) return;
  const now = s.now;
  for (const e of s.edges ?? []) e.removeFromParent();
  s.edges = null;
  s.now = null;
  setSide(figure, now);
}

/** The side a slot's figure is drawn as. own: the player's team, or null when watching. */
export function sideOf(team, alive, faint, own) {
  if (own === null || own === undefined || !globalThis.document?.body.classList.contains("tactical")) return "none";
  if (team === own) return "own";
  return alive && !faint ? "enemy" : "none";
}
