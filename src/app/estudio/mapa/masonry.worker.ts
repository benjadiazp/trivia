// Draws masonry's PBR atlas (masonryTextures.ts) off the main thread: about
// half a second of number crunching that would otherwise stall the map as
// it opens.
import { buildMasonryAtlas } from "./masonryTextures";

const scope = self as unknown as { onmessage: () => void; postMessage(m: unknown, transfer: Transferable[]): void };
scope.onmessage = () => {
  const r = buildMasonryAtlas();
  scope.postMessage(r, [r.a.buffer, r.b.buffer]);
};
