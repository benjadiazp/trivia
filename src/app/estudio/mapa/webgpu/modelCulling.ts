// Model visibility, level of detail and indirect draw counts. The main
// view and water reflection run the same three passes with different
// camera uniforms. Only the main view can use the previous frame's depth.

import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  atomicAdd,
  atomicLoad,
  atomicOr,
  atomicStore,
  float,
  select,
  smoothstep,
  mix,
  instanceIndex,
  int,
  ivec2,
  storage,
  texture,
  uint,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { IMPOSTOR_RANGE, LEAFY_LEVELS, LEVELS, PALM_CARDS, PALM_LEVELS, STAND_IN_RANGE } from "../models";
import type { CastBoxes } from "./shadows";
import type { N } from "./common";
import {
  MAX_MODELS,
  MAX_DRAWS,
  L,
  CARD,
  STAND,
  FADE,
  VIEW_LISTS,
  CAST_CASCADES,
  CAST_FROM,
  BAND,
  PREFETCH,
  WANTS,
  CARD_SHOWN,
  LEAVES,
  PALM,
  LEVEL_SHOWN,
  CAST_SHOWN,
  REFLECTS,
  ASK_LOAD,
  ASK_SHOW,
  ASK_STAND,
  SHOWN,
  PLAIN,
  CLIP,
} from "./modelLayout";
import type { ModelBuffers } from "./modelBuffers";

export const cameraJump = (distance: number, height: number) =>
  distance > Math.max(0.0005, 0.25 * Math.max(height, 1e-4));

export function createModelCulling(
  camera: THREE.PerspectiveCamera,
  renderer: THREE.WebGPURenderer,
  buffers: ModelBuffers,
  frameC: N,
  standC: N,
  compileOff: (nodes: N[], done: () => void) => void,
) {
  const { S, W, casts, counts, wanted, loadedMask, offsets, drawCounter, args, capU, bind, rebind, retire } = buffers;
  const eye = uniform(new THREE.Vector3());
  const planes = uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4()), "vec4");
  const pixels = uniform(1000);
  const far = uniform(1000);
  // (The palms' own after the rest's, then the olives' and vines': `limits` picks.)
  const until = uniformArray([...LEVELS.map((l) => l.until), ...PALM_LEVELS, ...LEAFY_LEVELS], "float");
  const lod = uniform(1);
  // Shadows (shadows.ts): where they fall (away from the key light), how far
  // a copy's shadow reaches per metre of its size, and out to what distance
  // from the camera a copy can cast into the view (0: no shadows).
  const sweepDir = uniform(new THREE.Vector3(0, -1, 0));
  const sweepPer = uniform(0);
  const sweepFar = uniform(0);
  // The cascades' maps this frame: each one's middle and half its side, the
  // light's right and up (shared), and each map's texels a side.
  const castBox = uniformArray(Array.from({ length: CAST_CASCADES }, () => new THREE.Vector4(0, 0, 0, 0)), "vec4");
  const castRight = uniform(new THREE.Vector3(1, 0, 0));
  const castUp = uniform(new THREE.Vector3(0, 0, 1));
  const castSize = uniformArray(new Array(CAST_CASCADES).fill(1024), "float");
  let hizCompiled = false;
  // --- Occlusion (Hi-Z): a pyramid of the last frame's depth --------------------------
  // webgpu/post.ts's scene pass leaves its depth (reversed: 1 near, 0 far
  // and sky). Before the cull, compute passes fold it into a pyramid in one
  // storage buffer, each level keeping the farthest depth (the least) of
  // 2×2 texels of the one below; level 0 is half the depth's size. The cull
  // then tests each copy against the few texels its box covers. A frame
  // late: the camera of the frame that drew it is kept with it, and a jump
  // of the camera, or a frame drawn without the effects, skips the test.
  const HIZ_LEVELS = 14;
  const hizOn = uniform(0);
  /** 1 while the cull runs for the water's mirror (cullFor). */
  const mirrored = uniform(0);
  const lastViewProj = uniform(new THREE.Matrix4());
  const hizSize = uniform(new THREE.Vector2(1, 1));
  // Per level: start in the buffer, width, height.
  const hizLevels = uniformArray(Array.from({ length: HIZ_LEVELS }, () => new THREE.Vector4(0, 1, 1, 0)), "vec4");
  let pyramid = new THREE.StorageBufferAttribute(new Float32Array(4), 1);
  const hiz = (() => {
    let depthTex: THREE.Texture | null = null;
    let key = "";
    let built: N[] = [];
    // The depth and camera of the frame just drawn (afterRender), for the next cull.
    let fresh: THREE.Texture | null = null;
    const viewProj = new THREE.Matrix4();
    // The passes are made once, their sizes in uniforms: a new size (dynamic
    // resolution) only changes numbers, no new pipelines.
    let src: N = null;
    const make = (tex: THREE.Texture, width: number, height: number) => {
      const levels: { start: number; w: number; h: number }[] = [];
      let w = Math.ceil(width / 2);
      let h = Math.ceil(height / 2);
      let total = 0;
      for (let l = 0; l < HIZ_LEVELS; l++) {
        levels.push({ start: total, w, h });
        total += w * h;
        w = Math.max(1, Math.ceil(w / 2));
        h = Math.max(1, Math.ceil(h / 2));
      }
      if (total > pyramid.count) {
        // Filled again whole before the cull reads it, in this same frame.
        retire([pyramid]);
        pyramid = new THREE.StorageBufferAttribute(new Float32Array(Math.ceil(total * 1.25)), 1);
        rebind();
      }
      levels.forEach((lv, l) => (hizLevels.array[l] as THREE.Vector4).set(lv.start, lv.w, lv.h, 0));
      hizSize.value.set(width, height);
      if (!built.length) {
        const out: N = bind(() => pyramid, "float");
        src = texture(tex);
        built = levels.map((_, l) =>
          Fn(() => {
            const lv: N = hizLevels.element(l);
            const lw: N = uint(lv.y);
            const i = instanceIndex;
            const x: N = int(i.mod(lw));
            const y: N = int(i.div(lw));
            const far2: N = float(1).toVar();
            If(i.lessThan(lw.mul(uint(lv.z))), () => {
              for (let k = 0; k < 4; k++) {
                const sx: N = x.mul(2).add(k & 1);
                const sy: N = y.mul(2).add(k >> 1);
                if (l) {
                  const below: N = hizLevels.element(l - 1);
                  const bw: N = int(below.y);
                  const bh: N = int(below.z);
                  far2.assign(far2.min(out.element(uint(sy.min(bh.sub(1)).mul(bw).add(sx.min(bw.sub(1)))).add(uint(below.x)))));
                } else {
                  far2.assign(far2.min((src as N).load(ivec2(sx.min(int(hizSize.x).sub(1)), sy.min(int(hizSize.y).sub(1)))).r));
                }
              }
              out.element(i.add(uint(lv.x))).assign(far2);
            });
          })().compute(1)
        );
        compileOff(built, () => (hizCompiled = true));
      }
      src.value = tex;
      levels.forEach((lv, l) => (built[l].count = lv.w * lv.h));
    };
    return {
      get passes() {
        return built;
      },
      /** After a frame is drawn: its depth (null: not through the effects) and camera. */
      afterRender(tex: THREE.Texture | null) {
        fresh = tex;
        if (tex) viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      },
      /** Whether this frame's cull can test against the last frame's depth (`jump`: the camera's move since). */
      ready(jump: number) {
        const tex = fresh;
        fresh = null;
        if (!tex || cameraJump(jump, eye.value.y) || hizOff) return false;
        const img = tex.image as { width: number; height: number };
        const k = `${tex.id}:${img.width}x${img.height}`;
        if (tex !== depthTex || k !== key) {
          depthTex = tex;
          key = k;
          make(tex, img.width, img.height);
        }
        if (!hizCompiled) return false;
        lastViewProj.value.copy(viewProj);
        return true;
      },
    };
  })();
  // ?depurar: `hizOff` turns the test off, to compare.
  let hizOff = false;

  function build(cap: number, cPos: N, cInfo: N, cList: N) {
    const cCounts: N = storage(counts, "uint", MAX_MODELS * S).toAtomic();
    const cWanted: N = storage(wanted, "uint", MAX_MODELS * W).toAtomic();
    const cLoaded: N = storage(loadedMask, "uint", MAX_MODELS).toReadOnly();
    const cOffsets: N = storage(offsets, "uint", MAX_MODELS).toReadOnly();
    const cDrawCounter: N = storage(drawCounter, "uint", MAX_DRAWS).toReadOnly();
    const cArgs: N = storage(args, "uint", MAX_DRAWS * 5);

    const reset = Fn(() => {
      atomicStore(cCounts.element(instanceIndex), uint(0));
    })().compute(MAX_MODELS * S);

    // (No early returns: TSL warns about them in an inline Fn. Each test
    // clears `ok`, and the copy is written only if all passed.)
    const cPyr: N = bind(() => pyramid, "float").toReadOnly();
    const cull = Fn(() => {
      const i = instanceIndex;
      const data = cInfo.element(i).toVar();
      const place = cPos.element(i).toVar();
      const p: N = vec3(place.x.add(frameC.x), place.y.mul(select(data.x.lessThan(0), standC, float(1))), place.z.add(frameC.z)).toVar();
      const r: N = data.x.abs().toVar();
      const flags: N = uint(data.w).toVar();
      const ok: N = flags.bitAnd(SHOWN).notEqual(0).toVar();
      const dist = p.sub(eye).length().max(1e-9).toVar();
      // A copy out of view still casts into it: tested also where its
      // shadow ends (its size times the shadow's length at this sun angle,
      // capped), near enough for the shadow maps to hold it.
      // Without shadow maps the sweep is always zero. Leave the extra
      // plane tests out of the compute shader entirely on that path.
      const tip: N = casts ? p.add(sweepDir.mul(r.mul(sweepPer).min(sweepFar.mul(0.25))).mul(select(dist.lessThan(sweepFar), float(1), float(0)))).toVar() : p;
      // Outside one of the view's four side planes, or past the far plane
      // by distance (the near plane culls nothing that matters, and the
      // far one this way needs no care for the reversed depth).
      for (let k = 0; k < 4; k++) {
        const pl: N = planes.element(k);
        const here = pl.xyz.dot(p).add(pl.w);
        ok.assign(ok.and((casts ? here.max(pl.xyz.dot(tip).add(pl.w)) : here).greaterThanEqual(r.negate())));
      }
      // In the view itself, not only by its shadow: the others go into the
      // cascades' lists alone.
      const inView: N = casts ? float(0).toVar() : null;
      if (casts) {
        let all: N = null;
        for (let k = 0; k < 4; k++) {
          const pl: N = planes.element(k);
          const side: N = pl.xyz.dot(p).add(pl.w).greaterThanEqual(r.negate());
          all = all ? all.and(side) : side;
        }
        inView.assign(select(all, float(1), float(0)));
      }
      ok.assign(ok.and(dist.sub(r).lessThan(far)));
      // Smaller than about a pixel: not drawn.
      ok.assign(ok.and(r.div(dist).mul(pixels).greaterThanEqual(0.7)));
      // Hidden behind what the last frame drew (the depth pyramid): the box
      // round the copy and where its shadow ends, seen with last frame's
      // camera, is farther than the farthest depth over the screen it
      // covers. So neither it nor its shadow can show, and it is drawn in no
      // pass, the shadow maps' included.
      If(ok.and(hizOn.greaterThan(0.5)), () => {
        const lo: N = (casts ? p.min(tip) : p).sub(r);
        const hi: N = (casts ? p.max(tip) : p).add(r);
        const uvMin: N = vec2(1e9, 1e9).toVar();
        const uvMax: N = vec2(-1e9, -1e9).toVar();
        const nearest: N = float(0).toVar();
        const behind: N = float(0).toVar();
        for (let c = 0; c < 8; c++) {
          const corner = vec3(c & 1 ? hi.x : lo.x, c & 2 ? hi.y : lo.y, c & 4 ? hi.z : lo.z);
          const clip: N = lastViewProj.mul(vec4(corner, 1)).toVar();
          If(clip.w.lessThan(1e-7), () => {
            behind.assign(1);
          });
          const ndc: N = clip.xyz.div(clip.w.max(1e-7));
          uvMin.assign(uvMin.min(ndc.xy));
          uvMax.assign(uvMax.max(ndc.xy));
          // Reversed depth: the nearest point has the largest.
          nearest.assign(nearest.max(ndc.z));
        }
        If(behind.lessThan(0.5), () => {
          // Pixels of the depth (y down); off screen, clamped.
          const a: N = vec2(uvMin.x, uvMax.y.negate()).mul(0.5).add(0.5).mul(hizSize).clamp(vec2(0), hizSize.sub(1));
          const b: N = vec2(uvMax.x, uvMin.y.negate()).mul(0.5).add(0.5).mul(hizSize).clamp(vec2(0), hizSize.sub(1));
          const span: N = b.sub(a).max(vec2(1));
          // The level where the box covers at most two texels a side (level
          // l's texel is 2^(l+1) pixels), and one more for a guard band.
          const l: N = (int(span.x.max(span.y).log2().ceil()) as N).min(int(HIZ_LEVELS - 1)).max(int(0)).toVar();
          const level: N = hizLevels.element(l);
          const texel: N = float(2).pow(float(l).add(1));
          const t0: N = ivec2(a.div(texel).floor()).toVar();
          const w: N = int(level.y);
          const h: N = int(level.z);
          const far2: N = float(1).toVar();
          for (let k = 0; k < 4; k++) {
            const x: N = t0.x.add(k & 1).min(w.sub(1)).max(0);
            const y: N = t0.y.add(k >> 1).min(h.sub(1)).max(0);
            far2.assign(far2.min(cPyr.element(uint(level.x).add(uint(y.mul(w).add(x))))));
          }
          // A little margin: the nearest point clearly behind.
          ok.assign(ok.and(nearest.mul(1.002).greaterThanEqual(far2)));
        });
      });
      // By its size on screen (models.ts lodScale, and the triangle budget's bias).
      const d = dist.div(data.y.mul(lod)).toVar();
      // The cards' and stand-ins' ranges by the plain distance: the budget's
      // bias picks lighter levels, it doesn't drop far copies.
      const far0: N = dist.div(data.y).toVar();
      const loadedNow: N = cLoaded.element(uint(data.z)).toVar();
      // The mirror's camera never draws trees, animals or people. Its
      // cull used to request their levels and wake those draws anyway.
      const included: N = mirrored.lessThan(0.5).or(loadedNow.bitAnd(REFLECTS).notEqual(0)).toVar();
      ok.assign(ok.and(included));
      const palm: N = loadedNow.bitAnd(PALM).notEqual(0);
      const limits: N = select(palm, uint(L), select(loadedNow.bitAnd(LEAVES).notEqual(0), uint(2 * L), uint(0))).toVar();
      // A palm whose card isn't made yet (or not shown yet) keeps its lightest level as far as
      // the rest do: without it the groves were bare ground on arriving.
      const cardless: N = loadedNow.bitAnd(1 << CARD_SHOWN).equal(0).or(flags.bitAnd(PLAIN).equal(0));
      const steep: N = smoothstep(PALM_CARDS.low, PALM_CARDS.high, eye.y.sub(p.y).div(dist));
      const cardFrom: N = select(palm, mix(PALM_CARDS.from, until.element(L - 1) as N, steep), until.element(L - 1)).toVar();
      const last: N = select(cardless, until.element(L - 1), cardFrom).toVar();
      const untilOf = (l: number): N => (l === L - 1 ? last : until.element(limits.add(l)));
      // A copy playing its own clip (a fallen soldier) keeps a real level
      // where others become cards: a card would show it standing.
      If(flags.bitAnd(CLIP).notEqual(0).and(d.greaterThanEqual(last)).and(d.lessThan(IMPOSTOR_RANGE)), () => {
        d.assign(last.mul(0.999));
      });
      const level = uint(L).toVar();
      for (let l = L - 1; l >= 0; l--) If(d.lessThan(untilOf(l)), () => {
          level.assign(l);
        });
      // Its card is wanted within card range, in view or not (so turning
      // round finds it baked): only the kinds near enough get one.
      If(included.and(flags.bitAnd(SHOWN).notEqual(0)).and(flags.bitAnd(PLAIN).notEqual(0)).and(level.greaterThanEqual(L).or(d.greaterThanEqual(cardFrom))).and(far0.lessThan(IMPOSTOR_RANGE)), () => {
        atomicStore(cWanted.element(uint(data.z).mul(W).add(L)), uint(1));
      });
      const put = (m: N, slot: number | N, entry: N = i) => {
        const at: N = atomicAdd(cCounts.element(m.mul(S).add(slot)), uint(1));
        cList.element(uint(slot).mul(capU).add(cOffsets.element(m)).add(at)).assign(entry);
      };
      const append = (m: N, slot: number | N, entry: N = i) => {
        if (casts) If(inView.greaterThan(0.5), () => put(m, slot, entry));
        else put(m, slot, entry);
      };
      // The next nearer level asked for a little before it is needed: loaded
      // by the time the copy reaches it, instead of a lighter one shown
      // meanwhile and swapped as it comes in.
      for (let l = 0; l < L; l++)
        If(ok.and(level.equal(l + 1)).and(d.lessThan(untilOf(l).mul(PREFETCH))), () => {
          atomicOr(cWanted.element(uint(data.z).mul(W).add(l)), uint(ASK_LOAD));
        });
      If(ok.and(level.greaterThanEqual(L)), () => {
        // Past the last level: a card if its model has one and it isn't
        // stretched to fit, else a house's stand-in, near enough.
        const m = uint(data.z);
        const mask = cLoaded.element(m);
        const plain = flags.bitAnd(PLAIN).notEqual(0);
        const card: N = far0.lessThan(IMPOSTOR_RANGE).and(plain);
        If(card.and(mask.bitAnd(1 << CARD_SHOWN).notEqual(0)), () => {
          append(m, CARD);
          // Loaded but not shown yet (asked for above): one just past the
          // last level stays in it, the rest are as they were before the card.
        }).ElseIf(card.and(mask.bitAnd(1 << CARD).notEqual(0)).and(mask.bitAnd(1 << (LEVEL_SHOWN + L - 1)).notEqual(0)).and(d.lessThan(last.mul(1.5))), () => {
          append(m, L - 1);
        }).ElseIf(far0.lessThan(STAND_IN_RANGE).and(mask.bitAnd(1 << STAND).notEqual(0)), () => {
          append(m, STAND);
          If(mirrored.greaterThan(0.5), () => {
            atomicOr(cWanted.element(m.mul(W)), uint(ASK_STAND));
          });
        });
      });
      If(ok.and(level.lessThan(L)), () => {
        const m = uint(data.z);
        atomicOr(cWanted.element(m.mul(W).add(level)), uint(ASK_LOAD));
        // The nearest level that is loaded, at or past the one wanted.
        const mask = cLoaded.element(m);
        const shown = uint(L).toVar();
        for (let l = L - 1; l >= 0; l--) If(level.lessThanEqual(l).and(mask.bitAnd(1 << l).notEqual(0)), () => {
            shown.assign(l);
          });
        // Its draws may be hidden: their list was empty for a while, or the
        // scene still makes their pipelines (sceneWarm.ts). Moved there now
        // the copy would be gone until they show. It asks for them and stays
        // meanwhile in a level that shows: the next lighter one, else a finer
        // one, else its card.
        const lit = (l: number): N => mask.bitAnd(1 << (LEVEL_SHOWN + l)).notEqual(0);
        const asCard: N = float(0).toVar();
        const litShown: N = mask.shiftRight(shown.add(LEVEL_SHOWN)).bitAnd(uint(1)).notEqual(0);
        If(shown.lessThan(L).and(litShown.not()), () => {
          atomicOr(cWanted.element(m.mul(W).add(shown)), uint(ASK_SHOW));
          const other = uint(L).toVar();
          for (let l = 0; l < L; l++) If(level.greaterThan(l).and(lit(l)), () => {
              other.assign(l);
            });
          for (let l = L - 1; l >= 0; l--) If(level.lessThanEqual(l).and(lit(l)), () => {
              other.assign(l);
            });
          If(other.lessThan(L), () => {
            shown.assign(other);
          }).ElseIf(far0.lessThan(IMPOSTOR_RANGE).and(flags.bitAnd(PLAIN).notEqual(0)).and(flags.bitAnd(CLIP).equal(0)).and(mask.bitAnd(1 << CARD_SHOWN).notEqual(0)), () => {
            asCard.assign(1);
          });
          // The water's mirror: the read-back counts the main view's copies
          // only, so what is seen in the mirror alone asks to stay shown.
        }).ElseIf(shown.lessThan(L).and(mirrored.greaterThan(0.5)), () => {
          atomicOr(cWanted.element(m.mul(W).add(shown)), uint(ASK_SHOW));
        });
        // Within the band below its level's limit, and both this level and
        // the next (or the card) loaded as they are, with their fade draws
        // ready: drawn by both, dissolving (FADE). Otherwise as it is.
        const lim: N = select(level.equal(L - 1), last, until.element(limits.add(level)));
        const through: N = d.sub(lim.mul(1 - BAND)).div(lim.mul(BAND));
        const bits: N = uint(through.clamp(0, 1).mul(126).add(1)).shiftLeft(uint(24));
        const nextLevel: N = level.add(1);
        const isLast: N = level.equal(L - 1);
        // A fade draw (or the card) is drawn only while the CPU shows it,
        // and it is hidden while its list stays empty: a copy fades only
        // into draws shown now (their bits in the mask), else it switches
        // at the limit as before and asks for them, shown from the next
        // read-back on (a fifth of a second).
        const has = (bit: N | number) => mask.bitAnd(uint(1).shiftLeft(uint(bit))).notEqual(0);
        const cardCan: N = isLast.and(far0.lessThan(IMPOSTOR_RANGE)).and(flags.bitAnd(PLAIN).notEqual(0)).and(flags.bitAnd(CLIP).equal(0)).and(has(CARD));
        const levelCan: N = isLast.not().and(has(nextLevel));
        const cardNext: N = cardCan.and(has(CARD_SHOWN));
        const levelNext: N = levelCan.and(has(nextLevel.add(FADE)));
        const could: N = through.greaterThan(0).and(shown.equal(level)).and(cardCan.or(levelCan));
        const fading: N = could.and(has(level.add(FADE))).and(cardNext.or(levelNext));
        If(could.and(fading.not().or(mirrored.greaterThan(0.5))), () => {
          atomicStore(cWanted.element(m.mul(W).add(level.add(L + 1))), uint(1));
          If(cardCan, () => {
            atomicStore(cWanted.element(m.mul(W).add(L)), uint(1));
          }).Else(() => {
            atomicStore(cWanted.element(m.mul(W).add(nextLevel.add(L + 1))), uint(1));
          });
        });
        // Its card asked for before the band's end, to fade into.
        If(isLast.and(through.greaterThan(0)).and(far0.lessThan(IMPOSTOR_RANGE)).and(flags.bitAnd(PLAIN).notEqual(0)), () => {
          atomicStore(cWanted.element(m.mul(W).add(L)), uint(1));
        });
        If(fading, () => {
          append(m, level.add(FADE), i.bitOr(bits));
          const farther: N = i.bitOr(bits).bitOr(uint(0x80000000));
          If(cardNext, () => {
            append(m, CARD, farther);
          }).Else(() => {
            append(m, nextLevel.add(FADE), farther);
          });
        }).ElseIf(asCard.greaterThan(0.5), () => {
          append(m, CARD);
        }).ElseIf(shown.lessThan(L), () => {
          append(m, shown);
        });
        // Into each cascade's map its shadow falls in (the copy within the
        // map's square as the light sees it, give or take its size) and
        // where it is at least three texels across.
        if (casts)
          for (let c = 0; c < CAST_CASCADES; c++) {
            const box: N = castBox.element(c);
            const from: N = p.sub(box.xyz).toVar();
            const off: N = from.dot(castRight).abs().max(from.dot(castUp).abs()).sub(r).toVar();
            // A quarter of the map ahead: its draw is shown by the time it comes in.
            If(box.w.greaterThan(0).and(off.lessThan(box.w.mul(1.25))).and(r.mul(castSize.element(c)).greaterThan(box.w.mul(3))), () => {
              const by = uint(L).toVar();
              for (let l = L - 1; l >= c; l--) If(level.lessThanEqual(l).and(mask.bitAnd(1 << l).notEqual(0)), () => {
                  by.assign(l);
                });
              If(by.lessThan(L), () => {
                atomicStore(cWanted.element(m.mul(W).add(by.add(WANTS + CAST_FROM[c] - VIEW_LISTS - c))), uint(1));
                // Not shown yet: its shadow is cast meanwhile by a level that is, as the copy above.
                const castLit = (l: number): N => mask.bitAnd(1 << (CAST_SHOWN + CAST_FROM[c] - VIEW_LISTS - c + l)).notEqual(0);
                If(mask.shiftRight(by.add(CAST_SHOWN + CAST_FROM[c] - VIEW_LISTS - c)).bitAnd(uint(1)).equal(0), () => {
                  for (let l = c; l < L; l++) If(level.greaterThan(l).and(castLit(l)), () => {
                      by.assign(l);
                    });
                  for (let l = L - 1; l >= c; l--) If(level.lessThanEqual(l).and(castLit(l)), () => {
                      by.assign(l);
                    });
                });
                If(off.lessThan(box.w), () => {
                  put(m, by.add(CAST_FROM[c] - c));
                });
              });
            });
          }
      });
    })().compute(cap);

    const argsPass = Fn(() => {
      cArgs.element(instanceIndex.mul(5).add(1)).assign(atomicLoad(cCounts.element(cDrawCounter.element(instanceIndex))));
    })().compute(MAX_DRAWS);
    return { reset, cull, args: argsPass };
  }

  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const setPlanes = (cam: THREE.Camera) => {
    projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen, camera.coordinateSystem, camera.reversedDepth);
    for (let k = 0; k < 6; k++) {
      const p = frustum.planes[k];
      (planes.array[k] as THREE.Vector4).set(p.normal.x, p.normal.y, p.normal.z, p.constant);
    }
  };
  const project = () => {
    camera.getWorldPosition(eye.value);
    camera.updateMatrixWorld();
    setPlanes(camera);
    far.value = camera.far;
    pixels.value = renderer.domElement.clientHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
  };

  // [reflections hook, row 48] The water's mirror (webgpu/reflections.ts)
  // draws the houses, the great buildings and the boats from the mirrored
  // camera: their lists are the view's, so the cull runs once more for the
  // mirrored view (no occlusion test: the depth is the main view's), the
  // mirror is drawn, and the cull runs again for the main view (the
  // occlusion pyramid this frame's update built is still there). Three
  // small dispatches; the GPU keeps them in order with the two renders.
  const mirrorPasses: N[] = [];
  const kept = { eye: new THREE.Vector3(), planes: Array.from({ length: 6 }, () => new THREE.Vector4()), hiz: 0, active: false };
  const cullFor = (cam: THREE.Camera | null, passes: ReturnType<typeof build>) => {
    const p = planes.array as THREE.Vector4[];
    if (cam) {
      if (!kept.active) {
        kept.eye.copy(eye.value);
        p.forEach((v, k) => kept.planes[k].copy(v));
        kept.hiz = hizOn.value;
        kept.active = true;
      }
      cam.updateMatrixWorld();
      cam.getWorldPosition(eye.value);
      setPlanes(cam);
      hizOn.value = 0;
      mirrored.value = 1;
    } else {
      if (!kept.active) return;
      kept.active = false;
      mirrored.value = 0;
      eye.value.copy(kept.eye);
      p.forEach((v, k) => v.copy(kept.planes[k]));
      hizOn.value = kept.hiz;
    }
    mirrorPasses.length = 0;
    mirrorPasses.push(passes.reset, passes.cull, passes.args);
    renderer.compute(mirrorPasses);
  };

  return {
    eye, lod, build, project, cullFor,
    afterRender: hiz.afterRender,
    setOcclusion(on: boolean) { hizOff = !on; },
    queueDepth(frameList: N[], jump: number) {
      hizOn.value = 0;
      if (hiz.ready(jump)) {
        for (const pass of hiz.passes) frameList.push(pass);
        hizOn.value = 1;
      }
    },
    /**
     * Shadows: `toLight` the key light's direction (null: none), `reach` how
     * far from the camera the shadow maps go (world units), `boxes` where
     * each cascade's map lies (shadows.ts).
     */
    setShadows(toLight: THREE.Vector3 | null, reach: number, boxes: CastBoxes) {
      castRight.value.copy(boxes.right);
      castUp.value.copy(boxes.up);
      boxes.at.forEach((b, c) => {
        (castBox.array[c] as THREE.Vector4).copy(b);
        castSize.array[c] = boxes.size[c];
      });
      if (!toLight || toLight.y <= 0.02) {
        sweepFar.value = 0;
        return;
      }
      sweepDir.value.copy(toLight).negate();
      // A thing as tall as its radius x2 throws a shadow 2r/tan(elevation) long.
      sweepPer.value = Math.min(12, (2 * Math.sqrt(1 - toLight.y * toLight.y)) / toLight.y);
      sweepFar.value = reach;
    },
    dispose() { pyramid.dispose(); },
  };
}
