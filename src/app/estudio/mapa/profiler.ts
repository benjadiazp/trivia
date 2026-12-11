// A profiler for ?depurar: a small panel over the map with the frame time,
// frames a second, the drawing size, draw calls and triangles, the GPU's own
// time for each frame (where the browser can measure it: Chrome's timer
// queries; Safari has none), and how long each part of the frame takes on
// the CPU (towns, models, travellers, particles...). Averaged over half a
// second so the numbers can be read. Off, it costs nothing: every call
// returns at once. On the WebGPU path (?webgpu) the GPU time comes from
// three's timestamp queries (render and compute passes).
import type * as THREE from "three";

/** A part of the scene whose GPU cost the breakdown measures (press G with ?depurar). */
export type ProfiledPart = { name: string; objects: () => THREE.Object3D[] };

type Timer = { query: WebGLQuery; started: number };

/** What the WebGPU renderer offers the profiler (three/webgpu's WebGPURenderer). */
type GpuTimed = {
  isWebGPURenderer: true;
  resolveTimestampsAsync: (type: "render" | "compute") => Promise<number | undefined>;
  info: { render: { drawCalls: number; triangles: number } };
};

export function createProfiler(renderer: THREE.WebGLRenderer, container: HTMLElement, on: boolean, requestRender: () => void = () => {}) {
  const webgpu = (renderer as unknown as Partial<GpuTimed>).isWebGPURenderer ? (renderer as unknown as GpuTimed) : null;
  // Draws the renderer doesn't count (the WebGPU path's indirect draws).
  let extra: () => { draws: number; tris: number } = () => ({ draws: 0, tris: 0 });
  let computeSum = 0;
  const sections = new Map<string, number>();
  const open = new Map<string, number>();
  let frames = 0;
  let frameTime = 0;
  let lastFrame = 0;
  let gpuSum = 0;
  let gpuCount = 0;
  // A running mean of the GPU's time, for the dynamic resolution.
  let gpuMean: number | null = null;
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
    if ((e.key === "g" || e.key === "G") && !breakdown && ext && parts.length && !(e.target instanceof HTMLInputElement)) {
      samples.length = 0;
      breakdown = { step: 0, frames: 0, base: 0, hidden: [], result: [] };
      requestRender();
    }
  };
  if (on) window.addEventListener("keydown", onKey);
  let panel: HTMLPreElement | null = null;
  // The last half second's numbers, for the benchmarks (scripts/bench-map.mjs).
  let last: { fps: number; frameMs: number; gpuMs: number | null; computeMs: number | null; draws: number; tris: number; width: number; height: number; parts: Record<string, number> } | null = null;

  // GPU time: a timer query round each frame's drawing, read back a few
  // frames later when the GPU has finished.
  const gl = webgpu ? null : (renderer.getContext() as WebGL2RenderingContext);
  const ext = on && gl ? (gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null) : on && webgpu ? ({} as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }) : null;
  // WebGPU: the queries of the frames since the last read, read together.
  let resolving = false;
  let unresolved = 0;
  const pending: Timer[] = [];
  let current: Timer | null = null;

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
    const info = webgpu ? { calls: webgpu.info.render.drawCalls, triangles: webgpu.info.render.triangles } : renderer.info.render;
    const more = extra();
    const ms = frameTime / frames;
    last = {
      fps: 1000 / ms,
      frameMs: ms,
      gpuMs: gpuCount ? gpuSum / gpuCount : null,
      computeMs: webgpu && gpuCount ? computeSum / gpuCount : null,
      draws: info.calls + more.draws,
      tris: info.triangles + more.tris,
      width: renderer.domElement.width,
      height: renderer.domElement.height,
      parts: Object.fromEntries([...sections.entries()].map(([k, v]) => [k, v / frames])),
    };
    const lines = [
      `${(1000 / ms).toFixed(0).padStart(4)} fps  ${ms.toFixed(1).padStart(5)} ms/frame`,
      `gpu   ${ext ? (gpuCount ? (gpuSum / gpuCount).toFixed(1) + " ms" + (webgpu ? ` (compute ${(computeSum / gpuCount).toFixed(2)})` : "") : "…") : "n/a (no timer queries)"}`,
      `size  ${renderer.domElement.width}×${renderer.domElement.height} @${renderer.getPixelRatio()}x`,
      `draws ${info.calls + more.draws}  tris ${((info.triangles + more.tris) / 1000).toFixed(0)}k${webgpu ? "  (webgpu)" : ""}`,
      `cpu per frame:`,
      ...[...sections.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${k.padEnd(12)}${(v / frames).toFixed(2).padStart(6)} ms`),
      ...(breakdown
        ? [`gpu by part: measuring ${Math.floor(breakdown.step / 2) + 1}/${parts.length}…`]
        : lastBreakdown.length
          ? [`gpu by part (G again):`, ...lastBreakdown.map(([k, v]) => `  ${k.padEnd(12)}${v.toFixed(2).padStart(6)} ms`)]
          : ext && parts.length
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
    /** The GPU's recent time per frame in ms, where it can be measured (with ?depurar, in Chrome). */
    gpuTime: () => gpuMean,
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
    /** Round the drawing itself (GPU time). */
    beginDraw() {
      if (!ext || current || !gl) return;
      const query = gl.createQuery();
      if (!query) return;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      current = { query, started: performance.now() };
    },
    endDraw() {
      if (webgpu && ext) {
        // Every pass of the frame is timed; read them all every few frames.
        // three's resolve gives the time of the last frame read, not the sum
        // of the frames since the last read: that is one frame's time as it
        // is (it used to be divided by the frames, reading ~4× too low).
        unresolved++;
        if (resolving || unresolved < 4) return;
        resolving = true;
        unresolved = 0;
        Promise.all([webgpu.resolveTimestampsAsync("render"), webgpu.resolveTimestampsAsync("compute")])
          .then(([r, c]) => {
            const ms = (r ?? 0) + (c ?? 0);
            gpuSum += ms;
            computeSum += c ?? 0;
            gpuCount++;
            gpuMean = gpuMean === null ? ms : gpuMean * 0.8 + ms * 0.2;
            if (breakdown) samples.push(ms);
          })
          // The renderer went away meanwhile (the page closed).
          .catch(() => {})
          .finally(() => (resolving = false));
        return;
      }
      if (!ext || !current || !gl) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(current);
      current = null;
      // Read the ones the GPU has finished.
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      while (pending.length && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const q = pending.shift()!;
        if (!disjoint) {
          const ms = gl.getQueryParameter(q.query, gl.QUERY_RESULT) / 1e6;
          gpuSum += ms;
          gpuCount++;
          gpuMean = gpuMean === null ? ms : gpuMean * 0.95 + ms * 0.05;
          if (breakdown) samples.push(ms);
        }
        gl.deleteQuery(q.query);
      }
      if (pending.length > 8) gl.deleteQuery(pending.shift()!.query);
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
      if (gl) for (const q of pending) gl.deleteQuery(q.query);
    },
  };
}
