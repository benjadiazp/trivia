// Near levels and their fades share shaders. The same instance transform,
// tint and animation also serve the distant cards and the selection glow.

import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  attribute,
  float,
  fract,
  select,
  smoothstep,
  mix,
  normalWorld,
  instanceIndex,
  int,
  ivec2,
  mat3,
  mat4,
  normalLocal,
  tangentLocal,
  positionGeometry,
  positionLocal,
  renderGroup,
  screenCoordinate,
  texture,
  uint,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  max,
} from "three/tsl";
import { bundleTint, cardColours, dressAlbedo, kitOf, lookOfCode } from "./dress";
import { kitShown } from "./kit";
import type { N } from "./common";
import { animTime, clipClock } from "../animation";
import { likeNodeMaterial, masonryNodeMaterial, standardNodeMaterial } from "./materials";
import { weatherNodes } from "./weather";
import { fillSails, frondGreen, plantSway, setSail, type WindMove } from "./sway";
import { reflectUniforms } from "./reflections";
import { type ModelVertex, ENTRY, DRAW_ROWS, IK_ROWS } from "./modelLayout";

/** The stand-in for a kind's bones (animation.ts halfTexture: read by the texel, unfiltered). */
const noBones = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType, undefined, undefined, undefined, THREE.NearestFilter, THREE.NearestFilter);
noBones.needsUpdate = true;

export function createModelMaterials(
  vertex: ModelVertex,
  drawStore: N,
  ikRead: N,
  originRel: THREE.Vector3,
  frameAt: THREE.Vector3,
  standC: N,
) {
  // --- List entries: the copy's index, and its fade (FADE) ---------------------------
  /** This instance's copy in the list starting at `listBase` (the fade bits taken off). */
  const copyAt = (listBase: N): N => vertex.list.element(listBase.add(instanceIndex)).bitAnd(uint(ENTRY));
  /**
   * Whether this pixel is the draw's own, for a copy fading between two
   * levels (true for one that isn't): the farther level takes the pixels
   * whose dither is under how far the copy is through the band, the nearer
   * one the rest. Interleaved gradient noise on the pixel (of the view, or
   * of the shadow map in its pass): both draws see the same value.
   */
  const fadeKeep = (listBase: N): N => {
    const e: N = vertex.list.element(listBase.add(instanceIndex));
    const q: N = varying(float(e.shiftRight(uint(24)).bitAnd(uint(127))));
    const farther: N = varying(float(e.shiftRight(uint(31))));
    return Fn(() => {
      const px: N = screenCoordinate.xy.floor();
      const noise: N = fract(fract(px.x.mul(0.06711056).add(px.y.mul(0.00583715))).mul(52.9829189));
      const t: N = q.sub(1).div(126);
      return q.lessThan(0.5).or(select(farther.greaterThan(0.5), noise.lessThan(t), noise.greaterThanEqual(t)));
    })();
  };

  // --- Materials: one node material per source material and animation -----------------
  const nodeMaterials = new Map<string, THREE.Material>();
  const sourceIds = new WeakMap<THREE.Material, number>();
  let nextSource = 0;
  /**
   * The copy's place in the vertex stage: its index from the level's list,
   * then the part's own transform, the animation, its size, facing and place.
   * The per-part values come from the mesh (one material serves many parts).
   * `picked`: that one copy instead of the list's (pickGlow.ts).
   * `anim`: the bones' texture, or "own": each draw's own (its userData.anim),
   * for a shader many kinds share.
   */
  const placeCopy = (anim: { texture: THREE.DataTexture } | "own" | null, wind: WindMove | null = null, picked?: N) => {
    // The part's values come from the draws' storage buffer (drawData), by
    // one per-object number: three updated four uniforms (three of them
    // matrices) per draw per render, each compared and written on its own.
    // (A shared shader's bones change with the draw, in the same call. The stand-in is of the same kind as the real ones.)
    const bones: N = anim ? texture(anim === "own" ? noBones : anim.texture, ivec2(0, 0)).setSampler(false) : null;
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => {
      if (anim === "own") bones.value = object.userData.anim.texture;
      return object.userData.draw;
    });
    const row = (k: number): N => drawStore.element(at.mul(DRAW_ROWS).add(k));
    return Fn((builder: N) => {
      const listBase: N = uint(row(12).x);
      const local: N = mat4(row(0), row(1), row(2), row(3));
      const localInverse: N = mat4(row(4), row(5), row(6), row(7));
      const localNormal: N = mat3(row(8).xyz, row(9).xyz, row(10).xyz);
      // A level with a baked normal map carries tangents: they turn with the copy too.
      const tangents = builder.hasGeometryAttribute("tangent") as boolean;
      const idx = picked ?? copyAt(listBase);
      const { py, ss } = standing(idx);
      const p = vec4(positionLocal, 1).toVar();
      // What a person carries (webgpu/kit.ts): the pieces this copy doesn't
      // fold to nothing.
      if (builder.hasGeometryAttribute("kit")) {
        const code: N = vertex.tilt.element(idx).w;
        const shown: N = kitShown(kitOf(code), uint(attribute("kit", "float")), lookOfCode(code));
        p.assign(select(shown, p, vec4(0, 0, 0, 1)));
      }
      const n = vec3(normalLocal).toVar();
      const tg: N = tangents ? vec3(tangentLocal).toVar() : null;
      if (anim) {
        // animation.ts, in TSL: the bones of the frame each copy is at.
        const kindAt: N = uint(row(12).y).toVar();
        const smooth: N = row(12).z.greaterThan(0.5);
        const clips: N = drawStore.element(kindAt).toVar();
        const more: N = drawStore.element(kindAt.add(1)).toVar();
        const walk = { start: clips.x, frames: clips.y };
        const idle = { start: clips.z, frames: clips.w, seconds: more.x };
        const state = vertex.anim.element(idx);
        const skinIndex: N = attribute("skinIndex", "uvec4");
        const skinWeight: N = attribute("skinWeight", "vec4");
        const bone = (b: N, row: N) => {
          const x = int(b).mul(3);
          const a = bones.load(ivec2(x, row)) as N;
          const bb = bones.load(ivec2(x.add(1), row)) as N;
          const c = bones.load(ivec2(x.add(2), row)) as N;
          return mat4(a.x, bb.x, c.x, 0, a.y, bb.y, c.y, 0, a.z, bb.z, c.z, 0, a.w, bb.w, c.w, 1);
        };
        const pose = (row: N) =>
          bone(skinIndex.x, row)
            .mul(skinWeight.x)
            .add(bone(skinIndex.y, row).mul(skinWeight.y))
            .add(bone(skinIndex.z, row).mul(skinWeight.z))
            .add(bone(skinIndex.w, row).mul(skinWeight.w));
        const clip = (phase: N, start: N, frames: N) => {
          const f = phase.fract().mul(frames);
          const f0 = f.floor();
          const m: N = pose(int(f0.add(start))).toVar();
          const t = f.sub(f0);
          If(smooth.and(t.greaterThan(0.01)), () => {
            m.assign(m.mul(t.oneMinus()).add(pose(int(f0.add(1).mod(frames).add(start))).mul(t)));
          });
          return m;
        };
        // A copy's own clip from its start: played once and held at its last
        // frame, or (negative frames) looped.
        const own: N = vertex.play.element(idx);
        const once = () => {
          const frames: N = own.y.abs();
          const loops: N = own.y.lessThan(0);
          const last: N = frames.sub(1);
          // A loop runs on the free clock (a worker at it all day), a clip
          // played once on the story's.
          const along: N = select(loops, float(animTimeNode), float(clipClockNode)).sub(own.w).div(own.z);
          const f: N = select(loops, along.fract().mul(frames), along.clamp(0, 1).mul(last));
          const f0 = f.floor();
          const m: N = pose(int(f0.add(own.x))).toVar();
          const t = f.sub(f0);
          If(smooth.and(t.greaterThan(0.01)), () => {
            const next: N = select(loops, f0.add(1).mod(frames), f0.add(1).min(last));
            m.assign(m.mul(t.oneMinus()).add(pose(int(next.add(own.x))).mul(t)));
          });
          return m;
        };
        const animM: N = mat4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).toVar();
        If(state.x.greaterThan(0.5), () => {
          const w = state.w;
          const m: N = mat4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).toVar();
          // Its own clip (a loop always, one played once from its start); else walking or standing, and
          // only while starting or stopping are both clips read.
          If(own.y.lessThan(-0.5).or(own.y.greaterThan(0.5).and(float(clipClockNode).greaterThanEqual(own.w))), () => {
            m.assign(once());
          }).ElseIf(w.greaterThan(0.99), () => {
            m.assign(clip(state.y, walk.start, walk.frames));
          }).Else(() => {
            m.assign(clip(float(animTimeNode).div(idle.seconds).add(state.z), idle.start, idle.frames));
            If(w.greaterThan(0.01), () => {
              m.assign(m.mul(w.oneMinus()).add(clip(state.y, walk.start, walk.frames).mul(w)));
            });
          });
          // Feet on hills (makeIk): a person near the camera has a slot,
          // and each bone's part of the body its correction, blended by
          // the vertex's weights and put in front of the clip's pose.
          const lean0: N = vertex.tilt.element(idx);
          If(lean0.z.greaterThan(0.5).and(more.z.greaterThan(0.5)), () => {
            const at: N = uint(lean0.z).sub(1).mul(IK_ROWS);
            const rows = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()];
            const weights = [skinWeight.x, skinWeight.y, skinWeight.z, skinWeight.w];
            [skinIndex.x, skinIndex.y, skinIndex.z, skinIndex.w].forEach((b: N, k: number) => {
              const bi: N = uint(b);
              // (Each bone's group: kindRow.)
              const four: N = drawStore.element(kindAt.add(2).add(bi.shiftRight(uint(4)))).element(bi.shiftRight(uint(2)).bitAnd(uint(3)));
              const g: N = uint(four).shiftRight(bi.bitAnd(uint(3)).mul(4)).bitAnd(uint(15));
              const o: N = at.add(g.mul(3));
              for (let r = 0; r < 3; r++) rows[r].addAssign(ikRead.element(o.add(r)).mul(weights[k]));
            });
            const sum: N = skinWeight.x.add(skinWeight.y).add(skinWeight.z).add(skinWeight.w).max(1e-4);
            const [a, b, c] = rows.map((r) => r.div(sum));
            m.assign(mat4(a.x, b.x, c.x, 0, a.y, b.y, c.y, 0, a.z, b.z, c.z, 0, a.w, b.w, c.w, 1).mul(m));
          });
          // The bone matrices work in the model's metres.
          animM.assign(localInverse.mul(m).mul(local));
        });
        p.assign(animM.mul(p));
        n.assign(mat3(animM).mul(n));
        if (tg) tg.assign(mat3(animM).mul(tg));
      }
      // The part's own transform, then the copy's size, stretch, lean,
      // facing and place (models.ts: rotation (lean forward, yaw, sideways) in
      // the order YXZ).
      const at0: N = local.mul(p).xyz;
      const nm: N = localNormal.mul(n);
      // The wind (webgpu/sway.ts): a ship's sails in its own axes; a plant after it is placed.
      const sails = wind?.kind === "sail" || wind?.kind === "set";
      const metres: N = sails ? at0.toVar() : at0;
      const facing: N = sails ? nm.toVar() : nm;
      const c = py.w.cos();
      const s = py.w.sin();
      const lean: N = vertex.tilt.element(idx);
      if (sails) {
        const blows: N = weatherNodes.wind;
        const own: N = vec2(c.mul(blows.x).sub(s.mul(blows.y)), s.mul(blows.x).add(c.mul(blows.y)));
        if (wind?.kind === "set") setSail(metres, facing, lean.z.negate().clamp(0, 1), own);
        else fillSails(metres, facing, own, lean.z.negate().clamp(0, 1));
      }
      const q0 = metres.mul(ss.yzw).mul(ss.x);
      const cx = lean.x.cos();
      const sx = lean.x.sin();
      const cz = lean.y.cos();
      const sz = lean.y.sin();
      const tilt = (v: N) => {
        const a = vec3(cz.mul(v.x).sub(sz.mul(v.y)), sz.mul(v.x).add(cz.mul(v.y)), v.z);
        return vec3(a.x, cx.mul(a.y).sub(sx.mul(a.z)), sx.mul(a.y).add(cx.mul(a.z)));
      };
      const turn = (v: N) => vec3(c.mul(v.x).add(s.mul(v.z)), v.y, s.negate().mul(v.x).add(c.mul(v.z)));
      const stands: N = turn(tilt(q0)).add(py.xyz);
      // In the water's mirror a hull ends at the water: seen from under it,
      // what is below stood in the reflection as a dark hood over the boat.
      const placed: N = sails ? vec3(stands.x, max(stands.y, reflectUniforms.clipY), stands.z) : stands;
      const world: N = wind?.kind === "plant" ? placed.add(plantSway(wind.height, metres, py.xyz.add(frameNode), ss.x)) : placed;
      const nl = facing.div(ss.yzw);
      normalLocal.assign(turn(tilt(nl)).normalize());
      if (tg) {
        const tl: N = mat3(local).mul(tg).mul(ss.yzw);
        tangentLocal.assign(turn(tilt(tl)).normalize());
      }
      return world.sub(originNode);
    })();
  };
  // Where the copies are measured from: a point near the camera, the group
  // standing there (update). A copy placed at its absolute place on the GPU
  // kept only ~8 cm of precision ~750 km out (Nínive, Babilonia): the
  // pieces of a house snapped apart and into each other there, dark
  // slashes and slits that flickered as the camera moved. Placed relative
  // to it, the group's matrix (worked out on the CPU in doubles) adds the
  // rest.
  const originNode: N = uniform(new THREE.Vector3()).setGroup(renderGroup).onRenderUpdate(() => originRel);
  const frameNode: N = uniform(new THREE.Vector3()).setGroup(renderGroup).onRenderUpdate(() => frameAt);
  const standNode: N = uniform(1).setGroup(renderGroup).onRenderUpdate(() => standC.value);
  /** A copy's place (x and z from frameAt) and facing, and its size and stretch, in the vertex stage. */
  const standing = (idx: N): { py: N; ss: N } => {
    const at: N = vertex.pos.element(idx);
    const size: N = vertex.scale.element(idx);
    return { py: vec4(at.x, at.y.mul(select(size.x.lessThan(0), standNode, float(1))), at.z, at.w), ss: vec4(size.x.abs(), size.yzw) };
  };
  // In the render's shared group, not copied into each draw's own buffer.
  const animTimeNode: N = uniform(0).setGroup(renderGroup).onRenderUpdate(() => animTime.value);
  const clipClockNode: N = uniform(0).setGroup(renderGroup).onRenderUpdate(() => clipClock.value);
  // --- A house's tint (models.ts packTint): plaster and roof, read per copy ----------
  /** A packed tint as a multiplier (0: none, white). */
  const decodeTint = (p: N): N => {
    const q: N = uint(p);
    const c: N = vec3(float(q.bitAnd(uint(255))), float(q.shiftRight(uint(8)).bitAnd(uint(255))), float(q.shiftRight(uint(16)).bitAnd(uint(255)))).div(128);
    return select(p.lessThan(0.5), vec3(1), c);
  };
  /** The copy's plaster and roof tints, worked out in the vertex stage (from the draw's list, as placeCopy). */
  const copyTint = (listBaseOf?: N, dress = false) => {
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.draw);
    const listBase: N = listBaseOf ?? uint(drawStore.element(at.mul(DRAW_ROWS).add(12)).x);
    const t: N = vertex.tilt.element(copyAt(listBase));
    const own = { plaster: decodeTint(t.z), roof: decodeTint(t.w) };
    const { plaster, roof } = dress ? cardColours(t.w, own.plaster, own.roof) : own;
    return { plaster: varying(plaster), roof: varying(roof) };
  };
  /**
   * The tint on a colour: the roof's where `roofness` (what faces up), the
   * plaster's elsewhere, only on the light parts of the picture (plaster,
   * whitewash, rolled clay): doors, timber, openings and shadowed recesses
   * keep their own colour.
   * A roof tint over 1.2 is a lift for a kind whose roof is painted too dark
   * (cityProfiles.ts LIFT): it is for the dark part, which else has no tint
   * at all, and what is light there already gets only the land's colour.
   */
  const tintAlbedo = (rgb: N, plaster: N, roof: N, roofness: N): N => {
    const light: N = smoothstep(0.1, 0.32, rgb.dot(vec3(0.2126, 0.7152, 0.0722)));
    const lift: N = smoothstep(1.1, 1.3, roof.x);
    const lit: N = mix(plaster, mix(roof, vec3(0.94, 0.92, 0.88), lift), roofness);
    return rgb.mul(mix(mix(vec3(1), roof, lift.mul(roofness)), lit, light));
  };
  /** The copy's second tint as it is (a person's dress code when negative: webgpu/dress.ts), and its kind's colours there. */
  const copyDress = () => {
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.draw);
    const row = (k: number): N => drawStore.element(at.mul(DRAW_ROWS).add(k));
    const local: N = mat4(row(0), row(1), row(2), row(3));
    return {
      // Flat: blended across a face, a number this long loses its last bits,
      // and the cloth came out speckled with other people's colours.
      code: (varying(vertex.tilt.element(copyAt(uint(row(12).x))).w) as N).setInterpolation(THREE.InterpolationSamplingType.FLAT),
      zone: (varying(drawStore.element(uint(row(12).y).add(1)).y) as N).setInterpolation(THREE.InterpolationSamplingType.FLAT),
      // Where on the body, in the model's metres and its own pose (the face is not dyed).
      at: varying(local.mul(vec4(positionGeometry, 1)).xyz),
    };
  };
  // The people's and beasts' materials (all that have bones): one set of
  // nodes for those with the same kinds of pictures, so one shader and one
  // pipeline; a kind's pictures are its own material's, its bones and clips
  // the draw's (placeCopy "own", kindRow).
  const bodies = new Map<string, THREE.NodeMaterial>();
  const bodyMaterial = (source: THREE.MeshStandardMaterial, fade: boolean) => {
    const kit = source.userData.kit === true;
    const { map, normalMap, roughnessMap, metalnessMap, aoMap, emissiveMap, alphaMap, alphaTest, vertexColors, side, transparent } = source;
    // (Two maps in one picture are one binding in the shader.)
    const oneAo = !!aoMap && aoMap === roughnessMap;
    const shape = [kit, fade, !!map, !!normalMap, !!roughnessMap, !!metalnessMap, roughnessMap === metalnessMap, oneAo && source.aoMapIntensity, vertexColors, side, transparent].join();
    // Pictures none of them has today would be read as the first one's: its own nodes then.
    const plain = (!aoMap || oneAo) && !emissiveMap && !alphaMap && !(alphaTest > 0);
    const known = plain ? bodies.get(shape) : undefined;
    if (known) return likeNodeMaterial(source, known);
    const albedo = kit ? kitCloth() : bodyDress();
    const node = standardNodeMaterial(source, albedo, false, false, "person");
    node.positionNode = placeCopy("own");
    if (fade) node.maskNode = drawFade();
    if (plain) bodies.set(shape, node);
    return node;
  };
  /** Each person's own bundle cloth (its vertices are white). */
  const kitCloth = () => {
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.draw);
    const cloth: N = varying(bundleTint(vertex.tilt.element(copyAt(uint(drawStore.element(at.mul(DRAW_ROWS).add(12)).x))).w, uint(attribute("kit", "float"))));
    return (rgb: N) => rgb.mul(cloth);
  };
  const bodyDress = () => {
    const dress = copyDress();
    return (rgb: N) => dressAlbedo(dress.zone, rgb, dress.code, dress.at);
  };
  const drawFade = () => {
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.draw);
    return fadeKeep(uint(drawStore.element(at.mul(DRAW_ROWS).add(12)).x));
  };
  const materialFor = (source: THREE.Material, boned: boolean, tinted = false, fade = false, wind: WindMove | null = null) => {
    let id = sourceIds.get(source);
    if (id === undefined) sourceIds.set(source, (id = nextSource++));
    const key = `${id}-${boned ? "a" : "s"}${tinted ? "-t" : ""}${fade ? "-f" : ""}${wind ? `-w${wind.kind === "plant" ? wind.height : ""}` : ""}`;
    let m = nodeMaterials.get(key);
    if (!m && boned) nodeMaterials.set(key, (m = bodyMaterial(source as THREE.MeshStandardMaterial, fade)));
    if (!m) {
      const masonry = source.userData.masonry as number | undefined;
      // Only the houses carry a tint: trees' pipelines stay as they were.
      const tint = tinted ? copyTint() : null;
      const albedo = tint ? (rgb: N) => tintAlbedo(rgb, tint.plaster, tint.roof, smoothstep(0.6, 0.85, normalWorld.y)) : source.userData.fronds ? frondGreen : undefined;
      const house = tinted ? "house" : undefined;
      const node = masonry !== undefined ? masonryNodeMaterial(masonry, { dressed: source.userData.masonryDressed === true, inStreet: house }) : standardNodeMaterial(source as THREE.MeshStandardMaterial, albedo, tinted, wind?.kind === "plant", house);
      if (masonry !== undefined && albedo && node.colorNode) {
        const c: N = node.colorNode;
        node.colorNode = vec4(albedo(c.rgb), c.a);
      }
      node.positionNode = placeCopy(null, wind);
      if (fade) node.maskNode = drawFade();
      nodeMaterials.set(key, (m = node));
    }
    return m;
  };

  return {
    materialFor, placeCopy, originNode, frameNode,
    cardInputs: { vertex, copyAt, standing, originNode, frameNode, copyTint, tintAlbedo, fadeKeep },
    dispose() {
      for (const material of nodeMaterials.values()) material.dispose();
    },
  };
}

export type CardInputs = ReturnType<typeof createModelMaterials>["cardInputs"];
