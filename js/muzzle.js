// The fire at the muzzle of the weapon in the hands: a short burst that is never twice the same, its light on the steel and the
// gloves, and a thread of smoke once a long spray is over. Small, low in the picture, gone before the next shot; the smoke so thin
// that nobody can stand behind it unseen. Own shapes, no pictures: viewmodel.js draws it.
import * as THREE from "../vendor/three.module.js";

const STANDS = 0.034; // seconds the burst stands; at least one picture shows it
const GLOW = 0.05; // ...and its light takes to go
const SHAPES = 4;
const WISPS = 9;
const WISP_LIFE = 0.6;
const WISP_MOST = 0.085; // how much of the picture behind it a wisp takes

const chance = (k) => {
  const v = Math.sin(k * 78.233 + 1.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Triangles in the XY plane with a colour at each corner: bright inside, nothing at the rim (they are added to the picture). */
class Glow {
  constructor() {
    this.position = [];
    this.color = [];
  }

  tri(a, b, c, ca, cb, cc) {
    this.position.push(...a, ...b, ...c);
    this.color.push(...ca, ...cb, ...cc);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    return g;
  }
}

const WHITE = [1.6, 1.5, 1.3], WARM = [1.1, 0.62, 0.22], NONE = [0, 0, 0];

/** The burst from in front: some tongues of different length round a white heart, and a soft disc behind. */
function frontShape(k) {
  const g = new Glow(), n = 5 + (k % 3), disc = 20;
  const rings = [[0, 0.3], [0.018, 0.15], [0.038, 0.055], [0.07, 0]].map(([r, v]) => [r, [v, v * 0.58, v * 0.24]]); // it dies away like light, not like a plate
  for (let i = 0; i < disc; i++) {
    const on = (j, r) => [Math.cos((j / disc) * 2 * Math.PI) * r, Math.sin((j / disc) * 2 * Math.PI) * r, -0.004];
    for (let k2 = 0; k2 < 3; k2++) {
      const [[r0, c0], [r1, c1]] = [rings[k2], rings[k2 + 1]];
      g.tri(on(i, r0), on(i, r1), on(i + 1, r1), c0, c1, c1);
      if (r0 > 0) g.tri(on(i, r0), on(i + 1, r1), on(i + 1, r0), c0, c1, c0);
    }
  }
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.7 * (chance(k * 31 + i) - 0.5)) / n) * 2 * Math.PI, long = 0.034 + 0.056 * chance(k * 17 + i * 5) ** 1.5, wide = 0.0085 + 0.005 * chance(k * 7 + i);
    const c = Math.cos(a), s = Math.sin(a), tip = [c * long, s * long, 0], l = [-s * wide + c * 0.007, c * wide + s * 0.007, 0], r = [s * wide + c * 0.007, -c * wide + s * 0.007, 0];
    g.tri([0, 0, 0], r, tip, WHITE, WARM, NONE);
    g.tri([0, 0, 0], tip, l, WHITE, NONE, WARM);
  }
  return g.build();
}

/** The burst along the barrel: two blades crossed, forward from the muzzle (-Z). */
function longShape(k) {
  const g = new Glow(), long = 0.1 + 0.06 * chance(k * 3 + 2);
  for (const turn of [0.4, 0.4 + Math.PI / 2]) {
    const c = Math.cos(turn), s = Math.sin(turn);
    for (const side of [-1, 1]) {
      const wide = 0.016 * (0.7 + 0.6 * chance(k * 11 + side + turn));
      g.tri([0, 0, 0.004], [c * wide * side, s * wide * side, -long * 0.3], [0, 0, -long * 0.34], WHITE, NONE, [1.2, 0.8, 0.4]);
      g.tri([c * wide * side, s * wide * side, -long * 0.3], [0, 0, -long], [0, 0, -long * 0.34], NONE, NONE, [1.2, 0.8, 0.4]);
    }
  }
  return g.build();
}

/** A soft round spot, for the smoke. */
function spot() {
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x - (n - 1) / 2, y - (n - 1) / 2) / (n / 2), v = Math.max(0, 1 - d), i = 4 * (y * n + x);
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = 255 * v * v * (3 - 2 * v);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Muzzle {
  /** gun: the group the weapon is in (the burst moves with it); rig: what stands still before the eye (the smoke is left behind in it). */
  constructor(gun, rig) {
    const fire = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.fronts = Array.from({ length: SHAPES }, (_, k) => frontShape(k));
    this.longs = Array.from({ length: SHAPES }, (_, k) => longShape(k));
    const over = fire.clone();
    over.depthTest = false; // the glare covers the muzzle it comes out of
    this.front = new THREE.Mesh(this.fronts[0], over);
    this.front.renderOrder = 5;
    this.long = new THREE.Mesh(this.longs[0], fire);
    this.burst = new THREE.Group();
    this.burst.add(this.front, this.long);
    this.burst.visible = false;
    this.light = new THREE.PointLight(0xffb469, 0, 1.4, 1.6); // always there, mostly dark: another light would make the page build its shaders again
    gun.add(this.burst, this.light);
    const map = spot();
    this.wisps = Array.from({ length: WISPS }, () => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, color: 0xd9dce0, transparent: true, opacity: 0, depthWrite: false }));
      mesh.visible = false;
      rig.add(mesh);
      return { mesh, age: Infinity, x: 0, y: 0, z: 0, vx: 0, vy: 0, turn: 0 };
    });
    this.at = new THREE.Vector3();
    this.count = 0;
    this.clear();
  }

  clear() {
    this.age = Infinity;
    this.smoke = 0; // wisps still to come
    this.wait = 0;
    this.light.intensity = 0;
    this.burst.visible = false;
    for (const w of this.wisps) {
      w.age = Infinity;
      w.mesh.visible = false;
    }
  }

  /** A shot: `point` the muzzle in the weapon's space, `big` the size of its fire, `heat` 0 to 1 how long the spray has been. */
  fire(point, big, heat) {
    const k = ++this.count;
    this.age = 0;
    this.front.geometry = this.fronts[k % SHAPES];
    this.long.geometry = this.longs[Math.floor(chance(k) * SHAPES)];
    this.front.rotation.z = chance(k + 40) * 6.28;
    this.long.rotation.z = chance(k + 80) * 3.14;
    this.burst.position.set(point[0], point[1], point[2] - 0.006);
    this.light.position.set(point[0], point[1] + 0.03, point[2] - 0.03);
    this.size = big * (0.8 + 0.45 * chance(k + 120)) * (1 - 0.3 * heat); // the barrel climbs in a spray: less fire, so the target stays in sight
    this.smoke = heat > 0.6 ? 7 : heat > 0.4 ? 3 : 0;
    this.wait = 0.16;
  }

  /** One frame. shown: the weapon is in the picture; eye: 0 to 1, at the eye, where fire and smoke would stand before the target; turn: how far the view turned, [left, up] in radians. */
  update(dt, shown, eye, turn, gun, calm) {
    const drawn = this.age < STANDS;
    this.burst.visible = shown && drawn && eye < 0.5;
    if (drawn) this.burst.scale.setScalar(this.size * (1 - 0.35 * (this.age / STANDS)));
    this.light.intensity = shown && this.age < GLOW * 3 ? 0.55 * this.size * Math.exp(-this.age / (GLOW / 2)) * (1 - 0.6 * eye) : 0;
    this.age += dt;
    this.wait -= dt;
    if (this.smoke > 0 && this.wait <= 0 && shown && eye < 0.3 && !calm) {
      const w = this.wisps.find((v) => v.age === Infinity);
      if (w) {
        this.at.copy(this.burst.position).applyMatrix4(gun.matrix);
        const k = this.smoke * 13 + this.count;
        Object.assign(w, { age: 0, x: this.at.x, y: this.at.y + 0.004, z: this.at.z, vx: 0.02 * (chance(k) - 0.5), vy: 0.055 + 0.03 * chance(k + 3), turn: chance(k + 9) * 6 });
        this.smoke--;
        this.wait = 0.055;
      }
    }
    for (const w of this.wisps) {
      if (w.age === Infinity) continue;
      w.age += dt;
      const t = w.age / WISP_LIFE;
      w.mesh.visible = shown && t < 1 && eye < 0.5;
      if (t >= 1) {
        w.age = Infinity;
        continue;
      }
      // It hangs in the air: the view turns away from it.
      w.x += (w.vx + 0.014 * Math.sin(w.age * 7 + w.turn)) * dt - turn[0] * w.z;
      w.y += w.vy * dt + turn[1] * w.z;
      w.mesh.position.set(w.x, w.y, w.z);
      w.mesh.rotation.z = w.turn + w.age;
      w.mesh.scale.setScalar(0.022 + 0.06 * t);
      w.mesh.material.opacity = WISP_MOST * Math.min(1, t * 6) * (1 - t) ** 1.4;
    }
  }
}
