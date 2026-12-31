// The map's own node materials (TSL): masonry, the city walls, the streets,
// the glTF models' materials, point sprites. What each leaves out is listed
// with it.
import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  abs,
  attribute,
  cameraViewMatrix,
  cos,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  fract,
  instanceColor,
  instancedBufferAttribute,
  length,
  materialColor,
  materialRoughness,
  max,
  min,
  mix,
  normalGeometry,
  normalLocal,
  normalViewGeometry,
  normalWorld,
  mx_noise_float,
  normalize,
  positionGeometry,
  positionLocal,
  positionView,
  positionWorld,
  pow,
  select,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from "three/tsl";
import { MASONRY_AO_ALBEDO, MASONRY_ATLAS, MASONRY_INDEX, MASONRY_RELIEF, masonryMaps, onMasonryMaps, startMasonryMaps } from "../masonry";
import { METER } from "../units";
import { noise, reliefOn, u, type N } from "./common";
import { dewed, weatherNodes, weatherOnSurface } from "./weather";
import { withGi } from "./gi"; // [gi hook, row 48]
import { nightWalls, streetSky, type InStreet } from "./streetShade";

/** How deep the masonry's stones stand out, read from its picture (metres per unit of brightness). */
const MASONRY_COURSE_DEPTH = 0.08;

/** A node material with a glTF material's own values and pictures. */
function withValues(src: THREE.MeshStandardMaterial) {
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

/**
 * Another glTF material drawn with the nodes `made` (standardNodeMaterial)
 * already has: its own values and pictures, the same shader (three reads
 * those from the material of what it draws). Only for one with the same
 * kinds of pictures.
 */
export function likeNodeMaterial(src: THREE.MeshStandardMaterial, made: THREE.NodeMaterial) {
  const m = withValues(src);
  m.colorNode = made.colorNode;
  m.roughnessNode = (made as THREE.MeshStandardNodeMaterial).roughnessNode;
  m.positionNode = made.positionNode;
  m.maskNode = made.maskNode;
  m.aoNode = made.aoNode;
  // (The probes' light, webgpu/gi.ts withGi: set on the material itself.)
  if (Object.hasOwn(made, "setupLightMap")) (m as unknown as { setupLightMap: unknown }).setupLightMap = (made as unknown as { setupLightMap: unknown }).setupLightMap;
  Object.assign(m.userData, made.userData);
  return m;
}

/** A glTF model's material as a node material (same look, no onBeforeCompile). */
/**
 * A model's material as a node material, with the weather on it. `albedo`
 * changes its colour before the weather (a house's tint per copy:
 * webgpu/models.ts). `roofs`: a house, whose snow lies by the lie of its
 * faces as well as by its normal picture (weatherOnSurface).
 * `plant`: a tree or a shrub. Houses and plants take the dew, people and
 * beasts don't. `inStreet`: a house or a person in a town, who get less of the
 * sky in its lanes (streetShade.ts; not where a card is baked).
 */
export function standardNodeMaterial(src: THREE.MeshStandardMaterial, albedo?: (rgb: N) => N, roofs = false, plant = false, inStreet?: InStreet) {
  const m = withValues(src);
  // The weather: wet surfaces darker and glossier, snow on what faces up
  // (webgpu/weather.ts). The map's own colour and alpha are kept.
  // How far the face itself looks up, without its normal picture. The
  // models' copies leave their placed normal in normalLocal, and their group
  // only moves, so that is the world's. Not three's normalWorldGeometry: with
  // it in a house's material, every house left the picture whenever the glow
  // on what is picked (webgpu/pickGlow.ts) drew its mask in the same frame.
  const faceUp: N = roofs || plant ? varying(normalLocal.y) : null;
  const w = roofs ? weatherOnSurface(max(normalWorld.y, faceUp), true) : weatherOnSurface(normalWorld.y);
  // On a tree it lies in clumps between which the leaves show, darker
  // against it: white on every face that looks up, the Lebanon's cedars were
  // white discs near by and pale specks on the white ground from afar.
  // (The noise repeats every 180 m: its hash falls into stripes on numbers as large as the map's.)
  const lies: N = plant ? w.snow.mul(smoothstep(0.42, 0.62, noise(fract(positionWorld.xz.div(METER * 0.7 * 256)).mul(256)))).mul(0.8) : w.snow.mul(roofs ? 0.95 : 0.85);
  const base: N = vec4(materialColor as N);
  const rgb: N = albedo ? albedo(base.rgb) : base.rgb;
  const damp: N = faceUp ? smoothstep(plant ? 0 : 0.5, 0.9, faceUp) : null;
  m.colorNode = vec4(mix((damp ? dewed(rgb, damp) : rgb).mul(float(1).sub(w.wet.mul(0.25))), vec3(0.9, 0.92, 0.96), lies), base.a);
  m.roughnessNode = materialRoughness.mul(float(1).sub(w.wet.max(damp ? damp.mul(weatherNodes.dew).mul(0.6) : 0).mul(0.5)));
  m.userData.inStreet = inStreet;
  // [gi hook, row 48] The light of the land (webgpu/gi.ts): sky visibility and the probes.
  return withGi(m, undefined, inStreet && streetSky(inStreet), inStreet === "house" ? nightWalls() : undefined);
}

/** How far a plain piece's colour (clay, cloth, fruit) wanders from its own tone. */
const PLAIN_MOTTLE = 0.4;
/** How much of the sky's light a great building's wall loses at its foot, and what the soil makes of the stone's colour there. */
const FOOT_SHADE = 0.75;
const FOOT_SOIL: N = vec3(0.5, 0.42, 0.34);

/**
 * masonry.ts in TSL: the PBR atlas (fieldstone, ashlar, plaster, mud and
 * fired brick, earth, basalt, wood) laid on each face by position, one
 * material per face from its vertex colour. The relief's tangent frame comes
 * from screen derivatives (the compute pass places the copies, so their
 * matrix is not at hand here); on models built in metres they are precise.
 * `instanced`: copies with their own colour (InstancedMesh.setColorAt), read
 * with the vertex colour to tell the materials apart. `dressed`: stone is
 * ashlar (masonry.ts). `darkest`: the most baked occlusion a face may show (0-1).
 * `inStreet`: as standardNodeMaterial's.
 */
export function masonryNodeMaterial(unitsPerMeter: number, opts: { instanced?: boolean; dressed?: boolean; darkest?: N; inStreet?: InStreet } = {}) {
  const dressed = opts.dressed === true;
  // Occlusion per vertex (vertexAO.ts `aAO`), 0 where the geometry has none;
  // 2 more on a piece that is no masonry (buildings.ts Builder.plain).
  const written: N = Fn((builder: N) => (builder.hasGeometryAttribute("aAO") ? attribute("aAO", "float") : float(0)))();
  const plain: N = step(1.5, written);
  const baked: N = written.sub(plain.mul(2));
  const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true, envMapIntensity: 0.45 });
  startMasonryMaps();
  // The atlas starts neutral; swapping the base node's texture reaches every read of it.
  const mapA: N = texture(masonryMaps.a.value);
  const mapB: N = texture(masonryMaps.b.value);
  onMasonryMaps(() => {
    mapA.value = masonryMaps.a.value;
    mapB.value = masonryMaps.b.value;
  });
  const I = MASONRY_INDEX;
  const { cols, rows, tile } = MASONRY_ATLAS;
  const scale = vec2(1 / cols, 1 / rows);

  const base: N = opts.instanced ? vertexColor().rgb.mul(instanceColor) : vertexColor().rgb;
  const opening = float(1).sub(smoothstep(0.035, 0.05, dot(base, vec3(0.299, 0.587, 0.114))));
  /** Without courses, joints or stones: an opening, or a plain piece. */
  const bare = max(opening, plain);
  const n = normalize(normalGeometry);
  const top = smoothstep(0.6, 0.9, n.y);
  // The material of the face (masonry.ts CLASSIFY), judged on the colour as written (sRGB).
  const c: N = pow(max(base, vec3(0)), vec3(1 / 2.2));
  const hi = max(c.r, max(c.g, c.b));
  const lo = min(c.r, min(c.g, c.b));
  const lum = dot(c, vec3(0.299, 0.587, 0.114));
  const sat = hi.sub(lo).div(max(1e-3, hi));
  const hue = select(c.r.greaterThanEqual(hi), c.g.sub(c.b).div(max(1e-3, c.r.sub(c.b))), float(2));
  const brown = sat.greaterThan(0.38).and(hue.greaterThan(0.3)).and(hue.lessThan(0.7));
  const plaster = dressed ? lum.greaterThan(0.86) : lum.greaterThan(0.68).and(sat.lessThan(0.36));
  const stone = float(dressed ? I.ashlar : I.fieldstone);
  const brick = select(hue.lessThan(0.45), float(I.firedbrick), float(I.mudbrick));
  const basalt = select(lum.lessThan(0.42).and(sat.lessThan(0.2)), float(I.basalt), stone);
  // Of the great buildings, a level face as pale as their stone is a floor of
  // slabs (a court, a wall's top), not a roof of beaten earth, which is darker
  // and yellower: laid with the ashlar's own blocks, 2 m of them a tile.
  const floor: N = dressed ? lum.greaterThan(0.7).and(sat.lessThan(0.23)) : top.lessThan(-1);
  // A crag's own tones (monuments.ts acropolis): the same picture as bare ground, on every side.
  const rock: N = dressed ? sat.greaterThan(0.28).and(sat.lessThan(0.36)).and(lum.greaterThan(0.42)).and(lum.lessThan(0.585)) : top.lessThan(-1);
  // And what is greener than it is red or blue is still water, in a pool
  // (monuments.ts WATER): smooth, with the sky in it and a slight ripple.
  const water: N = dressed ? step(c.r.mul(1.25), c.g).mul(step(c.b, c.g)).mul(top).mul(plain.oneMinus()) : float(0);
  // (A plain piece only takes the earth's faint mottling.)
  const kind: N = select(
    plain.greaterThan(0.5),
    float(I.earth),
    select(
      brown.and(lum.lessThan(0.42)),
      float(I.wood),
      select(top.greaterThan(0.5).and(plaster.not()).and(floor.not()).or(rock), float(I.earth), select(plaster, float(I.plaster), select(sat.greaterThan(0.36), brick, basalt)))
    )
  );

  // Laid on each face from its own position: 2 m of wall per tile.
  const P: N = varying(positionGeometry.div(unitsPerMeter));
  const p = P.mul(0.5);
  const an = abs(n);
  const uvF: N = select(an.x.greaterThan(an.z), select(an.y.greaterThan(an.x), p.xz, p.zy), select(an.y.greaterThan(an.z), p.xz, p.xy));
  const cell = vec2(kind.mod(cols), kind.div(cols).floor());
  const f = fract(uvF).mul(0.98).add(0.01).add(cell).mul(scale);
  const dx: N = dFdx(uvF);
  const dy: N = dFdy(uvF);
  const gx = dx.mul(0.98).mul(scale);
  const gy = dy.mul(0.98).mul(scale);
  const texA: N = mapA.sample(f).grad(gx, gy);
  const occ: N = opts.darkest ? min(baked, opts.darkest) : baked;
  // A great building's walls toward their foot (townMonuments.ts `aFoot`,
  // the height over the ground there, 1 where the shade has fallen to a third): less sky and more dark earth in view, and
  // the soil the rain throws up. Without it the temple mount kept one pale
  // tone in the shade down to a clean edge on the dark hill, and seemed to float.
  const near: N = Fn((builder: N) => (builder.hasGeometryAttribute("aFoot") ? max(attribute("aFoot", "float"), 0).negate().exp() : float(0)))();
  const soil: N = near.mul(near);

  m.colorNode = Fn(() => {
    // Large-scale variation over the building (the earth tile, wide), and grime near the ground.
    // (Across the face, not over the ground: that drew each tall wall in upright streaks.)
    const wideUV = uvF.mul(0.074);
    const wideCell = vec2(I.earth % cols, Math.floor(I.earth / cols));
    const wide = (mapA.sample(fract(wideUV).mul(0.98).add(0.01).add(wideCell).mul(scale)) as N).grad(dFdx(wideUV).mul(scale), dFdy(wideUV).mul(scale)).r.mul(2);
    const grime = mix(0.72, 1, smoothstep(0, 1.4, P.y));
    const k = mix(mix(texA.r.mul(2).mul(mix(1, wide, 0.35)).mul(mix(grime, 1, top)), texA.r.mul(2).sub(1).mul(PLAIN_MOTTLE).add(1), plain), 1, opening);
    // Part of the occlusion in the colour (masonry.ts MASONRY_AO_ALBEDO).
    const clean = vec3(k.mul(float(1).sub(occ.mul(MASONRY_AO_ALBEDO).mul(opening.oneMinus()))));
    const lit = clean.mul(mix(vec3(1), FOOT_SOIL, soil.mul(opening.oneMinus()))).toVar();
    // The weather: wet stone darker, snow on the tops (webgpu/weather.ts).
    const w = weatherOnSurface(n.y);
    // The material multiplies this by the face's own colour, so the snow is
    // divided by it: on an earth roof or a tan wall it came out tan.
    if (dressed) lit.assign(mix(lit, vec3(sin(P.x.mul(0.31).add(P.z.mul(0.17))).mul(sin(P.z.mul(0.27).sub(P.x.mul(0.11)))).mul(0.12).add(1)), water));
    return vec4(mix(dewed(lit, top.mul(opening.oneMinus())).mul(float(1).sub(w.wet.mul(0.3).mul(opening.oneMinus()))), vec3(0.9, 0.92, 0.96).div(max(base, vec3(0.04))), w.snow.mul(opening.oneMinus())), 1);
  })();
  const rough: N = mix(mix(texA.g, 0.3, weatherOnSurface(n.y).wet.mul(0.8)), 0.92, opening);
  m.roughnessNode = dressed ? mix(rough, 0.08, water) : rough;
  // The hollows (mortar joints, pits) see less of the sky.
  // The rest of the occlusion per vertex on the sky's light.
  // The joints and hollows darker than the picture alone makes them: on a
  // face out of the sun the occlusion is all that shows its relief.
  m.aoNode = mix(pow(texA.b, mix(float(1), float(1.8), reliefOn.masonry.min(1))), 1, bare).mul(float(1).sub(occ).div(max(float(1).sub(occ.mul(MASONRY_AO_ALBEDO)), 1e-3))).mul(float(1).sub(near.mul(FOOT_SHADE)));
  m.normalNode = Fn(() => {
    const N0: N = normalViewGeometry;
    // Texels per pixel: the relief is gone by the time 8 texels share one.
    const texels = max(length(dx), length(dy)).mul(tile);
    const strength: N = float(MASONRY_RELIEF).mul(smoothstep(1.5, 8, texels).oneMinus()).mul(bare.oneMinus()).toVar();
    // The cotangent frame of the face's picture (Mikkelsen, "Bump mapping unparametrized surfaces").
    // (Assigned before the branch: derivatives are taken only there.)
    const q0: N = vec3(0).toVar();
    const q1: N = vec3(0).toVar();
    q0.assign(dFdx(positionView));
    q1.assign(dFdy(positionView));
    const fine: N = vec3(N0).toVar();
    // A wall over some 80 m away on a 4K screen (nearer on a smaller one) has none of it: its picture isn't read.
    If(strength.greaterThan(0), () => {
      const nxy: N = (mapB.sample(f) as N).grad(gx, gy).rg.mul(2).sub(1).toVar();
      const q1perp = cross(q1, N0);
      const q0perp = cross(N0, q0);
      const T: N = q1perp.mul(dx.x).add(q0perp.mul(dy.x));
      const B: N = q1perp.mul(dx.y).add(q0perp.mul(dy.y));
      const det = max(dot(T, T), dot(B, B));
      const s = select(det.equal(0), float(0), det.inverseSqrt());
      const nz = max(0.2, nxy.dot(nxy).oneMinus().max(0).sqrt());
      fine.assign(normalize(N0.add(T.mul(s).mul(nxy.x).add(B.mul(s).mul(nxy.y)).mul(strength).div(nz))));
    });
    // The stones' own relief at any distance: the picture's brightness as a
    // height (joints dark, faces light), bumped through its screen
    // derivatives (Mikkelsen's surface gradient). The fine normals above fade
    // out a few metres off; this reads the mip-filtered picture, so it
    // stays steady (no shimmer) and fades only as the stones themselves blur.
    // Its depth is ~4 cm, in view units: the view's size of a metre here.
    const perMeter = length(q0).div(max(length(dFdx(P)), 1e-9));
    const h = texA.r.mul(perMeter).mul(MASONRY_COURSE_DEPTH).mul(bare.oneMinus()).mul(reliefOn.masonry);
    const r1 = cross(q1, fine);
    const r2 = cross(fine, q0);
    const det2 = dot(q0, r1);
    const grad = r1.mul(dFdx(h)).add(r2.mul(dFdy(h))).mul(det2.sign());
    const stony: N = normalize(fine.mul(det2.abs()).sub(grad));
    if (!dressed) return stony;
    const t: N = u.time;
    const ripple = vec3(sin(P.x.mul(2.1).add(P.z.mul(1.3)).add(t.mul(0.9))).add(sin(P.z.mul(3.7).sub(P.x.mul(0.8)).sub(t.mul(1.3)))).mul(0.03), 1, cos(P.x.mul(1.7).sub(P.z.mul(2.3)).add(t.mul(1.1))).add(sin(P.x.mul(4.1).add(t.mul(0.7)))).mul(0.03));
    return mix(stony, normalize(cameraViewMatrix.mul(vec4(ripple, 0)).xyz), water);
  })();
  // [reflections hook, row 48] Drawn in the water's mirror (webgpu/reflections.ts).
  m.userData.reflect = true;
  // (Only near walls and buildings: a far one is a pixel high there.)
  m.userData.built = true;
  m.userData.inStreet = opts.inStreet;
  // [gi hook, row 48] The light of the land, with the masonry's own occlusion.
  return withGi(m, m.aoNode, opts.inStreet && streetSky(opts.inStreet), nightWalls());
}


/** Weathered limestone for rock built in code (stages.ts: the tombs), over its vertex colours; positions in metres. */
export function rockNodeMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.45 });
  const p: N = positionLocal;
  // Beds lying nearly level, each worn differently; stains; pits, grit and cracks.
  const wander: N = mx_noise_float(p.mul(0.7));
  const beds: N = mx_noise_float(vec3(p.x.mul(0.35), p.y.mul(5).add(wander.mul(2.2)), p.z.mul(0.35)));
  const stains: N = mx_noise_float(p.mul(1.4).add(7));
  const pits: N = smoothstep(0.32, 0.6, mx_noise_float(p.mul(6.5)));
  const grit: N = mx_noise_float(p.mul(24));
  const cracks: N = smoothstep(0, 0.025, abs(mx_noise_float(vec3(p.x.mul(1.1), p.y.mul(2.6), p.z.mul(1.1)).add(wander)))).oneMinus();
  const k: N = float(0.98).add(beds.mul(0.16)).add(stains.mul(0.12)).add(grit.mul(0.09)).sub(pits.mul(0.16)).sub(cracks.mul(0.1));
  m.colorNode = vec4(vertexColor().rgb.mul(max(k, 0.3)).mul(0.62).mul(mix(vec3(1, 0.95, 0.85), vec3(0.94, 0.93, 0.92), smoothstep(-0.1, 0.5, stains))), 1);
  return withGi(m);
}

/**
 * The city walls' material (cityWalls.ts): masonry in metres, every vertex
 * of a stretch that has given way (`aDelay`: seconds after the fall when it
 * gives way; 1e6 never) brought down to its stub (`aStub`: the height in
 * metres it falls to) once `since` (seconds since the town's walls fell;
 * below 0, standing) passes `aDelay` + 0.05.
 */
export function wallNodeMaterial() {
  const since = { value: -1 };
  const s: N = uniform(-1).onObjectUpdate(() => since.value);
  // The end of a piece stood against the next one, baked black: seen, once that one is down.
  const material = masonryNodeMaterial(1, { darkest: select(s.greaterThanEqual(0), float(0.35), float(1)) });
  const delay: N = attribute("aDelay", "float");
  const stub: N = attribute("aStub", "float");
  const p: N = positionLocal;
  material.positionNode = select(s.greaterThanEqual(delay.add(0.05)), vec3(p.x, min(p.y, stub), p.z), p);
  return { material, since };
}


// One node material for each PointsMaterial drawn as sprites (pointSprites).
const spriteMaterials = new WeakMap<THREE.PointsMaterial, THREE.PointsNodeMaterial>();

/**
 * Points of a size (a PointsMaterial's `size`, in pixels or attenuated): on
 * WebGPU a THREE.Points is always one pixel, so each point is a quad facing
 * the screen, one copy per point, drawn by PointsNodeMaterial. The source
 * material's opacity is followed each frame. The mesh has its own geometry
 * (a quad) and stands where the points' positions say (their own space).
 */
export function pointSprites(geometry: THREE.BufferGeometry, src: THREE.PointsMaterial): THREE.Mesh {
  let m = spriteMaterials.get(src);
  if (!m) {
    m = new THREE.PointsNodeMaterial({
      size: src.size,
      sizeAttenuation: src.sizeAttenuation,
      map: src.map,
      color: src.color,
      transparent: src.transparent,
      depthWrite: src.depthWrite,
      blending: src.blending,
      fog: src.fog,
    });
    m.opacityNode = uniform(src.opacity).onRenderUpdate(() => src.opacity);
    spriteMaterials.set(src, m);
  }
  const pos = geometry.getAttribute("position");
  const quad = new THREE.PlaneGeometry(1, 1);
  const at = new THREE.InstancedBufferAttribute(pos.array as Float32Array, 3);
  const mesh = new THREE.Mesh(quad, m.clone());
  (mesh.material as THREE.PointsNodeMaterial).positionNode = instancedBufferAttribute(at);
  (mesh.material as THREE.PointsNodeMaterial).opacityNode = m.opacityNode;
  mesh.count = pos.count;
  mesh.frustumCulled = false;
  return mesh;
}
