// The five people of a game with kits, one for each kit: the courier, the surveyor, the fogger, the medic and the burner.
// Characters of this project's own, drawn here by code: working people in near-future kit, each a muted dark dress with
// one bright accent. They hang on the bones of armedfigure.js and move as it moves; only the bodies are other ones.
//
// The bodies keep to what the engine can hit: legs in a cylinder of 0.22 m, the body in one of 0.26 m, the head with
// whatever is on it in a ball of 0.145 m. Packs and helmets pass it by a few centimetres at most.
//
// Spaces, metres, facing -Z: a thigh hangs from the hip and a shin from the knee (0 down to half the legs' height); the
// torso stands on the belt (0 up to SPAN); the head is about the middle of its ball; an arm runs from its joint along -Z.
import * as THREE from "../vendor/three.module.js";
import { closeNormals, refitSide } from "./figuresides.js";
import { BLACK, GLOVE, Pieces, leftHand, rightHand, weaponModel } from "./weaponmodels.js";

export const FOLK = ["courier", "surveyor", "fogger", "medic", "burner"];

const SPAN = 0.72; // the torso's height
const HALF = 0.5; // a thigh's and a shin's length
const UPPER = 0.34, FORE = 0.36; // armedfigure.js's arm

// ---- the brush: rounded shapes from rings, normals smooth but for sharp creases, light and shade painted in ----

const CREASE = Math.cos((50 * Math.PI) / 180);
const COOL = [0.84, 0.84, 1.0], WARM = [1.12, 1.07, 0.98]; // what faces down, what faces up
const color = new THREE.Color();

function hash(x, y, z) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

export class Brush extends Pieces {
  /**
   * A closed form through rings [y, rx, rz, cx, cz, colour], from below up; a ring's colour is that of the band above
   * it. `square` under 1 makes the rings boxier; `half` (-1 left, 1 right) keeps one side of the middle only; `at` and
   * `turn` put the form somewhere else.
   */
  loft(rings, hex, { n = 12, square = 1, half = 0, at = null, turn = null, open = false } = {}) {
    const m = new THREE.Matrix4();
    if (turn) m.makeRotationFromEuler(new THREE.Euler(...turn));
    if (at) m.setPosition(...at);
    const point = ([y, rx, rz, cx = 0, cz = 0], j) => {
      const a = ((j % n) / n) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
      const x = cx + rx * Math.sign(c) * Math.abs(c) ** square;
      return [half ? half * Math.max(-0.004, half * x) : x, y, cz + rz * Math.sign(s) * Math.abs(s) ** square];
    };
    const put = (v, c) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      this.add(g, c, m);
    };
    for (let i = 0; i + 1 < rings.length; i++) {
      const v = [];
      for (let j = 0; j < n; j++) {
        const a = point(rings[i], j), b = point(rings[i], j + 1), c = point(rings[i + 1], j + 1), d = point(rings[i + 1], j);
        if (rings[i][1] > 1e-4) v.push(...a, ...d, ...b);
        if (rings[i + 1][1] > 1e-4) v.push(...b, ...d, ...c);
      }
      put(v, rings[i][5] ?? hex);
    }
    const lid = (ring, up, c) => {
      if (ring[1] <= 1e-4) return;
      const v = [], mid = [ring[3] ?? 0, ring[0], ring[4] ?? 0];
      for (let j = 0; j < n; j++) v.push(...mid, ...point(ring, up ? j + 1 : j), ...point(ring, up ? j : j + 1));
      put(v, c);
    };
    if (open) return this; // both ends lie inside another part
    lid(rings[0], false, rings[0][5] ?? hex);
    lid(rings[rings.length - 1], true, rings[rings.length - 2][5] ?? hex);
    return this;
  }

  /** A soft-edged box: its middle, its size, its colour. */
  box([x, y, z], [w, h, d], hex, { turn = null, soft = 0.2 } = {}) {
    if (Math.min(w, h, d) < 0.045) { // too small for its corners to be seen: twelve triangles
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(turn ?? [0, 0, 0]))).setPosition(x, y, z);
      return this.add(new THREE.BoxGeometry(w, h, d), hex, m);
    }
    const e = soft * Math.min(w, h, d);
    return this.loft([[-h / 2, w / 2 - e, d / 2 - e], [-h / 2 + e, w / 2, d / 2], [h / 2 - e, w / 2, d / 2], [h / 2, w / 2 - e, d / 2 - e]], hex,
      { n: 8, square: 0.35, at: [x, y, z], turn });
  }

  build() {
    const p = this.position, n = this.normal, count = p.length / 3;
    const near = new Map();
    const key = (i) => `${Math.round(p[3 * i] * 2000)},${Math.round(p[3 * i + 1] * 2000)},${Math.round(p[3 * i + 2] * 2000)}`;
    for (let i = 0; i < count; i++) {
      const k = key(i);
      if (!near.has(k)) near.set(k, []);
      near.get(k).push(i);
    }
    const smooth = new Float32Array(p.length), tone = new Float32Array(p.length);
    for (let i = 0; i < count; i++) {
      let x = 0, y = 0, z = 0;
      for (const j of near.get(key(i))) {
        if (n[3 * i] * n[3 * j] + n[3 * i + 1] * n[3 * j + 1] + n[3 * i + 2] * n[3 * j + 2] < CREASE) continue;
        x += n[3 * j]; y += n[3 * j + 1]; z += n[3 * j + 2];
      }
      const l = Math.hypot(x, y, z) || 1;
      smooth.set([x / l, y / l, z / l], 3 * i);
      const t = 0.5 + 0.5 * (y / l), f = 3 * Math.floor(i / 3); // the stroke is one a face, the light one a corner
      const stroke = 0.95 + 0.1 * hash(Math.round(p[3 * f] * 40), Math.round(p[3 * f + 1] * 40), Math.round(p[3 * f + 2] * 40));
      for (let k = 0; k < 3; k++) tone[3 * i + k] = Math.min(1, this.color[3 * i + k] * stroke * (COOL[k] + (WARM[k] - COOL[k]) * t));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(smooth, 3));
    g.setAttribute("color", new THREE.BufferAttribute(tone, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const ALONG = [-Math.PI / 2, 0, 0]; // a form drawn upwards, laid along -Z

// ---- parts that several share ----

function thigh(b, hex, w = 1) {
  return b.loft([[-HALF - 0.046, 0.001, 0.001], [-HALF, 0.058 * w, 0.064 * w], [-0.36, 0.07 * w, 0.077 * w], [-0.16, 0.086 * w, 0.096 * w], [-0.02, 0.088 * w, 0.1 * w], [0.04, 0.058 * w, 0.066 * w]], hex, { n: 8, open: true });
}

/** A calf that tapers to the ankle. */
function calf(b, hex, w = 1) {
  return b.loft([[-0.41, 0.043 * w, 0.049 * w], [-0.3, 0.052 * w, 0.063 * w, 0, 0.006], [-0.15, 0.067 * w, 0.079 * w, 0, 0.011], [-0.02, 0.06 * w, 0.067 * w], [0.035, 0.048 * w, 0.054 * w], [0.055, 0.001, 0.001]], hex, { n: 8, open: true });
}

function kneePad(b, hex, w = 1) {
  return b.loft([[-0.095, 0.03 * w, 0.014, 0, -0.063 * w], [-0.06, 0.047 * w, 0.022, 0, -0.062 * w], [0.015, 0.05 * w, 0.024, 0, -0.058 * w], [0.05, 0.03 * w, 0.014, 0, -0.054 * w]], hex, { n: 8, square: 0.7 });
}

/** A shoe or a boot: `top` is where its shaft ends. */
function shoe(b, { hex, sole, top = -0.39, w = 1, line = null }) {
  b.loft([[-HALF, 0.05 * w, 0.114, 0, -0.036], [-0.472, 0.052 * w, 0.118, 0, -0.038]], sole, { n: 8, square: 0.75 });
  b.loft([[-0.474, 0.048 * w, 0.112, 0, -0.036, line ?? hex], [-0.458, 0.048 * w, 0.11, 0, -0.035], [-0.43, 0.045 * w, 0.074, 0, -0.014], [-0.405, 0.052 * w, 0.06 * w, 0, 0.003], ...(top > -0.38 ? [[-0.34, 0.058 * w, 0.069 * w, 0, 0.007]] : []),
    [top, 0.068 * w, 0.081 * w, 0, 0.01]], hex, { n: 8, square: 0.9 });
  return b;
}

/**
 * The trunk from the belt to the neck. Its shoulders are one piece with the chest: a slope from the collar out to a rounded
 * cap, in which the arm's end hides. w: waist, c: chest (half widths), d: depth; at: the shoulder's joint from the middle.
 */
function trunk(b, { hex, belt, w, c, d, at = 0.198, yoke = null, cap = 0.064 }) {
  const top = yoke ?? hex;
  b.loft([[-0.012, w + 0.01, d * 0.88, 0, 0, belt], [0.04, w + 0.01, d * 0.88], [0.042, w + 0.002, d * 0.84], [0.14, w, d * 0.84], [0.34, (w + c) / 2 + 0.008, d * 0.97], [0.49, c, d, 0, 0, top], [0.59, c * 0.98, d * 0.92, 0, 0, top],
    [0.66, c * 0.74, d * 0.72, 0, 0.004, top], [0.7, c * 0.44, d * 0.58, 0, 0.006, top], [0.725, 0.066, 0.066, 0, 0.006]], hex, { n: 14, square: 0.8, open: true });
  for (const s of [-1, 1]) b.loft([[0.5, cap * 0.62, cap * 0.8, s * (at - 0.008)], [0.555, cap, cap * 1.12, s * at], [0.615, cap * 0.98, cap * 1.12, s * (at - 0.002)], [0.655, cap * 0.8, cap * 0.92, s * (at - 0.03)], [0.695, cap * 0.5, cap * 0.7, s * (at - 0.085)]], top, { n: 8, open: true });
  return b;
}

function pelvis(hex, w, d) {
  return new Brush().loft([[-0.13, w * 0.62, d * 0.72], [-0.075, w + 0.006, d], [0.0, w, d * 0.94], [0.03, w * 0.94, d * 0.86]], hex, { n: 12, square: 0.8 });
}

/** An arm's upper half: its end sits inside the shoulder's cap. */
function upperArm(b, hex, r = 0.058, r1 = 0.044) {
  return b.loft([[-r * 0.55, r * 0.7, r * 0.7], [0, r * 0.97, r * 0.97], [0.12, r, r], [UPPER + 0.02, r1, r1]], hex, { n: 8, turn: ALONG, open: true });
}

/** A forearm that tapers to the wrist. */
function foreArm(b, hex, r = 0.047, r1 = 0.031) {
  return b.loft([[-0.03, r * 0.6, r * 0.6], [0, r * 0.95, r * 0.95], [0.1, r, r], [FORE - 0.07, r1, r1]], hex, { n: 8, turn: ALONG, open: true });
}

/** A fist at the end of the forearm, with its cuff. */
function hand(b, glove, w = 0.039, cuff = glove) {
  b.loft([[FORE - 0.115, w * 0.94, w * 0.94], [FORE - 0.08, w * 0.9, w * 0.9]], cuff, { n: 8, turn: ALONG });
  return b.loft([[FORE - 0.085, w * 0.74, w * 0.74], [FORE - 0.055, w, w * 0.92], [FORE + 0.01, w * 1.04, w * 0.96], [FORE + 0.034, w * 0.74, w * 0.7]], glove, { n: 8, square: 0.6, turn: ALONG });
}

function face(b, skin, { w = 1 } = {}) {
  b.loft([[-0.13, 0.03 * w, 0.03, 0, -0.03], [-0.11, 0.058 * w, 0.064, 0, -0.02], [-0.06, 0.08 * w, 0.09, 0, -0.008], [0, 0.089 * w, 0.1], [0.055, 0.088 * w, 0.1],
    [0.1, 0.068 * w, 0.08], [0.128, 0.026 * w, 0.03]], skin, { n: 10 });
  b.loft([[-0.036, 0.016, 0.016, 0, -0.105], [-0.014, 0.012, 0.012, 0, -0.103], [0.018, 0.006, 0.006, 0, -0.097]], skin, { n: 5 }); // nose
  return b.box([0, -0.074, -0.086], [0.038, 0.007, 0.012], 0x7d4a40);
}

function eyes(b, brow, y = 0.012) {
  for (const s of [-1, 1]) {
    b.box([s * 0.035, y, -0.093], [0.024, 0.012, 0.012], 0x1d1a1c, { turn: [0, -s * 0.35, 0] });
    b.box([s * 0.036, y + 0.02, -0.094], [0.034, 0.007, 0.014], brow, { turn: [0, -s * 0.35, s * 0.1] });
  }
  return b;
}

/** Half a hem, hung on a thigh: closed while the legs stand together, open over the stride. side: -1 left, 1 right. */
function hem(b, side, { hex, edge, length, wide, deep, waist, depth }) {
  return b.loft([[-length, wide, deep, 0, 0.002, edge], [-length + 0.02, wide, deep, 0, 0.002], [-0.03, waist, depth], [0.015, waist * 0.9, depth * 0.88]], hex,
    { n: 10, square: 0.8, half: side, at: [-side * 0.1, 0, 0] });
}

/** Two straps over the shoulders, front and back. */
function straps(b, hex, x, front, back) {
  for (const s of [-1, 1]) {
    b.box([s * x, 0.53, -front], [0.034, 0.24, 0.02], hex, { turn: [-0.16, 0, 0] });
    b.box([s * x, 0.655, -front * 0.35], [0.034, 0.02, front * 1.1], hex, { turn: [0.28, 0, 0] });
    b.box([s * x, 0.6, back * 0.86], [0.034, 0.16, 0.02], hex, { turn: [0.3, 0, 0] });
  }
  return b;
}

// ---- the five ----

const DARK = 0x2b2f36, SOLE = 0x1c1e22;

const SHAPES = {
  // Slight and quick: a climbing helmet with wrap glasses, a close shell, a flat pack, knee panels, running shoes.
  courier() {
    const SHELL = 0x7c8f70, PANEL = 0x465044, TROUSER = 0x2f343f, LIT = 0xf6cf2f, SKIN = 0xc18a63;
    const upperLeg = thigh(new Brush(), TROUSER, 1.2).loft([[-0.4, 0.05, 0.012, 0, -0.063], [-0.34, 0.056, 0.02, 0, -0.064], [-0.14, 0.066, 0.024, 0, -0.082], [-0.08, 0.05, 0.012, 0, -0.092]], PANEL, { n: 8, square: 0.6 }).build();
    const lowerLeg = shoe(kneePad(calf(new Brush(), TROUSER, 1.28), PANEL, 1.2), { hex: SHELL, sole: LIT, top: -0.4, w: 0.98, line: DARK }).build();
    const hips = pelvis(TROUSER, 0.186, 0.134).box([-0.18, -0.045, 0.02], [0.05, 0.09, 0.1], DARK).build();
    const t = trunk(new Brush(), { hex: SHELL, belt: DARK, w: 0.186, c: 0.222, d: 0.16, at: 0.2, yoke: SHELL });
    t.loft([[0.1, 0.115, 0.02, 0, -0.121], [0.36, 0.14, 0.024, 0, -0.141], [0.5, 0.11, 0.02, 0, -0.144]], PANEL, { n: 8, square: 0.6 });
    t.box([0, 0.34, -0.164], [0.012, 0.5, 0.012], LIT); // the zip
    t.loft([[0.655, 0.098, 0.096, 0, 0.004, DARK], [0.73, 0.082, 0.086, 0, 0.004], [0.77, 0.08, 0.086, 0, 0.006]], SHELL, { n: 12 }); // collar
    straps(t, DARK, 0.115, 0.152, 0.154).box([0, 0.44, -0.162], [0.24, 0.02, 0.016], DARK);
    t.loft([[0.12, 0.1, 0.036, 0, 0.165], [0.17, 0.125, 0.052, 0, 0.17], [0.5, 0.13, 0.056, 0, 0.172], [0.57, 0.1, 0.034, 0, 0.158]], DARK, { n: 8, square: 0.55 }); // the pack
    t.box([0, 0.34, 0.226], [0.034, 0.3, 0.012], LIT).box([0, 0.22, 0.222], [0.2, 0.018, 0.014], PANEL).box([0, 0.46, 0.226], [0.2, 0.018, 0.014], PANEL);
    const h = face(new Brush(), SKIN, { w: 0.95 });
    h.loft([[-0.09, 0.08, 0.066, 0, 0.046], [0.0, 0.11, 0.1, 0, 0.032], [0.036, 0.117, 0.127, 0, 0.008], [0.082, 0.106, 0.117, 0, 0.008], [0.122, 0.075, 0.085, 0, 0.01], [0.142, 0.024, 0.028, 0, 0.01]], SHELL, { n: 12 });
    h.box([0, 0.128, 0.01], [0.03, 0.03, 0.15], LIT).box([-0.06, 0.1, 0.012], [0.022, 0.024, 0.13], DARK, { turn: [0, 0, 0.6] }).box([0.06, 0.1, 0.012], [0.022, 0.024, 0.13], DARK, { turn: [0, 0, -0.6] });
    h.loft([[-0.018, 0.093, 0.108, 0, -0.004], [0.004, 0.097, 0.114, 0, -0.004], [0.032, 0.095, 0.11, 0, -0.004]], 0x23262c, { n: 12 }); // the glasses, round to the ears
    h.box([0.03, 0.014, -0.1155], [0.03, 0.008, 0.006], LIT, { turn: [0, -0.25, 0.2] });
    for (const s of [-1, 1]) h.box([s * 0.083, -0.06, -0.01], [0.01, 0.1, 0.014], DARK, { turn: [0.25, 0, s * 0.3] });
    const upper = upperArm(new Brush(), SHELL, 0.054, 0.042).loft([[0.1, 0.0565, 0.0565], [0.125, 0.0565, 0.0565]], LIT, { n: 8, turn: ALONG }).build();
    const lower = hand(foreArm(new Brush(), SHELL, 0.044, 0.03), DARK, 0.038, PANEL).build();
    return { thighs: [upperLeg, upperLeg], shins: [lowerLeg, lowerLeg], hips, torso: t, head: h.build(), neck: DARK, uppers: [upper, upper], lowers: [lower, lower], shoulder: 0.197, glove: DARK, sleeve: SHELL, band: LIT };
  },

  // Far out and patient: a short-peaked cap with a headset, a hip-long anorak, a chest harness, a bolt case, shin guards.
  surveyor() {
    const COAT = 0x4a5f78, DEEP = 0x2f3d4e, TROUSER = 0x34383f, GUARD = 0x2d3238, LIT = 0x79c4f7, SKIN = 0xddb08d, HAIR = 0x4a382b;
    const thighs = [-1, 1].map((s) => hem(thigh(new Brush(), TROUSER, 1.12), s, { hex: COAT, edge: DEEP, length: 0.16, wide: 0.21, deep: 0.164, waist: 0.2, depth: 0.148 }).build());
    const shin = shoe(calf(new Brush(), TROUSER, 1.22), { hex: GUARD, sole: SOLE, top: -0.33, w: 1.06 });
    shin.loft([[-0.37, 0.036, 0.02, 0, -0.05], [-0.3, 0.05, 0.026, 0, -0.056], [-0.1, 0.06, 0.03, 0, -0.06], [0.0, 0.056, 0.026, 0, -0.058], [0.05, 0.03, 0.012, 0, -0.055]], DEEP, { n: 8, square: 0.7 }).box([0, -0.2, -0.088], [0.016, 0.2, 0.012], LIT);
    const leg = shin.build();
    const hips = pelvis(COAT, 0.172, 0.122).build();
    const t = trunk(new Brush(), { hex: COAT, belt: DEEP, w: 0.194, c: 0.222, d: 0.16, at: 0.202, yoke: DEEP });
    straps(t, GUARD, 0.1, 0.157, 0.156);
    t.loft([[0.29, 0.222, 0.162, 0, 0], [0.33, 0.224, 0.164, 0, 0]], GUARD, { n: 12, square: 0.8 }); // the harness's band
    t.box([-0.09, 0.3, -0.182], [0.075, 0.11, 0.05], GUARD).box([0.0, 0.3, -0.184], [0.075, 0.11, 0.05], GUARD).box([0.09, 0.31, -0.18], [0.07, 0.085, 0.046], DEEP);
    t.box([0.09, 0.33, -0.206], [0.03, 0.012, 0.008], LIT);
    t.loft([[0.65, 0.108, 0.104, 0, 0.0], [0.69, 0.116, 0.112, 0, -0.004], [0.755, 0.09, 0.094]], GUARD, { n: 10 }); // the neck tube
    const lean = { at: [-0.035, 0.36, 0.198], turn: [0, 0, 0.2] };
    t.loft([[-0.27, 0.052, 0.036], [-0.25, 0.066, 0.047], [0.24, 0.07, 0.05, 0, 0, LIT], [0.27, 0.066, 0.046]], GUARD, { n: 8, square: 0.55, ...lean }); // the bolt case
    for (const [x, high] of [[-0.125, 0.665], [-0.1, 0.685], [-0.072, 0.67]]) t.box([x, high, 0.198], [0.014, 0.075, 0.03], LIT, { turn: [0, 0, 0.2] });
    t.box([-0.03, 0.3, 0.248], [0.13, 0.026, 0.014], DEEP, { turn: [0, 0, 0.2] }).box([-0.06, 0.46, 0.25], [0.13, 0.026, 0.014], DEEP, { turn: [0, 0, 0.2] });
    const h = eyes(face(new Brush(), SKIN), HAIR);
    h.loft([[-0.133, 0.034, 0.034, 0, -0.03], [-0.11, 0.062, 0.068, 0, -0.02], [-0.062, 0.083, 0.093, 0, -0.008]], 0x8d7060, { n: 10 }); // stubble
    h.loft([[-0.095, 0.074, 0.054, 0, 0.05], [-0.01, 0.102, 0.092, 0, 0.034], [0.05, 0.102, 0.108, 0, 0.012]], HAIR, { n: 6 });
    h.loft([[0.034, 0.108, 0.12, 0, 0.002, GUARD], [0.056, 0.109, 0.121, 0, 0.002], [0.106, 0.094, 0.104, 0, 0.002], [0.142, 0.046, 0.052, 0, 0.002]], DEEP, { n: 10 });
    h.loft([[0, 0.066, 0.05, 0, -0.105], [0.01, 0.062, 0.046, 0, -0.105]], GUARD, { n: 10, square: 0.8, at: [0, 0.034, 0], turn: [0.12, 0, 0] }); // the peak
    for (const s of [-1, 1]) h.loft([[0, 0.032, 0.036], [0.022, 0.028, 0.032], [0.028, 0.016, 0.018, 0, 0]], GUARD, { n: 8, at: [s * 0.1, -0.008, 0.008], turn: [0, 0, -s * Math.PI / 2] });
    h.box([-0.128, -0.008, 0.008], [0.006, 0.022, 0.022], LIT).loft([[0.0, 0.112, 0.012, 0, 0.012], [0.07, 0.111, 0.012, 0, 0.012], [0.13, 0.068, 0.012, 0, 0.012], [0.151, 0.024, 0.01, 0, 0.012]], GUARD, { n: 6, square: 0.6 }).box([-0.074, -0.066, -0.06], [0.01, 0.01, 0.1], GUARD, { turn: [0.25, 0.35, 0] });
    const upper = upperArm(new Brush(), COAT, 0.059, 0.046).build();
    const fore = () => hand(foreArm(new Brush(), COAT, 0.048, 0.033), GUARD, 0.04);
    const bracer = fore().loft([[0.06, 0.052, 0.052], [0.22, 0.042, 0.042]], GUARD, { n: 8, turn: ALONG }).loft([[0.12, 0.0505, 0.0505], [0.135, 0.0495, 0.0495]], LIT, { n: 8, turn: ALONG }).build();
    return { thighs, shins: [leg, leg], hips, torso: t, head: h.build(), neck: GUARD, uppers: [upper, upper], lowers: [bracer, fore().build()], shoulder: 0.2, glove: GUARD, sleeve: COAT, band: LIT };
  },

  // Heavy and sealed: a round helmet with a wide window and two filters, pale plates over deep blue, two canisters.
  fogger() {
    const SUIT = 0x2f3d5c, DEEP = 0x232c42, PLATE = 0xded8c8, METAL = 0x767d88, GLASS = 0x141a26, LIT = 0xfff3c4;
    const leg = thigh(new Brush(), SUIT, 1.13).loft([[-0.36, 0.05, 0.02, 0, -0.078], [-0.3, 0.068, 0.026, 0, -0.086], [-0.12, 0.074, 0.03, 0, -0.096], [-0.06, 0.05, 0.02, 0, -0.098]], PLATE, { n: 8, square: 0.6 }).build();
    const shin = shoe(kneePad(calf(new Brush(), SUIT, 1.2), METAL, 1.25), { hex: DEEP, sole: SOLE, top: -0.27, w: 1.26 })
      .loft([[-0.27, 0.082, 0.096, 0, 0.007], [-0.24, 0.083, 0.098, 0, 0.007]], METAL, { n: 10 }).build();
    const hips = pelvis(SUIT, 0.192, 0.136).box([-0.2, -0.05, 0.0], [0.05, 0.12, 0.13], DEEP).box([0.2, -0.05, 0.0], [0.05, 0.12, 0.13], DEEP).build();
    const t = trunk(new Brush(), { hex: SUIT, belt: METAL, w: 0.192, c: 0.226, d: 0.156, at: 0.205 });
    t.loft([[0.27, 0.12, 0.024, 0, -0.138], [0.32, 0.168, 0.034, 0, -0.142], [0.54, 0.176, 0.034, 0, -0.14], [0.61, 0.12, 0.022, 0, -0.118]], PLATE, { n: 8, square: 0.55 }); // breast plate
    t.loft([[0.09, 0.12, 0.022, 0, -0.128], [0.13, 0.145, 0.028, 0, -0.132], [0.25, 0.15, 0.026, 0, -0.135]], METAL, { n: 6, square: 0.55 });
    t.box([0, 0.45, -0.178], [0.1, 0.028, 0.012], LIT).box([-0.1, 0.36, -0.178], [0.034, 0.05, 0.02], METAL);
    t.loft([[0.62, 0.142, 0.13, 0, 0.004], [0.66, 0.15, 0.138, 0, 0.004], [0.735, 0.115, 0.108, 0, 0.004]], METAL, { n: 12 }); // the collar ring
    for (const s of [-1, 1]) { // the canisters and their hoses
      const at = { at: [s * 0.088, 0.33, 0.196] };
      t.loft([[-0.25, 0.05, 0.05], [-0.225, 0.066, 0.062], [0.1, 0.066, 0.062, 0, 0, LIT], [0.13, 0.066, 0.062], [0.2, 0.066, 0.062], [0.25, 0.034, 0.034]], PLATE, { n: 8, ...at });
      t.loft([[0, 0.014, 0.014], [0.14, 0.014, 0.014]], DEEP, { n: 4, at: [s * 0.088, 0.62, 0.18], turn: [-1.0, 0, s * 0.35] });
    }
    t.box([0, 0.24, 0.2], [0.24, 0.034, 0.09], METAL).box([0, 0.48, 0.2], [0.24, 0.034, 0.09], METAL);
    const h = new Brush();
    h.loft([[-0.135, 0.07, 0.07], [-0.1, 0.112, 0.112], [-0.045, 0.134, 0.134], [0.015, 0.14, 0.14], [0.07, 0.124, 0.124], [0.115, 0.086, 0.086], [0.142, 0.03, 0.03]], PLATE, { n: 11 });
    h.loft([[-0.036, 0.1, 0.05, 0, -0.096], [-0.022, 0.116, 0.054, 0, -0.096], [0.044, 0.114, 0.052, 0, -0.092], [0.058, 0.096, 0.046, 0, -0.088]], METAL, { n: 12, square: 0.7 });
    h.loft([[-0.022, 0.092, 0.05, 0, -0.103], [0.044, 0.09, 0.048, 0, -0.099]], GLASS, { n: 10, square: 0.7 });
    h.box([0, 0.012, -0.152], [0.12, 0.009, 0.006], LIT); // a dim lamp line behind the glass
    for (const s of [-1, 1]) h.loft([[-0.01, 0.036, 0.036, 0, 0, METAL], [0.022, 0.036, 0.036], [0.03, 0.024, 0.024]], DEEP, { n: 9, at: [s * 0.066, -0.082, -0.1], turn: [-Math.PI / 2, 0, -s * 0.5] });
    h.box([0, 0.125, 0.01], [0.034, 0.03, 0.15], METAL);
    const upper = upperArm(new Brush(), SUIT, 0.066, 0.054).loft([[-0.03, 0.05, 0.05], [0.0, 0.074, 0.074], [0.11, 0.075, 0.075], [0.13, 0.064, 0.064]], PLATE, { n: 8, turn: ALONG }).build();
    const lower = hand(foreArm(new Brush(), SUIT, 0.055, 0.04), DEEP, 0.046, METAL).loft([[0.05, 0.06, 0.06], [0.2, 0.051, 0.051]], PLATE, { n: 8, turn: ALONG }).build();
    return { thighs: [leg, leg], shins: [shin, shin], hips, torso: t, head: h.build(), neck: DEEP, uppers: [upper, upper], lowers: [lower, lower], shoulder: 0.205, glove: DEEP, sleeve: SUIT, band: PLATE };
  },

  // First to whoever is down: a light field jacket, cropped hair and a headset, a square pack with lit cells.
  medic() {
    const JACKET = 0xb9bfc4, SEAM = 0x7e878f, TROUSER = 0x343a47, PACK = 0x444c59, LIT = 0xff5fb0, GLOW = 0xffc4e2, SKIN = 0x84543a, HAIR = 0x1f1a1b;
    const plain = () => thigh(new Brush(), TROUSER, 1.18);
    const rig = plain().box([0.096, -0.2, 0.0], [0.044, 0.17, 0.12], PACK).box([0.12, -0.17, 0.0], [0.008, 0.024, 0.07], LIT)
      .loft([[-0.25, 0.1, 0.111], [-0.225, 0.102, 0.113]], PACK, { n: 10 }).build();
    const shin = shoe(kneePad(calf(new Brush(), TROUSER, 1.24), SEAM, 1.2), { hex: PACK, sole: SOLE, top: -0.34, w: 1.04, line: SEAM }).build();
    const hips = pelvis(TROUSER, 0.19, 0.136).box([-0.185, -0.04, -0.02], [0.05, 0.09, 0.1], PACK).build();
    const t = trunk(new Brush(), { hex: JACKET, belt: PACK, w: 0.19, c: 0.222, d: 0.16, at: 0.2 });
    t.loft([[0.042, 0.199, 0.142], [0.1, 0.197, 0.14], [0.105, 0.187, 0.132]], SEAM, { n: 12, square: 0.8 }); // the jacket's ribbed hem
    t.box([0.035, 0.36, -0.16], [0.012, 0.5, 0.014], SEAM, { turn: [0, 0, -0.06] });
    for (const s of [-1, 1]) t.box([s * 0.1, 0.42, -0.155], [0.085, 0.1, 0.022], SEAM, { turn: [0, -s * 0.18, 0] }).box([s * 0.1, 0.475, -0.159], [0.09, 0.022, 0.026], JACKET, { turn: [0, -s * 0.18, 0] });
    t.box([0.1, 0.415, -0.169], [0.034, 0.034, 0.01], LIT, { turn: [0, -0.18, 0.785] }); // a plain lozenge
    straps(t, PACK, 0.135, 0.146, 0.152);
    t.loft([[0.65, 0.1, 0.098, 0, 0.004], [0.72, 0.09, 0.092, 0, 0.004], [0.75, 0.088, 0.09, 0, 0.006]], SEAM, { n: 12 });
    t.box([0, 0.34, 0.19], [0.31, 0.42, 0.12], PACK, { soft: 0.18 }).box([0, 0.51, 0.196], [0.29, 0.05, 0.125], SEAM, { soft: 0.2 }); // the pack
    for (const x of [-0.09, 0, 0.09]) t.loft([[-0.095, 0.03, 0.026, 0, 0, SEAM], [-0.075, 0.03, 0.026, 0, 0, LIT], [-0.055, 0.028, 0.024, 0, 0, GLOW], [0.055, 0.028, 0.024, 0, 0, LIT], [0.075, 0.03, 0.026, 0, 0, SEAM], [0.09, 0.03, 0.026]], SEAM, { n: 6, at: [x, 0.33, 0.25] });
    const h = eyes(face(new Brush(), SKIN, { w: 0.95 }), HAIR);
    h.loft([[-0.09, 0.07, 0.05, 0, 0.05], [-0.02, 0.102, 0.09, 0, 0.034], [0.05, 0.106, 0.108, 0, 0.018], [0.09, 0.098, 0.112, 0, 0.004], [0.128, 0.066, 0.08, 0, 0.002], [0.146, 0.02, 0.024]], HAIR, { n: 10 });
    h.loft([[0.066, 0.08, 0.03, 0.008, -0.078], [0.1, 0.078, 0.04, 0.006, -0.068], [0.128, 0.05, 0.04, 0, -0.04]], HAIR, { n: 10 }); // swept from the brow
    for (const s of [-1, 1]) h.loft([[0, 0.03, 0.034], [0.022, 0.027, 0.03], [0.026, 0.014, 0.016]], SEAM, { n: 8, at: [s * 0.1, -0.006, 0.008], turn: [0, 0, -s * Math.PI / 2] });
    h.loft([[-0.012, 0.11, 0.014, 0, 0.01], [0.09, 0.112, 0.014, 0, 0.01], [0.142, 0.064, 0.014, 0, 0.01], [0.155, 0.03, 0.012, 0, 0.01]], SEAM, { n: 8, square: 0.6 }); // the headset's bow
    h.box([0.129, -0.006, 0.008], [0.006, 0.02, 0.02], LIT).box([0.072, -0.064, -0.06], [0.01, 0.01, 0.1], SEAM, { turn: [0.25, -0.35, 0] });
    const upper = upperArm(new Brush(), JACKET, 0.057, 0.044), band = upperArm(new Brush(), JACKET, 0.057, 0.044).loft([[0.1, 0.0605, 0.0605], [0.165, 0.0585, 0.0585]], LIT, { n: 8, turn: ALONG });
    const lower = hand(foreArm(new Brush(), JACKET, 0.046, 0.033), PACK, 0.038, SEAM).build();
    return { thighs: [plain().build(), rig], shins: [shin, shin], hips, torso: t, head: h.build(), neck: SKIN, uppers: [band.build(), upper.build()], lowers: [lower, lower], shoulder: 0.196, glove: PACK, sleeve: JACKET, band: LIT };
  },

  // In first: broad, a charcoal coverall under a harness, an angular heat visor, long gauntlets, a fuel bottle and hose.
  burner() {
    const SUIT = 0x30333d, DEEP = 0x22242b, PANEL = 0x565b68, METAL = 0x8a8784, LIT = 0xff8a2a, GLASS = 0x1b1719;
    const leg = thigh(new Brush(), SUIT, 1.08).box([0.098, -0.24, 0], [0.034, 0.15, 0.12], DEEP).box([-0.098, -0.24, 0], [0.034, 0.15, 0.12], DEEP).build();
    const shin = shoe(kneePad(calf(new Brush(), SUIT, 1.12), PANEL, 1.2), { hex: DEEP, sole: SOLE, top: -0.24, w: 1.16 })
      .loft([[-0.292, 0.078, 0.092, 0, 0.01], [-0.268, 0.08, 0.095, 0, 0.01]], LIT, { n: 8 }).build();
    const hips = pelvis(SUIT, 0.19, 0.134).box([0.2, -0.05, 0.0], [0.046, 0.11, 0.12], PANEL).build();
    const t = trunk(new Brush(), { hex: SUIT, belt: PANEL, w: 0.18, c: 0.232, d: 0.154, at: 0.208, yoke: PANEL });
    straps(t, DEEP, 0.115, 0.15, 0.152);
    t.loft([[0.16, 0.1, 0.022, 0, -0.128], [0.2, 0.13, 0.03, 0, -0.134], [0.42, 0.15, 0.034, 0, -0.146], [0.5, 0.12, 0.024, 0, -0.142]], DEEP, { n: 8, square: 0.55 });
    t.box([0, 0.41, -0.182], [0.2, 0.016, 0.012], LIT).box([0, 0.27, -0.176], [0.13, 0.09, 0.03], PANEL).box([0, 0.02, -0.142], [0.07, 0.05, 0.02], METAL);
    t.loft([[0.65, 0.12, 0.116, 0, 0.004], [0.71, 0.112, 0.108, 0, 0.004], [0.765, 0.104, 0.102, 0, 0.012]], DEEP, { n: 12 }); // the neck guard
    t.loft([[-0.2, 0.05, 0.05], [-0.17, 0.076, 0.07], [-0.1, 0.078, 0.072, 0, 0, LIT], [-0.075, 0.078, 0.072], [0.12, 0.078, 0.072], [0.17, 0.05, 0.05], [0.21, 0.024, 0.024]], METAL, { n: 12, at: [0, 0.34, 0.192], turn: [0, 0, 0.72] }); // the bottle, aslant
    t.box([0, 0.34, 0.262], [0.05, 0.3, 0.016], DEEP, { turn: [0, 0, -0.85] });
    t.loft([[0, 0.015, 0.015], [0.16, 0.015, 0.015]], DEEP, { n: 6, at: [-0.135, 0.5, 0.18], turn: [-0.75, 0, 0.25] });
    const h = face(new Brush(), 0xa8704f, { w: 1.02 });
    h.loft([[-0.09, 0.07, 0.05, 0, 0.045], [-0.03, 0.1, 0.082, 0, 0.026], [0.04, 0.108, 0.112, 0, 0.004], [0.085, 0.096, 0.104, 0, 0.004], [0.122, 0.066, 0.074, 0, 0.004], [0.14, 0.02, 0.024]], DEEP, { n: 12 });
    for (const s of [-1, 1]) { // the visor: two planes that meet in a keel
      h.box([s * 0.05, -0.018, -0.107], [0.112, 0.15, 0.022], PANEL, { turn: [0.06, -s * 0.52, 0] });
      h.box([s * 0.052, 0.006, -0.121], [0.09, 0.062, 0.01], GLASS, { turn: [0.06, -s * 0.52, 0] });
      h.box([s * 0.054, 0.004, -0.1275], [0.066, 0.008, 0.006], LIT, { turn: [0.06, -s * 0.52, s * 0.16] });
      h.box([s * 0.104, -0.004, -0.02], [0.016, 0.05, 0.13], METAL);
    }
    h.box([0, -0.07, -0.142], [0.044, 0.026, 0.014], DEEP).box([0, 0.12, 0.01], [0.026, 0.034, 0.17], PANEL);
    const upper = upperArm(new Brush(), SUIT, 0.066, 0.052).loft([[0.14, 0.066, 0.066], [0.16, 0.065, 0.065]], LIT, { n: 8, turn: ALONG }).build();
    const fore = () => hand(foreArm(new Brush(), SUIT, 0.052, 0.04), DEEP, 0.046, DEEP)
      .loft([[0.03, 0.058, 0.058, 0, 0, LIT], [0.05, 0.066, 0.066, 0, 0, LIT], [0.075, 0.066, 0.066], [0.27, 0.05, 0.05]], PANEL, { n: 8, turn: ALONG });
    return { thighs: [leg, leg], shins: [shin, shin], hips, torso: t, head: h.build(), neck: DEEP, uppers: [upper, upper], lowers: [fore().build(), fore().build()], shoulder: 0.208, glove: DEEP, sleeve: PANEL, band: LIT };
  },
};

const made = new Map();

/** The shapes of one of the five (0 to 4), made once and shared: never dispose of them. */
export function folkShapes(k) {
  let s = made.get(k);
  if (s) return s;
  s = SHAPES[FOLK[k]]();
  // The torso is one metre tall about its middle, as the figure wants it; it stretches it to the hit box again.
  const p = s.torso.position;
  for (let i = 1; i < p.length; i += 3) p[i] = p[i] / SPAN - 0.5;
  s.torso = s.torso.build();
  s.neck = new Brush().loft([[-0.5, 0.062, 0.066], [0.5, 0.05, 0.054]], s.neck, { n: 8, open: true }).build();
  made.set(k, s);
  return s;
}

/**
 * The whole body in one geometry, each part bound to one bone: one draw instead of twelve. The order of the parts is that of
 * bonesOf.
 */
function folkSkin(k) {
  const s = folkShapes(k);
  if (s.skin) return s.skin;
  const parts = [...s.thighs, ...s.shins, s.hips, s.torso, s.neck, s.head, ...s.uppers, ...s.lowers], out = { position: [], normal: [], color: [], edgeNormal: [], skinIndex: [] };
  parts.forEach((g, bone) => {
    closeNormals(g);
    const flat = g === s.torso ? SPAN * SPAN : 1; // the torso's bone squeezes it: its normals are readied for that
    for (const name of ["position", "normal", "color", "edgeNormal"]) {
      const a = g.attributes[name].array;
      for (let i = 0; i < a.length; i++) out[name].push(i % 3 === 1 && (name === "normal" || name === "edgeNormal") ? a[i] / flat : a[i]);
    }
    for (let i = 0; i < g.attributes.position.count; i++) out.skinIndex.push(bone, 0, 0, 0);
  });
  const g = new THREE.BufferGeometry(), count = out.position.length / 3;
  for (const name of ["position", "normal", "color", "edgeNormal"]) g.setAttribute(name, new THREE.Float32BufferAttribute(out[name], 3));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(out.skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(Array.from({ length: 4 * count }, (_, i) => (i % 4 ? 0 : 1)), 4));
  s.edge = edgeOf(g);
  return (s.skin = g);
}

/** The skin's shape for its edge: every corner once, with only what the edge needs, so that it costs a fraction of the body. */
function edgeOf(skin) {
  const { position: p, edgeNormal: n, skinIndex: b } = skin.attributes, at = new Map(), index = [], out = { position: [], edgeNormal: [], skinIndex: [], skinWeight: [] };
  for (let i = 0; i < p.count; i++) {
    const key = `${b.getX(i)},${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    if (!at.has(key)) {
      at.set(key, at.size);
      out.position.push(p.getX(i), p.getY(i), p.getZ(i));
      out.edgeNormal.push(n.getX(i), n.getY(i), n.getZ(i));
      out.skinIndex.push(b.getX(i), 0, 0, 0);
      out.skinWeight.push(1, 0, 0, 0);
    }
    index.push(at.get(key));
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(index);
  for (const name of ["position", "edgeNormal", "skinWeight"]) g.setAttribute(name, new THREE.Float32BufferAttribute(out[name], name === "skinWeight" ? 4 : 3));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(out.skinIndex, 4));
  return g;
}

const REACH = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.4); // the body in any pose, also lying: to leave out who is not in the picture

/** Gives an armed figure the body of one of the five; may be called again when its player takes another kit. */
export function wear(figure, k) {
  if (figure.folk === k || !FOLK[k]) return;
  const s = folkShapes(k);
  figure.folk = k;
  if (!figure.belt) {
    figure.belt = new THREE.Mesh(s.hips, figure.material);
    figure.hips.add(figure.belt);
  }
  const bare = (o) => o.children.find((c) => c.isMesh && c.name !== "edge"); // a leg's bone holds its shape
  figure.belt.geometry = s.hips;
  figure.legs.forEach((leg, i) => {
    bare(leg.hip).geometry = s.thighs[i];
    bare(leg.knee).geometry = s.shins[i];
  });
  figure.torso.geometry = s.torso;
  figure.neck.geometry = s.neck;
  figure.head.geometry = s.head;
  figure.arms.forEach((arm, i) => {
    arm.upper.geometry = s.uppers[i];
    arm.lower.geometry = s.lowers[i];
  });
  figure.shoulder = s.shoulder;
  figure.shoulderDrop = 0.034; // the joint in the middle of the jacket's cap
  figure.elbowOut = 0.24; // the elbows close to the body
  // The parts above hold the pose; what is drawn is the one skin over them.
  const bones = [...figure.legs.map((leg) => bare(leg.hip)), ...figure.legs.map((leg) => bare(leg.knee)), figure.belt, figure.torso, figure.neck, figure.head,
    ...figure.arms.map((arm) => arm.upper), ...figure.arms.map((arm) => arm.lower)];
  if (!figure.skin) {
    for (const bone of bones) if (bone !== figure.head) bone.visible = false;
    figure.head.material = new THREE.MeshBasicMaterial({ visible: false }); // the mark over it is its child and stays to be seen
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    figure.sides?.dye(material);
    figure.materials.push(material);
    figure.skin = new THREE.SkinnedMesh(folkSkin(k), material);
    figure.skin.name = "skin";
    figure.skin.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    figure.skin.boundingSphere = REACH;
    figure.root.add(figure.skin);
  }
  figure.skin.geometry = folkSkin(k);
  figure.skinEdge = s.edge;
  refitSide(figure);
}

// ---- in the first person: the same gloves and sleeves, and the weapons in the same paint ----

const CUFFS = { // what lies on each one's forearm: [from, to (m behind the wrist), how much over the sleeve, colour]
  courier: (s) => [[0.075, 0.09, 0.002, s.band]],
  surveyor: (s) => [[0.05, 0.21, 0.005, s.glove], [0.1, 0.115, 0.0075, s.band]],
  fogger: (s) => [[0.045, 0.075, 0.004, 0x767d88], [0.09, 0.26, 0.008, s.band]],
  medic: (s) => [[0.035, 0.06, 0.003, 0x7e878f], [0.11, 0.135, 0.002, s.band]],
  burner: (s) => [[0.03, 0.25, 0.009, s.sleeve], [0.075, 0.095, 0.012, s.band]],
};
const BEHIND = [Math.PI / 2, 0, 0]; // a form drawn upwards, laid along +Z, from the wrist to the elbow

function paint(geometry, swap) { // a shape of weaponmodels.js in other colours, with the brush's light and shade
  const b = new Brush(), from = new THREE.Color(), g = geometry;
  b.position = Array.from(g.attributes.position.array);
  b.normal = Array.from(g.attributes.normal.array);
  b.color = Array.from(g.attributes.color.array);
  for (const [a, to] of swap) {
    from.setHex(a);
    const hex = new THREE.Color(to);
    for (let i = 0; i < b.color.length; i += 3) {
      if (Math.abs(b.color[i] - from.r) + Math.abs(b.color[i + 1] - from.g) + Math.abs(b.color[i + 2] - from.b) < 1e-3) [b.color[i], b.color[i + 1], b.color[i + 2]] = [hex.r, hex.g, hex.b];
    }
  }
  return b.build();
}

/** One of the five's own hands: {right, knife, left, arm}, in the places of weaponmodels.js's hands. Shared like the bodies. */
export function folkHands(k) {
  const s = folkShapes(k);
  if (s.hands) return s.hands;
  const swap = [[BLACK, new THREE.Color(s.glove).multiplyScalar(0.62).getHex()], [GLOVE, s.glove]]; // the fingers a tone darker
  const arm = new Brush(), wide = (z) => 0.037 + 0.05 * z;
  arm.loft([[-0.012, 0.029, 0.029], [0.035, 0.0325, 0.0325]], s.glove, { n: 12, turn: BEHIND });
  arm.loft([[0.03, 0.037, 0.037], [0.036, 0.0395, 0.0395], [0.2, wide(0.2) + 0.001, wide(0.2)], [0.5, 0.062, 0.062]], FOLK[k] === "burner" ? 0x30333d : s.sleeve, { n: 12, turn: BEHIND });
  for (const [z0, z1, over, hex] of CUFFS[FOLK[k]](s)) arm.loft([[z0, wide(z0) + over, wide(z0) + over], [z1, wide(z1) + over, wide(z1) + over]], hex, { n: 12, turn: BEHIND });
  return (s.hands = { right: paint(rightHand(false), swap), knife: paint(rightHand(true), swap), left: paint(leftHand(), swap), arm: arm.build() });
}

const guns = new Map();

/** A weapon as weaponmodels.js has it, its black and silver with painted light and shade. */
export function paintedWeapon(id) {
  let g = guns.get(id);
  if (!g) {
    const m = weaponModel(id);
    guns.set(id, (g = { ...m, body: paint(m.body, []), mag: m.mag && paint(m.mag, []), bolt: m.bolt && paint(m.bolt, []) })); // `fine` stays as it is
  }
  return g;
}

/**
 * Who wears which body: a player with a kit the one of that kit, a player without (a bot) one that nobody else in the team
 * has, always the same one while the kits stay. kits: 0 to 4 or null by slot; teams: by slot.
 */
export function crewOf(kits, teams) {
  const out = kits.map((k) => (FOLK[k] ? k : null));
  for (const team of new Set(teams)) {
    const taken = new Set(out.filter((k, i) => teams[i] === team && k !== null));
    const left = FOLK.map((_, k) => (k + 2 * team) % FOLK.length).filter((k) => !taken.has(k));
    let next = 0;
    out.forEach((k, i) => {
      if (teams[i] === team && k === null) out[i] = left.length ? left[next++ % left.length] : i % FOLK.length;
    });
  }
  return out;
}

/** Triangles of one of the five, without what it holds. */
export function folkTriangles(k) {
  const s = folkShapes(k);
  return [...s.thighs, ...s.shins, ...s.uppers, ...s.lowers, s.hips, s.torso, s.neck, s.head].reduce((n, g) => n + g.attributes.position.count / 3, 0);
}
