// The material of the walls made by cityWalls.ts, apart from their geometry
// so another renderer (WebGPU, TSL) can swap it: masonry (masonry.ts), with
// every fallen stretch brought down to its stub. The geometry carries, per
// vertex, `aDelay` (seconds after the fall when its stretch gives way; 1e6:
// never) and `aStub` (the height, in the mesh's metres, it falls to); the
// material, one uniform, `uWallSince` (seconds since the town's walls gave
// way; below 0, standing). A vertex goes down when uWallSince ≥ aDelay + 0.05.
// In TSL: masonryNodeMaterial(1) (webgpu/materials.ts) with a positionNode
// that takes min(position.y, aStub) under the same test, and a uniform node
// per falling town.
import { createMasonryMaterial } from "./masonry";

export function createWallMaterial() {
  const since = { value: -1 };
  const material = createMasonryMaterial(
    1,
    {},
    {
      key: "citywall",
      head: "attribute float aDelay;\nattribute float aStub;\nuniform float uWallSince;",
      body: "if (uWallSince >= aDelay + 0.05) transformed.y = min(transformed.y, aStub);",
      uniforms: { uWallSince: since },
    }
  );
  return { material, since };
}
