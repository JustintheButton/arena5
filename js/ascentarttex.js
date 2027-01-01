// The painted town's surfaces (ascentart.js): the hand-made textures, the pictures of the map's shade and ground, the one
// material that paints every kind of surface, and the sky. All made here in code; no image files.
import * as THREE from "../vendor/three.module.js";
import { fbm, noise, random } from "./mapart.js";
import { KIND } from "./ascentartplan.js";

const SIZE = 512; // px of a layer
/** The layers of the texture array and the metres one repeat covers. */
export const LAYER = { plaster: [0, 3], brick: [1, 2], ashlar: [2, 3], paving: [3, 3.1], cobble: [4, 2.1], wood: [5, 2], tile: [6, 2], grass: [7, 3], slate: [8, 3] };

/** How deep a layer's relief is in metres (in its alpha), and how much it shines: the sun on it, and the sky at a low angle. */
const RELIEF = { plaster: [0.007, 0], brick: [0.012, 0], ashlar: [0.016, 0.04], paving: [0.012, 0.1], cobble: [0.03, 0.14], wood: [0.008, 0.05], grass: [0.03, 0], slate: [0.01, 0.2] };

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Rows of blocks with rounded corners: for every pixel how far it is inside its block (px), and that block's number. */
function rows(size, count, widths, rand, wobble = null, corner = 0.16) {
  const h = size / count;
  const inside = new Float32Array(size * size), id = new Uint16Array(size * size);
  let next = 0;
  for (let r = 0; r < count; r++) {
    const n = Math.max(1, Math.round(size / (h * (widths[0] + rand() * (widths[1] - widths[0])))));
    const cuts = Array.from({ length: n }, (_, k) => ((k + (rand() - 0.5) * 0.4) * size) / n + (r % 2 ? size / n / 2 : 0));
    const own = next;
    next += n;
    for (let y = Math.floor(r * h); y < Math.floor((r + 1) * h); y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const off = wobble ? (wobble[i] - 0.5) * h * 1.3 * corner : 0;
        const px = x + off, py = y - r * h + off * 0.6;
        let k = 0, best = Infinity;
        for (let c = 0; c < n; c++) { const d = ((px - cuts[c]) % size + size) % size; if (d < best) { best = d; k = c; } }
        const wide = ((cuts[(k + 1) % n] - cuts[k]) % size + size) % size || size;
        const ex = Math.min(best, wide - best), ey = Math.min(py, h - py);
        const round = h * corner;
        inside[i] = ex < round && ey < round ? round - Math.hypot(round - ex, round - ey) : Math.min(ex, ey);
        id[i] = own + k;
      }
    }
  }
  return { inside, id, count: next };
}

/** The layers, row 0 at the foot. `put(i, r, g, b, high)` writes 0..1; high: how far it stands out, for the relief (RELIEF). */
const PAINT = {
  // Trowelled plaster: broad soft strokes and hardly any grain.
  plaster(put, rand) {
    const soft = fbm(SIZE, SIZE, 3, 3, 4, rand), stroke = fbm(SIZE, SIZE, 14, 5, 3, rand), grit = fbm(SIZE, SIZE, 40, 40, 2, rand);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const v = 0.94 + 0.09 * (soft[i] - 0.5) + 0.07 * (stroke[i] - 0.5);
      put(i, v, v * 0.995, v * 0.985, 0.5 + 0.9 * (soft[i] - 0.5) + 1.1 * (stroke[i] - 0.5) + 0.35 * (grit[i] - 0.5));
    }
  },
  brick(put, rand) {
    const wob = fbm(SIZE, SIZE, 8, 8, 3, rand), soft = fbm(SIZE, SIZE, 10, 10, 3, rand);
    const { inside, id, count } = rows(SIZE, 20, [2.5, 2.9], rand, wob);
    const tone = Array.from({ length: count }, () => [0.82 + rand() * 0.3, rand()]);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const [t, warm] = tone[id[i]];
      const m = step(1.2, 3, inside[i]), top = 0.94 + 0.14 * (soft[i] - 0.4);
      const c = [0.72 + 0.06 * warm, 0.49 + 0.09 * warm, 0.40 + 0.08 * warm].map((v) => v * t * top);
      put(i, c[0] * m + 0.72 * (1 - m), c[1] * m + 0.63 * (1 - m), c[2] * m + 0.54 * (1 - m), 0.7 * step(0.4, 4.2, inside[i]) + 0.3 * soft[i]);
    }
  },
  ashlar(put, rand) {
    const wob = fbm(SIZE, SIZE, 4, 4, 3, rand), soft = fbm(SIZE, SIZE, 6, 6, 4, rand);
    const { inside, id, count } = rows(SIZE, 6, [1.4, 2.2], rand, wob);
    const tone = Array.from({ length: count }, () => 0.9 + rand() * 0.14);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const lit = 0.82 + 0.18 * step(0.3, 2.8, inside[i]) + 0.05 * (step(3, 6, inside[i]) - step(6, 12, inside[i]));
      const v = tone[id[i]] * lit * (0.96 + 0.12 * (soft[i] - 0.5));
      put(i, v * 0.98, v * 0.95, v * 0.89, 0.62 * step(0, 9, inside[i]) + 0.38 * soft[i]);
    }
  },
  // Big worn slabs, their joints soft and a little sunken.
  paving(put, rand) {
    const wob = fbm(SIZE, SIZE, 5, 5, 3, rand), soft = fbm(SIZE, SIZE, 5, 5, 4, rand);
    const { inside, id, count } = rows(SIZE, 5, [1.1, 2.1], rand, wob, 0.07);
    const tone = Array.from({ length: count }, () => [0.9 + rand() * 0.14, rand()]);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const [t, warm] = tone[id[i]];
      const v = t * (0.86 + 0.14 * step(0.2, 2.2, inside[i])) * (0.96 + 0.12 * (soft[i] - 0.5));
      put(i, v * (0.95 + 0.03 * warm), v * 0.93, v * (0.9 - 0.04 * warm), 0.6 * step(0, 5, inside[i]) + 0.4 * soft[i]);
    }
  },
  // Square tiles of slate, half a metre each.
  slate(put, rand) {
    const soft = fbm(SIZE, SIZE, 6, 6, 4, rand), n = 6, h = SIZE / n;
    const tone = Array.from({ length: n * n }, () => [0.86 + rand() * 0.2, rand()]);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x, [t, cool] = tone[Math.floor(y / h) * n + Math.floor(x / h)];
      const e = Math.min(x % h, h - (x % h), y % h, h - (y % h));
      const v = t * (0.8 + 0.2 * step(0.2, 2.4, e)) * (0.95 + 0.16 * (soft[i] - 0.5));
      put(i, v * (0.93 - 0.03 * cool), v * 0.94, v * (0.94 + 0.04 * cool), 0.55 * step(0, 4.5, e) + 0.3 * soft[i] + 0.15 * t);
    }
  },
  cobble(put, rand) {
    const wob = fbm(SIZE, SIZE, 10, 10, 2, rand), soft = fbm(SIZE, SIZE, 5, 5, 3, rand);
    const { inside, id, count } = rows(SIZE, 13, [1, 1.35], rand, wob, 0.34);
    const tone = Array.from({ length: count }, () => [0.84 + rand() * 0.22, rand()]);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const [t, warm] = tone[id[i]];
      const v = t * (0.76 + 0.24 * step(0.4, 5.5, inside[i])) * (0.95 + 0.14 * (soft[i] - 0.5));
      put(i, v * (0.94 + 0.05 * warm), v * 0.91, v * (0.9 - 0.06 * warm), 0.8 * Math.sqrt(step(0, 15, inside[i])) + 0.2 * soft[i]);
    }
  },
  wood(put, rand) {
    const grain = noise(SIZE, SIZE, 3, 70, rand), streak = noise(SIZE, SIZE, 2, 22, rand);
    const n = 8, h = SIZE / n;
    const tone = Array.from({ length: n }, () => [0.88 + rand() * 0.2, rand() * SIZE]);
    for (let y = 0; y < SIZE; y++) {
      const b = Math.floor(y / h), e = Math.min(y - b * h, (b + 1) * h - y);
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const butt = Math.abs(((x - tone[b][1] + SIZE * 1.5) % SIZE) - SIZE / 2);
        const v = tone[b][0] * (0.94 + 0.12 * (streak[i] - 0.5) + 0.08 * (grain[i] - 0.5)) * (0.55 + 0.45 * step(0.3, 2.6, Math.min(e, butt + 0.6)));
        put(i, v * 0.98, v * 0.9, v * 0.8, 0.65 * step(0, 4, Math.min(e, butt + 0.6)) + 0.2 * streak[i] + 0.15 * grain[i]);
      }
    }
  },
  // Half-round roof tiles in rows: u across the slope, v up it.
  tile(put, rand) {
    const across = 9, along = 6;
    const tone = Array.from({ length: across * along }, () => [0.84 + rand() * 0.24, rand()]);
    for (let y = 0; y < SIZE; y++) {
      const fy = (y / SIZE) * along, r = Math.floor(fy), v = fy - r;
      for (let x = 0; x < SIZE; x++) {
        const fx = (x / SIZE) * across, c = Math.floor(fx), u = (fx - c) * 2 - 1;
        const [t, warm] = tone[r * across + c];
        const round = Math.sqrt(1 - u * u * 0.96);
        const s = t * (0.45 + 0.55 * round) * (0.62 + 0.38 * step(0, 0.16, v));
        put(y * SIZE + x, s, s * (0.93 + 0.06 * warm), s * (0.88 + 0.1 * warm));
      }
    }
  },
  grass(put, rand) {
    const soft = fbm(SIZE, SIZE, 6, 6, 4, rand), tuft = noise(SIZE, SIZE, 40, 40, rand), blade = noise(SIZE, SIZE, 120, 60, rand);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const v = 0.72 + 0.3 * (soft[i] - 0.5) + 0.26 * (tuft[i] - 0.5) + 0.12 * (blade[i] - 0.5);
      put(i, v * (0.78 + 0.2 * soft[i]), v, v * 0.52, 0.6 * tuft[i] + 0.4 * blade[i]);
    }
  },
};

let shared = null;
/** The textures, made once: {layers (an array of the surfaces), mottle (four soft noises, linear)}. */
export function townTextures() {
  if (shared) return shared;
  const names = Object.keys(LAYER);
  const data = new Uint8Array(SIZE * SIZE * 4 * names.length).fill(255);
  for (const name of names) {
    const from = LAYER[name][0] * SIZE * SIZE * 4;
    PAINT[name]((i, r, g, b, high = 0.5) => {
      data[from + 4 * i] = clamp(r) * 255;
      data[from + 4 * i + 1] = clamp(g) * 255;
      data[from + 4 * i + 2] = clamp(b) * 255;
      data[from + 4 * i + 3] = clamp(high) * 255;
    }, random(100 + LAYER[name][0]));
  }
  const layers = new THREE.DataArrayTexture(data, SIZE, SIZE, names.length);
  layers.colorSpace = THREE.SRGBColorSpace;
  const n = 256, soft = new Uint8Array(n * n * 4), rand = random(77);
  for (let k = 0; k < 4; k++) {
    const f = fbm(n, n, 5, 5, 4, rand);
    let lo = 1, hi = 0;
    for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < n * n; i++) soft[4 * i + k] = ((f[i] - lo) / (hi - lo)) * 255;
  }
  const mottle = new THREE.DataTexture(soft, n, n);
  for (const t of [layers, mottle]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
  }
  shared = { layers, mottle };
  return shared;
}

const CELL = 0.25; // m a cell of the ground's picture

/**
 * What the shader has to know of the ground, seen from above: red how near something higher stands (the soft dark at its
 * foot), green how much sky a place sees, blue grass, alpha where feet have trodden. {texture, rect}.
 */
export function groundPicture(map, beds) {
  const { min, max } = map.bounds;
  const nx = Math.ceil((max[0] - min[0]) / CELL), nz = Math.ceil((max[2] - min[2]) / CELL);
  const high = new Float32Array(nx * nz).fill(min[1]);
  for (const b of map.boxes) {
    if (b.min[1] > min[1] + 0.01) continue;
    const i0 = Math.max(0, Math.round((b.min[0] - min[0]) / CELL)), i1 = Math.min(nx, Math.round((b.max[0] - min[0]) / CELL));
    const j0 = Math.max(0, Math.round((b.min[2] - min[2]) / CELL)), j1 = Math.min(nz, Math.round((b.max[2] - min[2]) / CELL));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) high[j * nx + i] = Math.max(high[j * nx + i], b.max[1]);
  }
  const wall = max[1] - 0.01;
  // The sky a place sees, on cells of a metre.
  const C = 4, cx = Math.ceil(nx / C), cz = Math.ceil(nz / C);
  let open = new Float32Array(cx * cz).fill(-1);
  const h = (i, j) => high[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  const dirs = Array.from({ length: 12 }, (_, k) => [Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6)]);
  for (let j = 0; j < cz; j++) {
    for (let i = 0; i < cx; i++) {
      const [fi, fj] = [i * C + 2, j * C + 2], y = h(fi, fj);
      if (y >= wall) continue;
      let sum = 0;
      for (const [dx, dz] of dirs) {
        let slope = 0;
        for (const d of [1, 2, 3.2, 5, 8, 12]) slope = Math.max(slope, (Math.min(h(fi + Math.round((dx * d) / CELL), fj + Math.round((dz * d) / CELL)), y + 9) - y) / d);
        sum += 1 - slope / Math.sqrt(1 + slope * slope);
      }
      open[j * cx + i] = sum / dirs.length;
    }
  }
  for (let pass = 0; pass < 3; pass++) { // into the walls' own cells, so that nothing bleeds at their feet
    const was = open.slice();
    for (let j = 0; j < cz; j++) for (let i = 0; i < cx; i++) {
      if (was[j * cx + i] >= 0) continue;
      let sum = 0, n = 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = was[clamp(j + b, 0, cz - 1) * cx + clamp(i + a, 0, cx - 1)]; if (v >= 0) { sum += v; n++; } }
      if (n) open[j * cx + i] = sum / n;
    }
  }
  const openAt = (x, z) => {
    const fx = clamp(x - 0.5, 0, cx - 1.001), fz = clamp(z - 0.5, 0, cz - 1.001), i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j;
    const v = (p, q) => Math.max(0.3, open[q * cx + p]);
    return (v(i, j) * (1 - a) + v(i + 1, j) * a) * (1 - b) + (v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a) * b;
  };
  const near = [];
  for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const d = Math.hypot(a, b) * CELL; if (d > 0 && d < 0.8) near.push([a, b, 1 - d]); }
  const total = near.reduce((s, q) => s + q[2], 0) * 0.5;
  const patch = fbm(nx, nz, Math.ceil(nx / 40), Math.ceil(nz / 40), 3, random(9));
  const data = new Uint8Array(nx * nz * 4);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, y = high[k];
      const [x, z] = [min[0] + (i + 0.5) * CELL, min[2] + (j + 0.5) * CELL];
      let dark = 0, wide = 0;
      if (y < wall) {
        for (const [a, b, w] of near) dark += w * clamp((h(i + a, j + b) - y) / 0.9);
        for (const [a, b] of [[5, 0], [-5, 0], [0, 5], [0, -5], [8, 0], [-8, 0], [0, 8], [0, -8]]) wide += h(i + a, j + b) > y + 0.5 ? 0.125 : 0;
      }
      let bed = 0;
      for (const [x0, z0, x1, z1, much] of beds) if (x > x0 && x < x1 && z > z0 && z < z1) bed = Math.max(bed, much * step(0, 1.2, Math.min(x - x0, x1 - x, z - z0, z1 - z)));
      const edge = 0.45 * wide + 0.35 * clamp(dark / total);
      data[4 * k] = clamp(1 - 0.85 * clamp(dark / total)) * 255;
      data[4 * k + 1] = clamp(openAt(x - min[0], z - min[2])) * 255;
      data[4 * k + 2] = clamp(bed * (0.55 + edge + 1.1 * (patch[k] - 0.5))) * 255;
      data[4 * k + 3] = clamp(step(0.55, 0.1, wide + dark / total) * (0.35 + 1.4 * (patch[k] - 0.2))) * 255;
    }
  }
  const texture = new THREE.DataTexture(data, nx, nz);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return { texture, rect: new THREE.Vector4(min[0], min[2], nx * CELL, nz * CELL) };
}

const vec = (hex) => `vec3(${new THREE.Color(hex).toArray().map((v) => v.toFixed(4)).join(", ")})`;
const num = (v) => Number(v).toFixed(4);
const lay = (name, uv = "uv", dx = "dx", dy = "dy") => { const [k, m] = LAYER[name]; const s = num(1 / m); return `textureGrad(artLayers, vec3(${uv} * ${s}, ${k}.0), ${dx} * ${s}, ${dy} * ${s}).rgb`; };
const lift = (name, turned = "false") => `reliefOf = vec4(${LAYER[name][0]}.0, ${num(LAYER[name][1])}, ${num(RELIEF[name][0])}, ${turned} ? 1.0 : 0.0); shine = ${num(RELIEF[name][1])};`;
const is = (kind) => `k == ${KIND[kind]}`;

const COMMON = `
varying vec3 vArtPos;
varying vec3 vArtNormal;
varying vec4 vArtEdge;
varying vec4 vArtInfo;
varying vec2 vArtFold;
varying vec2 vArtArea;
varying vec2 vArtLight;
varying vec3 vArtTint;`;

/** What is the same for every surface of an area, as lists by the area's number, and the areas' marks: a sun, a leaf, a wave, a diamond. */
const areasGlsl = (areas) => {
  const n = areas.length;
  const list = (name, of) => `const vec3 ${name}[${n}] = vec3[${n}](${areas.map((a) => vec(of(a))).join(", ")});`;
  return [
    list("A_SHADE", (a) => a.shade), list("A_BRICK", (a) => a.brick), list("A_STONE", (a) => a.stone), list("A_FLOOR", (a) => a.floorTint),
    list("A_BAND", (a) => a.band[0]), list("A_MARK", (a) => a.band[1]), list("A_CRATE", (a) => a.crate[0]), list("A_CRATE_BAND", (a) => a.crate[1]), list("A_CRATE_MARK", (a) => a.crate[2]),
    `const int A_SIGN[${n}] = int[${n}](${areas.map((a) => a.sign).join(", ")});`,
  ].join("\n") + `
float artSign(int which, vec2 p) { // within about half a unit of the middle
  float w = max(fwidth(p.y), fwidth(p.x)) * 0.8 + 0.004, r = length(p);
  if (which == 0) { float ray = abs(sin(atan(p.y, p.x) * 4.0)); return max(smoothstep(0.2 + w, 0.2 - w, r), smoothstep(0.27 - w, 0.27 + w, r) * smoothstep(0.44 + w, 0.44 - w, r) * smoothstep(0.55, 0.4, ray)); }
  if (which == 1) { vec2 q = vec2(p.x + p.y, p.y - p.x) * 0.7071; float leaf = 0.2 * (1.0 - q.x * q.x / 0.18); return smoothstep(-w, w, leaf - abs(q.y)) * smoothstep(0.012, 0.012 + 2.0 * w, abs(q.y)); }
  if (which == 2) { float s = 0.11 * sin(p.x * 6.2832); return max(smoothstep(0.075 + w, 0.075 - w, abs(p.y - 0.17 - s)), smoothstep(0.075 + w, 0.075 - w, abs(p.y + 0.17 - s))); }
  return smoothstep(0.3 + w, 0.3 - w, abs(p.x) + abs(p.y));
}`;
};

/** The painting itself, for one look. `p` is the look's block in ascentart.js. */
function paintGlsl(p, roofs) {
  const c = p.colours;
  const under = roofs.map(([x0, z0, x1, z1, y, dark], i) => `
{ vec2 q = min(P.xz - vec2(${num(x0)}, ${num(z0)}), vec2(${num(x1)}, ${num(z1)}) - P.xz); if (P.y < ${num(y)} + 0.02) roof${""} *= 1.0 - ${num(dark)} * smoothstep(-0.3, 1.6, min(q.x, q.y)); }`).join("");
  return `
vec3 P = vArtPos, N = normalize(vArtNormal);
int k = int(vArtInfo.x + 0.5), area = int(vArtArea.x + 0.5), skin = int(vArtArea.y + 0.5);
float h = P.y - vArtInfo.y, seed = vArtInfo.w;
bool flat_ = N.y > 0.5;
vec4 ground = texture2D(artGround, (P.xz + N.xz * 0.3 - artRect.xy) / artRect.zw);
float eL = vArtEdge.x, eR = vArtEdge.y, eB = vArtEdge.z, eT = vArtEdge.w;
float eu = min(eL, eR), ev = min(eB, eT), e4 = min(eu, ev);
float roof = 1.0;
${under}
float sky_ = flat_ ? ground.g : mix(mix(0.72, ground.g, k == 0 ? 0.25 : 0.8), 1.0, clamp((k == 0 ? P.y - 4.5 : h) / 11.0, 0.0, 1.0));
float touch_ = flat_ ? ground.r : mix(${num(p.shade.foot)}, 1.0, smoothstep(0.0, 1.1, h));
touch_ *= mix(${num(p.shade.fold)}, 1.0, smoothstep(0.0, 1.3, min(vArtFold.x, vArtFold.y)));
if (N.y < -0.5) touch_ *= 0.6;
float artShade = mix(${num(p.shade.deep)}, 1.0, sky_) * touch_ * roof;
float artGlow = 0.0, shine = 0.0, sharp = 48.0;
vec3 col, artN = N;
vec4 reliefOf = vec4(-1.0, 1.0, 0.0, 0.0); // the layer, the metres of a repeat, its depth, whether it is turned a quarter
${p.plain ? `
col = ${vec(p.plain)};
if (${is("glass")} || ${is("iron")}) col *= 0.72;
` : `
vec2 uv = abs(N.y) > 0.5 ? vec2(P.x, -P.z) : abs(N.x) > abs(N.z) ? vec2(-sign(N.x) * P.z, P.y) : vec2(sign(N.z) * P.x, P.y);
if (${is("tile")} && abs(N.y) < 0.995) { vec2 d = normalize(N.xz + vec2(1e-5)); uv = vec2(dot(P.xz, vec2(-d.y, d.x)), -dot(P.xz, d) * 1.12); }
vec2 dx = dFdx(uv), dy = dFdy(uv);
vec4 m1 = textureGrad(artMottle, uv / 13.0, dx / 13.0, dy / 13.0), m2 = textureGrad(artMottle, uv / 3.4, dx / 3.4, dy / 3.4);
if (${is("wall")}) {
  // Washed plaster: lighter and warmer where the sun has bleached it, damp at the foot, off the brick in patches.
  vec3 wash = vArtTint;
  float up = step(vArtInfo.z + 0.1, P.y);
  wash = mix(wash, wash * ${vec(c.upper)} * 1.08, up * 0.55);
  ${lift("plaster")}
  col = wash * mix(vec3(1.0), ${lay("plaster")} * 1.06, ${num(p.texture)});
  col *= mix(vec3(0.93, 0.92, 0.96), vec3(1.06, 1.04, 1.0), m1.r * 0.7 + m2.r * 0.3);
  float damp = smoothstep(1.5, 0.0, h + (m2.g - 0.5) * 1.6);
  col = mix(col, col * vec3(0.74, 0.72, 0.76), damp * 0.6);
  float drip = smoothstep(0.62, 0.9, m1.b) * smoothstep(2.4, 0.0, abs(P.y - vArtInfo.z + 1.0));
  col *= 1.0 - 0.10 * drip;
  float worn = m1.g * 0.86 + m2.b * 0.14 + ${num(p.brick)} * (0.24 * smoothstep(1.7, 0.2, h) + 0.15 * smoothstep(1.3, 0.1, eu)) - 0.1 * up;
  if (skin != 1) worn = 0.0;
  float bare = skin == 2 ? 1.0 : smoothstep(0.80, 0.812, worn);
  float lip = max(0.0, smoothstep(0.785, 0.80, worn) - bare);
  col = mix(col, col * 1.10, smoothstep(0.77, 0.785, worn) - smoothstep(0.785, 0.80, worn));
  col = mix(col, ${lay("brick")} * A_BRICK[area] * (0.88 + 0.24 * m1.r) * (1.0 - 0.25 * damp), bare);
  if (bare > 0.5) { ${lift("brick")} }
  col *= 1.0 - 0.22 * lip * (1.0 - bare);
  // Corner stones and the plinth: painted on, flush with the wall.
  float course = floor(P.y / 0.42), long_ = mix(0.34, 0.6, mod(course, 2.0));
  float foot = 0.42 + 0.5 * step(0.45, seed) * fract(seed * 5.7);
  float stone = max(step(eu, long_), step(h, foot));
  if (stone > 0.5) {
    ${lift("ashlar")}
    vec3 s = ${lay("ashlar")} * A_STONE[area] * (0.9 + 0.16 * m2.r);
    float line_ = h < foot ? smoothstep(foot, foot - 0.04, h) : smoothstep(long_, long_ - 0.035, eu) * smoothstep(0.0, 0.035, min(fract(P.y / 0.42), 1.0 - fract(P.y / 0.42)) * 0.42 + 0.004);
    col = s * mix(0.7, 1.0, line_);
    if (h < foot) col = mix(col, col * 1.13, smoothstep(foot - 0.1, foot - 0.06, h) * line_);
    col = mix(col, col * vec3(0.76, 0.75, 0.78), damp * 0.5);
  }
  ${p.ivy ? `float vine = ground.b * smoothstep(0.42, 0.7, m2.a * 0.6 + m1.a * 0.55 + 0.012 * (P.y - vArtInfo.z)) * smoothstep(0.35, 0.6, m2.r + 0.2);
  col = mix(col, ${lay("grass")} * ${vec(c.ivy)}, clamp(vine * 1.6, 0.0, 0.92));` : ""}
} else if (${is("paving")} || ${is("cobble")} || ${is("slate")}) {
  vec3 slab = (${is("cobble")} ? ${lay("cobble")} : ${is("slate")} ? ${lay("slate")} : ${lay("paving")}) * A_FLOOR[area];
  if (${is("cobble")}) { ${lift("cobble")} } else if (${is("slate")}) { ${lift("slate")} } else { ${lift("paving")} }
  shine *= 0.6 + 0.8 * m2.g;
  col = slab * mix(vec3(0.90, 0.89, 0.93), vec3(1.07, 1.05, 1.0), m1.r * 0.6 + m2.g * 0.4);
  float green = smoothstep(0.42, 0.62, ground.b + (m2.b - 0.5) * 0.7 + (0.55 - slab.g) * 0.35);
  float soil = smoothstep(0.24, 0.42, ground.b + (m2.r - 0.5) * 0.5) * (1.0 - green);
  col = mix(col, ${vec(c.earth)} * (0.8 + 0.4 * m2.g), soil * 0.75);
  col = mix(col, ${lay("grass")} * mix(${vec(c.grass)}, ${vec(c.grassDry)}, m1.g), green);
  if (green > 0.5) { ${lift("grass")} } shine *= 1.0 - max(green, soil);
  if (e4 < 0.24) { // the curb at a drop: a pale stone, its lip lit
    vec3 s = A_STONE[area] * (0.9 + 0.16 * m2.r);
    col = s * mix(0.72, 1.0, smoothstep(0.24, 0.215, e4)) * (1.0 + 0.16 * smoothstep(0.05, 0.02, e4 + (m2.g - 0.5) * 0.04));
  }
} else if (${is("stone")} || ${is("well")} || ${is("trim")}) {
  vec3 base = ${is("trim")} ? vec3(0.93) : ${lay("ashlar")};
  if (!(${is("trim")})) { ${lift("ashlar")} }
  col = base * (${is("trim")} && vArtInfo.y < -1.0 ? vec3(1.0) : A_STONE[area]) * vArtTint * (0.9 + 0.17 * m2.r);
  if (!flat_ && eT < 0.1) col = A_STONE[area] * mix(0.7, 1.06, smoothstep(0.1, 0.075, eT));
  if (flat_ && e4 < 0.05) col *= 1.1;
  if (${is("well")} && flat_) {
    vec2 q = vec2(eL - eR, eB - eT) * 0.5; float r = length(q);
    vec3 lid = ${lay("wood")} * ${vec(c.wood)};
    col = mix(lid * mix(0.65, 1.0, smoothstep(0.78, 0.7, r)), col, smoothstep(0.76, 0.8, r));
  }
} else if (${is("wood")}) {
  float n = max(1.0, floor((eB + eT) / 1.9 + 0.5)), cell = flat_ ? eB + eT : (eB + eT) / n, lv = flat_ ? eB : mod(eB, cell);
  float v2 = min(lv, cell - lv), e = min(eu, v2);
  bool post = eu < v2 && eu < 0.13;
  vec3 plank = post || flat_ ? ${lay("wood", "uv.yx", "dx.yx", "dy.yx")} : ${lay("wood")};
  ${lift("wood", "(post || flat_)")}
  float frame = 1.0 - smoothstep(0.125, 0.135, e);
  float diag = abs((eL - eR) * 0.5 * cell / max(eL + eR, 0.1) - (lv - cell * 0.5)) ;
  float brace = flat_ ? 0.0 : (1.0 - smoothstep(0.075, 0.085, diag)) * (1.0 - frame);
  col = plank * mix(${vec(c.wood)}, ${vec(c.woodLight)}, max(frame, brace)) * vArtTint * (0.9 + 0.2 * m2.g);
  col *= 1.0 - 0.38 * smoothstep(0.125, 0.135, e) * smoothstep(0.17, 0.135, e);
  if (!flat_) col *= 1.0 - 0.3 * smoothstep(0.075, 0.085, diag) * smoothstep(0.12, 0.085, diag) * (1.0 - frame);
  col *= 1.0 + 0.22 * smoothstep(0.03, 0.008, e + (m2.r - 0.5) * 0.02);
  if (eu < 0.15 && v2 < 0.15) col = ${vec(c.iron)} * (0.95 + 0.25 * smoothstep(0.02, 0.0, e));
} else if (${is("supply")}) {
  shine = 0.55; sharp = 90.0;
  // Our own supply crate: painted panels, a pale band, its area's mark on it.
  float n = max(1.0, floor((eB + eT) / 1.9 + 0.5)), cell = flat_ ? eB + eT : (eB + eT) / n, lv = flat_ ? eB : mod(eB, cell);
  float v2 = min(lv, cell - lv), e = min(eu, v2);
  float frame = 1.0 - smoothstep(0.10, 0.11, e);
  vec2 q = vec2((eL - eR) * 0.5, lv - cell * 0.5);
  col = A_CRATE[area] * (0.93 + 0.14 * m2.g);
  float band = 1.0 - smoothstep(0.23, 0.24, abs(q.y));
  col = mix(col, A_CRATE_BAND[area] * (0.94 + 0.1 * m2.r), band);
  col = mix(col, A_CRATE_MARK[area], artSign(A_SIGN[area], q / 0.42) * step(abs(q.x), 0.21));
  if (area > 0) { // lit glass in a dark frame, one brace across, facets behind the pane
    float wide = eL + eR, along = eL / max(wide, 0.01), up_ = lv / max(cell, 0.01), brace = abs(along - up_) * min(wide, cell);
    float s_ = 0.46, fa = abs(fract((eL + lv) / s_) - 0.5) * 2.0, fb = abs(fract((eL - lv) / s_) - 0.5) * 2.0;
    float grid_ = max(smoothstep(0.90, 0.98, fa), smoothstep(0.90, 0.98, fb)), facet = 0.5 * (fa + fb);
    float lit_ = clamp(0.12 + 0.62 * up_ + 0.30 * (facet - 0.5) + (along > up_ ? 0.10 : -0.06), 0.0, 1.0);
    col = mix(vec3(0.045, 0.26, 0.15), vec3(0.36, 0.86, 0.60), lit_) + vec3(0.10, 0.16, 0.13) * grid_;
    artGlow = (0.10 + 0.22 * lit_) * (1.0 - frame);
    float bar_ = 1.0 - smoothstep(0.05, 0.06, brace);
    col = mix(col, vec3(0.085, 0.08, 0.09) * (0.9 + 0.3 * m2.g), max(frame, bar_)); artGlow *= 1.0 - bar_;
  } else
  col = mix(col, A_CRATE[area] * 0.72, frame);
  col *= 1.0 - 0.35 * smoothstep(0.10, 0.11, e) * smoothstep(0.15, 0.11, e);
  col *= 1.0 + 0.35 * smoothstep(0.025, 0.005, e + (m2.r - 0.5) * 0.02);
  if (area == 0 && eu < 0.2 && v2 < 0.2) col = mix(col, A_CRATE_BAND[area] * 0.8, 0.85);
} else if (${is("metal")}) {
  float s = min(mod(eL, 1.05), 1.05 - mod(eL, 1.05));
  col = ${vec(c.metal)} * (0.92 + 0.16 * m2.g); shine = 0.4 + 0.3 * m2.r; sharp = 26.0;
  if (A_SIGN[area] == 0) { // the pump of the A side: riveted plates of dark iron, a brass pipe round it, gauges
    float w = eL + eR, n = max(1.0, floor(w / 1.5 + 0.5)), c1 = w / n, a1 = mod(eL, c1), s1 = min(a1, c1 - a1), top_ = flat_ ? 9.0 : eT;
    float rows_ = min(abs(top_ - 1.15), min(abs(eB - 0.3), abs(top_ - 0.12)));
    col = ${vec(c.pump)} * (0.9 + 0.2 * m2.g) * mix(0.55, 1.0, smoothstep(0.008, 0.02, min(s1, rows_)));
    vec2 rv = vec2(abs(fract(P.y / 0.16) - 0.5) * 0.16, abs(s1 - 0.07)), rh = vec2(abs(fract(eL / 0.16) - 0.5) * 0.16, abs(rows_ - 0.07));
    col *= 1.0 + 0.55 * max(smoothstep(0.026, 0.014, length(rv)), smoothstep(0.026, 0.014, length(rh)));
    if (!flat_) {
      vec2 g = vec2(a1 - c1 * 0.5, top_ - 0.64); float r = length(g);
      float pipe = abs(top_ - 0.64);
      if (pipe < 0.055) col = ${vec(c.brass)} * mix(0.6, 1.25, smoothstep(0.055, 0.0, abs(pipe - 0.012)));
      if (r < 0.3) col = ${vec(c.brass)} * mix(0.72, 1.12, smoothstep(0.3, 0.27, r));
      if (r < 0.235) {
        float hand = step(abs(dot(g, normalize(vec2(0.7, -1.0 + c1)))), 0.012) * step(0.0, dot(g, vec2(-0.8, -0.6)));
        float tick = step(0.17, r) * step(0.93, abs(sin(atan(g.y, g.x) * 6.0)));
        col = mix(${vec(c.lamp)}, ${vec(c.pump)}, max(hand, tick)); artGlow = 0.55 * (1.0 - max(hand, tick));
      }
    }
  } else if (!flat_) {
    float vent = step(0.55, eT) * step(eT, 1.25) * step(0.2, s);
    col *= 1.0 - 0.42 * vent * smoothstep(0.35, 0.6, abs(fract(eT / 0.1) - 0.5) * 2.0);
    float door = smoothstep(0.0, 0.02, abs(eB - 0.35)) * smoothstep(0.0, 0.02, abs(eT - 0.42)) * smoothstep(0.0, 0.022, s);
    col *= mix(0.55, 1.0, door);
    float lamp_ = step(0.42, s) * step(0.2, eT) * step(eT, 0.29);
    col = mix(col, ${vec(c.lamp)}, lamp_); artGlow = max(artGlow, lamp_ * 0.9);
  }
  col *= 1.0 + 0.4 * smoothstep(0.035, 0.01, e4 + (m2.r - 0.5) * 0.03);
} else if (${is("bed")}) {
  float rim = smoothstep(0.31, 0.3, e4);
  vec3 soilCol = ${vec(c.earth)} * (0.75 + 0.45 * m2.g);
  float green = smoothstep(0.42, 0.58, m2.b * 0.6 + m2.r * 0.5 + 0.22 * smoothstep(0.35, 1.0, e4));
  col = mix(soilCol, ${lay("grass")} * mix(${vec(c.grass)}, ${vec(c.grassDry)}, m1.g), green) * mix(0.7, 1.0, smoothstep(0.3, 0.46, e4));
  col = mix(col, ${lay("ashlar", "(eu < ev ? uv.yx : uv)")} * A_STONE[area] * (0.94 + 0.14 * m2.r) * mix(0.72, 1.06, smoothstep(0.0, 0.03, e4)), rim);
} else if (${is("frieze")}) {
  vec2 q = vec2(fract(uv.x / 0.4) - 0.5, (eB - 0.2) / 0.4);
  col = mix(A_BAND[area], A_MARK[area], artSign(A_SIGN[area], q)) * (0.93 + 0.12 * m2.r);
  col = mix(col, A_MARK[area], step(min(eB, eT), 0.022));
} else if (${is("dial")}) {
  vec2 q = vec2(eL - eR, eB - eT) * 0.5 - vec2(0.0, 0.62); float r = length(q), an = atan(q.x, -q.y);
  col = A_BAND[area] * (0.94 + 0.12 * m2.r) * mix(0.93, 1.0, step(0.02, abs(fract(uv.x / 0.35) - 0.5) * 0.35) * step(0.02, abs(fract(uv.y / 0.35) - 0.5) * 0.35));
  float hour = abs(fract(an / 0.2618 + 0.5) - 0.5) * 0.2618 * r;
  float low = step(q.y, 0.03);
  float ink = low * max(step(hour, 0.016) * step(0.42, r) * step(r, 1.42), max(step(abs(r - 1.42), 0.022), step(abs(r - 1.12), 0.014)));
  ink = max(ink, step(e4, 0.09) * step(0.05, e4));
  col = mix(col, A_MARK[area], ink);
  col = mix(col, ${vec(c.brass)}, artSign(0, q / 0.72));
  col *= 1.0 - 0.45 * step(abs(dot(q, normalize(vec2(1.0, 0.55)))), 0.02) * step(q.y, 0.0) * step(r, 1.1); // the rod's shadow
} else if (${is("tile")}) {
  col = ${lay("tile")} * vArtTint * ${vec(c.tile)} * mix(vec3(0.82, 0.86, 0.95), vec3(1.12, 1.05, 0.98), m1.r * 0.5 + m2.g * 0.5);
} else if (${is("shutter")}) {
  float slat = abs(fract(P.y / 0.085) - 0.5) * 2.0;
  bool rim = min(eu, ev) < 0.055;
  col = vArtTint * (rim ? 1.04 : mix(0.68, 1.06, smoothstep(0.1, 0.75, slat))) * (0.92 + 0.16 * m2.g);
} else if (${is("glass")}) {
  float bar = min(abs(eL - eR) * 0.5, min(abs(mod(eB, 0.52) - 0.02), 1.0));
  float tilt = smoothstep(-0.2, 0.25, fract((uv.x + uv.y * 0.6) * 0.45 + seed) - 0.5);
  col = mix(${vec(c.glass)}, ${vec(c.glassSky)}, tilt * 0.6);
  float lit = step(${num(1 - p.lamps)}, fract(seed * 7.31));
  col = mix(col, ${vec(c.lamp)} * (0.75 + 0.35 * m2.r), lit);
  artGlow = lit * ${num(p.lampGlow)};
  if (eu < 50.0 && (bar < 0.022 || e4 < 0.05)) { col = vec3(0.86, 0.84, 0.8); artGlow = 0.0; }
} else if (${is("leaf")}) {
  col = vArtTint * (0.7 + 0.6 * m2.g);
  if (min(eu, ev) < 50.0) { // a clipped plant: clumps of leaves, darker where it turns away
    vec4 m3 = textureGrad(artMottle, uv / 0.9, dx / 0.9, dy / 0.9);
    float clump = m2.r * 0.45 + m3.g * 0.65;
    col *= mix(0.6, 1.3, smoothstep(0.36, 0.76, clump)) * mix(0.78, 1.0, smoothstep(0.0, 0.16, min(eu, ev)));
  }
} else if (${is("iron")}) {
  col = vArtTint;
} else {
  col = ${lay("wood")} * ${vec(c.wood)} * vArtTint;
}
${p.snow ? `
// Snow: on all that faces up, trodden thin where people walk; a rim on crates and ledges; a drift at the walls' feet.
float lie = smoothstep(0.35, 0.75, N.y);
float trod = (${is("paving")} || ${is("cobble")} || ${is("slate")}) ? smoothstep(0.66, 0.72, ground.a * 0.62 + m2.g * 0.42 + (0.9 - col.g) * 0.12) : 0.0;
if (${is("tile")}) lie *= 0.96;
float snow_ = lie * (1.0 - ${num(p.snow.trodden)} * trod);
bool ledge = !(${is("wall")}) || eT < 0.5;
if (N.y < 0.35 && N.y > -0.3) {
  float hang = 0.05 + 0.09 * m2.r + 0.05 * sin(uv.x * 7.0 + m1.g * 20.0);
  if (eT < 50.0 && !(${is("wall")}) && !(${is("glass")}) && !(${is("shutter")}) && !(${is("frieze")}) && !(${is("dial")})) snow_ = max(snow_, smoothstep(hang + 0.012, hang - 0.012, eT));
  float drift = 0.07 + 0.2 * m2.b + 0.1 * smoothstep(1.5, 0.0, min(vArtFold.x, vArtFold.y));
  if (h > -1.0 && h < 1.0) snow_ = max(snow_, smoothstep(drift + 0.02, drift - 0.02, h));
}
col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, ${num(p.snow.keepColour)});
vec3 white_ = mix(${vec(p.snow.shade)}, ${vec(p.snow.light)}, 0.55 + 0.45 * m2.r) * (0.96 + 0.08 * m1.g);
col = mix(col, white_, clamp(snow_, 0.0, 1.0));
artGlow *= 1.0 - snow_;
` : ""}`}
${p.plain ? "" : `if (reliefOf.x >= 0.0 && (abs(N.y) > 0.995 || abs(N.y) < 0.1)) {
  float wide_ = max(length(dx), length(dy)), e_ = max(reliefOf.y / 400.0, wide_), deep_ = reliefOf.z * (1.0 - smoothstep(0.02, 0.09, wide_));
  if (deep_ > 0.0) {
    vec3 T = abs(N.y) > 0.5 ? vec3(1.0, 0.0, 0.0) : abs(N.x) > abs(N.z) ? vec3(0.0, 0.0, -sign(N.x)) : vec3(sign(N.z), 0.0, 0.0), B = abs(N.y) > 0.5 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
    bool turn_ = reliefOf.w > 0.5;
    vec2 q_ = (turn_ ? uv.yx : uv) / reliefOf.y, gx = (turn_ ? dx.yx : dx) / reliefOf.y, gy = (turn_ ? dy.yx : dy) / reliefOf.y; float s_ = e_ / reliefOf.y;
    float h0 = textureGrad(artLayers, vec3(q_, reliefOf.x), gx, gy).a, hu = textureGrad(artLayers, vec3(q_ + vec2(s_, 0.0), reliefOf.x), gx, gy).a, hv = textureGrad(artLayers, vec3(q_ + vec2(0.0, s_), reliefOf.x), gx, gy).a;
    vec2 slope = clamp(vec2(hu - h0, hv - h0) * deep_ / e_, -1.2, 1.2);
    if (turn_) slope = slope.yx;
    artN = normalize(N - T * slope.x - B * slope.y);
  }
}
`}diffuseColor.rgb = col;`;
}

/** The one material of the town. roofs: [x0, z0, x1, z1, y] of what one can stand under. */
export function townMaterial(p, areas, { layers, mottle }, ground, roofs, light) {
  const material = new THREE.MeshLambertMaterial();
  const uniforms = {
    artLayers: { value: layers }, artMottle: { value: mottle }, artGround: { value: ground.texture }, artRect: { value: ground.rect }, ...light,
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 artEdge;\nattribute vec4 artInfo;\nattribute vec2 artFold;\nattribute vec2 artArea;\nattribute vec2 artLight;\nattribute vec3 color;${COMMON}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
vArtPos = (modelMatrix * vec4(position, 1.0)).xyz;
vArtNormal = normal;
vArtEdge = artEdge;
vArtInfo = artInfo;
vArtFold = artFold;
vArtArea = artArea;
vArtLight = artLight;
vArtTint = color;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
uniform highp sampler2DArray artLayers;
uniform sampler2D artMottle;
uniform sampler2D artGround;
uniform vec4 artRect;
uniform sampler2D artLightMap;
uniform float artLightOn;
uniform float artLightScale;
uniform vec3 artSun;${COMMON}
${areasGlsl(areas)}`)
      .replace("#include <map_fragment>", paintGlsl(p, roofs))
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(artN, 0.0)).xyz);")
      .replace("#include <aomap_fragment>", `if (artLightOn > 0.5) {
  vec3 stored = texture2D(artLightMap, vArtLight).rgb;
  stored *= stored * artLightScale;
  reflectedLight.indirectDiffuse = diffuseColor.rgb * stored * (1.0 + 0.9 * (artN.y - N.y));
  if (shine > 0.0) { // the sun on worn stone, steel and glass, and the sky in it at a low angle
    vec3 eye_ = normalize(cameraPosition - P), sunIn = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.03));
    float low_ = pow(1.0 - clamp(dot(artN, eye_), 0.0, 1.0), 4.0);
    totalEmissiveRadiance += shine * (sunIn * pow(max(dot(artN, normalize(eye_ + artSun)), 0.0), sharp) * 1.6 + stored * low_ * 0.9);
  }
} else {
  reflectedLight.indirectDiffuse *= artShade${p.plain ? "" : " * A_SHADE[area]"};
  reflectedLight.directDiffuse *= mix(1.0, artShade, 0.35);
}
totalEmissiveRadiance += col * artGlow;`);
  };
  material.customProgramCacheKey = () => `town:${p.name}`;
  return material;
}

// ---- the sky ----

const SKY_VERTEX = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w * 0.999999; // on the far plane
}`;

const SKY_PAINT = `
varying vec2 vUv;
uniform vec3 zenith, middle, horizon, cloudLight, cloudShade, hillsNear, hillsFar, sunColour, sunDir;
uniform float cover, haze;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float puff(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
// Heaped clouds: big round masses with flat feet, over a direction.
float mass(vec3 d) {
  vec3 q = vec3(d.x, d.y * 2.1, d.z) * 2.6 + vec3(3.0, 0.0, 9.0);
  float big = n3(q * 0.9) * 0.62 + n3(q * 2.1 + 5.0) * 0.38;
  return big * 0.62 + puff(q * 2.2) * 0.42;
}
float ridge(float a, float n, float o) { // round the horizon without a seam
  float x = a * n, i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(hash(vec2(mod(i, n), o)), hash(vec2(mod(i + 1.0, n), o)), f);
}
void main() {
  float az = (vUv.x - 0.5) * 6.2831853, el = mix(-0.12, 1.5708, vUv.y * vUv.y);
  vec3 d = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  float up = max(d.y, 0.0);
  vec3 col = mix(horizon, middle, smoothstep(0.0, 0.3, up));
  col = mix(col, zenith, smoothstep(0.22, 0.95, up));
  float s = max(dot(d, sunDir), 0.0);
  col += sunColour * (0.20 * pow(s, 5.0) + 0.35 * pow(s, 40.0));
  float m = mass(d), edge = 1.0 - cover;
  float body = smoothstep(edge, edge + 0.045, m) * smoothstep(-0.02, 0.07, d.y);
  float lit = clamp((m - mass(normalize(d + sunDir * 0.075 + vec3(0.0, 0.03, 0.0)))) * 9.0 + 0.52, 0.0, 1.0);
  lit = floor(lit * 4.0 + 0.5 + (puff(d * 14.0) - 0.5) * 1.2) / 4.0; // laid on in a few tones, as with a brush
  vec3 cl = mix(cloudShade, cloudLight, clamp(lit, 0.0, 1.0));
  col = mix(col, cl, body * mix(0.72, 0.97, smoothstep(0.02, 0.3, d.y)));
  float a = vUv.x;
  float far_ = 0.030 + 0.050 * ridge(a, 11.0, 1.0) + 0.016 * ridge(a, 37.0, 2.0);
  float near_ = 0.008 + 0.034 * ridge(a, 17.0, 4.0) + 0.010 * ridge(a, 71.0, 5.0) + 0.004 * ridge(a, 230.0, 6.0);
  if (d.y < far_) col = mix(hillsFar, horizon, haze + (1.0 - haze) * smoothstep(far_, -0.02, d.y) * 0.6);
  if (d.y < near_) col = mix(hillsNear, horizon, haze * 0.7 + 0.5 * smoothstep(near_, -0.03, d.y));
  gl_FragColor = vec4(sqrt(clamp(col * 0.5, 0.0, 1.0)), 1.0);
}`;

/** Paints the sky once into a picture round the horizon and returns {mesh, dispose}. No renderer (tests): an unpainted dome. */
export function paintedSky(renderer, sky, sunDirection) {
  const target = new THREE.WebGLRenderTarget(3072, 768, { depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  if (renderer) {
    const uniforms = { sunDir: { value: sunDirection.clone().normalize() }, cover: { value: sky.cover }, haze: { value: sky.haze } };
    for (const name of ["zenith", "middle", "horizon", "cloudLight", "cloudShade", "hillsNear", "hillsFar", "sunColour"]) uniforms[name] = { value: new THREE.Color(sky[name]) };
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: "varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: SKY_PAINT, depthTest: false, depthWrite: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    plane.frustumCulled = false;
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(plane, new THREE.Camera());
    renderer.setRenderTarget(before);
    plane.geometry.dispose();
    material.dispose();
  }
  const dome = new THREE.ShaderMaterial({
    uniforms: { picture: { value: target.texture } },
    vertexShader: SKY_VERTEX,
    fragmentShader: `
varying vec3 vDir;
uniform sampler2D picture;
void main() {
  vec3 d = normalize(vDir);
  float el = asin(clamp(d.y, -0.119, 1.0));
  vec3 c = texture2D(picture, vec2(atan(d.z, d.x) / 6.2831853 + 0.5, sqrt((el + 0.12) / 1.6908))).rgb;
  gl_FragColor = vec4(c * c * 2.0, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), dome);
  mesh.renderOrder = 0.5; // after the solid things, before the clouds of abilities
  mesh.frustumCulled = false;
  return { mesh, dispose() { mesh.geometry.dispose(); dome.dispose(); target.dispose(); } };
}

/** Snow in the air: a few small flakes in a box that goes with the camera. */
export function flakes({ count, size, colour }) {
  const rand = random(3);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, () => rand()), 3));
  g.setAttribute("own", new THREE.Float32BufferAttribute(Array.from({ length: count }, () => rand()), 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, eye: { value: new THREE.Vector3() }, colour: { value: new THREE.Color(colour) } },
    vertexShader: `
attribute float own;
uniform float time;
uniform vec3 eye;
varying float vShow;
void main() {
  const vec3 R = vec3(22.0, 12.0, 22.0);
  vec3 p = position * R;
  p.y -= time * (0.55 + 0.4 * own);
  p.x += 0.5 * sin(time * 0.6 + own * 40.0) + time * 0.25;
  p.z += 0.4 * cos(time * 0.5 + own * 60.0);
  p = eye + mod(p - eye, R) - 0.5 * R;
  vec4 v = viewMatrix * vec4(p, 1.0);
  float d = -v.z;
  vShow = smoothstep(1.5, 3.0, d) * (1.0 - smoothstep(8.0, 11.0, d));
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp(${num(size)} * (0.6 + 0.7 * own) * projectionMatrix[1][1] / max(d, 0.5), 1.0, 4.0);
}`,
    fragmentShader: `
uniform vec3 colour;
varying float vShow;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(colour, (1.0 - smoothstep(0.35, 1.0, r)) * vShow * 0.6);
}`,
    transparent: true, depthWrite: false, fog: false,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  points.renderOrder = 0.6; // before the abilities' clouds, so that none is drawn over them
  points.name = "flakes";
  return points;
}
