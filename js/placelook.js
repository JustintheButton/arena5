// How a map that says so is dressed: what each of its boxes is, and the colours of its places. Ascent has both
// (ascentlook.js, written with the map); every other map has neither and looks as it did. A box on a raised floor reaches
// down through that floor to the ground, so its height alone does not say what it is.
import * as THREE from "../vendor/three.module.js";
import { ASCENT } from "./ascentlook.js";

const LOOKS = { ascent: ASCENT };
const KINDS = { w: "solid", f: "ground", s: "stair", c: "crate", m: "metal", b: "pillar", v: "crate", k: "crate" };

/** The map's own dress, or null: also when the list is not this map's (another count of boxes). */
export function placeLook(map) {
  const look = LOOKS[map?.name];
  return look && look.kinds.length === map.boxes.length ? look : null;
}

/** box -> kind for a map with a dress, or null. A whole wall (to the bounds' top) is the game's wall whatever the list says. */
export function boxKinds(map) {
  const look = placeLook(map);
  return look ? new Map(map.boxes.map((b, i) => [b, KINDS[look.kinds[i]] ?? "solid"])) : null;
}

const CELL = 1; // metres a cell of the colours' picture

/** The places' colours over the map's floor, soft where two meet: {texture, rect: [x0, z0, width, depth]}, or null. Stored halved, so up to 2. */
export function placeColours(map) {
  const look = placeLook(map);
  if (!look) return null;
  const { min, max } = map.bounds;
  const nx = Math.ceil((max[0] - min[0]) / CELL), nz = Math.ceil((max[2] - min[2]) / CELL);
  let grid = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = min[0] + (i + 0.5) * CELL, z = min[2] + (j + 0.5) * CELL;
      let c = [1, 1, 1];
      for (const [x0, z0, x1, z1, ...rgb] of look.colours) if (x >= x0 && x < x1 && z >= z0 && z < z1) c = rgb;
      grid.set(c, 3 * (j * nx + i));
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    const soft = new Float32Array(grid.length);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        for (let k = 0; k < 3; k++) {
          let sum = 0;
          for (const [a, b] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) sum += grid[3 * (Math.min(nz - 1, Math.max(0, j + b)) * nx + Math.min(nx - 1, Math.max(0, i + a))) + k];
          soft[3 * (j * nx + i) + k] = sum / 5;
        }
      }
    }
    grid = soft;
  }
  const data = new Uint8Array(nx * nz * 4);
  for (let i = 0; i < nx * nz; i++) {
    for (let k = 0; k < 3; k++) data[4 * i + k] = Math.round(Math.min(1, grid[3 * i + k] / 2) * 255);
    data[4 * i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, nx, nz);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, rect: [min[0], min[2], nx * CELL, nz * CELL] };
}

/** Lays the places' colours over a weathered material (mysticart.js weatheredMaterial, whose world position it uses); share: how much of them. */
export function colourByPlace(material, colours, share = 1) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  const uniforms = { placeColours: { value: colours.texture }, placeRect: { value: new THREE.Vector4(...colours.rect) }, placeShare: { value: share } };
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D placeColours;\nuniform vec4 placeRect;\nuniform float placeShare;")
      .replace("#include <roughnessmap_fragment>", "diffuseColor.rgb *= mix(vec3(1.0), 2.0 * texture2D(placeColours, (vWeatherPos.xz - placeRect.xy) / placeRect.zw).rgb, placeShare);\n#include <roughnessmap_fragment>");
  };
  material.customProgramCacheKey = function () { return `${key.call(this)}|places`; };
  return material;
}
