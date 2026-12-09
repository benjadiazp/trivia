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
import { Fn, Loop, clamp, cos, dot, float, instanceIndex, int, max, mix, select, sin, smoothstep, sqrt, exp, pow, abs, atan, storage, texture, textureStore, uniform, uniformArray, uvec2, vec2, vec3, vec4 } from "three/tsl";
import type { SeaWeather } from "../water";

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

const G = 9.81;

/** What the water's shaders ask of the waves. */
export type WaveField = {
  kind: "fft" | "gerstner";
  /** Vertex stage: displacement (x, y, z) in metres at `p` (metres from the mesh origin); `far`: metres to the camera. */
  displacement: (p: N, far: N) => N;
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
  dispose: () => void;
};

/** The JONSWAP spectrum's peak and level for a wind and fetch. */
function jonswap(w: SeaWeather) {
  const U = Math.max(0.5, w.wind);
  const F = Math.max(1000, w.fetch * 1000);
  // Fetch-limited peak (Hasselmann et al. 1973), never past a fully grown sea.
  const peak = Math.max(22 * Math.cbrt((G * G) / (U * F)), (0.855 * G) / U);
  const alpha = 0.076 * Math.pow((U * U) / (F * G), 0.22);
  // Significant height of a JONSWAP sea, about 4√(m0); m0 ≈ α g² / (5 ωp⁴) × 3.3^0.6.
  const hs = 4 * Math.sqrt(((alpha * G * G) / (5 * peak ** 4)) * 2.0);
  return { peak, alpha, hs };
}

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
  return {
    kind: "gerstner",
    height: hs,
    displacement: (p, far) =>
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
      })(),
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
    update(w, seconds, ox, oz) {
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
