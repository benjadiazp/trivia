// sky.ts's dome, in TSL: the same sky as sky.ts's skyColor (Preetham's
// daylight sky), the night's stars and Milky Way, the moon with its phase,
// the clouds painted in it.
import * as THREE from "three/webgpu";
import { Fn, If, acos, cameraPosition, clamp, dot, exp, float, floor, fract, length, mat2, max, min, mix, normalize, positionLocal, pow, smoothstep, sqrt, step, texture, uniform, renderGroup, varying, vec2, vec3, vec4 } from "three/tsl";
import { DOME_CLOUDS, MIE_CONST, SKY_AIR, SKY_LEAST_SUN, TOTAL_RAYLEIGH, TWILIGHT, type SkyDomeUniforms } from "../sky";
import { shared, sharedTexture, type N } from "./common";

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

/** The clear sky toward `d` with the sun at `s`, its disc included, down to the night's own glow (sky.ts skyColor). */
export const daySky = Fn(([d, s]: [N, N]) => {
  const bR = vec3(...TOTAL_RAYLEIGH).mul(SKY_AIR.rayleigh);
  const bM = vec3(...MIE_CONST).mul(0.434 * 0.2 * SKY_AIR.turbidity * 1e-17 * SKY_AIR.mie);
  const high = clamp(s.y, SKY_LEAST_SUN, 1);
  const sunE = max(0, float(1).sub(exp(float(1.6110731556870734).sub(acos(high)).div(1.5).negate()))).mul(1000);
  const zen = acos(max(0, d.y));
  const inv = float(1).div(zen.cos().add(pow(float(93.885).sub(zen.mul(57.29577951)), -1.253).mul(0.15)));
  const fex = exp(bR.mul(8400).add(bM.mul(1250)).mul(inv).negate());
  const ct = dot(d, s);
  const rPhase = pow(ct.mul(0.5).add(0.5), 2).add(1).mul(0.05968310365946075);
  const g = SKY_AIR.mieG;
  const mPhase = float(0.07957747154594767 * (1 - g * g)).div(pow(ct.mul(-2 * g).add(1 + g * g), 1.5));
  const ratio = bR.mul(rPhase).add(bM.mul(mPhase)).div(bR.add(bM));
  const lin0 = pow(sunE.mul(ratio).mul(fex.oneMinus()), vec3(1.5));
  const lin = lin0.mul(mix(vec3(1), pow(sunE.mul(ratio).mul(fex), vec3(0.5)), clamp(pow(high.oneMinus(), 5), 0, 1)));
  const disc = clamp(ct.sub(0.99995).mul(30000), 0, 1).mul(smoothstep(-0.05, -0.01, s.y));
  const glow: N = fex.mul(0.1).mul(0.04).add(vec3(0, 0.0003, 0.00075)).toVar();
  const tex = glow.add(lin.mul(0.04)).add(sunE.mul(fex).min(vec3(80)).mul(disc.mul(0.6)));
  const drawn = (x: N) => aces(pow(x, vec3(1 / 2.4)).mul(SKY_AIR.exposure));
  return mix(drawn(glow), drawn(tex), smoothstep(TWILIGHT[0], TWILIGHT[1], s.y));
});

/**
 * The clouds over the sky's colour `sky` toward `d` (sky.ts domeClouds, line
 * for line): cirrus, then the cumulus where the view ray meets their layer.
 * Called inside a branch on uniforms only (uniform control flow, so WGSL
 * allows its textures' implicit mip levels).
 */
/**
 * The cloud masses (life.ts cloudDensity at the cumulus' layer, with the
 * place and season's share), worked out at the dome's vertices (sky.ts
 * cloudMassAt): the field changes over kilometres, so the pixels only read
 * the puffs.
 */
function cloudMass(u: SkyDomeUniforms): N {
  const o = shared(u.cloudOffset, new THREE.Vector2());
  const height = shared(u.cloudHeight, 0.25);
  const cover = shared(u.cloudCover, 0);
  const map = (uv: N): N => sharedTexture(u.cloudMap, uv, { level: float(0) }).r;
  const d: N = normalize(positionLocal);
  const ro: N = cameraPosition;
  const w: N = ro.xz.add(d.xz.mul(max(height.sub(ro.y), 0).div(max(d.y, 0.004))));
  const weather = map(w.sub(o.mul(0.3)).div(420).add(0.13));
  const wp: N = w.sub(o.mul(0.5)).div(90);
  const warp = vec2(map(wp.add(0.71)), map(wp.yx.add(0.29))).sub(0.5);
  const q: N = w.add(warp.mul(16));
  const macro = map(q.sub(o).div(41)).mul(0.6).add(map((mat2(0.8, -0.6, 0.6, 0.8) as N).mul(q.sub(o.mul(vec2(0.7, 1.4)))).div(17.3).add(0.37)).mul(0.4)).add(weather.sub(0.5).mul(0.6));
  return varying(macro.add(cover));
}

function domeClouds(u: SkyDomeUniforms, d: N, sky: N, mass: N): N {
  const o = shared(u.cloudOffset, new THREE.Vector2());
  const height = shared(u.cloudHeight, 0.25);
  const fade = shared(u.cloudFade, 0);
  const cirrusFade = shared(u.cirrusFade, 0);
  const lit = shared(u.cloudLit, new THREE.Color());
  const shade = shared(u.cloudShade, new THREE.Color());
  const haze = shared(u.cloudHaze, new THREE.Color());
  const lightDir = shared(u.cloudLightDir, new THREE.Vector3());
  const map = (uv: N): N => sharedTexture(u.cloudMap, uv).r;
  const puff = (uv: N): N => texture(u.puffMap.value, uv).r;

  const dy = max(d.y, 0.004);
  const ro: N = cameraPosition;
  const t = max(height.sub(ro.y), 0).div(dy);
  const w: N = ro.xz.add(d.xz.mul(t));
  const k = smoothstep(0.25, 0.7, mass);
  const fine = puff(w.sub(o.mul(1.15)).div(DOME_CLOUDS.puffFine).add(0.37)).mul(0.38);
  const dens = (p: N): N => clamp(p.mul(0.62).add(fine).sub(0.7).add(k.mul(0.45)).mul(4), 0, 1);
  const c = dens(puff(w.sub(o).div(DOME_CLOUDS.puff)));
  const toLight = normalize(lightDir.xz.add(vec2(1e-4))).mul(DOME_CLOUDS.toSun);
  const cs = dens(puff(w.add(toLight).sub(o).div(DOME_CLOUDS.puff)));
  const light = clamp(float(1).sub(c.mul(0.65)).add(c.sub(cs).mul(0.6)), 0, 1);
  const toSun = max(dot(d, lightDir), 0);
  const low = float(1).sub(smoothstep(0, 0.3, d.y));
  const col0 = mix(shade, lit, light).add(lit.mul(pow(toSun, 12).mul(1.3).add(pow(toSun, 3).mul(0.08))).mul(float(1).sub(c.mul(0.8))));
  const col = mix(col0, haze, min(0.9, float(1).sub(exp(t.mul(-0.1))).mul(0.6).add(low.mul(0.25))));
  const a = c.mul(fade).mul(smoothstep(0, 0.035, d.y));
  // Cirrus.
  const tc = max(height.add(DOME_CLOUDS.cirrusAbove).sub(ro.y), 0).div(dy);
  const qc: N = (mat2(0.94, -0.34, 0.34, 0.94) as N).mul(ro.xz.add(d.xz.mul(tc)).sub(o.mul(vec2(1.9, -1.2))));
  const streak = map(vec2(qc.x.div(5), qc.y.div(0.7)).add(0.41)).mul(0.6).add(map(vec2(qc.x.div(1.6), qc.y.div(0.13)).add(0.77)).mul(0.4));
  const ci = smoothstep(0.6, 0.85, streak).mul(smoothstep(0.25, 0.6, k.add(0.25))).mul(cirrusFade).mul(smoothstep(0.02, 0.15, d.y));
  const cirrus = mix(lit, haze, low.mul(0.4).add(0.25)).add(lit.mul(pow(toSun, 8).mul(0.5)));
  return mix(mix(sky, cirrus, ci.mul(0.3)), col, a);
}

/** The dome: the daylight sky, the night's blue with stars and the Milky Way, the moon with its phase; the clouds unless `clouds` is false. */
export function skyDomeMaterial(u: SkyDomeUniforms, clouds = true) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthTest: true, depthWrite: false, fog: false });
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
  const starTurn = uniform(new THREE.Matrix3()).setGroup(renderGroup).onRenderUpdate(() => u.starTurn.value);
  const dir: N = varying(normalize(positionLocal));
  const mass = clouds ? cloudMass(u) : null;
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
    // The clouds last, over the stars and the moon; skipped where none show
    // (the branch is on uniforms only, so its texture reads may take their
    // mip levels from the screen as usual).
    if (clouds) {
      const fades: N = shared(u.cloudFade, 0).add(shared(u.cirrusFade, 0));
      If(fades.greaterThan(0.002), () => {
        col.assign(domeClouds(u, d, col, mass));
      });
    }
    return vec4(col, 1);
  })();
  // The post-processing's glow (webgpu/post.ts): the sun's disc and a thin
  // ring round it, not the bright day sky.
  m.userData.glowNode = smoothstep(0.9999, 0.99997, dot(normalize(dir), sunDir)).mul(overcast.oneMinus()).mul(day);
  return m;
}
