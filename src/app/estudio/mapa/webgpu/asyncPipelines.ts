// Draws whose missing pipelines are made asynchronously (createRenderPipelineAsync):
// three leaves an object out until its pipeline is ready, a frame or a few,
// instead of stopping the frame while the GPU driver compiles it. In the
// iPad's Safari that compile is tens to hundreds of milliseconds, and the
// map met new pipelines at whatever distance something first showed (a
// town's crowd, a cloud layer): the owner's "freezes at different
// distances" (package 6, plans/performance-assessment.md). The water's
// mirror does the same (reflections.ts).
//
// Only for draws where an object missing for a moment is harmless: the
// scene's own objects, a picture drawn again soon (the sky's cube map). Not
// for the effects' full-screen passes (one left out blanks a frame) nor for
// pictures drawn once (road masks, card bakes: their hole would stay).
import type * as THREE from "three/webgpu";

type Pipelines = { updateForRender(ro: unknown): void; getForRender(ro: unknown, promises: Promise<unknown>[] | null): object };
type Backend = {
  get(pipeline: object): { pipeline?: GPURenderPipeline | null; error?: boolean };
  createRenderPipeline(ro: unknown, promises: Promise<unknown>[]): void;
};

// A pipeline whose creation failed (a busy driver, a lost moment while the
// tab was hidden) stays in three's cache with nothing in it, and three never
// asks for it again: what it draws was missing until the page was reloaded.
// Asked again a few times, further and further apart; one that is truly
// wrong stops there.
const RETRY_AFTER = [500, 2000, 8000];

/**
 * A wrapper for draws on `renderer`: within it, the render objects `accept`
 * takes get their pipelines asynchronously; `ready` runs as each such
 * pipeline arrives (to draw again when the map is still). `off`: draw as three does.
 * The wrapper returns whether everything was drawn: false when an object was
 * left out and its pipeline is still to come (one that failed for good isn't
 * waited for).
 *
 * A material with a function in `userData.drawnFirst` has it called once,
 * when something of it is first really drawn (the ground's tiles: what they
 * replace stays till then).
 */
export function asyncDraws(renderer: THREE.WebGPURenderer, accept: (ro: { scene?: THREE.Object3D }) => boolean, ready: () => void, off = false) {
  const pipelines = (renderer as unknown as { _pipelines?: Pipelines })._pipelines;
  watch(renderer);
  if (off || !pipelines?.updateForRender || !pipelines.getForRender) return (draw: () => void) => (draw(), true);
  const own = pipelines.updateForRender;
  const backend = renderer.backend as unknown as Backend;
  const failed = new WeakMap<object, { tries: number; at: number }>();
  const retry = (ro: unknown, pipeline: object) => {
    const data = backend.get(pipeline);
    if (!data.error || data.pipeline) return;
    const now = performance.now();
    let f = failed.get(pipeline);
    if (!f) failed.set(pipeline, (f = { tries: 0, at: now }));
    if (f.tries >= RETRY_AFTER.length) return;
    const wait = f.at + RETRY_AFTER[f.tries] - now;
    if (wait > 0) {
      // The map may be still: draw again when it is time.
      if (!waiting) waiting = window.setTimeout(() => ((waiting = 0), ready()), wait + 20);
      return;
    }
    f.tries++;
    data.error = false;
    // Into the same pipeline, so everything that shares it is drawn too.
    backend.createRenderPipeline(ro, pending);
    void pending[pending.length - 1]?.then(() => (f.at = performance.now()));
  };
  let waiting = 0;
  // Objects left out so far, their pipelines still to come.
  let left = 0;
  const pending: Promise<unknown>[] = [];
  frames.add(pending);
  const patched = function (this: Pipelines, ro: unknown) {
    if (!accept(ro as { scene?: THREE.Object3D })) return own.call(this, ro);
    const pipeline = pipelines.getForRender(ro, pending);
    if (!pending.length) retry(ro, pipeline);
    const made = !!backend.get(pipeline).pipeline;
    if (!made && (failed.get(pipeline)?.tries ?? 0) < RETRY_AFTER.length) left++;
    const data = (ro as { material?: THREE.Material }).material?.userData;
    if (made && data?.drawnFirst) {
      const first = data.drawnFirst as () => void;
      delete data.drawnFirst;
      queueMicrotask(first);
    }
    for (const p of pending) void p.finally(ready);
    pending.length = 0;
  };
  return (draw: () => void) => {
    const was = left;
    // Nested (a draw inside a draw): the outer one's patch stays.
    if (pipelines.updateForRender === patched) {
      draw();
      return left === was;
    }
    const before = pipelines.updateForRender;
    pipelines.updateForRender = patched;
    try {
      draw();
    } finally {
      pipelines.updateForRender = before;
    }
    return left === was;
  };
}

// Who asks for a mesh's pipeline (whenAsked), by the renderer's pipelines.
const asked = new WeakMap<object, WeakMap<object, () => void>>();
// The lists of the frames' own draws (asyncDraws): they ask again next frame.
const frames = new WeakSet<object>();
/**
 * Watches a renderer's pipelines being asked for, for two things. A compile
 * (compileAsync) that needs a pipeline another has asked for and the driver is
 * still making waits for it too: three gives it at once from its cache with
 * nothing to wait for, and one kind of person, sharing the pipeline of the
 * one before, was shown before anything could draw him. And whenAsked.
 */
function watch(renderer: THREE.WebGPURenderer) {
  const pipelines = (renderer as unknown as { _pipelines?: Pipelines })._pipelines;
  if (!pipelines?.getForRender) return null;
  let watched = asked.get(pipelines);
  if (!watched) {
    asked.set(pipelines, (watched = new WeakMap()));
    const own = pipelines.getForRender;
    const known = watched;
    const making = new WeakMap<object, Promise<unknown>>();
    pipelines.getForRender = function (this: Pipelines, ro: unknown, promises: Promise<unknown>[] | null) {
      const before = promises?.length ?? 0;
      const pipeline = own.call(this, ro, promises);
      if (promises) {
        const under = making.get(pipeline);
        if (promises.length > before) {
          const made = promises[promises.length - 1];
          making.set(pipeline, made);
          const over = () => making.get(pipeline) === made && making.delete(pipeline);
          made.then(over, over);
        } else if (under && !frames.has(promises)) promises.push(under);
      }
      const object = (ro as { object: object }).object;
      const told = known.get(object);
      if (told) {
        known.delete(object);
        told();
      }
      return pipeline;
    };
  }
  return watched;
}
/**
 * Runs `then` once the pipelines of all the meshes in `target` have been asked
 * for by the compile (compileAsync) that starts now: from there on it only
 * waits for the driver. A frame later, so that one compile's shaders written
 * after another's don't fall in the same frame.
 */
export function whenAsked(renderer: THREE.WebGPURenderer, target: THREE.Object3D, then: () => void) {
  const watched = watch(renderer);
  if (!watched) return;
  let left = 0;
  const told = () => {
    if (--left) return;
    let done = false;
    const go = () => {
      if (!done) then();
      done = true;
    };
    requestAnimationFrame(() => setTimeout(go, 0));
    // (No frames come while the page is hidden.)
    setTimeout(go, 100);
  };
  target.traverseVisible((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    left++;
    watched.set(o, told);
  });
}
