// The map services used by the town layers. A worker only receives data
// needed to reproduce its BuildContext, never scene or rendering objects.
import type * as THREE from "three";
import type { FrameWork } from "./frameWork";
import type { ModelInstance } from "./models";
import type { Pad } from "./pads";
import type { FineGround, TerrainMeta } from "./terrain";
import type { BuildContext, Built, TownPlace } from "./townData";
import type { GpuCrowds } from "./webgpu/crowd";

export type TownBounds = { minX: number; maxX: number; minZ: number; maxZ: number };
type GroundTiles = { ultra: Map<string, FineGround>; fine: Map<string, FineGround> };

export type TownSiteContext = Omit<BuildContext, "crowdCap"> & {
  /** The pads of the towns built now (as setPads gave them back); others' are let go. */
  keepPads: (pads: Map<string, Pad[]>) => void;
  /** Pads as setPads would keep them (full relief, `limit` from metres), without levelling anything. */
  padsKept: (pads: Pad[]) => Pad[];
  /**
   * The ground as drawn, for the towns' worker to copy (townGround.ts): the
   * coarse maps, the loaded tiles (their heights before pads) and the relief
   * now. Without it the towns are built on this thread.
   */
  ground?: () => GroundTiles & {
    meta: TerrainMeta;
    wide: Int16Array;
    detail: Int16Array;
    relief: number;
    /** Ready to replace coarser terrain but still waiting to be drawn. */
    ahead: GroundTiles;
  };
  /** The relief near the ground (scene.ts), that every town is built for whatever it is now. */
  nearRelief: number;
};

export type TownContext = TownSiteContext & {
  scene: THREE.Scene;
  /** The ground as drawn (full relief) as it will be once these pads are the ones standing. */
  groundWith: (pads: Pad[]) => (x: number, z: number) => number;
  /** Every other place on the map, to be given a town of its own. */
  places: TownPlace[];
  /** The node materials (webgpu/materials.ts) for the walls, the great buildings and the streets. */
  gpu: {
    wall: () => { material: THREE.Material; since: { value: number }; near: { value: THREE.Vector3 } };
    monument: () => THREE.Material;
  };
  /** With the shadow maps off: hears what of the great buildings hides the sun (webgpu/sunShade.ts), and how the towns are stretched. */
  sunShade?: { set: (groups: import("./sunCasters").SunGroup[]) => void; stretch: (k: number) => void };
  /** Shadow maps are drawn: the towns cast and receive. */
  shadows?: boolean;
  /** The frame budget the towns are built on (frameWork.ts); without it, at once. */
  work?: FrameWork;
  /** Whether finer ground is still on its way over a box in world x, z (sceneGround.ts). */
  groundComing?: (box: TownBounds) => boolean;
  /** Asks for the files of models about to come (webgpu/models.ts bring); the function returned says when they can be drawn. */
  bring?: (copies: Iterable<Pick<ModelInstance, "model" | "position" | "scale">>) => () => boolean;
  /**
   * Lays the fields of towns about to take earlier ones' place, out of sight
   * (scene.ts); the function returned says whether they are in. `showFields`
   * brings them, in the step that shows those towns.
   */
  fieldsAhead?: (next: Built[]) => () => boolean;
  showFields?: (shown: Built[]) => void;
  /**
   * [crowds hook, #13] The crowds stepped on the GPU (webgpu/crowd.ts);
   * without it (`?gente=cpu`) here, as before. Needs `ground` too.
   */
  crowds?: GpuCrowds;
};

/** The towns' copies, the relief they stand on, and what to call once they are on screen. */
export type OnModels = (models: ModelInstance[], relief: number, shown: () => void) => void;
