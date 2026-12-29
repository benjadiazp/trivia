// The ground's painting off the main thread (terrainPaint.ts): the coarse
// maps' colours, kinds, normals and meshes at load (buildTerrain), and each
// streamed fine tile's (buildFineTile). Pure numbers and an OffscreenCanvas
// for the rivers' strokes; the pixels go back to the page, which puts them
// into its own canvases, so everything that reads those canvases is unchanged.
import { buildFineTile, buildTerrain, fineTileMesh, firstTileGrid, snapRivers, terrainMath, type Chunk, type ColorGrid, type FineHeights, type Rivers, type TerrainMeta } from "./terrain";

type Init = { kind: "init"; meta: TerrainMeta; wide: Int16Array; detail: Int16Array; colors: { wide?: ColorGrid; detail?: ColorGrid; fine?: ColorGrid } };
type Ask = Init | { kind: "ping" } | { kind: "terrain"; id: number } | { kind: "tile" | "mesh"; id: number; region: "fine" | "ultra"; key: string; heights: Int16Array };

const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };
let setup: Init | null = null;
let math: ReturnType<typeof terrainMath> | null = null;
let rivers: Rivers | null = null;

const pixels = (canvas: HTMLCanvasElement) => {
  const ctx = canvas.getContext("2d")!;
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
};
// A chunk's arrays, to transfer rather than copy.
const buffersOf = (chunks: Chunk[]) => chunks.flatMap((c) => c.levels.flatMap((l) => [l.positions.buffer, l.uvs.buffer, l.index.buffer]));
const sent = new Set<string>();
const gridFor = (region: Init["meta"]["regions"]["fine"], key: string, chunk: ReturnType<typeof fineTileMesh>["chunk"]) => {
  const first = firstTileGrid(region, key, chunk, sent);
  const buffers = chunk.levels.map((l) => l.positions.buffer);
  if (first) for (const l of first) buffers.push(l.uvs.buffer, l.index.buffer);
  return { first, buffers };
};
const heightBuffers = (h: FineHeights) => (h.drop ? [h.base.buffer, h.drop.buffer] : [h.base.buffer]);
// Each buffer once (a transfer list may not name one twice).
const once = (list: ArrayBufferLike[]) => [...new Set(list)] as Transferable[];

scope.onmessage = async (e) => {
  const ask = e.data;
  try {
    // The page asks whether it runs (a message posted at the start, unasked,
    // was never seen by the page in a bundled worker).
    if (ask.kind === "ping") {
      scope.postMessage({ ready: true });
      return;
    }
    if (ask.kind === "init") {
      sent.clear();
      setup = ask;
      math = terrainMath(ask.meta, ask.wide, ask.detail);
      rivers = snapRivers(math);
      return;
    }
    if (!setup || !math) throw new Error("terrain paint worker: not set up");
    if (ask.kind === "terrain") {
      const b = await buildTerrain(setup.meta, setup.wide, setup.detail, { wide: setup.colors.wide, detail: setup.colors.detail });
      const out = {
        id: ask.id,
        rivers: b.rivers,
        wide: { w: b.wideCanvas.width, h: b.wideCanvas.height, rgba: pixels(b.wideCanvas), kind: pixels(b.wideKind) },
        detail: { w: b.detailCanvas.width, h: b.detailCanvas.height, rgba: pixels(b.detailCanvas), kind: pixels(b.detailKind) },
        wideNormals: b.wideNormals,
        detailNormals: b.detailNormals,
        wideChunks: b.wideChunks,
        detailChunks: b.detailChunks,
      };
      const list: ArrayBufferLike[] = [out.wide.rgba.buffer, out.wide.kind.buffer, out.detail.rgba.buffer, out.detail.kind.buffer, ...buffersOf(b.wideChunks), ...buffersOf(b.detailChunks)];
      if (b.wideNormals) list.push(b.wideNormals.buffer);
      if (b.detailNormals) list.push(b.detailNormals.buffer);
      scope.postMessage(out, once(list));
      // Only the fine photo is needed from now on (the tiles).
      setup.colors = { fine: setup.colors.fine };
      return;
    }
    // A tile whose pictures were kept from before (tileCache.ts): its meshes and heights alone.
    if (ask.kind === "mesh") {
      const region = setup.meta.regions[ask.region];
      if (!region) throw new Error(`no ${ask.region} region`);
      const { chunk, heights } = fineTileMesh(math, region, ask.key, ask.heights);
      const { first, buffers } = gridFor(region, ask.key, chunk);
      scope.postMessage({ id: ask.id, chunk, heights, first }, once([...buffers, ...heightBuffers(heights)]));
      return;
    }
    if (ask.kind === "tile") {
      const region = setup.meta.regions[ask.region];
      if (!region) throw new Error(`no ${ask.region} region`);
      const t = buildFineTile(math, region, ask.key, ask.heights, rivers ?? [], setup.colors.fine);
      const { first, buffers } = gridFor(region, ask.key, t.chunk);
      const out = { id: ask.id, first, w: t.canvas.width, h: t.canvas.height, rgba: pixels(t.canvas), kind: pixels(t.kind), normals: t.normals, chunk: t.chunk, heights: t.heights };
      const list: ArrayBufferLike[] = [out.rgba.buffer, out.kind.buffer, ...buffers, ...heightBuffers(t.heights)];
      if (t.normals) list.push(t.normals.buffer);
      scope.postMessage(out, once(list));
    }
  } catch (err) {
    scope.postMessage({ id: "id" in ask ? ask.id : 0, error: String(err) });
  }
};
