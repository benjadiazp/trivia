// The ground's painting in a worker (terrainPaint.worker.ts): at load the
// coarse maps (1.5-4 s of the main thread on a phone before the first
// picture), and while streaming each fine tile (a story's or a flight's
// arrival painted 5-8 of them in one ~0.5 s frame on the Mac). The worker
// paints exactly what terrain.ts paints, with the same code; the page puts
// the pixels into its own canvases, so what reads them is unchanged.
//
// A worker that doesn't start (Turbopack's bundled workers have failed
// before: package 0 built terrain.ts's file worker from a Blob instead) or
// fails is let go after a short wait, and terrain.ts paints on the main
// thread as before.
import { buildFineTile, buildTerrain, fineTileMesh, snapRivers, terrainMath, tileChunk, type TileGrid, type ColorGrid, type FineHeights, type FineRegion, type TerrainMeta } from "./terrain";
import { bundledWorker } from "./bundledWorker";

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };
let worker: Worker | null = null;
let ready: Promise<boolean> | null = null;
let nextId = 0;
let stopPings: (() => void) | null = null;
// The worker has the heights, photos and rivers (buildTerrainOff).
let initialized = false;
const pending = new Map<number, Pending>();
/** For checking (scene.debug().paint): where the ground was painted, and how many tiles each way. */
export const paintStatus = { terrain: "main" as "main" | "worker", tilesWorker: 0, tilesMain: 0, meshesWorker: 0, error: "", events: [] as string[] };
const note = (what: string) => {
  if (paintStatus.events.length < 12) paintStatus.events.push(`${Math.round(performance.now())} ${what}`);
};

const fail = (why: string) => {
  stopPings?.();
  paintStatus.error ||= why;
  note(`fail ${why}`);
  initialized = false;
  worker?.terminate();
  worker = null;
  for (const p of pending.values()) p.reject(new Error(why));
  pending.clear();
};

const ask = <T>(message: Record<string, unknown>, transfer: Transferable[] = []) =>
  new Promise<T>((resolve, reject) => {
    if (!worker) return reject(new Error("no worker"));
    const id = ++nextId;
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    worker.postMessage({ ...message, id }, transfer);
  });

/**
 * Starts the worker (once), as early as the scene starts, so its script
 * loads while the height files download. Resolves whether it runs.
 */
export const startTerrainPaint = () => {
  if (ready) return ready;
  ready = new Promise<boolean>((resolve) => {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return resolve(false);
    let w: Worker;
    try {
      // From a Blob (bundledWorker.ts): the bundler's own entry ran
      // masonry's worker in its place, which never answered.
      w = bundledWorker(() => new Worker(new URL("./terrainPaint.worker.ts", import.meta.url), { type: "module" }));
    } catch (e) {
      paintStatus.error = String(e);
      return resolve(false);
    }
    worker = w;
    note("created");
    // Answered once the worker runs (terrainPaint.worker.ts); asked again
    // until it answers, in case a message sent before its script ran is lost.
    let pings = 0;
    const ping = () => {
      pings++;
      w.postMessage({ kind: "ping" });
    };
    ping();
    const again = setInterval(ping, 250);
    const timer = setTimeout(() => {
      if (worker !== w) return;
      fail(`terrain paint worker never started (${pings} pings)`);
      resolve(false);
    }, 8000);
    // A quick exit can happen before the worker's first answer. An old
    // timeout must never terminate a new map's worker on the next visit.
    stopPings = () => {
      clearInterval(again);
      clearTimeout(timer);
      stopPings = null;
    };
    w.onmessageerror = () => note("messageerror");
    w.onerror = (e) => {
      if (worker !== w) {
        // A terminated worker can still report that its imports were cancelled.
        e.preventDefault();
        return;
      }
      note(`error ${e.message}`);
      fail(`terrain paint worker: ${e.message || "error"}`);
      resolve(false);
    };
    w.onmessage = (e) => {
      if (worker !== w) return;
      const m = e.data;
      if (m.ready) {
        if (!pings) return;
        note(`ready after ${pings} pings`);
        pings = 0;
        stopPings?.();
        resolve(true);
        return;
      }
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (!p) return;
      if (m.error) p.reject(new Error(m.error));
      else p.resolve(m);
    };
  });
  return ready;
};

/** A canvas holding the worker's pixels, as paint() would have left it. */
const canvasOf = (w: number, h: number, rgba: Uint8ClampedArray) => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  return canvas;
};

type Painted = { w: number; h: number; rgba: Uint8ClampedArray; kind: Uint8ClampedArray };
type TerrainAnswer = {
  rivers: ReturnType<typeof snapRivers>;
  wide: Painted;
  detail: Painted;
  wideNormals?: Uint8Array;
  detailNormals?: Uint8Array;
  wideChunks: Awaited<ReturnType<typeof buildTerrain>>["wideChunks"];
  detailChunks: Awaited<ReturnType<typeof buildTerrain>>["detailChunks"];
};

/** buildTerrain, in the worker where it runs (the same result); `fine`: the fine photo, for the tiles later. */
export async function buildTerrainOff(meta: TerrainMeta, wideHeights: Int16Array, detailHeights: Int16Array, colors: { wide?: ColorGrid; detail?: ColorGrid; fine?: ColorGrid } = {}) {
  // The worker is set up with the coarse heights and photos (copies: the
  // page keeps its own) as soon as it runs, for the tiles if not for this.
  const opening = startTerrainPaint();
  void opening.then((on) => {
    if (on && opening === ready && worker) {
      worker.postMessage({ kind: "init", meta, wide: wideHeights, detail: detailHeights, colors });
      initialized = true;
    }
  });
  // Not waited for long: a worker not running a moment after the data is
  // here would only delay the first picture; the page paints then.
  const running = await Promise.race([opening, new Promise<boolean>((r) => setTimeout(() => r(false), 250))]);
  if (opening !== ready) throw new Error("terrain paint stopped");
  if (running && worker) {
    try {
      const got = await ask<TerrainAnswer>({ kind: "terrain" });
      const m = terrainMath(meta, wideHeights, detailHeights);
      paintStatus.terrain = "worker";
      return {
        m,
        rivers: got.rivers,
        wideCanvas: canvasOf(got.wide.w, got.wide.h, got.wide.rgba),
        detailCanvas: canvasOf(got.detail.w, got.detail.h, got.detail.rgba),
        wideKind: canvasOf(got.wide.w, got.wide.h, got.wide.kind),
        detailKind: canvasOf(got.detail.w, got.detail.h, got.detail.kind),
        wideNormals: got.wideNormals,
        detailNormals: got.detailNormals,
        wideChunks: got.wideChunks,
        detailChunks: got.detailChunks,
      };
    } catch (e) {
      fail(String(e));
    }
  }
  return buildTerrain(meta, wideHeights, detailHeights, { wide: colors.wide, detail: colors.detail });
}

type TileAnswer = { first?: TileGrid; w: number; h: number; rgba: Uint8ClampedArray; kind: Uint8ClampedArray; normals?: Uint8Array; chunk: ReturnType<typeof buildFineTile>["chunk"]; heights: FineHeights };

/**
 * Pixels with the south row first (a data texture's first row is its
 * bottom, as the tile's UVs read it).
 */
const rowsUp = (src: Uint8ClampedArray, w: number, h: number) => {
  const out = new Uint8Array(w * h * 4);
  for (let r = 0; r < h; r++) out.set(src.subarray(r * w * 4, (r + 1) * w * 4), (h - 1 - r) * w * 4);
  return out;
};
const pixelsOf = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;

/**
 * buildFineTile, in the worker where it runs. `which`: the region's name in
 * terrain.json (the worker has the regions); `heights` is sent (transferred
 * from a copy, the caller keeps its own). The colours and kinds come back as
 * a data texture's rows (rowsUp). The worker's pixels go there straight: they
 * used to be put into a canvas and read back out of it (getImageData), which
 * waits for the GPU when the browser keeps the canvas there, a stall that
 * landed in the frame a tile arrived in (hitch «lago»: frames of 50-120 ms
 * in this handler). Every alpha is 255, so the bytes are the same as the
 * canvas gave.
 */
export async function buildFineTileOff(m: ReturnType<typeof terrainMath>, which: "fine" | "ultra", region: FineRegion, key: string, heights: Int16Array, rivers: ReturnType<typeof snapRivers>, colors?: ColorGrid) {
  if (worker && initialized) {
    try {
      const copy = heights.slice();
      const got = await ask<TileAnswer>({ kind: "tile", region: which, key, heights: copy }, [copy.buffer]);
      paintStatus.tilesWorker++;
      return { width: got.w, height: got.h, color: rowsUp(got.rgba, got.w, got.h), kind: rowsUp(got.kind, got.w, got.h), normals: got.normals, chunk: tileChunk(m, region, key, got.chunk, got.first), ground: got.heights };
    } catch (e) {
      fail(String(e));
    }
  }
  paintStatus.tilesMain++;
  const t = buildFineTile(m, region, key, heights, rivers, colors);
  const { width: w, height: h } = t.canvas;
  return { width: w, height: h, color: rowsUp(pixelsOf(t.canvas), w, h), kind: rowsUp(pixelsOf(t.kind), w, h), normals: t.normals, chunk: tileChunk(m, region, key, t.chunk), ground: t.heights };
}

/** A tile's meshes and heights alone (its pictures kept from before), in the worker where it runs. */
export async function fineTileMeshOff(m: ReturnType<typeof terrainMath>, which: "fine" | "ultra", region: FineRegion, key: string, heights: Int16Array) {
  if (worker && initialized) {
    try {
      const copy = heights.slice();
      const got = await ask<Pick<TileAnswer, "chunk" | "heights" | "first">>({ kind: "mesh", region: which, key, heights: copy }, [copy.buffer]);
      paintStatus.meshesWorker++;
      return { chunk: tileChunk(m, region, key, got.chunk, got.first), ground: got.heights };
    } catch (e) {
      fail(String(e));
    }
  }
  const result = fineTileMesh(m, region, key, heights);
  return { chunk: tileChunk(m, region, key, result.chunk), ground: result.heights };
}

export const disposeTerrainPaint = () => {
  note("disposed");
  stopPings?.();
  initialized = false;
  worker?.terminate();
  worker = null;
  ready = null;
  pending.clear();
};
