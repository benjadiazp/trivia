// The light of the land (row 48, webgpu/gi.ts): works out, off the main
// thread, how much of the sky each point of the ground sees and the light
// that reaches it from the sky and from the land round it.
//
// Two windows of heights round the camera, sampled from the ground as drawn
// (relief included) by gi.ts: "near" (256² at 25 m, 6.4 km) and "far"
// (256² at 200 m, 51 km). For each sample, in 16 directions, the march
// finds the highest angle the land rises to (the horizon): near samples
// march over the near heights, then on over the far ones out to 15 km, so
// a gorge is seen at 25 m and a range of hills 10 km off still counts.
//
// - Sky visibility (once per window, whatever the hour): the share of the
//   sky's light a flat patch there gets, each direction's slice of the sky
//   above its horizon weighted by the cosine (cos² of the horizon angle),
//   and the bent normal (the mean open direction). RGBA8.
// - Irradiance probes (every 4th sample, 64² a window; again when the hour,
//   the weather or the window changes): spherical harmonics of the first
//   two bands (4 coefficients a colour) of the light arriving there: the
//   sky above the horizon, and below it the land the march hit, lit by the
//   sun (unless the land's own horizon toward the sun hides it) and by the
//   sky it sees. Calibrated to the scene's hemisphere light: open flat
//   ground gets exactly what the hemisphere gives it at every hour, so the
//   probes only move the light round by the shape of the land (less in a
//   gorge, warm light off a sunlit slope, none off a slope in shadow).
//   Stored as irradiance ready to read, E(n) = A + B·n, half floats.
//
// The worker's program is `giWorkerProgram`, started from a Blob (gi.ts):
// the bundler's own workers ran the wrong worker's code here (towns.ts
// says why), so it imports nothing and is written as one function.

export type GiAsk =
  | { type: "field"; level: 0 | 1; seq: number; x0: number; z0: number; step: number; n: number; heights: Float32Array }
  | { type: "light"; seq: number; light: GiLight };
/** The light of the moment, from sky.ts (linear colours, as the lights carry them). */
export type GiLight = {
  /** The hemisphere light: sky and ground colour times its intensity. */
  hemiSky: [number, number, number];
  hemiGround: [number, number, number];
  /** The key light (sun, or moon at night): direction toward it, colour times intensity. */
  sunDir: [number, number, number];
  sunE: [number, number, number];
  /** The sky's radiance shape, AZ×EL (upper hemisphere, rows of elevation), RGB. */
  shape: Float32Array;
};
export type GiAnswer =
  | { type: "vis"; level: 0 | 1; seq: number; x0: number; z0: number; step: number; n: number; vis: Uint8Array; ms: number }
  | { type: "probes"; seq: number; levels: { level: 0 | 1; x0: number; z0: number; step: number; m: number; data: Uint16Array }[]; ms: number };

type Level = {
  x0: number;
  z0: number;
  step: number;
  n: number;
  h: Float32Array;
  /** Tangent of the horizon angle, per sample and direction. */
  hor: Float32Array;
  /** Where each probe's march found its horizon: sample index there (+ level × 2^24), per direction. */
  hit: Int32Array;
  vis: Float32Array;
  seq: number;
};

/** The worker: everything it needs is inside (it runs from its own source text). */
export function giWorkerProgram() {
  /** Directions round each sample. */
  const D = 16;
  /** Elevation samples of the sphere per direction, for the probes (uniform in sin). */
  const J = 12;
  /** Probes every P samples. */
  const GI_PROBE_EVERY = 4;
  /** The sky shape's table (gi.ts fills it): azimuths and elevations of the upper hemisphere. */
  const GI_SKY_AZ = 16;
  const GI_SKY_EL = 6;


  const levels: (Level | null)[] = [null, null];
  let lastLight: GiLight | null = null;

  const scope = self as unknown as { onmessage: ((e: MessageEvent<GiAsk>) => void) | null; postMessage(m: GiAnswer, transfer?: Transferable[]): void };

  const dirX = new Float32Array(D);
  const dirZ = new Float32Array(D);
  for (let d = 0; d < D; d++) {
    const a = ((d + 0.5) / D) * Math.PI * 2;
    dirX[d] = Math.cos(a);
    dirZ[d] = Math.sin(a);
  }

  /** Height at world x, z in a level (bilinear), NaN outside it. */
  function heightIn(L: Level, x: number, z: number) {
    const fx = (x - L.x0) / L.step - 0.5;
    const fz = (z - L.z0) / L.step - 0.5;
    const n = L.n;
    if (fx < 0 || fz < 0 || fx > n - 1 || fz > n - 1) return NaN;
    const i = Math.min(n - 2, Math.floor(fx));
    const j = Math.min(n - 2, Math.floor(fz));
    const u = fx - i;
    const v = fz - j;
    const o = j * n + i;
    const h = L.h;
    return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + n] * (1 - u) + h[o + n + 1] * u) * v;
  }

  /** The nearest sample of a level to x, z (index), -1 outside. */
  function sampleIn(L: Level, x: number, z: number) {
    const i = Math.floor((x - L.x0) / L.step);
    const j = Math.floor((z - L.z0) / L.step);
    if (i < 0 || j < 0 || i >= L.n || j >= L.n) return -1;
    return j * L.n + i;
  }

  function horizons(L: Level, coarse: Level | null) {
    const { n, step, h } = L;
    const hor = L.hor;
    const vis = L.vis;
    const m = n / GI_PROBE_EVERY;
    // Rays end at 15 km (near, over the far heights past its own) or 20 km (far).
    const reach = coarse ? 1.5 : 2;
    const grow = coarse ? 0.12 : 0.15;
    // Lifted a little: bilinear heights on a slope would shade the slope itself.
    const lift = step * 0.05;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const s = j * n + i;
        const x = L.x0 + (i + 0.5) * step;
        const z = L.z0 + (j + 0.5) * step;
        const h0 = h[s] + lift;
        const probe = i % GI_PROBE_EVERY === 2 && j % GI_PROBE_EVERY === 2;
        let v = 0;
        for (let d = 0; d < D; d++) {
          let best = -1e9;
          let bestT = step;
          let t = step * 0.75;
          while (t < reach) {
            const px = x + dirX[d] * t;
            const pz = z + dirZ[d] * t;
            let hh = heightIn(L, px, pz);
            if (hh !== hh && coarse) hh = heightIn(coarse, px, pz);
            if (hh !== hh) break;
            const slope = (hh - h0) / t;
            if (slope > best) {
              best = slope;
              bestT = t;
            }
            t += Math.max(step * 0.75, t * grow);
          }
          if (best === -1e9) best = 0;
          hor[s * D + d] = best;
          // cos² of the horizon angle (open below the horizontal counts as open).
          v += best > 0 ? 1 / (1 + best * best) : 1;
          if (probe) {
            const px = x + dirX[d] * bestT;
            const pz = z + dirZ[d] * bestT;
            let k = sampleIn(L, px, pz);
            if (k < 0 && coarse) {
              const kc = sampleIn(coarse, px, pz);
              k = kc < 0 ? -1 : kc + (1 << 24);
            }
            L.hit[((j >> 2) * m + (i >> 2)) * D + d] = k;
          }
        }
        vis[s] = v / D;
      }
  }

  function encodeVis(L: Level) {
    const { n } = L;
    const out = new Uint8Array(n * n * 4);
    for (let s = 0; s < n * n; s++) {
      let bx = 0;
      let by = 0;
      let bz = 0;
      for (let d = 0; d < D; d++) {
        const t = Math.max(0, L.hor[s * D + d]);
        const hc = Math.atan(t);
        const em = (hc + Math.PI / 2) / 2;
        const w = 1 / (1 + t * t);
        bx += w * Math.cos(em) * dirX[d];
        bz += w * Math.cos(em) * dirZ[d];
        by += w * Math.sin(em);
      }
      const len = Math.hypot(bx, by, bz) || 1;
      out[s * 4] = Math.round(Math.min(1, L.vis[s]) * 255);
      out[s * 4 + 1] = Math.round((bx / len / 2 + 0.5) * 255);
      out[s * 4 + 2] = Math.round((bz / len / 2 + 0.5) * 255);
      out[s * 4 + 3] = 255;
    }
    return out;
  }

  // --- Probes ---------------------------------------------------------------------------

  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  function toHalf(v: number) {
    f32[0] = v;
    const x = u32[0];
    const sign = (x >> 16) & 0x8000;
    let e = ((x >> 23) & 0xff) - 112;
    let mant = x & 0x7fffff;
    if (e <= 0) {
      if (e < -10) return sign;
      mant = (mant | 0x800000) >> (1 - e);
      return sign | (mant >> 13);
    }
    if (e >= 31) return sign | 0x7c00;
    return sign | (e << 10) | (mant >> 13);
    // (rounding toward zero: well within what the light needs)
  }

  /** The surface normal of a level at sample s (central differences). */
  function normalAt(L: Level, s: number, out: Float32Array) {
    const n = L.n;
    const i = s % n;
    const j = (s - i) / n;
    const hx = (L.h[j * n + Math.min(n - 1, i + 1)] - L.h[j * n + Math.max(0, i - 1)]) / (2 * L.step);
    const hz = (L.h[Math.min(n - 1, j + 1) * n + i] - L.h[Math.max(0, j - 1) * n + i]) / (2 * L.step);
    const len = Math.hypot(hx, 1, hz);
    out[0] = -hx / len;
    out[1] = 1 / len;
    out[2] = -hz / len;
  }

  /** The horizon's tangent at sample s toward an azimuth (interpolated between the directions). */
  function horizonToward(L: Level, s: number, az: number) {
    let f = (az / (Math.PI * 2)) * D - 0.5;
    f = ((f % D) + D) % D;
    const a = Math.floor(f);
    const b = (a + 1) % D;
    const t = f - a;
    return L.hor[s * D + a] * (1 - t) + L.hor[s * D + b] * t;
  }

  function probes(L: Level, level: 0 | 1, light: GiLight) {
    const m = L.n / GI_PROBE_EVERY;
    const data = new Uint16Array(m * m * 4 * 4);
    const layer = m * m * 4;
    const [sx, sy, sz] = light.sunDir;
    const sunAz = Math.atan2(sz, sx);
    const sunTan = sy / Math.max(1e-4, Math.hypot(sx, sz));
    const hs = light.hemiSky;
    const hg = light.hemiGround;
    const se = light.sunE;
    // Open flat ground's light, per channel: what a surface's light is measured against.
    const flat = [0, 1, 2].map((c) => se[c] * Math.max(0, sy) + hs[c]);
    const nrm = new Float32Array(3);
    // The sky's shape, normalised so that open flat ground gets hemiSky from it.
    const shape = light.shape;
    let norm = 0;
    for (let e = 0; e < GI_SKY_EL; e++) {
      const sinE = (e + 0.5) / GI_SKY_EL;
      for (let a = 0; a < GI_SKY_AZ; a++) {
        const o = (e * GI_SKY_AZ + a) * 3;
        norm += ((shape[o] + shape[o + 1] + shape[o + 2]) / 3) * sinE;
      }
    }
    norm = norm / (GI_SKY_AZ * GI_SKY_EL) * 2 || 1;
    const skyL = (az: number, sinE: number, out: number[]) => {
      const e = Math.min(GI_SKY_EL - 1, Math.max(0, Math.floor(Math.max(0, sinE) * GI_SKY_EL)));
      let f = (az / (Math.PI * 2)) * GI_SKY_AZ;
      f = ((f % GI_SKY_AZ) + GI_SKY_AZ) % GI_SKY_AZ;
      const a = Math.floor(f) % GI_SKY_AZ;
      const o = (e * GI_SKY_AZ + a) * 3;
      for (let c = 0; c < 3; c++) out[c] = (hs[c] / Math.PI) * (shape[o + c] / norm);
    };
    // A surface's light leaving toward the probe: the hemisphere's ground colour
    // scaled by how much more (or less) light falls on it than on open flat ground.
    const surfaceL = (L2: Level, s: number, out: number[]) => {
      normalAt(L2, s, nrm);
      const ndl = nrm[0] * sx + nrm[1] * sy + nrm[2] * sz;
      // Hidden from the sun by its own horizon (soft over a few degrees).
      const lit = ndl > 0 ? Math.min(1, Math.max(0, (sunTan - horizonToward(L2, s, sunAz)) * 12 + 0.5)) : 0;
      const v = L2.vis[s];
      for (let c = 0; c < 3; c++) {
        const e = se[c] * Math.max(0, ndl) * lit + hs[c] * (0.5 + 0.5 * nrm[1]) * v;
        out[c] = (hg[c] / Math.PI) * (e / Math.max(1e-5, flat[c]));
      }
    };
    const Y0 = 0.282095;
    const Y1 = 0.488603;
    const dw = (4 * Math.PI) / (D * J);
    const L_ = [0, 0, 0];
    const c = new Float64Array(12);
    for (let pj = 0; pj < m; pj++)
      for (let pi = 0; pi < m; pi++) {
        const i = pi * GI_PROBE_EVERY + 2;
        const j = pj * GI_PROBE_EVERY + 2;
        const s = j * L.n + i;
        c.fill(0);
        for (let d = 0; d < D; d++) {
          const tanH = L.hor[s * D + d];
          const az = ((d + 0.5) / D) * Math.PI * 2;
          const k = L.hit[(pj * m + pi) * D + d];
          for (let q = 0; q < J; q++) {
            const sinE = -1 + (2 * q + 1) / J;
            const cosE = Math.sqrt(1 - sinE * sinE);
            const tanE = sinE / Math.max(1e-4, cosE);
            if (tanE > tanH) skyL(az, sinE, L_);
            else if (sinE < -0.7 || k < 0) surfaceL(L, s, L_);
            else if (k >= 1 << 24) surfaceL(levels[1]!, k - (1 << 24), L_);
            else surfaceL(L, k, L_);
            const x = cosE * dirX[d];
            const y = sinE;
            const z = cosE * dirZ[d];
            for (let ch = 0; ch < 3; ch++) {
              const r = L_[ch] * dw;
              c[ch] += r * Y0;
              c[3 + ch] += r * Y1 * x;
              c[6 + ch] += r * Y1 * y;
              c[9 + ch] += r * Y1 * z;
            }
          }
        }
        // Irradiance: E(n) = A + Bx nx + By ny + Bz nz.
        const o = (pj * m + pi) * 4;
        const kA = Math.PI * Y0;
        const kB = ((2 * Math.PI) / 3) * Y1;
        for (let ch = 0; ch < 3; ch++) {
          data[o + ch] = toHalf(c[ch] * kA);
          data[layer + o + ch] = toHalf(c[3 + ch] * kB);
          data[2 * layer + o + ch] = toHalf(c[6 + ch] * kB);
          data[3 * layer + o + ch] = toHalf(c[9 + ch] * kB);
        }
        // The probe's own sky visibility (for the finer field's share, gi.ts).
        data[o + 3] = toHalf(L.vis[s]);
      }
    return { level, x0: L.x0 + 0.5 * L.step, z0: L.z0 + 0.5 * L.step, step: L.step * GI_PROBE_EVERY, m, data };
  }

  function lightAll(seq: number) {
    if (!lastLight) return;
    const t0 = performance.now();
    const out: ReturnType<typeof probes>[] = [];
    for (const level of [1, 0] as const) {
      const L = levels[level];
      if (L) out.push(probes(L, level, lastLight));
    }
    if (!out.length) return;
    scope.postMessage({ type: "probes", seq, levels: out, ms: performance.now() - t0 }, out.map((o) => o.data.buffer));
  }

  scope.onmessage = (e) => {
    const ask = e.data;
    if (ask.type === "light") {
      lastLight = ask.light;
      lightAll(ask.seq);
      return;
    }
    const t0 = performance.now();
    const { n } = ask;
    const m = n / GI_PROBE_EVERY;
    const L: Level = { x0: ask.x0, z0: ask.z0, step: ask.step, n, h: ask.heights, hor: new Float32Array(n * n * D), hit: new Int32Array(m * m * D), vis: new Float32Array(n * n), seq: ask.seq };
    // The near window marches on over the far heights.
    horizons(L, ask.level === 0 ? levels[1] : null);
    levels[ask.level] = L;
    const vis = encodeVis(L);
    scope.postMessage({ type: "vis", level: ask.level, seq: ask.seq, x0: L.x0, z0: L.z0, step: L.step, n, vis, ms: performance.now() - t0 }, [vis.buffer]);
    // A far window that moved leaves the near one's hits pointing at old samples: the near is asked again by gi.ts.
    lightAll(ask.seq);
  };
}
