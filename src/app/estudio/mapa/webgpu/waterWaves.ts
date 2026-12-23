// The waves of the WebGPU water (webgpu/water.ts), in metres.
//
// Two ways to make them, behind one interface:
// - FFT (the default): an ocean spectrum (JONSWAP, from the wind's speed,
//   direction and fetch) turned into a patch of waves by an inverse FFT in
//   compute shaders every frame (Tessendorf, "Simulating Ocean Water"),
//   in three patches of different sizes ("cascades") so no repetition shows
//   and both the long swell and the ripples are there. Each gives the
//   displacement (with the sideways "choppy" motion that sharpens the
//   crests), the slopes, and foam where the surface folds over (whitecaps,
//   from the Jacobian of the displacement, kept a while to fade).
// - Gerstner: a dozen travelling waves summed in the shaders, where
//   compute isn't there (`?olas=gerstner` to see it).
//
// Positions handed in are metres from the water mesh's origin; each patch's
// own offset of that origin is worked out on the CPU (in doubles), so the
// waves stay sharp anywhere on the map, even at Malta, some 1900 km out.
import * as THREE from "three/webgpu";
import { Fn, If, Loop, clamp, cos, dot, exp, float, instanceIndex, max, pow, select, sin, smoothstep, sqrt, storage, texture, textureStore, uint, uniform, uniformArray, uvec2, vec2, vec3, vec4 } from "three/tsl";
import { jonswap, type SeaWeather } from "../water";

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

const G = 9.81;

/** What the water's shaders ask of the waves. */
export type WaveField = {
  kind: "fft" | "gerstner";
  /** Vertex stage: displacement (x, y, z) in metres at `p` (metres from the mesh origin); `far`: metres to the camera. */
  displacement: (p: N, far: N) => N;
  /** Vertex stage: the displacement close in (all of it) and how much it breaks there (0-1), at `p`: for the spray (webgpu/spray.ts). */
  crest: (p: N) => N;
  /**
   * Fragment stage: the slopes (dh/dx, dh/dz), whitecap foam (0–1) and the
   * slope variance of the waves too small to show at this distance (for the
   * roughness of the reflections). `px`: metres a pixel covers.
   */
  surface: (p: N, px: N) => { slope: N; foam: N; variance: N };
  /** The significant wave height now, metres (for the spray and the crests' glow). */
  height: N;
  /** Once a frame: the wind, the clock, the mesh origin (metres, doubles). */
  update: (weather: SeaWeather, seconds: number, originX: number, originZ: number) => void;
  /**
   * The height of the drawn water over its level (metres) at a world x/z
   * (metres) at `seconds`, worked out on the CPU: for what floats on it. The
   * waves too short to lift a boat are left out.
   */
  heightAt: (x: number, z: number, seconds: number) => number;
  dispose: () => void;
};

// --- Gerstner: the fallback ------------------------------------------------------

const GERSTNER = 12;

export function gerstnerWaves(): WaveField {
  // Per wave: direction (x, z), wavenumber, amplitude; then phase now, steepness.
  const a = Array.from({ length: GERSTNER }, () => new THREE.Vector4());
  const b = Array.from({ length: GERSTNER }, () => new THREE.Vector4());
  const wa: N = uniformArray(a, "vec4");
  const wb: N = uniformArray(b, "vec4");
  const hs: N = uniform(0);
  // Spread of the waves around the wind, and their sizes around the peak.
  const spread = Array.from({ length: GERSTNER }, (_, i) => ((i * 0.618034) % 1) * 2 - 1);
  const sizes = Array.from({ length: GERSTNER }, (_, i) => 1.6 * Math.pow(0.68, i));
  const at = [0, 0];
  const displacement = (p: N, far: N): N =>
      Fn(() => {
        const d: N = vec3(0).toVar();
        Loop(GERSTNER, ({ i }: { i: N }) => {
          const A: N = wa.element(i);
          const B: N = wb.element(i);
          // Long waves move vertices from afar, short ones only close in.
          const k = A.z;
          const fade: N = float(1).sub(smoothstep(float(25).div(k), float(90).div(k), far));
          const th: N = dot(A.xy, p).mul(k).add(B.x);
          const amp: N = A.w.mul(fade);
          d.addAssign((vec3 as N)(A.x.mul(cos(th)).mul(amp).mul(B.y), sin(th).mul(amp), A.y.mul(cos(th)).mul(amp).mul(B.y)));
        });
        return d;
      })();
  return {
    kind: "gerstner",
    height: hs,
    displacement,
    crest: (p) => {
      const d: N = displacement(p, float(0));
      return vec4(d, clamp(d.y.div(max(hs, 0.1)).mul(2), 0, 1));
    },
    surface: (p, px) => {
      const out: N = Fn(() => {
        const s: N = vec2(0).toVar();
        const j: N = vec3(0).toVar();
        const v: N = float(0).toVar();
        Loop(GERSTNER, ({ i }: { i: N }) => {
          const A: N = wa.element(i);
          const B: N = wb.element(i);
          const k = A.z;
          const len = float(6.2832).div(k);
          // Waves under a few pixels long average out: their slope goes to the roughness.
          const fade = float(1).sub(smoothstep(len.mul(0.12), len.mul(0.4), px));
          const th = dot(A.xy, p).mul(k).add(B.x);
          const ak = A.w.mul(k);
          s.addAssign(A.xy.mul(cos(th)).mul(ak).mul(fade));
          // dDx/dx, dDz/dz: negative where the crests bunch up.
          j.addAssign(vec3(A.x.mul(A.x), A.y.mul(A.y), A.x.mul(A.y)).mul(sin(th).negate()).mul(ak).mul(B.y).mul(fade));
          v.addAssign(ak.mul(ak).mul(0.5).mul(fade.oneMinus()));
        });
        const jac = j.x.add(1).mul(j.y.add(1)).sub(j.z.mul(j.z));
        return vec4(s, clamp(float(0.55).sub(jac).mul(2), 0, 1), v);
      })();
      return { slope: out.xy, foam: out.z, variance: out.w };
    },
    heightAt(x, z) {
      // Its waves barely move sideways: read straight under the point.
      let y = 0;
      for (let i = 0; i < GERSTNER; i++) y += a[i].w * Math.sin((a[i].x * (x - at[0]) + a[i].y * (z - at[1])) * a[i].z + b[i].x);
      return y;
    },
    update(w, seconds, ox, oz) {
      at[0] = ox;
      at[1] = oz;
      const { peak, hs: H } = jonswap(w);
      hs.value = H;
      for (let i = 0; i < GERSTNER; i++) {
        const omega = peak / Math.sqrt(sizes[i]);
        const k = (omega * omega) / G;
        const ang = w.direction + spread[i] * (0.5 + 0.3 * (i % 3)) + (i === 1 ? w.swell * 0.8 : 0);
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        // Steep enough to sharpen the crests, never so much they loop.
        const amp = (H * 0.32 * Math.pow(sizes[i], 1.1)) / Math.sqrt(GERSTNER / 4);
        const steep = Math.min(0.8 / Math.max(1e-4, amp * k * GERSTNER * 0.4), 1);
        const phase = (k * (dx * ox + dz * oz) - omega * seconds + i * 1.7) % (2 * Math.PI);
        a[i].set(dx, dz, k, amp);
        b[i].set(phase, steep, 0, 0);
      }
    },
    dispose() {},
  };
}

// --- FFT: the ocean of Tessendorf ----------------------------------------------------

/** Samples across a patch (a power of 2). */
const SIZE = 128;
const LOG = Math.log2(SIZE);
/**
 * The three patches, metres across, and the wavenumbers each holds (each
 * from where the larger one stops, so no wave is counted twice): the swell
 * and long waves, the wind waves, the ripples.
 */
const CASCADES = [500, 85, 13];
const K_CUT = [(2 * Math.PI) / 500, ((2 * Math.PI) / 85) * 6, ((2 * Math.PI) / 13) * 6, 1e9];
/** The waves' clock repeats every so often (their speeds rounded to fit), so it stays precise. */
const LOOP = 200;
const OMEGA0 = (2 * Math.PI) / LOOP;

// Gaussian numbers for the spectrum (fixed, so the sea keeps its look).
function gaussians(n: number) {
  let seed = 12345;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const u = Math.max(1e-7, rnd());
    const v = rnd();
    const r = Math.sqrt(-2 * Math.log(u));
    a[i * 2] = r * Math.cos(2 * Math.PI * v);
    a[i * 2 + 1] = r * Math.sin(2 * Math.PI * v);
  }
  return a;
}

type Spectrum = { alpha: number; peak: number; dirX: number; dirZ: number; swell: number; swellPeak: number; swellX: number; swellZ: number; spreadNorm: number; swellNorm: number };

/** The directional spectrum's settings for a weather. */
function spectrumOf(w: SeaWeather): Spectrum {
  const { alpha, peak } = jonswap(w);
  // The swell comes from farther, at an angle, longer than the wind's waves.
  const sa = w.direction + 0.6;
  const norm = (p: number) => {
    // ∫ max(cos θ, 0)^p dθ over the circle, to share each band's energy out.
    let s = 0;
    for (let i = 0; i < 360; i++) s += Math.max(0, Math.cos(((i + 0.5) / 360) * 2 * Math.PI)) ** p;
    return 1 / (s * ((2 * Math.PI) / 360));
  };
  return { alpha, peak, dirX: Math.cos(w.direction), dirZ: Math.sin(w.direction), swell: w.swell, swellPeak: peak * 0.55, swellX: Math.cos(sa), swellZ: Math.sin(sa), spreadNorm: norm(2), swellNorm: norm(24) };
}

/** S(k) Δk² on the CPU, the same as the shader's: for the slope variance and the wave height. */
function energy(s: Spectrum, kx: number, kz: number, dk: number) {
  const k = Math.hypot(kx, kz);
  if (k < 1e-6) return 0;
  const om = Math.sqrt(G * k);
  const js = (alpha: number, peak: number) => {
    const sigma = om <= peak ? 0.07 : 0.09;
    const r = Math.exp(-((om - peak) ** 2) / (2 * sigma * sigma * peak * peak));
    return ((alpha * G * G) / om ** 5) * Math.exp(-1.25 * (peak / om) ** 4) * Math.pow(3.3, r);
  };
  const c = (kx * s.dirX + kz * s.dirZ) / k;
  const cs = (kx * s.swellX + kz * s.swellZ) / k;
  const wind = js(s.alpha, s.peak) * (0.85 * s.spreadNorm * Math.max(0, c) ** 2 + 0.15 / (2 * Math.PI));
  const swell = s.swell * js(s.alpha * 0.6, s.swellPeak) * s.swellNorm * Math.max(0, cs) ** 24;
  return (((wind + swell) * G) / (2 * om * k)) * dk * dk;
}

/** Sideways motion of the waves (sharpens the crests). */
const CHOPPY = 0.9;
/** Waves shorter than this (metres) don't lift a boat: left out of heightAt. */
const LIFTS = 5;
/** Waves summed for heightAt, the strongest ones (nearly all the sea's height is in them). */
const HEAVES = 280;

/**
 * The same sea on the CPU: the FFT's own numbers (its noise, its spectrum,
 * its rounded speeds), its strongest waves summed one by one at a point.
 * Reading the GPU's texture back would come some frames late; this is the
 * height of the frame about to be drawn.
 */
function heaves(g: Float32Array) {
  const NN = SIZE * SIZE;
  let count = 0;
  // Per wave: its direction (x, z), wavenumber, speed, the two parts of its amplitude, its own phase.
  const w = new Float64Array(HEAVES * 7);
  let madeFor = "";
  let madeAt = -1;
  const make = (weather: SeaWeather) => {
    const s = spectrumOf(weather);
    const found: { e: number; kx: number; kz: number; id: number; c: number }[] = [];
    let top = 0;
    CASCADES.forEach((L, c) => {
      const dk = (2 * Math.PI) / L;
      const end = Math.min(K_CUT[c + 1], (2 * Math.PI) / LIFTS);
      const n1 = Math.min(SIZE / 2 - 1, Math.ceil(end / dk));
      for (let j = -n1; j <= n1; j++)
        for (let i = -n1; i <= n1; i++) {
          const k = Math.hypot(i, j) * dk;
          if (k < K_CUT[c] || k >= end) continue;
          const id = c * NN + (j + SIZE / 2) * SIZE + i + SIZE / 2;
          const e = energy(s, i * dk, j * dk, dk) * (g[id * 2] ** 2 + g[id * 2 + 1] ** 2);
          if (e > top) top = e;
          if (e > top * 1e-4) found.push({ e, kx: i * dk, kz: j * dk, id, c });
        }
    });
    found.sort((a, b) => b.e - a.e);
    count = Math.min(HEAVES, found.length);
    for (let i = 0; i < count; i++) {
      const { kx, kz, id, c } = found[i];
      const amp = 2 * Math.SQRT1_2 * Math.sqrt(energy(s, kx, kz, (2 * Math.PI) / CASCADES[c]));
      // A texture's first texel is read at its middle: half a texel in.
      const half = CASCADES[c] / SIZE / 2;
      const k = Math.hypot(kx, kz);
      w.set([kx / k, kz / k, k, Math.floor(Math.sqrt(k * G) / OMEGA0) * OMEGA0, g[id * 2] * amp, g[id * 2 + 1] * amp, -(kx + kz) * half], i * 7);
    }
  };
  return (weather: SeaWeather, key: string, x: number, z: number, seconds: number) => {
    // The weather eases over some seconds: made again four times a second meanwhile.
    if (key !== madeFor && (madeAt < 0 || Math.abs(seconds - madeAt) > 0.25)) {
      madeFor = key;
      madeAt = seconds;
      make(weather);
    }
    const t = ((seconds % LOOP) + LOOP) % LOOP;
    // The waves move the surface sideways too: which point of the still
    // water has come to lie here (two steps are close enough), then its height.
    let px = x;
    let pz = z;
    let y = 0;
    for (let step = 0; step < 3; step++) {
      let dx = 0;
      let dz = 0;
      y = 0;
      for (let i = 0, o = 0; i < count; i++, o += 7) {
        const th = (w[o] * px + w[o + 1] * pz) * w[o + 2] - w[o + 3] * t + w[o + 6];
        const c = Math.cos(th);
        const s = Math.sin(th);
        y += w[o + 4] * c - w[o + 5] * s;
        const im = w[o + 4] * s + w[o + 5] * c;
        dx -= w[o] * im;
        dz -= w[o + 1] * im;
      }
      px = x - dx * CHOPPY;
      pz = z - dz * CHOPPY;
    }
    return y;
  };
}

export function fftWaves(renderer: THREE.WebGPURenderer): WaveField {
  const NN = SIZE * SIZE;
  const numbers = gaussians(NN * 3);
  const heave = heaves(numbers);
  const noise: N = storage(new THREE.StorageBufferAttribute(numbers, 2), "vec2", NN * 3).toReadOnly();
  const buf = () => storage(new THREE.StorageBufferAttribute(NN * 3, 4), "vec4", NN * 3);
  const a1: N = buf();
  const a2: N = buf();
  const b1: N = buf();
  const b2: N = buf();
  const foamBuf: N = storage(new THREE.StorageBufferAttribute(NN * 3, 1), "float", NN * 3);
  const tex = () => {
    const t = new THREE.StorageTexture(SIZE, SIZE);
    t.type = THREE.HalfFloatType;
    t.format = THREE.RGBAFormat;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    return t;
  };
  const disp = CASCADES.map(tex);
  let mipFrame = 0;
  const deriv = CASCADES.map(tex);

  const u = {
    time: uniform(0),
    alpha: uniform(0),
    peak: uniform(1),
    dir: uniform(new THREE.Vector2(1, 0)),
    swell: uniform(0),
    swellPeak: uniform(1),
    swellDir: uniform(new THREE.Vector2(1, 0)),
    spreadNorm: uniform(0.6),
    swellNorm: uniform(1),
    choppy: uniform(CHOPPY),
    decay: uniform(0.98),
    foamBias: uniform(0.6),
  } as Record<string, N>;
  const hs: N = uniform(0);
  const wrap: N[] = CASCADES.map(() => uniform(new THREE.Vector2()));
  const variance: N[] = CASCADES.map(() => uniform(0));

  // √(S(k) Δk²), as energy() above.
  const amplitude = (kx: N, kz: N, dk: number): N => {
    const k: N = max(sqrt(kx.mul(kx).add(kz.mul(kz))), 1e-6);
    const om: N = sqrt(k.mul(G));
    const js = (alpha: N, peak: N): N => {
      const sigma: N = select(om.lessThanEqual(peak), 0.07, 0.09);
      const d = om.sub(peak);
      const r = exp(d.mul(d).negate().div(sigma.mul(sigma).mul(peak).mul(peak).mul(2)));
      const q = peak.div(om);
      return alpha.mul(G * G).div(pow(om, 5)).mul(exp(q.mul(q).mul(q).mul(q).mul(-1.25))).mul(pow(3.3, r));
    };
    const c = kx.mul(u.dir.x).add(kz.mul(u.dir.y)).div(k);
    const cs = kx.mul(u.swellDir.x).add(kz.mul(u.swellDir.y)).div(k);
    const wind = js(u.alpha, u.peak).mul(max(c, 0).mul(max(c, 0)).mul(u.spreadNorm).mul(0.85).add(0.15 / (2 * Math.PI)));
    const swell = js(u.alpha.mul(0.6), u.swellPeak).mul(u.swellNorm).mul(pow(max(cs, 0), 24)).mul(u.swell);
    return sqrt(wind.add(swell).mul(G).div(om.mul(k).mul(2)).mul(dk * dk));
  };

  // 1. The spectrum now: h(k, t) and what the displacement and slopes need,
  // packed as two complex numbers per vec4 (each pair turned back into two
  // real fields by one inverse FFT).
  const spectrum = Fn(() => {
    const id: N = instanceIndex;
    const c: N = id.div(NN);
    const rem: N = id.mod(NN);
    const n: N = rem.mod(SIZE);
    const m: N = rem.div(SIZE);
    const out1: N = vec4(0).toVar();
    const out2: N = vec4(0).toVar();
    for (let ci = 0; ci < CASCADES.length; ci++) {
      If(c.equal(ci), () => {
        const L = CASCADES[ci];
        const dk = (2 * Math.PI) / L;
        const kx: N = float(n).sub(SIZE / 2).mul(dk);
        const kz: N = float(m).sub(SIZE / 2).mul(dk);
        const k: N = sqrt(kx.mul(kx).add(kz.mul(kz)));
        If(k.greaterThanEqual(K_CUT[ci]).and(k.lessThan(K_CUT[ci + 1])), () => {
          const mirror = c.mul(NN).add(uint(SIZE).sub(m).mod(SIZE).mul(SIZE)).add(uint(SIZE).sub(n).mod(SIZE));
          const g0: N = noise.element(id);
          const g1: N = noise.element(mirror);
          const h0: N = g0.mul(amplitude(kx, kz, dk)).mul(Math.SQRT1_2);
          const h0m: N = g1.mul(amplitude(kx.negate(), kz.negate(), dk)).mul(Math.SQRT1_2);
          const om: N = sqrt(k.mul(G)).div(OMEGA0).floor().mul(OMEGA0);
          const ph: N = om.mul(u.time);
          // h0 e^{−iωt} + conj(h0(−k)) e^{iωt}: a wave of wavenumber k moves
          // along k, the way the wind that raised it blows. (With the signs
          // the other way round, as in Tessendorf's paper, whose transform
          // has e^{−ik·x}, the whole sea ran against its wind.)
          const e: N = vec2(cos(ph), sin(ph).negate());
          const hr: N = h0.x.mul(e.x).sub(h0.y.mul(e.y)).add(h0m.x.mul(e.x).sub(h0m.y.mul(e.y)));
          const hi: N = h0.x.mul(e.y).add(h0.y.mul(e.x)).sub(h0m.x.mul(e.y).add(h0m.y.mul(e.x)));
          const ux: N = kx.div(k);
          const uz: N = kz.div(k);
          // Dx = i kx/k h, Dz = i kz/k h, Dy = h, Dxz = −kx kz/k h;
          // Dyx = i kx h, Dyz = i kz h, Dxx = −kx²/k h, Dzz = −kz²/k h.
          const dxr = ux.mul(hi).negate();
          const dxi = ux.mul(hr);
          const dzr = uz.mul(hi).negate();
          const dzi = uz.mul(hr);
          const xz = ux.mul(kz).negate();
          const dyxr = kx.mul(hi).negate();
          const dyxi = kx.mul(hr);
          const dyzr = kz.mul(hi).negate();
          const dyzi = kz.mul(hr);
          const xx = ux.mul(kx).negate();
          const zz = uz.mul(kz).negate();
          // A + iB for real fields A and B.
          out1.assign(vec4(dxr.sub(dzi), dxi.add(dzr), hr.sub(xz.mul(hi)), hi.add(xz.mul(hr))));
          out2.assign(vec4(dyxr.sub(dyzi), dyxi.add(dyzr), xx.mul(hr).sub(zz.mul(hi)), xx.mul(hi).add(zz.mul(hr))));
        });
      });
    }
    a1.element(id).assign(out1);
    a2.element(id).assign(out2);
  })().compute(NN * 3);

  // 2. The inverse FFT: Stockham radix-2 passes along the rows, then the
  // columns, back and forth between the two buffers (an even number of
  // passes, so the result ends where it began).
  const cmul = (v: N, w: N): N => vec4(v.x.mul(w.x).sub(v.y.mul(w.y)), v.x.mul(w.y).add(v.y.mul(w.x)), v.z.mul(w.x).sub(v.w.mul(w.y)), v.z.mul(w.y).add(v.w.mul(w.x)));
  const passes: N[] = [];
  let from: N[] = [a1, a2];
  let to: N[] = [b1, b2];
  for (const vertical of [false, true])
    for (let s = 0; s < LOG; s++) {
      const Ns = 1 << s;
      const [s1, s2] = from;
      const [d1, d2] = to;
      passes.push(
        Fn(() => {
          const id: N = instanceIndex;
          const j: N = id.mod(SIZE / 2);
          const line: N = id.div(SIZE / 2);
          const c: N = line.div(SIZE);
          const row: N = line.mod(SIZE);
          const stride = vertical ? SIZE : 1;
          const base: N = c.mul(NN).add(vertical ? row : row.mul(SIZE));
          const i0 = base.add(j.mul(stride));
          const i1 = base.add(j.add(SIZE / 2).mul(stride));
          const k: N = j.mod(Ns);
          const ang = float(k).mul(Math.PI / Ns);
          const w = vec2(cos(ang), sin(ang));
          const dst0: N = base.add(j.div(Ns).mul(Ns * 2).add(k).mul(stride));
          const dst1 = dst0.add(Ns * stride);
          for (const [src, dst] of [
            [s1, d1],
            [s2, d2],
          ]) {
            const x0: N = src.element(i0);
            const x1: N = cmul(src.element(i1), w);
            dst.element(dst0).assign(x0.add(x1));
            dst.element(dst1).assign(x0.sub(x1));
          }
        })().compute((NN * 3) / 2)
      );
      [from, to] = [to, from];
    }

  // 3. Into the textures the water samples: displacement and foam, and the
  // derivatives. Where the surface folds (the Jacobian of the displacement
  // drops), foam is made, and it fades over some seconds.
  const assemble = CASCADES.map((_, ci) =>
    Fn(() => {
      const id: N = instanceIndex;
      const n: N = id.mod(SIZE);
      const m: N = id.div(SIZE);
      const idx = id.add(ci * NN);
      const sgn: N = select(n.add(m).mod(2).equal(0), float(1), float(-1));
      const p: N = from[0].element(idx).mul(sgn);
      const q: N = from[1].element(idx).mul(sgn);
      const lam: N = u.choppy;
      const jac = q.z.mul(lam).add(1).mul(q.w.mul(lam).add(1)).sub(p.w.mul(p.w).mul(lam).mul(lam));
      const foam = max(foamBuf.element(idx).mul(u.decay), clamp(u.foamBias.sub(jac).mul(2.5), 0, 1));
      foamBuf.element(idx).assign(foam);
      textureStore(disp[ci], uvec2(n, m), vec4(p.x.mul(lam), p.z, p.y.mul(lam), foam)).toWriteOnly();
      textureStore(deriv[ci], uvec2(n, m), vec4(q.x, q.y, q.z.mul(lam), q.w.mul(lam))).toWriteOnly();
    })().compute(NN)
  );
  const all = [spectrum, ...passes, ...assemble];

  let lastWeather = "";
  let weather: SeaWeather | null = null;
  let lastSeconds = NaN;
  return {
    kind: "fft",
    height: hs,
    displacement: (p, far) => {
      let d: N = vec3(0);
      CASCADES.forEach((L, c) => {
        const fade = float(1).sub(smoothstep(6 * L, 20 * L, far));
        const s: N = (texture(disp[c], wrap[c].add(p).div(L)) as N).level(0);
        d = d.add(s.xyz.mul(fade));
      });
      return d;
    },
    crest: (p) => {
      let d: N = vec4(0);
      CASCADES.forEach((L, c) => (d = d.add((texture(disp[c], wrap[c].add(p).div(L)) as N).level(0))));
      return vec4(d.xyz, clamp(d.w, 0, 1));
    },
    surface: (p, px) => {
      let slope: N = vec2(0);
      let fold: N = vec2(0);
      let foam: N = float(0);
      let v: N = float(0);
      CASCADES.forEach((L, c) => {
        const uv = wrap[c].add(p).div(L);
        const q: N = texture(deriv[c], uv);
        const f: N = (texture(disp[c], uv) as N).w;
        // What the mipmaps have averaged away goes to the roughness.
        const texels: N = px.div(L / SIZE);
        const lost = clamp(texels.max(1).log2().div(LOG), 0, 1);
        slope = slope.add(q.xy);
        fold = fold.add(q.zw);
        foam = foam.add(f);
        v = v.add(variance[c].mul(lost));
      });
      return { slope: slope.div(fold.add(1).max(0.2)), foam: clamp(foam, 0, 1), variance: v };
    },
    heightAt: (x, z, seconds) => (weather ? heave(weather, lastWeather, x, z, seconds) : 0),
    update(w, seconds, ox, oz) {
      weather = w;
      const key = JSON.stringify(w);
      if (key !== lastWeather) {
        lastWeather = key;
        const s = spectrumOf(w);
        u.alpha.value = s.alpha;
        u.peak.value = s.peak;
        (u.dir.value as THREE.Vector2).set(s.dirX, s.dirZ);
        u.swell.value = s.swell;
        u.swellPeak.value = s.swellPeak;
        (u.swellDir.value as THREE.Vector2).set(s.swellX, s.swellZ);
        u.spreadNorm.value = s.spreadNorm;
        u.swellNorm.value = s.swellNorm;
        // Whitecaps from a fresh breeze up (about 4 m/s), many in a storm.
        u.foamBias.value = 0.2 + 0.4 * Math.min(1, Math.max(0, (w.wind - 4) / 14)) + 0.12 * w.storm;
        // Each patch's slope variance and the height of the whole sea.
        let m0 = 0;
        CASCADES.forEach((L, c) => {
          const dk = (2 * Math.PI) / L;
          let v = 0;
          for (let j = 0; j < SIZE; j += 4)
            for (let i = 0; i < SIZE; i += 4) {
              const kx = (i - SIZE / 2) * dk;
              const kz = (j - SIZE / 2) * dk;
              const k = Math.hypot(kx, kz);
              if (k < K_CUT[c] || k >= K_CUT[c + 1]) continue;
              const e = energy(s, kx, kz, dk) * 16;
              v += k * k * e;
              m0 += e;
            }
          variance[c].value = v;
        });
        hs.value = 4 * Math.sqrt(m0);
      }
      CASCADES.forEach((L, c) => (wrap[c].value as THREE.Vector2).set(((ox % L) + L) % L, ((oz % L) + L) % L));
      if (seconds === lastSeconds) return;
      const dt = Math.min(0.1, Math.max(0, seconds - lastSeconds)) || 0;
      lastSeconds = seconds;
      u.time.value = ((seconds % LOOP) + LOOP) % LOOP;
      u.decay.value = Math.exp(-dt / 3);
      // The mip chains (what the sea far off reads) of the two smaller patches
      // are made again every other frame, by turns: far off their waves are
      // averaged away, a frame-old average is not seen, and the mips are most
      // of the sea's per-frame GPU work after the FFT (plans/performance-assessment.md #25).
      mipFrame++;
      for (let c = 1; c < CASCADES.length; c++) disp[c].mipmapsAutoUpdate = deriv[c].mipmapsAutoUpdate = (mipFrame + c) % 2 === 0;
      renderer.compute(all);
    },
    dispose() {
      for (const t of [...disp, ...deriv]) t.dispose();
    },
  };
}
