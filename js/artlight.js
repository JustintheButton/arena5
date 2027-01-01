// The painted town's stored light (ascentart.js): how much light reaches every place from the sky and from sunlit walls and
// floors, worked out once by .superpowers/look2/bake and kept as a picture (viewer/light/<map>-<look>.png). The sun itself is not
// in it: its shadows stay the renderer's. This file says where in the picture a surface's light stands (the baking asks the
// same function), loads it, and tells the light at a place in the air for what moves.
import * as THREE from "../vendor/three.module.js";

export const WIDTH = 2048;
export const ORNAMENT_ROW = 2; // a free row between the surfaces and the ornaments
const FINE = 0.125, WALL = 0.19, COARSE = 0.8; // m from one stored place to the next: floors and what stands on them, walls, what nobody gets near
export const INSET = 0.03; // m: how far from a surface's own edge its outermost places lie
/** The air: a stored place every CELL metres, from the ground up. */
export const AIR = { cell: 1, rise: 1.25, levels: 10 };

const length = (p, a, b) => Math.hypot(p[3 * b] - p[3 * a], p[3 * b + 1] - p[3 * a + 1], p[3 * b + 2] - p[3 * a + 2]);

/** Where each surface's light stands: {charts: [[x, y, w, h], ...] one a quad, height}. Only from the shapes, always the same. */
export function chartsOf(surfaces, wallKind) {
  const p = surfaces.position, n = p.length / 12;
  const size = [];
  for (let k = 0; k < n; k++) {
    const a = 4 * k, w = length(p, a, a + 1), h = length(p, a, a + 3);
    const step = w * h > 2000 ? COARSE : surfaces.info[4 * a] === wallKind ? WALL : FINE;
    size.push([k, Math.min(WIDTH, Math.max(2, Math.ceil(w / step) + 1)), Math.max(2, Math.ceil(h / step) + 1)]);
  }
  size.sort((a, b) => b[2] - a[2] || b[1] - a[1] || a[0] - b[0]);
  const charts = new Array(n);
  let x = 0, y = 0, row = 0;
  for (const [k, w, h] of size) {
    if (x + w > WIDTH) { x = 0; y += row; row = 0; }
    charts[k] = [x, y, w, h];
    x += w;
    row = Math.max(row, h);
  }
  return { charts, height: y + row };
}

/** The whole picture's plan: surfaces, then the ornaments' points, then the air's colours and, under them, how much sun it has. */
export function planLight(surfaces, ornamentPoints, bounds, wallKind) {
  const { charts, height } = chartsOf(surfaces, wallKind);
  const ornaments = height + ORNAMENT_ROW, air = ornaments + Math.ceil(ornamentPoints / WIDTH) + 1;
  const nx = Math.ceil((bounds.max[0] - bounds.min[0]) / AIR.cell), nz = Math.ceil((bounds.max[2] - bounds.min[2]) / AIR.cell);
  const airRows = Math.ceil((nx * nz * AIR.levels) / WIDTH);
  return { charts, ornaments, air, airRows, nx, nz, width: WIDTH, height: air + 2 * airRows };
}

/** The place in the picture of every corner of the surfaces. */
export function surfaceUv(plan) {
  const uv = new Float32Array(plan.charts.length * 8);
  plan.charts.forEach(([x, y, w, h], k) => {
    const [x0, x1, y0, y1] = [x + 0.5, x + w - 0.5, y + 0.5, y + h - 0.5];
    uv.set([x0, y0, x1, y0, x1, y1, x0, y1], 8 * k);
  });
  for (let i = 0; i < uv.length; i += 2) { uv[i] /= plan.width; uv[i + 1] /= plan.height; }
  return uv;
}

/** ...and of every point of the ornaments. */
export function ornamentUv(plan, count) {
  const uv = new Float32Array(2 * count);
  for (let i = 0; i < count; i++) {
    uv[2 * i] = ((i % WIDTH) + 0.5) / plan.width;
    uv[2 * i + 1] = (plan.ornaments + Math.floor(i / WIDTH) + 0.5) / plan.height;
  }
  return uv;
}

/** A number for the shapes a picture was made for: a map that changed since has no stored light and keeps the older shade. */
export function markOf(surfaces, ornamentPoints) {
  let h = 2166136261 ^ ornamentPoints;
  for (const v of surfaces.position) h = Math.imul(h ^ Math.round(v * 100), 16777619);
  return (h >>> 0).toString(16);
}

const MOST = 2.5; // the strongest light the picture can hold; the pixels hold its root

/** One map's stored light, loaded. */
export class StoredLight {
  constructor(plan, bounds, pixels) {
    Object.assign(this, { plan, bounds, pixels });
    this.texture = new THREE.DataTexture(pixels, plan.width, plan.height);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  /** The light in the air at a place, soft from one stored place to the next: out = [r, g, b, sun 0 to 1]. */
  at(x, y, z, out = [0, 0, 0, 0]) {
    const { plan: q, bounds: { min }, pixels: d } = this;
    const on = (v, n) => { const c = Math.min(n - 1.001, Math.max(0, v)); return [Math.floor(c), c - Math.floor(c)]; };
    const [i, a] = on((x - min[0]) / AIR.cell - 0.5, q.nx), [j, b] = on((z - min[2]) / AIR.cell - 0.5, q.nz), [k, c] = on((y - min[1]) / AIR.rise - 0.5, AIR.levels);
    out[0] = out[1] = out[2] = out[3] = 0;
    for (let n = 0; n < 8; n++) {
      const w = (n & 1 ? a : 1 - a) * (n & 2 ? b : 1 - b) * (n & 4 ? c : 1 - c);
      if (w === 0) continue;
      const at = ((k + (n >> 2)) * q.nz + j + ((n >> 1) & 1)) * q.nx + i + (n & 1), p = 4 * (q.air * q.width + at), s = p + 4 * q.airRows * q.width;
      for (let m = 0; m < 3; m++) out[m] += w * (d[p + m] / 255) ** 2 * MOST;
      out[3] += (w * d[s]) / 255;
    }
    return out;
  }

  dispose() {
    this.texture.dispose();
  }
}

export const LIGHT_SCALE = MOST;

/** Reads a picture's pixels as they are: no colour management, nothing flipped. */
async function pixelsOf(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const image = await createImageBitmap(await answer.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
  const c = canvas.getContext("2d", { willReadFrequently: true });
  c.drawImage(image, 0, 0);
  const { data } = c.getImageData(0, 0, image.width, image.height);
  return { width: image.width, height: image.height, data: new Uint8Array(data.buffer) };
}

/** Has the browser fetch a look's picture before the match needs it. */
export function warmLight(name, look) {
  fetch(new URL(`../light/${name}-${look}.png`, import.meta.url), { priority: "low" }).catch(() => {});
}

/** The stored light of a map's look, or null where there is none or it was made for other shapes. */
export async function loadLight(name, look, plan, bounds, mark) {
  try {
    const url = new URL(`../light/${name}-${look}.png`, import.meta.url);
    const list = await (await fetch(new URL("../light/marks.json", import.meta.url))).json();
    if (list[`${name}-${look}`] !== mark) return null;
    const { width, height, data } = await pixelsOf(url);
    return width === plan.width && height === plan.height ? new StoredLight(plan, bounds, data) : null;
  } catch {
    return null; // the shade as it was before
  }
}
