// The ground on the WebGPU path (?webgpu): life.ts addLife and scene.ts
// holeUnder in TSL, with roads.ts ROAD_GLSL and borders.ts BORDER_GLSL.
//
// One difference by design: in life.ts the rivers' and lakes' branch
// declares its own `sea = 0.0`, which switches off everything in it that is
// multiplied by `sea` (sky reflection, glint, shallows, caustics,
// whitecaps, breakers, surf at the shore; the sea itself is water.ts). What
// it really draws is the waves' light on the rivers and lakes, so that is
// all this does there.
import * as THREE from "three/webgpu";
import { Fn, If, cameraPosition, clamp, cross, dFdx, dFdy, dot, float, fract, fwidth, ivec2, length, mat2, max, min, mix, normalize, positionWorld, pow, reflect, select, sin, smoothstep, texture, textureLoad, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { GROUND_TILE, groundDetailTexture, groundDetailUniforms } from "../groundDetail";
import { roadUniforms } from "../roads";
import { borderUniforms } from "../borders";
import { cloudDensity, noise, parting, shared, sharedTexture, skyAt, u, waves, type N } from "./common";

/** A finer level's mask (scene.ts holeUnder): which of its tiles are loaded. */
export type HoleMask = {
  mask: THREE.DataTexture;
  origin: THREE.Vector2;
  step: THREE.Vector2;
  size: THREE.Vector2;
  tiles: THREE.Vector2;
  tile: number;
};

const road = {
  on: shared(roadUniforms.roadOn, 0),
  wideBox: shared(roadUniforms.roadWideBox, new THREE.Vector4()),
  detailBox: shared(roadUniforms.roadDetailBox, new THREE.Vector4()),
};
const border = {
  on: shared(borderUniforms.borderOn, 0),
  wideBox: shared(borderUniforms.borderWideBox, new THREE.Vector4()),
  detailBox: shared(borderUniforms.borderDetailBox, new THREE.Vector4()),
};
/** Where `w` falls in a box (x0, z0, x1, z1), 0-1 inside. */
const inBox = (w: N, box: N): N => w.sub(box.xy).div(box.zw.sub(box.xy));
const inside01 = (p: N): N => p.x.greaterThan(0).and(p.x.lessThan(1)).and(p.y.greaterThan(0)).and(p.y.lessThan(1));

/**
 * The terrain's material: the map's photo with what makes it alive (cloud
 * shadows, the waves' light on rivers and lakes, the sea opening, dunes,
 * ripples, heat shimmer and swaying grass), the ground painted up close from
 * materials made in code (soil, limestone in strata, sand, grass, scrub,
 * gravel, with the ground detail pictures) lit by the sun of the hour, the
 * borders and roads of the year, all tinted by the hour. `hole`: a box not
 * drawn (the wide map under the detailed one); `under`: a finer level whose
 * loaded tiles this one leaves to it.
 */
export function groundNodeMaterial(opts: { map: THREE.Texture; kind: THREE.Texture; hole?: { min: [number, number]; max: [number, number] }; under?: HoleMask | null }) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const detailMap = (groundDetailUniforms.groundDetailMap.value ??= groundDetailTexture());
  const origin = shared(groundDetailUniforms.groundDetailOrigin, new THREE.Vector2());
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
    const h = opts.under;
    if (h) {
      const tiles = vec2(h.tiles);
      const at = (t: N) => {
        const inside = t.x.greaterThanEqual(0).and(t.y.greaterThanEqual(0)).and(t.x.lessThan(tiles.x)).and(t.y.lessThan(tiles.y));
        const c = ivec2(clamp(t, vec2(0), tiles.sub(1)));
        return inside.and((textureLoad(h.mask, c) as N).r.greaterThan(0.5));
      };
      const s = ground.sub(vec2(h.origin)).div(vec2(h.step));
      const size = vec2(h.size);
      If(s.x.greaterThanEqual(0).and(s.y.greaterThanEqual(0)).and(s.x.lessThanEqual(size.x)).and(s.y.lessThanEqual(size.y)), () => {
        const t = min(s, size.sub(0.001)).div(h.tile).floor();
        If(at(t), () => {
          const f = s.sub(t.mul(h.tile));
          const inset = 2;
          const edge = f.x
            .lessThan(inset)
            .and(at(t.sub(vec2(1, 0))).not())
            .or(f.x.greaterThan(h.tile - inset).and(at(t.add(vec2(1, 0))).not()))
            .or(f.y.lessThan(inset).and(at(t.sub(vec2(0, 1))).not()))
            .or(f.y.greaterThan(h.tile - inset).and(at(t.add(vec2(0, 1))).not()));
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
    const t: N = u.time;
    const photo: N = (texture(opts.map, uv()) as N).rgb;
    const kind: N = texture(opts.kind, uv());
    const color: N = photo.toVar();
    // Everything with derivatives first: WGSL takes them only outside branches.
    const px = max(length(fwidth(ground)), 1e-5);
    const nrm0: N = normalize(cross(dFdx(world) as N, dFdy(world) as N));
    const nrm: N = select(nrm0.y.lessThan(0), nrm0.negate(), nrm0);
    const dA = fwidth(groundUV).mul(0.49);
    const dB = fwidth(groundUV.mul(0.37)).mul(0.49);

    // Cloud shadows, drifting slowly from the west (a little offset from the
    // cloud itself, as the sun is not overhead).
    const cloud = smoothstep(0.55, 0.75, cloudDensity(ground.add(vec2(0.6, 0.4))));
    color.mulAssign(float(1).sub(cloud.mul(0.16)));
    const sea = smoothstep(0.07, 0.1, kind.r);
    const water = smoothstep(0.4, 0.6, kind.g);

    // Rivers and lakes: the waves' light moving on them.
    If(water.greaterThan(0.01), () => {
      const { normal } = waves(ground, px);
      const moving: N = color.mul(clamp(dot(normal, u.sunDirection), 0, 1).mul(0.2).add(0.9)).toVar();
      // The sky itself reflected (sky.ts skyEnvironment), more at grazing
      // angles, and the sun's glint on the ripples.
      const view = normalize(cameraPosition.sub(world));
      const fres = pow(float(1).sub(clamp(dot(normal, view), 0, 1)), 4);
      const r = reflect(view.negate(), normal);
      moving.assign(mix(moving, skyAt(r, float(1)), fres.mul(0.6).add(0.08)));
      moving.addAssign(u.sunColor.mul(pow(clamp(dot(r, u.sunDirection), 0, 1), 180).mul(0.8)));
      color.assign(mix(color, moving, water.mul(0.55)));
    });

    // The sea opened: wet sea floor between two walls of water, foam along them.
    If(u.partAmount.greaterThan(0.001).and(sea.greaterThan(0.01)), () => {
      const { d, half } = parting(ground);
      const floor_ = float(1).sub(smoothstep(half.mul(0.85), half, d));
      const seabed = vec3(0.3, 0.24, 0.15).mul(noise(ground.mul(40)).mul(0.15).add(0.85));
      color.assign(mix(color, seabed, floor_.mul(sea)));
      const foam = smoothstep(half.mul(0.7), half, d).mul(float(1).sub(smoothstep(half, half.mul(1.25), d)));
      color.assign(mix(color, vec3(0.85, 0.92, 0.95), foam.mul(sea).mul(u.partAmount)));
    });

    If(max(water, sea).lessThan(0.99), () => {
      const sv = kind.b.mul(2).sub(1);
      const sand = clamp(sv.negate().mul(1.6), 0, 1);
      const green = clamp(sv.mul(1.4), 0, 1);
      If(sand.greaterThan(0.02), () => {
        // Dunes across the wind (from the north-west), and fine ripples on them.
        const d = vec2(0.8, 0.6);
        const warp = noise(ground.mul(0.8)).mul(3);
        const dune = sin(dot(ground, d).mul(5).add(warp)).mul(0.5).add(0.5);
        const dunes = float(1).sub(smoothstep(0.08, 0.3, px));
        const rip = sin(dot(ground, d).mul(60).add(warp.mul(8)).add(noise(ground.mul(12)).mul(4))).mul(0.5).add(0.5);
        const ripples = float(1).sub(smoothstep(0.006, 0.025, px));
        // Heat: a faint brightness that wavers over the hot sand.
        const heat = noise(ground.mul(3).add(vec2(0, t.mul(0.3))));
        color.mulAssign(sand.mul(dune.sub(0.5).mul(0.16).mul(dunes).add(rip.sub(0.5).mul(0.12).mul(ripples)).add(heat.sub(0.5).mul(0.05))).add(1));
      });
      If(green.greaterThan(0.2), () => {
        // Grass swaying: waves of light moving with the wind.
        const sway = noise(ground.mul(5).add(vec2(t.mul(0.35), t.mul(0.15))));
        color.mulAssign(sway.sub(0.5).mul(0.08).mul(green).add(1));
      });
    });

    // Up close the photo is a blur: the ground is painted from materials
    // made in code, each chosen by the slope, by what the land is and by
    // noise, lit by the sun (or moon) of the hour.
    const close = float(1).sub(smoothstep(0.0008, 0.005, px));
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
      // A little of the photo's own hue, so regions keep their colour.
      const pl = max(dot(color, vec3(0.33)), 1e-3);
      g.assign(mix(g, g.mul(clamp(color.div(pl), 0.6, 1.5)), 0.45));
      const lit = clamp(dot(nrm, u.sunDirection), 0, 1);
      color.assign(mix(color, g.mul(lit.mul(0.9).add(0.45)), close.mul(0.9)));
    });

    // The borders of the year (borders.ts): a faint wash of each area's
    // colour and a thin line along its edge. Their masks have no mipmaps:
    // read at level 0, as WebGL does.
    If(border.on.greaterThan(0.5), () => {
      const bU = inBox(ground, border.detailBox);
      const bW = inBox(ground, border.wideBox);
      const bIn = inside01(bU);
      const at = { level: float(0) };
      const fill: N = select(bIn, sharedTexture(borderUniforms.borderFillDetail, bU, at), sharedTexture(borderUniforms.borderFillWide, bW, at));
      const line: N = select(bIn, sharedTexture(borderUniforms.borderLineDetail, bU, at), sharedTexture(borderUniforms.borderLineWide, bW, at));
      const land = float(1).sub(max(water, sea));
      const wash = fill.a.mul(mix(0.08, 0.18, land)).mul(smoothstep(0.001, 0.008, px));
      color.assign(mix(color, color.mul(0.6).add(fill.rgb.mul(0.55)), wash));
      const edge = smoothstep(0.15, 0.65, line.a).mul(smoothstep(0.0003, 0.002, px));
      color.assign(mix(color, mix(line.rgb, vec3(1), 0.15), edge.mul(0.85)));
    });

    // The roads of the year (roads.ts): a thin line one texel of the mask
    // wide; close in, the strips on the ground take over.
    If(road.on.greaterThan(0.5).and(max(water, sea).lessThan(0.5)), () => {
      const dU = inBox(ground, road.detailBox);
      const at = { level: float(0) };
      const rm: N = select(inside01(dU), sharedTexture(roadUniforms.roadDetail, dU, at), sharedTexture(roadUniforms.roadWide, inBox(ground, road.wideBox), at));
      const far = smoothstep(0.02, 0.2, px);
      const main = smoothstep(0.15, 0.6, rm.r).mul(far.mul(0.5).oneMinus());
      const track = smoothstep(0.15, 0.6, rm.g).mul(0.7).mul(far.oneMinus());
      const earth = vec3(0.55, 0.45, 0.32).mul(noise(ground.mul(3000)).mul(0.16).add(0.92));
      const stone = vec3(0.56, 0.54, 0.5).mul(noise(ground.mul(9000)).mul(0.3).add(0.85));
      const roadC = mix(earth, stone, smoothstep(0.5, 0.9, rm.b));
      const handOff = smoothstep(0.0025, 0.0035, px);
      color.assign(mix(color, roadC, max(main, track).mul(0.75).mul(handOff)));
    });

    return vec4(color.mul(u.tint), 1);
  })();
  return m;
}
