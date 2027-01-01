// The ground's node material: the painted map, the living ground (water,
// sand, flowers, cloud shadows: life.ts's uniforms), the holes under the
// finer levels (scene.ts holeMask), the roads (roads.ts) and the borders
// (territories.ts).
//
// One difference by design from the GLSL ground it replaced (WebGL, removed
// 2026-12-11): there the rivers' and lakes' branch declared its own
// `sea = 0.0`, which switches off everything in it that is
// multiplied by `sea` (sky reflection, glint, shallows, caustics,
// whitecaps, breakers, surf at the shore; the sea itself is water.ts). What
// it really draws is the waves' light on the rivers and lakes, so that is
// all this does there.
import * as THREE from "three/webgpu";
import { Fn, If, Loop, abs, bool, countTrailingZeros, uint, atan, attribute, uniform, uniformArray, batchIndirectIndex, cameraPosition, clamp, cos, cross, dFdx, dFdy, dot, float, floor, fract, fwidth, int, ivec2, length, log2, mat2, max, min, mix, renderGroup, normalize, positionGeometry, positionWorld, pow, reflect, select, sqrt, step, sin, smoothstep, texture, textureLoad, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { houseShade, noHouses } from "../houseShade";
import { shadowOrigin } from "./shadows";
import { NEAR_NIGHT } from "./streetShade";
import { GROUND_TILE, groundDetailSteps, groundDetailTexture, groundDetailUniforms, pavingCanvas } from "../groundDetail";
import { minimumCloudSample } from "../life";

/**
 * A drawn picture as a PBR set, for this path: grain (albedo) in R and height
 * in G as drawn, and in B, A the normal its height gives (x, z), worked out
 * once here. `cells` pictures a side, each wrapping on itself, so its
 * normals do too.
 */
function toPbr(source: HTMLCanvasElement, cells: 1, strength?: number): THREE.DataTexture;
function toPbr(source: HTMLCanvasElement, cells: 2, strength: number): THREE.DataArrayTexture;
function toPbr(source: HTMLCanvasElement, cells: number, strength = 6) {
  const W = source.width;
  const S = W / cells;
  const px = source.getContext("2d")!.getImageData(0, 0, W, W).data;
  const out = new Uint8Array(W * W * 4);
  // strength: how steep a step of the height makes the normal (pictures are
  // 3 m wide).
  // Wrap at each picture's own edges. The two neighbouring rows are the
  // same all the way across, even when the row crosses into another tile.
  const stride = W * 4;
  for (let y = 0; y < W; y++) {
    const above = y % S === 0 ? (S - 1) * stride : -stride;
    const below = y % S === S - 1 ? -(S - 1) * stride : stride;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const left = x % S === 0 ? (S - 1) * 4 : -4;
      const right = x % S === S - 1 ? -(S - 1) * 4 : 4;
      const hx = (px[o + 1 + right] / 255 - px[o + 1 + left] / 255) * strength;
      const hz = (px[o + 1 + below] / 255 - px[o + 1 + above] / 255) * strength;
      // Each tile wraps on its own, including at coarse mip levels.
      const dest = cells === 1 ? o : (((y >= S ? 2 : 0) + (x >= S ? 1 : 0)) * S * S + (y % S) * S + x % S) * 4;
      out[dest] = px[o];
      out[dest + 1] = px[o + 1];
      if (hx === 0 && hz === 0) {
        out[dest + 2] = out[dest + 3] = 128;
        continue;
      }
      const len = Math.hypot(hx, hz, 1);
      out[dest + 2] = Math.round((-hx / len / 2 + 0.5) * 255);
      out[dest + 3] = Math.round((-hz / len / 2 + 0.5) * 255);
    }
  }
  const t = cells === 1 ? new THREE.DataTexture(out, W, W) : new THREE.DataArrayTexture(out, S, S, cells * cells);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
/** The four ground pictures (groundDetail.ts), two by two, as a PBR set. */
let pbr: THREE.DataArrayTexture | null = null;
export function detailPbr() {
  // Steeper than the paving: the stones are domes a few levels of green high
  // (groundDetail.ts), and their sides should turn from the light.
  return (pbr ??= toPbr((groundDetailUniforms.groundDetailMap.value ??= groundDetailTexture()).image as HTMLCanvasElement, 2, 14));
}
/** The paving of the paved roads and streets (groundDetail.ts pavingCanvas), as a PBR set. */
let pavingPbr: THREE.DataTexture | null = null;
const paving = () => (pavingPbr ??= toPbr(pavingCanvas(), 1));
/** The ground's pictures made a step at a time while the map loads (scene.ts): together they were 150-330 ms of its opening task. */
export function* prepareGround() {
  yield* groundDetailSteps();
  yield;
  detailPbr();
  yield;
  pavingCanvas();
  yield;
  paving();
}
import { roadUniforms } from "../roads";
import { LIGHT_BALANCE } from "../sky";
import { territorySeam, territoryTextures, territoryUniforms } from "../territories";
import { TERRACE_STEP, fieldUniforms } from "../farmland";
import { METER } from "../units";
import { storyUniforms } from "../life";
import { weatherGround } from "./weather";
import { wadiWater } from "./wadis";
// The fields' mask is BUDGET.fieldMask texels a side (farmland.ts MASK).
import { BUDGET } from "../memory";
import { RIM, cloudDensity, drawnScale, hash, noise, parting, reliefOn, shadeStrength, shared, sharedTexture, skyAt, u, waves, type N } from "./common";
import { giGroundFactor, giGroundPixel } from "./gi"; // [gi hook, row 48]
import { OASIS_BEND } from "../campOasis";
import { REFLECT_BUILT, reflectUniforms } from "./reflections"; // [reflections hook, row 48]

/**
 * The ancient towns standing near the camera (scene.ts): x, z, reach and the
 * width of its fade, in world units; a negative reach is an empty slot. The
 * satellite photo shows the land as it is now, and a town of the Bible often
 * lies under a modern city (Nínive under Mosul, Damasco, Jope): there the
 * close-up ground takes its tint from natural soil instead of the photo's
 * grey of concrete and roofs.
 */
/** ?depurar: one part of the close-up ground off (1 the pictures, 2 the fine noise, 3 the whole close-up layer, 4 the rivers and lakes, 5 the territories' colours, 6 the far land's lift from low), to find where a look comes from. */
export const groundView = uniform(0).setGroup(renderGroup);
/** ?depurar: the close-up ground's relief by hand: x bump, y hollows' shade, z the pictures' contrast, w spare (1 = as drawn). */
export const soilTune = uniform(new THREE.Vector4(1, 1, 1, 1)).setGroup(renderGroup);
/** The least brightness of the far land seen from low (linear light): dark woods under a clear sky. */
const FAR_LAND = 0.075;
/** And of bare earth there, told by the photo's brown: as dark as woods, a plain (Sinar) ended in a black band under the sky. */
const FAR_EARTH = 0.15;
/**
 * How much of that lift, by the camera's height (world units): all of it near
 * the ground, none from 3 km up, and most again where countries are seen
 * whole (30-80 km): beside lands under a territory's pale colour, those with
 * none (Chipre, Creta, the islands) were nearly black. One number a picture,
 * not one a pixel.
 */
const farFromLow: N = uniform(0).setGroup(renderGroup).onRenderUpdate(((frame: { camera?: THREE.Camera }) => {
  const up = frame.camera?.matrixWorld.elements[13] ?? 1;
  return 1 - THREE.MathUtils.smoothstep(up, 0.05, 0.3) + 0.8 * THREE.MathUtils.smoothstep(up, 3, 8);
}) as never);
/** The least brightness of brown land now: bare earth's from low, the woods' from high up, where the map keeps its own darks. */
const farEarth: N = uniform(FAR_LAND).setGroup(renderGroup).onRenderUpdate(((frame: { camera?: THREE.Camera }) => THREE.MathUtils.lerp(FAR_EARTH, FAR_LAND, THREE.MathUtils.smoothstep(frame.camera?.matrixWorld.elements[13] ?? 1, 0.05, 0.3))) as never);
// All tiles see the same town list and soil values. Share their buffers
// across draws, as the lookup grids below already do.
export const TOWN_ZONES = 32;
export const townZones = uniformArray(Array.from({ length: TOWN_ZONES }, () => new THREE.Vector4(0, 0, -1, 1)), "vec4").setGroup(renderGroup);
/** Each zone's land as the country round it is (scene.ts): x how moist (0-1), y how sandy. */
export const townLand = uniformArray(Array.from({ length: TOWN_ZONES }, () => new THREE.Vector4(0.3, 0, 0, 0)), "vec4").setGroup(renderGroup);
/** How far past a zone's reach the photo's city grey is still taken out from afar (a modern city is larger than the town under it), and the width of its fade. */
const MODERN = { reach: 2500 * METER, fade: 6500 * METER };
/**
 * Which towns can colour a place: a grid over all the zones, a bit per zone
 * in each cell its colour reaches. A pixel asks only the towns of its cell
 * (most often none to three), not all 32 as it did three times over: that
 * was the dearest part of the ground's shader. Two grids: how far the soil
 * goes from afar (MODERN), and the trodden ground of the town itself.
 */
const ZONE_GRID = 32;
const zoneBits = uniformArray(Array.from({ length: (2 * ZONE_GRID * ZONE_GRID) / 4 }, () => new THREE.Vector4(0, 0, 0, 0)), "uvec4").setGroup(renderGroup) as N;
/** The grids' corner (x, z) and one over a cell's side, for each: far, near. */
const zoneBoxes: N[] = [0, 1].map(() => uniform(new THREE.Vector4(0, 0, 0, 0)).setGroup(renderGroup));
/** After `townZones` is written (scene.ts): the cells each zone reaches. */
export function gridZones() {
  const zones = townZones.array as THREE.Vector4[];
  const bits = new Uint32Array(2 * ZONE_GRID * ZONE_GRID);
  for (const far of [true, false]) {
    // As far as each zone has any effect in the shader, and a little more.
    const reach = (z: THREE.Vector4) => (far ? z.z + MODERN.reach + MODERN.fade : Math.max(z.z + z.w * 1.45, z.z * 1.1)) * 1.001 + 10 * METER;
    const box = new THREE.Box2();
    for (const z of zones) if (z.z >= 0) for (const k of [-1, 1]) box.expandByPoint(new THREE.Vector2(z.x + k * reach(z), z.y + k * reach(z)));
    const at = zoneBoxes[far ? 0 : 1].value as THREE.Vector4;
    if (box.isEmpty()) {
      at.set(0, 0, 0, 0);
      continue;
    }
    const cell = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / ZONE_GRID;
    at.set(box.min.x, box.min.y, 1 / cell, 1);
    const from = far ? 0 : ZONE_GRID * ZONE_GRID;
    // (Cells a hair larger than they are: the shader's sums are 32 bits.)
    const pad = cell * 0.01;
    zones.forEach((z, n) => {
      if (z.z < 0) return;
      const r = reach(z) + pad;
      const x = z.x - box.min.x;
      const y = z.y - box.min.y;
      for (let j = Math.max(0, Math.floor((y - r) / cell)); j <= Math.min(ZONE_GRID - 1, Math.floor((y + r) / cell)); j++)
        for (let i = Math.max(0, Math.floor((x - r) / cell)); i <= Math.min(ZONE_GRID - 1, Math.floor((x + r) / cell)); i++) {
          const dx = x - Math.min(Math.max(x, i * cell), (i + 1) * cell);
          const dy = y - Math.min(Math.max(y, j * cell), (j + 1) * cell);
          if (dx * dx + dy * dy <= r * r) bits[from + j * ZONE_GRID + i] |= 1 << n;
        }
    });
  }
  (zoneBits.array as THREE.Vector4[]).forEach((v, k) => v.set(bits[k * 4], bits[k * 4 + 1], bits[k * 4 + 2], bits[k * 4 + 3]));
}
/** Runs `body` for each town whose colour can reach `p`, in the zones' order. */
const zonesAt = (p: N, far: boolean, body: (zone: N, land: N) => void) => {
  const box = zoneBoxes[far ? 0 : 1];
  const c: N = p.sub(box.xy).mul(box.z).toVar();
  If(box.w.greaterThan(0.5).and(c.x.greaterThanEqual(0)).and(c.y.greaterThanEqual(0)).and(c.x.lessThan(ZONE_GRID)).and(c.y.lessThan(ZONE_GRID)), () => {
    const at: N = uint(c.y).mul(ZONE_GRID).add(uint(c.x)).add(uint(far ? 0 : ZONE_GRID * ZONE_GRID)).toVar();
    const left: N = zoneBits.element(at.shiftRight(uint(2))).element(at.bitAnd(uint(3))).toVar();
    (Loop as N)(left.notEqual(uint(0)), () => {
      const i: N = int(countTrailingZeros(left) as N).toVar();
      left.assign(left.bitAnd(left.sub(uint(1))));
      body((townZones.element(i) as N).toVar(), (townLand.element(i) as N).x);
    });
  });
};
/** Natural soil's hue: dry, and where the country round is green. */
const soilHue = (moist: N): N => mix(vec3(1.16, 0.98, 0.86), vec3(1.05, 1.04, 0.72), moist) as N;
/** How strongly wheels have worn a road's ruts here, and how far its two wheels run from its middle: a cart never keeps its line (x: the profile's shift, y: the depth). */
const wander = (groundN: N): N => vec2(noise(groundN.mul(800)).sub(0.5).mul(0.3).add(noise(groundN.mul(2600).add(5.7)).sub(0.5).mul(0.14)), smoothstep(0.15, 0.55, noise(groundN.mul(260).add(2.9))).mul(0.65).add(0.35)) as N;

/** Galilea's wooded hills (plantScatter.ts GALILEE_HILLS) in world units: where they begin, are whole, stop being whole and end, from west to east (x) and from north to south (z). */
export const hillsWest: N = uniform(new THREE.Vector4(-3, -2, -1, 0)).setGroup(renderGroup);
export const hillsNorth: N = uniform(new THREE.Vector4(-3, -2, -1, 0)).setGroup(renderGroup);

/** The middle of Elim's springs (campOasis.ts), world x, z. */
export const oasisMiddle: N = uniform(new THREE.Vector2(-1e4, -1e4)).setGroup(renderGroup);

/** The middle of Sinaí's mountains, world x, z: red granite, in no beds, near which the rock comes in softly at any distance. */
export const graniteMiddle: N = uniform(new THREE.Vector2(-1e4, -1e4)).setGroup(renderGroup);

/** Where the low shrubs stand as plants (groundCover.ts): the middle of their patch (x, z), how far it reaches, and how much of them shows. */
export const scrubRound: N = uniform(new THREE.Vector4(0, 0, 1, 0)).setGroup(renderGroup);

/** A finer level's mask (scene.ts holeUnder): which of its tiles are loaded. */
export type HoleMask = {
  mask: THREE.DataTexture;
  origin: THREE.Vector2;
  step: THREE.Vector2;
  size: THREE.Vector2;
  tiles: THREE.Vector2;
  tile: number;
};

// A tile's that has no finer level over it: nowhere (its size below zero).
const noMask = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
noMask.needsUpdate = true;
const NO_HOLE: HoleMask = { mask: noMask, origin: new THREE.Vector2(), step: new THREE.Vector2(1, 1), size: new THREE.Vector2(-1, -1), tiles: new THREE.Vector2(1, 1), tile: 1 };

/** A dirt road's half width in metres (roads.ts HALF_M.dirt). */
const ROAD_HALF_M = 3;
/** The rivers' colour on a clear day (sRGB #4a9fd0, as terrain.ts strokes them on the wide map). */
const RIVER_BLUE = vec3(0.0685, 0.3467, 0.6308);
/** The same from near (sRGB #7f8f76 and #3a7391). */
const RIVER_SHALLOW = vec3(0.212, 0.275, 0.181);
const RIVER_DEEP = vec3(0.042, 0.171, 0.283);
// The creative days (creation.ts): 1 is bare rock, 0 the land as it is.
const barren = shared(storyUniforms.barren, 0);
const road = {
  on: shared(roadUniforms.roadOn, 0),
  wideBox: shared(roadUniforms.roadWideBox, new THREE.Vector4()),
  detailBox: shared(roadUniforms.roadDetailBox, new THREE.Vector4()),
  wideRect: shared(roadUniforms.roadWideRect, new THREE.Vector4()),
  detailRect: shared(roadUniforms.roadDetailRect, new THREE.Vector4()),
  nearOn: shared(roadUniforms.roadNearOn, 0),
  nearBox: shared(roadUniforms.roadNearBox, new THREE.Vector4()),
  nearRect: shared(roadUniforms.roadNearRect, new THREE.Vector4()),
};
// The roads' mask before it is made: one empty texel.
const noRoads = new THREE.DataTexture(new Uint8Array(2), 1, 1, THREE.RGFormat);
noRoads.needsUpdate = true;
/** One texel of a roads' mask (roads.ts): main coverage, track, paved coverage. */
const unpackRoad = (t: N): N => {
  const r = t.r.mul(255).add(0.5).floor();
  const paved = step(127.5, r);
  const cov = r.sub(paved.mul(128)).div(127);
  return vec3(cov, t.g, cov.mul(paved));
};
const roadTexel = (c: N): N => unpackRoad((textureLoad(noRoads, c) as N).onRenderUpdate(() => roadUniforms.roadMask.value ?? noRoads));
/** One texel of the ring that follows the camera (roads.ts). */
// Four channels, as the ring has: three types the shader's reads by this
// stand-in, and a two-channel one left the streets (blue) always empty.
const noNearRoads = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
noNearRoads.needsUpdate = true;
/** The streets in the ring's blue channel: how far in from their edges (STREET_EDGE at the edge, 1 in the middle), and the share of it paved. */
const unpackStreet = (t: N): N => {
  const b = t.b.mul(255).add(0.5).floor();
  const paved = step(127.5, b);
  const cov = b.sub(paved.mul(128)).div(127);
  return vec2(cov, cov.mul(paved));
};
/** A street's value in the mask just inside its edge; what is left up to 1 tells how near its middle a point is. */
const STREET_EDGE = 0.6;
/** The ring's alpha: where across the nearest way (1 on its middle line). */
const acrossNearTexel = (c: N): N => vec3((textureLoad(noNearRoads, c) as N).onRenderUpdate(() => roadUniforms.roadNearMask.value ?? noNearRoads).a);
/** A mask at `dU` (0-1) of a region whose texels are `rect` (x, y, w, h), blended by hand (it is packed). */
const roadAt = (dU: N, rect: N, texel: (c: N) => N = roadTexel, blend = (a: N, b: N, c: N, d: N, f: N): N => mix(mix(a, b, f.x), mix(c, d, f.x), f.y)): N => {
  const q = rect.xy.add(dU.mul(rect.zw)).sub(0.5);
  const i = floor(q);
  const f = q.sub(i);
  const lo = rect.xy;
  const hi = rect.xy.add(rect.zw).sub(1);
  const a: N = clamp(i, lo, hi);
  const b: N = clamp(i.add(1), lo, hi);
  const at = (x: N, y: N) => texel(ivec2(vec2(x, y)));
  return blend(at(a.x, a.y), at(b.x, a.y), at(a.x, b.y), at(b.x, b.y), f);
};
/** A texel of the ring, all it holds. */
const ringTexel = (c: N): N => {
  const t: N = ((textureLoad(noNearRoads, c) as N).onRenderUpdate(() => roadUniforms.roadNearMask.value ?? noNearRoads) as N).toVar();
  return { ways: unpackRoad(t), across: t.a, streets: unpackStreet(t) };
};
const ringBlend = (a: N, b: N, c: N, d: N, f: N): N => {
  const of = (k: string): N => mix(mix(a[k], b[k], f.x), mix(c[k], d[k], f.x), f.y);
  return { ways: of("ways"), across: of("across"), streets: of("streets") };
};
const housesNow = {
  map: () => houseShade.map.value ?? noHouses,
  box: shared(houseShade.box, new THREE.Vector4()),
  base: shared(houseShade.base, 0),
};
/**
 * The houses' shade on the ground at a point (x: the share of the key light
 * left, y: of the sky's), out of their picture (houseShade.ts): whether the
 * shade over it reaches this high, and how closed in the place is (a blurred
 * copy of what stands there).
 */
const housesShade = Fn(([ground, y, px]: N[]): N => {
  const left: N = vec2(1).toVar();
  const at: N = ground.sub(housesNow.box.xy).div(housesNow.box.z).toVar();
  const rim: N = min(min(at.x, at.x.oneMinus()), min(at.y, at.y.oneMinus())).toVar();
  const k: N = housesNow.box.w.mul(smoothstep(0, 0.12, rim)).mul(smoothstep(0.0001, 0.0002, px).oneMinus()).toVar();
  If(k.greaterThan(0.01), () => {
    const read = (level: number): N => ((texture(noHouses, at) as N).level(float(level)) as N).onRenderUpdate(housesNow.map);
    const over: N = read(0).toVar();
    const high: N = y.sub(housesNow.base).div(METER);
    const hidden: N = smoothstep(-0.1, 0.5, over.r.div(max(over.g, 0.02)).sub(high)).mul(smoothstep(0.25, 0.75, over.g));
    const closed: N = smoothstep(0.1, 0.85, read(2.6).b);
    left.assign(vec2(hidden.mul(k).mul(shadeStrength).mul(0.85).oneMinus(), closed.mul(k).mul(0.42).oneMinus()));
  });
  return left;
});
/**
 * Draws the roads' mask (roads.ts): each
 * stretch a quad whose texels get the coverage of a soft line, packed with
 * its kind, kept where larger (max blending).
 */
export function roadMaskNodeMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, fog: false });
  m.toneMapped = false;
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.MaxEquation;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneFactor;
  const seg: N = attribute("aSeg", "vec4");
  const info: N = attribute("aInfo", "vec4");
  const clip: N = attribute("aClip", "vec4");
  const p: N = varying(positionGeometry.xy as N);
  const ab = seg.zw.sub(seg.xy);
  const t = clamp(dot(p.sub(seg.xy), ab).div(max(dot(ab, ab), 1e-6)), 0, 1);
  const d = length(p.sub(seg.xy).sub(ab.mul(t)));
  // (`info.w`: how much weaker a way narrower than its texels is painted: roads.ts `faint`.)
  const cov: N = clamp(info.x.add(0.5).sub(d), 0, 1).mul(info.w.oneMinus());
  const inside: N = p.x.greaterThanEqual(clip.x).and(p.y.greaterThanEqual(clip.y)).and(p.x.lessThanEqual(clip.z)).and(p.y.lessThanEqual(clip.w));
  m.maskNode = inside.and(cov.greaterThanEqual(0.5 / 127));
  // Kinds: 0 dirt road, 1 paved road (red, with its bit), 2 track (green),
  // 3 earth street, 4 paved street (blue, with its bit; only the ring's
  // target has the channel), 5 ground trodden bare round a hamlet's houses (green: a
  // patch with a ragged edge, its outline from a seed).
  const kind = info.y;
  const packed = (pavedPast: number) => cov.mul(127).add(0.5).floor().add(select(kind.greaterThan(pavedPast), float(128), float(0))).div(255);
  const r = select(kind.lessThan(1.5), packed(0.5), float(0));
  const q = p.sub(seg.xy.add(seg.zw).mul(0.5));
  const turn = atan(q.y, q.x);
  const lobes = sin(turn.mul(3).add(info.z)).mul(0.1).add(sin(turn.mul(7).add(info.z.mul(2.3))).mul(0.07)).add(sin(turn.mul(13).add(info.z.mul(5.1))).mul(0.04));
  const patch = clamp(info.x.mul(lobes.add(0.82)).sub(d).div(info.x.mul(0.25)), 0, 1);
  const patched = kind.greaterThan(4.5);
  const g = select(patched, patch, select(kind.greaterThan(1.5).and(kind.lessThan(2.5)), cov, float(0)));
  // Alpha (the ring only): where across the way, 1 on its middle line, 0 at
  // its edges. Max blending keeps the nearest middle where ways meet. The
  // ground paints wheel ruts, a crown and kerbs by it.
  const across = clamp(float(1).sub(d.div(max(info.x, 0.5))), 0, 1);
  const street = cov.mul(across.mul(1 - STREET_EDGE).add(STREET_EDGE)).mul(127).add(0.5).floor();
  // (Its bit only where it covers half of the texel: with it a faint edge beat
  // the earth street that ran into it, and left a notch between the two.)
  const b = select(kind.greaterThan(2.5).and(patched.not()), street.add(select(kind.greaterThan(3.5).and(cov.greaterThanEqual(0.5)), float(128), float(0))).div(255), float(0));
  // A trodden patch: between the ruts and the crown, so neither is painted.
  m.colorNode = vec4(r, g, b, select(patched, step(0.01, patch).mul(0.7), across));
  return m;
}
const field = {
  on: shared(fieldUniforms.fieldOn, 0),
  box: shared(fieldUniforms.fieldBox, new THREE.Vector4()),
  meters: shared(fieldUniforms.fieldMeters, 1),
  season: shared(fieldUniforms.fieldSeason, 0.45),
  texel: shared(fieldUniforms.fieldTexel, 1),
};
const terr = {
  on: shared(territoryUniforms.territoryOn, 0),
  mode: shared(territoryUniforms.territoryMode, 0),
  above: shared(territoryUniforms.territoryAbove, 1),
  wideBox: shared(territoryUniforms.territoryWideBox, new THREE.Vector4()),
  detailBox: shared(territoryUniforms.territoryDetailBox, new THREE.Vector4()),
  size: shared(territoryUniforms.territorySize, new THREE.Vector4()),
  seamA: shared(territorySeam.first, new THREE.Vector4()),
  seamB: shared(territorySeam.second, new THREE.Vector4()),
  seamOf: shared(territorySeam.of, new THREE.Vector2()),
};
// The id textures and the palette live as long as the page (territories.ts):
// read texel by texel, one binding each however many reads.
const wideIdsT: N = texture(territoryTextures.wide as unknown as THREE.Texture);
const detailIdsT: N = texture(territoryTextures.detail as unknown as THREE.Texture);
const paletteT: N = texture(territoryTextures.palette as unknown as THREE.Texture);
/** Where `w` falls in a box (x0, z0, x1, z1), 0-1 inside. */
const inBox = (w: N, box: N): N => w.sub(box.xy).div(box.zw.sub(box.xy));
const inside01 = (p: N): N => p.x.greaterThan(0).and(p.x.lessThan(1)).and(p.y.greaterThan(0)).and(p.y.lessThan(1));

/**
 * The terrain's material: the map's photo with what makes it alive (cloud
 * shadows, the waves' light on rivers and lakes, the sea opening, dunes,
 * ripples, heat shimmer and swaying grass), the ground painted up close from
 * materials made in code (soil, limestone in strata, sand, grass, scrub,
 * gravel, with the ground detail pictures) lit by the sun of the hour, the
 * borders and roads of the year, all tinted by the hour. `shadow`: the
 * key light's cascaded shadows (shadows.ts), which darken only the light
 * from the sun (or moon): the sky's light stays. `hole`: a box not
 * drawn (the wide map under the detailed one); `under`: a finer level whose
 * loaded tiles this one leaves to it. `rim`: the box the map ends at, and
 * the horizon's colour now, which the ground goes into there.
 */
export function groundNodeMaterial(opts: { map: THREE.Texture; kind: THREE.Texture; normals?: THREE.Texture | null; photo?: boolean; hole?: { min: [number, number]; max: [number, number] }; rim?: { min: [number, number]; max: [number, number]; horizon: THREE.Color }; under?: HoleMask | null; shadow?: THREE.Node | null; perTile?: boolean; layers?: () => { map: THREE.Texture; kind: THREE.Texture; normals: THREE.Texture | null } | null }) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  // `perTile`: one material for every streamed tile of both levels, each mesh
  // bringing its own pictures and its own hole (`userData.ground`, read per object). Building
  // this material's shader takes ~25 ms of the main thread, and tiles come
  // and go as the camera turns: a material per tile rebuilt it for each.
  // The textures sit in the per-object bind group, so each mesh keeps its own.
  type Tile = { map: THREE.Texture; kind: THREE.Texture; normals: THREE.Texture | null; under?: HoleMask | null };
  // `layers`: the tiles drawn together (terrainBatch.ts), their pictures
  // layers of texture arrays, the layer being the piece's instance.
  const tileTexture = (t: THREE.Texture, key: "map" | "kind" | "normals"): N => {
    const layered = opts.layers;
    if (layered) return (texture(t, uv()) as N).depth(int(batchIndirectIndex)).onRenderUpdate(() => layered()?.[key] ?? t);
    const node: N = texture(t, uv());
    return opts.perTile ? node.onObjectUpdate(({ object }: N) => ((object.userData.ground as Tile | undefined)?.[key] ?? t)) : node;
  };
  const detailMap = detailPbr();
  const origin = shared(groundDetailUniforms.groundDetailOrigin, new THREE.Vector2());
  const world: N = positionWorld;
  const ground = world.xz;

  // The ground's place measured from near the camera, taken in the vertex
  // stage (groundDetail.ts groundNoiseOrigin). Far from the map's origin
  // (Nínive, ~750 km out) a world position keeps only ~8 cm in 32 bits,
  // less than a pixel up close: its noise broke into blocks, and the slope
  // and pixel size worked out from it per pixel came out random, which
  // strewed steep-rock speckle over flat ground. Precise anywhere.
  const noiseOrigin = shared(groundDetailUniforms.groundNoiseOrigin, new THREE.Vector2());
  // Measured from the camera, for what is worked out from its steps from
  // pixel to pixel: `groundN` is up to five units from its origin, half a
  // centimetre in 32 bits, which is a pixel's own size near the viewer. The
  // slope pointed anywhere there: white specks of rock and of light on the earth.
  const viewer: N = opts.shadow ? shadowOrigin : cameraPosition;
  const here: N = varying(positionWorld.sub(viewer));
  // (Worked out from `here`: a position of its own for each pixel cost some 0.1 ms at 4K.)
  const groundN: N = here.xz.add(viewer.xz.sub(noiseOrigin));

  // The finer level a mesh leaves its hole for: the material's own, or each tile's.
  const holeOf = (object: THREE.Object3D) => (object.userData.ground as Tile | undefined)?.under ?? NO_HOLE;
  const holeNow = !opts.perTile
    ? opts.under && {
        mask: (c: N): N => textureLoad(opts.under!.mask, c),
        origin: vec2(opts.under.origin) as N,
        step: vec2(opts.under.step) as N,
        size: vec2(opts.under.size) as N,
        tiles: vec2(opts.under.tiles) as N,
        tile: float(opts.under.tile) as N,
      }
    : {
        mask: (c: N): N => (textureLoad(noMask, c) as N).onObjectUpdate(({ object }: N) => holeOf(object).mask),
        origin: (uniform(new THREE.Vector2()) as N).onObjectUpdate(({ object }: N) => holeOf(object).origin),
        step: (uniform(new THREE.Vector2()) as N).onObjectUpdate(({ object }: N) => holeOf(object).step),
        size: (uniform(new THREE.Vector2()) as N).onObjectUpdate(({ object }: N) => holeOf(object).size),
        tiles: (uniform(new THREE.Vector2()) as N).onObjectUpdate(({ object }: N) => holeOf(object).tiles),
        tile: (uniform(1) as N).onObjectUpdate(({ object }: N) => holeOf(object).tile),
      };
  // Where this map leaves the ground to another.
  const keep = Fn(() => {
    const k: N = float(1).toVar();
    if (opts.hole) {
      const lo = vec2(...opts.hole.min);
      const hi = vec2(...opts.hole.max);
      If(ground.x.greaterThan(lo.x).and(ground.x.lessThan(hi.x)).and(ground.y.greaterThan(lo.y)).and(ground.y.lessThan(hi.y)), () => {
        k.assign(0);
      });
    }
    const h = holeNow;
    if (h) {
      const tiles = h.tiles;
      const at = (t: N) => {
        const inside = t.x.greaterThanEqual(0).and(t.y.greaterThanEqual(0)).and(t.x.lessThan(tiles.x)).and(t.y.lessThan(tiles.y));
        const c = ivec2(clamp(t, vec2(0), tiles.sub(1)));
        return inside.and(h.mask(c).r.greaterThan(0.5));
      };
      const s = ground.sub(h.origin).div(h.step);
      const size = h.size;
      If(s.x.greaterThanEqual(0).and(s.y.greaterThanEqual(0)).and(s.x.lessThanEqual(size.x)).and(s.y.lessThanEqual(size.y)), () => {
        const t = min(s, size.sub(0.001)).div(h.tile).floor();
        If(at(t), () => {
          const f = s.sub(t.mul(h.tile));
          const inset = 2;
          const edge = f.x
            .lessThan(inset)
            .and(at(t.sub(vec2(1, 0))).not())
            .or(f.x.greaterThan(h.tile.sub(inset)).and(at(t.add(vec2(1, 0))).not()))
            .or(f.y.lessThan(inset).and(at(t.sub(vec2(0, 1))).not()))
            .or(f.y.greaterThan(h.tile.sub(inset)).and(at(t.add(vec2(0, 1))).not()));
          If(edge.not(), () => {
        k.assign(0);
      });
        });
      });
    }
    return k.greaterThan(0.5);
  });
  // [reflections hook, row 48] In the water's mirror (webgpu/reflections.ts):
  // drawn, and cut away below the water's plane while the mirror is drawn.
  // (Without the mirror, as on the phones, the mask is as it was.)
  m.maskNode = REFLECT_BUILT ? keep().and(world.y.greaterThan(reflectUniforms.clipY)) : keep();
  m.userData.reflect = true;
  // What casts the ground's shadows (shadows.ts): its shape and holes only.
  // The ground itself reads the shadow maps in its colour, which a shadow
  // pass evaluates too (for alpha): it can't draw into the maps it reads.
  if (opts.shadow) {
    const caster = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    caster.maskNode = keep();
    m.userData.caster = caster;
    // The ground has no normals, so three's normal offset does nothing: it
    // would shade itself in fine stripes ("acne"). The point looked up is
    // moved off the ground along its own face (from the derivatives) by
    // about a texel of the cascade it falls in, which grows
    // with the distance from the camera (a cascade's texel is about 2.2 /
    // 1024 of its far end). No more: a house 4 m tall must still shade the
    // point under it.
    // (All of it measured from the camera: `here`.)
    const face: N = normalize(cross(dFdx(here) as N, dFdy(here) as N));
    const up: N = select(face.y.lessThan(0), face.negate(), face);
    m.userData.shadowFrom = here.add(up.mul(max(0.1 * METER, length(here).mul(0.0025))));
  }

  // The detail pictures are measured from near the camera, in the vertex
  // stage where the world position is still precise.
  const groundUV: N = varying(positionWorld.xz.sub(origin).div(GROUND_TILE));

  m.colorNode = Fn(() => {
    const t: N = u.time;
    const photo: N = tileTexture(opts.map, "map").rgb;
    const kind: N = tileTexture(opts.kind, "kind");
    const color: N = photo.toVar();
    // Everything with derivatives first: WGSL takes them only outside branches.
    // (In the canvas's pixels, whatever the picture's scale: `drawnScale`.)
    const px = max(length(fwidth(here.xz)).mul(drawnScale), 1e-5);
    const nrm0: N = normalize(cross(dFdx(here) as N, dFdy(here) as N));
    const nrm: N = select(nrm0.y.lessThan(0), nrm0.negate(), nrm0);
    // Hardware wrapping keeps the UVs continuous across each repeat.
    // The sampler sees both axes at a slant and never reads the next
    // soil's edge. Keep the turned UV independent of the layer weights.
    const turned: N = (mat2(0.8, 0.6, -0.6, 0.8) as N).mul(groundUV).mul(0.37).add(0.31);
    // How much of the key light reaches here (1 without shadows).
    const sun: N = opts.shadow ? float((opts.shadow as N).r).toVar() : float(1);
    // The fields' terraces: how many walls a pixel spans.
    const fieldDl: N = float(0).toVar();
    fieldDl.assign(fwidth(world.y).mul(field.meters).div(TERRACE_STEP));

    // Cloud shadows, drifting slowly from the west (a little offset from the
    // cloud itself, as the sun is not overhead); gone with their clouds
    // from atlas heights (scene.ts cloudShade).
    const cloud: N = float(0).toVar();
    // cloudDensity blends two samples, then adds 0.6 * (weather - 0.5)
    // and the bias. In a storm even the lightest possible patch may have
    // full shade. Skip all five reads only when the result is certain.
    const fullShade = 0.75 + 0.3 - 1.6 * minimumCloudSample() + 0.0001;
    If(u.cloudBias.greaterThanEqual(fullShade), () => {
      cloud.assign(1);
    }).ElseIf(u.cloudShade.greaterThan(0), () => {
      cloud.assign(smoothstep(0.55, 0.75, cloudDensity(ground.add(vec2(0.6, 0.4)))));
    });
    const cloudLight: N = float(1).sub(cloud.mul(0.16).mul(u.cloudShade)).toVar();
    color.mulAssign(cloudLight);
    const sea = smoothstep(0.07, 0.1, kind.r);
    // The rivers' G is a distance to the bank, a half on it (terrain.ts
    // riversInto): the edge is drawn about a pixel wide at any zoom.
    const bankW = clamp(fwidth(kind.g).mul(0.75), 0.01, 0.2);
    const water = smoothstep(bankW.oneMinus().sub(0.5), bankW.add(0.5), kind.g).mul(select(groundView.equal(4), float(0), float(1))).toVar();
    // Within the nearest town, the close layer replaces the entire
    // photo, including its hue. The ragged edge can reach 0.45 of the
    // fade width inwards. Leave a small margin for rounding.
    const nearest: N = townZones.element(0);
    const covered: N = px.lessThan(0.0008).and(groundView.notEqual(3))
      .and(max(water, sea).lessThan(0.5))
      .and(length(ground.sub(nearest.xy)).lessThan(nearest.z.sub(nearest.w.mul(0.451)))).toVar();
    // The far land from low over the ground or the sea. The painted map's
    // bytes are linear light read as sRGB (terrain.ts paint, scene.ts
    // texture), so all of it is drawn darker than the photo: right for the
    // map from above, whose look was set with it, but a hill on the horizon
    // came out black, a flat band behind every boat, beside near ground
    // painted at its true brightness. From low the dark is lifted to a
    // wooded hill's, its hue the photo's own (the root undoes the second
    // decoding). Only the dark: the root also pales a colour, and the bright
    // plains and Moab, which need no lift, came out greyer. The shore's samples
    // that the photo calls sea are land too where they stand over it (near
    // ones as well: the close-up ground is not painted on them).
    // `level`: what the photo is multiplied by to be as level ground would be
    // in it, without the relief shading painted into it. Judged by the photo
    // as it is, a slope painted in shade was lifted as if it were dark woods,
    // and once its shade was taken out (below) it came out pale: the hills'
    // south-east sides glowed.
    const liftFar = (level: N) => {
      If(farFromLow.greaterThan(0.001), () => {
        const fromLow = farFromLow.mul(max(smoothstep(0.0008, 0.005, px), sea)).mul(select(groundView.equal(6), float(0), float(1)));
        const flat: N = max(photo.mul(level), vec3(0.0004)).toVar();
        const hue: N = sqrt(flat).toVar();
        const lum: N = dot(flat, vec3(0.3, 0.59, 0.11)).toVar();
        const least: N = mix(FAR_LAND, farEarth, smoothstep(1.03, 1.2, hue.r.div(max(hue.g, 0.001))));
        const lifted = hue.mul(sqrt(lum.mul(lum).add(least.mul(least))).div(dot(hue, vec3(0.3, 0.59, 0.11)))).mul(cloudLight);
        const dark = smoothstep(0.05, 0.15, lum).oneMinus();
        const land = max(float(1).sub(max(water, sea)), step(2 * METER, world.y));
        color.assign(mix(color, lifted.div(level), fromLow.mul(land).mul(dark)));
        // The wide map's rivers are strokes of the atlas's clear blue in the
        // photo itself (terrain.ts kindRiver), kilometres wide: to be read
        // from above, but behind Babilonia by night a blue smear lay on the
        // plain. From low they are water far off, hardly told from the land.
        const stroke = smoothstep(1.4, 2.2, photo.b.div(max(photo.r, 0.01))).mul(step(0.1, kind.g)).mul(max(water, sea).oneMinus());
        color.assign(mix(color, vec3(0.1, 0.115, 0.11), stroke.mul(smoothstep(0.05, 0.3, cameraPosition.y).oneMinus()).mul(0.9)));
      });
    };

    // Lit by the hour: the relief shading painted into the photo (from a
    // fixed light in the north-west) is taken out again, and the hills are
    // lit by the sun where it is now (the moon at night, a story's sun held
    // still), with the sky's own colour in the shadows. With the sun in the
    // north-west the map looks as it always did.
    const demN: N = nrm.toVar();
    // [gi hook, row 48] The light of the land (webgpu/gi.ts): a factor on the
    // sky's (ambient) light, the same for the relit photo, the close-up
    // ground and the fields.
    const giK: N = vec3(1).toVar();
    if (opts.normals) {
      const nm: N = tileTexture(opts.normals, "normals");
      const nx = nm.r.mul(2).sub(1);
      const nz = nm.g.mul(2).sub(1);
      const ny = sqrt(max(0, float(1).sub(nx.mul(nx)).sub(nz.mul(nz))));
      demN.assign(normalize(vec3(nx, ny, nz)));
      // The relief shading painted into the colours (terrain.ts paint: from
      // the north-west, 45° up), worked out again from the normal, as paint
      // did, so it can be taken out.
      const shade = max(0, nx.mul(-0.5).sub(nz.mul(0.5)).add(ny.mul(Math.SQRT1_2)));
      const painted = opts.photo === false ? min(1.3, shade.mul(0.74 / Math.SQRT1_2).add(0.32)) : min(1.25, shade.mul(0.62 / Math.SQRT1_2).add(0.5));
      const baked = max(painted, 0.2);
      const land = giGroundPixel(demN, ground);
      // The fields and near ground need the probes even where the photo
      // is hidden. Assign before the branch so TSL emits it here.
      giK.assign(land.factor);
      If(covered.not(), () => {
        const levelShade = opts.photo === false ? 1.06 : 1.12;
        liftFar(mix(float(levelShade).div(baked), float(1), max(water, sea)).toVar());
        const skyLight: N = skyAt(land.skyNormal, float(6));
        const hue = skyLight.div(max(dot(skyLight, vec3(0.33)), 1e-3)).clamp(0.5, 1.6);
        const light = mix(vec3(1), hue, 0.3).mul(0.5).mul(giK).mul(u.skyK).add(max(dot(demN, u.sunDirection), 0).mul(0.877).mul(u.sunK).mul(sun));
        color.assign(mix(color, color.div(baked).mul(light), float(1).sub(max(water, sea))));
      });
    } else {
      giK.assign(giGroundFactor(nrm, ground));
      liftFar(float(1));
    }

    If(covered.not(), () => {
      // Far off, the photo's modern city: its grey takes the soil's colour of
      // the country round (close up the ground does it by itself, below).
      const most = max(color.r, max(color.g, color.b));
      const least = min(color.r, min(color.g, color.b));
      const grey = max(smoothstep(0.5, 0.3, most.sub(least).div(max(most, 1e-3))), smoothstep(-0.02, 0.06, color.b.sub(color.r).div(max(most, 1e-3)))).mul(max(water, sea).oneMinus());
      If(grey.greaterThan(0.02), () => {
        const near: N = float(0).toVar();
        const moist: N = float(0).toVar();
        zonesAt(ground, true, (z, land) => {
          const k = smoothstep(z.z.add(MODERN.reach + MODERN.fade), z.z.add(MODERN.reach), length(ground.sub(z.xy))).mul(step(0, z.z)).toVar();
          moist.assign(mix(moist, land, step(near, k).mul(step(1e-4, k))));
          near.assign(max(near, k));
        });
        const lum = dot(color, vec3(0.3, 0.59, 0.11));
        const patches = noise(groundN.mul(14)).mul(0.6).add(noise(groundN.mul(45)).mul(0.4));
        const soil = mix(vec3(1.5, 0.89, 0.48), vec3(1.05, 1.06, 0.5), clamp(moist.add(patches.sub(0.5).mul(0.6)), 0, 1)).mul(lum).mul(patches.mul(0.3).add(0.85));
        color.assign(mix(color, soil, grey.mul(near).mul(0.92)));
      });
    });

    // Galilea's hills: the photo there is bare red-brown with lime-green
    // forests planted on some tops, each ending in a hard line. Under the
    // woods that stand there on the map both turn to the one olive green of
    // grass and scrub, in patches; the photo's light and dark stay.
    const hills = smoothstep(hillsWest.x, hillsWest.y, ground.x)
      .mul(smoothstep(hillsWest.z, hillsWest.w, ground.x).oneMinus())
      .mul(smoothstep(hillsNorth.x, hillsNorth.y, ground.y))
      .mul(smoothstep(hillsNorth.z, hillsNorth.w, ground.y).oneMinus())
      .mul(max(water, sea).oneMinus())
      .toVar();
    const glade: N = float(0).toVar();
    If(hills.greaterThan(0.01), () => {
      glade.assign(noise(groundN.mul(22)).mul(0.55).add(noise(groundN.mul(75)).mul(0.45)));
      const lum = dot(color, vec3(0.3, 0.59, 0.11));
      const olive = mix(vec3(1.24, 0.98, 0.52), vec3(0.93, 1.08, 0.46), smoothstep(0.3, 0.62, glade));
      color.assign(mix(color, olive.mul(lum), hills.mul(0.72)));
    });

    // Elim's springs: damp green ground along the bed they come up in
    // (campOasis.ts oasisGreen has the same line).
    const oasis: N = float(0).toVar();
    const fromOasis = ground.sub(oasisMiddle).div(METER).toVar();
    If(length(fromOasis).lessThan(140), () => {
      const bed = abs(fromOasis.y.sub(sin(fromOasis.x.mul(OASIS_BEND)).mul(24)));
      const out = max(bed, abs(fromOasis.x).sub(44)).add(noise(groundN.mul(900)).sub(0.5).mul(16)).add(noise(groundN.mul(3100)).sub(0.5).mul(7));
      oasis.assign(smoothstep(12, 34, out).oneMinus());
      color.assign(mix(color, mix(vec3(0.17, 0.2, 0.07), vec3(0.24, 0.24, 0.1), noise(groundN.mul(1700))), oasis.mul(0.85)));
    });

    // The rivers' own blue: the photo under them is of the land. (Lakes are
    // painted their own colour, and marked in R.)
    // From near: silty shallows along the bank, deeper toward the middle. From
    // afar one clear blue, to be read as a river.
    const bed: N = mix(mix(RIVER_SHALLOW, RIVER_DEEP, smoothstep(0.5, 0.6, kind.g)), RIVER_BLUE, smoothstep(0.001, 0.006, px).mul(0.75));
    color.assign(mix(color, bed, water.mul(smoothstep(0.01, 0.03, kind.r).oneMinus())));

    // Rivers and lakes: the waves' light moving on them. Their painted blue
    // is a clear day's, and it is not relit as the land is: with the sun gone
    // (cover, dusk, night) the water shows little of its own colour and
    // mostly the sky's, as the lakes' own surfaces do (webgpu/water.ts).
    // `sunless`: 0 in clear sunshine, 1 under a grey deck or at night.
    If(water.greaterThan(0.01), () => {
      const { normal } = waves(ground, px);
      const sunless = u.skyK.sub(LIGHT_BALANCE.sky).div(1 - LIGHT_BALANCE.sky).clamp(0, 1).toVar();
      const moving: N = color.mul(clamp(dot(normal, u.sunDirection), 0, 1).mul(0.2).add(0.9)).mul(mix(float(1), float(0.3), sunless)).toVar();
      // The sky itself reflected (sky.ts skyEnvironment), more at grazing
      // angles, and the sun's glint on the ripples.
      const view = normalize(cameraPosition.sub(world));
      const fres = pow(float(1).sub(clamp(dot(normal, view), 0, 1)), 4);
      const r = reflect(view.negate(), normal);
      moving.assign(mix(moving, skyAt(r, float(1)), fres.mul(0.6).add(mix(float(0.08), float(0.35), sunless))));
      moving.addAssign(u.sunColor.mul(pow(clamp(dot(r, u.sunDirection), 0, 1), 180).mul(0.8)));
      color.assign(mix(color, moving, water.mul(mix(float(0.55), float(1), sunless))));
    });

    // The sea opened: wet sea floor between two walls of water, foam along them.
    If(u.partAmount.greaterThan(0.001).and(sea.greaterThan(0.01)), () => {
      const { d, half } = parting(ground);
      const floor_ = float(1).sub(smoothstep(half.mul(0.85), half, d));
      const seabed = vec3(0.3, 0.24, 0.15).mul(noise(groundN.mul(40)).mul(0.15).add(0.85));
      color.assign(mix(color, seabed, floor_.mul(sea)));
      const foam = smoothstep(half.mul(0.7), half, d).mul(float(1).sub(smoothstep(half, half.mul(1.25), d)));
      color.assign(mix(color, vec3(0.85, 0.92, 0.95), foam.mul(sea).mul(u.partAmount)));
    });

    If(covered.not().and(max(water, sea).lessThan(0.99)), () => {
      const sv = kind.b.mul(2).sub(1);
      const sand = clamp(sv.negate().mul(1.6), 0, 1);
      const green = clamp(sv.mul(1.4), 0, 1);
      If(sand.greaterThan(0.02), () => {
        // Dunes across the wind (from the north-west), and fine ripples on them.
        const d = vec2(0.8, 0.6);
        const warp = noise(groundN.mul(0.8)).mul(3);
        const dune = sin(dot(ground, d).mul(5).add(warp)).mul(0.5).add(0.5);
        const dunes = float(1).sub(smoothstep(0.08, 0.3, px));
        const rip = sin(dot(ground, d).mul(60).add(warp.mul(8)).add(noise(groundN.mul(12)).mul(4))).mul(0.5).add(0.5);
        const ripples = float(1).sub(smoothstep(0.006, 0.025, px));
        // Heat: a faint brightness that wavers over the hot sand.
        const heat = noise(groundN.mul(3).add(vec2(0, t.mul(0.3))));
        color.mulAssign(sand.mul(dune.sub(0.5).mul(0.16).mul(dunes).add(rip.sub(0.5).mul(0.12).mul(ripples)).add(heat.sub(0.5).mul(0.05))).add(1));
      });
      If(green.greaterThan(0.2), () => {
        // Grass swaying: waves of light moving with the wind.
        const sway = noise(groundN.mul(5).add(vec2(t.mul(0.35), t.mul(0.15))));
        color.mulAssign(sway.sub(0.5).mul(0.08).mul(green).add(1));
      });
    });

    // The roads and streets of the year (roads.ts), read before the close-up
    // ground so they are laid in it as materials of their own, lit as the
    // ground is. Far off, a thin line of the regions' masks (~130 m a
    // texel); close in, the ring that follows the camera, blended in inside
    // its box. In x, y, z: a dirt road, a paved road, a track; w: where
    // across it (1 on the middle line). Streets: earth, paved.
    const way: N = vec4(0).toVar();
    // The ruts' slope (x, z): a dip one side of which the light falls on and
    // the other turns from, not only a darker stripe.
    const rutTilt: N = vec2(0).toVar();
    const rutStays: N = float(1).toVar();
    const lane: N = vec2(0).toVar();
    // Across a town's street, 0 at its edge and 1 in its middle.
    const inLane: N = float(0).toVar();
    const nearness: N = float(0).toVar();
    // Beside a way, the metre or so that feet and hooves also tread (the soft edge of its mask).
    const trod: N = float(0).toVar();
    const LANE_STONES = 1.6;
    If(road.on.greaterThan(0.5).and(max(water, sea).lessThan(0.5)), () => {
      const dU = inBox(ground, road.detailBox);
      const inDetail = inside01(dU);
      const readFar = (): N => roadAt(select(inDetail, dU, clamp(inBox(ground, road.wideBox), 0, 1)), select(inDetail, road.detailRect, road.wideRect));
      const nU = inBox(ground, road.nearBox);
      const border = min(min(nU.x, float(1).sub(nU.x)), min(nU.y, float(1).sub(nU.y)));
      nearness.assign(road.nearOn.mul(smoothstep(0.0, 0.05, border)));
      const rm: N = vec3(0).toVar();
      const acrossV: N = float(0.5).toVar();
      const smV: N = vec2(0).toVar();
      // Each mask only where it shows: the regions' line is gone near the
      // camera, and the ring (its ways, streets and where across them, from
      // the same four texels) ends at its box.
      If(nearness.lessThan(1).and(nearness.greaterThan(0).or(px.greaterThan(0.0025))), () => {
        rm.assign(readFar());
      });
      If(nearness.greaterThan(0), () => {
        const all: N = roadAt(clamp(nU, 0, 1), road.nearRect, ringTexel, ringBlend);
        rm.assign(mix(rm, all.ways, nearness));
        acrossV.assign(mix(float(0.5), all.across, nearness));
        smV.assign(all.streets.mul(nearness));
      });
      const far = smoothstep(0.02, 0.2, px);
      // The regions' fat line fades out near the camera (the ring shows there).
      const handOff = mix(smoothstep(0.0025, 0.0035, px), float(1), nearness);
      trod.assign(smoothstep(0.01, 0.3, max(max(rm.r, rm.g), smV.x)).mul(nearness));
      const main = smoothstep(0.15, 0.6, rm.r).mul(far.mul(0.5).oneMinus()).mul(handOff);
      const pavedK = smoothstep(0.5, 0.9, rm.b.div(max(rm.r, 0.004)));
      const track = smoothstep(0.15, 0.6, rm.g).mul(0.7).mul(far.oneMinus()).mul(handOff);
      way.assign(vec4(main.mul(pavedK.oneMinus()), main.mul(pavedK), track.mul(main.oneMinus()), acrossV));
      If(main.greaterThan(0.01).and(nearness.greaterThan(0.01)).and(way.x.add(way.z).greaterThan(0)), () => {
        const e = 1.2 * METER;
        const at = (dx: number, dz: number): N => roadAt(clamp(inBox(ground.add(vec2(dx, dz)), road.nearBox), 0, 1), road.nearRect, acrossNearTexel).x;
        // The profile is a ramp: its slope by a wide difference (2.4 m),
        // the rut's shape by its exact derivative (8 cm deep, ~40 cm wide).
        const gx = at(e, 0).sub(at(-e, 0)).div(2 * 1.2);
        const gz = at(0, e).sub(at(0, -e)).div(2 * 1.2);
        // Where two ways meet, the ramps make a crease and the slope over it
        // is less (by the cosine of half their angle): the ruts fade out
        // there instead of turning a sharp corner. A gentle fork keeps them.
        rutStays.assign(smoothstep(0.7, 0.86, length(vec2(gx, gz)).mul(ROAD_HALF_M)));
        const w = wander(groundN).toVar();
        const a = way.w.add(w.x);
        const d0 = abs(a.sub(0.5));
        const t = clamp(d0.sub(0.2).div(0.06 - 0.2), 0, 1);
        const dH = t.mul(t.oneMinus()).mul(6 / (0.06 - 0.2)).mul(-0.08).mul(w.y).mul(a.sub(0.5).sign());
        rutTilt.assign(vec2(gx, gz).mul(dH).mul(nearness).mul(main.mul(pavedK.oneMinus())).mul(reliefOn.ruts).mul(rutStays));
      });
      // The towns' streets: gone once a lane is thinner than a pixel (the
      // town would be one smear).
      const sm: N = smV;
      const lanes = smoothstep(0.00018, 0.0004, px).oneMinus();
      // (Only where there is a street: the wear alone painted faint spots all
      // over the open land, and opened the ways' branch below for them.)
      If(sm.x.mul(lanes).greaterThan(0.004), () => {
        // Its edge worn in and out by some decimetres: ruled straight, it read as a sticker.
        const wear = groundN.mul(9000).toVar();
        const frays = sin(wear.x.add(sin(wear.y.mul(0.7)).mul(2))).mul(sin(wear.y.mul(1.3).add(sin(wear.x.mul(0.6)).mul(2)))).mul(0.17).mul(lanes).mul(smoothstep(0, 0.2, sm.x));
        const sCov = smoothstep(0.12, 0.4, sm.x.add(frays)).mul(lanes).toVar();
        const sPaved = smoothstep(0.5, 0.9, sm.y.div(max(sm.x, 0.004)));
        lane.assign(vec2(sCov.mul(sPaved.oneMinus()), sCov.mul(sPaved)));
        inLane.assign(clamp(sm.x.sub(STREET_EDGE).div(1 - STREET_EDGE), 0, 1));
        // On a hill a street lies nearer level than the slope it crosses: lit so.
        // (Without it an earth street could not be told from the hillside.)
        rutTilt.addAssign(demN.xz.mul(sCov).mul(0.6));
      });
    });
    // All the ways here, for what is painted over the ground later (fields).
    const wayAll = clamp(way.x.add(way.y).add(way.z).add(lane.x).add(lane.y), 0, 1);

    // The material weights differ across pixels. Compute both axes
    // before branching so filtering still sees a whole quad at a seam.
    // Assign explicitly because TSL otherwise emits these at first use.
    const dx: N = vec2(0).toVar(), dy: N = vec2(0).toVar();
    const tx: N = vec2(0).toVar(), ty: N = vec2(0).toVar();
    dx.assign(dFdx(groundUV));
    dy.assign(dFdy(groundUV));
    tx.assign(dFdx(turned));
    ty.assign(dFdy(turned));

    // Up close the photo is a blur: the ground is painted from materials
    // made in code, each chosen by the slope, by what the land is and by
    // noise, lit by the sun (or moon) of the hour.
    const close = float(1).sub(smoothstep(0.0008, 0.005, px)).mul(select(groundView.equal(3), float(0), float(1)));
    If(close.greaterThan(0).and(max(water, sea).lessThan(0.5)), () => {
      const granite = smoothstep(12000 * METER, 9000 * METER, length(ground.sub(graniteMiddle)));
      // `nrm` is the face of the mesh's own triangle: where two of them are a
      // little steeper than those beside, the rock ended along their straight
      // edges, a paler rectangle on Sinaí's foot. There the smooth slope is read.
      const steep = mix(nrm.y, demN.y, granite).oneMinus();
      const sv = kind.b.mul(2).sub(1);
      const sandK = clamp(sv.negate().mul(1.6), 0, 1).mul(oasis.oneMinus());
      const greenK = max(oasis, clamp(sv.mul(1.4), 0, 1).mul(hills.mul(0.3).oneMinus()), hills.mul(smoothstep(0.25, 0.65, glade).mul(0.5).add(0.2)));
      const f1 = float(1).sub(smoothstep(0.0006, 0.002, px));
      const f2 = float(1).sub(smoothstep(0.00015, 0.0006, px));
      const n30 = noise(groundN.mul(330));
      const n10 = noise(groundN.mul(1000).add(3.1));
      const fine = select(groundView.equal(2), float(0), float(1));
      const n3: N = float(0).toVar();
      const n1: N = float(0).toVar();
      If(f1.greaterThan(0), () => {
        n3.assign(noise(groundN.mul(3300).add(7.7)).mul(f1).mul(fine));
      });
      If(f2.greaterThan(0), () => {
        n1.assign(noise(groundN.mul(11000).add(1.3)).mul(f2).mul(fine));
      });
      const patchN = n30.mul(0.6).add(n10.mul(0.4));
      const soil0 = mix(vec3(0.24, 0.15, 0.09), vec3(0.33, 0.23, 0.15), n10).mul(n3.mul(0.3).add(0.85));
      const strata = sin(world.y.mul(9000).add(n10.mul(3))).mul(0.5).add(0.5);
      const stone0 = mix(vec3(0.4, 0.37, 0.31), vec3(0.54, 0.5, 0.42), n10.mul(0.7).add(n1.mul(0.3))).mul(
        strata.mul(0.2).mul(f1).mul(granite.oneMinus()).add(n3.sub(0.5).mul(0.15)).add(0.85)
      );
      const sand0 = mix(vec3(0.62, 0.47, 0.25), vec3(0.74, 0.6, 0.36), n10).mul(n1.mul(0.12).add(0.92));
      const grass0 = mix(vec3(0.33, 0.29, 0.11), vec3(0.42, 0.37, 0.16), n3).mul(n1.mul(0.25).add(0.85));
      const scrub0 = vec3(0.11, 0.13, 0.05).mul(n3.mul(0.4).add(0.8));
      const gravel0 = mix(vec3(0.3, 0.26, 0.19), vec3(0.46, 0.41, 0.33), n1.mul(0.6).add(n3.mul(0.4)));
      // From some kilometres up the noise that breaks the rock's edge made a
      // hard two-tone pattern of every steep slope, like camouflage: there it
      // fades, and the rock comes in with the slope.
      // (On Sinaí's granite from near too: its heights are a point every 100 m, so
      // a whole mountainside has one slope, and it was camouflage at its foot.)
      const afar = max(smoothstep(0.00015, 0.0007, px), granite);
      const rock = max(smoothstep(mix(0.28, 0.16, afar), mix(0.5, 0.75, afar), steep.add(patchN.sub(0.5).mul(mix(0.35, 0.1, afar)))), smoothstep(0.74, 0.9, patchN).mul(afar.oneMinus().mul(0.45).add(0.15)));
      const scree = smoothstep(0.12, 0.25, steep).mul(rock.oneMinus()).mul(smoothstep(0.45, 0.6, n10)).mul(granite.mul(0.8).oneMinus());
      // In and round an ancient town (townZones): the photo and the classes
      // read from it may show a modern city, whose pale concrete reads as
      // sand; the town stands on soil.
      const inTown: N = float(0).toVar();
      // Its land is the country's round it, in patches, and its edge is
      // ragged: one flat tint made a disc of it.
      const townMoist: N = float(0).toVar();
      // The ground between its houses: trodden, paler than the fields'.
      const trampled: N = float(0).toVar();
      const ragged = n30.mul(0.5).add(noise(groundN.mul(70)).mul(0.5)).sub(0.5).toVar();
      zonesAt(ground, false, (z, land) => {
        const away: N = length(ground.sub(z.xy)).toVar();
        const k = smoothstep(z.z.add(z.w), z.z, away.add(ragged.mul(z.w).mul(0.9))).mul(step(0, z.z)).toVar();
        townMoist.assign(mix(townMoist, land, step(inTown, k).mul(step(1e-4, k))));
        inTown.assign(max(inTown, k));
        const r = z.z.sub(150 * METER).toVar();
        trampled.assign(max(trampled, smoothstep(r.mul(0.85), r.mul(0.45), away.add(ragged.mul(r).mul(0.5))).mul(step(0, z.z))));
      });
      townMoist.assign(clamp(townMoist.add(ragged.mul(0.7)), 0, 1));
      const sandW = sandK.mul(rock.mul(0.7).oneMinus()).mul(inTown.oneMinus());
      const greenW = max(greenK, townMoist.mul(0.6).mul(inTown)).mul(rock.oneMinus()).mul(sandW.oneMinus());
      // Dry land is not bare: thin dry grass in patches, as the blades close
      // by grow on it (grass.ts), so their patch has no edge to see.
      const dryW = greenK.oneMinus().mul(sandK.oneMinus()).mul(inTown.oneMinus()).mul(rock.oneMinus()).mul(smoothstep(0.3, 0.62, patchN));
      // The ground detail pictures (groundDetail.ts), at two sizes.
      const fd = float(1).sub(smoothstep(0.00008, 0.0004, px)).mul(select(groundView.equal(1), float(0), float(1)));
      // Each picture's PBR set (detailPbr): albedo grain, height and normal;
      // the second size is turned, so its normals are turned back.
      // One picture covers 3 m, and as laid its lattice showed on open ground
      // from a man's height: the same stones every three paces. So it is laid
      // bent (by the 10 and 30 m noise: no row stays straight), the small and
      // the large size take turns, and stones gather in some spots and leave
      // others swept: `stony`.
      const stony: N = smoothstep(0.28, 0.72, n10.mul(0.5).add(n3.mul(0.5))).toVar();
      const bent: N = groundUV.add(vec2(n10, n30.mul(1.8)).mul(0.8)).toVar();
      const small: N = mix(float(0.3), float(0.66), fract(n10.mul(2.7).add(n30.mul(1.9))).sub(0.5).abs().mul(2)).toVar();
      const gd = (layer: number) => {
        const a: N = (texture(detailMap, bent) as N).depth(layer).grad(dx, dy);
        const b: N = (texture(detailMap, turned) as N).depth(layer).grad(tx, ty);
        const nb: N = b.zw.mul(2).sub(1);
        const n = mix(vec2(nb.x.mul(0.8).sub(nb.y.mul(0.6)), nb.x.mul(0.6).add(nb.y.mul(0.8))), a.zw.mul(2).sub(1), small);
        const t: N = mix(b.xy, a.xy, small);
        return { x: pow(t.x.mul(2), soilTune.z).mul(0.5), y: t.y, n };
      };
      // Read only where it lies: where a picture's ground has no weight, and
      // where the pictures have faded out, nothing of it is seen.
      const gdWhere = (where: N, layer: number) => {
        const v: N = vec4(0.5, 0.5, 0, 0).toVar();
        If(fd.greaterThan(0).and(where), () => {
          const g = gd(layer);
          v.assign(vec4(g.x, g.y, g.n));
        });
        return { x: v.x as N, y: v.y as N, n: v.zw as N };
      };
      const tSoil = gdWhere(bool(true), 0);
      // (The shrub dots below wear the litter's relief on any land while a pixel is under 0.8 m: the last term.)
      const tLitter = gdWhere((greenW as N).greaterThan(0).or(dryW.greaterThan(0)).or(trampled.greaterThan(0)).or(wayAll.greaterThan(0.004)).or(scrubRound.w.greaterThan(0)).or(px.lessThan(0.00008)), 3);
      // Height blending: where two grounds meet, the higher one's stones and
      // tufts stand over the other's (only while the pictures show).
      const over = (w: N, hi: N, lo: N): N => mix(w, smoothstep(0.15, 0.85, w.add(hi.sub(lo).mul(0.8))), fd.mul(step(0.001, w)));
      // Its tone goes from place to place (30 and 140 m: `ragged`), and is greyer where the stones gather.
      const place = smoothstep(-0.28, 0.28, ragged);
      const toned = soil0.mul(mix(vec3(0.84, 0.8, 0.77), vec3(1.14, 1.15, 1.17), place)).mul(mix(vec3(1.03, 1, 0.96), vec3(0.98, 1.02, 1.08), stony));
      const soil = toned.mul(mix(1, pow(tSoil.x.mul(2), mix(0.8, 1.7, stony)).mul(smoothstep(0.6, 0.8, tSoil.y).mul(0.25).add(1)), fd));
      const gravel = gravel0.mul(mix(1, tSoil.x.mul(2.1), fd));
      const grass = grass0.mul(mix(1, pow(tLitter.x.mul(2), 1.5), fd));
      const scrub = scrub0.mul(mix(1, tLitter.x.mul(2.2), fd));
      const g: N = soil.toVar();
      // The same weights for the height, the normal and the roughness.
      const h: N = tSoil.y.toVar();
      const bump: N = tSoil.n.toVar();
      const rough: N = float(0.95).toVar();
      const layer = (w: N, c: N, t: { y: N; n: N }, r: number) => {
        const k = over(w, t.y, h);
        g.assign(mix(g, c, k));
        h.assign(mix(h, t.y, k));
        bump.assign(mix(bump, t.n, k));
        rough.assign(mix(rough, r, k));
      };
      layer(greenW.mul(smoothstep(0.3, 0.6, n30.add(0.25))), grass, tLitter, 0.9);
      layer(greenW.mul(smoothstep(0.62, 0.8, n10.mul(0.6).add(n3.mul(0.4)))).mul(0.85), scrub, tLitter, 0.92);
      layer(dryW.mul(0.42), grass, tLitter, 0.92);
      // The low shrubs beyond those that stand round the view's centre
      // (groundCover.ts): dark dots of their size, coming in as those thin
      // out, so the patch they stand in has no edge to see; gone where a dot
      // is under a pixel. From low on a hill that is soon, and the shrubs that
      // stand hide the ground between them: there the ground takes their
      // colour instead, while the real ones show.
      const dots = smoothstep(0.00003, 0.00008, px).oneMinus().toVar();
      const beyond = smoothstep(0.08, 0.5, length(ground.sub(scrubRound.xy)).div(scrubRound.z)).oneMinus().mul(scrubRound.w).oneMinus().toVar();
      layer(beyond.mul(scrubRound.w).mul(dots.oneMinus()).mul(patchN.mul(0.35).add(0.1)).mul(sandK.oneMinus()).mul(inTown.oneMinus()).mul(rock.oneMinus()).mul(wayAll.oneMinus()), vec3(0.11, 0.125, 0.055), tLitter, 0.95);
      const scrubK = beyond.mul(dots).mul(sandK.oneMinus()).mul(inTown.oneMinus()).mul(rock.oneMinus()).mul(wayAll.oneMinus()).toVar();
      If(scrubK.greaterThan(0.01), () => {
        // One to a cell of 1.9 m, off its middle.
        const p = groundN.mul(5300).toVar();
        const cell = floor(p).toVar();
        const r1 = hash(cell).toVar();
        const r2 = hash(cell.add(31.7)).toVar();
        const r3 = hash(cell.add(77.1)).toVar();
        const wide = r3.mul(r3).mul(0.16).add(0.14);
        const spot = smoothstep(0.7, 1, length(fract(p).sub(vec2(r1, r2).mul(0.4).add(0.3))).div(wide)).oneMinus();
        const here = step(fract(r1.mul(7).add(r3.mul(3))), patchN.mul(0.68).add(0.14));
        layer(spot.mul(here).mul(scrubK).mul(0.85), mix(vec3(0.075, 0.09, 0.028), vec3(0.15, 0.17, 0.095), step(0.55, r2)), tLitter, 0.95);
      });
      layer(scree, gravel, tSoil, 0.85);
      // Leave each sample beside its blend. Keeping eight extra floats
      // alive throughout the shrub layers costs time on the GPU.
      If(sandW.greaterThan(0), () => {
        const tSand = gdWhere(bool(true), 2);
        // The wind ripples it in fields, with smooth sand between: one even
        // corduroy to the horizon was the plainest repeat of all.
        const blown = smoothstep(0.32, 0.68, n30.mul(0.6).add(n10.mul(0.4))).toVar();
        const sandC = sand0.mul(mix(vec3(0.95, 0.93, 0.9), vec3(1.05, 1.06, 1.08), ragged.add(0.5))).mul(mix(1, pow(tSand.x.mul(2), blown.mul(1.1).add(0.2)), fd));
        layer(sandW, sandC, { y: mix(0.5, tSand.y, blown.mul(0.8).add(0.2)), n: tSand.n.mul(blown.mul(0.85).add(0.12)) }, 0.88);
      });
      If(rock.greaterThan(0), () => {
        const tRock = gdWhere(bool(true), 1);
        const stone = stone0.mul(mix(1, pow(tRock.x.mul(2), 1.5), fd));
        layer(rock, stone, tRock, 0.7);
      });
      const troddenC = mix(vec3(0.34, 0.27, 0.19), vec3(0.42, 0.34, 0.24), n10).mul(mix(1, tSoil.x.mul(1.2).add(tLitter.x.mul(0.6)).add(0.1), fd)).toVar();
      layer(max(trampled.mul(patchN.mul(0.45).add(0.08)), trod.mul(n3.mul(0.5).add(0.3))).mul(rock.oneMinus()), troddenC, tSoil, 0.92);
      // The ways, over what they cross. Wheel ruts a little off each side of
      // a road's middle (two bands of the across profile), a crown between
      // them, loose stones at its edges; paved ways of flags, with a kerb.
      If(wayAll.greaterThan(0.004), () => {
        // A street also enters this branch. On bare earth lanes neither
        // highway ruts nor a paving sample can contribute to the layers.
        const a = way.w;
        If(way.x.add(way.z).greaterThan(0), () => {
          const w = wander(groundN).toVar();
          const rut = smoothstep(0.2, 0.06, abs(a.add(w.x).sub(0.5))).mul(w.y).mul(nearness).mul(rutStays);
          const crown = smoothstep(0.72, 0.9, a).mul(nearness);
          const edge = smoothstep(0.3, 0.08, a).mul(nearness);
          // Packed earth: the soil's own stones, pressed flat and paler.
          const packed = mix(vec3(0.33, 0.26, 0.18), vec3(0.4, 0.32, 0.23), n10).mul(n3.mul(0.12).add(0.94)).mul(mix(1, tSoil.x.mul(1.3).add(0.35), fd));
          const flatSoil = { y: tSoil.y.mul(0.35).add(0.3), n: tSoil.n.mul(mix(0.3, 0.6, reliefOn.ruts.min(1))) };
          const dirt: N = packed.mul(rut.mul(0.3).oneMinus()).toVar();
          // The crown: what wheels miss, with litter and a few tufts.
          dirt.assign(mix(dirt, grass.mul(1.1), crown.mul(0.45)));
          // Loose stones thrown to the edges.
          dirt.assign(mix(dirt, gravel, edge.mul(0.45)));
          const dirtT = { y: flatSoil.y.sub(rut.mul(0.25)).add(edge.mul(tSoil.y.mul(0.3))), n: flatSoil.n.add(vec2(0, 0)) };
          // Its verge breaks up into the soil beside it, no clean band.
          const verge = smoothstep(0.02, 0.2, a.add(n3.mul(0.5).add(n10.mul(0.5)).sub(0.5).mul(0.34)).add(nearness.oneMinus()));
          layer(way.x.add(way.z.mul(0.8)).mul(verge), dirt, dirtT, 0.86);
        });
        If(way.y.add(lane.y).greaterThan(0), () => {
          // Flags, laid in the soil's colour of the place, grey and worn smooth.
          // (A town's lanes in smaller stones than the highways' flags.)
          // (By a factor and kept in a variable: with select(), an if and else once
          // compiled, the picture was read again in each branch, over all the
          // trodden ground of a town: 2-3 ms a frame at 4K.)
          const inTownLane = step(way.y, lane.y).mul(step(0.004, lane.y));
          const stoneSize = mix(float(1), float(LANE_STONES), inTownLane).toVar();
          const pv: N = (texture(paving(), groundUV.mul(stoneSize)) as N).grad(dx.mul(stoneSize), dy.mul(stoneSize)).toVar();
          const flagN = pv.zw.mul(2).sub(1);
          const flag: N = mix(vec3(0.33, 0.31, 0.27), vec3(0.42, 0.39, 0.33), n10.mul(0.6).add(n3.mul(0.4))).mul(mix(1, pv.x.mul(2), fd)).toVar();
          // A kerb along a paved road's edges: a row of larger stones, raised.
          const kerb = smoothstep(0.14, 0.06, a).mul(nearness);
          const laid: N = mix(flag, flag.mul(1.12), kerb).toVar();
          const laidY: N = mix(pv.y, float(0.9), kerb.mul(0.6)).toVar();
          const laidN: N = flagN.toVar();
          // A town's paved street: its stones warmed by the earth in their
          // joints, buried in it along the walls and here and there in the middle.
          If(inTownLane.greaterThan(0.5), () => {
            const earthOn = smoothstep(0.5, 0.12, inLane.add(n3.sub(0.5).mul(0.7)).add(n10.sub(0.5).mul(0.5))).mul(nearness);
            const bare = smoothstep(0.6, 0.78, n10.mul(0.55).add(n3.mul(0.45))).mul(0.6);
            const buried = clamp(max(earthOn, bare).mul(1.15).sub(smoothstep(0.45, 0.8, pv.y).mul(0.3)), 0, 1).toVar();
            laid.assign(mix(flag.mul(vec3(1.12, 1.03, 0.9)).mul(inLane.mul(0.16).add(0.9)), troddenC.mul(1.02), buried));
            laidY.assign(mix(pv.y, tSoil.y.mul(0.3).add(0.3), buried));
            laidN.assign(mix(flagN, tSoil.n.mul(0.4), buried));
          });
          // (One layer with the highways': a second one costs every pixel of ground.)
          layer(way.y.add(lane.y), laid, { y: laidY, n: laidN }, 0.66);
        });
        // Earth streets: trodden darker than the roads, with the town's litter.
        // Its grain: the soil's pebbles pressed into it, and some litter.
        layer(lane.x, troddenC, { y: tSoil.y.mul(0.3).add(0.3), n: tSoil.n.mul(mix(0.25, 0.55, reliefOn.ruts.min(1))) }, 0.9);
      });
      // A little of the photo's own hue, so regions keep their colour; in
      // and round an ancient town, the warm hue of natural soil instead
      // (the photo there may be a modern city: townZones).
      const natural = soilHue(max(townMoist, greenK));
      const pl = max(dot(color, vec3(0.33)), 1e-3);
      // (Not on the flags: stone keeps its own grey.)
      const hue = mix(clamp(color.div(pl), 0.6, 1.5), natural, inTown);
      // On open ground the photo's hue takes part of the ground's own colour
      // away rather than multiplying it: the soil is red-brown already, and
      // reddened again by a red-brown photo it was salmon (the pasture round
      // Nazaret and Belén). Sand keeps
      // its gold; bare limestone keeps most of its own grey.
      const hued = mix(hue.mul(dot(g, vec3(0.33))), g.mul(hue), max(max(inTown, sandW), 0.3));
      // (From afar the rock takes more of it: grey on Sinaí's red it was half of the camouflage.)
      const tinted = mix(float(0.45), mix(float(0.16), float(0.6), afar), rock.mul(inTown.oneMinus()));
      g.assign(mix(g, hued, tinted.mul(clamp(way.y.add(lane.y), 0, 1).oneMinus())));
      // Lit through its own normal: the ground's, bent by the pictures'
      // stones and grain; shadowed in its hollows (AO from the height); a
      // little sheen on the smoother rock.
      // The pictures' relief, and the ruts' slope, large enough to show at
      // any distance the close-up reaches. Strong (1.5): the two sizes are
      // averaged, which halves it, and below 1 the stones read as pale discs
      // painted on the ground rather than lying on it.
      const houses: N = (opts.shadow ? vec2(1) : housesShade(ground, world.y, px)).toVar();
      const n: N = normalize(demN.add(vec3(bump.x, 0, bump.y).mul(fd.mul(stony.mul(0.8).add(0.95)).mul(soilTune.x))).sub(vec3(rutTilt.x, 0, rutTilt.y)));
      const lit = clamp(dot(n, u.sunDirection), 0, 1).mul(sun).mul(houses.x);
      const ao = mix(1, mix(float(1).sub(soilTune.y.mul(0.3)), 1.05, h), fd);
      const view = normalize(cameraPosition.sub(world));
      const half = normalize(view.add(u.sunDirection));
      const sheen = pow(clamp(dot(n, half), 0, 1), mix(60, 6, rough)).mul(rough.oneMinus()).mul(0.25).mul(lit);
      color.assign(mix(color, g.mul(vec3(lit.mul(0.9).mul(u.sunK)).add(giK.mul(u.skyK).mul(0.45).mul(houses.y))).mul(ao).add(u.sunColor.mul(sheen)), close.mul(mix(0.9, 1, inTown))));
    });

    // The fields round the towns (farmland.ts's mask): parcels of
    // grain, flax, gardens, fallow, groves and vineyards from the mask the
    // CPU draws round the camera, with rows, terraces and ragged edges.
    const fieldSize = field.box.zw.sub(field.box.xy);
    const fU = ground.sub(field.box.xy).div(fieldSize);
    If(field.on.greaterThan(0.5).and(max(water, sea).lessThan(0.5)).and(inside01(fU)), () => {
      const map = fieldUniforms.fieldMap;
      const lod = max(0, log2(px.div(field.texel))).toVar();
      // No field within reach of the ragged edge (a coarser level of the
      // mask, eight texels a texel): nothing more to work out.
      const around: N = sharedTexture(map, fU, { level: lod.add(3) }).a;
      If(around.greaterThan(0), () => {
        const wob = vec2(noise(groundN.mul(300)), noise(groundN.mul(300).add(4.3)))
          .sub(0.5)
          .mul(2)
          .add(vec2(noise(groundN.mul(1400)), noise(groundN.mul(1400).add(9.1))).sub(0.5).mul(0.8))
          .mul(field.texel)
          .div(fieldSize);
        const cov = sharedTexture(map, fU.add(wob), { level: lod }).a;
        // The parcel here: of the four texels blended in `cov`, the one that
        // counts most in it. With the nearest texel alone a field ended (where
        // that one was empty) or gave way to its neighbour in the texels' own
        // 4 m steps, seen from near; this follows the blend's smooth line.
        const info: N = vec4(0).toVar();
        If(cov.greaterThan(0.004), () => {
          const spot: N = fU.add(wob).mul(BUDGET.fieldMask).sub(0.5).toVar();
          const part: N = fract(spot);
          const most: N = float(0).toVar();
          for (let k = 0; k < 4; k++) {
            const c = vec2(k & 1, k >> 1);
            const t: N = ((textureLoad(map.value, ivec2(clamp(floor(spot).add(c), vec2(0), vec2(BUDGET.fieldMask - 1)))) as N).onRenderUpdate(() => map.value) as N).toVar();
            const counts: N = t.a.mul(k & 1 ? part.x : part.x.oneMinus()).mul(k >> 1 ? part.y : part.y.oneMinus()).toVar();
            If(counts.greaterThan(most), () => {
              most.assign(counts);
              info.assign(t);
            });
          }
        });
        const kind = info.r.mul(255).div(16).add(0.01).floor().toVar();
        If(kind.greaterThan(0.5), () => {
          const rnd = info.g;
          const b = info.b.mul(255);
          const terr = step(127.5, b);
          const ang = b.mod(128).div(128).mul(Math.PI);
          const dirV = vec2(sin(ang).negate(), cos(ang));
          const vM = dot(ground.sub(field.box.xy), dirV).div(METER);
          const uM = dot(ground.sub(field.box.xy), vec2(dirV.y, dirV.x.negate())).div(METER);
          const pxM = px.div(METER);
          const n1 = noise(groundN.mul(600).add(rnd.mul(31)));
          const n2 = noise(groundN.mul(4000).add(2.7));
          const season = field.season.add(rnd.sub(0.5).mul(0.06));
          const soil = mix(vec3(0.19, 0.12, 0.07), vec3(0.29, 0.2, 0.12), n1);
          const col: N = soil.toVar();
          const rowSp: N = float(0.5).toVar();
          const rowK: N = float(0.1).toVar();
          If(kind.lessThan(1.5), () => {
            col.assign(mix(vec3(0.12, 0.22, 0.05), vec3(0.46, 0.37, 0.16), smoothstep(0.28, 0.45, season)));
            rowK.assign(0.06);
          })
            .ElseIf(kind.lessThan(2.5), () => {
              const c = mix(vec3(0.11, 0.21, 0.05), vec3(0.52, 0.42, 0.19), smoothstep(0.45, 0.65, season));
              col.assign(mix(c, vec3(0.26, 0.3, 0.1), smoothstep(0.3, 0.45, season).mul(smoothstep(0.5, 0.62, season).oneMinus())));
              rowK.assign(0.06);
            })
            .ElseIf(kind.lessThan(3.5), () => {
              const bloom = smoothstep(0.3, 0.42, season).mul(smoothstep(0.52, 0.6, season).oneMinus());
              // Flax in flower: a pale blue haze over the green. (Bluer and
              // thicker, a field by the shore at Cesarea read as a pond; and
              // the plots of Ur and Ramesés, from 2 km, as turquoise tiles.)
              col.assign(mix(vec3(0.14, 0.25, 0.09), vec3(0.29, 0.35, 0.37), bloom.mul(n2.mul(0.35).add(0.08))));
            })
            .ElseIf(kind.lessThan(4.5), () => {
              const r1 = sin(vM.mul(6.2832)).mul(0.5).add(0.5);
              col.assign(mix(soil.mul(0.9), vec3(0.1, 0.2, 0.05), smoothstep(0.35, 0.7, r1).mul(0.85)));
              rowSp.assign(1);
              rowK.assign(0);
            })
            .ElseIf(kind.lessThan(5.5), () => {
              const c = mix(soil, vec3(0.27, 0.27, 0.11), n1.mul(0.4).add(0.45));
              // Poppies and anemones: single blooms of a hand's width gathered in
              // drifts, seen from close by; past a few pixels they are only a
              // breath of red. (Painted a drift at a time, 2.5 m of flat red over
              // the green, they were salmon patches.)
              const drift = smoothstep(0.6, 0.85, n2);
              const near = smoothstep(0.05, 0.2, pxM).oneMinus();
              const bloom = smoothstep(0.8, 0.88, noise(groundN.mul(50000).add(5.9))).mul(near).mul(0.8);
              col.assign(mix(c, vec3(0.5, 0.09, 0.05), drift.mul(max(bloom, near.oneMinus().mul(0.05)))));
              rowK.assign(0);
            })
            .ElseIf(kind.lessThan(6.5), () => {
              col.assign(soil.mul(0.85));
              rowSp.assign(0.6);
              rowK.assign(0.35);
            })
            .ElseIf(kind.lessThan(7.5), () => {
              col.assign(mix(soil, vec3(0.48, 0.4, 0.23), 0.7));
              rowSp.assign(0.35);
              rowK.assign(0.15);
            })
            .ElseIf(kind.lessThan(8.5), () => {
              col.assign(mix(soil, vec3(0.33, 0.3, 0.16), n1.mul(0.35).add(0.4)));
              rowK.assign(0);
            })
            .ElseIf(kind.lessThan(9.5), () => {
              const r3 = sin(vM.mul(6.2832 / 3)).mul(0.5).add(0.5);
              col.assign(mix(soil, vec3(0.13, 0.18, 0.06), smoothstep(0.55, 0.85, r3).mul(0.7)));
              rowSp.assign(3);
              rowK.assign(0);
            })
            .Else(() => {
              col.assign(mix(soil, vec3(0.16, 0.24, 0.07), 0.55));
              rowK.assign(0);
            });
          const nP = noise(groundN.mul(170).add(rnd.mul(13)));
          col.assign(mix(col, soil.mul(1.05), smoothstep(0.55, 0.85, nP).mul(0.35)));
          col.mulAssign(rnd.mul(0.28).add(0.86).mul(n1.mul(0.3).add(0.85)));
          // Olive and palm crowns painted in their rows.
          If(kind.greaterThan(7.5).and(kind.lessThan(8.5)).or(kind.greaterThan(9.5)), () => {
            const palms = kind.greaterThan(9.5);
            const sp = select(palms, float(8), float(13));
            const cell = fract(vec2(uM, vM).div(sp)).sub(0.5);
            const crown = smoothstep(0.2, 0.32, length(cell)).oneMinus();
            const sharp = smoothstep(sp.mul(0.15), sp.mul(0.4), pxM).oneMinus();
            const far = smoothstep(0.8, 2, pxM);
            const leaf = select(palms, vec3(0.08, 0.13, 0.04), vec3(0.11, 0.13, 0.07));
            col.assign(mix(col, leaf, mix(0.25, crown.mul(0.75), sharp).mul(far)));
          });
          const rowFade = smoothstep(rowSp.mul(0.2), rowSp.mul(0.5), pxM).oneMinus();
          col.mulAssign(sin(vM.mul(6.2832).div(rowSp)).mul(rowK).mul(rowFade).add(1));
          If(terr.greaterThan(0.5), () => {
            const fl = fract(world.y.mul(field.meters).div(TERRACE_STEP));
            const show = smoothstep(0.2, 0.5, fieldDl).oneMinus();
            const wall = smoothstep(0, max(0.12, fieldDl.mul(1.5)), fl).oneMinus();
            const stoneC = mix(vec3(0.36, 0.33, 0.28), vec3(0.5, 0.46, 0.39), n2);
            col.mulAssign(mix(0.92, fl.mul(0.16).add(0.9), show));
            col.assign(mix(col, stoneC, wall.mul(show).mul(0.85)));
          });
          const edge = smoothstep(0.1, 0.4, cov).mul(smoothstep(0.4, 0.75, cov).oneMinus()).mul(step(0.45, rnd));
          col.assign(mix(col, vec3(0.3, 0.28, 0.22).mul(n2.mul(0.4).add(0.8)), edge.mul(0.6)));
          // Lit like the ground round it, by the sun of the hour.
          const lit = col.mul(vec3(max(dot(demN, u.sunDirection), 0).mul(0.877).mul(u.sunK)).add(giK.mul(u.skyK).mul(0.5)));
          color.assign(mix(color, lit, smoothstep(0, 0.6, cov).mul(0.9).mul(wayAll.oneMinus())));
        });
      });
    });

    // The territories of the year (territories.ts): the four ids round the
    // point, read texel by texel; the share that matches the point's own gives
    // a soft edge and, where it crosses one half, a line about a pixel wide.
    // Not close up, where neither the wash nor the line shows. No other branch
    // on the point's own values: derivatives need uniform flow (at this one's
    // edge the line has faded to nothing).
    If(terr.on.greaterThan(0.5).and(px.greaterThan(0.0003)), () => {
      const dU = inBox(ground, terr.detailBox);
      const tIn = inside01(dU);
      const size: N = select(tIn, terr.size.zw, terr.size.xy);
      const p: N = select(tIn, dU, inBox(ground, terr.wideBox)).mul(size).sub(0.5);
      const f: N = fract(p);
      const hi: N = size.sub(1);
      const c0: N = clamp(floor(p), vec2(0), hi);
      const c1: N = clamp(floor(p).add(1), vec2(0), hi);
      const idAt = (c: N): N => select(tIn, detailIdsT.load(ivec2(c)).r, wideIdsT.load(ivec2(c)).r);
      const i00 = idAt(c0);
      const i10 = idAt(vec2(c1.x, c0.y));
      const i01 = idAt(vec2(c0.x, c1.y));
      const i11 = idAt(c1);
      // The point belongs to the one of the four that covers most of it
      // (bilinear), so borders follow a smooth line, not the texels' steps.
      const covOf = (v: N): N => {
        const same = (w: N): N => step(w.sub(v).abs(), 0.002);
        return mix(mix(same(i00), same(i10), f.x), mix(same(i01), same(i11), f.x), f.y);
      };
      let id: N = i00;
      let cov: N = covOf(i00);
      for (const v of [i10, i01, i11]) {
        const c = covOf(v);
        id = select(c.greaterThan(cov), v, id);
        cov = max(cov, c);
      }
      const dPx: N = cov.sub(0.5).abs().div(max(fwidth(cov), 1e-4));
      const palette: N = paletteT.load(ivec2(id.mul(255).add(0.5).floor(), 0));
      // The maps' tints are pale: livelier with "Territorios" on.
      const pal: N = vec4(clamp(mix(vec3(dot(palette.rgb, vec3(0.333))), palette.rgb, terr.mode.mul(1.2).add(1)), 0, 1), palette.a);
      // The one whose card is open or under the pointer (territories.ts), over the faint look too («¿Qué es esto?»).
      const emph: N = clamp(pal.a.sub(0.51).mul(2), 0, 1);
      // With the camera near the ground only the chosen one (territories.ts setEyeHeight).
      const has: N = step(0.002, id).mul(max(terr.above, emph)).mul(select(groundView.equal(5), float(0), float(1)));
      const land = float(1).sub(max(water, sea));
      // Toward the edge that cuts a coast off (territories.ts SEAM) it all fades, over some 100 km.
      const toSeam = (s: N): N => {
        const way = s.zw.sub(s.xy);
        const p = ground.sub(s.xy);
        return length(p.sub(way.mul(clamp(dot(p, way).div(max(dot(way, way), 1e-6)), 0, 1))));
      };
      const cutOff = max(step(id.sub(terr.seamOf.x).abs(), 0.002), step(id.sub(terr.seamOf.y).abs(), 0.002));
      const whole: N = mix(float(1), smoothstep(1, 13, min(toSeam(terr.seamA), toSeam(terr.seamB))), cutOff).toVar();
      const wash: N = mix(mix(0.08, 0.18, land), mix(0.16, 0.36, land), terr.mode).add(emph.mul(0.25)).mul(smoothstep(0.001, 0.008, px)).mul(has).mul(whole);
      color.assign(mix(color, color.mul(0.6).add(pal.rgb.mul(0.55)), wash));
      const half = terr.mode.mul(0.35).add(0.5).add(emph);
      const edge: N = smoothstep(half, half.add(1), dPx).oneMinus().mul(smoothstep(0.0003, 0.002, px)).mul(has).mul(whole);
      color.assign(mix(color, mix(pal.rgb.mul(0.55), vec3(1), emph.mul(0.5).add(0.15)), edge.mul(0.85)));
    });

    // The ways from afar, where the close-up ground (above) has faded:
    // their colour lit as the relief is.
    If(wayAll.greaterThan(0.004).and(close.lessThan(0.999)), () => {
      const earth = vec3(0.48, 0.39, 0.28).mul(noise(groundN.mul(3000)).mul(0.16).add(0.92));
      const stoneC = vec3(0.49, 0.47, 0.43).mul(noise(groundN.mul(9000)).mul(0.3).add(0.85));
      const c: N = earth.toVar();
      c.assign(mix(c, stoneC, way.y.add(lane.y).div(max(wayAll, 1e-3))));
      const lit = c.mul(vec3(max(dot(demN, u.sunDirection), 0).mul(0.877).mul(u.sunK).mul(sun)).add(giK.mul(u.skyK).mul(0.5)));
      color.assign(mix(color, lit, wayAll.mul(0.8).mul(float(1).sub(close.mul(0.9)))));
    });

    // By night, from low, the land with its fields and roads is as dim as the
    // walls on it (streetShade.ts nightWalls); from high it keeps the map's own night.
    color.mulAssign(mix(vec3(1), NEAR_NIGHT, close.mul(u.night).mul(clamp(max(water, sea), 0, 1).oneMinus())));

    // The weather (webgpu/weather.ts): snow by altitude, wet ground, puddles, dew, the flash.
    weatherGround(color, groundN, world, demN, px, max(water, sea));
    // The wadis running after rain (webgpu/wadis.ts): not through a river, the sea or a town.
    wadiWater(color, groundN, world, demN, px, sun, () => {
      const open: N = float(1).sub(clamp(max(water, sea).mul(4), 0, 1)).toVar();
      zonesAt(ground, false, (z) => {
        open.mulAssign(smoothstep(z.z.sub(METER * 60), z.z.sub(METER * 150).max(0), length(ground.sub(z.xy))).mul(step(0, z.z)).oneMinus());
      });
      return open;
    });

    // Bare rock before the plants (creation.ts, life.ts `barren`): no green.
    const lum = color.dot(vec3(0.3, 0.59, 0.11));
    color.assign(mix(color, vec3(lum.mul(0.85), lum.mul(0.8), lum.mul(0.74)), barren));
    const shown: N = color.mul(u.tint).toVar();
    // The end of the map goes into the horizon's colour of the hour, as the
    // sea does. (The colour painted there is a fixed one, and lit: a white
    // ragged border against any sky but noon's.)
    if (opts.rim) {
      const { min: a, max: b, horizon } = opts.rim;
      const e: N = ground.sub(vec2(...a)).div(vec2(b[0] - a[0], b[1] - a[1]));
      const inner = min(min(e.x, e.x.oneMinus()), min(e.y, e.y.oneMinus()).mul(1.4));
      shown.assign(mix(shared({ value: horizon }, horizon), shown, smoothstep(...RIM, inner)));
    }
    return vec4(shown, 1);
  })();
  return m;
}
