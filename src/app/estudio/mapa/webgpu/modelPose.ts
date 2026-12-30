// The clips are baked on flat ground. For the people nearest the camera,
// each frame a compute pass works out from the clip's own pose where its
// feet would land, and how the ground there differs: the hips go down by
// the lower foot's step, each leg bends to its foot's ground (two-bone
// IK, the knee kept in the clip's plane), a planted foot tilts to the
// slope and the body leans into a climb. The result is a rigid
// correction per part of the body (10 groups: hips, both legs' thigh, shin
// and foot, the rest above the hips, neck, head), which the vertex stage puts in
// front of the baked bone matrices: with no correction a person is drawn
// exactly as before. The Mixamo family's joints are known from the retarget
// (mixamo.ts LEG_JOINTS), the Meshy people's from their bones
// (animation.ts legsOfBones); not on the phones.

import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  atomicAdd,
  atomicLoad,
  atomicStore,
  cross,
  float,
  floor,
  fract,
  select,
  smoothstep,
  mix,
  instanceIndex,
  mat3,
  normalize,
  storage,
  uint,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { BUDGET } from "../memory";
import type { N } from "./common";
import { animTime, type AnimData } from "../animation";
import { LEG_JOINTS, type Legs } from "../mixamo";
import { LOOKERS, LOOK_ROWS, type createGaze, gazeRig, type Rig } from "../gaze";
import { METER } from "../units";
import { MAX_MODELS, SHOWN, CLIP, IK_SLOTS, IK_GROUPS, IK_ROWS } from "./modelLayout";

export function createModelPose(
  renderer: THREE.WebGPURenderer,
  requestRender: () => void,
  frameAt: THREE.Vector3,
  frameC: N,
  eye: N,
) {
  const LEG_J = LEG_JOINTS.length;
  // Per model: [first row, walk frames, idle frames, idle seconds], [ankle at rest, ready].
  const LEG_HEAD = 2;
  // Room for the walk and idle rows of ~55 people (329 rows of 7 joints at most each).
  const LEG_CAP = 1 << 17;
  // Out to this far from the camera (metres), eased out over the last 10.
  const IK_FAR = 45;
  const FOOT_SIDE = 256;
  const ikOn = uniform(1);
  // Those who look at something (gaze.ts): the first slots are theirs, filled
  // from here, so whoever plays a clip of its own can look too.
  const lookRows = Array.from({ length: LOOKERS * LOOK_ROWS }, () => new THREE.Vector4());
  const looks = uniformArray(lookRows, "vec4");
  const looking = uniform(0, "uint");
  // ?depurar: metres added to the left and right foot's ground, to see the legs follow.
  const footTest = uniform(new THREE.Vector2());
  // How much more one leg may bend than the other while walking (metres; ?depurar footCap).
  const legCap = uniform(0.2);
  const legs = new THREE.StorageBufferAttribute(new Float32Array((MAX_MODELS * LEG_HEAD + LEG_CAP) * 4), 4);
  let legsUsed = 0;
  const legsReady = new Set<number>();
  const gazeRigs = new Map<number, Rig>();
  // [count, then each chosen copy's index | model << 20] (copies stay under 2^20).
  const ikSlots = new THREE.StorageBufferAttribute(new Uint32Array(1 + IK_SLOTS), 1);
  const ikOut = new THREE.StorageBufferAttribute(new Float32Array(IK_SLOTS * IK_ROWS * 4), 4);
  const ikRead: N = storage(ikOut, "vec4", IK_SLOTS * IK_ROWS).toReadOnly();
  // The ground round the camera (scene.ts setFootGround): heights as drawn
  // (world units, relief included) on a grid from (x0, z0) by (dx, dz),
  // each cell split as the terrain's (crowdGround.ts).
  const footHeights = new THREE.StorageBufferAttribute(new Float32Array(FOOT_SIDE * FOOT_SIDE), 1);
  // (Its corner as the copies' places are measured, frameAt.)
  const footPatch = uniform(new THREE.Vector4());
  const footFrom = new THREE.Vector2();
  const footSize = uniform(new THREE.Vector2());
  // The free clock, for the idle's frame in a compute pass (the vertex
  // stage's node follows the render).
  const animTimeC = uniform(0);
  /** A person's leg joints at its walk and idle rows, into `legs` (once per model). */
  const legsAt = new WeakMap<THREE.DataTexture, { base: number; rig?: Rig }>();
  const addLegs = (m: number, data: AnimData, tex: THREE.DataTexture) => {
    const L = tex.userData.legs as Legs | undefined;
    const walk = data.clips.walk;
    const idle = data.clips.idle ?? walk;
    // Not on the phones: no person has legs, so none of the passes run.
    if (!L || !walk || legsReady.has(m) || BUDGET.tier === "low") return;
    const rows = walk.frames + idle.frames;
    // An alias walks on its base's legs: the same rows.
    let shared = legsAt.get(tex);
    if (shared === undefined && legsUsed + rows * LEG_J > LEG_CAP) return;
    const a = legs.array as Float32Array;
    const base = shared?.base ?? MAX_MODELS * LEG_HEAD + legsUsed;
    const copy = (start: number, frames: number, to: number) => a.set(L.joints.subarray(start * LEG_J * 4, (start + frames) * LEG_J * 4), (base + to * LEG_J) * 4);
    if (shared === undefined) {
      copy(walk.start, walk.frames, 0);
      copy(idle.start, idle.frames, walk.frames);
      legs.addUpdateRange(base * 4, rows * LEG_J * 4);
      legsUsed += rows * LEG_J;
      const image = tex.image as { data: Uint16Array; width: number };
      shared = { base, rig: L.upper && gazeRig(image.data, image.width / 3, L.upper) };
      legsAt.set(tex, shared);
    }
    if (shared.rig) gazeRigs.set(m, shared.rig);
    a.set([base, walk.frames, idle.frames, idle.seconds, L.restAnkle, 1, 0, 0], m * LEG_HEAD * 4);
    legs.addUpdateRange(m * LEG_HEAD * 4, LEG_HEAD * 4);
    legs.needsUpdate = true;
    legsReady.add(m);
  };

  /** The feet on hills' passes on this size of copies: pick the nearest people, then set their feet. */
  const makeIk = (cap: number, cPos: N, cAnim: N, cInfo: N, cTilt: N, cScale: N) => {
    const cLegs: N = storage(legs, "vec4", MAX_MODELS * LEG_HEAD + LEG_CAP).toReadOnly();
    const cSlots: N = storage(ikSlots, "uint", 1 + IK_SLOTS).toAtomic();
    const cOut: N = storage(ikOut, "vec4", IK_SLOTS * IK_ROWS);
    const cFoot: N = storage(footHeights, "float", FOOT_SIDE * FOOT_SIDE).toReadOnly();
    const ikReset = Fn(() => {
      atomicStore(cSlots.element(0), looking);
    })().compute(1);
    // Every copy of a person with legs: its slot (1 on) in its lean's third
    // number, which only the houses' tint uses otherwise; 0: drawn as baked.
    const ikPick = Fn(() => {
      const i = instanceIndex;
      const data = cInfo.element(i);
      const m: N = uint(data.z);
      If(cLegs.element(m.mul(LEG_HEAD).add(1)).y.greaterThan(0.5), () => {
        const flags: N = uint(data.w);
        const near: N = cPos.element(i).xyz.add(frameC).sub(eye).length().lessThan(IK_FAR * METER);
        const want: N = ikOn.greaterThan(0.5).and(footSize.x.greaterThan(1.5)).and(flags.bitAnd(SHOWN).notEqual(0)).and(flags.bitAnd(CLIP).equal(0)).and(cAnim.element(i).x.greaterThan(0.5)).and(near);
        const slot: N = uint(0).toVar();
        If(want, () => {
          const at: N = atomicAdd(cSlots.element(0), uint(1));
          If(at.lessThan(IK_SLOTS), () => {
            atomicStore(cSlots.element(at.add(1)), i.bitOr(m.shiftLeft(20)));
            slot.assign(at.add(1));
          });
        });
        const t = cTilt.element(i);
        t.z.assign(float(slot));
      });
    })().compute(cap);

    // Then the lookers', over whatever the pass before gave them.
    const ikLook = Fn(() => {
      const look = looks.element(instanceIndex.mul(LOOK_ROWS));
      const i: N = uint((look as N).x).toVar();
      atomicStore(cSlots.element(instanceIndex.add(1)), i.bitOr(uint(cInfo.element(i).z).shiftLeft(20)));
      cTilt.element(i).z.assign(float(instanceIndex.add(1)));
    })().compute(LOOKERS);

    const ikSolve = Fn(() => {
      const s = instanceIndex;
      const count: N = atomicLoad(cSlots.element(0));
      If(s.lessThan(count.min(uint(IK_SLOTS))), () => {
        const packed: N = atomicLoad(cSlots.element(s.add(1)));
        const i: N = packed.bitAnd(uint(0xfffff));
        const m: N = packed.shiftRight(uint(20));
        const head = cLegs.element(m.mul(LEG_HEAD)).toVar();
        const head1 = cLegs.element(m.mul(LEG_HEAD).add(1));
        const base: N = uint(head.x);
        const st = cAnim.element(i).toVar();
        // The clip's pose as the vertex stage samples it (placeCopy): the
        // walk by its phase, the idle by the clock, blended while starting
        // or stopping; each between two frames.
        const along = (phase: N, frames: N, from: N | number, j: number): N => {
          const f: N = fract(phase).mul(frames);
          const f0: N = floor(f);
          const r0: N = uint(f0).add(uint(from));
          const r1: N = uint(f0.add(1).mod(frames)).add(uint(from));
          const a: N = cLegs.element(base.add(r0.mul(LEG_J)).add(j)).xyz;
          const b: N = cLegs.element(base.add(r1.mul(LEG_J)).add(j)).xyz;
          return mix(a, b, f.sub(f0));
        };
        const w: N = select(st.w.greaterThan(0.99), float(1), select(st.w.greaterThan(0.01), st.w, float(0))).toVar();
        const idlePhase: N = animTimeC.div(head.w).add(st.z);
        const joint = (j: number): N => mix(along(idlePhase, head.z, head.y, j), along(st.y, head.y, 0, j), w).toVar();
        const hips = joint(0);
        const hL = joint(1);
        const kL = joint(2);
        const aL = joint(3);
        const hR = joint(4);
        const kR = joint(5);
        const aR = joint(6);
        // The copy's place (placeCopy without the lean: people stand upright).
        const py = cPos.element(i).toVar();
        const ss = cScale.element(i).toVar();
        const co: N = py.w.cos();
        const sn: N = py.w.sin();
        const kx: N = ss.x.mul(ss.y);
        const ky: N = ss.x.mul(ss.z);
        const kz: N = ss.x.mul(ss.w);
        const toWorld = (q: N): N => vec2(co.mul(q.x).mul(kx).add(sn.mul(q.y).mul(kz)), sn.negate().mul(q.x).mul(kx).add(co.mul(q.y).mul(kz))).add(py.xz);
        const inside: N = float(1).toVar();
        // The ground as drawn at (x, z) in world units.
        const ground = (xz: N): N => {
          const fx: N = xz.x.sub(footPatch.x).div(footPatch.z);
          const fy: N = xz.y.sub(footPatch.y).div(footPatch.w);
          If(fx.lessThan(0).or(fy.lessThan(0)).or(fx.greaterThan(footSize.x.sub(1))).or(fy.greaterThan(footSize.y.sub(1))), () => {
            inside.assign(0);
          });
          const cx: N = fx.clamp(0, footSize.x.sub(1));
          const cy: N = fy.clamp(0, footSize.y.sub(1));
          const xi: N = cx.floor().min(footSize.x.sub(2));
          const yi: N = cy.floor().min(footSize.y.sub(2));
          const u: N = cx.sub(xi);
          const v: N = cy.sub(yi);
          const cols: N = uint(footSize.x);
          const at: N = uint(yi).mul(cols).add(uint(xi));
          const a: N = cFoot.element(at);
          const b: N = cFoot.element(at.add(1));
          const c: N = cFoot.element(at.add(cols));
          const d: N = cFoot.element(at.add(cols).add(1));
          return select(u.add(v).lessThanEqual(1), a.add(b.sub(a).mul(u)).add(c.sub(a).mul(v)), d.add(c.sub(d).mul(u.oneMinus())).add(b.sub(d).mul(v.oneMinus())));
        };
        // Model metres up per world unit of height.
        const perY: N = float(1).div(ky);
        const gc: N = ground(py.xz).toVar();
        // How much to do: near the camera, and only where the copy stands
        // on this ground (not on a raised court, nor on ground changed
        // since the patch was made).
        const dist: N = py.xyz.add(frameC).sub(eye).length().div(METER);
        const off: N = gc.sub(py.y).abs().div(METER);
        const isLooker: N = s.lessThan(looking);
        const lookRow = (r: number): N => looks.element((s as N).min(uint(LOOKERS - 1)).mul(LOOK_ROWS).add(r));
        const look: N = select(isLooker, lookRow(0), vec4(0, 0, 0, 1)).toVar();
        const wgt: N = ikOn.mul(smoothstep(IK_FAR, IK_FAR - 10, dist)).mul(smoothstep(0.3, 0.15, off)).mul(look.w).toVar();
        const rel = (q: N): N => ground(toWorld(q)).sub(gc).mul(perY);
        // Each foot's ground against the middle's (model metres), at most
        // 35 cm: a step or a wall's foot is not climbed by bending a knee.
        const gL0: N = rel(aL.xz).add(footTest.x).clamp(-0.35, 0.35).mul(wgt).toVar();
        const gR0: N = rel(aR.xz).add(footTest.y).clamp(-0.35, 0.35).mul(wgt).toVar();
        // The hips go down by the lower foot's step (up a little for a dip
        // between the feet); the other leg bends, by at most 20 cm more
        // while walking but 2 cm standing: a straight leg 5 cm shorter
        // pushes its knee 15 cm forward, and a long robe skinned to the
        // thighs (the priests') flared out with it. Beyond that, what is
        // left is split: the lower foot stands a little above its ground,
        // the upper one a little in it.
        const cap: N = mix(float(0.02), legCap, w);
        const low: N = gL0.min(gR0);
        const over: N = gL0.max(gR0).sub(low).sub(cap).max(0);
        const drop: N = low.add(over.mul(0.5)).clamp(-0.3, 0.1).toVar();
        const gL: N = gL0.clamp(drop, drop.add(cap));
        const gR: N = gR0.clamp(drop, drop.add(cap));
        If(inside.lessThan(0.5), () => {
          wgt.assign(0);
        });
        const up = vec3(0, 1, 0);
        // The turn taking unit vector a to b (Rodrigues), as a mat3.
        const turn = (a: N, b: N): N => {
          const v: N = cross(a, b).toVar();
          const c: N = a.dot(b).max(-0.99).toVar();
          const k: N = float(1).div(c.add(1));
          return mat3(
            c.add(k.mul(v.x).mul(v.x)), k.mul(v.x).mul(v.y).add(v.z), k.mul(v.x).mul(v.z).sub(v.y),
            k.mul(v.x).mul(v.y).sub(v.z), c.add(k.mul(v.y).mul(v.y)), k.mul(v.y).mul(v.z).add(v.x),
            k.mul(v.x).mul(v.z).add(v.y), k.mul(v.y).mul(v.z).sub(v.x), c.add(k.mul(v.z).mul(v.z))
          );
        };
        const rowAt = (g: number, r: number): N => cOut.element(s.mul(IK_ROWS).add(g * 3 + r));
        /** A group's correction: p -> R (p - from) + to. */
        const put = (g: number, R: N, from: N, to: N) => {
          const t: N = to.sub(R.mul(from)).toVar();
          const c0: N = R.element(0);
          const c1: N = R.element(1);
          const c2: N = R.element(2);
          rowAt(g, 0).assign(vec4(c0.x, c1.x, c2.x, t.x));
          rowAt(g, 1).assign(vec4(c0.y, c1.y, c2.y, t.y));
          rowAt(g, 2).assign(vec4(c0.z, c1.z, c2.z, t.z));
        };
        const lift: N = vec3(0, select(wgt.greaterThan(0), drop, float(0)), 0).toVar();
        const one: N = mat3(1, 0, 0, 0, 1, 0, 0, 0, 1);
        put(0, one, hips, hips.add(lift));
        // Above the hips: leaned into a climb, back going down (the ground
        // a step ahead against a step behind), only while walking.
        const slope: N = rel(vec2(0, 0.5)).sub(rel(vec2(0, -0.5))).clamp(-0.6, 0.6);
        const lean: N = slope.mul(0.3).clamp(-0.08, 0.12).mul(w).mul(wgt).toVar();
        const lc: N = lean.cos();
        const ls: N = lean.sin();
        // Then toward what it looks at (gaze.ts): the head first, the neck
        // with it, and the spine a little once it is far to the side. Each
        // turns about its joint and carries those above it.
        const round: N = look.y;
        const bySpine: N = round.abs().sub(0.4).max(0).mul(0.3).mul(round.sign()).toVar();
        const byNeck: N = round.sub(bySpine).mul(0.35).toVar();
        const byHead: N = round.sub(bySpine).sub(byNeck);
        const toward = (yaw: N, up: N): N => {
          const [cy, sy, cu, su] = [yaw.cos(), yaw.sin(), up.cos(), up.sin()];
          return mat3(cy, 0, sy.negate(), sy.mul(su).negate(), cu, cy.mul(su).negate(), sy.mul(cu), su, cy.mul(cu));
        };
        const spineAt: N = select(isLooker, lookRow(1).xyz, hips).toVar();
        const neckAt: N = select(isLooker, lookRow(2).xyz, hips).toVar();
        const headAt: N = select(isLooker, lookRow(3).xyz, hips).toVar();
        const leaned: N = mat3(1, 0, 0, 0, lc, ls, 0, ls.negate(), lc).toVar();
        const R7: N = leaned.mul(toward(bySpine, float(0))).toVar();
        const spineTo: N = leaned.mul(spineAt.sub(hips)).add(hips).add(lift).toVar();
        put(7, R7, spineAt, spineTo);
        const R8: N = R7.mul(toward(byNeck, look.z.mul(0.4))).toVar();
        const neckTo: N = R7.mul(neckAt.sub(spineAt)).add(spineTo).toVar();
        put(8, R8, neckAt, neckTo);
        put(9, R8.mul(toward(byHead, look.z.mul(0.6))), headAt, R8.mul(headAt.sub(neckAt)).add(neckTo));
        const restAnkle: N = head1.x;
        const leg = (g: number, h: N, k: N, a: N, gy: N) => {
          const h2: N = h.add(lift).toVar();
          const target: N = a.add(vec3(0, select(wgt.greaterThan(0), gy, float(0)), 0));
          const L1: N = k.sub(h).length().toVar();
          const L2: N = a.sub(k).length().toVar();
          const v: N = target.sub(h2).toVar();
          const vl: N = v.length().max(1e-5);
          const u: N = v.div(vl).toVar();
          // As far as the clip's own leg reaches, or almost straight.
          const reach: N = L1.add(L2).mul(0.999).max(a.sub(h).length());
          const d: N = vl.clamp(L1.sub(L2).abs().add(0.001), reach).toVar();
          // The knee stays on the side it bends to in the clip; a leg about
          // straight (standing) bends forward. Its own bend of a few
          // millimetres points anywhere: a standing priest's knee went out
          // sideways and swept his robe's hem with it.
          const u0: N = normalize(a.sub(h));
          const kh: N = k.sub(h).toVar();
          const p0: N = kh.sub(u0.mul(kh.dot(u0))).toVar();
          const ahead: N = vec3(0, 0, 1).sub(u.mul(u.z));
          const own: N = p0.sub(u.mul(p0.dot(u)));
          const pole: N = normalize(mix(normalize(ahead.add(vec3(0, 0, 1e-6))), normalize(own.add(vec3(0, 0, 1e-6))), smoothstep(0.02, 0.05, p0.length())));
          const x: N = d.mul(d).add(L1.mul(L1)).sub(L2.mul(L2)).div(d.mul(2));
          const y: N = L1.mul(L1).sub(x.mul(x)).max(0).sqrt();
          const k2: N = h2.add(u.mul(x)).add(pole.mul(y)).toVar();
          const a2: N = h2.add(u.mul(d)).toVar();
          const R1: N = turn(kh.div(L1), normalize(k2.sub(h2))).toVar();
          const R2: N = turn(normalize(R1.mul(a.sub(k))), normalize(a2.sub(k2)));
          put(g, R1, h, h2);
          put(g + 1, R2.mul(R1), k, k2);
          // A foot on the ground lies along it, at most ~11°: a long robe's
          // hem is partly skinned to the feet, and turned 24° about the
          // ankles (a slope of 0.87) it swept out in a sheet. In the air a
          // foot keeps the clip's turn.
          const e = 0.15;
          const toW = (dx: number, dz: number): N => rel(a.xz.add(vec2(dx, dz)));
          const sx: N = toW(e, 0).sub(toW(-e, 0)).div(2 * e).clamp(-0.2, 0.2);
          const sz: N = toW(0, e).sub(toW(0, -e)).div(2 * e).clamp(-0.2, 0.2);
          const planted: N = smoothstep(0.12, 0.03, a.y.sub(restAnkle));
          const n: N = normalize(mix(up, normalize(vec3(sx.negate(), 1, sz.negate())), planted.mul(wgt)));
          put(g + 2, turn(up, n), a, a2);
          // Measures for ?depurar: a planted foot's sole against the ground
          // (metres; + above it), as baked and now.
          const before: N = py.y.sub(ground(toWorld(a.xz))).div(METER);
          const after: N = before.add(a2.y.sub(a.y).mul(ky).div(METER));
          return vec2(select(planted.greaterThan(0.8), before, float(999)), select(planted.greaterThan(0.8), after, float(999)));
        };
        const mL: N = leg(1, hL, kL, aL, gL);
        const mR: N = leg(4, hR, kR, aR, gR);
        cOut.element(s.mul(IK_ROWS).add(IK_ROWS - 2)).assign(vec4(mL.x, mR.x, mL.y, mR.y));
        cOut.element(s.mul(IK_ROWS).add(IK_ROWS - 1)).assign(vec4(wgt, drop, lean, float(i)));
      });
    })().compute(IK_SLOTS);
    return { ikReset, ikPick, ikLook, ikSolve };
  };

  type Passes = ReturnType<typeof makeIk>;
  const queue = (frameList: N[], passes: Passes, gaze: ReturnType<typeof createGaze>, now: number, copies: number) => {
    if (!legsReady.size) return;
    animTimeC.value = animTime.value;
    passes.ikPick.count = Math.max(1, copies);
    const { count, moving } = gaze.update(now, eye.value, lookRows);
    looking.value = count;
    frameList.push(passes.ikReset, passes.ikPick);
    if (count) {
      passes.ikLook.count = count;
      frameList.push(passes.ikLook);
    }
    if (moving) requestRender();
    frameList.push(passes.ikSolve);
  };

  return {
    addLegs, makeIk, queue, ikRead,
    rig: (model: number) => gazeRigs.get(model) ?? null,
    gazeCount: () => looking.value,
    gazeBytes: (tex: THREE.DataTexture) => legsAt.get(tex)?.rig?.data.byteLength ?? 0,
    moveGround() {
      footPatch.value.x = footFrom.x - frameAt.x;
      footPatch.value.y = footFrom.y - frameAt.z;
    },
    /**
     * The ground round the camera for the feet on hills (null: none): a grid
     * from (x0, z0) by (dx, dz), world units, heights as drawn (relief included).
     */
    setFootGround(g: { x0: number; z0: number; dx: number; dz: number; cols: number; rows: number; heights: Float32Array } | null) {
      if (!g || g.cols > FOOT_SIDE || g.rows > FOOT_SIDE || g.cols < 2 || g.rows < 2) {
        footSize.value.set(0, 0);
        return;
      }
      (footHeights.array as Float32Array).set(g.heights);
      footHeights.clearUpdateRanges();
      footHeights.addUpdateRange(0, g.cols * g.rows);
      footHeights.needsUpdate = true;
      footFrom.set(g.x0, g.z0);
      footPatch.value.set(g.x0 - frameAt.x, g.z0 - frameAt.z, g.dx, g.dz);
      footSize.value.set(g.cols, g.rows);
      requestRender();
    },
    /** ?depurar: metres added to every left and right foot's ground. */
    footTest(left: number, right: number) {
      footTest.value.set(left, right);
      requestRender();
    },
    /** ?depurar: how much more one leg may bend than the other while walking (metres). */
    setFootCap(m: number) {
      legCap.value = m;
      requestRender();
    },
    /** ?depurar: the feet on hills on (1) or off (0). */
    setFeetOn(k: number) {
      ikOn.value = k;
      requestRender();
    },
    /**
     * ?depurar: the people whose feet are set now, read back: per person its
     * weight, hips' drop, lean and copy, and each planted foot's sole against
     * the ground as baked and now (metres, + above it).
     */
    async feet(modelNames: string[], nameAt: (copy: number) => string) {
      const [count, out] = await Promise.all([renderer.getArrayBufferAsync(ikSlots), renderer.getArrayBufferAsync(ikOut)]);
      const n = Math.min(IK_SLOTS, new Uint32Array(count as ArrayBuffer)[0]);
      const f = new Float32Array(out as ArrayBuffer);
      const people = [];
      // A person eased out entirely (weight 0) must get no correction at all.
      let idle = 0;
      for (let k = 0; k < n; k++) {
        // A looker's head is turned whatever its feet do.
        if (f[(k * IK_ROWS + IK_ROWS - 1) * 4] > 0 || k < looking.value) continue;
        for (let g = 0; g < IK_GROUPS; g++)
          for (let r = 0; r < 3; r++)
            for (let c = 0; c < 4; c++) idle = Math.max(idle, Math.abs(f[((k * IK_ROWS + g * 3 + r) * 4 + c)] - (r === c ? 1 : 0)));
      }
      for (let k = 0; k < n; k++) {
        const o = (k * IK_ROWS + IK_ROWS - 2) * 4;
        const [bl, br, al, ar, w, drop, lean, copy] = f.subarray(o, o + 8);
        const feet = [[bl, al], [br, ar]].filter(([b]) => b < 900);
        people.push({ copy, model: nameAt(copy), weight: w, drop, lean, feet });
      }
      return { ground: footSize.value.toArray(), patch: footPatch.value.toArray(), on: ikOn.value, legs: [...legsReady].map((m) => modelNames[m]), picked: new Uint32Array(count as ArrayBuffer)[0], idleError: idle, people };
    },
    dispose() {
      for (const a of [legs, ikSlots, ikOut, footHeights]) a.dispose();
    },
  };
}
