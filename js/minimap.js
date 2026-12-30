// The minimap, top left in a friends match: the map from above as the top camera shows it (+X to the right, +Z down): the
// walls and the covers in silver, the sites' letters, the player an arrow the way they face, the team-mates alive as dots,
// the planted device in red. The map is drawn once a hello, the players every frame. In the tactical display also how far the
// team sees, the clouds, and of the other team those it sees now or has just lost sight of (mapsight.js); else never any.
// (Made from the minimap of the branch ab-play-look, smaller and in the black and silver of this page.)
import { sitesOf } from "./objective.js";
import { teamOf } from "./protocol.js";
import { hasHeights, paintFloors } from "./floorplan.js";
import { shapeOf } from "./icons.js";
import { TeamSight } from "./mapsight.js";

export const LONG_SIDE = 132; // design pixels (base.css --s): the map's longer side
const PAD = 3;
const DEVICE_WIDTH = 10;
const TEAM = ["#f29a2e", "#6f8dff"]; // base.css --you, and a lighter --them: it stands on black here

/** Where a map's bounds fall: {width, height, scale, at(x, z) -> [px, py]}, the longer side `longSide` pixels, PAD round it. */
export function minimapLayout(bounds, longSide = LONG_SIDE) {
  const w = bounds.max[0] - bounds.min[0];
  const d = bounds.max[2] - bounds.min[2];
  const scale = longSide / Math.max(w, d);
  return {
    width: Math.round(w * scale) + 2 * PAD,
    height: Math.round(d * scale) + 2 * PAD,
    scale,
    at: (x, z) => [PAD + (x - bounds.min[0]) * scale, PAD + (z - bounds.min[2]) * scale],
  };
}

/** The angle on the canvas (0 to the right, clockwise) a player with this yaw faces; yaw 0 faces -Z, up the map. */
export function heading(yaw) {
  return Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
}

/** Who is on it for the player in `slot`: the living of their own team, [{slot, me}], the player last (on top). */
export function shownPlayers(players, hello, slot) {
  const team = teamOf(hello, slot);
  const out = [];
  players.forEach((p, i) => {
    if (p.alive && teamOf(hello, i) === team) out.push({ slot: i, me: i === slot });
  });
  return out.sort((a, b) => Number(a.me) - Number(b.me));
}

const APART = 2.2; // metres: somebody this much higher or lower is on another floor, and the map says so

/** Draws a map from above into `g`: walls, covers, the sites' letters. layout: minimapLayout's. ground: what is behind it. */
export function paintMap(g, map, { at, width, height }, ground = "rgba(12, 13, 15, 0.62)") {
  g.fillStyle = ground;
  g.fillRect(0, 0, width, height);
  const [floor, top] = [map.bounds.min[1], map.bounds.max[1]];
  g.save();
  g.beginPath();
  g.rect(PAD, PAD, width - 2 * PAD, height - 2 * PAD); // the outer walls stand outside the bounds
  g.clip();
  if (hasHeights(map)) paintFloors(g, map, at, { wall: ground });
  else for (const tall of [false, true]) { // the walls over the covers
    g.fillStyle = tall ? "rgba(201, 204, 209, 0.9)" : "rgba(201, 204, 209, 0.38)";
    for (const box of map.boxes) {
      if ((box.max[1] - floor >= 0.9 * (top - floor)) !== tall) continue;
      const [x0, y0] = at(box.min[0], box.min[2]);
      const [x1, y1] = at(box.max[0], box.max[2]);
      g.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    }
  }
  g.restore();
  g.font = '700 13px "Avenir Next Condensed", "Arial Narrow", sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  sitesOf(map).forEach((s, i) => {
    const [x0, y0] = at(s.minX, s.minZ);
    const [x1, y1] = at(s.maxX, s.maxZ);
    g.strokeStyle = "rgba(242, 243, 245, 0.7)";
    g.lineWidth = 1;
    g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    g.lineWidth = 3;
    g.strokeStyle = "#0c0d0f";
    g.strokeText("AB"[i] ?? "", (x0 + x1) / 2, (y0 + y1) / 2 + 1);
    g.fillStyle = "#f2f3f5";
    g.fillText("AB"[i] ?? "", (x0 + x1) / 2, (y0 + y1) / 2 + 1);
  });
}

/** The tactical display's map: grey floor on nothing, the higher the lighter, the sites in pale yellow, thin edges. */
export function paintTacticalMap(g, map, { at, width, height }) {
  const rect = (b) => {
    const [x0, y0] = at(b.min[0], b.min[2]);
    const [x1, y1] = at(b.max[0], b.max[2]);
    return [x0, y0, x1 - x0, y1 - y0];
  };
  const base = map.bounds.min[1];
  const wall = (b) => b.max[1] - base >= 0.9 * (map.bounds.max[1] - base);
  const floors = map.boxes.filter((b) => !wall(b)).sort((a, b) => a.max[1] - b.max[1]);
  const top = Math.max(1, ...floors.map((b) => b.max[1]));
  const paint = (r, color) => {
    g.clearRect(...r);
    if (!color) return;
    g.fillStyle = color;
    g.fillRect(...r);
  };
  g.save();
  g.beginPath();
  g.rect(PAD, PAD, width - 2 * PAD, height - 2 * PAD);
  g.clip();
  const shade = (y, [r, gr, b] = [112, 114, 116]) => { const k = 46 * Math.max(0, Math.min(1, (y - base) / (top - base))); return `rgba(${r + k}, ${gr + k}, ${b + k}, 0.86)`; };
  paint(rect(map.bounds), shade(base));
  for (const b of floors) paint(rect(b), shade(b.max[1]));
  for (const b of map.boxes) if (wall(b)) paint(rect(b), null);
  g.globalCompositeOperation = "source-atop"; // only where there is floor
  sitesOf(map).forEach((s) => {
    const [x0, y0] = at(s.minX, s.minZ);
    const [x1, y1] = at(s.maxX, s.maxZ);
    g.fillStyle = "rgba(196, 194, 128, 0.62)";
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
  });
  g.restore();
  g.font = '600 9px "Saira Condensed", "Avenir Next Condensed", sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  sitesOf(map).forEach((s, i) => {
    const [x, y] = at((s.minX + s.maxX) / 2, (s.minZ + s.maxZ) / 2);
    g.fillStyle = "rgba(40, 40, 36, 0.85)";
    g.fillText("AB"[i] ?? "", x, y + 0.5);
  });
}

const ENEMY = "#ff5a52";
const tacticalOn = () => document.body.classList.contains("tactical");

export class Minimap {
  constructor(root) {
    this.canvas = document.createElement("canvas");
    this.canvas.id = "minimap";
    this.canvas.hidden = true;
    root.append(this.canvas);
    this.ctx = this.canvas.getContext("2d");
    this.base = null;
    this.hello = null;
  }

  setup(hello) {
    this.hello = hello;
    this.layout = minimapLayout(hello.map.bounds);
    this.ratio = 2 * Math.min(2, window.devicePixelRatio || 1); // sharp at the largest --s too
    for (const [name, value] of [["--mw", this.layout.width], ["--mh", this.layout.height]]) document.body.style.setProperty(name, String(value));
    this.canvas.width = this.layout.width * this.ratio;
    this.canvas.height = this.layout.height * this.ratio;
    this.base = this.drawMap(hello.map);
    this.look = null; // the display it was drawn for; update() draws it again when that changes
    this.sight = new TeamSight(hello);
  }

  drawMap(map) {
    const base = document.createElement("canvas");
    base.width = this.canvas.width;
    base.height = this.canvas.height;
    const g = base.getContext("2d");
    g.scale(this.ratio, this.ratio);
    if (tacticalOn()) paintTacticalMap(g, map, this.layout);
    else paintMap(g, map, this.layout);
    return base;
  }

  /** How far the team sees, the clouds, the enemies it knows of. */
  drawSight(g, frame, slot) {
    const { at, scale } = this.layout;
    const sight = this.sight.update(frame, slot, performance.now() / 1000);
    for (const { slot: i, points } of sight.wedges) {
      const [x, y] = at(...points[0]);
      const light = g.createRadialGradient(x, y, 0, x, y, 34 * scale);
      const strong = i === slot ? 0.5 : 0.2;
      light.addColorStop(0, `rgba(255, 255, 255, ${strong})`);
      light.addColorStop(1, "rgba(255, 255, 255, 0)");
      g.fillStyle = light;
      g.beginPath();
      points.forEach((p, k) => g[k ? "lineTo" : "moveTo"](...at(...p)));
      g.closePath();
      g.fill();
    }
    for (const c of sight.clouds) {
      const [x, y] = at(c.pos[0], c.pos[2]);
      g.fillStyle = "rgba(38, 42, 50, 0.82)";
      g.beginPath();
      g.arc(x, y, Math.max(1.5, c.radius * scale), 0, Math.PI * 2);
      g.fill();
    }
  }

  drawEnemies(g, frame) {
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = '700 9px "Saira Condensed", "Avenir Next Condensed", sans-serif';
    for (const e of this.sight.enemies(frame.tick)) {
      const [x, y] = this.layout.at(e.pos[0], e.pos[2]);
      g.globalAlpha = e.share;
      g.fillStyle = ENEMY;
      if (e.seen) { // a square on its point: another shape than the team's dots, not only another colour
        g.beginPath();
        g.moveTo(x, y - 4.2);
        g.lineTo(x + 4.2, y);
        g.lineTo(x, y + 4.2);
        g.lineTo(x - 4.2, y);
        g.closePath();
        g.fill();
        g.stroke();
      } else {
        g.strokeText("?", x, y);
        g.fillText("?", x, y);
      }
    }
    g.globalAlpha = 1;
  }

  /** The planted device by its own sign: no player's mark looks like it. */
  drawDevice(g, x, y) {
    this.device ??= { ...shapeOf("device"), path: new Path2D(shapeOf("device").d) };
    const { width, height, path } = this.device;
    const k = DEVICE_WIDTH / width;
    g.save();
    g.translate(x - (width * k) / 2, y - (height * k) / 2);
    g.scale(k, k);
    g.lineWidth = 7; // of the sign's own pixels
    g.lineJoin = "round";
    g.stroke(path);
    g.fillStyle = "#ff3b47";
    g.fill(path, "evenodd");
    g.restore();
  }

  /** Draws a frame for the player in `slot`; null hides it. device: whether they may know where it is (mapsight.js DeviceKnown). */
  update(frame, slot, device = true) {
    this.canvas.hidden = slot === null || !this.base;
    if (this.canvas.hidden) return;
    const tactical = tacticalOn();
    if (this.look !== tactical) {
      this.look = tactical;
      this.base = this.drawMap(this.hello.map);
    }
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.base, 0, 0);
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.strokeStyle = "#0c0d0f";
    g.lineWidth = 1.2;
    const dot = (x, y, r, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    };
    if (tactical) this.drawSight(g, frame, slot);
    const o = frame.objective;
    if (device && o?.planted && o.device) {
      const place = this.layout.at(o.device[0], o.device[2]);
      if (tactical) this.drawDevice(g, ...place);
      else dot(...place, 3.6, "#ff3b47");
    }
    const color = tactical ? "#4fd6b0" : TEAM[teamOf(this.hello, slot)];
    if (tactical) this.drawEnemies(g, frame);
    for (const { slot: i, me } of shownPlayers(frame.players, this.hello, slot)) {
      const p = frame.players[i];
      const [x, y] = this.layout.at(p.pos[0], p.pos[2]);
      if (!me) {
        dot(x, y, 3.2, color);
        const up = p.pos[1] - (frame.players[slot]?.pos[1] ?? p.pos[1]);
        if (Math.abs(up) > APART) { // above or below: a small arrow beside the dot
          const d = up > 0 ? -1 : 1;
          g.fillStyle = "#ffffff";
          g.beginPath();
          g.moveTo(x + 6.4, y + 3 * d);
          g.lineTo(x + 3.8, y - 1.4 * d);
          g.lineTo(x + 9, y - 1.4 * d);
          g.closePath();
          g.fill();
        }
        continue;
      }
      g.save();
      g.translate(x, y);
      g.rotate(heading(p.yaw));
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.moveTo(6.5, 0);
      g.lineTo(-4.5, 4.4);
      g.lineTo(-2.2, 0);
      g.lineTo(-4.5, -4.4);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }
  }
}
