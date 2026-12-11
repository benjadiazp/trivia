// The ground's files read off the main thread (plans/performance-assessment.md,
// package 0). Drawing a photo of up to ~25 megapixels into a canvas and
// reading it back with getImageData took the main thread 80–600 ms each as
// the map opened, and so did undoing the height files' row differences
// (the coarse maps are millions of samples). A worker does both: the photo
// decoded with createImageBitmap and read from an OffscreenCanvas (Safari
// 17+, Chrome), the heights unzipped and summed; the result is handed over
// without copying it.
import { undelta } from "./terrainUnpack";

type Ask = { id: number; kind: "photo"; url: string } | { id: number; kind: "heights"; url: string; width: number };
type Answer = { ready: true } | { id: number; width: number; height: number; rgba: Uint8ClampedArray } | { id: number; heights: Int16Array } | { id: number; error: string };

const scope = self as unknown as { onmessage: (e: MessageEvent<Ask>) => void; postMessage(m: Answer, transfer?: Transferable[]): void };
scope.onmessage = async (e) => {
  const ask = e.data;
  try {
    const response = await fetch(ask.url);
    if (!response.ok) throw new Error(`${ask.url}: ${response.status}`);
    if (ask.kind === "heights") {
      const stream = response.body!.pipeThrough(new DecompressionStream("gzip"));
      const heights = undelta(new Int16Array(await new Response(stream).arrayBuffer()), ask.width);
      scope.postMessage({ id: ask.id, heights }, [heights.buffer]);
      return;
    }
    const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    image.close();
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    scope.postMessage({ id: ask.id, width: canvas.width, height: canvas.height, rgba }, [rgba.buffer]);
  } catch (err) {
    scope.postMessage({ id: ask.id, error: String(err) });
  }
};
// Ready: messages posted before this module ran would be lost (the bundler's
// worker loads its chunks first), so the page waits for this.
scope.postMessage({ ready: true });
