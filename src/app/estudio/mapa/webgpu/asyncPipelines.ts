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

type Pipelines = { updateForRender(ro: unknown): void; getForRender(ro: unknown, promises: Promise<unknown>[] | null): unknown };

/**
 * A wrapper for draws on `renderer`: within it, the render objects `accept`
 * takes get their pipelines asynchronously; `ready` runs as each such
 * pipeline arrives (to draw again when the map is still). `off`: draw as three does.
 */
export function asyncDraws(renderer: THREE.WebGPURenderer, accept: (ro: { scene?: THREE.Object3D }) => boolean, ready: () => void, off = false) {
  const pipelines = (renderer as unknown as { _pipelines?: Pipelines })._pipelines;
  if (off || !pipelines?.updateForRender || !pipelines.getForRender) return (draw: () => void) => draw();
  const own = pipelines.updateForRender;
  const pending: Promise<unknown>[] = [];
  const patched = function (this: Pipelines, ro: unknown) {
    if (!accept(ro as { scene?: THREE.Object3D })) return own.call(this, ro);
    pipelines.getForRender(ro, pending);
    for (const p of pending) void p.finally(ready);
    pending.length = 0;
  };
  return (draw: () => void) => {
    // Nested (a draw inside a draw): the outer one's patch stays.
    if (pipelines.updateForRender === patched) return draw();
    const before = pipelines.updateForRender;
    pipelines.updateForRender = patched;
    try {
      draw();
    } finally {
      pipelines.updateForRender = before;
    }
  };
}
