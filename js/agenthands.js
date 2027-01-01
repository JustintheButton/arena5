// The five agents' abilities in the hands of the player whose eyes the camera is at (Jett, Sova, Omen, Sage, Phoenix): what
// is held while an ability takes the place of the gun (Jett's cloud and knives, Sova's drone and bow, Omen's shadow, Sage's
// orbs, Phoenix's fire), how it is raised while it is made ready, used, and let go. The abilities that need no hand (Jett's
// Updraft and Tailwind, Phoenix's Run it Back) are a short push of the left hand beside the gun.
//
// Like viewmodel.js it is a small scene of its own, drawn over the finished picture with the same narrow lens. The arms are the
// gun's (weaponmodels.js forearm), the hands are of its gloves with fingers that move, and the body behind them walks, turns and
// lands as the gun's does (viewmotion.js). Everything stays in the lower right, clear of the crosshair.
//
// It is told a player's row of frame.agents.players (core/include/arena/agents.h, write_agent_slots) and nothing else: the
// row's clocks say when a hand is ready and when a use is done; springs carry the hands there. Everything is built once
// (setup); a picture makes nothing new.
import * as THREE from "../vendor/three.module.js";
import { glowTexture, noiseTexture, puffSpriteTexture } from "./fxtex.js";
import { Spring, Springs, sampleTrack, smooth } from "./springs.js";
import { ViewMotion } from "./viewmotion.js";
import { KNIFE, RIFLE, SIDEARM } from "./weapons.js";
import { PlaceLight, gunMaterial, mirrorOf } from "./gunmetal.js";
import { folkHands } from "./townsfolk.js";
import { BLACK, BLADE, COAL, GLOVE, Pieces, SILVER, STEEL, forearm, weaponModel } from "./weaponmodels.js";

const FOV = 50; // degrees, up and down: viewmodel.js's
const INK = 0x0b0c0e;
const [JETT, SOVA, OMEN, SAGE, PHOENIX] = [0, 1, 2, 3, 4];
// A player's row.
const AGENT = 0;
const CHARGES = 1; // C, Q and E
const POINTS = 4;
const HELD = 8;
const READY = 9;
const WIND_INDEX = 10;
const WIND = 11;
const MODE = 12;
const SHOTS = 14;
const BITS = 18;
const DASHING = 1;
const STEERING = 8;
const BLAST_WINDING = 16;
const RUN = 3;

/** The colours of what glows: deep in its shade, its own, where it is brightest, and its light in the air (else its own). */
const HUES = {
  air: { deep: 0x7fa6c2, own: 0xbfd9ea, bright: 0xffffff },
  shock: { deep: 0x2a6fd6, own: 0x7cc4ff, bright: 0xeaf6ff },
  recon: { deep: 0x1b49b8, own: 0x3f8dff, bright: 0xbfe0ff },
  shadow: { deep: 0x150b28, own: 0x43237a, bright: 0xa47bff, glow: 0x5a2fb0 },
  jade: { deep: 0x0e6f78, own: 0x35b9b4, bright: 0xd8fffa },
  ice: { deep: 0x1b7fa8, own: 0x7fd6ea, bright: 0xf2fdff },
  heal: { deep: 0x0f7a45, own: 0x43d98a, bright: 0xe6ffe9 },
  life: { deep: 0x5f8a1e, own: 0xb9dd5a, bright: 0xfffbd0 },
  fire: { deep: 0xc93a12, own: 0xff8a1f, bright: 0xfff0b0 },
};

// ---- where the hands are ----
//
// Poses are [x, y, z, rx, ry, rz], metres from the eye and radians, turned Y then X then Z, as viewmotion.js has them: a hand
// lies open with its palm up and its fingers forward; a positive rx lifts the fingers, a positive ry turns them left, and a
// positive rz rolls the right hand's palm in and down.
const ELBOW_R = new THREE.Vector3(0.36, -0.36, -0.02); // the gun's (viewmodel.js)
const ELBOW_L = new THREE.Vector3(-0.2, -0.46, -0.06);
const PALM = [0.188, -0.192, -0.35, 0.42, 0.42, 0.16];
const BOW = [0.142, -0.13, -0.52, 0.14, 0.2, -0.9]; // tilted far over, so that it lies along the bottom of the picture
const GUIDE = [-0.02, 0.05, -0.07, 0.3, 0.05, 1.15]; // the hand that leads Cloudburst, from PALM
const LOW = [0.04, -0.27, 0.1, -0.6, 0.15, 0.2]; // out of sight, from any of them
/** The raise over the equip time: the hand is up at half of it, what it holds is whole a little before the end. */
const RAISE = [[0, ...LOW], [0.08, ...LOW], [0.5, 0.0, 0.016, -0.008, 0.1, 0.04, 0], [0.78, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]];
const FORMS = [0.34, 0.9]; // the shares of the equip time between which it forms
// While a use winds up (0 to 1)...
const WINDS = {
  throw: [[0, 0, 0, 0, 0, 0, 0], [0.7, 0.0, 0.012, 0.025, 0.22, -0.08, 0.1], [1, -0.004, 0.02, 0.012, 0.16, -0.06, 0.2]],
  crush: [[0, 0, 0, 0, 0, 0, 0], [0.7, -0.012, 0.03, 0, 0.12, 0, 0], [1, -0.02, 0.012, 0.02, 0, 0.05, 0.25]],
  lift: [[0, 0, 0, 0, 0, 0, 0], [1, -0.03, 0.075, -0.03, 0.12, 0.05, -0.05]],
  toss: [[0, 0, 0, 0, 0, 0, 0], [0.55, 0, -0.03, 0.04, -0.12, 0, 0], [1, 0, 0.03, -0.03, 0.15, 0, 0]],
};
// ...and after it, in seconds; then the hand goes down.
const AFTER = 0.34;
const AFTERS = {
  throw: [[0, -0.05, 0.075, -0.13, -0.3, 0.05, 1.9], [0.13, -0.07, 0.05, -0.15, -0.55, 0.1, 2.2], [0.34, -0.05, -0.05, -0.08, -0.75, 0.1, 2.0]],
  push: [[0, -0.03, 0.065, -0.12, 0.55, -0.05, 2.9], [0.2, -0.035, 0.07, -0.135, 0.5, -0.05, 2.95], [0.34, -0.02, 0.0, -0.06, 0.1, 0, 2.4]],
  crush: [[0, -0.02, 0, 0.02, -0.1, 0.05, 0.4], [0.34, -0.01, -0.06, 0.05, -0.3, 0.05, 0.4]],
  lift: [[0, -0.04, 0.1, -0.04, 0.2, 0.05, -0.1], [0.2, -0.04, 0.1, -0.04, 0.25, 0.05, -0.1], [0.34, 0, -0.02, 0, 0, 0, 0]],
  toss: [[0, -0.02, 0.08, -0.08, 0.35, 0.05, 0], [0.34, 0, -0.02, -0.02, 0, 0, 0]],
  loose: [[0, 0, 0, 0, 0, 0, 0], [0.34, 0, -0.02, 0.01, 0, 0, 0]],
  stay: [[0, 0, 0, 0, 0, 0, 0], [0.34, 0, -0.03, 0.02, -0.1, 0, 0]],
};
/** The fingers: how far each is closed (thumb, first, middle, ring, little: 0 straight, 1 shut) and how far they are apart. */
const FINGERS = {
  open: [0.3, 0.2, 0.17, 0.22, 0.3, 0.55],
  flat: [0.1, 0.06, 0.04, 0.06, 0.1, 0.8],
  claw: [0.5, 0.42, 0.36, 0.42, 0.5, 1],
  fist: [0.9, 1, 1, 1, 1, 0],
  pinch: [0.9, 0.5, 0.6, 0.76, 0.86, 0.1],
  grip: [0.75, 0.62, 0.62, 0.64, 0.68, 0], // round the bow
  hook: [0.5, 0.7, 0.7, 0.74, 0.95, 0], // on its string
};

/**
 * The four abilities of each agent: what is in the hand (null: nothing), its colour, its equip and windup times (agents.h, agents.cpp
 * HANDS), how it is used (WINDS, AFTERS), how the fingers hold it; and for an orb its size, what is round it (arcs that turn, rings,
 * wisps, motes) and what stands in its place (a crystal, a ball of ice).
 */
const ABILITIES = [
  { hold: "cloud", hue: "air", equip: 0, wind: 0, use: "throw", fingers: "open" },
  null, // Updraft and Tailwind: a push of the left hand (PUSHES)
  null,
  { hold: "knives", hue: "air", equip: 1.02, wind: 0, use: "stay", fingers: "open" },
  { hold: "drone", hue: "recon", equip: 0.9, wind: 0.25, use: "toss", fingers: "open" },
  { hold: "bow", arrow: "shock", hue: "shock", equip: 0.8, wind: 0, use: "loose" },
  { hold: "bow", arrow: "recon", hue: "recon", equip: 0.8, wind: 0, use: "loose" },
  { hold: "bow", arrow: "fury", hue: "shock", equip: 0.8, wind: 0, use: "loose" },
  { hold: "orb", hue: "shadow", size: 0.024, equip: 0.5, wind: 0.7, use: "crush", fingers: "claw", wisps: 12, arcs: 1 },
  { hold: "orb", hue: "shadow", size: 0.031, equip: 1.1, wind: 0, use: "throw", fingers: "claw", wisps: 20, arcs: 2 },
  { hold: "orb", hue: "shadow", size: 0.029, equip: 0.6, wind: 0, use: "lift", fingers: "open", wisps: 9, rings: 1 },
  { hold: "orb", hue: "shadow", size: 0.035, equip: 0.5, wind: 1.5, use: "crush", fingers: "claw", wisps: 24, arcs: 3 },
  { hold: "orb", hue: "jade", size: 0.032, equip: 0.8, wind: 0, use: "push", fingers: "open", core: "crystal", rings: 1 },
  { hold: "orb", hue: "ice", size: 0.026, equip: 0.5, wind: 0.5, use: "throw", fingers: "open", core: "ice" },
  { hold: "orb", hue: "heal", size: 0.029, equip: 0.5, wind: 0, use: "push", fingers: "open", motes: 9 },
  { hold: "orb", hue: "life", size: 0.031, equip: 0.8, wind: 2, use: "lift", fingers: "open", motes: 14, rings: 2 },
  { hold: "flame", hue: "fire", equip: 0.8, wind: 0, use: "push", fingers: "open" },
  { hold: "flame", ball: true, hue: "fire", equip: 0.8, wind: 0, use: "throw", fingers: "open" },
  { hold: "ball", hue: "fire", equip: 0.8, wind: 0, use: "throw", fingers: "pinch" },
  null, // Run it Back: a push
];

/**
 * The pushes of the left hand, in seconds, whole poses from the eye: it leaves the gun, gives the air (or the fire) its push, and goes
 * back. `go`: when the push goes; `ends`: when the hand is back on the gun.
 */
const PUSHES = {
  updraft: {
    hue: "air", go: 0.12, ends: 0.55,
    rows: [
      [0, 0.03, -0.1, -0.42, 0.5, 0.1, -2.7], [0.1, 0.03, -0.1, -0.42, 0.5, 0.1, -2.7],
      [0.24, 0.03, -0.185, -0.4, 0.1, 0.1, -2.9], [0.38, 0.04, -0.19, -0.4, 0.1, 0.1, -2.8],
    ],
  },
  tailwind: {
    hue: "air", go: 0.16, ends: 0.8,
    rows: [
      [0, 0.035, -0.15, -0.4, 0.5, -0.2, -0.2], [0.42, 0.035, -0.14, -0.4, 0.55, -0.2, -0.2],
      [0.6, 0.045, -0.165, -0.39, 0.3, -0.2, -0.5],
    ],
  },
  dash: {
    hue: "air", go: 0.02, ends: 0.42,
    rows: [
      [0, 0.01, -0.12, -0.48, 0.9, 0.1, -2.6], [0.1, 0.05, -0.16, -0.36, 0.4, -0.3, -2.2],
      [0.26, 0.09, -0.24, -0.26, 0, -0.4, -1.8],
    ],
  },
  run: {
    hue: "fire", go: 0.14, ends: 0.85,
    rows: [
      [0, 0.035, -0.15, -0.4, 0.5, -0.2, -0.2], [0.4, 0.035, -0.13, -0.4, 0.6, -0.2, -0.2],
      [0.58, 0.045, -0.16, -0.39, 0.3, -0.2, -0.5],
    ],
  },
};

const Z = new THREE.Vector3(0, 0, 1);

/** Ink lines along a shape's sharp edges, as the gun has them. */
function inked(geometry, material, ink) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 40), ink));
  return mesh;
}

// ---- the hand ----

const FINGER_AT = [0.029, 0.0098, -0.0096, -0.0284]; // across the palm: the first is on the thumb's side
const FINGER_LONG = [[0.042, 0.036], [0.046, 0.04], [0.043, 0.038], [0.034, 0.031]];

/** The palm and a finger's two bones, in the gun hands' colours: the wrist at the origin, the fingers along -Z, the palm up. */
function handShapes() {
  const palm = new Pieces();
  palm.slab([[-0.012, -0.013], [-0.012, 0.01], [0.03, 0.012], [0.078, 0.009], [0.088, 0.002], [0.086, -0.011], [0.03, -0.018]], 0.08, GLOVE,
    { bevel: 0.01 });
  palm.slab([[0.008, 0.008], [0.012, 0.017], [0.04, 0.016], [0.052, 0.008]], 0.03, GLOVE, { x: 0.024, bevel: 0.006 }); // the ball of the thumb
  const bone = (long, wide, tip) => {
    const p = new Pieces();
    const h = wide * 0.46;
    const end = tip ? [[long - 0.004, -h * 0.92], [long + 0.001, -h * 0.2]] : [[long + 0.002, -h * 0.92], [long + 0.001, -h * 0.9]];
    p.slab([[-0.004, h * 0.9], [-0.004, -h], ...end, [long - 0.003, h * 0.78]], wide, BLACK, { bevel: 0.0055 });
    return p.build();
  };
  return {
    palm: palm.build(),
    fingers: FINGER_LONG.map(([a, b], k) => [bone(a, k === 3 ? 0.0152 : 0.017, false), bone(b, k === 3 ? 0.0142 : 0.0158, true)]),
    thumb: [bone(0.042, 0.0195, false), bone(0.034, 0.018, true)],
  };
}

/** One hand with its forearm. The left one is the right one in a mirror. */
class Hand {
  constructor(rig, shapes, material, left) {
    this.root = new THREE.Group();
    this.root.rotation.order = "YXZ";
    this.root.add(new THREE.Mesh(shapes.palm, material));
    this.side = left ? -1 : 1;
    this.root.scale.x = this.side;
    this.joints = [];
    const finger = (bones, x, y, f, turn, long) => {
      const near = new THREE.Group();
      near.rotation.order = "YXZ";
      near.position.set(x, y, -f);
      near.rotation.y = turn;
      const far = new THREE.Group();
      far.position.set(0, 0, -long);
      near.add(new THREE.Mesh(bones[0], material), far);
      far.add(new THREE.Mesh(bones[1], material));
      this.root.add(near);
      this.joints.push({ near, far, turn });
    };
    finger(shapes.thumb, 0.036, 0.004, 0.034, -0.9, 0.042);
    shapes.fingers.forEach((bones, k) => finger(bones, FINGER_AT[k], 0, 0.084, 0, FINGER_LONG[k][0]));
    this.arm = new THREE.Mesh(undefined, material);
    rig.add(this.root, this.arm);
    this.bend = new Springs(6);
    this.bend.set(FINGERS.open);
    this.dir = new THREE.Vector3();
  }

  show(on) {
    this.root.visible = this.arm.visible = on;
  }

  /** The fingers toward a set of FINGERS. */
  fingers(target, response, dt) {
    const v = this.bend.step(target, response, 1, dt);
    const thumb = this.joints[0]; // it closes over the palm
    thumb.near.rotation.set(0.2 + 0.45 * v[0], thumb.turn * (1 - v[0]), -0.4 * v[0]);
    thumb.far.rotation.x = 0.15 + 0.35 * v[0];
    for (let k = 1; k < 5; k++) {
      this.joints[k].near.rotation.set(1.5 * v[k], (k - 2.4) * 0.17 * v[5], 0);
      this.joints[k].far.rotation.x = 0.06 + 1.75 * v[k];
    }
  }

  /** At a pose; the forearm runs from the wrist to the elbow. */
  place(pose, elbow) {
    this.root.position.set(pose[0], pose[1], pose[2]);
    this.root.rotation.set(pose[3], pose[4], pose[5]);
    this.reach(elbow);
  }

  /** The same, from a place and a turn. */
  placeAt(position, quaternion, elbow) {
    this.root.position.copy(position);
    this.root.quaternion.copy(quaternion);
    this.reach(elbow);
  }

  reach(elbow) {
    this.root.updateMatrix();
    this.arm.position.set(0, -0.003, 0.014).applyMatrix4(this.root.matrix);
    this.dir.copy(elbow).sub(this.arm.position).normalize();
    this.arm.quaternion.setFromUnitVectors(Z, this.dir);
  }
}

// ---- what glows ----

const ORB_VERTEX = /* glsl */ `
  varying vec3 vN;
  varying vec3 vE;
  varying vec3 vP;
  void main() {
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vE = -p.xyz;
    vP = position;
    gl_Position = projectionMatrix * p;
  }
`;
const ORB_FRAGMENT = /* glsl */ `
  uniform sampler2D noiseMap;
  uniform float time;
  uniform float lit;
  uniform vec3 deep;
  uniform vec3 own;
  uniform vec3 bright;
  varying vec3 vN;
  varying vec3 vE;
  varying vec3 vP;
  // A ball with something turning slowly inside it: two looks at a drifting noise, its rim and its heart lighter.
  void main() {
    float facing = clamp(dot(normalize(vN), normalize(vE)), 0.0, 1.0);
    float rim = 1.0 - facing;
    vec2 swirl = vec2(atan(vP.x, vP.z) * 0.159 + time * 0.05, vP.y * 0.35 - time * 0.07);
    float a = texture2D(noiseMap, swirl).r;
    float b = texture2D(noiseMap, swirl * 1.7 + vec2(a * 0.3, time * 0.05)).g;
    float inside = smoothstep(0.38, 0.62, 0.55 * a + 0.45 * b);
    vec3 c = mix(deep, own, inside);
    c = mix(c, bright, smoothstep(0.55, 0.95, rim) * 0.75);
    c = mix(c, bright, smoothstep(0.62, 0.72, b) * 0.5 * lit);
    c = mix(c, bright, pow(facing, 5.0) * 0.55 * lit);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A glowing ball: its body, and its light in the air round it. */
class Orb {
  constructor(rig) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: ORB_VERTEX, fragmentShader: ORB_FRAGMENT,
      uniforms: {
        noiseMap: { value: noiseTexture() }, time: { value: 0 }, lit: { value: 1 },
        deep: { value: new THREE.Color() }, own: { value: new THREE.Color() }, bright: { value: new THREE.Color() },
      },
    });
    this.root = new THREE.Group();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), this.material);
    this.halo = halo();
    this.root.add(this.ball, this.halo);
    rig.add(this.root);
  }

  tint(hue) {
    const u = this.material.uniforms;
    u.deep.value.copy(hue.deep);
    u.own.value.copy(hue.own);
    u.bright.value.copy(hue.bright);
    this.halo.material.color.copy(hue.glow);
  }

  /** At `at` with radius `size`; lit: how bright its heart is; glow: the size of its light, in radii, and how strong it is. */
  set(at, size, time, lit, glow, strength, body = true) {
    this.root.visible = size > 1e-4;
    if (!this.root.visible) return;
    this.root.position.copy(at);
    this.ball.visible = body;
    this.ball.scale.setScalar(size);
    this.halo.scale.setScalar(size * glow);
    this.halo.material.opacity = strength;
    this.material.uniforms.time.value = time;
    this.material.uniforms.lit.value = lit;
  }
}

/** Light in the air: a soft round picture that faces the eye. */
function halo() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false }));
  m.renderOrder = 1;
  return m;
}

/** Small soft pictures that face the eye, all of them one draw: mist, wisps, sparks. Placed anew in every picture. */
class Motes {
  constructor(rig, count, texture) {
    this.count = count;
    this.n = 0;
    const g = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(count * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.color = new THREE.BufferAttribute(new Float32Array(count * 16), 4).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(count * 8);
    const index = [];
    for (let k = 0; k < count; k++) {
      uv.set([0, 0, 1, 0, 1, 1, 0, 1], 8 * k);
      index.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k, 4 * k + 2, 4 * k + 3);
    }
    g.setAttribute("position", this.position);
    g.setAttribute("color", this.color);
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture, vertexColors: true, transparent: true, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    rig.add(this.mesh);
  }

  clear() {
    this.n = 0;
  }

  /** One of them: where, how large (half its width; `long` times that in height), how it is turned, its colour and how much of it shows. */
  put(x, y, z, size, turn, color, alpha, long = 1) {
    if (this.n >= this.count || !(alpha > 0.003)) return;
    const c = Math.cos(turn) * size;
    const s = Math.sin(turn) * size;
    const p = this.position.array;
    const q = this.color.array;
    let i = 12 * this.n;
    let j = 16 * this.n++;
    for (let k = 0; k < 4; k++) {
      const u = k === 1 || k === 2 ? 1 : -1;
      const v = k > 1 ? long : -long;
      p[i++] = x + u * c - v * s;
      p[i++] = y + u * s + v * c;
      p[i++] = z;
      q[j++] = color.r;
      q[j++] = color.g;
      q[j++] = color.b;
      q[j++] = alpha;
    }
  }

  done() {
    this.mesh.visible = this.n > 0;
    if (!this.mesh.visible) return;
    this.mesh.geometry.setDrawRange(0, 6 * this.n);
    this.position.needsUpdate = this.color.needsUpdate = true;
  }
}

/** A thin arc of light that runs out to nothing at both ends, round the Z axis at a distance of 1. */
function arcShape(angle, thick) {
  const long = 40;
  const round = 6;
  const g = new THREE.TorusGeometry(1, thick, round, long, angle);
  const p = g.attributes.position;
  for (let j = 0; j <= round; j++) {
    for (let i = 0; i <= long; i++) {
      const k = j * (long + 1) + i;
      const a = (i / long) * angle;
      const taper = Math.sin((Math.PI * i) / long) ** 0.8;
      p.setXYZ(k, Math.cos(a) + (p.getX(k) - Math.cos(a)) * taper, Math.sin(a) + (p.getY(k) - Math.sin(a)) * taper, p.getZ(k) * taper);
    }
  }
  return g;
}

/** Up to three arcs that turn round a middle, and two thin rings. */
class Turning {
  constructor(rig) {
    this.root = new THREE.Group();
    this.material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    const arc = arcShape(3.6, 0.045);
    this.arcs = [0, 1, 2].map(() => new THREE.Mesh(arc, this.material));
    const ring = new THREE.TorusGeometry(1, 0.022, 6, 56);
    this.rings = [0, 1].map(() => new THREE.Mesh(ring, this.material));
    for (const m of [...this.arcs, ...this.rings]) {
      m.rotation.order = "YXZ";
      m.renderOrder = 1;
      this.root.add(m);
    }
    rig.add(this.root);
  }

  /** At `at`, `size` across: how many arcs and rings, how quickly the arcs turn, their colour and how much of it shows. */
  set(at, size, time, arcs, rings, fast, color, alpha) {
    this.root.visible = size > 1e-4 && alpha > 0.01 && arcs + rings > 0;
    if (!this.root.visible) return;
    this.root.position.copy(at);
    this.root.scale.setScalar(size);
    this.material.color.copy(color);
    this.material.opacity = alpha;
    for (let k = 0; k < this.arcs.length; k++) {
      const m = this.arcs[k];
      m.visible = k < arcs;
      m.rotation.set(1.25 - 0.55 * k, 0.5 * k, time * fast * (4.2 - 0.9 * k) + 2.1 * k);
      m.scale.setScalar(1 - 0.16 * k);
    }
    for (let k = 0; k < this.rings.length; k++) {
      const m = this.rings[k];
      m.visible = k < rings;
      m.rotation.set(1.2 + 0.18 * Math.sin(time * 0.9 + 2 * k), (k ? -0.5 : 0.35) + 0.12 * Math.sin(time * 0.7 + k), 0);
      m.scale.setScalar(1 + 0.14 * k);
    }
  }
}

// ---- Sage's ----

/** A cut stone: two pyramids foot to foot, `long` high, with `sides` faces round it, each half in its own tone. */
function cut(p, x, y, z, wide, long, sides, light, dark, lean = 0) {
  const m = new THREE.Matrix4().makeRotationZ(lean).setPosition(x, y, z);
  const up = new THREE.ConeGeometry(wide, long * 0.6, sides);
  up.translate(0, long * 0.3, 0);
  const down = new THREE.ConeGeometry(wide, long * 0.4, sides);
  down.rotateX(Math.PI);
  down.translate(0, -long * 0.2, 0);
  p.add(up, light, m);
  p.add(down, dark, m);
}

/** What stands in an orb's place: the wall's crystal, or a ball of ice with its splinters. Both one across. */
class Stones {
  constructor(rig, ink) {
    const crystal = new Pieces();
    cut(crystal, 0, 0, 0, 0.42, 1.9, 6, 0x9cf0e6, 0x35b9b4);
    cut(crystal, 0.52, -0.12, 0.1, 0.22, 1.0, 5, 0x7fe0d8, 0x2a9c9c, -0.22);
    cut(crystal, -0.5, -0.05, 0.16, 0.2, 1.1, 5, 0x7fe0d8, 0x2a9c9c, 0.2);
    cut(crystal, 0.08, -0.22, 0.52, 0.18, 0.8, 5, 0x9cf0e6, 0x35b9b4, 0.05);
    const ice = new Pieces();
    ice.add(new THREE.IcosahedronGeometry(0.78, 0), 0xbfeefa);
    const splinters = new Pieces();
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      cut(splinters, Math.cos(a) * 1.35, 0.22 * Math.sin(k * 2.4), Math.sin(a) * 1.35, 0.13, 0.62, 4, 0xe6fbff, 0x7fd6ea, 0.5 * Math.sin(k * 1.7));
    }
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x1f8f92, emissiveIntensity: 0.55 });
    this.root = new THREE.Group();
    this.crystal = inked(crystal.build(), this.material, ink);
    this.ice = inked(ice.build(), this.material, ink);
    this.splinters = inked(splinters.build(), this.material, ink);
    this.root.add(this.crystal, this.ice, this.splinters);
    rig.add(this.root);
  }

  set(kind, at, size, time) {
    this.root.visible = kind !== undefined && size > 1e-4;
    if (!this.root.visible) return;
    this.root.position.copy(at);
    this.root.scale.setScalar(size);
    this.crystal.visible = kind === "crystal";
    this.ice.visible = this.splinters.visible = kind === "ice";
    this.crystal.rotation.set(0.08, time * 0.7, 0.05);
    this.ice.rotation.set(0.4, time * 0.7, time * 0.3);
    this.splinters.rotation.set(0.12, -time * 1.1, 0.1);
  }
}

// ---- Phoenix's ----

const FLAME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const FLAME_FRAGMENT = /* glsl */ `
  uniform sampler2D noiseMap;
  uniform float time;
  uniform float seed;
  uniform vec3 deep;
  uniform vec3 own;
  uniform vec3 bright;
  varying vec2 vUv;
  // A flame in three flat tones, like the world's cut paper: a body that narrows upwards, its edge torn by a noise that rises.
  void main() {
    float y = vUv.y;
    float a = texture2D(noiseMap, vec2(vUv.x * 0.28 + seed, y * 0.3 - time * 0.62)).r - 0.5;
    float b = texture2D(noiseMap, vec2(vUv.x * 0.5 - seed, y * 0.42 - time * 0.95)).g - 0.5;
    float x = (vUv.x - 0.5) * 2.0 + a * 1.5 * y;
    float wide = 0.62 * pow(max(1.0 - y, 0.0), 0.75) * smoothstep(-0.02, 0.2, y);
    float in_ = wide - abs(x) + b * 0.75 * y - 0.05 * y;
    vec3 c = mix(deep, own, smoothstep(0.1, 0.14, in_));
    c = mix(c, bright, smoothstep(0.27, 0.32, in_ - 0.12 * y));
    float alpha = smoothstep(0.0, 0.035, in_);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(c, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

class Flames {
  constructor(rig, count, hue) {
    const g = new THREE.PlaneGeometry(1, 1);
    g.translate(0, 0.5, 0); // it stands on its foot
    this.list = Array.from({ length: count }, (_, k) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT, transparent: true, depthWrite: false,
        uniforms: {
          noiseMap: { value: noiseTexture() }, time: { value: 0 }, seed: { value: 0.37 * k },
          deep: { value: hue.deep }, own: { value: hue.own }, bright: { value: hue.bright },
        },
      }));
      m.renderOrder = 3 + k;
      rig.add(m);
      return m;
    });
  }

  hide() {
    for (const m of this.list) m.visible = false;
  }

  set(k, x, y, z, wide, high, time, lean = 0) {
    const m = this.list[k];
    m.visible = wide > 1e-3;
    m.position.set(x, y, z);
    m.scale.set(wide, high, 1);
    m.rotation.z = lean;
    m.material.uniforms.time.value = time;
  }
}

// ---- Jett's knives ----

const KNIVES = 5;

/** A thrown knife: its own middle at the origin, its point along -Z, flat. */
function kunaiShape() {
  const p = new Pieces();
  p.slab([[0.002, 0], [0.018, 0.0105], [0.082, 0.0004], [0.082, 0]], 0.004, BLADE, { bevel: 0.0008 });
  p.slab([[0.002, 0], [0.082, 0], [0.082, -0.0004], [0.018, -0.0105]], 0.004, SILVER, { bevel: 0.0008 });
  p.rod(-0.034, 0.006, 0.0032, 0.0036, 6, COAL);
  p.add(new THREE.TorusGeometry(0.0072, 0.0019, 5, 12), STEEL, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 0, 0.0415));
  return p.build();
}

class Knives {
  constructor(rig, material, hue) {
    const shape = kunaiShape();
    const ink = new THREE.LineBasicMaterial({ color: 0x5f8fb0 });
    this.root = new THREE.Group();
    this.light = halo();
    this.light.material.color.copy(hue.glow);
    this.root.add(this.light);
    this.list = Array.from({ length: KNIVES }, (_, k) => {
      const mesh = inked(shape, material, ink);
      this.root.add(mesh);
      // The fan: the points outwards, their flats to the eye.
      const a = (k - (KNIVES - 1) / 2) * 0.42;
      const along = new THREE.Vector3(Math.sin(a), Math.cos(a), -0.34).normalize();
      const across = new THREE.Vector3(Math.cos(a), -Math.sin(a), 0);
      const flat = new THREE.Vector3().crossVectors(along, across);
      const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(flat, across, along.clone().negate()));
      return { mesh, a, along, turn, gone: -1, at: new THREE.Vector3() }; // gone: seconds since it was thrown, -1 while it is here
    });
    this.order = [2, 1, 3, 0, 4]; // which goes first: the middle one
    this.left = KNIVES;
    this.ahead = new THREE.Quaternion();
    rig.add(this.root);
  }

  hide() {
    this.root.visible = false;
  }

  start(left) {
    this.left = left;
    this.order.forEach((k, i) => (this.list[k].gone = i < KNIVES - left ? 1 : -1));
  }

  /** `left` knives are left now: true when one has just gone. */
  throw(left) {
    const thrown = left < this.left;
    if (left > this.left) this.start(left); // a kill gives them all back
    for (let i = KNIVES - this.left; i < KNIVES - left; i++) this.list[this.order[i]].gone = 0;
    this.left = left;
    return thrown;
  }

  set(at, whole, dt, time, calm) {
    this.root.visible = true;
    let some = 0;
    for (const n of this.list) {
      const { mesh, a, along } = n;
      if (n.gone >= 0) { // thrown: straight ahead, gone in a tenth of a second
        n.gone += dt;
        mesh.visible = n.gone < 0.1;
        if (!mesh.visible) continue;
        mesh.quaternion.slerp(this.ahead, Math.min(1, n.gone / 0.03));
        mesh.position.copy(n.at).multiplyScalar(1 - 0.8 * Math.min(1, n.gone / 0.1));
        mesh.position.z = n.at.z - 14 * n.gone;
        continue;
      }
      // They come up one after another, each out of the palm to its place.
      const k = (a / 0.42 + (KNIVES - 1) / 2) / KNIVES;
      const up = smooth((whole - 0.45 * k) / 0.55);
      mesh.visible = up > 0.01;
      if (!mesh.visible) continue;
      some = Math.max(some, up);
      const far = 0.028 + 0.056 * up + (calm ? 0 : 0.0022 * Math.sin(time * 2.3 + 1.3 * a * 4));
      n.at.copy(along).multiplyScalar(far).add(at);
      mesh.position.copy(n.at);
      mesh.quaternion.copy(n.turn);
      mesh.scale.setScalar(0.35 + 0.65 * up);
    }
    this.light.position.set(at.x, at.y + 0.045, at.z - 0.03);
    this.light.scale.setScalar(0.115);
    this.light.material.opacity = 0.3 * some;
  }
}

// ---- Sova's drone and bow ----

/** The folded drone: a body on the origin, its nose along -Z; and one wing, its hinge at the origin, folded along the body. */
function droneShapes() {
  const body = new Pieces();
  body.slab([[-0.05, 0.004], [-0.042, 0.022], [0.012, 0.034], [0.044, 0.026], [0.058, 0.008], [0.05, -0.008], [0.01, -0.016], [-0.04, -0.01]], 0.052,
    SILVER, { bevel: 0.012 });
  body.slab([[-0.046, -0.002], [0.05, -0.002], [0.048, -0.011], [0.01, -0.019], [-0.038, -0.013]], 0.046, COAL, { bevel: 0.008 });
  body.slab([[0.03, 0.031], [0.05, 0.02], [0.0605, 0.006], [0.054, -0.004], [0.034, 0.012]], 0.043, BLACK, { bevel: 0.007 }); // its face
  body.slab([[-0.044, 0.01], [-0.044, 0.004], [-0.082, 0.0], [-0.082, 0.004]], 0.03, STEEL, { bevel: 0.002 }); // the tail
  for (const x of [-0.013, 0.013]) body.slab([[0.026, 0.03], [0.036, 0.03], [0.022, 0.046]], 0.007, COAL, { x, bevel: 0.002 }); // an owl's ears
  const wing = new Pieces();
  wing.slab([[0.03, 0.004], [0.034, -0.004], [-0.03, -0.014], [-0.076, -0.01], [-0.07, 0.0], [-0.02, 0.012]], 0.007, COAL, { bevel: 0.0025 });
  wing.slab([[0.022, 0.002], [0.024, -0.003], [-0.03, -0.01], [-0.058, -0.008], [-0.02, 0.007]], 0.0085, STEEL, { bevel: 0.002 });
  return [body.build(), wing.build()];
}

class Drone {
  constructor(rig, material, ink, hue) {
    const [body, wing] = droneShapes();
    this.root = new THREE.Group();
    this.root.add(inked(body, material, ink));
    this.wings = [-1, 1].map((side) => {
      const m = inked(wing, material, ink);
      m.position.set(side * 0.03, 0.012, 0);
      this.root.add(m);
      return { m, side };
    });
    this.eye = new THREE.MeshBasicMaterial({ color: 0x000000 });
    for (const x of [-0.01, 0.01]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 10, 8), this.eye);
      e.position.set(x, 0.015, -0.0525);
      this.root.add(e);
    }
    this.line = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.003, 0.06), this.eye); // a lit seam along its back, which the holder sees
    this.line.position.set(0, 0.0335, 0.0);
    this.line.rotation.x = 0.12;
    this.root.add(this.line);
    this.hue = hue;
    rig.add(this.root);
  }

  /** On the palm; open: its wings, 0 folded to 1 spread. */
  set(at, whole, open, time) {
    this.root.visible = whole > 0.01;
    if (!this.root.visible) return;
    this.root.position.copy(at);
    this.root.scale.setScalar(0.4 + 0.6 * whole);
    this.root.rotation.set(0.12, 0.42, 0);
    for (const { m, side } of this.wings) m.rotation.set(0, side * 0.12 - side * 0.5 * open, side * (0.25 + 1.0 * open));
    this.eye.color.copy(this.hue.own).lerp(this.hue.bright, 0.35 + 0.65 * open + 0.15 * Math.sin(time * 5)).multiplyScalar(whole);
  }
}

const LIMB = 0.066; // from the grip to where a limb begins
const TIP = [0.034, 0.158]; // a limb's end from its beginning: towards the archer, outwards
const DRAWN = 0.15; // metres the string is pulled at a full draw
const FLEX = 0.3; // how far a limb bends then
const NOCK = 0.018; // where on the string the arrow is, from its middle

/**
 * The bow's grip and one limb (its beginning at the origin, outwards along +Y, bent towards the archer), in the bow's space: the arrow
 * flies along -Z.
 */
function bowShapes() {
  const grip = new Pieces();
  grip.slab([[0.014, 0.07], [0.002, 0.076], [-0.012, 0.07], [-0.014, 0.036], [-0.005, 0.012], [-0.008, -0.03], [-0.016, -0.05], [-0.01, -0.074],
    [0.004, -0.076], [0.014, -0.068], [0.02, -0.034], [0.012, -0.008], [0.018, 0.03]], 0.02, COAL, { bevel: 0.005 });
  grip.slab([[0.012, 0.062], [0.002, 0.068], [-0.004, 0.044], [0.006, 0.022]], 0.0225, SILVER, { bevel: 0.002 });
  grip.slab([[0.012, -0.062], [0.002, -0.068], [-0.006, -0.05], [0.006, -0.03]], 0.0225, SILVER, { bevel: 0.002 });
  grip.block([0.006, 0.006, -0.006], [0.014, 0.0095, 0.016], STEEL, { bevel: 0.001 }); // where the arrow lies
  // A limb: half its thickness round a bent line.
  const line = [[0.004, 0, 0.0085], [0.0, 0.04, 0.0068], [-0.013, 0.082, 0.0055], [-0.028, 0.118, 0.0045], [-0.036, 0.142, 0.0036],
    [-TIP[0], TIP[1], 0.003], [-0.027, 0.17, 0.0022]];
  const side = (k, s) => {
    const a = line[Math.max(0, k - 1)];
    const b = line[Math.min(line.length - 1, k + 1)];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [line[k][0] + (s * line[k][2] * (b[1] - a[1])) / long, line[k][1] - (s * line[k][2] * (b[0] - a[0])) / long];
  };
  const limb = new Pieces();
  limb.slab([...line.map((_, k) => side(k, 1)), ...line.map((_, k) => side(line.length - 1 - k, -1))], 0.019, SILVER, { bevel: 0.0018 });
  limb.block([-0.0108, 0.006, -0.006], [0.0108, 0.016, 0.012], BLACK, { bevel: 0.002 });
  limb.block([-0.0104, 0.112, -0.034], [0.0104, 0.12, -0.02], BLACK, { bevel: 0.001 });
  return [grip.build(), limb.build()];
}

/** An arrow from its nock at the origin along -Z: its shaft and feathers, and its head apart (it glows). */
function arrowShapes() {
  const shaft = new Pieces();
  shaft.rod(0, 0.25, 0.0027, 0.0027, 6, STEEL);
  shaft.rod(-0.004, 0.012, 0.0038, 0.0034, 6, BLACK);
  const feather = [[0.014, 0.002], [0.05, 0.002], [0.04, 0.0105], [0.01, 0.0125]];
  for (let k = 0; k < 3; k++) shaft.slab(feather, 0.0014, SILVER, { bevel: 0.0004, rz: (k * 2 * Math.PI) / 3 });
  const bolt = new Pieces(); // the shock's: a barbed point
  const barb = [[0.245, 0.003], [0.24, 0.0115], [0.262, 0.0085], [0.302, 0], [0.262, -0.0085], [0.24, -0.0115], [0.245, -0.003]];
  for (let k = 0; k < 2; k++) bolt.slab(barb, 0.004, 0xffffff, { bevel: 0.001, rz: (k * Math.PI) / 2 });
  const lens = new Pieces(); // the recon's: a blunt eye
  lens.rod(0.244, 0.262, 0.0052, 0.0092, 8, 0xffffff);
  lens.rod(0.262, 0.28, 0.0092, 0.0062, 8, 0xffffff);
  return { shaft: shaft.build(), shock: bolt.build(), recon: lens.build() };
}

class Bow {
  constructor(rig, material, ink, tones) {
    this.tones = tones;
    this.root = new THREE.Group();
    this.root.rotation.order = "YXZ";
    const [grip, limb] = bowShapes();
    this.root.add(inked(grip, material, ink));
    this.limbs = [1, -1].map((side) => {
      const bend = new THREE.Group();
      bend.scale.y = side;
      bend.position.y = side * LIMB;
      const turn = new THREE.Group();
      turn.add(inked(limb, material, ink));
      bend.add(turn);
      this.root.add(bend);
      return turn;
    });
    this.glow = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const thread = new THREE.CylinderGeometry(0.0009, 0.0009, 1, 5, 1);
    thread.rotateX(Math.PI / 2); // along Z
    this.string = [1, -1].map((side) => {
      const m = new THREE.Mesh(thread, this.glow);
      this.root.add(m);
      return { m, side };
    });
    const shapes = arrowShapes();
    this.arrow = new THREE.Group();
    this.shaft = inked(shapes.shaft, material, ink);
    this.head = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.heads = { shock: new THREE.Mesh(shapes.shock, this.head), recon: new THREE.Mesh(shapes.recon, this.head) };
    // The ultimate's arrow is nothing but light: a hot core in a wider, fainter one.
    this.beam = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.aura = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    const spear = (r, light) => new THREE.Mesh(new Pieces().rod(0, 0.24, r * 0.35, r, 8, 0xffffff).rod(0.24, 0.34, r, r * 0.02, 8, 0xffffff).build(), light);
    this.spear = new THREE.Group();
    this.spear.add(spear(0.0042, this.beam), spear(0.0105, this.aura));
    this.light = halo();
    this.arrow.add(this.shaft, ...Object.values(this.heads), this.spear, this.light);
    this.arrow.position.set(0.0065, NOCK, 0); // over the hand on the grip
    this.root.add(this.arrow);
    this.nock = new THREE.Vector3(); // where the string is held
    this.a = new THREE.Vector3();
    this.b = new THREE.Vector3();
    this.at = new THREE.Vector3();
    this.turn = new THREE.Quaternion();
    this.pulled = new Spring();
    rig.add(this.root);
  }

  hide() {
    this.root.visible = false;
  }

  /** The pose, and how far the string is back (a spring: let go, it sings). */
  set(pose, draw, loose, dt) {
    this.root.visible = true;
    this.root.position.set(pose[0], pose[1], pose[2]);
    this.root.rotation.set(pose[3], pose[4], pose[5]);
    this.root.updateMatrix();
    const k = this.pulled.step(draw, loose ? 0.05 : 0.07, loose ? 0.16 : 1, dt);
    const bend = FLEX * Math.max(-0.2, k);
    for (const l of this.limbs) l.rotation.x = bend;
    const rest = TIP[0] + 0.004;
    this.nock.set(0, NOCK, rest + DRAWN * k);
    const up = LIMB + TIP[1] * Math.cos(bend) - TIP[0] * Math.sin(bend);
    const back = TIP[1] * Math.sin(bend) + TIP[0] * Math.cos(bend);
    for (const { m, side } of this.string) {
      this.a.set(0, side * up, back);
      this.b.copy(this.nock).sub(this.a);
      const long = this.b.length();
      m.position.copy(this.a).addScaledVector(this.b, 0.5);
      m.scale.set(1, 1, long);
      m.quaternion.setFromUnitVectors(Z, this.b.multiplyScalar(1 / long));
    }
  }

  /** The arrow on the string (whole: 0 none to 1), of a kind; charge: how bright it burns. */
  lay(kind, whole, charge, time) {
    const hue = this.tones[kind === "recon" ? "recon" : "shock"];
    this.arrow.visible = whole > 0.01;
    this.glow.color.copy(hue.own).lerp(hue.bright, kind === "fury" ? 0.3 + 0.7 * charge : 0.35);
    if (!this.arrow.visible) return;
    this.arrow.position.z = this.nock.z;
    const fury = kind === "fury";
    this.shaft.visible = !fury;
    this.heads.shock.visible = kind === "shock";
    this.heads.recon.visible = kind === "recon";
    this.spear.visible = fury;
    this.shaft.scale.set(1, 1, whole);
    const flicker = 0.5 + 0.5 * Math.sin(time * 31) * Math.sin(time * 17.3);
    this.head.color.copy(hue.own).lerp(hue.bright, kind === "shock" ? 0.4 + 0.6 * flicker : 0.25 + 0.2 * Math.sin(time * 4));
    this.heads.shock.scale.setScalar(whole);
    this.heads.recon.scale.setScalar(whole);
    this.spear.scale.set(0.6 + 0.7 * charge, 0.6 + 0.7 * charge, whole);
    this.beam.color.copy(hue.bright);
    this.aura.color.copy(hue.own);
    this.aura.opacity = 0.35 + 0.35 * charge;
    this.light.material.color.copy(hue.glow);
    this.light.position.set(0, 0, fury ? -0.2 : -0.268 * whole);
    this.light.scale.setScalar(fury ? 0.06 + 0.07 * charge : kind === "shock" ? 0.034 + 0.008 * flicker : 0.034);
    this.light.material.opacity = whole * (fury ? 0.35 + 0.5 * charge : 0.75);
  }

  /** The light's place, for the lamp: `out`. */
  lit(out) {
    return out.copy(this.light.position).add(this.arrow.position).applyMatrix4(this.root.matrix);
  }

  /** A place and a turn in the bow's space, as they are in the picture's: this.at, this.turn. */
  out(x, y, z, turn) {
    this.at.set(x, y, z).applyMatrix4(this.root.matrix);
    this.turn.copy(this.root.quaternion).multiply(turn);
  }
}

// ---- all of it ----

const angles = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "YXZ"));
// The hands on the bow, in its space: the left one round the grip, the right one on the string.
const GRIP_TURN = angles(0.1, 0, -Math.PI / 2);
const HOOK_TURN = angles(0.05, 0.1, Math.PI / 2 + 0.75);

const GOES = 0.16; // seconds what is thrown is seen on its way...
const AHEAD = new THREE.Vector3(0.13, -0.17, -2.4); // ...to here, below the crosshair and to its right
/** What draws each `hold` of ABILITIES (the bow has its own way). */
const DRAWS = { cloud: "drawCloud", knives: "drawKnives", drone: "drawDrone", orb: "drawOrb", flame: "drawFlame", ball: "drawBall" };

export class AgentHands {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 6);
    this.on = false; // a game with agents
    this.visible = false;
    this.gun = null; // viewmodel.js's ViewModel when the caller gives it: render() then draws whichever of the two is up
    this.draw = 0; // how far the bow is drawn, 0 to 1: the page's, while the button is held
    this.team = 0;
    this.shown = -1; // what is in the hand: 4 * agent + index, or -1
    this.stage = "down"; // "up" (raised, held, used), "after" (just used) or "down" (put away)
    this.age = 0; // seconds in the stage
    this.row = null; // the last row...
    this.ready = 0; // ...and its two clocks, which run on between two snaps
    this.wind = 0;
    this.time = 0;
    this.push = null; // the left hand's: a name of PUSHES...
    this.pushed = 0; // ...and its seconds
    this.input = { right: 0, forward: 0, moved: 0, onGround: true, vy: 0, crouch: 0, yaw: 0, pitch: 0, still: false }; // the body at rest
  }

  /** A new game. Everything is made here, once, in a game with agents; in any other nothing is, and nothing ever shows. */
  setup(hello) {
    this.on = Boolean(hello?.agents);
    if (this.on) this.build();
    this.hide();
  }

  build() {
    if (this.rig) return;
    this.sky = new THREE.HemisphereLight(0xffffff, 0x8f8a88, 1.5); // the gun's light (viewmodel.js)
    this.sun = new THREE.DirectionalLight(0xffe6c4, 2.6);
    this.sunAt = new THREE.Vector3(0.66, 0.68, 0.34).normalize();
    this.scene.add(this.sky);
    this.place = new PlaceLight(this.scene, this.sky, this.sun);
    this.lamp = new THREE.PointLight(0xffffff, 0, 0.8, 2); // what is held shines on the hand that holds it
    this.scene.add(this.sun, this.sun.target, this.lamp);
    this.material = gunMaterial();
    this.cloth = gunMaterial(true); // gloves and sleeves
    this.ink = new THREE.LineBasicMaterial({ color: INK });
    this.rig = new THREE.Group();
    this.scene.add(this.rig);
    this.tones = {};
    for (const [name, { deep, own, bright, glow = own }] of Object.entries(HUES)) {
      this.tones[name] = { deep: new THREE.Color(deep), own: new THREE.Color(own), bright: new THREE.Color(bright), glow: new THREE.Color(glow) };
    }
    const shapes = handShapes();
    this.right = new Hand(this.rig, shapes, this.cloth, false);
    this.left = new Hand(this.rig, shapes, this.cloth, true);
    this.right.arm.geometry = this.left.arm.geometry = this.sleeve();
    this.orb = new Orb(this.rig);
    this.turning = new Turning(this.rig);
    this.gust = new Turning(this.rig); // the left hand's
    this.stones = new Stones(this.rig, new THREE.LineBasicMaterial({ color: 0xe9fffc }));
    this.flames = new Flames(this.rig, 3, this.tones.fire);
    this.knives = new Knives(this.rig, this.material, this.tones.air);
    this.drone = new Drone(this.rig, this.material, this.ink, this.tones.recon);
    this.bow = new Bow(this.rig, this.material, this.ink, this.tones);
    this.mist = new Motes(this.rig, 48, puffSpriteTexture());
    this.sparks = new Motes(this.rig, 32, glowTexture());
    this.body = new ViewMotion([RIFLE, SIDEARM, KNIFE].map((id) => weaponModel(id))); // for its walk and its sway only
    this.track = new Springs(6);
    this.pushTrack = new Springs(6);
    this.formed = new Spring();
    this.charge = new Spring();
    this.pose = new Float64Array(6);
    this.pushPose = new Float64Array(6);
    this.pushFrom = new Float64Array(6);
    this.target = new Float64Array(6);
    this.zero = new Float64Array(6);
    this.life = new Float64Array(6);
    this.palm = new THREE.Vector3(); // what is held is here...
    this.sent = new THREE.Vector3(); // ...and left from here
    this.hollow = new THREE.Vector3(); // of the left hand
    this.turn = new THREE.Quaternion();
    this.euler = new THREE.Euler(0, 0, 0, "YXZ");
  }

  /** Makes the graphics card ready for every shape before the first is needed, so that no key press costs a picture. Call once after setup. */
  prepare(renderer) {
    if (!this.rig) return;
    const seen = [];
    this.scene.environment ??= mirrorOf(renderer, this.sunAt);
    this.scene.traverse((o) => {
      seen.push([o, o.visible]);
      o.visible = true;
    });
    renderer.compile(this.scene, this.camera);
    for (const [o, visible] of seen) o.visible = visible;
  }

  /** Whose sleeves, as on the gun's: those of one of the five (townsfolk.js), or plain ones with the team's thin line. */
  setTeam(team, folk = null) {
    if (this.team === team && this.folk === folk) return;
    this.team = team;
    this.folk = folk;
    if (this.rig) this.right.arm.geometry = this.left.arm.geometry = this.sleeve();
  }

  sleeve() {
    return this.folk === null || this.folk === undefined ? forearm(this.team) : folkHands(this.folk).arm;
  }

  /** Whether the ability takes the gun's place in the picture. */
  get holding() {
    return this.shown !== -1;
  }

  /** Nobody's hands: another player, a death, a replay. */
  hide() {
    this.visible = false;
    this.shown = -1;
    this.stage = "down";
    this.age = 0;
    this.row = null;
    this.ready = this.wind = 0;
    this.push = null;
  }

  /**
   * One picture. row: this player's of frame.agents.players, or null; rate: the game's ticks a second. calm: less motion.
   * Beyond the contract, each may be left out: draw (0 to 1, the bow; else the field), body (viewmodel.js's `input`: how
   * the player moves and looks, for the walk and the sway), camera (the world's, for the light).
   */
  update(dt, row, rate, { calm = false, draw = this.draw, body = null, camera = null } = {}) {
    if (!this.on || !row || !(row[AGENT] >= 0)) {
      if (this.row || this.visible) this.hide();
      return;
    }
    if (this.row && this.row[AGENT] !== row[AGENT]) this.hide();
    this.time += calm ? 0.35 * dt : dt;
    this.draw = Math.min(1, Math.max(0, draw));
    this.age += dt;
    this.pushed += dt;
    this.read(row, dt);
    this.visible = this.holding || this.push !== null;
    if (!this.visible) return;
    this.sway(dt, calm, body ?? this.input);
    this.mist.clear();
    this.sparks.clear();
    this.lamp.intensity = 0;
    if (this.holding) this.hold(dt, calm);
    else this.showNothing();
    if (this.push !== null) this.shove(dt, calm);
    else if (!this.holding || this.what.hold !== "bow") this.left.show(false);
    this.mist.done();
    this.sparks.done();
    if (camera) {
      this.sun.position.copy(this.sunAt).applyQuaternion(this.turn.copy(camera.quaternion).invert());
      this.scene.environmentRotation.setFromQuaternion(this.turn);
      this.place.update(this.stored ?? null, camera.position, dt);
    }
    else this.sun.position.copy(this.sunAt);
  }

  // ---- what the row says ----

  /** What is in the hand, whether what was in it was used or put away, and what the left hand has to do. */
  read(row, dt) {
    const was = this.row;
    const clock = (now, k) => (was && was[k] === row[k] ? Math.max(0, now - dt) : row[k]);
    this.ready = clock(this.ready, READY);
    this.wind = clock(this.wind, WIND);
    this.row = row;
    if (was) this.pushes(row, was);
    const agent = row[AGENT];
    // Cloudburst is never in hand: it is thrown at once.
    if (agent === JETT && row[HELD] === 0 && (was ? row[CHARGES] < was[CHARGES] : row[BITS] & STEERING)) this.take(0);
    let goal = row[HELD] > 0 ? 4 * agent + row[HELD] - 1 : -1;
    if (goal !== -1 && !ABILITIES[goal]) goal = -1;
    if (this.shown === 0 && goal === -1 && this.stage === "up") {
      if (!(row[BITS] & STEERING) && this.age > 0.16) this.let("after");
    } else if (goal !== -1 && goal !== this.shown) { // the old one goes down first
      if (this.shown === -1 || (this.stage === "down" && (this.age > 0.12 || this.track.x[1] < 0.6 * LOW[1]))) this.take(goal);
      else if (this.stage !== "down") this.let("down");
    } else if (goal !== -1 && this.stage !== "up") { // the same one once more
      if (this.age > 0.12) this.take(goal);
    } else if (goal === -1 && this.stage === "up" && this.shown !== -1) {
      this.let(was && this.used(row, was) ? "after" : "down");
    }
    this.leads = agent === PHOENIX && (row[BITS] & STEERING) !== 0; // the hand leads the wall of fire while it bends
    if (this.stage === "after" && this.age > AFTER && !this.leads) this.let("down");
    if (this.stage === "down" && this.shown !== -1 && goal === -1 && (this.age > 0.3 || this.track.x[1] < 0.9 * LOW[1])) this.shown = -1;
  }

  used(row, was) {
    const k = this.shown % 4;
    return was[WIND_INDEX] > 0 || (k < 3 ? row[CHARGES + k] < was[CHARGES + k] : row[POINTS] < was[POINTS] || was[MODE] > 0);
  }

  pushes(row, was) {
    const agent = row[AGENT];
    let push = null;
    if (agent === JETT) {
      if (row[CHARGES + 1] < was[CHARGES + 1]) push = "updraft";
      if (row[CHARGES + 2] < was[CHARGES + 2]) push = "tailwind";
      if (row[BITS] & DASHING && !(was[BITS] & DASHING)) push = "dash";
    } else if (agent === PHOENIX && row[MODE] === RUN && was[MODE] !== RUN) push = "run";
    if (push === null) {
      if (this.push !== null && this.pushed > PUSHES[this.push].ends) this.push = null;
      return;
    }
    if (this.push === null) { // from where the gun's left hand is
      const g = this.gun;
      const f = this.pushFrom;
      f.set([0.0, -0.34, -0.3, 0.2, 0.1, -0.6]);
      if (g?.visible && g.handL && !this.holding) {
        this.palm.set(0, -0.02, 0.06).applyQuaternion(g.handL.quaternion).add(g.handL.position);
        this.euler.setFromQuaternion(g.handL.quaternion, "YXZ");
        f.set([this.palm.x, this.palm.y, this.palm.z, this.euler.x, this.euler.y, this.euler.z]);
      }
      this.pushTrack.set(f);
      this.left.bend.set(FINGERS.grip);
    }
    this.push = push;
    this.pushed = 0;
  }

  take(what) {
    const again = this.shown === what && this.stage !== "down";
    this.shown = what;
    this.what = ABILITIES[what];
    this.stage = "up";
    this.age = 0;
    this.span = Math.max(this.what.equip, this.ready); // longer than its equip time while the hand is still busy with the one before
    this.formed.set(0);
    this.charge.set(0);
    if (!again) {
      for (let k = 0; k < 6; k++) this.target[k] = (what === 0 ? 0.45 : 1) * LOW[k]; // Cloudburst's hand is needed now
      this.track.set(this.target);
      this.right.bend.set(FINGERS.fist);
    }
    const hue = this.tones[this.what.hue];
    this.orb.tint(hue);
    this.lamp.color.copy(hue.own).lerp(hue.bright, 0.35);
    if (this.what.hold === "knives") this.knives.start(this.row[SHOTS]);
    this.bow.pulled.set(0);
    this.showNothing();
  }

  let(stage) {
    this.stage = stage;
    this.age = 0;
  }

  // ---- the picture ----

  showNothing() {
    this.right.show(false);
    this.orb.root.visible = this.turning.root.visible = this.stones.root.visible = this.drone.root.visible = false;
    this.flames.hide();
    this.knives.hide();
    this.bow.hide();
    this.gust.root.visible = false;
  }

  /** The body behind the hands: the gun's own walk, sway and landing. */
  sway(dt, calm, input) {
    this.life.fill(0);
    const { still } = input;
    input.still = calm || still;
    this.body.kick.step(null, dt, input.still);
    this.life[1] = this.body.kick.pose[1];
    this.body.life(input, dt, this.life);
    input.still = still;
  }

  hold(dt, calm) {
    const { hold, equip, wind, use, fingers } = this.what;
    const raised = equip > 0 ? 1 - Math.min(1, this.ready / this.span) : Math.min(1, this.age / 0.1);
    const winding = this.stage === "up" && wind > 0 && this.row[WIND_INDEX] > 0 && this.wind > 0 ? 1 - Math.min(1, this.wind / wind) : 0;
    let response = 0.085;
    let form = equip > 0 ? smooth((raised - FORMS[0]) / (FORMS[1] - FORMS[0])) : raised;
    let bend = FINGERS[fingers];
    if (this.stage === "down") {
      this.target.set(LOW);
      response = 0.2;
      form = 0;
    } else if (this.stage === "after") {
      sampleTrack(AFTERS[use], this.leads ? Math.min(0.2, this.age) : this.age, this.target);
      form = 0;
      bend = use === "crush" ? FINGERS.fist : FINGERS.flat;
    } else if (winding > 0) {
      sampleTrack(WINDS[use] ?? WINDS.lift, winding, this.target);
      if (use === "crush" && winding > 0.6) bend = FINGERS.fist;
    } else if (hold === "cloud") {
      this.target.set(GUIDE);
      bend = FINGERS.flat;
    } else {
      sampleTrack(RAISE, raised, this.target);
      if (hold === "bow") for (let k = 0; k < 6; k++) this.target[k] *= k === 5 ? 0.4 : 1;
    }
    if (calm && this.stage !== "down") for (let k = 0; k < 6; k++) this.target[k] *= 0.7;
    const at = this.track.step(this.target, response, 1, dt);
    const rest = hold === "bow" ? BOW : PALM;
    for (let k = 0; k < 6; k++) this.pose[k] = rest[k] + at[k] + this.life[k];
    let whole = Math.max(0, this.formed.step(form, form > 0 ? 0.09 : 0.11, 1, dt));
    this.right.show(true);
    if (hold === "bow") {
      this.holdBow(whole, dt);
      return;
    }
    this.right.fingers(bend, this.stage === "up" ? 0.13 : 0.09, dt);
    this.right.place(this.pose, ELBOW_R);
    // What is held is over the palm; used, it leaves from there the way it is sent, and is out of sight at once (the world has it now).
    if (this.stage === "after" && use !== "crush" && use !== "stay") {
      const k = Math.min(1, this.age / GOES);
      whole = 1 - smooth((k - 0.4) / 0.6);
      if (use === "lift") this.palm.set(this.sent.x, this.sent.y + 0.13 * k, this.sent.z);
      else this.palm.copy(this.sent).lerp(AHEAD, k * (0.35 + 0.45 * k));
      if (use === "toss") this.palm.y += 0.1 * k * (1 - 0.5 * k);
    } else {
      this.palm.set(0, 0.024, -0.066).applyMatrix4(this.right.root.matrix);
      this.sent.copy(this.palm);
    }
    this[DRAWS[hold]](whole, winding, dt, calm);
  }

  /** The hands' light on themselves. */
  shine(at, much) {
    this.lamp.position.copy(at);
    this.lamp.intensity = 5 * much;
  }

  // Each of these draws one thing over the palm: whole, 0 to 1, how far it has formed; winding, 0 to 1, how far its use is.

  drawOrb(whole, winding, dt, calm) {
    const { size, use, core, wisps = 0, arcs = 0, rings = 0, motes = 0, hue } = this.what;
    const tone = this.tones[hue];
    const t = this.time;
    const shadow = hue === "shadow";
    let grown = whole;
    if (use === "crush") grown *= 1 + 0.25 * smooth(winding / 0.5) - 1.05 * smooth((winding - 0.62) / 0.33); // it swells, and the fist closes on it
    else grown *= 1 + 0.3 * winding;
    const at = this.palm;
    at.y += 0.4 * size + 0.8 * size * whole + (calm ? 0 : 0.0022 * Math.sin(t * 2.1));
    const r = size * Math.max(0, grown);
    const lit = shadow ? 0.12 + 0.5 * winding : 0.8 + 0.5 * winding;
    this.orb.set(at, r, t, lit, shadow ? 3.1 : 3.3, (shadow ? 0.75 : 0.5 + 0.25 * winding) * whole, core === undefined);
    this.stones.set(core, at, r * (core === "crystal" ? 1.15 : 1.05), t);
    this.turning.set(at, r * (rings ? 1.45 : 1.38), t, arcs, rings, 1, tone.bright, (rings ? 0.75 : 0.85) * Math.min(1, 1.4 * whole));
    // Omen's: dark breath that rises off it, and is drawn in as the hand closes.
    for (let k = 0; k < wisps; k++) {
      const life = (k / wisps + t * (0.55 + 0.2 * ((k * 7) % 3))) % 1;
      const a = 2.4 * k + 1.7 * t * (k % 2 ? 1 : 0.7);
      const far = (0.75 + 0.75 * life) * size * whole * (1 - 0.6 * winding);
      const y = (-0.5 + 2.3 * life) * size * (1 - 0.7 * winding);
      const much = 0.55 * whole * Math.sin(Math.PI * life) ** 1.5;
      this.mist.put(at.x + Math.cos(a) * far, at.y + y, at.z + Math.sin(a) * far * 0.7, size * (0.45 + 0.6 * life), a, k % 3 ? tone.deep : tone.own, much);
    }
    if (this.stage === "after" && use === "crush") { // a breath of it round the fist that crushed it
      const k = this.age / AFTER;
      for (let i = 0; i < 9 && k < 1; i++) {
        const a = 0.7 * i + 2 * k;
        const far = (0.02 + 0.07 * k) * (0.7 + 0.3 * Math.sin(i * 5));
        this.mist.put(at.x + Math.cos(a) * far, at.y + Math.sin(a) * far * 0.8, at.z, 0.014 + 0.03 * k, a, i % 3 ? tone.deep : tone.own, 0.6 * (1 - k));
      }
    }
    // Sage's: small lights that rise out of the palm round it.
    for (let k = 0; k < motes; k++) {
      const life = (k / motes + t * (0.4 + 0.5 * winding)) % 1;
      const a = 2.4 * k + 0.9 * t;
      const far = size * (1.5 - 0.5 * life);
      const y = size * (-1.2 + 3.4 * life);
      const much = whole * Math.sin(Math.PI * life);
      this.sparks.put(at.x + Math.cos(a) * far, at.y + y, at.z + Math.sin(a) * far, size * (0.16 + 0.05 * (k % 3)), 0, tone.bright, much);
    }
    this.shine(at, (shadow ? 0.02 : 0.03) * whole * (1 + winding));
  }

  drawCloud(whole) { // a little swirl of mist that goes ahead with the hand
    const tone = this.tones.air;
    const t = this.time;
    const at = this.palm;
    at.z -= 0.03;
    at.y += 0.02;
    const size = 0.026 + 0.012 * Math.exp(-this.age * 6);
    for (let k = 0; k < 16; k++) {
      const a = 2.4 * k + 4.6 * t;
      const far = size * (0.25 + 0.95 * ((k * 5) % 8) / 8);
      const y = Math.sin(a) * far * 0.75;
      const wide = size * (0.5 + 0.12 * (k % 4));
      this.mist.put(at.x + Math.cos(a) * far, at.y + y, at.z + 0.01 * Math.sin(a), wide, a, k % 3 ? tone.bright : tone.own, 0.5 * whole);
    }
    this.turning.set(at, size * 1.6, t, 3, 0, 2, tone.bright, 0.8 * whole);
    this.shine(at, 0.02 * whole);
  }

  drawKnives(whole, winding, dt, calm) {
    const left = this.row[SHOTS];
    if (this.knives.throw(left)) { // the wrist flicks each on its way
      this.track.list[3].kick(-7);
      this.track.list[2].kick(-1.1);
      this.track.list[1].kick(0.35);
    }
    this.palm.y += 0.012;
    this.knives.set(this.palm, this.stage === "down" ? 0 : whole, dt, this.time, calm);
    this.shine(this.palm, 0.016 * whole);
  }

  drawDrone(whole, winding) {
    this.palm.y += 0.004;
    this.drone.set(this.palm, whole, this.stage === "after" ? 1 : winding, this.time);
    this.palm.z -= 0.05;
    this.shine(this.palm, 0.012 * whole);
  }

  drawFlame(whole) {
    this.flames.hide();
    const t = this.time;
    const tone = this.tones.fire;
    const at = this.palm;
    const leading = this.stage === "after" && this.what.use === "push" ? (this.leads ? 1 : Math.max(0, 1 - this.age / AFTER)) : 0;
    if (leading > 0) at.set(0, 0.01, -0.15).applyMatrix4(this.right.root.matrix); // it stays on the fingers
    const w = Math.max(this.stage === "after" && !this.what.ball ? 0 : whole, 0.7 * leading);
    if (this.what.ball) { // a ball of fire that is thrown
      at.y += 0.026;
      this.flames.set(0, at.x, at.y - 0.03, at.z - 0.004, 0.105 * w, 0.125 * w, t);
      this.flames.set(1, at.x + 0.004, at.y - 0.03, at.z + 0.003, 0.08 * w, 0.085 * w, t * 1.2 + 3);
      this.orb.set(at, 0.021 * w, t * 2, 1.4, 4, 0.55 * w);
    } else if (leading > 0) {
      this.flames.set(0, at.x, at.y - 0.015, at.z, 0.09 * w, 0.12 * w, t);
      this.orb.set(at, 0.02 * w, t, 1, 4, 0.5 * w, false);
    } else { // a fire that stands on the palm
      this.flames.set(0, at.x, at.y - 0.014, at.z - 0.006, 0.115 * w, 0.15 * w, t);
      this.flames.set(1, at.x - 0.024, at.y - 0.012, at.z + 0.002, 0.066 * w, 0.085 * w, t * 1.15 + 5, 0.16);
      this.flames.set(2, at.x + 0.024, at.y - 0.012, at.z + 0.006, 0.06 * w, 0.075 * w, t * 1.25 + 9, -0.14);
      at.y += 0.03;
      this.orb.set(at, 0.024 * w, t, 1, 3.6, 0.45 * w, false);
    }
    for (let k = 0; k < 7; k++) { // sparks
      const life = (k / 7 + 0.8 * t) % 1;
      const x = 0.022 * Math.sin(9 * k + 3 * t) * (0.5 + life);
      this.sparks.put(at.x + x, at.y - 0.01 + 0.11 * life, at.z, 0.0042 * (1 - 0.5 * life), 0, tone.bright, w * Math.sin(Math.PI * life));
    }
    this.shine(at, 0.045 * w * (0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.7)));
  }

  drawBall(whole) { // the curveball between the finger tips
    const at = this.palm;
    if (this.stage !== "after") at.set(0.033, 0.064, -0.099).applyMatrix4(this.right.root.matrix);
    if (this.stage !== "after") this.sent.copy(at);
    const t = this.time;
    const pulse = 1 + 0.08 * Math.sin(t * 9);
    this.orb.set(at, 0.0125 * whole * pulse, t * 2, 2, 5.4, 0.85 * whole);
    this.turning.set(at, 0.02 * whole, t, 2, 0, 1.6, this.tones.fire.bright, 0.7 * whole);
    this.shine(at, 0.03 * whole);
  }

  holdBow(whole, dt) {
    const { arrow } = this.what;
    const bow = this.bow;
    const fury = arrow === "fury";
    const charging = fury && (this.row[BITS] & BLAST_WINDING) !== 0;
    const loose = this.stage === "after" || (fury && !charging && this.charge.x > 0.02);
    let draw = this.stage === "up" ? (fury ? (charging ? 1 : 0) : this.draw) : 0;
    if (whole < 0.9) draw = 0; // an arrow first
    const charge = this.charge.step(charging ? 1 : 0, charging ? 0.75 : 0.12, 1, dt);
    if (charging) draw = charge;
    this.pose[0] -= 0.012 * this.draw;
    bow.set(this.pose, draw, loose, dt);
    // The arrow: on the string while there is one to shoot, gone the moment it is let go; the ultimate's comes back by itself.
    const more = !fury || this.row[SHOTS] > 0 || charging;
    this.laid = this.stage !== "up" || !more || loose ? 0 : Math.min(whole, (this.laid ?? 0) + dt / 0.3);
    bow.lay(arrow, this.laid, charge, this.time);
    this.left.show(true);
    this.left.fingers(FINGERS.grip, 0.1, dt);
    bow.out(-0.02, -0.04, 0.068, GRIP_TURN);
    this.left.placeAt(bow.at, bow.turn, ELBOW_L);
    // The right hand is on the string; let go, it opens and stays back.
    this.right.fingers(loose ? FINGERS.open : FINGERS.hook, loose ? 0.06 : 0.1, dt);
    const back = Math.max(bow.nock.z, loose ? 0.05 + 0.1 * DRAWN * 10 * (1 - smooth(this.age / AFTER)) : 0);
    bow.out(0.03, NOCK + 0.004, back + 0.105, HOOK_TURN);
    this.right.placeAt(bow.at, bow.turn, ELBOW_R);
    bow.lit(this.palm);
    this.turning.set(this.palm, 0.03 + 0.02 * charge, this.time, 3, 0, 1.6, this.tones.shock.bright, 0.8 * charge);
    this.shine(this.palm, (fury ? 0.02 + 0.06 * charge : 0.018) * this.laid);
  }

  /** The left hand's push: from the gun, and back to it. */
  shove(dt, calm) {
    const { rows, go, ends, hue } = PUSHES[this.push];
    const t = this.pushed;
    const back = t > rows[rows.length - 1][0];
    if (back) this.target.set(this.pushFrom);
    else sampleTrack(rows, t, this.target);
    if (calm && !back) this.target[1] = 0.5 * (this.target[1] + this.pushFrom[1]);
    const at = this.pushTrack.step(this.target, back ? 0.17 : 0.08, 1, dt);
    for (let k = 0; k < 6; k++) this.pushPose[k] = at[k] + this.life[k];
    const closes = this.push === "tailwind" || this.push === "run" ? t > go + 0.24 : false;
    this.left.show(true);
    this.left.fingers(back ? FINGERS.grip : closes ? FINGERS.fist : FINGERS.flat, 0.1, dt);
    this.left.place(this.pushPose, ELBOW_L);
    if (!this.holding) this.lamp.color.copy(this.tones[hue].own);
    this.breath(this.tones[hue], Math.max(0, t - go), ends - go);
  }

  /** What the push sets moving: air that spreads and thins, streaks along its way; for Run it Back a fire that opens in the hand. */
  breath(tone, t, long) {
    const at = this.hollow.set(0, 0.035, -0.066).applyMatrix4(this.left.root.matrix);
    const k = Math.min(1, t / (0.8 * long));
    const gone = 1 - k;
    if (this.push === "run") {
      const w = Math.sin(Math.PI * Math.min(1, t / 0.5));
      if (t < 0.5) {
        this.flames.set(0, at.x, at.y - 0.02, at.z, 0.12 * w, 0.15 * w, this.time);
        this.flames.set(1, at.x + 0.012, at.y - 0.02, at.z + 0.004, 0.07 * w, 0.09 * w, this.time + 4);
      }
      this.gust.set(at, 0.03 + 0.05 * k, this.time, 3, 0, 1.6, tone.own, 0.9 * gone);
      this.shine(at, 0.045 * w);
      return;
    }
    const { mist } = this;
    if (this.push === "tailwind") { // the wind comes to the hand, and the fist keeps it
      const much = Math.sin(Math.PI * k);
      const wide = 0.07 - 0.045 * k;
      this.gust.set(at, wide, this.time, 3, 0, 2.2, tone.bright, 0.9 * much);
      for (let i = 0; i < 9; i++) {
        const a = 2.4 * i + 5 * this.time;
        const y = Math.sin(a) * wide * 0.4;
        mist.put(at.x + Math.cos(a) * wide * 0.7, at.y + y, at.z + 0.02 * Math.sin(a), 0.013, a, i % 3 ? tone.bright : tone.own, 0.45 * much);
      }
      return;
    }
    // Streaks of air: up past the hand that pushes down, or towards the eye and by it as the body shoots ahead.
    const up = this.push === "updraft";
    for (let i = 0; i < 12; i++) {
      const start = 0.02 * ((i * 5) % 7);
      const life = (t - start) / 0.26;
      if (life <= 0 || life >= 1) continue;
      const much = Math.sin(Math.PI * life);
      if (up) {
        const x = 0.03 + 0.12 * (((i * 7) % 12) / 11 - 0.5);
        this.sparks.put(x, -0.27 + 0.2 * life + 0.012 * (i % 4), -0.43, 0.0036, 0, tone.bright, much, 15);
      } else {
        const a = -0.35 - 1.35 * (((i * 7) % 12) / 11); // the lower right
        const far = 0.1 + 0.2 * life + 0.012 * (i % 5);
        this.sparks.put(Math.cos(a) * far * 1.25, Math.sin(a) * far * 0.9, -0.5, 0.0036, a - Math.PI / 2, tone.bright, much, 14);
      }
    }
    for (let i = 0; i < 8 && gone > 0; i++) {
      const a = 2.4 * i + 2 * this.time;
      const x = Math.cos(a) * (0.02 + 0.06 * k);
      const y = Math.sin(a) * (0.01 + 0.025 * k) - 0.02;
      mist.put(at.x + x, at.y + y, at.z, 0.012 + 0.02 * k, a, i % 3 ? tone.bright : tone.own, 0.45 * gone);
    }
    this.gust.set(at, 0.03 + 0.06 * k, this.time, 2, 0, 2, tone.bright, 0.8 * gone);
  }

  /**
   * Draws it over the picture just finished; with `gun` set, the gun first while no ability takes its place, and without its left
   * hand while that one gives a push.
   */
  render(renderer, aspect) {
    const { gun } = this;
    const both = gun?.visible && !this.holding;
    if (both) {
      if (this.push !== null) gun.handL.visible = gun.armL.visible = false; // its next update shows them again
      gun.render(renderer, aspect);
    }
    if (!this.visible) return;
    if (this.camera.aspect !== aspect) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    if (!both) renderer.clearDepth(); // the same lens: beside the gun the hand is where it is, before or behind it
    renderer.render(this.scene, this.camera);
    renderer.autoClear = clear;
  }
}
