// A town's crowd stepped on the GPU (plans/performance-assessment.md #13):
// crowd.ts's walking (along the path, keeping to a side of the street,
// slowing behind someone and stepping aside to pass, the group on the
// leader's trail, standing on the ground and the raised courts) as compute
// passes that write each person's place straight into the models' copies
// (webgpu/models.ts `driven`). The CPU keeps the decisions (where to go
// next, the routes, the random draws) and learns, ~5 times a second from a
// read-back, who has arrived (so a person waits up to 0.2 s longer at a
// stop) and where everyone is (for picking, walking among them, the
// statistics).
//
// - The people's state lives in this file's buffers, never in the models'
//   `posYaw`, which a new list of copies writes again from the CPU's (read
//   back) places: every frame the passes write each person's place there
//   at the slot the models give.
// - The CPU never writes what the GPU steps: a new trip goes as a command
//   (its path's stretch of the pool, its length and a trip number); the pass
//   takes it up when the number changes.
// - Places in the town's own frame (from its centre): far from the map's
//   middle (Babilonia, ~90 units out) a float's step is ~8 cm.
// - Neighbours: every pair of a group's head and someone of another group (crowd.ts's 2 m grid finds
//   the same ones within 1.6 m); each person sees the others where they were
//   last frame (the CPU stepped them in order, each seeing those before it
//   already moved), so places agree in their statistics, not in lockstep.
// - Ground: crowdGround.ts's patch of the drawn ground's own vertices, the
//   mesh's two-triangle rule, times the relief; then the raised courts,
//   platforms and steps (townData.ts surfaceOf) as boxes or outlines.
import * as THREE from "three/webgpu";
import { Break, Fn, If, Loop, atan, cameraPosition, float, hash, instanceIndex, int, positionLocal, select, storage, uint, uniform, vec2, vec3, vec4 } from "three/tsl";
import { METER } from "../units";
import { MODELS, type ModelInstance } from "../models";
import { TRAIL, TRAIL_STEP, WALK, type Crowd } from "../crowd";
import type { GroundPatch } from "../crowdGround";
import type { Raised } from "../townBuild";

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;
// Loop with a named variable (three's types don't list `name`).
const Loops = Loop as N;

/** webgpu/models.ts's driven copies API. */
export type Driven = {
  /** The copies' places (x, y, z, yaw a slot), to write and to read: nodes that follow the buffer when it grows. */
  places: () => N;
  placed: () => N;
  /** Where x and z are measured from (as it is now, and as a node). */
  from: THREE.Vector3;
  fromNode: N;
  /** The group the copies are drawn in, and where it stands as they are measured. */
  group: THREE.Object3D;
  originNode: N;
  slotOf: (inst: ModelInstance) => number;
  onPlaced: (listener: (slotOf: (inst: ModelInstance) => number) => void) => () => void;
  addPass: (pass: N | (() => N[] | null)) => () => void;
  renderer: THREE.WebGPURenderer;
};

// The walk's state (s1.w): waiting, walking, at the end of its trip; plus MOVED this frame.
const WAITING = 0;
const WALKING = 1;
const ARRIVED = 2;
const MOVED = 4;
// Read back this often (seconds).
const READ_EVERY = 0.2;
// Contact shadows (contactShadows.ts): out to this distance.
const CARD_RANGE = 250 * METER;

/** What a town's crowd needs to step on the GPU: its crowd, centre, ground and raised surfaces. */
export type TownCrowdInput = {
  crowd: Crowd;
  center: [number, number];
  patch: GroundPatch;
  raised: Raised[];
  /** Each raised surface's ground at its middle, at full relief. */
  raisedGround: number[];
};

const pow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(16, n)));

export function createGpuCrowds(driven: Driven, o: { requestRender: () => void; contact?: () => { texture: THREE.Texture; scene: THREE.Scene } | null }) {
  const towns = new Set<GpuTown>();
  let frame = 0;
  // Every frame: each town's passes when it has time to step or places to
  // write again (a new list of copies wrote the CPU's there). Registered
  // with the first town (the scene isn't drawing yet when this is made).
  let off: (() => void) | null = null;
  const register = () => driven.addPass(() => {
    let list: N[] | null = null;
    frame++;
    for (const t of towns) {
      const p = t.passes(frame);
      if (p) (list ??= []).push(...p);
    }
    return list;
  });
  const offPlaced = driven.onPlaced((slotOf) => {
    for (const t of towns) t.placed(slotOf);
  });

  type GpuTown = ReturnType<typeof makeTown>;
  function makeTown(input: TownCrowdInput) {
    const { crowd, center } = input;
    const { net, people: p } = crowd.brain;
    const [cx, cz] = center;
    const N = p.count;
    const M = p.memberStart[N];
    // --- The town's fixed data: streets, raised surfaces (world, read only) ---
    const nodes = net.xs.length;
    const shapes = input.raised.reduce((a, r) => a + (r.shape ? r.shape.length / 2 : 0), 0);
    const raisedAt = nodes;
    const shapeAt = nodes + input.raised.length * 3;
    const worldData = new Float32Array(Math.max(1, shapeAt + shapes) * 4);
    for (let i = 0; i < nodes; i++) worldData.set([net.xs[i] - cx, net.zs[i] - cz, net.width[i], 0], i * 4);
    let edge = 0;
    input.raised.forEach((r, k) => {
      const o4 = (raisedAt + k * 3) * 4;
      worldData.set([r.x - cx, r.z - cz, r.c, r.s, r.w, r.d, input.raisedGround[k], r.over], o4);
      if (r.shape) {
        // townData.ts inShape: inside every edge, by the outline's turning.
        const sh = r.shape;
        const n = sh.length / 2;
        let area = 0;
        for (let i = 0; i < n; i++) area += sh[i * 2] * sh[((i + 1) % n) * 2 + 1] - sh[((i + 1) % n) * 2] * sh[i * 2 + 1];
        const sign = area > 0 ? 1 : -1;
        worldData.set([shapeAt + edge, n, 1, 0], o4 + 8);
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const ex = sh[j * 2] - sh[i * 2];
          const ez = sh[j * 2 + 1] - sh[i * 2 + 1];
          const len = Math.hypot(ex, ez) || 1;
          worldData.set([sh[i * 2], sh[i * 2 + 1], (sign * ex) / len, (sign * ez) / len], (shapeAt + edge + i) * 4);
        }
        edge += n;
      } else worldData.set([0, 0, 0, 0], o4 + 8);
    });
    const world = new THREE.StorageBufferAttribute(worldData, 4);
    let wholeWorld = true; // (As `wholeInfo`, below.)
    let heights = new THREE.StorageBufferAttribute(input.patch.heights, 1);
    let patch = input.patch;

    // --- The people: what the CPU writes (info), what the GPU steps (state) ---
    const cap = pow2(N);
    const info = new THREE.StorageBufferAttribute(new Float32Array(cap * 8), 4); // [speed, lane, slot, members] [pathStart, pathLen, trip, 0]
    const state = new THREE.StorageBufferAttribute(new Float32Array(cap * 12), 4); // [x, y, z, yaw] [i, t, side, flags] [travelled, trail count, trail head, trip]
    const trail = new THREE.StorageBufferAttribute(new Float32Array(cap * TRAIL * 4), 4); // x, z, yaw
    const mcap = pow2(M);
    const near = new THREE.StorageBufferAttribute(new Float32Array((cap + mcap) * 4), 4); // Everyone, those who follow after the heads: x, z, whose group
    const members = new THREE.StorageBufferAttribute(new Float32Array(mcap * 4), 4); // [leader, behind (m), side (m), slot]
    const mstate = new THREE.StorageBufferAttribute(new Float32Array(mcap * 4), 4); // [x, y, z, yaw]
    const trip = new Float64Array(N).fill(1);
    const inf = info.array as Float32Array;
    const st = state.array as Float32Array;
    const tr = trail.array as Float32Array;
    for (let k = 0; k < N; k++) {
      const inst = p.inst[k];
      inf.set([p.speed[k], p.lane[k], -1, p.memberStart[k + 1] - p.memberStart[k]], k * 8);
      inf[k * 8 + 6] = 1;
      st.set([inst.position.x - cx, inst.position.y, inst.position.z - cz, inst.yaw, p.i[k], p.t[k], p.side[k], p.linger[k] > 0 ? WAITING : WALKING, p.travelled[k], p.trailCount[k], p.trailHead[k], 1], k * 12);
      // The GPU indexes by leader. Expand only the occupied part of each
      // CPU ring, which is empty when the town first comes from the worker.
      for (let q = 0; q < p.trailCount[k]; q++) {
        const a = (p.trailStart[k] + q) * 3;
        const b = (k * TRAIL + q) * 4;
        tr[b] = p.trail[a] - cx;
        tr[b + 1] = p.trail[a + 1] - cz;
        tr[b + 2] = p.trail[a + 2];
      }
    }
    const mem = members.array as Float32Array;
    const ms = mstate.array as Float32Array;
    for (let k = 0; k < N; k++)
      for (let m = p.memberStart[k]; m < p.memberStart[k + 1]; m++) {
        const inst = p.memberInst[m];
        mem.set([k, p.memberBehind[m], p.memberSide[m], -1], m * 4);
        ms.set([inst.position.x - cx, inst.position.y, inst.position.z - cz, inst.yaw], m * 4);
      }

    // --- The paths: one pool, each trip's nodes a stretch of it ---------------
    let poolCap = pow2(Math.max(4096, N * 96));
    let pool = new THREE.StorageBufferAttribute(new Uint32Array(poolCap), 1);
    let poolHead = 0;
    /** Lays out every walking person's path again from the start (the pool full), or in a larger pool. */
    const compact = (need: number) => {
      let live = need;
      for (let k = 0; k < N; k++) if (p.linger[k] <= 0) live += p.path[k].length;
      if (live * 2 > poolCap) {
        poolCap = pow2(live * 2);
        pool.dispose();
        pool = new THREE.StorageBufferAttribute(new Uint32Array(poolCap), 1);
        cPool.value = pool;
      }
      poolHead = 0;
      const a = pool.array as Uint32Array;
      for (let k = 0; k < N; k++)
        if (p.linger[k] <= 0) {
          a.set(p.path[k], poolHead);
          inf[k * 8 + 4] = poolHead;
          poolHead += p.path[k].length;
        }
      pool.clearUpdateRanges();
      pool.needsUpdate = true;
      wholePool = true;
      info.clearUpdateRanges();
      info.needsUpdate = true;
      wholeInfo = true;
    };
    // Sent whole at the next dispatch (a range added then would cut that short).
    let wholeInfo = true;
    let wholePool = true;
    /** Person k sets off on p.path[k]: its nodes into the pool, the command with a new trip number. */
    const send = (k: number) => {
      const path = p.path[k];
      if (poolHead + path.length > poolCap) compact(path.length);
      const a = pool.array as Uint32Array;
      a.set(path, poolHead);
      if (!wholePool) {
        pool.addUpdateRange(poolHead, path.length);
        pool.needsUpdate = true;
      }
      inf[k * 8 + 4] = poolHead;
      inf[k * 8 + 5] = path.length;
      inf[k * 8 + 6] = ++trip[k];
      poolHead += path.length;
      // The place it is going to, found for it just now (crowd.ts findSpot).
      const end = path[path.length - 1];
      worldData.set([net.xs[end] - cx, net.zs[end] - cz, net.width[end]], end * 4);
      if (!wholeWorld) {
        world.addUpdateRange(end * 4, 4);
        world.needsUpdate = true;
      }
      if (!wholeInfo) {
        info.addUpdateRange(k * 8 + 4, 4);
        info.needsUpdate = true;
      }
    };
    for (let k = 0; k < N; k++)
      if (p.linger[k] <= 0) {
        const path = p.path[k];
        (pool.array as Uint32Array).set(path, poolHead);
        inf[k * 8 + 4] = poolHead;
        inf[k * 8 + 5] = path.length;
        poolHead += path.length;
      }

    // --- The passes ------------------------------------------------------------
    const dtU = uniform(0);
    const frameU = uniform(0, "uint");
    const reliefU = uniform(1);
    // The town's middle as the models' places are measured (webgpu/models.ts frameAt).
    const centerU = uniform(new THREE.Vector2());
    const patchU = uniform(new THREE.Vector4());
    const patchSize = uniform(new THREE.Vector2());
    // Counts as uniforms, not constants: every town's passes are then the
    // same shaders, and share their pipelines.
    const countU = uniform(N, "uint");
    const membersU = uniform(M, "uint");
    const raisedFrom = uniform(raisedAt, "uint");
    const raisedTo = uniform(raisedAt + input.raised.length * 3, "uint");
    const setPatchUniforms = () => {
      patchU.value.set(patch.x0, patch.z0, patch.dx, patch.dz);
      patchSize.value.set(patch.cols, patch.rows);
    };
    setPatchUniforms();
    let passes: N[] = [];
    let cards: { mesh: THREE.Mesh; data: THREE.StorageBufferAttribute; material: THREE.Material } | null = null;
    // The two that grow: a larger buffer is handed to the node (its `value`),
    // and the passes go on as they are (webgpu/models.ts `bind`).
    const cHeights: N = storage(heights, "float", heights.count).toReadOnly();
    const cPool: N = storage(pool, "uint", poolCap).toReadOnly();
    /** The passes and the contact shadows' cards (once: the models' buffer may grow, its nodes follow it). */
    const make = () => {
      const out: N = driven.places();
      const cWorld: N = storage(world, "vec4", world.count).toReadOnly();
      const cInfo: N = storage(info, "vec4", cap * 2).toReadOnly();
      const cState: N = storage(state, "vec4", cap * 3);
      const cTrail: N = storage(trail, "vec4", cap * TRAIL);
      const cNear: N = storage(near, "vec4", cap + mcap);
      const cMembers: N = storage(members, "vec4", mcap).toReadOnly();
      const cMstate: N = storage(mstate, "vec4", mcap);

      /** Where a person stands at (x, z) in the town's frame: the ground as drawn, or a raised surface. */
      const surface = (x: N, z: N): N => {
        const fx: N = x.sub(patchU.x).div(patchU.z).clamp(0, patchSize.x.sub(1));
        const fy: N = z.sub(patchU.y).div(patchU.w).clamp(0, patchSize.y.sub(1));
        const xi: N = fx.floor().min(patchSize.x.sub(2));
        const yi: N = fy.floor().min(patchSize.y.sub(2));
        const u: N = fx.sub(xi);
        const v: N = fy.sub(yi);
        const cols: N = uint(patchSize.x);
        const at: N = uint(yi).mul(cols).add(uint(xi));
        const a: N = cHeights.element(at);
        const b: N = cHeights.element(at.add(1));
        const c: N = cHeights.element(at.add(cols));
        const d: N = cHeights.element(at.add(cols).add(1));
        const y: N = select(u.add(v).lessThanEqual(1), a.add(b.sub(a).mul(u)).add(c.sub(a).mul(v)), d.add(c.sub(d).mul(u.oneMinus())).add(b.sub(d).mul(v.oneMinus()))).mul(reliefU).toVar();
        // (Each loop's variable named: nested loops all named `i` shadowed the outer one in the WGSL.)
        Loops({ start: raisedFrom, end: raisedTo, type: "uint", condition: "<", update: 3, name: "raisedIndex" }, ({ raisedIndex: i }: N) => {
          const r0: N = cWorld.element(i);
          const r1: N = cWorld.element(i.add(1));
          const r2: N = cWorld.element(i.add(2));
          const dx: N = x.sub(r0.x);
          const dz: N = z.sub(r0.y);
          const reach: N = r1.x.add(r1.y);
          If(dx.abs().lessThanEqual(reach).and(dz.abs().lessThanEqual(reach)), () => {
            const lx: N = dx.mul(r0.z).sub(dz.mul(r0.w));
            const lz: N = dx.mul(r0.w).add(dz.mul(r0.z));
            const inside: N = lx.abs().lessThan(r1.x.mul(0.5)).and(lz.abs().lessThan(r1.y.mul(0.5))).toVar();
            If(r2.z.greaterThan(0.5), () => {
              inside.assign(true);
              Loops({ start: uint(r2.x), end: uint(r2.x).add(uint(r2.y)), type: "uint", condition: "<", name: "edgeIndex" }, ({ edgeIndex: e }: N) => {
                const q: N = cWorld.element(e);
                If(q.z.mul(lz.sub(q.y)).sub(q.w.mul(lx.sub(q.x))).lessThan(0), () => {
                  inside.assign(false);
                  Break();
                });
              });
            });
            If(inside, () => {
              y.assign(y.max(r1.z.mul(reliefU).add(r1.w)));
            });
          });
        });
        return y;
      };
      const write = (slot: N, s: N) => {
        If(slot.greaterThanEqual(0), () => {
          out.element(uint(slot)).assign(vec4(s.x.add(centerU.x), s.y, s.z.add(centerU.y), s.w));
        });
      };

      // Where everyone was, for the neighbours.
      const snapshot = Fn(() => {
        If(instanceIndex.lessThan(countU), () => {
          const s: N = cState.element(instanceIndex.mul(3));
          cNear.element(instanceIndex).assign(vec4(s.x, s.z, float(instanceIndex), 0));
        });
        If(instanceIndex.lessThan(membersU), () => {
          const s: N = cMstate.element(instanceIndex);
          cNear.element(countU.add(instanceIndex)).assign(vec4(s.x, s.z, cMembers.element(instanceIndex).x, 0));
        });
      })().compute(Math.max(1, N, M));

      const leaders = Fn(() => {
        const k: N = instanceIndex;
        If(k.lessThan(countU), () => {
          const s0: N = cState.element(k.mul(3)).toVar();
          const s1: N = cState.element(k.mul(3).add(1)).toVar();
          const s2: N = cState.element(k.mul(3).add(2)).toVar();
          const i0: N = cInfo.element(k.mul(2));
          const i1: N = cInfo.element(k.mul(2).add(1));
          // A new trip: from its start.
          If(i1.z.notEqual(s2.w), () => {
            s1.x.assign(0);
            s1.y.assign(0);
            s1.w.assign(WALKING);
            s2.w.assign(i1.z);
          });
          const mode: N = s1.w.mod(4).toVar();
          const moved: N = float(0).toVar();
          If(dtU.greaterThan(0), () => {
            If(mode.equal(WALKING), () => {
              const ps: N = uint(i1.x);
              const last: N = int(i1.y).sub(1);
              const node = (j: N): N => cWorld.element(cPool.element(ps.add(uint(j))));
              const i: N = int(s1.x).toVar();
              If(i.greaterThanEqual(last), () => {
                mode.assign(ARRIVED);
              }).Else(() => {
                const from: N = node(i);
                const to: N = node(i.add(1));
                const dxy: N = to.xy.sub(from.xy);
                const len: N = dxy.length().max(1e-9);
                const f: N = dxy.div(len);
                // Keep to one side; slow behind someone, step aside to pass.
                const slow: N = float(1).toVar();
                const push: N = float(0).toVar();
                const me: N = vec2(s0.x, s0.z);
                Loops({ start: uint(0), end: countU.add(membersU), type: "uint", condition: "<", name: "otherIndex" }, ({ otherIndex: j }: N) => {
                  const other: N = cNear.element(j).toVar();
                  // (Its own group is behind it.)
                  If(uint(other.z).notEqual(k), () => {
                    const r: N = other.xy.sub(me);
                    const d: N = r.length();
                    If(d.lessThanEqual(1.6 * METER).and(d.greaterThanEqual(1e-9)), () => {
                      const ahead: N = r.dot(f);
                      const across: N = r.x.mul(f.y.negate()).add(r.y.mul(f.x));
                      If(ahead.greaterThan(0).and(across.abs().lessThan(0.6 * METER)), () => {
                        slow.assign(slow.min(d.div(1.6 * METER).max(0.15)));
                        push.addAssign(select(across.greaterThan(0), float(-1), float(1)));
                      }).ElseIf(d.lessThan(0.7 * METER), () => {
                        push.addAssign(select(across.greaterThan(0), float(-0.5), float(0.5)));
                      });
                    });
                  });
                });
                const half: N = from.z.div(2).sub(WALK.in).max(from.z.div(2).sub(WALK.wall).min(WALK.least));
                // As crowd.ts: min, then max (a street narrower than 0.8 m keeps them at its middle's other side, as there).
                const side: N = s1.z.add(push.mul(0.8 * METER).sub(s1.z.sub(i0.y).mul(0.3)).mul(dtU)).min(half).max(half.negate());
                s1.z.assign(side);
                const stepLen: N = i0.x.mul(slow).mul(dtU);
                const t: N = s1.y.add(stepLen).toVar();
                Loops({ start: int(0), end: int(64), type: "int", condition: "<", name: "edgeStep" }, () => {
                  If(i.greaterThanEqual(last), () => {
                    Break();
                  });
                  const l: N = node(i.add(1)).xy.sub(node(i).xy).length();
                  If(t.lessThan(l), () => {
                    Break();
                  });
                  t.subAssign(l);
                  i.addAssign(1);
                });
                If(i.greaterThanEqual(last), () => {
                  i.assign(last);
                  t.assign(0);
                });
                const a: N = node(i.min(last));
                const b: N = node(i.add(1).min(last));
                const e: N = b.xy.sub(a.xy);
                const el: N = e.length().max(1e-9);
                const u: N = t.div(el).min(1);
                // From its place to its side of the street, and to its next place (crowd.ts sideShare).
                const off: N = side.mul(select(i.equal(0), u, float(1))).mul(select(i.equal(last.sub(1)), u.oneMinus(), float(1)));
                const x: N = a.x.add(e.x.mul(u)).add(e.y.negate().div(el).mul(off));
                const z: N = a.y.add(e.y.mul(u)).add(e.x.div(el).mul(off));
                const yaw: N = select(e.length().greaterThan(1e-8), atan(e.x, e.y), s0.w);
                s0.assign(vec4(x, surface(x, z), z, yaw));
                s1.x.assign(float(i));
                s1.y.assign(t);
                moved.assign(1);
                // The group follows along the leader's trail.
                If(i0.w.greaterThan(0.5), () => {
                  s2.x.addAssign(stepLen);
                  If(s2.y.lessThan(0.5).or(s2.x.greaterThanEqual(TRAIL_STEP)), () => {
                    s2.x.assign(0);
                    cTrail.element(k.mul(TRAIL).add(uint(s2.z))).assign(vec4(x, z, yaw, 0));
                    s2.z.assign(s2.z.add(1).mod(TRAIL));
                    s2.y.assign(s2.y.add(1).min(TRAIL));
                  });
                });
              });
            }).Else(() => {
              // Turning to look about now and then while they wait.
              const seed: N = k.mul(uint(9781)).add(frameU.mul(uint(6271)));
              If(hash(seed).lessThan(dtU.mul(0.15)), () => {
                s0.w.addAssign(hash(seed.add(uint(1))).sub(0.5).mul(2));
              });
              // The ground under them as it is now (the relief eases as the camera comes down).
              s0.y.assign(surface(s0.x, s0.z));
            });
          });
          s1.w.assign(mode.add(moved.mul(MOVED)));
          cState.element(k.mul(3)).assign(s0);
          cState.element(k.mul(3).add(1)).assign(s1);
          cState.element(k.mul(3).add(2)).assign(s2);
          write(i0.z, s0);
        });
      })().compute(Math.max(1, N));

      const followers = Fn(() => {
        const m: N = instanceIndex;
        If(m.lessThan(membersU), () => {
          const mi: N = cMembers.element(m);
          const k: N = uint(mi.x);
          const s1: N = cState.element(k.mul(3).add(1));
          const s2: N = cState.element(k.mul(3).add(2));
          const s: N = cMstate.element(m).toVar();
          If(dtU.greaterThan(0), () => {
            If(s1.w.greaterThanEqual(MOVED).and(s2.y.greaterThan(0.5)), () => {
              // How many trail points back (0: the newest).
              const back: N = float(mi.y.mul(METER / TRAIL_STEP)).round().min(s2.y.sub(1));
              const q: N = cTrail.element(k.mul(TRAIL).add(uint(s2.z.sub(1).sub(back).add(TRAIL * 2).mod(TRAIL))));
              const sx: N = q.x.add(q.z.cos().mul(mi.z).mul(METER));
              const sz: N = q.y.sub(q.z.sin().mul(mi.z).mul(METER));
              s.assign(vec4(sx, surface(sx, sz), sz, q.z));
            }).Else(() => {
              s.y.assign(surface(s.x, s.z));
            });
          });
          cMstate.element(m).assign(s);
          write(mi.w, s);
        });
      })().compute(Math.max(1, M));
      passes = M ? [snapshot, leaders, followers] : [snapshot, leaders];
      // The contact shadows under them, read from the places just written.
      const contact = o.contact?.();
      if (contact) {
        const data = cardData();
        const cData: N = storage(data, "vec4", N + M).toReadOnly();
        const placedAt: N = driven.placed();
        const material = new THREE.MeshBasicNodeMaterial({ color: 0x000000, alphaMap: contact.texture, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        material.positionNode = Fn(() => {
          const c: N = cData.element(instanceIndex);
          const py: N = placedAt.element(uint(c.x.max(0)));
          const d: N = py.xz.add(driven.fromNode.xz).sub(cameraPosition.xz).length();
          // Shrinking away at the edge of the range; nothing where it has no copy.
          const fade: N = float(1).sub(d.div(CARD_RANGE).sub(0.8).max(0).div(0.2));
          const scale: N = select(c.x.greaterThanEqual(0).and(d.lessThanEqual(CARD_RANGE)), fade, float(0));
          const lx: N = positionLocal.x.mul(c.y).mul(scale);
          const lz: N = positionLocal.z.mul(c.z).mul(scale);
          const co: N = py.w.cos();
          const sn: N = py.w.sin();
          return vec3(co.mul(lx).add(sn.mul(lz)).add(py.x), py.y.add(0.02 * METER), sn.negate().mul(lx).add(co.mul(lz)).add(py.z)).sub(driven.originNode);
        })();
        const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = 1;
        mesh.count = N + M;
        driven.group.add(mesh);
        cards = { mesh, data, material };
      }
    };
    /** Each copy's card for the contact shadows: its slot and footprint (contactShadows.ts's sizes). */
    const cardData = () => {
      const a = new Float32Array(Math.max(1, N + M) * 4);
      const all = [...p.inst, ...p.memberInst];
      all.forEach((inst, n) => {
        const m = MODELS[inst.model]?.meters ?? [1, 1, 1];
        const s = inst.scale * METER;
        a.set([-1, Math.max(m[0] * 1.7, 0.9) * s, Math.max(m[2] * 1.7, 0.9) * s, 0], n * 4);
      });
      return new THREE.StorageBufferAttribute(a, 4);
    };

    // The time to step, gathered between frames; and the places to write again.
    let pending = 0;
    let dirty = true;
    let lastRead = 0;
    let reading = false;
    let disposed = false;
    const stateBack = new THREE.ReadbackBuffer(N * 12 * 4);
    const membersBack = M ? new THREE.ReadbackBuffer(M * 4 * 4) : null;
    let arrivals = 0;
    // Between read-backs the CPU's copies move on at the speed the last two
    // read-backs gave (x, y, z a second each, people then group members):
    // what reads them every frame (a chosen walker's box and tag, walking
    // among them) sees them glide, not jump five times a second.
    const all = [...p.inst, ...p.memberInst];
    const velocity = new Float32Array(all.length * 3);
    const lastPlace = new Float64Array(all.length * 3);
    let lastReadAt = 0;
    const settle = (n: number, x: number, y: number, z: number, yaw: number, since: number) => {
      const o = n * 3;
      const inst = all[n];
      if (lastReadAt && since > 0.05) {
        velocity[o] = (x - lastPlace[o]) / since;
        velocity[o + 1] = (y - lastPlace[o + 1]) / since;
        velocity[o + 2] = (z - lastPlace[o + 2]) / since;
      }
      lastPlace[o] = x;
      lastPlace[o + 1] = y;
      lastPlace[o + 2] = z;
      inst.position.set(x, y, z);
      inst.yaw = yaw;
    };
    // Its passes didn't compile, or its places can't be read back: the town
    // takes its crowd back to the CPU (townCrowds.ts).
    let failed = false;
    let missed = 0;
    const readBack = async () => {
      reading = true;
      const asked = performance.now() / 1000;
      try {
        const [a, b] = await Promise.all([
          driven.renderer.getArrayBufferAsync(state, stateBack as never, 0, N * 12 * 4),
          membersBack ? driven.renderer.getArrayBufferAsync(mstate, membersBack as never, 0, M * 16) : null,
        ]);
        if (disposed) return;
        const s = new Float32Array((a as unknown as THREE.ReadbackBuffer).buffer as ArrayBuffer);
        const since = asked - lastReadAt;
        for (let k = 0; k < N; k++) {
          const o12 = k * 12;
          settle(k, s[o12] + cx, s[o12 + 1], s[o12 + 2] + cz, s[o12 + 3], since);
          // Where it is on its trip, kept here too: a town handed over again
          // (its year left and come back to) goes on from there.
          if (s[o12 + 11] === trip[k]) {
            p.i[k] = s[o12 + 4];
            p.t[k] = s[o12 + 5];
            p.side[k] = s[o12 + 6];
            p.travelled[k] = s[o12 + 8];
          }
          // At the end of the trip the CPU sent last: its wait there.
          if (s[o12 + 7] % MOVED === ARRIVED && s[o12 + 11] === trip[k] && p.linger[k] <= 0) {
            crowd.brain.arrive(k);
            arrivals++;
          }
        }
        if (b) {
          const q = new Float32Array((b as unknown as THREE.ReadbackBuffer).buffer as ArrayBuffer);
          for (let m = 0; m < M; m++) settle(N + m, q[m * 4] + cx, q[m * 4 + 1], q[m * 4 + 2] + cz, q[m * 4 + 3], since);
        }
        lastReadAt = asked;
        missed = 0;
      } catch (e) {
        // The renderer went away meanwhile (the page closed), or, time after
        // time with the page still here, the reading itself fails.
        if (!disposed && ++missed >= 5) {
          failed = true;
          console.warn("a town's crowd can't be read back from the GPU: stepped on the CPU", e);
        }
      } finally {
        stateBack.release();
        membersBack?.release();
        reading = false;
      }
    };
    const placed = (slotOf: (inst: ModelInstance) => number) => {
      for (let k = 0; k < N; k++) inf[k * 8 + 2] = slotOf(p.inst[k]);
      for (let m = 0; m < M; m++) mem[m * 4 + 3] = slotOf(p.memberInst[m]);
      info.clearUpdateRanges();
      info.needsUpdate = true;
      wholeInfo = true;
      members.needsUpdate = true;
      if (cards) {
        const a = cards.data.array as Float32Array;
        for (let k = 0; k < N; k++) a[k * 4] = inf[k * 8 + 2];
        for (let m = 0; m < M; m++) a[(N + m) * 4] = mem[m * 4 + 3];
        cards.data.needsUpdate = true;
      }
      dirty = true;
    };
    placed(driven.slotOf);
    // Its passes' pipelines, compiled off the frame (renderer.compileComputeAsync):
    // made in the frame that first ran them, they stopped it while the
    // driver compiled (tens to hundreds of ms in Safari), as each town's
    // crowd arrived while zooming in (package 6). The walkers stand still
    // until then, a moment.
    let compiled = false;
    const compile = () => {
      driven.renderer
        .compileComputeAsync(passes)
        .then(
          () => {
            if (disposed) return;
            compiled = true;
            dirty = true;
          },
          (e) => {
            if (disposed) return;
            failed = true;
            console.warn("a town's crowd didn't compile for the GPU: stepped on the CPU", e);
          }
        )
        .finally(() => o.requestRender());
    };
    return {
      /** This frame's passes (none when there is nothing to step or write). */
      passes(f: number) {
        if (disposed || !compiled || (!dirty && pending <= 0)) return null;
        dtU.value = Math.min(0.25, pending);
        centerU.value.set(cx - driven.from.x, cz - driven.from.z);
        frameU.value = f;
        pending = 0;
        dirty = false;
        wholeInfo = false;
        wholePool = false;
        wholeWorld = false;
        return passes;
      },
      placed,
      failed: () => failed,
      /** Each frame for a town near the camera: the waits and new trips here, the walking on the GPU. */
      step(dt: number, relief: number) {
        reliefU.value = relief;
        for (let k = 0; k < N; k++) if (p.linger[k] > 0 && crowd.brain.wait(k, dt)) send(k);
        pending += dt;
        for (let n = 0; n < all.length; n++) {
          const o = n * 3;
          if (velocity[o] || velocity[o + 2]) all[n].position.set(all[n].position.x + velocity[o] * dt, all[n].position.y + velocity[o + 1] * dt, all[n].position.z + velocity[o + 2] * dt);
        }
        const now = performance.now() / 1000;
        if (!reading && now - lastRead > READ_EVERY) {
          lastRead = now;
          readBack();
        }
      },
      /** New ground under the town (tiles came, the pads changed). */
      setGround(next: GroundPatch, raisedGround: number[]) {
        patch = next;
        if (next.heights.length > heights.count) {
          heights.dispose();
          heights = new THREE.StorageBufferAttribute(next.heights, 1);
          cHeights.value = heights;
        } else {
          (heights.array as Float32Array).set(next.heights);
          heights.needsUpdate = true;
        }
        setPatchUniforms();
        input.raised.forEach((_, k) => (worldData[(raisedAt + k * 3) * 4 + 6] = raisedGround[k]));
        world.clearUpdateRanges();
        world.needsUpdate = true;
        wholeWorld = true;
        dirty = true;
      },
      /** For ?depurar: the WGSL of the walkers' pass. */
      shader: () => (driven.renderer as unknown as { _nodes: { getForCompute: (n: N) => { computeShader: string } } })._nodes.getForCompute(passes[1]).computeShader,
      /** For ?depurar: the patch, the arrivals read back. */
      report: () => ({ people: N, members: M, ground: patch.kind, groundError: patch.error / METER, arrivals, pool: poolHead, poolCap }),
      /** Its passes made and compiled (off the frame); they run once that is done. */
      warm() {
        make();
        placed(driven.slotOf);
        dtU.value = 0;
        compile();
      },
      dispose() {
        disposed = true;
        cards?.mesh.removeFromParent();
        cards?.material.dispose();
        cards?.mesh.geometry.dispose();
        cards?.data.dispose();
        for (const pass of passes) pass.dispose?.();
        for (const a of [world, heights, info, state, trail, near, members, mstate, pool]) a.dispose();
        stateBack.dispose();
        membersBack?.dispose();
        // The trail the groups follow was the GPU's: laid again from where they are.
        crowd.brain.regroup();
      },
    };
  }

  return {
    /** A town's crowd on the GPU (its passes compiled off the frame, then run). */
    add(input: TownCrowdInput) {
      off ??= register();
      const t = makeTown(input);
      t.warm();
      towns.add(t);
      o.requestRender();
      return {
        step: t.step,
        failed: t.failed,
        setGround: t.setGround,
        report: t.report,
        shader: t.shader,
        dispose() {
          towns.delete(t);
          t.dispose();
        },
      };
    },
    dispose() {
      off?.();
      offPlaced();
      for (const t of towns) t.dispose();
      towns.clear();
    },
  };
}
export type GpuCrowds = ReturnType<typeof createGpuCrowds>;
export type GpuTownCrowd = ReturnType<GpuCrowds["add"]>;
