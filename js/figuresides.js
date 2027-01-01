// The figures by side, while the page wears the tactical display (body.tactical). A townsperson (townsfolk.js) keeps their
// own colours: the player's own side has a teal edge and a mark over the head, the other side a red edge twice as wide, and both
// a breath of that colour on the body where it turns away from the eye.
// The plain figure of a game without kits is recoloured for the own side, as before. The edge is a second skin a pixel or
// few wide behind the body, tested against depth like the body: it never shows anybody through a wall. The mark over a team-mate
// does show through: where they are is no secret (the minimap has it).
import * as THREE from "../vendor/three.module.js";
import { TEAM } from "./weaponmodels.js";

export const OWN = { main: 0x66cdb0, dark: 0x44967f };
export const EDGE = 0xff2a36;
const WIDTH = { own: 0.002, enemy: 0.0034 }; // of the picture's height
const GLOW = { own: [0.1, 0.42, 0.34], enemy: [0.95, 0.06, 0.08] }; // on the body, towards its outline

const edgeMaterial = (hex, width) => new THREE.ShaderMaterial({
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
  v.xyz += normalize(normalMatrix * objectNormal) * ${(2 * width).toFixed(5)} * max(-v.z, 0.5) / projectionMatrix[1][1];
  gl_Position = projectionMatrix * v;
}`,
  fragmentShader: "uniform vec3 colour;\nvoid main() {\n  gl_FragColor = vec4(colour, 1.0);\n  #include <colorspace_fragment>\n}",
  side: THREE.BackSide,
});
const EDGES = { enemy: edgeMaterial(EDGE, WIDTH.enemy), own: edgeMaterial(OWN.main, WIDTH.own) };

// The mark: a small arrowhead pointing down at its player, turned to the eye, the same size near and far within limits.
const MARK_ABOVE = 0.3; // m over the middle of the head
const markShape = new THREE.BufferGeometry();
markShape.setAttribute("position", new THREE.Float32BufferAttribute([-1, 1, 0, 0, -0.5, 0, 0, 0.45, 0, 0, 0.45, 0, 0, -0.5, 0, 1, 1, 0], 3));
markShape.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
const markMaterial = new THREE.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  transparent: true, // drawn after the walls, so that it stands over them
  uniforms: { colour: { value: new THREE.Color(OWN.main) } },
  vertexShader: `
void main() {
  vec4 v = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float size = clamp(0.0095 * -v.z / projectionMatrix[1][1] * 2.0, 0.055, 0.6);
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
  const own = { value: 0 }, rim = { value: 0 }, glow = { value: new THREE.Color(0, 0, 0) }, sky = { value: new THREE.Color(1, 1, 1) }, sun = { value: 1 };
  const uniforms = {
    sideOwn: own,
    folkRim: rim,
    sideGlow: glow,
    placeSky: sky,
    placeSun: sun,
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
        .replace("#include <common>", "#include <common>\nuniform float folkRim;\nuniform vec3 sideGlow;\nuniform vec3 placeSky;\nuniform float placeSun;")
        .replace("#include <aomap_fragment>", "reflectedLight.directDiffuse *= placeSun;\nreflectedLight.indirectDiffuse *= placeSky;")
        .replace("#include <opaque_fragment>", `float folkEdge = 1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0);
outgoingLight += folkRim * folkEdge * folkEdge * folkEdge * (0.35 * diffuseColor.rgb + vec3(0.10, 0.11, 0.13));
outgoingLight = mix(outgoingLight, sideGlow, 0.75 * folkRim * step(0.001, dot(sideGlow, vec3(1.0))) * folkEdge * folkEdge);
#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => "figureSide";
  };
  dye(figure.material);
  figure.sides = { own, rim, glow, sky, sun, dye, team, now: "none", edges: null };
}

const seen = [0, 0, 0, 0];
/**
 * The light of the place a figure stands in (artlight.js StoredLight, or null: as it always was). It takes the place's colour, and the sun
 * goes off it in the shade; but never so far that somebody in a dark corner is hard to see.
 */
export function lightFigure(figure, stored, dt) {
  const s = figure.sides;
  if (!s) return;
  if (!stored) { s.sky.value.setRGB(1, 1, 1); s.sun.value = 1; s.lit = false; return; }
  const p = figure.root.position, [r, g, b, sun] = stored.at(p.x, p.y + 1.2, p.z, seen), lum = Math.max(0.03, 0.3 * r + 0.59 * g + 0.11 * b), much = Math.min(1.3, 0.8 + 0.85 * lum);
  const k = s.lit ? 1 - Math.exp(-dt * 8) : 1, to = (was, want) => was + (want - was) * k, c = s.sky.value;
  c.setRGB(to(c.r, much * (0.6 + (0.4 * r) / lum)), to(c.g, much * (0.6 + (0.4 * g) / lum)), to(c.b, much * (0.6 + (0.4 * b) / lum)));
  s.sun.value = to(s.sun.value, 0.3 + 0.7 * sun);
  s.lit = true;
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
  m.renderOrder = 5;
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
  s.glow.value.setRGB(...(GLOW[side] ?? [0, 0, 0]));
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
