// The five agents' abilities in the world (Jett, Sova, Omen, Sage, Phoenix), from a frame's `agents` (the engine's
// core/include/arena/agents.h write_agent_things and write_agent_slots): the clouds, arrows, ice, crystals, fires, the
// beam, Omen's figure, and what is seen on a player (a dash, a healing, a resurrection). Nothing here decides anything:
// what stands where is the engine's, this file only paints it.
//
// How it is built:
// - every kind of picture is one Batch: one shape drawn many times in one call, filled anew each picture into the same
//   memory. The fields of fire and of ice and the walls of flame keep meshes of their own (they stand still, so only a
//   few numbers change); a field is drawn only where the engine's spreads (Floors). Everything is made at the start:
//   nothing is made or thrown away while the game runs, no lights;
// - the colours are the picture's own (no light of the scene falls on them), written as they shall look on the screen,
//   like the smoke's (smokefx.js). One noise picture (fxtex.js) gives all of them their grain;
// - a snapshot comes 64 times a second and a picture at 60 or more: a thing is matched to its last picture's one, and
//   its age, a clock that only runs forward, says where between its last two places it is drawn;
// - a thing that is gone from the list plays its ending at its last place (END), unless a round was cleared away.
// What blocks the engine's sight is opaque here and no larger than there: the clouds (balls; Omen's is hollow, only its
// surface blocks), the ice, the walls of flame.
import * as THREE from "../vendor/three.module.js";
import { fbm, noiseTexture, puffTexture } from "./fxtex.js";
import { icePlan } from "./iceplan.js";

const TICK = 1 / 64; // s between two snapshots
// Columns of a row of `things` and of `players`.
const [TYPE, TEAM, OWNER, X, Y, Z, YAW, HP, STATE, RADIUS, LEFT, AGE, PITCH] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const [AGENT, BITS, HEAL] = [0, 18, 20];
const SAGE = 3; // of the agents, by number: Jett, Sova, Omen, Sage, Phoenix
const [DASHING, SAFE, WINDING, RAISED] = [1, 4, 16, 64];
// Sizes and times of agents.h.
const CLOUD_DEPLOY = 0.6;
const RECON_EVERY = 1.6;
const FURY_WINDUP = 1;
const FURY_LONG = 66;
const FURY_RADIUS = 1.76;
const WALL_LONG = 2.6;
const WALL_HIGH = 3;
const WALL_THICK = 1.5;
const NO_MAP = { boxes: [], bounds: { min: [-1e6, 0, -1e6], max: [1e6, 1e6, 1e6] } };
const WALL_FORTIFY = 2;
const HANDS_SPREAD = 0.75;
const BLAZE_HIGH = 4;
const BLAZE_TALL = BLAZE_HIGH * 1.09; // with its highest tongues
const BLAZE_HALF = 0.5;
const BLAZE_STEP = 0.8;
const BLAZE_PACE = 28; // m/s the fire wall grows at
const FIRE_POINTS = 28;
const DRONE_STEP = 7 / 64; // m the drone goes in a tick at its full speed
const BEACON_RADIUS = 1.15; // m: ours
const SHADE_NEAR = 0.8; // m from a shade's axis within which a camera would look out of its inside
const NEAR = 0.3; // m from a cloud's surface within which the camera's near plane could cut it

/** Seconds a thing's ending lasts after it is gone from the list. */
const END = {
  jett_cloud: 0.5, dark_cloud: 0.8, recon_bolt: 0.9, drone: 0.05, paranoia: 0.3, slow_field: 0.6, fire_field: 0.6, shade: 0.35, beacon: 0.5,
  blast: 0.12, flashed: 0.15, ice: 0.05,
};
const ENDS_EARLY = { recon_bolt: true, drone: true, ice: true }; // shot to pieces: their time was not over
const MOVES = { cloud_shot: true, shock_bolt: true, recon_bolt: true, drone: true, paranoia: true, slow_shot: true, fireball: true, curveball: true };

// Colours, as on the screen (0 to 1).
const SILVER = [0.86, 0.92, 1];
const ELECTRIC = [0.22, 0.6, 1];
const FROST = [0.7, 0.9, 1];
const WIND = [0.74, 0.87, 1]; // Jett's
const LIFE = [0.3, 0.95, 0.6]; // Sage's healing
const RISE = [0.98, 0.9, 0.55]; // her resurrection
const FLAME = [1, 0.58, 0.16];
const FOE_FLAME = [1, 0.16, 0.2];
const PALE = [0.62, 0.9, 1]; // an aim that would be taken
const REFUSED = [1, 0.22, 0.24];
const WHITE = [1, 1, 1];
const SHADOW = [0.2, 0.15, 0.42]; // Omen's smoke
const EYES = [0.72, 0.78, 1]; // ...and eyes
const ROTOR = [0.75, 0.8, 0.88];
const HOT = [1, 0.93, 0.72]; // a curveball's star
const POP = [1, 0.72, 0.32]; // ...and its burst, from outside in
const POP_CORE = [1, 0.96, 0.84];
const SHADE = 0.1; // how much darker it is in a dark cloud
const HEAT = [[0, 0, 0], [1, 0, 0]]; // which fire a sprite burns with: one's own, the other team's

const SUN = "vec3(0.348, 0.497, 0.795)"; // the stone world's moon (mystic.js), so that shaded things fit in

// ---- Small helpers ----

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mixed = (a, b, t) => a + (b - a) * t;
const within = (least, most, x) => Math.min(Math.max(x, least), most);
/** The same number 0..1 for the same input, always. */
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** 0xRRGGBB as the three numbers of the screen. */
const screen = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const e1 = new THREE.Euler(0, 0, 0, "YXZ");
const UP = new THREE.Vector3(0, 1, 0);

const [FIRES, MARKERS, CRYSTALS] = [4, 4, 8]; // fields of each kind that can be drawn at once
const STRIPS = FIRES + MARKERS + CRYSTALS;
// How a field spreads over the ground (the engine's spreads_to): straight out from its middle, in steps of a quarter of a
// metre at most, up or down no more than half a metre at a step, and not into anything that stands 0.6 m over the ground.
const SPREAD_UP = 0.5;
const SPREAD_OVER = 0.6;
const SPREAD_STEP = 0.25;
const STOREY = 2.5; // m: a box this much higher than the ground beside it is another floor, not a crate
const RAYS = 96; // ways out from the middle that are kept of it
const RINGS = 24; // places along each, the middle and the rim among them: at 5.5 m that is a step of 0.24 m
const FREE = 0.3; // m past its rim that a way without anything in it is given
const PATCHES = 72; // level pieces of ground under one field, at most

// ---- Shaders ----

const shared = { noiseMap: { value: null }, softMap: { value: null }, puffMap: { value: null }, reachMap: { value: null }, time: { value: 0 } };

let soft = null;
/** A tiling noise without fine grain (red coarse, green twice as fine): for heights, which would look like crumpled paper with it. */
function softTexture() {
  if (soft) return soft;
  const n = 128;
  const data = new Uint16Array(n * n * 4); // half floats: in 256 steps a slope read off it would show as stairs
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4;
      data[o] = THREE.DataUtils.toHalfFloat(fbm(x / n, y / n, 4, 2, 511));
      data[o + 1] = THREE.DataUtils.toHalfFloat(fbm(x / n, y / n, 9, 2, 612));
    }
  }
  soft = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  soft.wrapS = soft.wrapT = THREE.RepeatWrapping;
  soft.magFilter = soft.minFilter = THREE.LinearFilter;
  soft.needsUpdate = true;
  return soft;
}

const NOISE = /* glsl */ `
  uniform sampler2D noiseMap;
  uniform float time;
  // Noise on a surface in space (0..1, mostly 0.3 to 0.7): three pictures of it, each from the side it is seen from.
  float tri(vec3 p, vec3 n) {
    vec3 w = n * n;
    return w.x * texture2D(noiseMap, p.zy).r + w.y * texture2D(noiseMap, p.xz).r + w.z * texture2D(noiseMap, p.xy).r;
  }
`;
const SOFT_NOISE = /* glsl */ `
  uniform sampler2D softMap;
  vec2 triSoft(vec3 p, vec3 n) {
    vec3 w = n * n;
    return w.x * texture2D(softMap, p.zy).rg + w.y * texture2D(softMap, p.xz).rg + w.z * texture2D(softMap, p.xy).rg;
  }
`;
/** One drawing of a Batch: where and how large, its colour and strength, four numbers of its own, how it is turned. */
const ONE = /* glsl */ `
  attribute vec4 place;
  attribute vec4 tint;
  attribute vec4 look;
  attribute vec4 turn;
  vec3 spin(vec3 v) { return v + 2.0 * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v); }
`;
const PROJECT = "gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);";
/** Fire's colours by heat (0..1): one's own is gold and orange, the other team's crimson. */
const HEAT_COLORS = /* glsl */ `
  vec3 heatColor(float h, float foe) {
    vec3 a = mix(vec3(0.42, 0.07, 0.02), vec3(0.27, 0.0, 0.06), foe);
    vec3 b = mix(vec3(0.93, 0.33, 0.04), vec3(0.76, 0.02, 0.08), foe);
    vec3 c = mix(vec3(1.0, 0.67, 0.18), vec3(0.97, 0.17, 0.10), foe);
    vec3 d = mix(vec3(1.0, 0.95, 0.7), vec3(1.0, 0.55, 0.3), foe);
    h = mix(h, h * h * 0.95, foe); // darker: it shall not pass for gold
    return h < 0.4 ? mix(a, b, h / 0.4) : h < 0.75 ? mix(b, c, (h - 0.4) / 0.35) : mix(c, d, (h - 0.75) / 0.25);
  }
`;

const SEE_THROUGH = { transparent: true, depthWrite: false, premultipliedAlpha: true }; // colour is written times its strength

function shader(vertexShader, fragmentShader, more = {}, uniforms = {}) {
  return new THREE.ShaderMaterial({ uniforms: { ...shared, ...uniforms }, vertexShader, fragmentShader, ...more });
}

/**
 * How a cloud's surface looks at a place on it (local: metres from its middle, n: the way out there, facing: how
 * squarely it is seen, 0 to 1). within: seen from inside (a dark cloud is hollow), where it is a little calmer.
 */
const CLOUD_COLORS = /* glsl */ `
  // The lumps of a pale cloud (m): the large ones and the small.
  vec2 lumps(vec3 q, vec3 n) { return vec2(triSoft(q, n).r, triSoft(q * 1.35 + vec3(time * 0.02, 0.0, 0.0), n).g); }
  // Jett's: a pale, bright, cauliflowered ball.
  vec3 paleCloud(vec3 local, vec3 n, float facing, float seed) {
    vec3 q = local * 0.13 + seed + vec3(0.0, -time * 0.022, time * 0.008);
    vec2 h = lumps(q, n);
    // Their slopes, over 20 cm each way: they tip the surface to and from the light.
    vec3 side = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 up = cross(n, side);
    vec2 rise = vec2(dot(lumps(q + side * 0.2 * 0.13, n) - h, vec2(3.0, 0.9)), dot(lumps(q + up * 0.2 * 0.13, n) - h, vec2(3.0, 0.9))) / 0.2;
    vec3 b = normalize(n - side * rise.x - up * rise.y);
    float light = 0.62 * max(dot(b, ${SUN}), 0.0) + 0.38 * (0.5 + 0.5 * b.y); // the moon's side and the sky's
    float deep = smoothstep(0.60, 0.40, 0.55 * h.x + 0.45 * h.y); // the hollows between its lumps
    float wisp = smoothstep(0.35, 0.65, tri(q * 1.4 - vec3(0.0, time * 0.03, 0.0), n));
    vec3 col = mix(vec3(0.50, 0.62, 0.79), vec3(0.90, 0.95, 0.99), smoothstep(0.02, 0.84, light - 0.10 * deep + 0.14 * wisp));
    return mix(col, vec3(0.80, 0.89, 1.0), 0.55 * pow(1.0 - facing, 2.5));
  }
  // Omen's: dark violet-blue, turning slowly, lighter violet at its rim.
  vec3 darkCloud(vec3 local, vec3 n, float facing, float seed, float within) {
    float a = time * mix(0.11, 0.07, within) + local.y * 0.22;
    float c = cos(a), s = sin(a);
    vec3 q = vec3(c * local.x - s * local.z, local.y, s * local.x + c * local.z);
    vec3 m = vec3(c * n.x - s * n.z, n.y, s * n.x + c * n.z);
    vec3 w = q * 0.07 + seed;
    float warp = tri(w * 1.6 + vec3(time * 0.01), m) - 0.5;
    float cloud = tri(w * vec3(1.0, 1.9, 1.0) + warp * 0.35, m);
    float vein = tri(w * vec3(1.5, 3.1, 1.5) - warp * 0.5 + 0.37, m);
    float line = pow(1.0 - min(1.0, abs(vein - 0.5) * 9.0), 2.0);
    vec3 col = mix(vec3(0.035, 0.03, 0.10), vec3(0.17, 0.135, 0.36), smoothstep(0.36, 0.68, cloud));
    col += vec3(0.30, 0.23, 0.62) * line * smoothstep(0.38, 0.62, cloud) * mix(0.75, 0.4, within);
    col += vec3(0.40, 0.32, 0.86) * pow(1.0 - facing, 2.6) * (0.55 + 0.9 * cloud) * (1.0 - 0.7 * within);
    return col * (0.86 + 0.2 * n.y);
  }
`;

const BALL_VERTEX = (swell) => /* glsl */ `
  ${ONE}
  varying vec3 vN;
  varying float vR;
  varying vec3 vWorld;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vN = position;
    vR = place.w;
    vWorld = place.xyz + position * place.w * ${swell.toFixed(3)};
    vTint = tint;
    vLook = look;
    ${PROJECT}
  }
`;

/** The body of a cloud: opaque, exactly the engine's ball. look: -, pale or dark (0, 1), a seed. place.w: its radius. */
const cloudBody = () => shader(BALL_VERTEX(1), /* glsl */ `
  ${NOISE}
  ${SOFT_NOISE}
  ${CLOUD_COLORS}
  varying vec3 vN;
  varying float vR;
  varying vec3 vWorld;
  varying vec4 vLook;
  void main() {
    vec3 n = normalize(vN);
    float facing = abs(dot(n, normalize(cameraPosition - vWorld)));
    vec3 col = vLook.y < 0.5 ? paleCloud(n * vR, n, facing, vLook.z) : darkCloud(n * vR, n, facing, vLook.z, gl_FrontFacing ? 0.0 : 1.0);
    gl_FragColor = vec4(col, 1.0);
  }
`, { side: THREE.DoubleSide });

/**
 * The same ball for a camera in it or a hand's width from it, where the camera's near plane would cut the surface open:
 * not its mesh but its surface worked out for every line of sight, at its own depth, so that what stands before it
 * shows and nothing behind it. From outside the near side, from inside (a hollow one) the far side all round.
 */
const cloudNear = () => shader(/* glsl */ `
  ${ONE}
  varying vec3 vWay;
  varying vec3 vMiddle;
  varying float vR;
  varying vec4 vLook;
  void main() {
    vWay = position; // a small shell round the camera
    vMiddle = place.xyz;
    vR = place.w;
    vLook = look;
    gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0);
  }
`, /* glsl */ `
  uniform mat4 projectionMatrix;
  ${NOISE}
  ${SOFT_NOISE}
  ${CLOUD_COLORS}
  varying vec3 vWay;
  varying vec3 vMiddle;
  varying float vR;
  varying vec4 vLook;
  void main() {
    vec3 way = normalize(vWay);
    vec3 from = cameraPosition - vMiddle;
    float b = dot(from, way);
    float c = dot(from, from) - vR * vR;
    float d = b * b - c;
    bool within = c < 0.0;
    float far = within ? sqrt(max(d, 0.0)) - b : -b - sqrt(max(d, 0.0));
    vec3 local = from + way * max(far, 0.0);
    vec3 n = normalize(local);
    float facing = abs(dot(n, way));
    vec3 col = vLook.y < 0.5 ? paleCloud(local, n, facing, vLook.z) : darkCloud(local, n, facing, vLook.z, within ? 1.0 : 0.0);
    if (!within && (d < 0.0 || far < 0.0)) discard;
    vec4 at = projectionMatrix * viewMatrix * vec4(cameraPosition + way * far, 1.0);
    gl_FragDepth = clamp(at.z / max(at.w, 1e-5) * 0.5 + 0.5, 0.0, 1.0);
    gl_FragColor = vec4(col, 1.0);
  }
`, { side: THREE.DoubleSide });

const EDGE = 1.04; // the soft edge reaches this many times the cloud's radius

/**
 * What is see-through of a cloud: the soft edge round its body, a cloud before it stands, and what is left when it ends.
 * look: how far it is gone (0..1), pale or dark, a seed, which of the three (1 the edge, 0 before, 2 what is left).
 */
const cloudEdge = () => shader(BALL_VERTEX(EDGE), /* glsl */ `
  ${NOISE}
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    bool edge = abs(vLook.w - 1.0) < 0.5;
    if (edge && !gl_FrontFacing) discard;
    vec3 N = normalize(vN);
    float f = abs(dot(N, normalize(cameraPosition - vWorld)));
    float n = smoothstep(0.3, 0.7, tri(N * (vLook.w > 1.5 ? 1.3 : 0.75) + vLook.z + vec3(0.0, -time * 0.03, time * 0.01), N));
    vec3 col = vLook.y < 0.5 ? mix(vec3(0.70, 0.80, 0.92), vec3(0.97, 0.99, 1.0), n)
      : mix(vec3(0.13, 0.10, 0.30), vec3(0.46, 0.37, 0.88), n * (1.0 - 0.6 * f));
    float a;
    if (edge) { // how near its middle this line of sight passes, in radii of the body: past 1 it misses the body, and is only veiled
      float by = ${EDGE.toFixed(3)} * sqrt(max(1.0 - f * f, 0.0));
      a = by > 1.0 ? 0.5 * pow(1.0 - (by - 1.0) / ${(EDGE - 1).toFixed(3)}, 1.4) : 0.5 * smoothstep(0.84, 1.0, by);
      a *= 0.5 + 0.5 * n;
    } else if (vLook.w < 0.5) {
      a = (mix(0.42, 0.10, vLook.y) + 0.5 * pow(1.0 - f, 1.6)) * smoothstep(0.0, 0.3, f) * (0.35 + 0.65 * n);
    } else {
      a = smoothstep(0.02, 0.45, f) * smoothstep(vLook.x * 1.3 - 0.5, vLook.x * 1.3 + 0.2, n) * (1.0 - vLook.x * vLook.x);
    }
    a = min(a * vTint.a, 0.95) * smoothstep(0.3, 1.4, distance(vWorld, cameraPosition));
    gl_FragColor = vec4(col * a, a);
  }
`, { ...SEE_THROUGH, side: THREE.DoubleSide });

/**
 * Round a camera inside a pale cloud or a wall of flame: close fog that turns slowly, nothing beyond it (strength 1); in a
 * dark cloud, which is hollow, no more than a shade over everything; to Omen while his figure stands, dark edges of the view.
 */
const fogMaterial = () => shader(/* glsl */ `
  varying vec3 vDir;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vDir = w.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`, /* glsl */ `
  ${NOISE}
  uniform vec3 deep;
  uniform vec3 light;
  uniform float strength;
  uniform float edges; // 1: only toward the edges of the view
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float off = smoothstep(0.92, 0.5, -dot(d, vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]))); // away from where it looks
    vec3 near = cameraPosition * 0.16 + d * 0.21 + vec3(0.0, -time * 0.02, time * 0.012); // in space: it passes by as one walks
    vec3 far = cameraPosition * 0.11 + d * 0.46 - vec3(time * 0.014, 0.0, 0.0);
    float n = smoothstep(0.3, 0.7, tri(far, d)) * 0.55 + smoothstep(0.3, 0.7, tri(near, d)) * 0.45;
    gl_FragColor = vec4(mix(deep, light, clamp(n * 0.85 + 0.22 * d.y + 0.05, 0.0, 1.0)), strength * mix(1.0, off * (0.7 + 0.5 * n), edges));
  }
`, { side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true }, {
  deep: { value: new THREE.Vector3() }, light: { value: new THREE.Vector3() }, strength: { value: 1 }, edges: { value: 0 },
});

/**
 * Soft pictures that face the camera. look: the kind, its turn, how much it adds light rather than covers (0..1), a seed
 * (a glow's: how much taller than wide it is: such a one stands round a player, behind him, and is not pulled nearer).
 */
const SPRITE = { glow: 0, puff: 1, star: 2, fire: 3 };
const sprites = () => shader(/* glsl */ `
  ${ONE}
  varying vec2 vP;
  varying vec3 vWorld;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vP = position.xy * 2.0;
    bool aura = look.x < 0.5 && look.w > 0.0;
    vWorld = place.xyz + (right * position.x + up * position.y * (aura ? look.w : 1.0)) * place.w;
    vTint = tint;
    vLook = look;
    ${PROJECT}
    // Light stands a little nearer than it is, so that a wall or the floor beside it does not cut it in half.
    float far = distance(place.xyz, cameraPosition);
    float pull = aura || look.z < 0.05 ? 0.0 : min(0.35 * place.w, min(0.7, far * 0.5));
    vec4 near = projectionMatrix * viewMatrix * vec4(vWorld + (cameraPosition - place.xyz) / far * pull, 1.0);
    gl_Position.z = near.z / near.w * gl_Position.w;
  }
`, /* glsl */ `
  ${NOISE}
  ${HEAT_COLORS}
  uniform sampler2D puffMap;
  varying vec2 vP;
  varying vec3 vWorld;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    float r = length(vP);
    float c = cos(vLook.y), s = sin(vLook.y);
    vec2 p = vec2(c * vP.x - s * vP.y, s * vP.x + c * vP.y);
    float cut = smoothstep(1.0, 0.8, r);
    vec3 col = vTint.rgb;
    float a;
    if (vLook.x < 0.5) {
      a = (exp(-r * r * 26.0) + 0.42 * exp(-r * 4.6)) * cut;
      col = mix(col, vec3(1.0), smoothstep(0.35, 1.1, a) * 0.85);
    } else if (vLook.x < 1.5) {
      vec4 t = texture2D(puffMap, p * 0.5 + 0.5);
      a = t.a;
      col *= 0.68 + 0.24 * vP.y + 0.42 * t.r;
    } else if (vLook.x < 2.5) {
      vec2 d = vec2(p.x + p.y, p.x - p.y) * 0.7071;
      float ray = exp(-abs(p.y) * 34.0 - abs(p.x) * 2.4) + exp(-abs(p.x) * 34.0 - abs(p.y) * 2.4);
      ray += 0.55 * (exp(-abs(d.y) * 44.0 - abs(d.x) * 4.5) + exp(-abs(d.x) * 44.0 - abs(d.y) * 4.5));
      a = min(1.0, ray + exp(-r * r * 20.0)) * cut;
      col = mix(col, vec3(1.0), smoothstep(0.4, 0.9, a));
    } else {
      float n = texture2D(noiseMap, vP * 0.22 + vec2(vLook.w, -time * 0.9 + vLook.w)).r * 0.6
        + texture2D(noiseMap, vP * 0.5 + vec2(-vLook.w, -time * 1.4)).g * 0.4;
      float h = 1.25 * (1.0 - r) + 1.5 * (n - 0.5);
      a = smoothstep(0.06, 0.3, h);
      col = heatColor(clamp(h * 1.15, 0.0, 1.0), vTint.r);
    }
    a *= vTint.a * smoothstep(0.12, 0.6, distance(vWorld, cameraPosition));
    if (a < 0.003) discard;
    gl_FragColor = vec4(col * a, a * (1.0 - vLook.z));
  }
`, SEE_THROUGH);

const LINE = /* glsl */ `
  // A line of a width w round the middle at radius at, soft at both sides, never thinner than the picture's own grain.
  float line(float d, float at, float w) {
    float g = fwidth(d) * 0.8;
    return smoothstep(w + g, w * 0.4, abs(d - at)) * min(1.0, w / max(g, 1e-4) + 0.25);
  }
`;
const ON_FLOOR = { ...SEE_THROUGH, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };

/** Flat things on the floor. look: the kind, a share 0..1 (how far it has come), how far it is gone, a seed. */
const DISC = { ring: 0, beacon: 1, life: 2, rotor: 3, wave: 4, glow: 5 };
const discs = () => shader(/* glsl */ `
  ${ONE}
  varying vec2 vP;
  varying float vR;
  varying vec3 vWorld;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vR = place.w;
    vP = position.xz * place.w;
    vWorld = place.xyz + vec3(vP.x, 0.0, vP.y);
    vTint = tint;
    vLook = look;
    ${PROJECT}
  }
`, /* glsl */ `
  ${NOISE}
  ${HEAT_COLORS}
  varying vec2 vP;
  varying float vR;
  varying vec3 vWorld;
  varying vec4 vTint;
  varying vec4 vLook;
  ${LINE}
  void main() {
    float d = length(vP);
    if (d > vR) discard;
    float k = vLook.y, gone = vLook.z, seed = vLook.w;
    float around = atan(vP.y, vP.x);
    vec3 col = vTint.rgb;
    float a = 0.0, add = 0.0;
    if (vLook.x < 0.5) { // a thin ring
      a = line(d, vR - 0.05, 0.035) + 0.16 * smoothstep(vR - 0.5, vR - 0.05, d);
    } else if (vLook.x < 1.5) { // Phoenix's marker: a ring that burns
      float n = texture2D(noiseMap, vec2(around / 6.2832 * 3.0 + time * 0.06, d * 0.5 - time * 0.22)).r;
      float body = smoothstep(0.30, 0.02, abs(d - 0.62 * vR) - 0.14 * (n - 0.35));
      float h = clamp(body * (0.35 + 0.95 * smoothstep(0.35, 0.65, n)), 0.0, 1.0);
      col = heatColor(h, vTint.a);
      a = body * 0.95 + 0.3 * smoothstep(0.62 * vR, 0.0, d) * (0.5 + n);
      add = 0.5;
      float left = step(fract(around / 6.2832 + 0.25), k); // the time that is left, round the outside
      float rim = line(d, vR - 0.06, 0.03) * mix(0.22, 1.0, left);
      col = mix(col, vTint.rgb, smoothstep(vR - 0.16, vR - 0.1, d));
      a = max(a * smoothstep(vR - 0.1, vR - 0.2, d), rim) * (1.0 - gone);
    } else if (vLook.x < 2.5) { // light on the floor round somebody healed or raised
      float turnA = around + time * 0.5;
      float marks = smoothstep(0.35, 0.5, abs(fract(turnA / 6.2832 * 12.0) - 0.5) * 1.0) ;
      a = line(d, vR - 0.05, 0.028) + line(d, vR * 0.72, 0.016) * 0.8
        + 0.55 * marks * smoothstep(vR * 0.74, vR * 0.78, d) * smoothstep(vR * 0.92, vR * 0.88, d);
      a += 0.34 * exp(-d * d / (vR * vR) * 3.5) + 0.12;
      a *= smoothstep(0.0, 0.12, k - d / vR * 0.6) * (1.0 - gone);
      add = 0.6;
    } else if (vLook.x < 3.5) { // a turning rotor
      float blade = pow(abs(cos(around + time * 40.0 + seed)), 8.0);
      a = (0.22 + 0.3 * blade) * smoothstep(vR, vR * 0.92, d) * smoothstep(0.0, vR * 0.2, d) + 0.5 * line(d, vR * 0.95, 0.008);
    } else if (vLook.x < 4.5) { // the foot of a wave that races out
      float back = vR - d;
      a = 0.9 * smoothstep(0.0, 0.08, back) * exp(-back * 2.6) + 0.16 * exp(-back * 0.5);
      a *= 1.0 - gone;
      add = 0.7;
    } else {
      a = exp(-d * d / (vR * vR) * 5.0) * smoothstep(vR, vR * 0.8, d);
      add = 0.8;
    }
    if (vLook.x < 0.5 || vLook.x > 1.5) a *= vTint.a; // the marker's says which fire it is
    if (a < 0.004) discard;
    a = min(a, 1.0);
    gl_FragColor = vec4(col * a, a * (1.0 - add));
  }
`, ON_FLOOR);

const REACH = /* glsl */ `
  uniform sampler2D reachMap;
  uniform float strip;
  uniform vec3 center;
  uniform float radius;
  // How far a field gets over the ground on the way out to p (metres from its middle), and how much higher than the middle
  // the ground there is (Floors.lay).
  vec2 reaches(vec2 p) {
    float ring = min(length(p) / radius, 1.0) * ${RINGS - 1}.0;
    return texture2D(reachMap, vec2(atan(p.y, p.x) / 6.283185 + ${(0.5 / RAYS).toFixed(6)}, (strip * ${RINGS}.0 + ring + 0.5) / ${RINGS * STRIPS}.0)).rg;
  }
`;

/** The ground under a field of fire or of ice: the tops of the boxes it spreads over, no farther than it gets on each way out. */
const groundMaterial = (fire, uniforms) => shader(/* glsl */ `
  uniform vec3 center;
  varying vec3 vP;
  void main() {
    vP = position - center;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`, /* glsl */ `
  ${NOISE}
  ${HEAT_COLORS}
  ${LINE}
  ${REACH}
  uniform float grown;
  uniform float gone;
  uniform float foe;
  uniform float seed;
  uniform vec3 team;
  varying vec3 vP;
  void main() {
    float d = length(vP.xz);
    if (d > radius) discard;
    vec2 far = reaches(vP.xz);
    // Not behind what stops it, and not on another storey: this way out may pass under this piece of ground, or over it.
    float on = smoothstep(far.x + 0.02, far.x - 0.05, d) * smoothstep(0.9, 0.7, abs(far.y - vP.y));
    if (on < 0.004) discard;
    vec3 col;
    float a, add = 0.0;
    float wild = mix(1.0, 0.25, smoothstep(0.75, 1.0, grown)); // its edge is ragged while it spreads, then it fills its ring
    ${fire ? /* glsl */ `
      float reach = grown * radius;
      float n = texture2D(noiseMap, vP.xz * 0.13 + vec2(seed, -time * 0.05)).r * 0.6 + texture2D(noiseMap, vP.xz * 0.34 + vec2(time * 0.04, seed)).g * 0.4;
      float in1 = smoothstep(reach, reach - 0.5, d + (n - 0.5) * 1.2 * wild);
      float h = clamp(smoothstep(0.34, 0.68, n) * 0.85 + 0.28 * smoothstep(reach - 1.1, reach - 0.1, d), 0.0, 1.0) * (1.0 - gone * 0.8);
      col = heatColor(h, foe);
      a = in1 * (0.62 + 0.3 * h) * (1.0 - gone);
      add = 0.35 * h;
      float rim = line(d, radius - 0.07, 0.045) * smoothstep(0.8, 1.0, grown) * (1.0 - gone);
      col = mix(col, team, rim);
      a = max(a, rim * 0.95);
    ` : /* glsl */ `
      float n = texture2D(noiseMap, vP.xz * 0.10 + seed).g;
      float m = texture2D(noiseMap, vP.xz * 0.31 - seed).b;
      float reach = grown * (radius - 0.1);
      float edge = d + (n - 0.5) * 1.5 * wild * smoothstep(0.0, 1.0, reach);
      float in1 = smoothstep(reach, reach - 0.35, edge);
      float cracks = pow(1.0 - min(1.0, abs(n * 0.6 + m * 0.4 - 0.5) * 16.0), 2.0);
      col = mix(vec3(0.42, 0.62, 0.80), vec3(0.88, 0.96, 1.0), smoothstep(0.3, 0.7, m) * 0.7 + cracks * 0.35);
      a = in1 * (0.60 + 0.24 * smoothstep(0.35, 0.65, n) + 0.14 * cracks) * (0.8 + 0.2 * smoothstep(reach * 0.3, reach, d));
      float rim = line(d, radius - 0.08, 0.04) * smoothstep(0.7, 1.0, grown);
      col = mix(col, team, rim);
      a = max(a, rim * 0.85) * (1.0 - gone);
    `}
    a = min(a * on, 1.0);
    if (a < 0.004) discard;
    gl_FragColor = vec4(col * a, a * (1.0 - add));
  }
`, ON_FLOOR, uniforms);

/** Thin shells of light: a pulse, a burst. look: how thick its edge reads, how much the inside shows, scan lines (0, 1), a seed. */
const shells = () => shader(/* glsl */ `
  ${ONE}
  varying vec3 vN;
  varying vec3 vWorld;
  varying float vY;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vN = position;
    vY = position.y * place.w;
    vWorld = place.xyz + position * place.w;
    vTint = tint;
    vLook = look;
    ${PROJECT}
  }
`, /* glsl */ `
  ${NOISE}
  varying vec3 vN;
  varying vec3 vWorld;
  varying float vY;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vec3 N = normalize(vN);
    float f = abs(dot(N, normalize(cameraPosition - vWorld)));
    float n = tri(N * 0.9 + vLook.w + time * 0.05, N);
    n = smoothstep(0.38, 0.62, n);
    float a = pow(1.0 - f, vLook.x) + vLook.y * (0.4 + 1.2 * n);
    if (vLook.z < 0.5) a *= 0.25 + 0.95 * n; // a burst is torn, a pulse is whole
    else {
      float g = fwidth(vY) * 2.0;
      a += 0.22 * smoothstep(0.75, 1.0, abs(fract(vY * 1.1) * 2.0 - 1.0)) * clamp(1.0 - g, 0.0, 1.0);
    }
    a = min(a, 1.0) * vTint.a * smoothstep(0.1, 0.8, distance(vWorld, cameraPosition));
    gl_FragColor = vec4(vTint.rgb * a, a * 0.35);
  }
`, { ...SEE_THROUGH, side: THREE.DoubleSide });

/** Solid small things (an arrow, the drone, splinters of ice): painted, in the world's light. look: how much it glows, how clear. */
const solids = () => shader(/* glsl */ `
  ${ONE}
  attribute vec4 paint;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec4 vPaint;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vWorld = place.xyz + spin(position * place.w);
    vN = spin(normal);
    vPaint = paint;
    vTint = tint;
    vLook = look;
    ${PROJECT}
  }
`, /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec4 vPaint;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vec3 N = normalize(gl_FrontFacing ? vN : -vN);
    vec3 V = normalize(cameraPosition - vWorld);
    float light = 0.52 + 0.16 * N.y + 0.5 * max(dot(N, ${SUN}), 0.0);
    vec3 col = mix(vPaint.rgb, vPaint.rgb * vTint.rgb, vTint.a) * light;
    col += vPaint.rgb * 0.3 * pow(1.0 - abs(dot(N, V)), 3.0);
    col = mix(col, mix(vPaint.rgb, vTint.rgb, vTint.a), max(vPaint.a, vLook.x));
    gl_FragColor = vec4(col, 1.0);
  }
`, { side: THREE.DoubleSide });

/** A piece of Sage's wall. look: how high it stands out of the ground now (m), how broken (0..1), how hard (0..1), a seed. tint.a: just hit. */
const iceMaterial = () => shader(/* glsl */ `
  ${ONE}
  attribute vec4 paint; // its place in the whole block (for the frost at the edges); 0 the block, 1 a crystal at its foot, 2 one on its top
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vBox;
  varying float vShard;
  varying float vUp;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vec3 p = position;
    if (paint.w > 0.5 && paint.w < 1.5) p.y *= look.x / ${WALL_HIGH.toFixed(1)};
    else p.y -= ${WALL_HIGH.toFixed(1)} - look.x; // it is pushed up out of the ground whole; what is still below is not drawn
    vUp = p.y;
    vLocal = position;
    vBox = paint.xyz;
    vShard = paint.w;
    vWorld = place.xyz + spin(p);
    vTint = tint;
    vLook = look;
    ${PROJECT}
  }
`, /* glsl */ `
  ${NOISE}
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vBox;
  varying float vShard;
  varying float vUp;
  varying vec4 vTint;
  varying vec4 vLook;
  vec2 cell(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  // How far a point is from the nearest edge between two cells: the lines of broken ice.
  float crack(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float a = 8.0, b = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      float d = length(g + cell(i + g) - f);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return b - a;
  }
  void main() {
    vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (vUp < 0.0) discard;
    vec3 V = normalize(cameraPosition - vWorld);
    if (dot(N, V) < 0.0) N = -N;
    float f = max(dot(N, V), 0.0);
    vec3 q = vLocal + vLook.w * 7.0;
    float deep = tri((q - V * 0.45) * 0.21, N);
    float grain = tri(q * 0.62, N);
    float light = 0.5 + 0.2 * N.y + 0.42 * max(dot(N, ${SUN}), 0.0);
    vec3 col = mix(vec3(0.38, 0.60, 0.72), vec3(0.74, 0.89, 0.95), smoothstep(0.25, 0.75, deep));
    col = mix(col, vec3(0.60, 0.80, 0.90), 0.35 * vLook.z);
    col *= 0.62 + 0.62 * light;
    vec3 k = vBox * vBox; // white with frost toward its edges and at its foot and top
    float edge = max(max(k.x * k.y, k.y * k.z), k.x * k.z);
    float frost = smoothstep(0.62, 0.98, edge + 0.55 * (grain - 0.5)) + 0.55 * smoothstep(0.35, 0.0, vUp + (grain - 0.5));
    vec2 at = abs(N.y) > 0.6 ? q.xz : abs(N.x) > 0.6 ? q.zy : q.xy;
    float broken = vLook.y;
    float c1 = crack(at * 0.85 + deep), c2 = crack(at * 2.1 - deep);
    float lines = smoothstep(0.035 + 0.05 * broken, 0.0, c1) * (0.35 + 0.65 * broken)
      + smoothstep(0.07 * broken, 0.0, c2) * smoothstep(0.25, 0.7, broken);
    frost = clamp(frost * (0.8 + 0.2 * vLook.z) + lines + broken * 0.45 * smoothstep(0.35, 0.65, grain), 0.0, 1.0);
    col = mix(col, vec3(0.92, 0.975, 1.0) * (0.72 + 0.36 * light), frost * 0.82);
    col += vec3(0.45, 0.72, 0.85) * pow(1.0 - f, 3.0) * 0.55;
    float glint = pow(max(dot(reflect(-V, N), ${SUN}), 0.0), 24.0);
    col += 0.22 * glint;
    col = mix(col, vec3(1.0), 0.45 * vTint.a);
    col = mix(col, vTint.rgb, 0.75 * smoothstep(0.10, 0.03, vUp) * step(vShard, 0.5)); // whose it is: a thin line at its foot
    gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  }
`, { side: THREE.DoubleSide });

/** Ribbons of light that face the camera, made anew each picture. */
const ribbonMaterial = () => shader(/* glsl */ `
  attribute vec4 tint;
  attribute vec2 across; // -1..1 over its width, and how much it adds light
  varying vec4 vTint;
  varying vec2 vAcross;
  varying vec3 vWorld;
  void main() {
    vTint = tint;
    vAcross = across;
    vWorld = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`, /* glsl */ `
  varying vec4 vTint;
  varying vec2 vAcross;
  varying vec3 vWorld;
  void main() {
    float x = 1.0 - vAcross.x * vAcross.x;
    float a = vTint.a * x * x * smoothstep(0.15, 0.9, distance(vWorld, cameraPosition));
    vec3 col = mix(vTint.rgb, vec3(1.0), 0.7 * smoothstep(0.7, 1.0, x));
    gl_FragColor = vec4(col * a, a * (1.0 - vAcross.y));
  }
`, { ...SEE_THROUGH, side: THREE.DoubleSide });

/**
 * A pillar of light along its own -Z: Hunter's Fury (through walls), the light over somebody raised (not). look: the kind
 * (0 winding up, 1 the shot, 2 a pillar), how far (0..1), its length, a seed. place.w: its radius.
 */
const beams = (through) => shader(/* glsl */ `
  ${ONE}
  attribute float core;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying float vCore;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    float r = place.w * (core > 0.5 ? 0.16 : 1.0);
    vec3 p = vec3(position.x * r, position.y * r, position.z * look.z);
    vLocal = p;
    vCore = core;
    vN = spin(vec3(position.xy, 0.0));
    vWorld = place.xyz + spin(p);
    vTint = tint;
    vLook = look;
    ${PROJECT}
  }
`, /* glsl */ `
  ${NOISE}
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying float vCore;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    float along = -vLocal.z;
    float around = atan(vLocal.y, vLocal.x) / 6.2832;
    float f = abs(dot(normalize(vN), V));
    float a;
    vec3 col = vTint.rgb;
    if (vLook.x < 1.5) {
      float s1 = texture2D(noiseMap, vec2(around * 2.0 + vLook.w, along * 0.035 - time * 1.1)).r;
      float s2 = texture2D(noiseMap, vec2(around * 4.0 - vLook.w, along * 0.09 - time * 1.9)).g;
      float streak = smoothstep(0.42, 0.66, 0.55 * s1 + 0.45 * s2);
      a = vCore > 0.5 ? 0.9 * f * f : 0.16 + 0.5 * streak + 0.55 * pow(1.0 - f, 2.0);
      col = mix(col, vec3(0.86, 0.95, 1.0), vCore > 0.5 ? 0.35 + 0.6 * f * f : 0.5 * streak);
      a *= smoothstep(0.0, 1.5, along) * smoothstep(vLook.z, vLook.z - 10.0, along);
      float near = distance(vWorld, cameraPosition);
      a *= vLook.x < 0.5 ? smoothstep(0.2, 1.0, near) : smoothstep(0.6, 7.0, near) * 0.85 + 0.15 * smoothstep(0.2, 1.0, near);
    } else {
      if (vCore > 0.5) discard;
      float h = along / vLook.z;
      float n = texture2D(noiseMap, vec2(around * 3.0 + vLook.w, h * 0.35 - time * 0.25)).r;
      a = pow(1.0 - h, 2.0) * (0.12 + 0.75 * smoothstep(0.42, 0.68, n)) * (0.35 + 0.65 * (1.0 - f));
      a *= smoothstep(0.2, 1.2, distance(vWorld, cameraPosition));
    }
    a = min(a, 1.0) * vTint.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(col * a, a * 0.45);
  }
`, { ...SEE_THROUGH, side: THREE.DoubleSide, depthTest: !through });

/** Paranoia: a dark wave that flies along its -Z. look: how far it is gone, a seed. */
const waveMaterial = () => shader(/* glsl */ `
  ${ONE}
  ${NOISE}
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec4 vLook;
  void main() {
    vec3 p = position;
    float back = smoothstep(-0.2, 2.2, p.z);
    float n = texture2D(noiseMap, vec2(atan(p.y, p.x) / 6.2832 * 3.0, p.z * 0.16 - time * 0.5)).r - 0.5;
    p.xy *= 1.0 + n * (0.08 + 1.0 * back);
    vLocal = p;
    vN = spin(normal);
    vWorld = place.xyz + spin(p * place.w);
    vLook = look;
    ${PROJECT}
  }
`, /* glsl */ `
  ${NOISE}
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec4 vLook;
  void main() {
    float f = abs(dot(normalize(vN), normalize(cameraPosition - vWorld)));
    float around = atan(vLocal.y, vLocal.x) / 6.2832;
    float back = smoothstep(-0.7, 2.4, vLocal.z);
    float r = length(vLocal.xy);
    float a1 = r * 2.4 - time * 1.6, c = cos(a1), s = sin(a1);
    vec2 eddy = vec2(c * vLocal.x - s * vLocal.y, s * vLocal.x + c * vLocal.y) * 0.24 + vLook.y; // its face turns inward like a drain
    float side = smoothstep(-0.75, -0.15, vLocal.z);
    float n1 = mix(texture2D(noiseMap, eddy).r, texture2D(noiseMap, vec2(around * 3.0 + vLook.y, vLocal.z * 0.12 - time * 0.55)).r, side);
    float n2 = mix(texture2D(noiseMap, eddy * 1.9).g, texture2D(noiseMap, vec2(around * 6.0 - vLook.y, vLocal.z * 0.22 - time * 0.9)).g, side);
    float n = smoothstep(0.32, 0.68, 0.6 * n1 + 0.4 * n2);
    vec3 col = mix(vec3(0.03, 0.02, 0.09), vec3(0.17, 0.11, 0.37), n * (0.35 + 0.65 * smoothstep(0.1, 0.9, r)));
    float line = pow(1.0 - min(1.0, abs(n1 - 0.52) * 13.0), 2.0) * smoothstep(0.0, 0.7, r);
    col += vec3(0.42, 0.30, 0.95) * (0.42 * line + 0.7 * pow(1.0 - f, 2.4) * (0.4 + n));
    float a = mix(0.93, 0.0, smoothstep(0.1, 1.0, back + (0.5 - n) * 0.75)) * smoothstep(0.0, 0.22, f + 0.25 * n);
    a *= (1.0 - vLook.x) * smoothstep(0.2, 1.5, distance(vWorld, cameraPosition));
    gl_FragColor = vec4(col * a, a);
  }
`, { ...SEE_THROUGH, side: THREE.DoubleSide });

/** Omen's figure where he is going: dark, smoking away at its foot, three slits of light for eyes. look: how it has come, gone, seed. */
const figureMaterial = () => shader(/* glsl */ `
  ${ONE}
  attribute vec4 paint;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec4 vPaint;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vLocal = position;
    vN = spin(normal);
    vWorld = place.xyz + spin(position * place.w);
    vPaint = paint;
    vTint = tint;
    vLook = look;
    ${PROJECT}
  }
`, /* glsl */ `
  ${NOISE}
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec4 vPaint;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vec3 N = normalize(vN);
    float f = abs(dot(N, normalize(cameraPosition - vWorld)));
    float n = tri(vLocal * 0.45 + vec3(0.0, -time * 0.10, vLook.z), N);
    float there = smoothstep(0.3, 0.7, n) * 0.55 + smoothstep(0.0, 0.75, vLocal.y) * 0.6 - (1.0 - vLook.x) * 1.2 - vLook.y * 1.2;
    if (there < 0.12 && vPaint.a < 0.5) discard;
    vec3 col = vPaint.rgb * (0.7 + 0.35 * N.y + 0.5 * max(dot(N, ${SUN}), 0.0));
    col += vec3(0.42, 0.33, 0.92) * (pow(1.0 - f, 2.4) * 0.8 + smoothstep(0.30, 0.12, there) * 0.6);
    if (vPaint.a > 0.5) {
      if (vLook.x < 0.6 || vLook.y > 0.3) discard;
      col = vTint.rgb;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`, { side: THREE.DoubleSide });

/** Where an ability would go: see-through boxes and a faint figure. look: 0 a figure or 1 a box, how strong. */
const ghostMaterial = () => shader(/* glsl */ `
  ${ONE}
  attribute vec4 paint;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vBox;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    vN = spin(normal);
    vBox = paint.xyz;
    vWorld = place.xyz + spin(position * place.w);
    vTint = tint;
    vLook = look;
    ${PROJECT}
  }
`, /* glsl */ `
  ${NOISE}
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vBox;
  varying vec4 vTint;
  varying vec4 vLook;
  void main() {
    float f = abs(dot(normalize(vN), normalize(cameraPosition - vWorld)));
    float a;
    if (vLook.x > 0.5) {
      vec3 k = abs(vBox);
      vec3 g = fwidth(k) * 1.1 + 0.006;
      vec3 e = smoothstep(1.0 - g * 1.6, 1.0 - g * 0.4, k);
      float edge = max(max(e.x * e.y, e.y * e.z), e.x * e.z);
      a = 0.13 + 0.16 * (0.5 - 0.5 * vBox.y) + 0.85 * edge;
    } else {
      a = 0.14 + 0.75 * pow(1.0 - f, 2.2);
      a *= 0.75 + 0.25 * sin(vWorld.y * 34.0 - time * 3.0);
    }
    a = min(1.0, a) * vTint.a;
    gl_FragColor = vec4(vTint.rgb * a, a * 0.6);
  }
`, { ...SEE_THROUGH, side: THREE.DoubleSide });

/** The flames standing in a field of fire or on Phoenix's marker: each a tongue that turns to the camera about its own foot. */
const tongueMaterial = (uniforms) => shader(/* glsl */ `
  attribute vec4 spot; // where in the field (shares of its radius), its size (m), a seed
  attribute float stand; // how far above the field's own place its floor is (m)
  uniform vec3 center;
  uniform float radius;
  uniform float grown; // the share of the radius that burns
  uniform float gone;
  varying vec2 vP;
  varying vec2 vOut; // from the field's middle (m)
  varying float vSeed;
  varying float vNear;
  void main() {
    float on = smoothstep(0.0, 0.14, grown * 1.1 - length(spot.xy) * 0.96) * (1.0 - 0.75 * gone);
    float s = spot.z * on;
    vec3 foot = center + vec3(spot.x * radius, stand, spot.y * radius);
    vec2 to = cameraPosition.xz - foot.xz;
    to /= max(length(to), 1e-3);
    vP = vec2(position.x * 2.0, position.y + 0.5);
    vec3 w = foot + vec3(to.y, 0.0, -to.x) * position.x * s * 1.7 + vec3(0.0, vP.y * s * 1.25, 0.0);
    vOut = w.xz - center.xz;
    vSeed = spot.w;
    vNear = smoothstep(0.4, 1.3, distance(w, cameraPosition));
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }
`, /* glsl */ `
  ${NOISE}
  ${HEAT_COLORS}
  ${REACH}
  uniform float foe;
  uniform float gone;
  varying vec2 vP;
  varying vec2 vOut;
  varying float vSeed;
  varying float vNear;
  void main() {
    float d = length(vOut);
    float lim = min(reaches(vOut).x, radius + 0.15);
    if (d > lim) discard; // it is broad: its side must not come out behind the wall it burns at
    float v = vP.y;
    float t = time * (0.62 + 0.2 * fract(vSeed * 7.3));
    float sway = texture2D(noiseMap, vec2(vSeed, v * 0.16 - t * 0.45)).r - 0.5;
    float x = vP.x + sway * 1.1 * v;
    float n1 = texture2D(noiseMap, vec2(x * 0.17 + vSeed, v * 0.13 - t * 0.8)).r;
    float n2 = texture2D(noiseMap, vec2(x * 0.30 - vSeed, v * 0.26 - t * 1.25)).g;
    float n = smoothstep(0.28, 0.72, 0.6 * n1 + 0.4 * n2);
    // Several small tongues to one picture: the flame's height changes along its width.
    float top = (1.0 - x * x) * (0.30 + 0.75 * n);
    float h = (top - v) * 1.5 + (n - 0.5) * 0.35;
    float a = smoothstep(0.0, 0.30, h) * smoothstep(1.0, 0.8, v) * smoothstep(1.0, 0.75, abs(vP.x)) * smoothstep(0.0, 0.26, v + 0.12 * (n - 0.5));
    if (a < 0.01) discard;
    vec3 col = heatColor(clamp(0.16 + h * 1.05 * (1.1 - 0.5 * v), 0.0, 1.0), foe);
    a *= vNear * (1.0 - gone) * 0.9 * smoothstep(0.0, 0.25, lim - d);
    gl_FragColor = vec4(col * a, a * 0.75);
  }
`, SEE_THROUGH, uniforms);

/** The crystals lying in a field of slowness: grown from its middle outward, sinking when it ends. */
const crystalMaterial = (uniforms) => shader(/* glsl */ `
  attribute vec4 spot; // where in the field (shares of its radius), its size (m), a seed
  attribute float stand; // how far above the field's own place its floor is (m)
  attribute vec4 turn;
  attribute vec4 paint;
  uniform vec3 center;
  uniform float radius;
  uniform float grown;
  uniform float gone;
  varying vec3 vWorld;
  varying float vTip;
  varying float vSeed;
  vec3 spin(vec3 v) { return v + 2.0 * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v); }
  void main() {
    float on = smoothstep(0.0, 0.2, grown * 1.2 - length(spot.xy) * 0.85);
    vec3 p = spin(position * spot.z * mix(0.2, 1.0, on));
    p.y -= gone * spot.z * 1.1 + (1.0 - on) * spot.z;
    vWorld = center + vec3(spot.x * radius, stand, spot.y * radius) + p;
    vTip = paint.a;
    vSeed = spot.w;
    ${PROJECT}
  }
`, /* glsl */ `
  ${REACH}
  varying vec3 vWorld;
  varying float vTip;
  varying float vSeed;
  void main() {
    vec2 p = vWorld.xz - center.xz;
    if (length(p) > reaches(p).x) discard; // it lies aslant: not through a thin wall
    vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    vec3 V = normalize(cameraPosition - vWorld);
    float light = 0.5 + 0.25 * N.y + 0.5 * max(dot(N, ${SUN}), 0.0);
    vec3 col = mix(vec3(0.34, 0.60, 0.80), vec3(0.86, 0.96, 1.0), 0.25 + 0.6 * vTip + 0.15 * vSeed) * (0.55 + 0.6 * light);
    col += vec3(0.5, 0.75, 0.9) * pow(1.0 - abs(dot(N, V)), 3.0) * 0.6;
    gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  }
`, { side: THREE.DoubleSide }, uniforms);

/** Phoenix's wall of flame: a closed curtain round the way it took, and the glow at its foot. Opaque up to its ragged top. */
const blazeMaterial = () => shader(/* glsl */ `
  ${NOISE}
  attribute vec3 way; // metres along the curtain, 0 at the foot to 1 at the top, seconds after the start its place caught fire
  attribute vec2 out1; // the way out of the curtain, level
  attribute float skirt; // 0 the curtain, else the glow on the floor: 1 at the wall, 2 at its outer edge
  uniform float age;
  uniform float gone;
  varying vec3 vWay;
  varying float vSkirt;
  varying vec3 vWorld;
  void main() {
    float up = smoothstep(0.0, 0.32, age - way.z) * (1.0 - gone * gone);
    vWay = vec3(way.x, way.y, up);
    vSkirt = skirt;
    vWorld = position;
    if (skirt < 0.5) {
      vWorld.y += way.y * ${BLAZE_TALL.toFixed(3)} * up;
      // It billows: inward from the engine's thickness, never past it.
      float n = texture2D(noiseMap, vec2(way.x * 0.13, way.y * 0.35 - time * 0.33)).r;
      vWorld.xz -= out1 * smoothstep(0.3, 0.7, n) * 0.2 * smoothstep(0.0, 0.35, way.y);
    }
    ${PROJECT}
  }
`, /* glsl */ `
  ${NOISE}
  ${HEAT_COLORS}
  uniform float foe;
  uniform float gone;
  uniform vec3 team;
  varying vec3 vWay;
  varying float vSkirt;
  varying vec3 vWorld;
  void main() {
    if (vWay.z < 0.01) discard;
    if (vSkirt > 0.0) {
      float o = vSkirt - 1.0;
      float n = texture2D(noiseMap, vWorld.xz * 0.2 + vec2(time * 0.05, -time * 0.03)).r;
      float glow = pow(1.0 - o, 2.0) * (0.35 + 0.9 * n) * vWay.z * (1.0 - gone);
      vec3 c = heatColor(0.55, foe);
      float mark = smoothstep(0.05, 0.02, abs(o - 0.42)) * (1.0 - gone) * vWay.z;
      gl_FragColor = vec4(mix(c * glow, team, mark * 0.9), max(glow * 0.25, mark * 0.9));
      return;
    }
    float v = vWay.y;
    float u = vWay.x;
    float t = time * 0.42;
    float bend = texture2D(noiseMap, vec2(u * 0.05, v * 0.22 - t * 0.6)).a - 0.5;
    float x = u * 0.105 + bend * 0.24 * (0.3 + v);
    float big = texture2D(noiseMap, vec2(x, v * 0.17 - t)).r;
    float mid = texture2D(noiseMap, vec2(x * 1.9 + 0.31, v * 0.30 - t * 1.45)).g;
    float fine = texture2D(noiseMap, vec2(x * 3.1 - 0.17, v * 0.46 - t * 2.1)).b;
    float n = smoothstep(0.30, 0.70, 0.52 * big + 0.32 * mid + 0.16 * fine);
    float close = smoothstep(6.0, 1.5, distance(vWorld, cameraPosition)); // up close it needs a finer grain than from afar
    n += close * (1.3 * (texture2D(noiseMap, vec2(x * 6.0, v * 1.1 - t * 2.7)).g - 0.5)
      + 0.9 * (texture2D(noiseMap, vec2(x * 13.0, v * 2.1 - t * 4.3)).b - 0.5));
    float top = 0.88 + 0.22 * (smoothstep(0.3, 0.7, 0.6 * big + 0.4 * mid) - 0.4);
    float a = smoothstep(top + 0.015, top - 0.05, v);
    if (a < 0.02) discard;
    float h = n * (1.0 - 0.42 * v) + 0.36 * pow(1.0 - v, 5.0) + 0.10;
    h -= 0.25 * smoothstep(top - 0.22, top, v);
    vec3 col = heatColor(clamp(h, 0.0, 1.0), foe);
    a *= 1.0 - gone;
    gl_FragColor = vec4(col * a, a);
  }
`, { transparent: true, depthWrite: true, premultipliedAlpha: true, side: THREE.DoubleSide }, {
  age: { value: 0 }, gone: { value: 0 }, foe: { value: 0 }, team: { value: new THREE.Vector3() },
});

// ---- Shapes ----

/** Joins shapes into one, each painted: `paint` is a colour and a glow, or a function of a corner's place that gives them. */
function fuse(parts) {
  const at = [];
  const normal = [];
  const paint = [];
  for (const [shape, color] of parts) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      at.push(p.getX(i), p.getY(i), p.getZ(i));
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
      paint.push(...(typeof color === "function" ? color(p.getX(i), p.getY(i), p.getZ(i)) : color));
    }
    shape.dispose();
    if (g !== shape) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute("paint", new THREE.Float32BufferAttribute(paint, 4));
  return out;
}

/** An arrow of 0.9 m that flies along -Z: dark shaft, a head that glows, three fins. */
function arrowShape() {
  const dark = [0.2, 0.23, 0.29, 0];
  const steel = [0.62, 0.7, 0.8, 0];
  const parts = [
    [new THREE.CylinderGeometry(0.012, 0.012, 0.74, 6).rotateX(Math.PI / 2), dark],
    [new THREE.ConeGeometry(0.045, 0.2, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.46), [0.72, 0.92, 1, 1]],
    [new THREE.CylinderGeometry(0.03, 0.022, 0.09, 6).rotateX(Math.PI / 2).translate(0, 0, -0.33), steel],
  ];
  for (let k = 0; k < 3; k++) {
    parts.push([new THREE.BoxGeometry(0.006, 0.05, 0.15).translate(0, 0.034, 0.29).rotateZ((k * Math.PI * 2) / 3), [0.24, 0.5, 0.86, 0.35]]);
  }
  return fuse(parts);
}

/** The owl drone, half a metre across, looking along -Z: a body with two eyes and a beak, four arms, a ring at each arm's end. */
function droneShape() {
  const shell = [0.84, 0.88, 0.93, 0];
  const dark = [0.19, 0.21, 0.26, 0];
  const eye = [0.45, 0.85, 1, 1];
  const parts = [
    [new THREE.SphereGeometry(0.13, 20, 14).scale(1, 0.82, 1.25), shell],
    [new THREE.SphereGeometry(0.118, 18, 12).scale(1.05, 0.7, 1.2).translate(0, -0.035, -0.012), dark],
    [new THREE.BoxGeometry(0.2, 0.075, 0.05).translate(0, 0.02, -0.135), dark],
    [new THREE.SphereGeometry(0.034, 12, 8).translate(0.058, 0.02, -0.155), eye],
    [new THREE.SphereGeometry(0.034, 12, 8).translate(-0.058, 0.02, -0.155), eye],
    [new THREE.ConeGeometry(0.022, 0.06, 4).rotateX(-Math.PI / 2 - 0.5).translate(0, -0.03, -0.175), [0.6, 0.64, 0.7, 0]],
    [new THREE.BoxGeometry(0.03, 0.09, 0.09).rotateX(0.5).translate(0, 0.11, 0.09), dark],
  ];
  for (const [x, z] of ROTORS) {
    const long = Math.hypot(x, z);
    parts.push([new THREE.BoxGeometry(0.022, 0.018, long).translate(0, 0.02, -long / 2).rotateY(Math.atan2(-x, -z)), dark]);
    parts.push([new THREE.CylinderGeometry(0.022, 0.026, 0.05, 6).translate(x, 0.03, z), shell]);
    parts.push([new THREE.TorusGeometry(0.105, 0.009, 6, 24).rotateX(Math.PI / 2).translate(x, 0.05, z), dark]);
  }
  return fuse(parts);
}
const ROTORS = [[0.2, -0.17], [-0.2, -0.17], [0.2, 0.19], [-0.2, 0.19]];

/** One piece of the ice wall, its foot's middle at the origin: a faceted block with an uneven top and crystals grown at its foot. */
function iceShape() {
  const g = new THREE.BoxGeometry(WALL_LONG, WALL_HIGH, WALL_THICK, 5, 5, 2);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i) + WALL_HIGH / 2, p.getZ(i)];
    const key = Math.round(x * 97) + Math.round(y * 61) * 13 + Math.round(z * 41) * 7; // the same corner of two faces moves alike
    const side = Math.abs(x) > WALL_LONG / 2 - 1e-3; // no gap to the next piece
    const top = y > WALL_HIGH - 1e-3;
    const foot = y < 1e-3;
    p.setXYZ(i, x + (side ? 0 : (hash(key) - 0.5) * 0.3), y + (foot ? 0 : top ? (hash(key + 1) - 0.9) * 0.09 : (hash(key + 2) - 0.5) * 0.35),
      z * (foot || top ? 1 : 1 + (hash(key + 3) - 0.55) * 0.22));
  }
  const box = (x, y, z) => [(2 * x) / WALL_LONG, (2 * y) / WALL_HIGH - 1, (2 * z) / WALL_THICK, 0];
  const parts = [[g, box]];
  for (let k = 0; k < 9; k++) {
    const front = k % 2 ? 1 : -1;
    const long = 0.55 + 0.7 * hash(k * 5 + 1);
    const x = ((k + 0.5) / 9 - 0.5) * WALL_LONG * 0.94;
    const c = new THREE.CylinderGeometry(0.02, 0.15 + 0.08 * hash(k * 5 + 2), long, 5, 1).translate(0, long / 2 - 0.08, 0)
      .rotateX(front * (0.18 + 0.3 * hash(k * 5 + 3))).rotateZ((hash(k * 5 + 4) - 0.5) * 0.7).translate(x, 0, front * WALL_THICK * 0.44);
    parts.push([c, (px, py) => [0.2, (2 * py) / long - 1, 0.6, 1]]);
  }
  for (let k = 0; k < 4; k++) {
    const long = 0.17 + 0.1 * hash(k * 7 + 40); // small: people stand up there
    const c = new THREE.CylinderGeometry(0.01, 0.08, long, 5, 1).translate(0, long / 2 - 0.13, 0).rotateZ((hash(k * 7 + 41) - 0.5) * 0.6)
      .translate(((k + 0.5) / 4 - 0.5) * WALL_LONG * 0.9, WALL_HIGH, (hash(k * 7 + 43) - 0.5) * 1.2);
    parts.push([c, () => [0.3, 0.8, 0.5, 2]]);
  }
  return fuse(parts);
}

/** A splinter of ice or the core of the slow orb: a small uneven gem, half a metre each way at size 1. */
function gemShape() {
  const g = new THREE.IcosahedronGeometry(0.5, 0);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const key = Math.round(p.getX(i) * 31) + Math.round(p.getY(i) * 57) * 5 + Math.round(p.getZ(i) * 83) * 3;
    const s = 0.75 + 0.5 * hash(key);
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 1.25, p.getZ(i) * s * 0.8);
  }
  g.computeVertexNormals(); // no corner is shared: flat faces
  return fuse([[g, [0.72, 0.9, 1, 0]]]);
}

/** A crystal of the slow field: a pointed prism one long, its foot at the origin. */
function crystalShape() {
  return fuse([
    [new THREE.CylinderGeometry(0.1, 0.13, 0.62, 5, 1).translate(0, 0.31, 0), (x, y) => [1, 1, 1, y * 0.7]],
    [new THREE.ConeGeometry(0.1, 0.38, 5, 1).translate(0, 0.81, 0), (x, y) => [1, 1, 1, 0.3 + y * 0.7]],
  ]);
}

/** Omen: a hooded figure 1.9 m tall in a ragged cloak, facing -Z, three slits of light in the dark of the hood. */
function omenShape() {
  const cloth = [0.075, 0.065, 0.15, 0];
  const wrap = [0.15, 0.13, 0.27, 0];
  const outline = [[0.36, 0.02], [0.33, 0.25], [0.27, 0.6], [0.225, 0.95], [0.235, 1.12], [0.29, 1.32], [0.27, 1.44], [0.15, 1.54], [0.09, 1.58]];
  const cloak = new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const p = cloak.getAttribute("position");
  for (let i = 0; i < p.count; i++) { // folds, deeper toward the hem; flatter front to back than side to side
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const low = clamp01(1 - y / 1.2);
    const fold = 1 + low * (0.1 * Math.cos(a * 7 + 1) + 0.05 * Math.cos(a * 13));
    p.setXYZ(i, x * fold * (y > 1.15 ? 1.12 : 1), y + low * 0.05 * Math.cos(a * 9), z * fold * 0.78);
  }
  cloak.computeVertexNormals();
  const hood = new THREE.SphereGeometry(0.155, 16, 12).scale(0.98, 1.2, 1.1).translate(0, 1.7, 0.015);
  const h = hood.getAttribute("position");
  for (let i = 0; i < h.count; i++) { // drawn to a peak behind, hollow in front
    const [x, y, z] = [h.getX(i), h.getY(i), h.getZ(i)];
    if (z < -0.06) h.setZ(i, z * 0.55 - 0.02);
    if (y > 1.8 && z > 0) h.setXYZ(i, x * 0.8, y + 0.03, z + 0.03);
  }
  hood.computeVertexNormals();
  const arm = (s) => new THREE.CapsuleGeometry(0.062, 0.52, 3, 8).rotateZ(s * 0.2).rotateX(-0.12).translate(s * 0.335, 1.1, -0.03);
  const parts = [[cloak, cloth], [hood, cloth], [arm(1), wrap], [arm(-1), wrap],
    [new THREE.SphereGeometry(0.11, 10, 8).scale(0.95, 1.15, 0.7).translate(0, 1.69, -0.055), [0.02, 0.018, 0.045, 0]],
    [new THREE.SphereGeometry(0.1, 8, 6).scale(1.3, 0.75, 1).translate(0.27, 1.4, 0), wrap],
    [new THREE.SphereGeometry(0.1, 8, 6).scale(1.3, 0.75, 1).translate(-0.27, 1.4, 0), wrap]];
  for (const k of [-1, 0, 1]) {
    const slit = new THREE.BoxGeometry(0.013, 0.1 - 0.02 * Math.abs(k), 0.012).rotateZ(-k * 0.22).translate(k * 0.042, 1.69, -0.137);
    parts.push([slit, [1, 1, 1, 1]]);
  }
  return fuse(parts);
}

/** Paranoia's front: a round head of radius 1 that thins into a tail behind (+Z). */
function waveShape() {
  const line = [];
  for (let k = 0; k <= 10; k++) line.push(new THREE.Vector2(Math.sin((k / 10) * Math.PI * 0.5), -Math.cos((k / 10) * Math.PI * 0.5)));
  for (let k = 1; k <= 10; k++) line.push(new THREE.Vector2(1 - 0.5 * (k / 10) ** 1.5, 2.4 * (k / 10)));
  return new THREE.LatheGeometry(line, 56).rotateX(Math.PI / 2);
}

/** A tube of radius 1 and length 1 along -Z, and a thinner one in it. */
function beamShape() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 28, 12, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
  const at = [];
  const core = [];
  const p = g.toNonIndexed().getAttribute("position");
  for (const c of [0, 1]) {
    for (let i = 0; i < p.count; i++) {
      at.push(p.getX(i), p.getY(i), p.getZ(i));
      core.push(c);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  out.setAttribute("core", new THREE.Float32BufferAttribute(core, 1));
  g.dispose();
  return out;
}

/** The box of one piece of the wall, its foot's middle at the origin, with its corners' places for the drawn edges. */
function ghostBoxShape() {
  return fuse([[new THREE.BoxGeometry(WALL_LONG, WALL_HIGH, WALL_THICK).translate(0, WALL_HIGH / 2, 0),
    (x, y, z) => [(2 * x) / WALL_LONG, (2 * y) / WALL_HIGH - 1, (2 * z) / WALL_THICK, 0]]]);
}

// ---- What the pictures are drawn with ----

const STRIDE = 16;

/** One shape drawn up to `capacity` times in one call: begin(), put() and turn() for each, end(). */
class Batch {
  constructor(shape, material, capacity, order = 0) {
    const g = new THREE.InstancedBufferGeometry();
    if (shape.index) g.index = shape.index;
    for (const name of Object.keys(shape.attributes)) g.setAttribute(name, shape.getAttribute(name));
    this.capacity = capacity;
    this.data = new Float32Array(capacity * STRIDE);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1).setUsage(THREE.DynamicDrawUsage);
    ["place", "tint", "look", "turn"].forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, k * 4)));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = order;
    this.count = 0;
  }

  begin() {
    this.count = 0;
  }

  /** One more: its place and size, its colour (three numbers) and strength, and the shader's own four. A full batch drops it. */
  put(x, y, z, size, color, strength, a = 0, b = 0, c = 0, d = 0) {
    if (this.count >= this.capacity) return this;
    const o = this.count++ * STRIDE;
    const m = this.data;
    m[o] = x;
    m[o + 1] = y;
    m[o + 2] = z;
    m[o + 3] = size;
    m[o + 4] = color[0];
    m[o + 5] = color[1];
    m[o + 6] = color[2];
    m[o + 7] = strength;
    m[o + 8] = a;
    m[o + 9] = b;
    m[o + 10] = c;
    m[o + 11] = d;
    m[o + 12] = m[o + 13] = m[o + 14] = 0;
    m[o + 15] = 1;
    return this;
  }

  /** Turns the one just put. */
  turn(q) {
    const o = (this.count - 1) * STRIDE + 12;
    this.data[o] = q.x;
    this.data[o + 1] = q.y;
    this.data[o + 2] = q.z;
    this.data[o + 3] = q.w;
  }

  end() {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    if (!this.count) return;
    upload(this.buffer, this.count * STRIDE);
  }
}

/** Sends only the first n numbers of a buffer to the graphics card. */
function upload(b, n) {
  b.clearUpdateRanges();
  b.addUpdateRange(0, n);
  b.needsUpdate = true;
}

const TRAILS = { // how each kind of trail goes: seconds, metres between its points, how much it is light rather than a veil
  cloud: { life: 0.35, step: 0.4, add: 0.25 }, arrow: { life: 0.32, step: 0.5, add: 0.5 }, frost: { life: 0.3, step: 0.3, add: 0.6 },
  fire: { life: 0.3, step: 0.3, add: 0.7 }, curve: { life: 0.35, step: 0.22, add: 0.8 },
};
const DASH_TRAIL = { life: 0.45, step: 0.5, add: 0.3, soft: true };
const BOLT = { life: 0.1, step: 1, add: 1 };
const RIBBONS = 44;
const POINTS = 14; // of a ribbon

/**
 * Ribbons of light: the trail behind something that flies (follow() each picture, let go when it is over) or a jagged
 * spark (bolt()). All in one mesh, written anew each picture so that they face the camera.
 */
class Ribbons {
  constructor(material, order) {
    this.list = Array.from({ length: RIBBONS }, () => ({
      on: false, held: false, still: false, soft: false, at: new Float32Array(POINTS * 3), n: 0,
      width: 0.1, step: 0.2, color: WHITE, strength: 1, add: 1, age: 0, life: 0.2,
    }));
    const corners = RIBBONS * POINTS * 2;
    this.at = new THREE.BufferAttribute(new Float32Array(corners * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.tint = new THREE.BufferAttribute(new Float32Array(corners * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.across = new THREE.BufferAttribute(new Float32Array(corners * 2), 2).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", this.at);
    g.setAttribute("tint", this.tint);
    g.setAttribute("across", this.across);
    this.index = new THREE.BufferAttribute(new Uint16Array(RIBBONS * (POINTS - 1) * 6), 1).setUsage(THREE.DynamicDrawUsage);
    g.setIndex(this.index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = order;
  }

  /**
   * A free ribbon, or null. how: {life: seconds it takes to go once let go, step: metres between its points, add: how
   * much it is light rather than a veil, soft: whether its front fades in}.
   */
  take(color, width, strength, how) {
    for (const r of this.list) {
      if (r.on) continue;
      r.on = r.held = true;
      r.still = false;
      r.n = 0;
      r.age = 0;
      r.color = color;
      r.width = width;
      r.strength = strength;
      r.life = how.life;
      r.step = how.step;
      r.add = how.add;
      r.soft = how.soft === true;
      return r;
    }
    return null;
  }

  /** The front of a trail is now at (x, y, z). at[0..2] is its front; a new point is left behind each `step` metres. */
  follow(r, x, y, z) {
    const a = r.at;
    if (r.n < 2) {
      a[0] = a[3] = x;
      a[1] = a[4] = y;
      a[2] = a[5] = z;
      r.n = 2;
      return;
    }
    if (Math.hypot(x - a[3], y - a[4], z - a[5]) >= r.step) {
      if (r.n < POINTS) r.n++;
      a.copyWithin(3, 0, (r.n - 1) * 3);
    }
    a[0] = x;
    a[1] = y;
    a[2] = z;
  }

  /** A jagged spark from one place to another, there for `life` seconds. */
  bolt(color, width, strength, life, x0, y0, z0, x1, y1, z1, jag, seed) {
    const r = this.take(color, width, strength, BOLT);
    if (!r) return;
    r.life = life;
    r.n = 8;
    r.held = false;
    r.still = true;
    for (let k = 0; k < r.n; k++) {
      const t = k / (r.n - 1);
      const w = jag * Math.sin(t * Math.PI);
      r.at[k * 3] = mixed(x0, x1, t) + (hash(seed + k * 3) - 0.5) * w;
      r.at[k * 3 + 1] = mixed(y0, y1, t) + (hash(seed + k * 3 + 1) - 0.5) * w;
      r.at[k * 3 + 2] = mixed(z0, z1, t) + (hash(seed + k * 3 + 2) - 0.5) * w;
    }
  }

  clear() {
    for (const r of this.list) r.on = false;
    this.mesh.visible = false;
  }

  update(dt, eye) {
    let v = 0;
    let f = 0;
    const at = this.at.array;
    const tint = this.tint.array;
    const across = this.across.array;
    const index = this.index.array;
    for (const r of this.list) {
      if (!r.on) continue;
      if (!r.held) {
        r.age += dt;
        if (r.age >= r.life) {
          r.on = false;
          continue;
        }
      }
      if (r.n < 2) continue;
      const left = 1 - r.age / r.life;
      const a = r.at;
      for (let k = 0; k < r.n; k++) {
        const i = k * 3;
        const from = Math.max(0, k - 1) * 3;
        const to = Math.min(r.n - 1, k + 1) * 3;
        v1.set(a[to] - a[from], a[to + 1] - a[from + 1], a[to + 2] - a[from + 2]);
        v2.set(eye.x - a[i], eye.y - a[i + 1], eye.z - a[i + 2]);
        v3.crossVectors(v1, v2);
        const long = v3.length();
        const t = k / (r.n - 1);
        const w = long > 1e-6 ? ((r.still ? 1 - 0.7 * t : (1 - t) ** 0.6) * r.width * (r.still ? 1 : 0.4 + 0.6 * left)) / long : 0;
        const strength = r.strength * left * (r.still ? 1 : (1 - t) ** 1.3 * (r.soft ? smooth(0, 0.3, t) * 1.5 : 1));
        for (let s = -1; s <= 1; s += 2) {
          at[v * 3] = a[i] + v3.x * w * s;
          at[v * 3 + 1] = a[i + 1] + v3.y * w * s;
          at[v * 3 + 2] = a[i + 2] + v3.z * w * s;
          tint[v * 4] = r.color[0];
          tint[v * 4 + 1] = r.color[1];
          tint[v * 4 + 2] = r.color[2];
          tint[v * 4 + 3] = strength;
          across[v * 2] = s;
          across[v * 2 + 1] = r.add;
          v++;
        }
        if (k > 0) {
          index[f++] = v - 4;
          index[f++] = v - 3;
          index[f++] = v - 2;
          index[f++] = v - 2;
          index[f++] = v - 3;
          index[f++] = v - 1;
        }
      }
    }
    this.mesh.visible = f > 0;
    if (!f) return;
    this.mesh.geometry.setDrawRange(0, f);
    upload(this.at, v * 3);
    upload(this.tint, v * 4);
    upload(this.across, v * 2);
    upload(this.index, f);
  }
}

const MOTES = 150;
const MOTE = { mote: 0, gem: 1, puff: 2 };

/** Small pieces in the air: sparks and motes of light, splinters of ice, puffs. Numbers only: other batches draw them. */
class Motes {
  constructor() {
    this.at = new Float32Array(MOTES * 3);
    this.vel = new Float32Array(MOTES * 3);
    this.kind = new Uint8Array(MOTES);
    this.age = new Float32Array(MOTES);
    this.life = new Float32Array(MOTES); // 0: free
    this.size = new Float32Array(MOTES);
    this.fall = new Float32Array(MOTES); // m/s2
    this.floor = new Float32Array(MOTES);
    this.color = Array.from({ length: MOTES }, () => WHITE);
    this.next = 0;
  }

  add(kind, color, size, life, x, y, z, vx, vy, vz, fall = 0, floor = -1e6) {
    const i = this.next;
    this.next = (this.next + 1) % MOTES; // a full flock takes back its oldest
    this.at[i * 3] = x;
    this.at[i * 3 + 1] = y;
    this.at[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.kind[i] = kind;
    this.color[i] = color;
    this.size[i] = size;
    this.age[i] = 0;
    this.life[i] = life;
    this.fall[i] = fall;
    this.floor[i] = floor;
  }

  clear() {
    this.life.fill(0);
  }

  /** Moves them, and puts them in the batches of soft pictures and of gems. */
  update(dt, soft, gems) {
    for (let i = 0; i < MOTES; i++) {
      if (this.life[i] <= 0) continue;
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.life[i] = 0;
        continue;
      }
      const o = i * 3;
      this.vel[o + 1] -= this.fall[i] * dt;
      for (let k = 0; k < 3; k++) this.at[o + k] += this.vel[o + k] * dt;
      if (this.at[o + 1] < this.floor[i]) {
        this.at[o + 1] = this.floor[i];
        this.vel[o] *= 0.5;
        this.vel[o + 1] = Math.abs(this.vel[o + 1]) > 1.5 ? -0.3 * this.vel[o + 1] : 0;
        this.vel[o + 2] *= 0.5;
      }
      const t = this.age[i] / this.life[i];
      if (this.kind[i] === MOTE.gem) {
        const rest = this.vel[o + 1] === 0 ? 0 : 1; // lying on the floor it no longer tumbles
        e1.set(i * 1.7 + rest * this.age[i] * (3 + (i % 5)), i * 2.3, i * 0.9 + rest * this.age[i] * 4);
        gems.put(this.at[o], this.at[o + 1], this.at[o + 2], this.size[i] * (1 - smooth(0.6, 1, t)), WHITE, 0, 0.12).turn(q1.setFromEuler(e1));
      } else if (this.kind[i] === MOTE.puff) {
        soft.put(this.at[o], this.at[o + 1], this.at[o + 2], this.size[i] * (0.6 + 0.9 * t), this.color[i],
          0.5 * (1 - t) * smooth(0, 0.12, t), SPRITE.puff, i, 0, i * 0.37);
      } else {
        soft.put(this.at[o], this.at[o + 1], this.at[o + 2], this.size[i], this.color[i], (1 - t) * smooth(0, 0.1, t), SPRITE.glow, 0, 0.75, 0);
      }
    }
  }
}

/** Points strewn evenly in a circle, each as (x, z) in shares of its radius: the same ones always. */
function strewn(count, inner = 0) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const r = Math.sqrt(mixed(inner * inner, 1, (k + 0.5) / count));
    const a = k * 2.39996 + (hash(k + 5) - 0.5) * 0.9;
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return out;
}

/** A standing mesh of instances whose places never change: a field's flames or crystals. One for each field that stands. */
function fieldMesh(shape, material, spots, turns, order) {
  const g = new THREE.InstancedBufferGeometry();
  if (shape.index) g.index = shape.index;
  for (const name of Object.keys(shape.attributes)) g.setAttribute(name, shape.getAttribute(name));
  g.setAttribute("spot", new THREE.InstancedBufferAttribute(new Float32Array(spots), 4));
  g.setAttribute("stand", new THREE.InstancedBufferAttribute(new Float32Array(spots.length / 4), 1).setUsage(THREE.DynamicDrawUsage));
  if (turns) g.setAttribute("turn", new THREE.InstancedBufferAttribute(new Float32Array(turns), 4));
  g.instanceCount = spots.length / 4;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = order;
  return mesh;
}

// Corners round the outline of a wall of flame, at most; the last 24 for where a ceiling begins or ends.
const BLAZE_RING = 2 * FIRE_POINTS + 11 + 24;
const BLAZE_ROWS = 8; // of the curtain, foot to top

const f32 = Math.fround;

/**
 * The map's ground (its boxes' tops) for what lies on it, and how far a field spreads over it: the engine's spreads_to
 * (core/src/agents.cpp), in its numbers (32 bits: a rail may be exactly as high as the fire can cross). A field is cast
 * once, when it begins, and again only when ice or a door near it changes.
 */
class Floors {
  constructor() {
    this.sides = new Float32Array(0); // of the map's boxes: 3 least, 3 most
    this.all = [];
    this.near = []; // boxes round the field that is cast
    this.under = []; // ...and those it was found to lie on, -1 for the map's lowest ground
    this.solids = []; // what else stands in the way now (block)
    this.count = 0;
    this.low = 0;
    this.high = 1e6;
    this.data = new Uint16Array(RAYS * RINGS * STRIPS * 2); // half floats: how far it gets on that way out, how high the ground is there
    this.map = new THREE.DataTexture(this.data, RAYS, RINGS * STRIPS, THREE.RGFormat, THREE.HalfFloatType);
    this.map.wrapS = THREE.RepeatWrapping;
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter;
    this.map.needsUpdate = true;
  }

  setup(map) {
    const boxes = map?.boxes ?? [];
    this.sides = new Float32Array(boxes.length * 6);
    boxes.forEach((b, k) => this.sides.set([...b.min, ...b.max], k * 6));
    this.all = boxes.map((_, k) => k);
    this.low = map?.bounds?.min?.[1] ?? 0;
    this.high = (map?.bounds?.max?.[1] ?? 1e6) - 0.5; // a wall as high as the map is no floor
    this.on = -1; // the box `at` found last
    this.count = 0;
  }

  /** The highest floor at (x, z) that is not above `from` (the engine's ground_under); without a map `none`. */
  at(x, z, from, none = 0, boxes = this.all) {
    this.on = -1;
    if (!this.all.length) return none;
    const s = this.sides;
    let best = this.low;
    for (const k of boxes) {
      const o = k * 6;
      const top = s[o + 4];
      if (top > best && top <= from && top < this.high && x >= s[o] && x <= s[o + 3] && z >= s[o + 2] && z <= s[o + 5]) {
        best = top;
        this.on = k;
      }
    }
    return best;
  }

  /**
   * How high a flame of `high` metres is seen at a place: up to the first ceiling (the engine's room_over). Where it burns
   * inside a wall it comes out over a crate, but not out of the floor of the next storey.
   */
  room(x, y, z, high) {
    const s = this.sides;
    for (let o = 0; o < s.length; o += 6) {
      if (x <= s[o] || x >= s[o + 3] || z <= s[o + 2] || z >= s[o + 5]) continue;
      const end = (s[o + 1] > y + 0.3 ? s[o + 1] : s[o + 4] > y + STOREY ? s[o + 4] - 0.05 : 1e6) - y;
      if (end < high) high = end;
    }
    return high;
  }

  /**
   * One more thing that fire and ice do not pass: from (x, z) `long` metres each way along (ux, uz), `deep` to each side.
   * What stands aslant is for the engine six slices square to the map (agent_wall_boxes), and so it is here: a field often
   * begins right at the ice it bounced off.
   */
  block(x, z, long, deep, ux, uz, y0, y1) {
    const b = this.solids[this.count] ??= { x: 0, z: 0, long: 0, deep: 0, ux: 1, uz: 0, slices: 1, y0: 0, y1: 0 };
    this.count++;
    const least = Math.min(Math.abs(ux), Math.abs(uz));
    b.x = x;
    b.z = z;
    b.long = long;
    b.ux = ux;
    b.uz = uz;
    b.slices = least * long * 2 < 0.06 ? 1 : 6;
    b.deep = b.slices === 1 ? deep : deep / Math.max(Math.abs(ux), Math.abs(uz));
    b.y0 = y0;
    b.y1 = y1;
  }

  /** Whether (x, z) is in such a thing. */
  holds(b, x, z) {
    const alongX = Math.abs(b.ux) >= Math.abs(b.uz);
    const [on, off, u, v] = alongX ? [x - b.x, z - b.z, b.ux, b.uz] : [z - b.z, x - b.x, b.uz, b.ux];
    if (b.slices === 1) return Math.abs(on) < b.long && Math.abs(off) < b.deep;
    const at = on / u; // metres along it
    if (Math.abs(at) >= b.long) return false;
    const wide = (2 * b.long) / b.slices;
    return Math.abs(off - v * ((Math.floor((at + b.long) / wide) + 0.5) * wide - b.long)) < b.deep;
  }

  /** The ground one step on, at (x, z), from ground at `y`; NaN if it does not get there. */
  step(x, z, y, boxes) {
    const g = f32(this.at(x, z, f32(y + SPREAD_UP), y, boxes));
    if (g < f32(y - SPREAD_UP)) return NaN;
    const mid = f32(g + f32(SPREAD_OVER));
    const s = this.sides;
    for (const k of boxes) {
      const o = k * 6;
      if (mid > s[o + 1] && mid < s[o + 4] && x > s[o] && x < s[o + 3] && z > s[o + 2] && z < s[o + 5]) return NaN;
    }
    for (let k = 0; k < this.count; k++) {
      const b = this.solids[k];
      if (mid > b.y0 && mid < b.y1 && this.holds(b, x, z)) return NaN;
    }
    return g;
  }

  /** The ground at (toX, toZ) if what begins at (x, y, z) spreads there, else NaN: the engine's own steps. */
  spreads(x, y, z, toX, toZ, boxes = this.all) {
    const n = Math.max(1, Math.ceil(Math.hypot(toX - x, toZ - z) / SPREAD_STEP));
    let ground = f32(y);
    for (let j = 1; j <= n && ground === ground; j++) ground = this.step(f32(mixed(x, toX, j / n)), f32(mixed(z, toZ, j / n)), ground, boxes);
    return ground;
  }

  /** Whether ice or a door near a field is not as it was when it was cast. Only what can matter: its part 0.6 m over that ground. */
  changed(f) {
    const lo = f.lo + SPREAD_OVER - 0.1;
    const hi = f.hi + SPREAD_OVER + 0.1;
    let n = 0;
    for (let k = 0; k < this.count; k++) {
      const b = this.solids[k];
      if (Math.hypot(b.x - f.x, b.z - f.z) > f.radius + b.long + b.deep) continue;
      const was = f.solids[n++];
      if (!was || was.x !== b.x || was.z !== b.z || was.ux !== b.ux || was.long !== b.long) return true;
      if (Math.abs(within(lo, hi, was.y0) - within(lo, hi, b.y0)) > 0.05 || Math.abs(within(lo, hi, was.y1) - within(lo, hi, b.y1)) > 0.05) return true;
    }
    return n !== f.solids.length;
  }

  /** Casts a field that lies at (x, y, z): how far it gets on every way out, the ground under it, and where its flames or crystals stand. */
  lay(f, x, y, z, radius) {
    f.x = x;
    f.z = z;
    f.radius = radius;
    f.solids.length = 0;
    for (let k = 0; k < this.count; k++) {
      const b = this.solids[k];
      if (Math.hypot(b.x - x, b.z - z) <= radius + b.long + b.deep) f.solids.push({ ...b });
    }
    const s = this.sides;
    this.near.length = this.under.length = 0;
    for (let o = 0; o < s.length; o += 6) if (s[o] < x + radius && s[o + 3] > x - radius && s[o + 2] < z + radius && s[o + 5] > z - radius) this.near.push(o / 6);
    f.least = radius;
    f.lo = f.hi = y;
    const half = THREE.DataUtils.toHalfFloat;
    const gap = radius / (RINGS - 1);
    for (let k = 0; k < RAYS; k++) {
      const [c, d] = [Math.cos((k / RAYS) * Math.PI * 2), Math.sin((k / RAYS) * Math.PI * 2)];
      let ground = f32(y);
      let reach = radius + FREE;
      for (let j = 0; j < RINGS; j++) {
        if (j > 0 && reach > radius) {
          const next = this.step(f32(x + c * gap * j), f32(z + d * gap * j), ground, this.near);
          if (next === next) {
            ground = next;
            f.lo = Math.min(f.lo, ground);
            f.hi = Math.max(f.hi, ground);
          } else { // to the centimetre
            let [free, shut] = [gap * (j - 1), gap * j];
            for (let i = 0; i < 5; i++) {
              const mid = (free + shut) / 2;
              if (this.step(f32(x + c * mid), f32(z + d * mid), ground, this.near) === ground) free = mid;
              else shut = mid;
            }
            reach = free;
            f.least = Math.min(f.least, reach);
          }
        }
        if (j === 0) this.at(x, z, f32(y + SPREAD_UP), y, this.near);
        if (reach > radius && !this.under.includes(this.on)) this.under.push(this.on);
        this.data[((f.strip * RINGS + j) * RAYS + k) * 2 + 1] = half(ground - y);
      }
      for (let j = 0; j < RINGS; j++) this.data[((f.strip * RINGS + j) * RAYS + k) * 2] = half(reach);
    }
    this.map.needsUpdate = true;
    this.patch(f, y);
    const spot = f.mesh.geometry.getAttribute("spot");
    const stand = f.mesh.geometry.getAttribute("stand");
    for (let k = 0; k < spot.count; k++) {
      const g = this.spreads(x, y, z, x + spot.getX(k) * radius, z + spot.getY(k) * radius, this.near);
      stand.setX(k, g === g ? g - y : -1000); // it does not get there: out of sight
    }
    stand.needsUpdate = true;
  }

  /** The ground a field lies on, as level pieces: the tops of the boxes in `under`, none twice where two of one height lie over each other. */
  patch(f, y) {
    const { x, z, radius, ground } = f;
    const at = ground.geometry.getAttribute("position");
    const done = [];
    for (const k of this.under) {
      const o = k * 6;
      const s = this.sides;
      const top = k >= 0 ? s[o + 4] : this.all.length ? this.low : y;
      const whole = [x - radius, z - radius, x + radius, z + radius];
      let parts = [k < 0 ? whole : [Math.max(whole[0], s[o]), Math.max(whole[1], s[o + 2]), Math.min(whole[2], s[o + 3]), Math.min(whole[3], s[o + 5])]];
      for (const p of done) if (Math.abs(p[4] - top) < 0.01) parts = parts.flatMap((q) => without(q, p));
      for (const p of parts) done.push([...p, top]);
    }
    const n = Math.min(done.length, PATCHES);
    for (let k = 0; k < n; k++) {
      const [x0, z0, x1, z1, top] = done[k];
      at.setXYZ(k * 4, x0, top + 0.005, z0);
      at.setXYZ(k * 4 + 1, x0, top + 0.005, z1);
      at.setXYZ(k * 4 + 2, x1, top + 0.005, z0);
      at.setXYZ(k * 4 + 3, x1, top + 0.005, z1);
    }
    at.needsUpdate = true;
    ground.geometry.setDrawRange(0, n * 6);
  }
}

/** The rectangle q (x0, z0, x1, z1) without what of it lies in p: up to four rectangles. */
function without(q, p) {
  const [x0, z0, x1, z1] = [Math.max(q[0], p[0]), Math.max(q[1], p[1]), Math.min(q[2], p[2]), Math.min(q[3], p[3])];
  if (x0 >= x1 || z0 >= z1) return [q];
  return [[q[0], q[1], x0, q[3]], [x1, q[1], q[2], q[3]], [x0, q[1], x1, z0], [x0, z1, x1, q[3]]].filter((t) => t[2] - t[0] > 1e-4 && t[3] - t[1] > 1e-4);
}

/** The mesh of a field's ground: level pieces, laid when it is cast. */
function groundMesh(material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PATCHES * 12), 3).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(Array.from({ length: PATCHES }, (_, k) => [0, 1, 2, 2, 1, 3].map((c) => k * 4 + c)).flat());
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  return mesh;
}

const ROUND = [1.05, 0.52, 0, -0.52, -1.05]; // radians: the corners round the wall's end
const ROUND_BACK = [...ROUND].reverse();

/** One wall of flame: its corners are laid once a point is added, the shader does the rest. */
class Blaze {
  constructor(order) {
    this.on = false;
    this.owner = -1;
    this.team = 0;
    this.points = new Float32Array(FIRE_POINTS * 3);
    this.highs = new Float32Array(FIRE_POINTS); // how high it burns at each: less under a ceiling
    this.n = 0;
    this.laid = 0;
    this.age = this.rowAge = this.left = 0;
    this.gone = -1;
    this.seen = 0;
    const corners = BLAZE_RING * (BLAZE_ROWS + 2);
    const g = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array(corners * 3), 3);
    this.way = new THREE.BufferAttribute(new Float32Array(corners * 3), 3);
    this.out = new THREE.BufferAttribute(new Float32Array(corners * 2), 2);
    this.skirt = new THREE.BufferAttribute(new Float32Array(corners), 1);
    g.setAttribute("position", this.at);
    g.setAttribute("way", this.way);
    g.setAttribute("out1", this.out);
    g.setAttribute("skirt", this.skirt);
    const index = [];
    const cell = (a, b, c, d) => index.push(a, b, c, c, b, d);
    const row = BLAZE_ROWS + 2;
    for (let k = 0; k + 1 < BLAZE_RING; k++) {
      const foot = k * row + BLAZE_ROWS;
      cell(foot, foot + row, foot + 1, foot + row + 1); // the glow on the floor first, then the curtain on it
      for (let j = 0; j + 1 < BLAZE_ROWS; j++) cell(k * row + j, (k + 1) * row + j, k * row + j + 1, (k + 1) * row + j + 1);
    }
    this.perCell = BLAZE_ROWS * 6;
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, blazeMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = order;
    this.outline = new Float32Array(BLAZE_RING * 8); // x, y, z, outward x, z, metres along, seconds, how high
  }

  /**
   * Lays the curtain round the points: down one side, round the end, back up the other, round the start. It is nowhere
   * higher than its point burns, nor than the ceiling over the curtain itself: where a ceiling's edge crosses it, it has a
   * corner of each height.
   */
  lay(floors) {
    const { points: p, highs, n } = this;
    this.laid = n;
    let m = 0;
    let along = 0;
    const o = this.outline;
    const corner = (k, nx, nz, half, wind = 1) => {
      if (m + 2 >= BLAZE_RING) return;
      const x = p[k * 3] + nx * half;
      const y = p[k * 3 + 1];
      const z = p[k * 3 + 2] + nz * half;
      const high = floors.room(x, y, z, highs[k]);
      const seconds = (k * BLAZE_STEP) / BLAZE_PACE;
      if (m > 0) {
        const [x0, y0, z0, , , along0, seconds0, high0] = o.subarray(m * 8 - 8, m * 8);
        along += wind * Math.hypot(x - x0, z - z0);
        if (Math.abs(high - high0) > 0.05) {
          const lower = Math.min(high, high0) + 0.05;
          const under = (t) => floors.room(mixed(x0, x, t), mixed(y0, y, t), mixed(z0, z, t), 1e6) <= lower;
          let [a, b] = [0, 1];
          const first = under(0);
          if (first === under(1)) a = b = 0.5; // the points alone say so
          else for (let i = 0; i < 7; i++) under((a + b) / 2) === first ? a = (a + b) / 2 : b = (a + b) / 2;
          const t = first ? a : b; // on the ceiling's side of its edge
          for (const h of [high0, high]) {
            o.set([mixed(x0, x, t), mixed(y0, y, t), mixed(z0, z, t), nx, nz, mixed(along0, along, t), mixed(seconds0, seconds, t), h], m * 8);
            m++;
          }
        }
      }
      if (m >= BLAZE_RING) return;
      o.set([x, y, z, nx, nz, along, seconds, high], m * 8);
      m++;
    };
    const direction = (k) => {
      const a = Math.max(0, k - 1) * 3;
      const b = Math.min(n - 1, k + 1) * 3;
      const [dx, dz] = [p[b] - p[a], p[b + 2] - p[a + 2]];
      const long = Math.hypot(dx, dz) || 1;
      return n > 1 ? [dx / long, dz / long] : [0, -1];
    };
    const half = BLAZE_HALF * 0.84; // with the tongues' lean the engine's half metre
    for (let k = 0; k < n; k++) {
      const [dx, dz] = direction(k);
      corner(k, dz, -dx, half);
    }
    for (const s of ROUND) {
      const [dx, dz] = direction(n - 1);
      const [c, f] = [Math.sin(s), Math.cos(s)];
      corner(n - 1, dz * c + dx * f, -dx * c + dz * f, half, 2.5);
    }
    for (let k = n - 1; k >= 0; k--) {
      const [dx, dz] = direction(k);
      corner(k, -dz, dx, half);
    }
    for (const s of ROUND_BACK) {
      const [dx, dz] = direction(0);
      const [c, f] = [Math.sin(s), -Math.cos(s)];
      corner(0, dz * c + dx * f, -dx * c + dz * f, half, 2.5);
    }
    const [dx, dz] = direction(0);
    corner(0, dz, -dx, half); // closed
    const row = BLAZE_ROWS + 2;
    for (let k = 0; k < m; k++) {
      const [x, y, z, nx, nz, u, t, high] = o.subarray(k * 8, k * 8 + 8);
      const share = high > BLAZE_HIGH - 0.01 ? 1 : high / BLAZE_TALL; // it is cut off at a ceiling, not squeezed under it
      for (let j = 0; j < BLAZE_ROWS; j++) {
        const v = (j / (BLAZE_ROWS - 1)) * share;
        const lean = 0.06 - 0.12 * v * v; // it narrows upward
        this.at.setXYZ(k * row + j, x + nx * lean, y - 0.02, z + nz * lean);
        this.way.setXYZ(k * row + j, u, v, t);
        this.out.setXY(k * row + j, nx, nz);
        this.skirt.setX(k * row + j, 0);
      }
      const foot = k * row + BLAZE_ROWS;
      this.at.setXYZ(foot, x, y + 0.03, z);
      this.at.setXYZ(foot + 1, x + nx * 1.1, y + 0.03, z + nz * 1.1);
      this.way.setXYZ(foot, u, 0, t);
      this.way.setXYZ(foot + 1, u, 0, t);
      this.skirt.setX(foot, 1);
      this.skirt.setX(foot + 1, 2);
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, m - 1) * this.perCell);
    this.at.needsUpdate = this.way.needsUpdate = this.out.needsUpdate = this.skirt.needsUpdate = true;
  }
}

const THINGS = 48; // drawn at once: the engine's pool of 32 and the endings
const BLAZES = 3;

/** How high a piece of ice stands now: its row's radius says. A recording from before that has 0 there: it grew in 0.3 s. */
const iceHeight = (t) => (t.tall > 0 ? t.tall : WALL_HIGH * (1 - (1 - clamp01(t.age / 0.3)) ** 3));

/** One thing as it is drawn: the last two rows of it, and where and how old it is in this picture. */
const newThing = () => ({
  on: false, type: "", team: 0, owner: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: 0, state: 0, radius: 0, left: 0, age: 0, // now
  rowAge: 0, lastAge: 0, toX: 0, toY: 0, toZ: 0, fromX: 0, fromY: 0, fromZ: 0, // the last two rows
  seen: 0, gone: -1, seed: 0, trail: null, hurt: 0, fresh: true, field: null, flown: false, beat: -1,
  floor: null, fromTall: 0, toTall: 0, tall: 0, leanF: 0, leanR: 0,
});

export class AgentsView {
  constructor(scene) {
    shared.noiseMap.value = noiseTexture();
    shared.softMap.value = softTexture();
    shared.puffMap.value = puffTexture();
    this.root = new THREE.Group();
    this.root.name = "agents";
    this.root.visible = false;
    scene.add(this.root);
    this.aimTurn = 0; // how far the wall is turned, in quarter turns: 0 across the view, 1 along it (agentkeys.js)
    this.names = null; // the things' names by number
    this.colors = [[1, 1, 1], [1, 1, 1]];
    this.teamOf = []; // by slot
    this.eyes = [1.6, 1.1]; // m, standing and crouched

    // In the order they are drawn: what covers first, then what lets through, light last.
    const quad = new THREE.PlaneGeometry(1, 1);
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const ball = new THREE.SphereGeometry(1, 72, 48); // its flat faces lie at most 7 mm inside a cloud's true ball
    const omen = omenShape();
    this.batches = {
      body: new Batch(ball, cloudBody(), 16),
      near: new Batch(new THREE.SphereGeometry(0.2, 16, 12), cloudNear(), 4),
      ice: new Batch(iceShape(), iceMaterial(), 24),
      arrows: new Batch(arrowShape(), solids(), 12),
      drones: new Batch(droneShape(), solids(), 6),
      gems: new Batch(gemShape(), solids(), 90),
      figures: new Batch(omen, figureMaterial(), 6),
      discs: new Batch(flat, discs(), 64, 3),
      waves: new Batch(waveShape(), waveMaterial(), 6, 5),
      edge: new Batch(ball, cloudEdge(), 20, 6),
      pillars: new Batch(beamShape(), beams(false), 6, 7),
      shells: new Batch(new THREE.SphereGeometry(1, 40, 28), shells(), 12, 8),
      soft: new Batch(quad, sprites(), 220, 9),
      ghosts: new Batch(ghostBoxShape(), ghostMaterial(), 4, 11),
      ghostFigure: new Batch(omen, ghostMaterial(), 1, 11),
      beams: new Batch(beamShape(), beams(true), 4, 12),
    };
    this.ribbons = new Ribbons(ribbonMaterial(), 10);
    this.motes = new Motes();
    this.all = Object.values(this.batches);
    for (const name of Object.keys(this.batches)) {
      this.batches[name].mesh.name = name;
      this.root.add(this.batches[name].mesh);
    }
    this.ribbons.mesh.name = "ribbons";
    this.root.add(this.ribbons.mesh);
    this.floors = new Floors();
    this.map = NO_MAP;
    shared.reachMap.value = this.floors.map;
    this.doors = []; // the map's
    this.strips = 0;
    this.fires = this.makeFields(FIRES, quad, tongueMaterial, 62, 7);
    this.markers = this.makeFields(MARKERS, quad, tongueMaterial, 20, 7, { ring: true });
    this.crystals = this.makeFields(CRYSTALS, crystalShape(), crystalMaterial, 150, 0, { lying: true });
    this.blazes = Array.from({ length: BLAZES }, () => new Blaze(4));
    for (const b of this.blazes) this.root.add(b.mesh);
    // Round a camera inside a cloud or a wall of flame: close fog, over everything.
    this.inside = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 10), fogMaterial());
    this.inside.frustumCulled = false;
    this.inside.renderOrder = 100;
    this.inside.visible = false;
    this.root.add(this.inside);

    this.things = Array.from({ length: THINGS }, newThing);
    this.streaks = []; // by slot: the ribbons of a dash
    this.puffed = 0; // the last beat a small cloud was torn off a dash
    this.winds = []; // by slot: seconds a shot of Hunter's Fury has been drawing up
    this.clock = 0; // the effects' own time: slower when motion is reduced
    this.pictures = 0;
    this.lastTime = 0;
    this.lastPhase = null;
    this.onPlayers = []; // what is drawn on players now, for `state`
    this.aims = [];
    this.fogged = null;
  }

  makeFields(fields, shape, material, count, order, { lying = false, ring = false } = {}) {
    const spots = [];
    const turns = lying ? [] : null;
    strewn(count, ring ? 0.8 : 0).forEach(([x, z], k) => {
      const far = Math.hypot(x, z);
      if (ring) spots.push((x / far) * 0.62, (z / far) * 0.62, 0.42 + 0.22 * hash(k), hash(k + 9));
      else if (!lying) spots.push(x * 0.95, z * 0.95, 0.7 + 0.65 * hash(k) * (1.1 - 0.4 * far), hash(k + 9));
      else {
        const big = hash(k + 3) > 0.82;
        spots.push(x * 0.95, z * 0.95, big ? 0.55 + 0.35 * hash(k) : 0.22 + 0.3 * hash(k), hash(k + 9));
        // Lying low, pointing away from the middle more or less.
        q1.setFromAxisAngle(UP, Math.atan2(x, z) + (hash(k + 21) - 0.5) * 2.2);
        q1.multiply(q2.setFromAxisAngle(v1.set(1, 0, 0), big ? 0.65 + 0.5 * hash(k + 31) : 1.0 + 0.5 * hash(k + 31)));
        turns.push(q1.x, q1.y, q1.z, q1.w);
      }
    });
    return Array.from({ length: fields }, () => {
      const strip = this.strips++;
      const uniforms = { // one set for both its meshes
        center: { value: new THREE.Vector3() }, radius: { value: 1 }, grown: { value: 1 }, gone: { value: 0 }, foe: { value: 0 },
        seed: { value: 0 }, team: { value: new THREE.Vector3() }, strip: { value: strip },
      };
      const mesh = fieldMesh(shape, material(uniforms), spots, turns, order);
      const ground = groundMesh(ring ? null : groundMaterial(!lying, uniforms)); // Phoenix's marker has a picture of its own
      this.root.add(mesh);
      if (!ring) this.root.add(ground);
      return { mesh, ground, uniforms, taken: false, strip, laid: false, x: 0, z: 0, radius: 1, least: 1, lo: 0, hi: 0, solids: [] };
    });
  }

  /** A new game. Without `agents` in the hello nothing is ever drawn. teamColors: by team, 0xRRGGBB. */
  setup(hello, teamColors) {
    const names = hello?.agents?.things ?? null;
    this.names = names ? Object.assign([], names) : null; // by number
    if (teamColors) this.colors = teamColors.map(screen);
    this.teamOf = (hello?.slots ?? []).map((slot) => slot.team);
    this.eyes = [hello?.body?.stand_eye ?? 1.6, hello?.body?.crouch_eye ?? 1.1];
    this.root.visible = this.names !== null;
    this.floors.setup(hello?.map);
    this.map = hello?.map?.boxes && hello.map.bounds ? hello.map : NO_MAP;
    this.doors = hello?.map?.doors ?? [];
    this.clear();
  }

  /** A jump in the stream: nothing was seen, nothing is ending. */
  clear() {
    for (const t of this.things) this.drop(t);
    for (const b of this.blazes) {
      b.on = b.mesh.visible = false;
      b.n = b.laid = 0;
    }
    for (const list of [this.fires, this.markers, this.crystals]) for (const f of list) f.taken = f.laid = f.mesh.visible = f.ground.visible = false;
    for (const b of this.all) {
      b.begin();
      b.end();
    }
    this.ribbons.clear();
    this.motes.clear();
    this.streaks.length = this.winds.length = 0;
    this.inside.visible = false;
    this.onPlayers.length = 0;
    this.aims.length = 0;
    this.fogged = null; // what the camera stands in: a cloud, a wall of flame, one's own shade
    this.shaded = 0; // ...how dark its edges are in that shade
    this.lastPhase = null;
    this.lastTime = 0;
  }

  drop(t) {
    t.on = false;
    if (t.trail) t.trail.held = false;
    t.trail = null;
    if (t.field) t.field.taken = t.field.laid = t.field.mesh.visible = t.field.ground.visible = false;
    t.field = null;
  }

  /** What is drawn now, as plain data (for tests): things (gone: seconds since they ended, else null), effects on players, aims. */
  get state() {
    const out = [];
    for (const t of this.things) {
      if (!t.on) continue;
      const { type, team, owner, radius, age } = t;
      out.push({ type, team, owner, pos: [t.x, t.y, t.z], radius, age, gone: t.gone < 0 ? null : t.gone });
    }
    for (const b of this.blazes) {
      if (!b.on) continue;
      const { team, owner, n: points, age } = b;
      out.push({ type: "flame", team, owner, pos: [...b.points.subarray(0, 3)], points, age, gone: b.gone < 0 ? null : b.gone });
    }
    for (const p of this.onPlayers) out.push({ ...p, pos: [...p.pos] });
    for (const a of this.aims) out.push({ ...a, pos: [...a.pos] });
    if (this.fogged) out.push({ type: "inside", of: this.fogged });
    return out;
  }

  /** Draws one picture of a frame's agents. viewerTeam null: a spectator. calm: less motion was asked for. */
  update(frame, { dt = 0, time = null, cameraPosition = null, cameraQuaternion = null, viewerTeam = null, viewerSlot = null, calm = false } = {}) {
    if (!this.names) return;
    const now = time ?? this.lastTime + dt;
    if (now < this.lastTime - 0.05) this.clear(); // time ran back: a replay
    this.lastTime = now;
    this.pictures++;
    this.clock += dt * (calm ? 0.45 : 1);
    if (this.clock > 2000) this.clock -= 2000; // the shaders' numbers stay fine
    shared.time.value = this.clock;
    this.calm = calm;
    this.eye = cameraPosition ?? v3.set(0, 1.6, 0).clone();
    this.viewerTeam = viewerTeam;
    const agents = frame?.agents ?? null;
    const phase = frame?.phase ?? null;
    const cleared = this.lastPhase !== null && phase !== null && phase < this.lastPhase; // a new round: things are taken away, not ended
    this.lastPhase = phase;
    for (const b of this.all) b.begin();
    this.onPlayers.length = 0;
    this.aims.length = 0;
    this.fogged = null;
    this.match(agents?.things ?? [], dt, cleared);
    this.standing();
    for (const t of this.things) {
      if (!t.on) continue;
      const draw = this[`draw_${t.type}`];
      if (draw) draw.call(this, t, dt);
      t.fresh = false;
    }
    for (const b of this.blazes) if (b.on) this.drawBlaze(b);
    if (agents) this.drawPlayers(frame, agents, dt, viewerSlot, cameraQuaternion);
    if (agents?.aim) this.drawAim(agents.aim, agents.players ?? []);
    this.motes.update(dt, this.batches.soft, this.batches.gems);
    this.ribbons.update(dt, this.eye);
    for (const b of this.all) b.end();
    this.inside.visible = this.fogged !== null;
    if (this.fogged) {
      const u = this.inside.material.uniforms;
      this.inside.position.copy(this.eye);
      u.edges.value = this.fogged === "shade" ? 1 : 0;
      u.strength.value = this.fogged === "dark_cloud" ? SHADE : this.fogged === "shade" ? this.shaded : 1;
      if (this.fogged === "dark_cloud" || this.fogged === "shade") {
        u.deep.value.set(0.045, 0.035, 0.12); // it is hollow: one sees who else is in it
        u.light.value.set(0.24, 0.19, 0.46);
      } else if (this.fogged === "flame") {
        u.deep.value.set(0.7, 0.2, 0.03);
        u.light.value.set(1, 0.74, 0.28);
      } else {
        u.deep.value.set(0.56, 0.67, 0.81);
        u.light.value.set(0.93, 0.97, 1);
      }
    }
  }

  // ---- From rows to things ----

  /** Gives every row its thing of the last picture (its kind, its owner, the nearest), and ends those that have none. */
  match(rows, dt, cleared) {
    const mark = this.pictures;
    for (const row of rows) {
      const type = this.names[row[TYPE]];
      if (!type) continue;
      if (type === "flame") {
        this.matchFlame(row, mark);
        continue;
      }
      let best = null;
      let far = MOVES[type] || (type === "dark_cloud" && row[AGE] < 0) ? 64 : 1; // m2; a dark cloud falls while it opens
      for (const t of this.things) {
        if (!t.on || t.gone >= 0 || t.seen === mark || t.type !== type || t.owner !== row[OWNER] || row[AGE] < t.rowAge - 0.02) continue;
        const d = (t.toX - row[X]) ** 2 + (t.toY - row[Y]) ** 2 + (t.toZ - row[Z]) ** 2;
        if (d < far) {
          far = d;
          best = t;
        }
      }
      if (best) this.follow(best, row, dt);
      else best = this.begin(type, row);
      if (best) best.seen = mark;
    }
    for (const t of this.things) {
      if (!t.on || t.seen === mark) continue;
      if (t.gone < 0) {
        const over = t.left <= 0.1 || ENDS_EARLY[t.type];
        if (cleared || !over || !END[t.type]) {
          this.drop(t);
          continue;
        }
        t.gone = 0;
        t.fresh = true; // the first picture of its ending
        if (t.trail) t.trail.held = false;
        t.trail = null;
      } else t.gone += dt;
      t.age += dt;
      if (t.gone >= END[t.type]) this.drop(t);
    }
    for (const b of this.blazes) {
      if (!b.on) continue;
      if (b.seen !== mark) {
        if (b.gone < 0) b.gone = cleared || b.left > 0.1 ? 1 : 0;
        else b.gone += dt;
        if (b.gone >= 0.5) {
          b.on = b.mesh.visible = false;
          b.n = b.laid = 0;
        }
        continue;
      }
      b.age = Math.min(b.rowAge, Math.max(b.rowAge - TICK, b.age + dt));
      if (b.n !== b.laid) b.lay(this.floors);
    }
  }

  /** What stands in the way of fire and ice on the ground now, beside the map's boxes: ice, and doors as far as they are down. */
  standing() {
    this.floors.count = 0;
    for (const t of this.things) {
      if (!t.on || t.gone >= 0) continue;
      if (t.type === "ice") {
        this.floors.block(t.toX, t.toZ, WALL_LONG / 2, WALL_THICK / 2, Math.cos(t.yaw), -Math.sin(t.yaw), t.toY, t.toY + (t.toTall || iceHeight(t)));
        continue;
      }
      const d = t.type === "door" ? this.doors[t.owner] : null;
      if (!d) continue;
      const [x0, x1, z0, z1] = [d.min[0], d.max[0], d.min[2], d.max[2]];
      this.floors.block((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 1, 0, d.max[1] - t.toTall, d.max[1]);
    }
  }

  begin(type, row) {
    const t = this.things.find((x) => !x.on) ?? this.things.find((x) => x.gone >= 0);
    if (!t) return null;
    if (t.on) this.drop(t);
    t.on = t.fresh = true;
    t.type = type;
    t.team = row[TEAM];
    t.owner = row[OWNER];
    t.x = t.toX = t.fromX = row[X];
    t.y = t.toY = t.fromY = row[Y];
    t.z = t.toZ = t.fromZ = row[Z];
    t.age = t.rowAge = row[AGE];
    t.fromTall = t.toTall = t.tall = row[RADIUS];
    t.lastAge = row[AGE] - TICK;
    t.gone = -1;
    t.hurt = 0;
    t.hp = row[HP];
    t.beat = -1;
    t.floor = null;
    t.leanF = t.leanR = 0;
    t.flown = false;
    t.seed = hash(row[X] * 3.1 + row[Z] * 7.7 + row[OWNER]);
    this.read(t, row);
    return t;
  }

  read(t, row) {
    t.left = row[LEFT];
    t.radius = row[RADIUS];
    t.hp = row[HP];
    t.state = row[STATE];
    if (t.type === "recon_bolt" && t.state < 0 && t.flown) return; // stuck, it keeps the way it came
    t.flown = t.type === "recon_bolt";
    t.yaw = row[YAW];
    t.pitch = t.type === "recon_bolt" && t.state < 0 ? -0.5 : row[PITCH];
  }

  follow(t, row, dt) {
    if (row[AGE] > t.rowAge + 1e-4) { // a new snapshot
      t.fromX = t.toX;
      t.fromY = t.toY;
      t.fromZ = t.toZ;
      t.lastAge = t.rowAge;
      t.toX = row[X];
      t.toY = row[Y];
      t.toZ = row[Z];
      t.fromTall = t.toTall;
      t.toTall = row[RADIUS];
      t.rowAge = row[AGE];
    }
    if (row[HP] < t.hp - 0.01) t.hurt = 1;
    this.read(t, row);
    // Its age runs with the pictures, held within the tick before the newest row and drawn gently to the middle of it: so
    // it is always between two places the engine gave, never past a wall it is about to meet.
    const want = t.rowAge - TICK / 2;
    t.age = Math.min(t.rowAge, Math.max(t.rowAge - TICK, t.age + dt + (want - t.age) * Math.min(0.5, dt * 3)));
    const span = t.rowAge - t.lastAge;
    const k = span > 0 ? clamp01((t.age - t.lastAge) / span) : 1; // 0 at the row before, 1 at the newest
    t.x = mixed(t.fromX, t.toX, k);
    t.y = mixed(t.fromY, t.toY, k);
    t.z = mixed(t.fromZ, t.toZ, k);
    t.tall = mixed(t.fromTall, t.toTall, k);
  }

  matchFlame(row, mark) {
    let b = null;
    for (const x of this.blazes) if (x.on && x.gone < 0 && x.owner === row[OWNER]) b = x;
    if (b && row[AGE] < b.rowAge - 0.02) { // his next one
      b.on = b.mesh.visible = false;
      b = null;
    }
    if (!b) {
      b = this.blazes.find((x) => !x.on) ?? this.blazes.find((x) => x.gone >= 0);
      if (!b) return;
      b.on = true;
      b.owner = row[OWNER];
      b.team = row[TEAM];
      b.gone = -1;
      b.n = b.laid = 0;
      b.age = row[AGE];
    }
    const k = row[STATE];
    if (k >= FIRE_POINTS) return;
    b.points[k * 3] = row[X];
    b.points[k * 3 + 1] = row[Y];
    b.points[k * 3 + 2] = row[Z];
    b.highs[k] = row[HP] > 0 ? row[HP] : BLAZE_HIGH;
    b.n = Math.max(b.n, k + 1);
    b.rowAge = row[AGE];
    b.left = row[LEFT];
    b.seen = mark;
  }

  // ---- The things, one by one ----

  /** Whether a thing is the other team's, for fire's colour: seen by a spectator, team 1's. */
  foe(team) {
    return (this.viewerTeam === null || this.viewerTeam === undefined ? team === 1 : team !== this.viewerTeam) ? 1 : 0;
  }

  color(team) {
    return this.colors[team] ?? WHITE;
  }

  /** The trail behind something that flies. */
  trail(t, color, width, strength, how) {
    if (t.gone >= 0) return;
    t.trail ??= this.ribbons.take(color, width, strength, how);
    if (t.trail) this.ribbons.follow(t.trail, t.x, t.y, t.z);
  }

  /** Draws a field that lies on the ground: `grown` the share of its radius it has come to, `gone` how far it is over. */
  field(t, list, radius, grown, gone) {
    if (!t.field) {
      t.field = list.find((f) => !f.taken) ?? null;
      if (!t.field) return;
      t.field.taken = t.field.mesh.visible = t.field.ground.visible = true;
    }
    const f = t.field;
    if (!f.laid || (t.gone < 0 && this.floors.changed(f))) this.floors.lay(f, t.x, t.y, t.z, radius);
    f.laid = true;
    const u = f.uniforms;
    const c = this.color(t.team);
    u.center.value.set(t.x, t.y, t.z);
    u.radius.value = radius;
    u.grown.value = grown;
    u.gone.value = gone;
    u.foe.value = this.foe(t.team);
    u.seed.value = t.seed;
    u.team.value.set(c[0], c[1], c[2]);
  }

  /** The light where a field begins: no broader than the room it has, or it would be seen through a wall. */
  landing(t, color, high, size, strength) {
    if (t.gone < 0) this.batches.soft.put(t.x, t.y + high, t.z, Math.min(size, 1 + 2 * (t.field?.least ?? 0)), color, strength, SPRITE.glow, 0, 0.85);
  }

  /** Quaternion q1 along a yaw and a pitch. */
  facing(yaw, pitch, roll = 0) {
    return q1.setFromEuler(e1.set(pitch, yaw, roll));
  }

  /** A cloud that stands (gone 0), the engine's ball to the centimetre, or one that is thinning away (0..1). */
  cloud(t, dark, gone) {
    const { body, near, edge } = this.batches;
    const r = t.radius;
    if (gone > 0) {
      edge.put(t.x, t.y + 0.35 * gone, t.z, r * (0.94 + 0.1 * gone), WHITE, 1, gone, dark, t.seed, 2);
      return;
    }
    const far = this.eye.distanceTo(v1.set(t.x, t.y, t.z)) - r; // m from its surface; less than 0: in it
    if (far < 0) this.fogged = t.type;
    if (far > NEAR) body.put(t.x, t.y, t.z, r, WHITE, 1, 0, dark, t.seed);
    else if (far >= 0 || dark) near.put(t.x, t.y, t.z, r, WHITE, 1, 0, dark, t.seed);
    edge.put(t.x, t.y, t.z, r, WHITE, 1, 0, dark, t.seed, 1);
    this.foot(t, r, 0.55);
  }

  /** Whose a cloud is: a thin ring where it meets the floor round it. */
  foot(t, r, strength) {
    if (t.floor === null) { // the floor that most of its rim stands over: it may lie on a crate
      const around = [0, 1, 2, 3, 4, 5, 6].map((k) => this.floors.at(t.x + Math.cos(k * 0.9) * r * 0.8, t.z + Math.sin(k * 0.9) * r * 0.8, t.y + 1, t.y));
      t.floor = around.sort((a, b) => a - b)[3];
    }
    const up = t.y - t.floor;
    if (Math.abs(up) > r * 0.97) return; // it hangs in the air
    this.batches.discs.put(t.x, t.floor + 0.03, t.z, Math.sqrt(r * r - up * up) + 0.06, this.color(t.team), strength, DISC.ring);
  }

  draw_cloud_shot(t) {
    const { soft } = this.batches;
    this.trail(t, SILVER, 0.2, 0.55, TRAILS.cloud);
    for (let k = 0; k < 3; k++) {
      const a = this.clock * 7 + k * 2.1;
      soft.put(t.x + 0.09 * Math.cos(a), t.y + 0.09 * Math.sin(a * 1.3), t.z + 0.09 * Math.sin(a), 0.42 + 0.06 * k,
        SILVER, 0.85, SPRITE.puff, a * 0.3 + k, 0.1, k);
    }
  }

  draw_jett_cloud(t) {
    if (t.gone < 0 && t.age < 0) { // swelling: see-through until the engine's stands, whole, at its age 0
      const k = clamp01(1 + t.age / (CLOUD_DEPLOY / 2));
      this.batches.edge.put(t.x, t.y, t.z, (t.radius / EDGE) * (0.1 + 0.9 * (1 - (1 - k) ** 2)), WHITE, 0.9 + k, 0, 0, t.seed, 0);
      return;
    }
    this.cloud(t, 0, t.gone < 0 ? 0 : 0.02 + t.gone / END.jett_cloud);
  }

  draw_dark_cloud(t) {
    if (t.gone < 0 && t.age < 0) { // on its way
      const k = clamp01(t.age + 1); // nobody sees the orb fly (the wiki); there, it swells into the cloud within a second and falls
      if (k === 0) return;
      t.floor = null;
      this.batches.edge.put(t.x, t.y, t.z, (t.radius / EDGE) * (0.12 + 0.88 * (1 - (1 - k) ** 2)), WHITE, 0.6 + 0.5 * k + 0.9 * smooth(-0.2, 0, t.age), 0, 1, t.seed, 0);
      this.foot(t, t.radius, 0.3 + 0.25 * k);
      return;
    }
    this.cloud(t, 1, t.gone < 0 ? 0 : 0.02 + t.gone / END.dark_cloud);
  }

  arrow(t, color) {
    const { arrows, soft } = this.batches;
    arrows.put(t.x, t.y, t.z, 1, WHITE, 0).turn(this.facing(t.yaw, t.pitch));
    v1.set(0, 0, -0.42).applyQuaternion(q1);
    soft.put(t.x + v1.x, t.y + v1.y, t.z + v1.z, 0.85, color, 0.95, SPRITE.glow, 0, 0.55);
  }

  draw_shock_bolt(t) {
    this.arrow(t, ELECTRIC);
    this.trail(t, ELECTRIC, 0.06, 0.9, TRAILS.arrow);
    this.sparks(t, 1, 0.5, 0.012);
  }

  /** Small jagged lines of electricity round a thing, a few times a second. */
  sparks(t, count, reach, width) {
    const beat = Math.floor(this.clock * (this.calm ? 6 : 22));
    if (t.beat === beat) return;
    t.beat = beat;
    for (let k = 0; k < count; k++) {
      const s = beat * 3.7 + k * 11.3 + t.seed * 50;
      const a = hash(s) * Math.PI * 2;
      const y = hash(s + 1) * 2 - 1;
      const r = Math.sqrt(1 - y * y) * reach;
      this.ribbons.bolt(ELECTRIC, width, 0.9, 0.09, t.x, t.y, t.z, t.x + Math.cos(a) * r, t.y + y * reach, t.z + Math.sin(a) * r, reach * 0.6, s);
    }
  }

  /** Sparks thrown from a thing, `speed` m/s, falling. */
  sprinkle(t, count, color, size, speed) {
    for (let k = 0; k < count; k++) {
      this.motes.add(MOTE.mote, color, size, 0.35 + 0.2 * hash(k + 3), t.x, t.y, t.z,
        (hash(k) - 0.5) * speed, (hash(k + 9) - 0.25) * speed * 0.8, (hash(k + 5) - 0.5) * speed, 9);
    }
  }

  draw_recon_bolt(t) {
    const { soft, shells, discs } = this.batches;
    const stuck = t.state < 0;
    if (!stuck) {
      this.arrow(t, ELECTRIC);
      this.trail(t, ELECTRIC, 0.055, 0.9, TRAILS.arrow);
      return;
    }
    if (t.trail) {
      t.trail.held = false;
      t.trail = null;
    }
    // The pulses: at state -1 it has not sounded yet; from -2 on the last one began RECON_EVERY - left ago; the last
    // pulse is the one it goes with, unless it was shot to pieces.
    let pulse = t.state <= -2 ? RECON_EVERY - t.left : -1;
    if (t.gone < 0) {
      this.arrow(t, ELECTRIC);
      const beat = clamp01(t.state === -1 ? 1 - t.left / 0.2 : 1 - t.left / RECON_EVERY);
      soft.put(t.x, t.y + 0.1, t.z, 0.6 + 1.3 * beat ** 6, ELECTRIC, 0.5 + 0.5 * beat, SPRITE.glow, 0, 0.8);
      discs.put(t.x, t.y + 0.01, t.z, 0.35 + 0.35 * ((this.clock * 0.9) % 1), this.color(t.team), 1 - ((this.clock * 0.9) % 1), DISC.ring);
    } else {
      pulse = t.left <= 0.1 ? t.gone : -1;
      if (t.fresh) this.sprinkle(t, 7, ELECTRIC, 0.09, 4);
    }
    if (pulse >= 0 && pulse < 0.85) {
      const k = pulse / 0.85;
      const r = t.radius * (1 - (1 - k) ** 1.7);
      const strength = 1 - k ** 3;
      shells.put(t.x, t.y, t.z, Math.max(0.3, r), ELECTRIC, 0.6 * strength, 3.2, 0.09, 1, t.seed);
      discs.put(t.x, t.y + 0.02, t.z, Math.max(0.3, r), ELECTRIC, strength, DISC.wave);
      if (k < 0.3) soft.put(t.x, t.y + 0.2, t.z, 2.6, ELECTRIC, 1 - k / 0.3, SPRITE.glow, 0, 0.8);
    }
  }

  draw_drone(t, dt) {
    const { drones, discs, soft } = this.batches;
    if (t.gone >= 0) {
      if (t.fresh) {
        this.sprinkle(t, 10, ELECTRIC, 0.08, 5);
        for (let k = 0; k < 3; k++) this.motes.add(MOTE.puff, SILVER, 0.5, 0.6, t.x, t.y, t.z, hash(k + 30) - 0.5, 0.5, hash(k + 40) - 0.5);
      }
      return;
    }
    if (this.eye.distanceToSquared(v1.set(t.x, t.y, t.z)) < 0.2) return; // its owner looks out of it
    // It leans into the way it goes, and never hangs quite still.
    const [vx, vz] = [t.toX - t.fromX, t.toZ - t.fromZ];
    const c = Math.cos(t.yaw);
    const s = Math.sin(t.yaw);
    const ease = 1 - Math.exp(-dt * 9);
    t.leanF = mixed(t.leanF, (-s * vx - c * vz) / DRONE_STEP, ease);
    t.leanR = mixed(t.leanR, (c * vx - s * vz) / DRONE_STEP, ease);
    const y = t.y + 0.012 * Math.sin(this.clock * 3.1);
    const size = smooth(-0.02, 0.18, t.age) * 1.05;
    drones.put(t.x, y, t.z, size, WHITE, 0).turn(this.facing(t.yaw, -0.28 * t.leanF, -0.25 * t.leanR));
    q2.copy(q1);
    for (let k = 0; k < 4; k++) {
      v1.set(ROTORS[k][0], 0.056, ROTORS[k][1]).multiplyScalar(size).applyQuaternion(q2);
      discs.put(t.x + v1.x, y + v1.y, t.z + v1.z, 0.1 * size, ROTOR, 1, DISC.rotor, 0, 0, k);
    }
    v1.set(0, 0.02, -0.17).applyQuaternion(q2);
    soft.put(t.x + v1.x, y + v1.y, t.z + v1.z, 0.42, ELECTRIC, 0.6, SPRITE.glow, 0, 0.85);
    v1.set(0, 0.17, 0.1).applyQuaternion(q2);
    soft.put(t.x + v1.x, y + v1.y, t.z + v1.z, 0.14, this.color(t.team), 1, SPRITE.glow, 0, 0.4);
  }

  draw_paranoia(t, dt) {
    const gone = t.gone < 0 ? 0 : t.gone / END.paranoia;
    if (t.gone >= 0) { // it runs on a little as it thins
      const [dx, dz] = [-Math.sin(t.yaw), -Math.cos(t.yaw)];
      t.x += dx * dt * 7;
      t.z += dz * dt * 7;
    }
    const grown = smooth(-0.05, 0.22, t.age);
    this.batches.waves.put(t.x, t.y, t.z, t.radius * (0.25 + 0.75 * grown), WHITE, 1, gone, t.seed).turn(this.facing(t.yaw, t.pitch));
  }

  draw_ice(t, dt) {
    if (t.gone >= 0) {
      if (t.fresh) this.shatter(t);
      return;
    }
    t.hurt = Math.max(0, t.hurt - dt * 5);
    const up = iceHeight(t);
    if (t.toTall > t.fromTall) this.riseMist(t);
    const full = t.age < WALL_FORTIFY - 0.05 ? 400 : 600;
    const hard = smooth(WALL_FORTIFY - 0.3, WALL_FORTIFY + 0.3, t.age);
    this.batches.ice.put(t.x, t.y, t.z, 1, this.color(t.team), t.hurt, up, 1 - clamp01(t.hp / full), hard, t.seed)
      .turn(this.facing(t.yaw, 0));
  }

  /** While a piece rises: cold mist at its foot, on both sides. */
  riseMist(t) {
    const beat = Math.floor(this.clock * 9);
    if (t.beat === beat) return;
    t.beat = beat;
    const a = (hash(beat * 1.7 + t.seed * 31) - 0.5) * WALL_LONG;
    const b = (beat % 2 ? 1 : -1) * WALL_THICK * 0.55;
    const [c, s] = [Math.cos(t.yaw), Math.sin(t.yaw)];
    this.motes.add(MOTE.puff, FROST, 0.8, 0.7, t.x + c * a + s * b, t.y + 0.15, t.z - s * a + c * b, s * b, 0.25, c * b);
  }

  shatter(t) {
    const high = iceHeight(t);
    const c = Math.cos(t.yaw);
    const s = Math.sin(t.yaw);
    for (let k = 0; k < 22; k++) {
      const a = (hash(k + t.seed * 9) - 0.5) * WALL_LONG;
      const b = (hash(k + 31) - 0.5) * WALL_THICK;
      const y = 0.1 + hash(k + 57) * Math.max(0, high - 0.2);
      const out = (b > 0 ? 1 : -1) * (0.8 + 2 * hash(k)); // away from the wall's middle, to both sides
      this.motes.add(MOTE.gem, FROST, 0.18 + 0.4 * hash(k + 71) ** 2, 0.9 + 0.5 * hash(k + 83), t.x + c * a + s * b, t.y + y, t.z - s * a + c * b,
        s * out + hash(k + 11) - 0.5, 0.5 + 1.6 * hash(k + 13), c * out + hash(k + 17) - 0.5, 11, t.y + 0.06);
    }
    for (let k = 0; k < 5; k++) {
      const a = (k / 4 - 0.5) * WALL_LONG;
      this.motes.add(MOTE.puff, FROST, 1.5, 0.7, t.x + c * a, t.y + (0.2 + hash(k) * 0.6) * high, t.z - s * a, 0, 0.3, 0);
    }
  }

  draw_slow_shot(t) {
    const { gems, soft } = this.batches;
    this.trail(t, FROST, 0.12, 0.7, TRAILS.frost);
    gems.put(t.x, t.y, t.z, 0.3, WHITE, 0, 0.35).turn(q1.setFromEuler(e1.set(this.clock * 5, this.clock * 7, 0)));
    soft.put(t.x, t.y, t.z, 1.0, FROST, 0.8, SPRITE.glow, 0, 0.7);
  }

  draw_slow_field(t) {
    this.field(t, this.crystals, t.radius, 1 - (1 - clamp01(t.age / 0.45)) ** 2.4, t.gone < 0 ? 0 : t.gone / END.slow_field);
    if (t.age < 0.4) this.landing(t, FROST, 0.3, 3.2, 0.8 * (1 - t.age / 0.4));
  }

  draw_fireball(t) {
    const foe = this.foe(t.team);
    const { soft } = this.batches;
    this.trail(t, foe ? FOE_FLAME : FLAME, 0.17, 0.8, TRAILS.fire);
    soft.put(t.x, t.y, t.z, 1.3, foe ? FOE_FLAME : FLAME, 0.75, SPRITE.glow, 0, 0.9);
    soft.put(t.x, t.y, t.z, 0.62, HEAT[foe], 1, SPRITE.fire, 0, 0.2, t.seed);
  }

  draw_fire_field(t) {
    const foe = this.foe(t.team);
    this.field(t, this.fires, t.radius, Math.max(0.35 * clamp01(t.age / 0.1), clamp01(t.age / HANDS_SPREAD)), t.gone < 0 ? 0 : t.gone / END.fire_field);
    if (t.age < 0.35) this.landing(t, foe ? FOE_FLAME : FLAME, 0.4, 5, 0.7 * (1 - t.age / 0.35));
    this.embers(t.x, t.y, t.z, t.radius * 0.9, foe, t, 7);
  }

  /** A few embers that rise from a fire: `rate` a second. */
  embers(x, y, z, radius, foe, t, rate) {
    if (this.calm || t.gone >= 0) return;
    const beat = Math.floor(this.clock * rate);
    if (t.beat === beat) return;
    t.beat = beat;
    const a = hash(beat * 1.3 + t.seed * 77) * Math.PI * 2;
    const r = Math.sqrt(hash(beat * 2.9)) * radius;
    const ground = this.floors.spreads(x, y, z, x + Math.cos(a) * r, z + Math.sin(a) * r);
    if (ground !== ground) return; // nothing burns there
    this.motes.add(MOTE.mote, foe ? FOE_FLAME : FLAME, 0.075, 1.1, x + Math.cos(a) * r, ground + 0.4, z + Math.sin(a) * r,
      (hash(beat) - 0.5) * 0.7, 1.5 + hash(beat + 3), (hash(beat + 7) - 0.5) * 0.7);
  }

  draw_curveball(t) {
    const { soft } = this.batches;
    this.trail(t, FLAME, 0.2, 0.9, TRAILS.curve);
    const beat = this.calm ? 0 : Math.sin(this.clock * 31) * 0.06;
    soft.put(t.x, t.y, t.z, 1.7, FLAME, 0.85, SPRITE.glow, 0, 0.9);
    soft.put(t.x, t.y, t.z, 0.6, HEAT[0], 1, SPRITE.fire, 0, 0.3, t.seed);
    soft.put(t.x, t.y, t.z, 1.05 * (1 + beat), HOT, 1, SPRITE.star, this.clock * 1.6, 0.8);
  }

  /** state 1: where a shock bolt burst; 0: where a curveball did. */
  draw_flashed(t) {
    const { soft, shells } = this.batches;
    const k = clamp01(1 - (t.gone < 0 ? t.left : -t.gone) / 0.35); // 0 at the burst, 1 a third of a second later
    const rest = t.gone < 0 ? 1 : 1 - t.gone / END.flashed;
    if (t.state === 1) {
      const out = 1 - (1 - k) ** 3;
      shells.put(t.x, t.y, t.z, 0.5 + 3.5 * out, ELECTRIC, 0.55 * (1 - k * k) * rest, 3, 0.16, 0, t.seed);
      soft.put(t.x, t.y, t.z, 7 - 2 * k, ELECTRIC, (1 - k * k) * rest, SPRITE.glow, 0, 0.55);
      if (t.gone < 0) this.sparks(t, this.calm ? 4 : 9, 1.4 + 2.6 * out, 0.07);
      if (t.fresh && t.gone < 0) this.sprinkle(t, 12, ELECTRIC, 0.1, 9);
      return;
    }
    soft.put(t.x, t.y, t.z, 6 + 6 * k, POP, (1 - k) * rest, SPRITE.glow, 0, 0.6);
    soft.put(t.x, t.y, t.z, 2.6 + 1.5 * k, POP_CORE, (1 - k * k) * rest, SPRITE.glow, 0, 0.4);
    soft.put(t.x, t.y, t.z, 4.2 + 3.5 * k, HOT, (1 - k * k) * rest, SPRITE.star, 0.4 + 0.5 * k, 0.6);
  }

  draw_shade(t) {
    const { figures, soft, discs } = this.batches;
    const come = smooth(0, 0.9, t.age);
    const gone = t.gone < 0 ? 0 : t.gone / END.shade;
    const up = this.eye.y - t.y;
    if (up > -0.2 && up < 2.2 && Math.hypot(this.eye.x - t.x, this.eye.z - t.z) < SHADE_NEAR) {
      // The camera stands in it: Omen, who is the figure while he arrives, or whoever watches through his eyes.
      this.fogged ??= "shade";
      this.shaded = 0.75 * come * (1 - gone);
      return;
    }
    figures.put(t.x, t.y, t.z, 1, EYES, 1, come, gone, t.seed).turn(this.facing(t.yaw, 0));
    for (let k = 0; k < 6; k++) { // smoke that curls up round him
      const s = (this.clock * 0.45 + k / 6) % 1;
      const a = k * 2.4 + s * 2.2;
      const r = 0.42 + 0.16 * Math.sin(k * 3 + s * 3);
      soft.put(t.x + Math.cos(a) * r, t.y + 0.1 + s * 1.3, t.z + Math.sin(a) * r, 0.5 + 0.5 * s, SHADOW,
        0.6 * Math.sin(s * Math.PI) * come * (1 - gone), SPRITE.puff, a, 0, k);
    }
    discs.put(t.x, t.y + 0.02, t.z, 0.75, this.color(t.team), 0.9 * (1 - gone), DISC.ring);
  }

  draw_beacon(t) {
    const foe = this.foe(t.team);
    const gone = t.gone < 0 ? 0 : t.gone / END.beacon;
    const come = smooth(0, 0.3, t.age);
    const all = t.age + t.left;
    const left = clamp01(t.left / Math.max(all, 0.1));
    this.batches.discs.put(t.x, t.y, t.z, BEACON_RADIUS * come, this.color(t.team), foe, DISC.beacon, left, gone, t.seed);
    this.field(t, this.markers, BEACON_RADIUS, 1.1 * come, gone);
    this.embers(t.x, t.y, t.z, 0.7, foe, t, 5);
  }

  draw_blast(t) {
    const k = clamp01(t.age / 0.6) + (t.gone < 0 ? 0 : t.gone); // full at once, then thinning
    const mine = this.eye.distanceToSquared(v1.set(t.x, t.y, t.z)) < 0.3; // through his own eyes: he shall see whom it meets
    const width = k < 0.12 ? 0.7 + 0.3 * (k / 0.12) : 1 - 0.55 * smooth(0.25, 1, k);
    const strength = (1 - smooth(0.3, 1, k)) * (mine ? 0.7 : 0.95);
    this.batches.beams.put(t.x, t.y, t.z, FURY_RADIUS * width, ELECTRIC, strength, 1, k, FURY_LONG, t.seed).turn(this.facing(t.yaw, t.pitch));
  }

  drawBlaze(b) {
    const u = b.mesh.material.uniforms;
    const c = this.color(b.team);
    u.age.value = b.age;
    u.gone.value = b.gone < 0 ? 0 : clamp01(b.gone / 0.5);
    u.foe.value = this.foe(b.team);
    u.team.value.set(c[0], c[1], c[2]);
    b.mesh.visible = b.n > 1;
    if (b.gone < 0 && this.withinFire(b)) this.fogged = "flame";
  }

  /** Whether the camera is in the middle of a wall of flame, between its two sides: there one sees fire and nothing else. */
  withinFire(b) {
    const { x, y, z } = this.eye;
    const p = b.points;
    for (let k = 0; k + 1 < b.n; k++) {
      const o = k * 3;
      const dx = p[o + 3] - p[o];
      const dz = p[o + 5] - p[o + 2];
      const t = clamp01(((x - p[o]) * dx + (z - p[o + 2]) * dz) / (dx * dx + dz * dz || 1));
      const up = y - mixed(p[o + 1], p[o + 4], t);
      if (up > -0.5 && up < Math.min(b.highs[k], b.highs[k + 1]) * 0.8 && Math.hypot(x - p[o] - t * dx, z - p[o + 2] - t * dz) < 0.34) return true;
    }
    return false;
  }

  // ---- On the players ----

  drawPlayers(frame, agents, dt, viewerSlot, look) {
    const rows = agents.players ?? [];
    const { discs, soft, pillars } = this.batches;
    for (let i = 0; i < rows.length; i++) {
      const p = frame.players?.[i];
      const row = rows[i];
      if (!p || !row) continue;
      const [x, y, z] = p.pos;
      const bits = row[BITS];
      const eye = y + mixed(this.eyes[0], this.eyes[1], p.crouch ?? 0);
      const own = i === viewerSlot || Math.hypot(this.eye.x - x, this.eye.y - eye, this.eye.z - z) < 0.45; // seen from his own eyes
      this.dash(i, p, Boolean(bits & DASHING) && p.alive !== false, own, dt);
      if (row[HEAL] > 0 && p.alive !== false) {
        this.onPlayers.push({ type: "heal", slot: i, pos: p.pos });
        discs.put(x, y + 0.03, z, 0.8, LIFE, 0.8, DISC.life, 1.4);
        if (!own) {
          soft.put(x, y + 0.95, z, 3.4, LIFE, 1, SPRITE.glow, 0, 0.35, 1.2);
        }
        for (let k = 0; k < 9; k++) { // motes that rise round him, farther out when it is his own eyes that see them
          const s = (this.clock * 0.6 + k / 9) % 1;
          const a = k * 2.4 + s * 1.5;
          const r = own ? 1.3 : 0.5;
          soft.put(x + Math.cos(a) * r, y + 0.1 + s * 1.8, z + Math.sin(a) * r, own ? 0.09 : 0.13, LIFE, Math.sin(s * Math.PI), SPRITE.glow, 0, 0.7);
        }
      }
      if (bits & RAISED) {
        this.onPlayers.push({ type: "raise", slot: i, pos: p.pos });
        discs.put(x, y + 0.03, z, 1.3, RISE, 1, DISC.life, 1.4);
        pillars.put(x, y, z, 0.95, RISE, 1, 2, 0, 5, i * 0.31).turn(q1.setFromAxisAngle(v1.set(1, 0, 0), Math.PI / 2));
        soft.put(x, y + 0.5, z, 3.4, RISE, 0.4, SPRITE.glow, 0, 0.6);
        for (let k = 0; k < 9; k++) {
          const s = (this.clock * 0.8 + k / 9) % 1;
          soft.put(x + Math.cos(k * 2.4) * 0.7, y + 0.1 + s * 2.4, z + Math.sin(k * 2.4) * 0.7, 0.15, RISE, Math.sin(s * Math.PI), SPRITE.glow, 0, 0.7);
        }
      }
      if (bits & SAFE) { // Phoenix, just back at his marker: a skin of heat, nothing can hurt him
        this.onPlayers.push({ type: "safe", slot: i, pos: p.pos });
        const foe = this.foe(this.teamOf[i] ?? 0);
        if (!own) soft.put(x, y + 0.95, z, 3.4, foe ? FOE_FLAME : FLAME, 1, SPRITE.glow, 0, 0.35, 1.2);
        discs.put(x, y + 0.03, z, 0.9, foe ? FOE_FLAME : FLAME, 0.7, DISC.life, 1.4);
      }
      if (bits & WINDING) this.windup(i, p, x, eye, z, own, look, dt);
      else this.winds[i] = 0;
    }
  }

  /** Hunter's Fury drawing up: a thread of light along the look, thickening, through walls. */
  windup(i, p, x, eye, z, own, look, dt) {
    const { beams, soft } = this.batches;
    this.winds[i] = Math.min(FURY_WINDUP, (this.winds[i] ?? 0) + dt);
    const k = this.winds[i] / FURY_WINDUP;
    if (own && look) q2.copy(look);
    else q2.setFromEuler(e1.set(p.pitch, p.yaw, 0));
    // From his own eyes a line along the look would be a dot: it starts at the bow, below the eye, and ends where he aims.
    v1.set(own ? 0.16 : 0, own ? -0.3 : -0.15, -0.5).applyQuaternion(q2);
    v2.set(0, 0, -FURY_LONG).applyQuaternion(q2).sub(v1).normalize();
    q1.setFromUnitVectors(v3.set(0, 0, -1), v2);
    this.onPlayers.push({ type: "windup", slot: i, pos: p.pos });
    beams.put(x + v1.x, eye + v1.y, z + v1.z, 0.035 + 0.13 * k * k, ELECTRIC, 0.35 + 0.65 * k, 0, k, FURY_LONG, i * 0.17).turn(q1);
    soft.put(x + v1.x, eye + v1.y, z + v1.z, own ? 0.22 : 0.5 + 0.9 * k, ELECTRIC, own ? 0.5 : 0.4 + 0.5 * k, SPRITE.glow, 0, 0.85);
  }

  /** Jett's dash: streaks of wind behind her (through her own eyes: past them). */
  dash(i, p, on, own, dt) {
    const s = this.streaks[i];
    if (!on) {
      if (s) {
        for (const r of s) if (r) r.held = false;
        this.streaks[i] = null;
      }
      return;
    }
    this.onPlayers.push({ type: "dash", slot: i, pos: p.pos });
    let list = s;
    if (!list) list = this.streaks[i] = STREAKS.map((k) => this.ribbons.take(WIND, k[2], k[3], DASH_TRAIL));
    const speed = Math.hypot(p.vel?.[0] ?? 0, p.vel?.[2] ?? 0) || 1;
    const [dx, dz] = [(p.vel?.[0] ?? 0) / speed, (p.vel?.[2] ?? 0) / speed];
    const wide = own ? 2.6 : 1;
    const ahead = own ? 2.2 : 0.1;
    for (let k = own ? 1 : 0; k < list.length; k++) { // the broad one would fill her own eyes
      const [side, up] = STREAKS[k];
      if (list[k]) this.ribbons.follow(list[k], p.pos[0] - dz * side * wide + dx * ahead, p.pos[1] + up, p.pos[2] + dx * side * wide + dz * ahead);
    }
    const beat = Math.floor(this.clock * 30);
    if (own || beat === this.puffed) return;
    this.puffed = beat; // small clouds torn off behind her
    this.motes.add(MOTE.puff, WIND, 0.55 + 0.3 * hash(beat), 0.5,
      p.pos[0] - dx * 0.3, p.pos[1] + 0.3 + 1.1 * hash(beat + 5), p.pos[2] - dz * 0.3, dx * 2, 0.2, dz * 2);
  }

  // ---- Where the held ability would go ----

  drawAim(rows, players) {
    const { discs, ghosts, ghostFigure } = this.batches;
    for (const [slot, key, , taken, x, y, z, looks] of rows) {
      const color = taken ? PALE : REFUSED;
      if (key !== 0) continue;
      if (players[slot]?.[AGENT] !== SAGE) {
        this.aims.push({ type: "aim_step", slot, ok: Boolean(taken), pos: [x, y, z] });
        discs.put(x, y + 0.03, z, 0.62, color, 0.95, DISC.ring);
        discs.put(x, y + 0.02, z, 0.62, color, 0.5, DISC.glow);
        ghostFigure.put(x, y, z, 1, color, 1, 0).turn(this.facing(looks, 0));
        continue;
      }
      const yaw = looks + this.aimTurn * 0.5 * Math.PI; // as far as the page has turned it
      const parts = icePlan(this.map, [x, y, z], yaw), ok = parts.length > 0; // the server judges the wall as it lies unturned, the page as it lies
      this.aims.push({ type: "aim_wall", slot, ok, pos: [x, y, z], yaw, parts: parts.length });
      for (const [px, py, pz] of ok ? parts : [[x, y, z]]) ghosts.put(px, py, pz, 1, ok ? PALE : REFUSED, 0.8, 1).turn(this.facing(yaw, 0)); // only those that would stand, where they would
    }
  }
}

// A dash's streaks: metres to the side and up from the feet, width, strength.
const STREAKS = [
  [0, 0.95, 0.42, 0.42], [0.3, 1.4, 0.055, 0.95], [-0.32, 1.22, 0.06, 0.95], [0.26, 0.62, 0.05, 0.9], [-0.22, 0.38, 0.05, 0.9], [0.05, 1.62, 0.04, 0.9],
];
