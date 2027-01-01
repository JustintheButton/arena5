// Springs and keyframe tracks for everything that moves in the hands. Pure: no DOM, no three.js.
//
// A spring starts from where a thing is now, with the speed it has now, so a movement that is cut short by another
// (a switch in the middle of a reload) bends into the new one instead of jumping. A step is exact for its time, so a slow
// frame changes nothing about where a spring ends up.

const TAU = Math.PI * 2;

export class Spring {
  constructor(x = 0) {
    this.x = x;
    this.v = 0;
  }

  /**
   * Moves toward `target` for `dt` seconds. response: seconds a swing would take undamped (lower is quicker); damping:
   * 1 arrives without overshoot, less swings past.
   */
  step(target, response, damping, dt) {
    if (!(dt > 0)) return this.x;
    const w = TAU / response;
    const a = this.x - target;
    if (damping >= 1) {
      const b = this.v + w * a;
      const e = Math.exp(-w * dt);
      this.x = target + (a + b * dt) * e;
      this.v = (b - w * (a + b * dt)) * e;
    } else {
      const d = damping * w;
      const wd = w * Math.sqrt(1 - damping * damping);
      const b = (this.v + d * a) / wd;
      const e = Math.exp(-d * dt);
      const c = Math.cos(wd * dt);
      const s = Math.sin(wd * dt);
      this.x = target + e * (a * c + b * s);
      this.v = e * ((b * wd - d * a) * c - (a * wd + d * b) * s);
    }
    return this.x;
  }

  /** Puts it at x, at rest. */
  set(x) {
    this.x = x;
    this.v = 0;
  }

  /** A push: speed added at once. */
  kick(v) {
    this.v += v;
  }
}

/** Several springs stepped together: `x` is the array of their values, refreshed by step(). */
export class Springs {
  constructor(count) {
    this.list = Array.from({ length: count }, () => new Spring());
    this.x = new Float64Array(count);
  }

  step(targets, response, damping, dt) {
    for (let i = 0; i < this.list.length; i++) this.x[i] = this.list[i].step(targets[i], response, damping, dt);
    return this.x;
  }

  set(values) {
    for (let i = 0; i < this.list.length; i++) {
      this.list[i].set(values[i]);
      this.x[i] = values[i];
    }
  }
}

/** 0 to 1 with an even start and end. */
export function smooth(k) {
  const t = k < 0 ? 0 : k > 1 ? 1 : k;
  return t * t * (3 - 2 * t);
}

/**
 * The values of a track at time t, written to `out`: rows are [time, value, value, ...] in time order, each pair joined
 * by an even curve; before the first row and after the last it stands still.
 */
export function sampleTrack(rows, t, out) {
  const n = rows.length;
  let i = 0;
  while (i < n - 1 && rows[i + 1][0] <= t) i++;
  const a = rows[i];
  const b = rows[Math.min(n - 1, i + 1)];
  const k = b[0] > a[0] ? smooth((t - a[0]) / (b[0] - a[0])) : 0;
  for (let j = 0; j < out.length; j++) out[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * k;
  return out;
}

/** The slope of a track through row i, in its value j: nothing where the value turns round or the track ends. */
function slopeAt(rows, i, j) {
  if (i <= 0 || i >= rows.length - 1) return 0;
  const a = rows[i - 1], b = rows[i], c = rows[i + 1];
  const h0 = b[0] - a[0], h1 = c[0] - b[0];
  if (!(h0 > 0) || !(h1 > 0)) return 0;
  const d0 = (b[j] - a[j]) / h0, d1 = (c[j] - b[j]) / h1;
  if (d0 * d1 <= 0) return 0;
  const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
  return (w0 + w1) / (w0 / d0 + w1 / d1);
}

/**
 * As sampleTrack, but the movement runs on through a row instead of stopping at it: it rests only where a value turns
 * round, and never goes past what the rows say.
 */
export function flowTrack(rows, t, out) {
  const n = rows.length;
  let i = 0;
  while (i < n - 1 && rows[i + 1][0] <= t) i++;
  const a = rows[i];
  const b = rows[Math.min(n - 1, i + 1)];
  const h = b[0] - a[0];
  const u = h > 0 ? Math.max(0, (t - a[0]) / h) : 0;
  const u2 = u * u, u3 = u2 * u;
  for (let j = 0; j < out.length; j++) {
    const p = a[j + 1], q = b[j + 1];
    out[j] = u === 0 || p === q ? p : (2 * u3 - 3 * u2 + 1) * p + (u3 - 2 * u2 + u) * h * slopeAt(rows, i, j + 1) + (3 * u2 - 2 * u3) * q + (u3 - u2) * h * slopeAt(rows, i + 1, j + 1);
  }
  return out;
}
