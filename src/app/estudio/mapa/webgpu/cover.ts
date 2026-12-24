// What grows and lies on the ground near the camera, in TSL: grass.ts (the
// blades), groundCover.ts (stones and shrubs) and flora.ts (wildflowers).
// Placement is in the vertex stage: each copy finds its spot in the patch round the camera and
// its height and kind of ground from the small maps the CPU fills when the
// camera has moved on. (Moving it to a compute pass that keeps only the
// copies that grow, drawn indirectly, is left for later: the patches are
// small, and most copies that don't grow cost only their vertex stage.)
import * as THREE from "three/webgpu";
import { Fn, attribute, clamp, cos, float, floor, fract, length, mix, normalize, normalGeometry, normalLocal, normalViewGeometry, positionGeometry, pow, instanceIndex, select, sin, smoothstep, step, storage, texture, uint, uv, varying, varyingProperty, vec2, vec3, vec4 } from "three/tsl";
import { METER } from "../units";
import type { PatchCopies } from "../patchChunks";
import { shared, u, type N } from "./common";
import { dewBeads, dewed, snowLies, weatherNodes } from "./weather";
import { withSkyVisibility } from "./gi"; // [gi hook, row 48]

type V2 = { value: THREE.Vector2 };
type Num = { value: number };
type Tex = { value: THREE.Texture };

/** The maps of a patch, read in the vertex stage (no derivatives there). */
const at = (t: THREE.Texture, p: N): N => (texture(t, p) as N).level(0);

/** A copy's place in the patch and its random numbers: the copies come in the chunks the CPU listed (patchChunks.ts). */
const copyOf = (c: PatchCopies): { aOffset: N; aRand: N } => {
  const chunks = new THREE.StorageBufferAttribute(c.chunks, 1);
  const offsets = new THREE.StorageBufferAttribute(c.offsets, 2);
  const rands = new THREE.StorageBufferAttribute(c.rands, 4);
  c.send = () => (chunks.needsUpdate = true);
  c.free = () => [chunks, offsets, rands].forEach((a) => a.dispose());
  const size = uint(c.size);
  const chunk: N = (storage(chunks, "uint", chunks.count) as N).toReadOnly().element(instanceIndex.div(size));
  const at: N = chunk.mul(size).add(instanceIndex.mod(size));
  return { aOffset: (storage(offsets, "vec2", offsets.count) as N).toReadOnly().element(at), aRand: (storage(rands, "vec4", rands.count) as N).toReadOnly().element(at) };
};

export type GrassUniforms = { grassCenter: V2; grassTexCenter: V2; grassSpan: Num; grassHeight: Tex; grassDensity: Tex; grassCrop: Tex; grassCropColor: Tex; grassFade: Num; /** How much of the near layer is out: from higher up its thick grass is a green disc. */ grassNear: Num };

/**
 * grass.ts's blades: one layer (`patch` wide, `hole`: what the nearer layer
 * covers, `edge`: where it starts to thin). `crops`: the fields' stalks, from
 * the crop maps (how thick, how tall, their colour) instead of the grass's.
 */
export function grassNodeMaterial(g: GrassUniforms, copies: PatchCopies, patch: number, hole: number, edge: number, crops = false) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  // Both sides lit as the front: the back of a blade or a card is not in
  // its own shadow.
  m.normalNode = normalViewGeometry;
  const center = shared(g.grassCenter, new THREE.Vector2());
  const texCenter = shared(g.grassTexCenter, new THREE.Vector2());
  const span = shared(g.grassSpan, 0);
  const fade = shared(g.grassFade, 1);
  const nearK = shared(g.grassNear, 1);
  const { aOffset, aRand } = copyOf(copies);
  // Set in the vertex stage, read in the fragment one.
  const tip: N = varyingProperty("float", "vGrassTip");
  const tint: N = varyingProperty("vec3", "vGrassTint");
  // Metres across and up the blade, and its own number, for the dew's drops.
  const leaf: N = varyingProperty("vec3", "vGrassLeaf");
  m.positionNode = Fn(() => {
    const t: N = u.time;
    const p: N = positionGeometry;
    // Each blade keeps its spot on the ground: the patch wraps around the
    // camera's target, so blades only come and go at its edge.
    const world: N = aOffset.add(floor(center.sub(aOffset).div(patch).add(0.5)).mul(patch));
    const rel = world.sub(center).div(patch);
    const uvG = world.sub(texCenter).div(span).add(0.5);
    const dens = at(g.grassDensity.value, uvG).r;
    // Shrink toward the patch's edge, so it never shows.
    let e: N = float(1).sub(smoothstep(edge, 0.5, length(rel).add(aRand.y.sub(0.5).mul(0.12))));
    // The far layer leaves out what the near one covers, blending across.
    if (hole > 0) e = e.mul(smoothstep(nearK.mul(hole * 0.8).sub(0.1 * METER), nearK.mul(hole), length(world.sub(center)).add(aRand.x.sub(0.5).mul(nearK).mul(hole * 0.2))));
    const cropHere: N = at(g.grassCrop.value, uvG);
    // Fewer blades toward the edge too, not only smaller ones: all of them
    // shrinking together drew the patch's round outline from above.
    const thin = crops ? 1 : float(1).sub(smoothstep(hole > 0 ? 0.14 : 0.06, 0.5, length(rel).add(sin(world.x.mul(1900).add(sin(world.y.mul(1300)).mul(2))).mul(sin(world.y.mul(2300))).mul(0.11))).pow(0.6).mul(0.95));
    const ground = at(g.grassHeight.value, uvG).r;
    // (No wild grass over the snow.)
    const grow = step(aRand.x, crops ? cropHere.r : hole > 0 ? dens.mul(thin) : dens.mul(thin).mul(nearK)).mul(e).mul(fade).mul(crops ? 1 : snowLies(ground, world).oneMinus());
    const h = (crops ? cropHere.g.mul(aRand.y.mul(0.35).add(0.8)) : aRand.y.mul(aRand.y).mul(0.45).add(0.25)).mul(METER).mul(grow);
    const w = (crops ? aRand.w.mul(0.4).add(0.8) : aRand.w.mul(0.3).add(0.35)).mul(METER).mul(grow);
    const c = cos(aRand.z);
    const s = sin(aRand.z);
    // The wind: gusts rolling across, and each blade's own flutter.
    const gust = sin(world.x.mul(2200).add(t.mul(1.6))).mul(0.5).add(sin(world.y.mul(1700).add(t.mul(1.1))).mul(0.5));
    // Stronger and faster with the weather's wind (weather.ts), bent the way it blows.
    const windN: N = weatherNodes.wind;
    const strength = length(windN);
    const lean: N = normalize(windN.add(vec2(1, 0.4).mul(0.6)));
    const bend = gust.mul(0.35).add(0.25).add(sin(t.mul(strength.mul(0.4).add(4)).add(aRand.z.mul(7))).mul(0.15)).mul(strength.mul(0.09).add(0.55)).mul(p.y).mul(p.y);
    tip.assign(p.y);
    const blade: N = attribute("aBlade", "vec3");
    leaf.assign(vec3(blade.x.mul(w), blade.y.mul(h), 0).div(METER).add(vec3(0, 0, fract(aRand.x.mul(7.1).add(blade.z.mul(0.31))))));
    // Greener and drier blades, mixed; a crop's own colour.
    if (crops) tint.assign(at(g.grassCropColor.value, uvG).rgb.mul(aRand.w.mul(0.3).add(0.85)));
    else tint.assign(mix(vec3(0.16, 0.2, 0.05), vec3(0.42, 0.36, 0.13), aRand.w.mul(0.8).add(aRand.y.mul(0.2))));
    return vec3(
      p.x.mul(c).sub(p.z.mul(s)).mul(w).add(bend.mul(h).mul(lean.x).mul(0.65)).add(world.x),
      p.y.mul(h).add(ground),
      p.x.mul(s).add(p.z.mul(c)).mul(w).add(bend.mul(h).mul(lean.y).mul(0.65)).add(world.y)
    );
  })();
  // Crops: stems greener below, the ears the crop's colour.
  const bare: N = crops ? mix(tint.mul(vec3(0.55, 0.75, 0.45)), tint, smoothstep(0.45, 0.8, tip)).mul(tip.mul(0.6).add(0.5)) : tint.mul(tip.mul(0.75).add(0.45));
  const dew = dewBeads(dewed(bare, tip), leaf.xy, leaf.z, smoothstep(0.1, 0.8, tip));
  m.colorNode = vec4(dew.color, 1);
  m.emissiveNode = dew.shine;
  // [gi hook, row 48] In a valley or a gorge, as dark as the ground under them.
  return withSkyVisibility(m);
}

export type CoverUniforms = { coverCenter: V2; coverTexCenter: V2; coverPatch: Num; coverSpan: Num; coverHeight: Tex; coverLand: Tex; coverFade: Num };

/** groundCover.ts's stones (`map` null) and shrubs (two pictures side by side in `map`). `tex`: samples of its maps across. */
export function coverNodeMaterial(cu: CoverUniforms, copies: PatchCopies, kind: "stone" | "shrub", map: THREE.Texture | null, tex: number) {
  const m = new THREE.MeshLambertNodeMaterial({ side: map ? THREE.DoubleSide : THREE.FrontSide, alphaTest: map ? 0.5 : 0 });
  if (map) m.normalNode = normalViewGeometry;
  const center = shared(cu.coverCenter, new THREE.Vector2());
  const texCenter = shared(cu.coverTexCenter, new THREE.Vector2());
  const patch = shared(cu.coverPatch, 0);
  const span = shared(cu.coverSpan, 0);
  const fade = shared(cu.coverFade, 1);
  const { aOffset, aRand } = copyOf(copies);
  const tint: N = varyingProperty("vec3", "vCoverTint");
  const half: N = varyingProperty("float", "vCoverHalf");
  m.positionNode = Fn(() => {
    const t: N = u.time;
    const p: N = positionGeometry;
    const world: N = aOffset.add(floor(center.sub(aOffset).div(patch).add(0.5)).mul(patch));
    const rel = world.sub(center).div(patch);
    const uvC = world.sub(texCenter).div(span).add(0.5);
    const land: N = at(cu.coverLand.value, uvC);
    const ground = at(cu.coverHeight.value, uvC).r;
    const edge = float(1).sub(smoothstep(0.08, 0.5, length(rel).add(aRand.y.sub(0.5).mul(0.25))));
    // Under the snow the stones, and all but a few shrubs (weather.ts).
    const bare = snowLies(ground, world).mul(kind === "stone" ? 1 : 0.93).oneMinus();
    const texel = 1 / tex;
    const hx = at(cu.coverHeight.value, uvC.add(vec2(texel, 0))).r.sub(at(cu.coverHeight.value, uvC.sub(vec2(texel, 0))).r);
    const hz = at(cu.coverHeight.value, uvC.add(vec2(0, texel))).r.sub(at(cu.coverHeight.value, uvC.sub(vec2(0, texel))).r);
    const slope = length(vec2(hx, hz)).div(span.mul(2 / tex));
    const c = cos(aRand.z.mul(6.2832));
    const s = sin(aRand.z.mul(6.2832));
    // Its normals turned with it.
    const nl: N = normalGeometry;
    normalLocal.assign(vec3(nl.x.mul(c).sub(nl.z.mul(s)), nl.y, nl.x.mul(s).add(nl.z.mul(c))));
    if (kind === "stone") {
      const want = land.b
        .mul(land.r.oneMinus().mul(0.25).add(0.12).add(smoothstep(0.08, 0.35, slope).mul(0.9)))
        .mul(land.g.mul(0.7).oneMinus())
        .mul(land.a.mul(0.65).add(0.35));
      const grow = step(aRand.x, want.mul(bare)).mul(edge).mul(fade);
      const size = pow(aRand.w, 4).mul(0.5).add(0.08).mul(METER).mul(grow);
      const q = p.mul(size);
      tint.assign(select(aRand.y.lessThan(0.15), vec3(0.22, 0.21, 0.2), mix(vec3(0.42, 0.38, 0.32), vec3(0.56, 0.52, 0.45), aRand.y)));
      return vec3(q.x.mul(c).sub(q.z.mul(s)).add(world.x), q.y.sub(size.mul(0.08)).add(ground), q.x.mul(s).add(q.z.mul(c)).add(world.y));
    }
    const want = land.b
      .mul(land.a)
      .mul(land.g.oneMinus())
      .mul(float(1).sub(land.r.sub(0.45).abs().mul(2)).mul(0.35).add(0.12))
      .mul(float(1).sub(smoothstep(0.3, 0.6, slope)));
    // Fewer toward the edge, not only smaller: the ground paints the rest (ground.ts scrubRound).
    const grow = clamp(want.mul(edge).mul(bare).sub(aRand.x).mul(14), 0, 1).mul(fade);
    const size = aRand.w.mul(aRand.w).mul(0.8).add(0.35).mul(METER).mul(grow);
    const wide = size.mul(aRand.y.mul(0.6).add(1.1));
    const qx = p.x.mul(wide).add(sin(t.mul(1.3).add(world.x.mul(3000))).mul(p.y).mul(size).mul(0.05));
    const qy = p.y.mul(size);
    const qz = p.z.mul(wide);
    tint.assign(vec3(aRand.y.mul(0.3).add(0.85)));
    half.assign(select(aRand.y.lessThan(0.5), float(0), float(0.5)));
    return vec3(qx.mul(c).sub(qz.mul(s)).add(world.x), qy.sub(size.mul(0.05)).add(ground), qx.mul(s).add(qz.mul(c)).add(world.y));
  })();
  if (map) {
    const picture: N = texture(map, vec2(uv().x.mul(0.5).add(half), uv().y));
    const dew = dewBeads(dewed(picture.rgb.mul(tint), uv().y), uv().mul(0.7), half.add(tint.r), uv().y);
    m.colorNode = vec4(dew.color, picture.a);
    m.emissiveNode = dew.shine.mul(0.45); // (their leaves are dark: at the grass's strength they were hung with lamps)
  } else {
    // A stone's top (its turned normal: the cover stands unturned in the
    // world). Not three's normalWorldGeometry: see standardNodeMaterial.
    m.colorNode = vec4(dewed(tint, (varying(normalLocal.y) as N).max(0)), 1);
  }
  return withSkyVisibility(m); // [gi hook, row 48]
}

/** flora.ts's clumps: the atlas's picture of each copy's kind (`kinds` side by side). */
export function floraNodeMaterial(map: THREE.Texture, kinds: number) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
  // Both sides lit as the front: the back of a blade or a card is not in
  // its own shadow.
  m.normalNode = normalViewGeometry;
  const kind: N = attribute("aKind", "float");
  const picture: N = texture(map, vec2(uv().x.add(kind).div(kinds), uv().y));
  const dew = dewBeads(dewed(picture.rgb, uv().y), uv().mul(0.4), kind.mul(0.13), uv().y);
  m.colorNode = vec4(dew.color, picture.a);
  m.emissiveNode = dew.shine;
  return withSkyVisibility(m); // [gi hook, row 48]
}
