// What the hands' scene is lit by and made of (viewmodel.js): steel and dark polymer that mirror a soft picture of the town round
// them, and the light of the place one stands in, so that the weapon darkens in a doorway and takes the sun in a square.
import * as THREE from "../vendor/three.module.js";

/** The town as a polished plate sees it: a sky, the sun's glare, pale walls with dark gaps between them, the ground. */
function surroundings(sunAt) {
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { sun: { value: sunAt } },
    vertexShader: "varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
varying vec3 d; uniform vec3 sun;
void main() {
  vec3 v = normalize(d); float a = atan(v.z, v.x), up = v.y;
  vec3 c = mix(vec3(0.95, 0.88, 0.82), vec3(0.36, 0.52, 0.86), smoothstep(0.1, 0.8, up)) * 0.95;
  float top = 0.34 + 0.12 * step(0.0, sin(a * 3.0 + 0.6)) + 0.08 * step(0.3, sin(a * 7.0)), gap = smoothstep(0.86, 0.95, abs(sin(a * 2.5 + 0.4)));
  float lit = 0.35 + 0.65 * smoothstep(-0.3, 0.6, dot(normalize(vec3(-v.x, 0.0, -v.z)), sun));
  vec3 wall = mix(vec3(0.74, 0.55, 0.42), vec3(0.62, 0.55, 0.52), step(0.0, sin(a * 2.0))) * lit * mix(1.0, 0.16, gap);
  c = mix(wall, c, smoothstep(top - 0.03, top + 0.03, up));
  c = mix(vec3(0.30, 0.27, 0.27), c, smoothstep(-0.1, -0.04, up));
  c += vec3(1.0, 0.86, 0.66) * (14.0 * smoothstep(0.985, 0.996, dot(v, sun)) + 0.7 * pow(max(dot(v, sun), 0.0), 12.0));
  gl_FragColor = vec4(c, 1.0);
}`,
  }));
  scene.add(dome);
  return { scene, dispose() { dome.geometry.dispose(); dome.material.dispose(); } };
}

/** The picture of surroundings() as the material wants it; once a renderer. */
export function mirrorOf(renderer, sunAt) {
  const maker = new THREE.PMREMGenerator(renderer), around = surroundings(sunAt);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  const target = maker.fromScene(around.scene, 0.015);
  renderer.toneMapping = tone;
  around.dispose();
  maker.dispose();
  return target.texture;
}

/** Steel where the vertex colour is a light grey, polymer where it is dark; the sights' dots shine. cloth: gloves and sleeves, never steel however grey. */
export function gunMaterial(cloth = false) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOwn;\nvarying vec3 vOwnN;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOwn = position;\nvOwnN = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vOwn;
varying vec3 vOwnN;
float ownHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ownNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ownHash(i), ownHash(i + vec3(1, 0, 0)), f.x), mix(ownHash(i + vec3(0, 1, 0)), ownHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(ownHash(i + vec3(0, 0, 1)), ownHash(i + vec3(1, 0, 1)), f.x), mix(ownHash(i + vec3(0, 1, 1)), ownHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace("#include <roughnessmap_fragment>", `
float most_ = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), least_ = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
float grey_ = 1.0 - smoothstep(0.12, 0.3, (most_ - least_) / max(most_, 0.001)), metal_ = ${cloth ? "0.0" : "grey_ * smoothstep(0.1, 0.24, most_)"};
float brush_ = ownNoise(vec3(vOwn.x * 900.0, vOwn.y * 900.0, vOwn.z * 26.0)), cloud_ = ownNoise(vOwn * 46.0), grain_ = ownNoise(vOwn * 1500.0);
float roughnessFactor = mix(${cloth ? "0.86" : "mix(0.82, 0.5, grey_)"} + 0.14 * (grain_ - 0.5), 0.27 + 0.16 * brush_ + 0.16 * cloud_, metal_);
bool lumen_ = diffuseColor.g > 0.9 && diffuseColor.r < 0.4;
diffuseColor.rgb *= mix(0.94 + 0.12 * grain_, 0.9 + 0.1 * brush_, metal_);`)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = metal_ * 0.92;\nif (lumen_) totalEmissiveRadiance += diffuseColor.rgb * 0.9;");
  };
  material.customProgramCacheKey = () => (cloth ? "cloth" : "gun");
  return material;
}

/** The light round the hands: sky, sun and mirror follow the stored light (artlight.js) of where the eye is. */
export class PlaceLight {
  constructor(scene, sky, sun) {
    Object.assign(this, { scene, sky, sun });
    this.now = null;
    this.want = [0, 0, 0, 0];
    this.full = { sky: sky.intensity, sun: sun.intensity };
  }

  /** stored: artlight.js StoredLight or null (the light as it always was). */
  update(stored, eye, dt) {
    if (!stored) {
      if (this.now) { this.now = null; this.sky.color.set(0xffffff); this.sky.intensity = this.full.sky; this.sun.intensity = this.full.sun; this.scene.environmentIntensity = 1; }
      return;
    }
    stored.at(eye.x, eye.y - 0.25, eye.z, this.want);
    if (!this.now) this.now = this.want.slice();
    const k = 1 - Math.exp(-dt * 9);
    for (let i = 0; i < 4; i++) this.now[i] += (this.want[i] - this.now[i]) * k;
    const [r, g, b, sun] = this.now, lum = Math.max(0.04, 0.3 * r + 0.59 * g + 0.11 * b), much = Math.min(1.25, 0.42 + 1.55 * lum); // never so dark that the sights are lost
    this.sky.color.setRGB(0.5 + (0.5 * r) / lum, 0.5 + (0.5 * g) / lum, 0.5 + (0.5 * b) / lum);
    this.sky.intensity = this.full.sky * much;
    this.sun.intensity = this.full.sun * sun;
    this.scene.environmentIntensity = much * (0.55 + 0.45 * sun);
  }
}
