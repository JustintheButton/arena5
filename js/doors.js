// What Ascent itself has for people to use (the engine's doors.cpp, hello.map.doors and hello.map.orbs): two doors that come
// down from above, each with a switch, and the two ultimate orbs. Where a door stands and how whole it is comes with every
// snap, as a thing (agents.js thingsOf): owner says which door, radius how far it is down, hp its health of 500. And the plates
// on two of its walls (hello.map.panels, things "panel"): there until they are shot to pieces. And the window's pane
// (hello.map.glass, things "glass"): whole until something goes through it, then shards.
import * as THREE from "../vendor/three.module.js";
import { agentRow, droneOf, thingsOf } from "./agents.js";
import { floorHeight } from "./deathpose.js";
import { BLACK, Pieces, STEEL } from "./weaponmodels.js";

export const DOOR_HP = 500;
export const PANEL_HP = 400;
const SHARDS = 90;
const SHARD_TIME = 1.1; // seconds they fly and lie
const PANEL_HIGH = 3.2; // metres of it drawn, from the floor; it is as high as its wall
const REACH = 2.4; // the engine's USE_REACH and USE_VIEW: how near one stands, how straight one looks at it
const VIEW = 0.8;
const WHOLE = 0x3fe8e4;
const HURT = 0xffd23f;
const WEAK = 0xff4a3d;
const READY = 0x4dff8a;
const BUSY = 0xffb02e;

/** The colour of a door's lights: blue while it is whole, then yellow, then red. */
export const doorColor = (hp) => (hp > (2 / 3) * DOOR_HP ? WHOLE : hp > DOOR_HP / 3 ? HURT : WEAK);

/** The map's doors as they stand now: {box, use (the switch), down (metres), high, hp, moving, shut}; one that is broken has hp 0 and is up. */
export function doorsNow(frame, hello) {
  const rows = thingsOf(frame, hello?.agents, "door");
  return (hello?.map?.doors ?? []).map((d, k) => {
    const r = rows.find((t) => t.owner === k);
    return { box: d, use: d.switch, high: d.max[1] - d.min[1], down: r?.radius ?? 0, hp: r?.hp ?? 0, moving: (r?.left ?? 0) > 0, shut: Boolean((r?.state ?? 0) & 1) };
  });
}

function looksAt(p, { body, map: { boxes } }, at) {
  const eye = p.pos[1] + body.stand_eye + (body.crouch_eye - body.stand_eye) * (p.crouch ?? 0);
  const to = [at[0] - p.pos[0], at[1] - eye, at[2] - p.pos[2]];
  const far = Math.hypot(...to);
  if (far > REACH) return false;
  const c = Math.cos(p.pitch);
  const along = -Math.sin(p.yaw) * c * to[0] + Math.sin(p.pitch) * to[1] - Math.cos(p.yaw) * c * to[2];
  return far <= 0.3 || (along / far >= VIEW && !walled(boxes, [p.pos[0], eye, p.pos[2]], to.map((v) => v / far), far - 0.15, at[1]));
}

/** Whether something of the map higher than y stands on the way from `from` along `dir` within `far` metres (the engine's rule). */
function walled(boxes, from, dir, far, y) {
  return (boxes ?? []).some((b) => {
    if (!(b.max[1] > y)) return false;
    let [near, end] = [0, far];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(dir[k]) < 1e-9) {
        if (from[k] < b.min[k] || from[k] > b.max[k]) return false;
        continue;
      }
      const [p, q] = [(b.min[k] - from[k]) / dir[k], (b.max[k] - from[k]) / dir[k]];
      near = Math.max(near, Math.min(p, q));
      end = Math.min(end, Math.max(p, q));
    }
    return near < end;
  });
}

/** How much of an orb this player has taken, 0 to 1, while they take one, wherever they look (it wants a look only to begin with: the engine's rule); else null. */
export function orbTaken(frame, hello, slot) {
  const p = slot === null || slot === undefined || !hello?.agents ? null : frame?.players?.[slot];
  if (!p?.alive) return null;
  const mine = thingsOf(frame, hello.agents, "orb").find((o) => o.owner === slot);
  return mine ? Math.min(1, mine.radius) : null;
}

/** What the use key would do for this player here, in words, or null: also while they take an orb (the bar in the middle says that, orbTaken). */
export function useHint(frame, hello, slot) {
  const p = slot === null || slot === undefined ? null : frame?.players?.[slot];
  if (!p?.alive || !hello?.map?.doors) return null;
  if (orbTaken(frame, hello, slot) !== null) return null;
  const door = doorsNow(frame, hello).find((d) => d.hp > 0 && !d.moving && looksAt(p, hello, d.use));
  if (door) return { text: door.shut ? "Open the door" : "Close the door" };
  return thingsOf(frame, hello.agents, "orb").some((o) => o.owner < 0 && looksAt(p, hello, o.pos)) ? { text: "Take the orb" } : null;
}

const DRONE_TIME = 7; // seconds

/** While a player flies the owl drone: how long it has left, whether its dart is ready, and that the key brings them back; else null. */
export function droneLine(frame, hello, slot) {
  const drone = hello?.agents ? droneOf(frame, hello.agents, slot) : null;
  if (!drone) return null;
  const dart = agentRow(frame, slot)?.dart ?? 0;
  const left = Math.max(0, drone.left);
  return { text: `Back to your body   ·   ${dart > 0 ? `dart in ${Math.ceil(dart)} s` : "dart ready"}   ·   ${Math.ceil(left)} s left`, share: Math.min(1, left / DRONE_TIME) };
}

const lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const DARK = 0x33363d;
const PLATE = 0x8d8b88;

/** The door's panel, `w` wide and `h` high, its foot at 0: five plates with a groove between them. */
function panelShape(w, h) {
  const p = new Pieces();
  const n = 5;
  for (let k = 0; k < n; k++) p.block([-w / 2, (h * k) / n + 0.03, -0.13], [w / 2, (h * (k + 1)) / n - 0.03, 0.13], PLATE, { bevel: 0.02 });
  p.block([-w / 2, 0.01, -0.09], [w / 2, h, 0.09], BLACK, { bevel: 0.002 });
  return p.build();
}

/** The lights on it, both sides: one bar in each groove. */
function barShape(w, h) {
  const p = new Pieces();
  for (let k = 0; k < 5; k++) p.block([-0.17 * w, (h * k) / 5 + 0.05, -0.145], [0.17 * w, (h * k) / 5 + 0.13, 0.145], 0xffffff, { bevel: 0.002 });
  return p.build();
}

/** What stays in the wall: two posts, and over the opening the case the door comes out of, on both faces of the wall. */
function frameShape(w, h) {
  const p = new Pieces();
  for (const s of [-1, 1]) p.block([s * (w / 2) - 0.1, 0, -0.26], [s * (w / 2) + 0.1, h, 0.26], DARK, { bevel: 0.03 });
  p.block([-w / 2 - 0.1, h - 0.16, -0.26], [w / 2 + 0.1, h + 0.02, 0.26], DARK, { bevel: 0.03 });
  return p.build();
}

function switchShape() {
  const p = new Pieces();
  p.block([-0.11, -0.14, -0.09], [0.11, 0.14, 0.09], DARK, { bevel: 0.02 });
  p.block([-0.075, -0.09, -0.1], [0.02, 0.05, 0.1], 0xd8b23a, { bevel: 0.006 });
  p.block([-0.05, -0.02, -0.12], [-0.005, 0.03, 0.12], STEEL, { bevel: 0.004 });
  return p.build();
}

/** A plate on both faces of a wall, `w` wide and `d` deep from face to face, its foot at 0: sheets of metal side by side. */
function plateShape(w, d) {
  const p = new Pieces();
  const n = Math.max(2, Math.round(w / 1.1));
  for (const s of [-1, 1]) {
    const [a, b] = [s * (d / 2 - 0.02), s * (d / 2 + 0.05)].sort((x, y) => x - y);
    for (let k = 0; k < n; k++) p.block([-w / 2 + (w * k) / n + 0.015, 0.02, a], [-w / 2 + (w * (k + 1)) / n - 0.015, PANEL_HIGH, b], PLATE, { bevel: 0.015 });
  }
  return p.build();
}

/** A star of four points, one across, seen from both sides. */
function starShape() {
  const at = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, b = ((k + 1) * Math.PI) / 4;
    const ra = k % 2 ? 0.13 : 0.5, rb = k % 2 ? 0.5 : 0.13;
    at.push(0, 0, 0, ra * Math.sin(a), ra * Math.cos(a), 0, rb * Math.sin(b), rb * Math.cos(b), 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  return g;
}

/** The pane, `w` wide and `h` high about its middle: clear glass that catches the light in two slanting bands. */
function paneMesh(w, h) {
  const at = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xcfe9ee, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
  const band = (x, wide, light) => {
    const lean = 0.35 * h, [l, r] = [-w / 2, w / 2], clip = (v) => Math.max(l, Math.min(r, v));
    const p = [[clip(x), -h / 2], [clip(x + wide), -h / 2], [clip(x + wide + lean), h / 2], [clip(x + lean), h / 2]];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((k) => [p[k][0], p[k][1], 0.004]), 3));
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: light, side: THREE.DoubleSide, depthWrite: false }));
  };
  at.add(sheet, band(-0.42 * w, 0.2 * w, 0.13), band(-0.12 * w, 0.07 * w, 0.1));
  return at;
}

/** Where shard k of a broken pane is t seconds after: out to both sides, down, and on the floor `drop` metres below the middle. */
export function shardAt(k, t, w, h, drop) {
  const r = (n) => { const v = Math.sin(127.1 * k + 311.7 * n) * 43758.5453; return v - Math.floor(v); };
  const [x, y, away] = [(r(1) - 0.5) * w, (r(2) - 0.5) * h, (r(3) - 0.5) * 4];
  return [x + (r(4) - 0.5) * 1.2 * t, Math.max(0.02 - drop, y + (r(5) - 0.3) * 1.5 * t - 9.8 * t * t), away * Math.min(t, 0.6)];
}

export class DoorsView {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);
    this.doors = [];
    this.orbs = [];
    this.panels = [];
    this.panes = [];
    this.bit = new THREE.Object3D();
    this.time = 0;
  }

  clear() {
    this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.root.clear();
    this.doors = [];
    this.orbs = [];
    this.panels = [];
    this.panes = [];
  }

  /** hello: the server's; without map.doors there is nothing to draw. */
  setup(hello) {
    this.clear();
    this.hello = (hello?.map?.doors || hello?.map?.panels) && hello.agents ? hello : null;
    if (!this.hello) return;
    for (const p of hello.map.panels ?? []) {
      const [dx, dz] = [p.max[0] - p.min[0], p.max[2] - p.min[2]];
      const [x, z] = [(p.min[0] + p.max[0]) / 2, (p.min[2] + p.max[2]) / 2];
      const along = dx > dz ? [0, Math.min(dx, dz) / 2 + 0.3] : [Math.min(dx, dz) / 2 + 0.3, 0]; // a step in front of either face
      const foot = Math.max(...[-1, 1].map((s) => floorHeight(hello.map.boxes ?? [], x + s * along[0], z + s * along[1], p.max[1] - 0.5)));
      const plate = new THREE.Mesh(plateShape(Math.max(dx, dz), Math.min(dx, dz)), lambert());
      plate.position.set(x, foot, z);
      if (dz > dx) plate.rotation.y = Math.PI / 2;
      plate.castShadow = plate.receiveShadow = true;
      this.root.add(plate);
      this.panels.push(plate);
    }
    for (const p of hello.map.glass ?? []) {
      const [dx, dz] = [p.max[0] - p.min[0], p.max[2] - p.min[2]];
      const w = Math.max(dx, dz), h = p.max[1] - p.min[1];
      const at = new THREE.Group();
      at.position.set((p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2, (p.min[2] + p.max[2]) / 2);
      if (dz > dx) at.rotation.y = Math.PI / 2;
      const dark = new THREE.MeshLambertMaterial({ color: 0x3a3f45 });
      const bar = (bw, bh, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.12), dark); m.position.set(x, y, 0); m.castShadow = true; return m; };
      const pane = paneMesh(w, h);
      const bits = new THREE.InstancedMesh(new THREE.CircleGeometry(0.07, 3), new THREE.MeshBasicMaterial({ color: 0xe4f6fa, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }), SHARDS);
      bits.visible = false;
      bits.frustumCulled = false;
      at.add(bar(w, 0.07, 0, h / 2), bar(0.06, h, -w / 2, 0), bar(0.06, h, w / 2, 0), pane, bits);
      this.root.add(at);
      this.panes.push({ pane, bits, w, h, whole: null, since: SHARD_TIME });
    }
    for (const d of hello.map.doors ?? []) {
      const [dx, dz] = [d.max[0] - d.min[0], d.max[2] - d.min[2]];
      const w = Math.max(dx, dz), h = d.max[1] - d.min[1];
      const at = new THREE.Group();
      at.position.set((d.min[0] + d.max[0]) / 2, d.min[1], (d.min[2] + d.max[2]) / 2);
      if (dz > dx) at.rotation.y = Math.PI / 2;
      const panel = new THREE.Mesh(panelShape(w, h), lambert());
      const bars = new THREE.Mesh(barShape(w, h), new THREE.MeshBasicMaterial({ color: WHOLE }));
      const frame = new THREE.Mesh(frameShape(w, h), lambert());
      panel.add(bars);
      at.add(panel, frame);
      const box = new THREE.Mesh(switchShape(), lambert());
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.2), new THREE.MeshBasicMaterial({ color: READY }));
      lamp.position.set(0.065, 0.03, 0);
      box.position.set(...d.switch);
      box.add(lamp);
      for (const m of [panel, frame, box]) m.castShadow = m.receiveShadow = true;
      this.root.add(at, box);
      this.doors.push({ panel, bars, lamp, high: h, shown: 0 });
    }
    for (const o of hello.map.orbs ?? []) {
      const at = new THREE.Group();
      at.position.set(...o);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), new THREE.MeshLambertMaterial({ color: 0x14161b }));
      const face = new THREE.Group();
      const white = () => new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true });
      const star = new THREE.Mesh(starShape(), white());
      star.scale.setScalar(0.26);
      star.position.z = 0.19;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.205, 0.225, 40), white());
      const taken = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.29, 48), white()); // closes as it is taken
      face.add(star, ring, taken);
      at.add(ball, face);
      this.root.add(at);
      this.orbs.push({ at, face, star, taken, y: o[1], place: o });
    }
  }

  update(frame, dt, cameraPosition) {
    if (!this.hello) return;
    this.time += dt;
    const plates = this.panels.length ? thingsOf(frame, this.hello.agents, "panel") : [];
    this.panels.forEach((plate, k) => {
      const hp = plates.find((t) => t.owner === k)?.hp ?? 0;
      plate.visible = hp > 0;
      plate.material.color.setScalar(0.45 + 0.55 * Math.min(1, hp / PANEL_HP)); // darker the more it took
    });
    const panes = this.panes.length ? thingsOf(frame, this.hello.agents, "glass") : [];
    this.panes.forEach((p, k) => {
      const whole = panes.some((t) => t.owner === k);
      if (p.whole && !whole) p.since = 0;
      if (whole) p.since = SHARD_TIME;
      p.whole = whole;
      p.pane.visible = whole;
      p.bits.visible = p.since < SHARD_TIME;
      if (!p.bits.visible) return;
      p.since += dt;
      for (let j = 0; j < SHARDS; j++) {
        this.bit.position.set(...shardAt(j, p.since, p.w, p.h, p.h / 2));
        this.bit.rotation.set(j + 7 * p.since, 2 * j + 5 * p.since, j);
        this.bit.scale.setScalar(0.5 + (j % 7) / 5);
        this.bit.updateMatrix();
        p.bits.setMatrixAt(j, this.bit.matrix);
      }
      p.bits.instanceMatrix.needsUpdate = true;
      p.bits.material.opacity = 0.6 * Math.min(1, 3 * (1 - p.since / SHARD_TIME));
    });
    const now = doorsNow(frame, this.hello);
    this.doors.forEach((d, k) => {
      const s = now[k];
      // Between two snaps it goes on at the pace it has.
      d.shown = Math.abs(d.shown - s.down) > 0.5 ? s.down : d.shown + (s.down - d.shown) * Math.min(1, 20 * dt);
      d.panel.visible = s.hp > 0 && d.shown > 0.01;
      d.panel.position.y = d.high - d.shown;
      d.bars.material.color.setHex(doorColor(s.hp));
      d.lamp.material.color.setHex(s.hp <= 0 ? 0x30343a : s.moving ? BUSY : READY);
    });
    const orbs = thingsOf(frame, this.hello.agents, "orb");
    for (const o of this.orbs) {
      const row = orbs.find((t) => Math.hypot(t.pos[0] - o.place[0], t.pos[2] - o.place[2]) < 0.1);
      o.at.visible = Boolean(row);
      if (!row) continue;
      o.at.position.y = o.y + 0.05 * Math.sin(1.6 * this.time);
      if (cameraPosition) o.face.lookAt(cameraPosition);
      const share = row.owner >= 0 ? row.radius : 0;
      o.taken.visible = share > 0;
      o.taken.geometry.setDrawRange(0, 6 * Math.round(48 * Math.min(1, share)));
      o.star.material.opacity = 0.75 + 0.25 * Math.sin(2.2 * this.time);
      o.star.scale.setScalar(0.26 * (1 + 0.5 * share));
    }
  }
}

/** The line that says what the use key does here, in the page: `key` the key's name. */
export class UseHint {
  constructor(parent) {
    this.root = document.createElement("div");
    this.root.className = "use-hint";
    this.root.hidden = true;
    this.key = document.createElement("kbd");
    this.text = document.createElement("span");
    this.bar = document.createElement("i");
    this.root.append(this.key, this.text, this.bar);
    parent.append(this.root);
  }

  update(hint, key) {
    this.root.hidden = hint === null;
    if (!hint) return;
    if (this.key.textContent !== key) this.key.textContent = key;
    if (this.text.textContent !== hint.text) this.text.textContent = hint.text;
    this.bar.style.transform = `scaleX(${(hint.share ?? 0).toFixed(3)})`;
  }
}

