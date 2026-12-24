// [crowds hook, #13] The towns' crowds stepped on the GPU (towns.ts,
// webgpu/crowd.ts), each on a patch of the ground round its streets.
import { METER } from "./models";
import { runAll, type WorkHandle } from "./frameWork";
import { groundPatchSteps, patchAt, type GroundPatch } from "./crowdGround";
import type { GpuCrowds, GpuTownCrowd } from "./webgpu/crowd";
import type { Built } from "./townBuild";
import type { TownContext } from "./towns";

export type TownCrowdEntry = { gpu: GpuTownCrowd | null; making: WorkHandle | null; epoch: number; patch: GroundPatch | null; /** Its hand-over failed: stepped on the CPU for good. */ onCpu?: boolean };

/** `relist`: the models' list made again, when copies change hands. */
export function createTownCrowds(ctx: TownContext, relist: () => void) {
  // --- [crowds hook, #13] The crowds on the GPU ---------------------------------
  // A town's crowd is handed to the GPU the first time the camera comes near
  // it (its ground worked out on the frame budget, then its passes made and
  // run once there, so their pipelines aren't made inside a frame). Its
  // copies are `driven` from the swap on, so the models' layer leaves their
  // places to the passes; a town not yet handed over stands still, as one
  // out of reach always did.
  const gpuCrowds: GpuCrowds | null = ctx.crowds && ctx.ground ? ctx.crowds : null;
  const crowdEntries = new Map<Built, TownCrowdEntry>();
  const syncCrowds = (next: Built[]) => {
    if (!gpuCrowds) return;
    const keep = new Set(next);
    for (const [b, e] of crowdEntries)
      if (!keep.has(b)) {
        e.making?.cancel();
        e.gpu?.dispose();
        crowdEntries.delete(b);
      }
  };
  /** The crowds of towns about to be placed: `driven` copies are placed apart (webgpu/models.ts). */
  const driveCrowds = (next: Built[]) => {
    if (!gpuCrowds) return;
    for (const b of next) if (b.crowd) for (const m of b.crowd.all) m.driven = !crowdEntries.get(b)?.onCpu;
  };
  /** The box the crowd walks in (its streets, and room for the groups beside them). */
  const crowdBox = (b: Built) => {
    const { xs, zs } = b.crowd!.brain.net;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < xs.length; i++) {
      minX = Math.min(minX, xs[i]);
      maxX = Math.max(maxX, xs[i]);
      minZ = Math.min(minZ, zs[i]);
      maxZ = Math.max(maxZ, zs[i]);
    }
    const pad = 12 * METER;
    return { minX: minX - pad, minZ: minZ - pad, maxX: maxX + pad, maxZ: maxZ + pad };
  };
  let crowdSeed = 1;
  function* crowdGroundSteps(b: Built, e: TownCrowdEntry): Generator<unknown, void, undefined> {
    const g = ctx.ground!();
    const relief = g.relief || 1;
    const epochNow = b.epoch;
    // A new epoch often leaves this town's ground as it was (tiles came
    // elsewhere): the patch it has is checked first, at points along its
    // streets and at its raised surfaces' middles.
    if (e.gpu && e.patch) {
      const old = e.patch;
      const { xs, zs } = b.crowd!.brain.net;
      const [cx, cz] = b.center;
      let same = true;
      for (let k = 0; k < 48 && same; k++) {
        const i = Math.floor(((k + 0.5) / 48) * xs.length);
        same = Math.abs(patchAt(old, xs[i] - cx, zs[i] - cz) * relief - ctx.groundAt(xs[i], zs[i])) <= 0.01 * METER;
      }
      if (same) {
        e.epoch = epochNow;
        return;
      }
      yield "crowd ground";
    }
    const patch = yield* groundPatchSteps({ meta: g.meta, project: ctx.project, groundAt: ctx.groundAt, relief, center: b.center, box: crowdBox(b), seed: crowdSeed++ });
    const raisedGround = b.raised.map((r) => ctx.groundAt(r.x, r.z) / relief);
    yield "crowd ground";
    e.epoch = epochNow;
    e.patch = patch;
    if (e.gpu) e.gpu.setGround(patch, raisedGround);
    else {
      try {
        e.gpu = gpuCrowds!.add({ crowd: b.crowd!, center: b.center, patch, raised: b.raised, raisedGround });
      } catch (error) {
        console.warn(`the crowd of ${b.id} can't be handed to the GPU: stepped on the CPU`, error);
        toCpu(b, e);
      }
    }
  }
  /** Takes a crowd back from the GPU: its people walk on from where they were last read. */
  const toCpu = (b: Built, e: TownCrowdEntry) => {
    e.gpu?.dispose();
    e.gpu = null;
    e.patch = null;
    e.onCpu = true;
    for (const m of b.crowd!.all) m.driven = false;
    relist();
  };
  /** Steps a town's crowd on the GPU (handing it over first); true while it walks. One whose hand-over failed is the caller's (`onCpu`). */
  const crowdOnGpu = (b: Built, dt: number) => {
    let e = crowdEntries.get(b);
    if (!e) crowdEntries.set(b, (e = { gpu: null, making: null, epoch: -1, patch: null }));
    if (e.gpu?.failed()) toCpu(b, e);
    if (e.onCpu) return false;
    // New ground under it since its patch was made: made again (it walks on the old one meanwhile).
    if (!e.making && e.epoch !== b.epoch && b.crowd!.brain.people.count > 0) {
      const entry = e;
      if (!ctx.work) runAll(crowdGroundSteps(b, entry));
      else {
        const handle: WorkHandle = ctx.work.add(`crowd ${b.id}`, crowdGroundSteps(b, entry), {
          priority: 1,
          onDone: () => {
            if (entry.making === handle) entry.making = null;
          },
        });
        e.making = handle;
      }
    }
    if (!e.gpu) return false;
    e.gpu.step(dt, ctx.ground!().relief || 1);
    return true;
  };
  return { gpuCrowds, crowdEntries, driveCrowds, syncCrowds, crowdOnGpu };
}
