// What the Flood's story (flood.ts) tells the rest of the map while it plays:
// read by scene.ts and webgpu/water.ts, written only by flood.ts. All at rest
// (`null`, false) outside it, and then the map is as it always was.
import type * as THREE from "three";

export const flood = {
  /** World height of the Flood's sheet of water; null: there is none. */
  level: null as number | null,
  /** Nobody but the story's own: no towns, travellers, boats, camps or fields' workers in the land. */
  alone: false,
  /** No plants either: they would be under the water. */
  bare: false,
  /** The land itself isn't drawn: the water covers all of it, and it only cost time. */
  over: false,
  /** The ground the story stands on where the map has none fit for it (floodRange.ts): world heights, or null. */
  ground: null as ((x: number, z: number) => number) | null,
  /** Lays the sheet under the camera, once the waves of the frame are worked out. */
  frame: null as ((camera: THREE.PerspectiveCamera) => void) | null,
};

/** The Flood is over, or its story was left: the map's own water, towns and plants again. */
export function endFlood() {
  flood.level = null;
  flood.ground = null;
  flood.alone = flood.bare = flood.over = false;
}
