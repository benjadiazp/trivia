// The WebGPU path's materials (?webgpu): TSL node materials standing for the
// GLSL that the WebGL path patches in with onBeforeCompile, which WebGPU
// doesn't run. Each says which GLSL it follows; what it leaves out is listed
// with it.
import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  abs,
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  fract,
  fwidth,
  ivec2,
  length,
  mat2,
  max,
  min,
  mix,
  normalGeometry,
  normalize,
  positionGeometry,
  positionLocal,
  positionWorld,
  pow,
  select,
  sin,
  smoothstep,
  texture,
  textureLoad,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from "three/tsl";
import { atlasTexture } from "../masonry";
import { GROUND_TILE, groundDetailTexture, groundDetailUniforms } from "../groundDetail";
import { skyUniforms } from "../sky";
import { storyUniforms } from "../life";

type N = any;

/** A shared `{ value }` uniform of the GLSL side, read each frame by a node. */
const shared = <T>(u: { value: T }, initial: T): N => uniform(initial as N).onRenderUpdate(() => u.value as N);

/** A glTF model's material as a node material (same look, no onBeforeCompile). */
export function standardNodeMaterial(src: THREE.MeshStandardMaterial) {
  const m = new THREE.MeshStandardNodeMaterial();
  const keys = [
    "color", "map", "roughness", "metalness", "roughnessMap", "metalnessMap", "normalMap", "normalScale", "emissive", "emissiveMap",
    "emissiveIntensity", "aoMap", "aoMapIntensity", "alphaMap", "vertexColors", "side", "transparent", "opacity", "alphaTest",
    "envMapIntensity", "flatShading", "depthWrite",
  ] as const;
  const values: Record<string, unknown> = {};
  for (const k of keys) if (k in src) values[k] = (src as unknown as Record<string, unknown>)[k];
  m.setValues(values as THREE.MeshStandardNodeMaterialParameters);
  return m;
}

/** masonry.ts in TSL: stone, plaster, brick and earth laid on each face by position. */
export function masonryNodeMaterial(unitsPerMeter: number) {
  const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true, envMapIntensity: 0.45 });
  const atlas = atlasTexture();
  m.colorNode = Fn(() => {
    const base: N = vertexColor().rgb;
    const lum = dot(base, vec3(0.299, 0.587, 0.114));
    const hi = max(base.r, max(base.g, base.b));
    const sat = hi.sub(min(base.r, min(base.g, base.b))).div(max(1e-3, hi));
    const opening = float(1).sub(smoothstep(0.035, 0.05, lum));
    const n = normalize(normalGeometry);
    const top = smoothstep(0.6, 0.9, n.y);
    const wood = smoothstep(0.3, 0.4, sat).mul(float(1).sub(smoothstep(0.1, 0.14, lum)));
    const wPlaster0 = max(smoothstep(0.62, 0.72, lum), wood);
    const wBrick0 = wPlaster0.oneMinus().mul(smoothstep(0.28, 0.4, sat));
    const wStone0 = wPlaster0.oneMinus().mul(wBrick0.oneMinus());
    const wEarth = top.mul(float(1).sub(wPlaster0.mul(0.6)));
    const wPlaster = wPlaster0.mul(wEarth.oneMinus());
    const wBrick = wBrick0.mul(wEarth.oneMinus());
    const wStone = wStone0.mul(wEarth.oneMinus());
    const P: N = varying(positionGeometry.div(unitsPerMeter));
    const p = P.mul(0.5);
    const an = abs(n);
    const uvF = select(an.x.greaterThan(an.z), select(an.y.greaterThan(an.x), p.xz, p.zy), select(an.y.greaterThan(an.z), p.xz, p.xy));
    const f = fract(uvF).mul(0.49).add(0.005);
    const gx = dFdx(uvF).mul(0.49);
    const gy = dFdy(uvF).mul(0.49);
    const t = (o: N) => (texture(atlas, f.add(o)) as N).grad(gx, gy).r;
    const detail = t(vec2(0, 0)).mul(wStone).add(t(vec2(0.5, 0)).mul(wPlaster)).add(t(vec2(0, 0.5)).mul(wBrick)).add(t(vec2(0.5, 0.5)).mul(wEarth)).mul(2);
    const wide = (texture(atlas, fract(P.xz.mul(0.037)).mul(0.49).add(0.505)) as N).grad(dFdx(P.xz).mul(0.018), dFdy(P.xz).mul(0.018)).r.mul(2);
    const grime = mix(0.72, 1, smoothstep(0, 1.4, P.y));
    const k = mix(detail.mul(mix(1, wide, 0.35)).mul(mix(grime, 1, top)), 1, opening);
    return vec4(vec3(k), 1);
  })();
  return m;
}

// --- The ground (life.ts addLife, scene.ts holeUnder) ------------------------------

const hash = (p: N) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const noise = Fn(([p]: [N]) => {
  const i: N = p.floor();
  const f0: N = fract(p);
  const f: N = f0.mul(f0).mul(f0.mul(-2).add(3));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), f.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), f.x), f.y);
});

/** A finer level's mask (scene.ts holeUnder): which of its tiles are loaded. */
export type HoleMask = {
  mask: THREE.DataTexture;
  origin: THREE.Vector2;
  step: THREE.Vector2;
  size: THREE.Vector2;
  tiles: THREE.Vector2;
  tile: number;
};

/**
 * The terrain's material: the map's photo, the ground painted up close from
 * materials made in code (soil, limestone in strata, sand, grass, scrub,
 * gravel, with the ground detail pictures), lit by the sun of the hour and
 * tinted by it. `hole`: a box not drawn (the wide map under the detailed
 * one); `under`: a finer level whose loaded tiles this one leaves to it.
 *
 * Left out for the spike (life.ts has them): moving rivers and lakes,
 * shallows, surf and whitecaps; dunes, ripples, heat shimmer and swaying
 * grass; cloud shadows; the parting of the sea; roads and borders painted on
 * the ground.
 */
export function groundNodeMaterial(opts: { map: THREE.Texture; kind: THREE.Texture; hole?: { min: [number, number]; max: [number, number] }; under?: HoleMask | null }) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const detailMap = (groundDetailUniforms.groundDetailMap.value ??= groundDetailTexture());
  const origin = shared(groundDetailUniforms.groundDetailOrigin, new THREE.Vector2());
  const sunDirection = shared(skyUniforms.sunDirection, new THREE.Vector3());
  const tint = shared(storyUniforms.tint, new THREE.Color());
  const world: N = positionWorld;
  const ground = world.xz;

  // Where this map leaves the ground to another.
  const keep = Fn(() => {
    const k: N = float(1).toVar();
    if (opts.hole) {
      const lo = vec2(...opts.hole.min);
      const hi = vec2(...opts.hole.max);
      If(ground.x.greaterThan(lo.x).and(ground.x.lessThan(hi.x)).and(ground.y.greaterThan(lo.y)).and(ground.y.lessThan(hi.y)), () => k.assign(0));
    }
    const u = opts.under;
    if (u) {
      const tiles = vec2(u.tiles);
      const at = (t: N) => {
        const inside = t.x.greaterThanEqual(0).and(t.y.greaterThanEqual(0)).and(t.x.lessThan(tiles.x)).and(t.y.lessThan(tiles.y));
        const c = ivec2(clamp(t, vec2(0), tiles.sub(1)));
        return inside.and((textureLoad(u.mask, c) as N).r.greaterThan(0.5));
      };
      const s = ground.sub(vec2(u.origin)).div(vec2(u.step));
      const size = vec2(u.size);
      If(s.x.greaterThanEqual(0).and(s.y.greaterThanEqual(0)).and(s.x.lessThanEqual(size.x)).and(s.y.lessThanEqual(size.y)), () => {
        const t = min(s, size.sub(0.001)).div(u.tile).floor();
        If(at(t), () => {
          const f = s.sub(t.mul(u.tile));
          const inset = 2;
          const edge = f.x
            .lessThan(inset)
            .and(at(t.sub(vec2(1, 0))).not())
            .or(f.x.greaterThan(u.tile - inset).and(at(t.add(vec2(1, 0))).not()))
            .or(f.y.lessThan(inset).and(at(t.sub(vec2(0, 1))).not()))
            .or(f.y.greaterThan(u.tile - inset).and(at(t.add(vec2(0, 1))).not()));
          If(edge.not(), () => k.assign(0));
        });
      });
    }
    return k.greaterThan(0.5);
  });
  m.maskNode = keep();

  // The detail pictures are measured from near the camera, in the vertex
  // stage where the world position is still precise.
  const groundUV: N = varying(positionWorld.xz.sub(origin).div(GROUND_TILE));

  m.colorNode = Fn(() => {
    const photo: N = (texture(opts.map, uv()) as N).rgb;
    const kind: N = texture(opts.kind, uv());
    const color: N = photo.toVar();
    const px = max(length(fwidth(ground)), 1e-5);
    const sea = smoothstep(0.07, 0.1, kind.r);
    const water = smoothstep(0.4, 0.6, kind.g);
    const close = float(1).sub(smoothstep(0.0008, 0.005, px));
    // Derivatives outside the branch (they need every pixel of a quad).
    const nrm0: N = normalize(cross(dFdx(world) as N, dFdy(world) as N));
    const nrm: N = select(nrm0.y.lessThan(0), nrm0.negate(), nrm0);
    const dA = fwidth(groundUV).mul(0.49);
    const dB = fwidth(groundUV.mul(0.37)).mul(0.49);
    If(close.greaterThan(0).and(max(water, sea).lessThan(0.5)), () => {
      const steep = nrm.y.oneMinus();
      const sv = kind.b.mul(2).sub(1);
      const sandK = clamp(sv.negate().mul(1.6), 0, 1);
      const greenK = clamp(sv.mul(1.4), 0, 1);
      const f1 = float(1).sub(smoothstep(0.0006, 0.002, px));
      const f2 = float(1).sub(smoothstep(0.00015, 0.0006, px));
      const n30 = noise(ground.mul(330));
      const n10 = noise(ground.mul(1000).add(3.1));
      const n3 = noise(ground.mul(3300).add(7.7)).mul(f1);
      const n1 = noise(ground.mul(11000).add(1.3)).mul(f2);
      const patchN = n30.mul(0.6).add(n10.mul(0.4));
      const soil0 = mix(vec3(0.24, 0.15, 0.09), vec3(0.33, 0.23, 0.15), n10).mul(n3.mul(0.3).add(0.85));
      const strata = sin(world.y.mul(9000).add(n10.mul(3))).mul(0.5).add(0.5);
      const stone0 = mix(vec3(0.4, 0.37, 0.31), vec3(0.54, 0.5, 0.42), n10.mul(0.7).add(n1.mul(0.3))).mul(
        strata.mul(0.2).mul(f1).add(n3.sub(0.5).mul(0.15)).add(0.85)
      );
      const sand0 = mix(vec3(0.62, 0.47, 0.25), vec3(0.74, 0.6, 0.36), n10).mul(n1.mul(0.12).add(0.92));
      const grass0 = mix(vec3(0.33, 0.29, 0.11), vec3(0.42, 0.37, 0.16), n3).mul(n1.mul(0.25).add(0.85));
      const scrub0 = vec3(0.11, 0.13, 0.05).mul(n3.mul(0.4).add(0.8));
      const gravel0 = mix(vec3(0.3, 0.26, 0.19), vec3(0.46, 0.41, 0.33), n1.mul(0.6).add(n3.mul(0.4)));
      const rock = max(smoothstep(0.28, 0.5, steep.add(patchN.sub(0.5).mul(0.35))), smoothstep(0.74, 0.9, patchN).mul(0.6));
      const scree = smoothstep(0.12, 0.25, steep).mul(rock.oneMinus()).mul(smoothstep(0.45, 0.6, n10));
      const sandW = sandK.mul(rock.mul(0.7).oneMinus());
      const greenW = greenK.mul(rock.oneMinus()).mul(sandW.oneMinus());
      // The ground detail pictures (groundDetail.ts), at two sizes.
      const fd = float(1).sub(smoothstep(0.00008, 0.0004, px));
      const gA = fract(groundUV).mul(0.49).add(0.005);
      const gB = fract((mat2(0.8, 0.6, -0.6, 0.8) as N).mul(groundUV).mul(0.37).add(0.31)).mul(0.49).add(0.005);
      const gd = (o: N) => (texture(detailMap, gA.add(o)) as N).grad(dA, dA).rg.add((texture(detailMap, gB.add(o)) as N).grad(dB, dB).rg).mul(0.5);
      const tSoil = gd(vec2(0, 0));
      const tRock = gd(vec2(0.5, 0));
      const tSand = gd(vec2(0, 0.5));
      const tLitter = gd(vec2(0.5, 0.5));
      const soil = soil0.mul(mix(1, pow(tSoil.x.mul(2), 1.5).mul(smoothstep(0.6, 0.8, tSoil.y).mul(0.25).add(1)), fd));
      const gravel = gravel0.mul(mix(1, tSoil.x.mul(2.1), fd));
      const stone = stone0.mul(mix(1, pow(tRock.x.mul(2), 1.5), fd));
      const sandC = sand0.mul(mix(1, pow(tSand.x.mul(2), 1.3), fd));
      const grass = grass0.mul(mix(1, pow(tLitter.x.mul(2), 1.5), fd));
      const scrub = scrub0.mul(mix(1, tLitter.x.mul(2.2), fd));
      const g: N = soil.toVar();
      g.assign(mix(g, grass, greenW.mul(smoothstep(0.3, 0.6, n30.add(0.25)))));
      g.assign(mix(g, scrub, greenW.mul(smoothstep(0.62, 0.8, n10.mul(0.6).add(n3.mul(0.4)))).mul(0.85)));
      g.assign(mix(g, gravel, scree));
      g.assign(mix(g, sandC, sandW));
      g.assign(mix(g, stone, rock));
      const pl = max(dot(photo, vec3(0.33)), 1e-3);
      g.assign(mix(g, g.mul(clamp(photo.div(pl), 0.6, 1.5)), 0.45));
      const lit = clamp(dot(nrm, sunDirection), 0, 1);
      color.assign(mix(color, g.mul(lit.mul(0.9).add(0.45)), close.mul(0.9)));
    });
    return vec4(color.mul(tint), 1);
  })();
  return m;
}

/** sky.ts's dome in TSL: haze at the horizon, deeper overhead, the sun and its glow (no stars or moon yet). */
export function skyDomeMaterial(u: { zenith: { value: THREE.Color }; horizon: { value: THREE.Color }; sunDir: { value: THREE.Vector3 }; sunTint: { value: THREE.Color }; night: { value: number } }) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false });
  const zenith = shared(u.zenith, new THREE.Color());
  const horizon = shared(u.horizon, new THREE.Color());
  const sunDir = shared(u.sunDir, new THREE.Vector3());
  const sunTint = shared(u.sunTint, new THREE.Color());
  const night = shared(u.night, 0);
  const dir: N = varying(normalize(positionLocal));
  m.colorNode = Fn(() => {
    const d = normalize(dir);
    const up = clamp(d.y, -0.2, 1);
    const col: N = mix(horizon, zenith, pow(smoothstep(-0.02, 0.9, up), 0.6)).toVar();
    const s = max(dot(d, sunDir), 0);
    col.addAssign(sunTint.mul(pow(s, 12).mul(0.35).add(pow(s, 900).mul(6))).mul(night.oneMinus()));
    return vec4(col, 1);
  })();
  return m;
}
