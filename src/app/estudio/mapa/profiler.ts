// A profiler for ?depurar: a small panel over the map with the frame time,
// frames a second, the drawing size, draw calls and triangles, the GPU's own
// time for each frame (where the browser can measure it: Chrome's timer
// queries; Safari has none), and how long each part of the frame takes on
// the CPU (towns, models, travellers, particles...). Averaged over half a
// second so the numbers can be read. Off, only the GPU's time is read (the
// picture's scale follows it: pictureScale.ts), and not even that on phones.
// The GPU time comes from three's timestamp queries (render
// and compute passes).
import type * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";

/** A part of the scene whose GPU cost the breakdown measures (press G with ?depurar). */
export type ProfiledPart = { name: string; objects: () => THREE.Object3D[] };

/**
 * The GPU time of the whole pass. The water copies the frame drawn so far
 * (webgpu/water.ts), for which three ends the render pass and begins it again
 * with the same two timestamps: the second start overwrote the first, and all
 * that was drawn before the copy went untimed (1.35 ms shown of a pass of 8).
 * Here the second half writes only its end.
 */
function timeWholePass(renderer: WebGPURenderer) {
  type Writes = { querySet: unknown; beginningOfPassWriteIndex?: number; endOfPassWriteIndex?: number };
  type Descriptor = { timestampWrites?: Writes };
  const be = renderer.backend as unknown as {
    initTimestampQuery?: (type: unknown, uid: unknown, descriptor: Descriptor) => void;
    copyFramebufferToTexture?: (texture: unknown, context: unknown, rectangle: unknown) => void;
    get: (o: unknown) => { currentPass?: unknown; descriptor?: Descriptor };
  };
  const { initTimestampQuery: init, copyFramebufferToTexture: copy } = be;
  if (!init || !copy) return;
  // Slots of its own for each pass: three hands every pass the same object,
  // so one begun in the middle of another would leave its own in it.
  be.initTimestampQuery = function (type, uid, descriptor) {
    init.call(this, type, uid, descriptor);
    const w = descriptor.timestampWrites;
    if (w) descriptor.timestampWrites = { querySet: w.querySet, beginningOfPassWriteIndex: w.beginningOfPassWriteIndex, endOfPassWriteIndex: w.endOfPassWriteIndex };
  };
  be.copyFramebufferToTexture = function (texture, context, rectangle) {
    const { currentPass, descriptor } = this.get(context);
    const w = currentPass ? descriptor?.timestampWrites : undefined;
    if (w) descriptor!.timestampWrites = { querySet: w.querySet, endOfPassWriteIndex: w.endOfPassWriteIndex };
    copy.call(this, texture, context, rectangle);
  };
}

export function createProfiler(renderer: WebGPURenderer, container: HTMLElement, on: boolean, requestRender: () => void = () => {}) {
  // Whether the renderer times the GPU at all (createRenderer's `timing`, and a browser that can).
  const timing = !!(renderer.backend as unknown as { trackTimestamp?: boolean }).trackTimestamp;
  if (timing) timeWholePass(renderer);
  // Draws the renderer doesn't count (the models' indirect draws).
  let extra: () => { draws: number; tris: number } = () => ({ draws: 0, tris: 0 });
  let computeSum = 0;
  const sections = new Map<string, number>();
  const open = new Map<string, number>();
  let frames = 0;
  let frameTime = 0;
  let lastFrame = 0;
  let gpuSum = 0;
  let gpuCount = 0;
  // The GPU's times not yet taken by the dynamic resolution, and which
  // drawing size they are of: one read for an older size is dropped.
  let fresh: number[] = [];
  let size = 0;
  let windowStart = performance.now();
  // The GPU breakdown: each part hidden in turn for a few dozen frames; its
  // cost is how much the GPU's time drops without it. Hidden through layers
  // (some parts set their own visibility every frame).
  let parts: ProfiledPart[] = [];
  const samples: number[] = [];
  let breakdown: { step: number; frames: number; base: number; hidden: { o: THREE.Object3D; mask: number }[]; result: [string, number][] } | null = null;
  let lastBreakdown: [string, number][] = [];
  const SETTLE = 12;
  const MEASURE = 30;
  const hide = (part: ProfiledPart) => {
    const hidden: { o: THREE.Object3D; mask: number }[] = [];
    for (const root of part.objects())
      root.traverse((o) => {
        hidden.push({ o, mask: o.layers.mask });
        o.layers.disableAll();
      });
    return hidden;
  };
  const restore = (hidden: { o: THREE.Object3D; mask: number }[]) => {
    for (const { o, mask } of hidden) o.layers.mask = mask;
  };
  const mean = () => {
    const list = samples.slice(-MEASURE + SETTLE);
    return list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
  };
  const advance = () => {
    const b = breakdown!;
    b.frames++;
    requestRender();
    if (b.frames < MEASURE) return;
    // Even steps measure everything shown, odd ones the same with one part
    // hidden: each part against a baseline taken just before it.
    const m = mean();
    const part = Math.floor(b.step / 2);
    if (b.step % 2 === 0) {
      b.base = m;
      b.hidden = hide(parts[part]);
    } else {
      restore(b.hidden);
      b.hidden = [];
      b.result.push([parts[part].name, b.base - m]);
    }
    b.step++;
    b.frames = 0;
    samples.length = 0;
    if (b.step >= parts.length * 2) {
      lastBreakdown = b.result.sort((x, y) => y[1] - x[1]);
      breakdown = null;
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if ((e.key === "g" || e.key === "G") && !breakdown && on && parts.length && !(e.target instanceof HTMLInputElement)) {
      samples.length = 0;
      breakdown = { step: 0, frames: 0, base: 0, hidden: [], result: [] };
      requestRender();
    }
  };
  if (on) window.addEventListener("keydown", onKey);
  let panel: HTMLPreElement | null = null;
  let performanceLabel: string | null = null;
  // The last half second's numbers, for the benchmarks (scripts/bench-map.mjs).
  let last: { fps: number; frameMs: number; gpuMs: number | null; computeMs: number | null; draws: number; tris: number; width: number; height: number; parts: Record<string, number> } | null = null;

  // GPU time (the renderer's timestamps, asked for with ?depurar): the
  // queries of the frames since the last read, read together.
  let resolving = false;
  let unresolved = 0;

  if (on) {
    panel = document.createElement("pre");
    Object.assign(panel.style, {
      position: "absolute",
      right: "70px",
      top: "8px",
      zIndex: "50",
      margin: "0",
      padding: "8px 10px",
      font: "11px/1.35 ui-monospace, monospace",
      color: "#e8f0e8",
      background: "rgba(10,14,12,0.78)",
      borderRadius: "8px",
      pointerEvents: "none",
      whiteSpace: "pre",
    });
    container.appendChild(panel);
  }

  const show = () => {
    if (!panel) return;
    const now = performance.now();
    const span = now - windowStart;
    if (span < 500 || !frames) return;
    const info = { calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles };
    const more = extra();
    const ms = frameTime / frames;
    last = {
      fps: 1000 / ms,
      frameMs: ms,
      gpuMs: gpuCount ? gpuSum / gpuCount : null,
      computeMs: gpuCount ? computeSum / gpuCount : null,
      draws: info.calls + more.draws,
      tris: info.triangles + more.tris,
      width: renderer.domElement.width,
      height: renderer.domElement.height,
      parts: Object.fromEntries([...sections.entries()].map(([k, v]) => [k, v / frames])),
    };
    performanceLabel = `${last.fps.toFixed(0).padStart(4)} fps  ${ms.toFixed(1).padStart(5)} ms/frame`;
    const lines = [
      performanceLabel,
      `gpu   ${gpuCount ? (gpuSum / gpuCount).toFixed(1) + " ms" + ` (compute ${(computeSum / gpuCount).toFixed(2)})` : "…"}`,
      `size  ${renderer.domElement.width}×${renderer.domElement.height} @${renderer.getPixelRatio()}x`,
      `draws ${info.calls + more.draws}  tris ${((info.triangles + more.tris) / 1000).toFixed(0)}k  (webgpu)`,
      `cpu per frame:`,
      ...[...sections.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${k.padEnd(12)}${(v / frames).toFixed(2).padStart(6)} ms`),
      ...(breakdown
        ? [`gpu by part: measuring ${Math.floor(breakdown.step / 2) + 1}/${parts.length}…`]
        : lastBreakdown.length
          ? [`gpu by part (G again):`, ...lastBreakdown.map(([k, v]) => `  ${k.padEnd(12)}${v.toFixed(2).padStart(6)} ms`)]
          : parts.length
            ? [`G: gpu by part`]
            : []),
    ];
    panel.textContent = lines.join("\n");
    sections.clear();
    frames = 0;
    frameTime = 0;
    gpuSum = 0;
    computeSum = 0;
    gpuCount = 0;
    windowStart = now;
  };

  return {
    on,
    /** The GPU's times are read (takeGpuTimes). */
    timing,
    /** The GPU's times (ms, one frame each) read since the last call, where the browser gives them. */
    takeGpuTimes() {
      const list = fresh;
      fresh = [];
      return list;
    },
    /** The drawing size changed: the times still on their way are of the old one. */
    newSize() {
      size++;
      fresh = [];
    },
    /** Measuring the GPU breakdown: the drawing size must hold still. */
    busy: () => breakdown !== null,
    /** Starts timing a part of the frame. */
    begin(name: string) {
      if (on) open.set(name, performance.now());
    },
    end(name: string) {
      if (!on) return;
      const t = open.get(name);
      if (t != null) sections.set(name, (sections.get(name) ?? 0) + performance.now() - t);
    },
    /** Round the drawing itself (GPU time): every pass of the frame is timed, the timestamps read here. */
    endDraw() {
      if (!timing) return;
      // Read them all every few frames: five, as the water's mirror and the
      // far shadows are drawn every fourth or second one, and a reading in
      // step with them would see them always or never. three's resolve gives the time of
      // the last frame read, not the sum of the frames since the last read:
      // that is one frame's time as it is (it used to be divided by the
      // frames, reading ~4× too low).
      unresolved++;
      if (resolving || unresolved < 5) return;
      resolving = true;
      unresolved = 0;
      const of = size;
      Promise.all([renderer.resolveTimestampsAsync("render"), renderer.resolveTimestampsAsync("compute")])
        .then(([r, c]) => {
          const ms = (r ?? 0) + (c ?? 0);
          gpuSum += ms;
          computeSum += c ?? 0;
          gpuCount++;
          if (of === size && fresh.length < 32) fresh.push(ms);
          if (breakdown) samples.push(ms);
        })
        // The renderer went away meanwhile (the page closed).
        .catch(() => {})
        .finally(() => (resolving = false));
    },
    /** Once a frame, after drawing. */
    frame() {
      if (!on) return;
      if (breakdown) advance();
      const now = performance.now();
      if (lastFrame && now - lastFrame < 250) {
        frameTime += now - lastFrame;
        frames++;
      }
      lastFrame = now;
      show();
    },
    /** Draws and triangles the renderer doesn't count (indirect draws). */
    setExtra(fn: () => { draws: number; tris: number }) {
      extra = fn;
    },
    /** The parts the GPU breakdown measures. */
    setParts(list: ProfiledPart[]) {
      parts = list;
    },
    /** The last half second's numbers (null until measured, or without ?depurar). */
    snapshot: () => last,
    /** The same reading for Gráficos, without querying the page for a <pre>. */
    performanceLabel: () => performanceLabel?.trimStart() ?? null,
    /** Shows or hides the panel (the graphics settings); false if it was never made. */
    setVisible(v: boolean) {
      if (!panel) return false;
      panel.style.display = v ? "" : "none";
      return true;
    },
    dispose() {
      window.removeEventListener("keydown", onKey);
      if (breakdown) restore(breakdown.hidden);
      panel?.remove();
    },
  };
}
