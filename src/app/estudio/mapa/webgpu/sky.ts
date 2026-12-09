// sky.ts's dome on the WebGPU path (?webgpu), in TSL: the same sky as the
// GLSL dome there (Preetham's daylight sky, the night's stars and Milky
// Way, the moon with its phase).
import * as THREE from "three/webgpu";
import { Fn, If, acos, clamp, dot, exp, float, floor, fract, length, max, mix, normalize, positionLocal, pow, smoothstep, sqrt, step, uniform, varying, vec3, vec4 } from "three/tsl";
import { MIE_CONST, SKY_AIR, TOTAL_RAYLEIGH, type SkyDomeUniforms } from "../sky";
import { shared, type N } from "./common";

const hash3 = (p0: N): N => {
  const p: N = fract(p0.mul(0.3183099).add(0.1)).mul(17);
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
};
const noise3 = Fn(([p]: [N]) => {
  const i: N = floor(p);
  const f0: N = fract(p);
  const f: N = f0.mul(f0).mul(f0.mul(-2).add(3));
  const h = (x: number, y: number, z: number) => hash3(i.add(vec3(x, y, z)));
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
});
/** A star in the cell of a grid of `n` cells a radian where `d` falls (one cell in so many, `rare`): a round point in it. */
const skyStar = (d: N, n: number, rare: number, seed: number): N => {
  const cell: N = floor(d.mul(n));
  const jitter = vec3(hash3(cell.add(seed + 1)), hash3(cell.add(seed + 2)), hash3(cell.add(seed + 3))).sub(0.5).mul(0.6);
  const r = length(d.sub(normalize(cell.add(0.5).add(jitter).div(n)))).mul(n);
  return step(rare, hash3(cell.add(seed))).mul(pow(hash3(cell.add(seed + 7)), 3)).mul(float(1).sub(smoothstep(0.1, 0.24, r)));
};
const aces = (x: N): N => clamp(x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)), 0, 1);

/** The daylight sky toward `d` with the sun at `s`, its disc included (sky.ts daySky). */
export const daySky = Fn(([d, s]: [N, N]) => {
  const bR = vec3(...TOTAL_RAYLEIGH).mul(SKY_AIR.rayleigh);
  const bM = vec3(...MIE_CONST).mul(0.434 * 0.2 * SKY_AIR.turbidity * 1e-17 * SKY_AIR.mie);
  const sunE = max(0, float(1).sub(exp(float(1.6110731556870734).sub(acos(clamp(s.y, -1, 1))).div(1.5).negate()))).mul(1000);
  const zen = acos(max(0, d.y));
  const inv = float(1).div(zen.cos().add(pow(float(93.885).sub(zen.mul(57.29577951)), -1.253).mul(0.15)));
  const fex = exp(bR.mul(8400).add(bM.mul(1250)).mul(inv).negate());
  const ct = dot(d, s);
  const rPhase = pow(ct.mul(0.5).add(0.5), 2).add(1).mul(0.05968310365946075);
  const g = SKY_AIR.mieG;
  const mPhase = float(0.07957747154594767 * (1 - g * g)).div(pow(ct.mul(-2 * g).add(1 + g * g), 1.5));
  const ratio = bR.mul(rPhase).add(bM.mul(mPhase)).div(bR.add(bM));
  const lin0 = pow(sunE.mul(ratio).mul(fex.oneMinus()), vec3(1.5));
  const lin = lin0.mul(mix(vec3(1), pow(sunE.mul(ratio).mul(fex), vec3(0.5)), clamp(pow(s.y.oneMinus(), 5), 0, 1)));
  const disc = clamp(ct.sub(0.99995).mul(30000), 0, 1);
  const tex = lin.add(fex.mul(0.1)).mul(0.04).add(vec3(0, 0.0003, 0.00075)).add(sunE.mul(fex).min(vec3(80)).mul(disc.mul(0.6)));
  return aces(pow(tex, vec3(1 / 2.4)).mul(SKY_AIR.exposure));
});

/** The dome: the daylight sky, the night's blue with stars and the Milky Way, the moon with its phase. */
export function skyDomeMaterial(u: SkyDomeUniforms) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false });
  const sunDir = shared(u.sunDir, new THREE.Vector3());
  const moonDir = shared(u.moonDir, new THREE.Vector3());
  const night = shared(u.night, 0);
  const day = shared(u.day, 1);
  const moonShow = shared(u.moonShow, 0.5);
  const overcast = shared(u.overcast, 0);
  const overcastZenith = shared(u.overcastZenith, new THREE.Color());
  const overcastHorizon = shared(u.overcastHorizon, new THREE.Color());
  const nightZenith = shared(u.nightZenith, new THREE.Color());
  const nightHorizon = shared(u.nightHorizon, new THREE.Color());
  const starTurn = uniform(new THREE.Matrix3()).onRenderUpdate(() => u.starTurn.value);
  const dir: N = varying(normalize(positionLocal));
  m.colorNode = Fn(() => {
    const d = normalize(dir);
    const up = clamp(d.y, -0.2, 1);
    const col: N = daySky(d, sunDir).mul(day).toVar();
    // Under a story's cloud cover: grey, no disk of the sun.
    col.assign(mix(col, mix(overcastHorizon, overcastZenith, pow(smoothstep(-0.02, 0.9, up), 0.6)).mul(day), overcast));
    col.addAssign(mix(nightHorizon, nightZenith, pow(smoothstep(-0.02, 0.9, up), 0.6)).mul(night));
    If(night.greaterThan(0.01), () => {
      // The stars, turning about the pole with the hour; the Milky Way.
      const s: N = starTurn.mul(d);
      const star = skyStar(s, 300, 0.9965, 0).mul(2.2).add(skyStar(s, 700, 0.996, 3).mul(0.35));
      const band = dot(s, vec3(0.35, 0.55, 0.76).normalize());
      const milky = exp(band.mul(band).mul(-40)).mul(noise3(s.mul(9)).mul(0.65).add(0.35)).mul(noise3(s.mul(31)).mul(0.4).add(0.6));
      const clear = overcast.oneMinus().mul(night).mul(smoothstep(0.02, 0.25, d.y)).mul(float(1).sub(smoothstep(0.05, 0.3, dot(col, vec3(0.33)).sub(0.05))));
      col.addAssign(vec3(0.85, 0.9, 1).mul(star).add(vec3(0.11, 0.12, 0.16).mul(milky)).mul(clear));
    });
    // The moon: lit on the side facing the sun (its phase), pale by day.
    const mc = dot(d, moonDir);
    If(mc.greaterThan(0.999), () => {
      const o: N = d.sub(moonDir.mul(mc)).div(0.022);
      const r = length(o);
      const disc = float(1).sub(smoothstep(0.92, 1, r));
      const n = o.sub(moonDir.mul(sqrt(max(0, float(1).sub(r.mul(r))))));
      const lit = smoothstep(-0.06, 0.06, dot(n, sunDir));
      const face = vec3(0.95, 0.94, 0.88).mul(noise3(o.mul(3).add(4)).mul(0.22).add(0.78));
      const show = overcast.oneMinus().mul(disc).mul(smoothstep(-0.01, 0.02, d.y)).mul(mix(moonShow, 1, night));
      col.assign(mix(col, max(col, face.mul(lit).mul(mix(0.9, 0.8, night))).add(vec3(0.012, 0.014, 0.02).mul(night)), show));
    });
    col.addAssign(vec3(0.75, 0.8, 0.95).mul(pow(max(mc, 0), 60).mul(0.08).mul(night).mul(smoothstep(-0.02, 0.1, moonDir.y))));
    return vec4(col, 1);
  })();
  return m;
}
