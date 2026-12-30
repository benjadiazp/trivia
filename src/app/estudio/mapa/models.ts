// The 3D models (src/data/models.json): people, soldiers, animals, houses,
// walls, gates, temples, boats... made from descriptions of the JW
// illustrations (see plans/estudio.md), each in three levels of detail.
//
// What the map knows of them: their list, sizes, levels and ranges. They are
// drawn by webgpu/models.ts: the copies nearest the camera get the full
// model, those a little further the lighter one, the far ones the lightest,
// then cards, then stand-in blocks. Caps keep the triangle count within
// what an M5 MacBook or M4 iPad draws smoothly.
import * as THREE from "three";
import modelData from "@/data/models.json";
import { KIND } from "./cities";
import { PROCEDURAL } from "./buildings";
import type { AnimData } from "./animation";
import { ALIASES } from "./aliases";

// Beyond the last level, houses are drawn as plain blocks with the facade
// shader: a whole city of them costs almost nothing.
export const STAND_IN: Record<string, { color: string; kind: number }> = {
  "house-israelite": { color: "#cdb48c", kind: KIND.house },
  "house-egypt": { color: "#d6c49b", kind: KIND.brick },
  "house-greco-roman": { color: "#ece6d8", kind: KIND.house },
  ...Object.fromEntries(
    Object.keys(PROCEDURAL)
      .filter((id) => id.startsWith("house-"))
      .map((id) => [
        id,
        id.startsWith("house-cla")
          ? { color: "#ece6d8", kind: KIND.house }
          : id.startsWith("house-egy")
            ? { color: "#e0d4b8", kind: KIND.brick }
            : id.startsWith("house-mes")
              ? { color: "#b58d5f", kind: KIND.brick }
              : id.startsWith("house-bas")
                ? { color: "#5a5550", kind: KIND.house }
                : id.startsWith("house-jud")
                  ? { color: "#e2d9c4", kind: KIND.house }
                  : { color: "#cdb48c", kind: KIND.house },
      ])
  ),
};
export const STAND_IN_RANGE = 1;
// Beyond the models' range, copies are cards (impostors.ts) up to this distance.
export const IMPOSTOR_RANGE = 4;

export type ModelId = keyof typeof modelData;
// The imported models, and those made in code (buildings.ts).
type ModelInfo = { kind: string; meters: number[]; tris: number[]; files: string[]; ktx2?: string[]; anim?: AnimData };
// Each model comes in two sets of files (scripts/import-models.mjs): its
// pictures as WebP, as they were made (the Mac and the iPads: no second lossy
// step, and the smaller download), or as KTX2 (Basis ETC1S, kept compressed
// on the GPU: a quarter of the memory, for the phones, whose tab reloaded
// when it ran short). `files` is this device's set.
const filesFor = (m: ModelInfo) => (BUDGET.tier === "low" && m.ktx2 ? m.ktx2 : m.files);
const imported = modelData as Record<string, ModelInfo>;
export const MODELS: Record<string, ModelInfo> = {
  ...Object.fromEntries(Object.entries(imported).map(([id, m]) => [id, { ...m, files: filesFor(m) }])),
  // People made from another's model (aliases.ts): its files, clips and size.
  ...Object.fromEntries(Object.entries(ALIASES).map(([id, a]) => [id, { ...imported[a.base], files: filesFor(imported[a.base]) }])),
  ...Object.fromEntries(Object.entries(PROCEDURAL).map(([id, p]) => [id, { kind: p.kind, meters: p.meters, tris: [0, 0, 0], files: [] }])),
};

/** One placed copy: world position (feet on the ground), facing, size. */
export type ModelInstance = {
  /** Copies unpacked from a town worker belong to one map. Two indices
   * keep the current slot readable while the next list is being staged. */
  slotA?: number;
  slotB?: number;
  model: string;
  position: THREE.Vector3;
  yaw: number;
  scale: number;
  /** Stretch along the model's own axes (a wall piece fitted to its stretch of wall). */
  stretch?: [number, number, number];
  /**
   * Its stretch is a house's own proportions (townStanding.ts houseShape), a
   * little off its model's: still drawn as a card from afar, the card
   * stretched with it. Without it a stretched copy gets no card.
   */
  varied?: boolean;
  visible?: boolean;
  /** Position in the story's party when a generic model plays a named role. */
  partyIndex?: number;
  /** Drawn, but its name tag would cover what is happening to it. */
  untagged?: boolean;
  /** It moves (people, animals, boats): its place is written again every frame. */
  dynamic?: boolean;
  /**
   * Its place is written on the GPU by a pass of webgpu/models.ts `driven`
   * (crowds stepped there, #13), not sent from here each frame. Also `dynamic`.
   * Its other fields are read when it is placed and not again (51,000 of
   * them at 30 E.C.): to change one in place, take it back first.
   */
  driven?: boolean;
  /**
   * Carried by a boat or cart: the movement is the vehicle's, so the gait
   * never counts it as walking (it stands in its idle loop instead).
   */
  ride?: boolean;
  /** Let down this far into the ground to sit on it (world units): its contact shadow stays on top. */
  sunk?: number;
  /** Leaning with the ground under it (a cart on a slope): forward and sideways, in radians. */
  tilt?: [number, number];
  /**
   * A clip of its model played once from `start` seconds on the story's clock
   * (animation.ts clipClock) and held at its last frame: a soldier's
   * `fall-back` or `fall-front`. Before then it walks or stands as usual. Set
   * it before the copies go to the layer, or call `touch()` after changing it
   * on a copy that doesn't move.
   * A clip that isn't `once` (a Mixamo person's talk, pray, dig…) loops
   * instead, from the start on the free clock (animation.ts animTime: a
   * worker at it all day), whatever the story's clock says; `once` here plays
   * it on the story's clock like a fall (one bow, held where it ends).
   */
  clip?: { name: string; start: number; once?: boolean };
  /**
   * A colour its albedo is multiplied by (a house's plaster and roof in its
   * land's palette: cityProfiles.ts houseTint), each packed by `packTint`;
   * 0: none. Set before the copies go to the layer.
   */
  tint?: [plaster: number, roof: number];
  /** A fishing boat's sail (webgpu/sway.ts setSail): 0 or none, rolled on its lowered yard; 1, set. A merchant ship's (fillSails) the other way: 0 or none, set; 1, its mainsail gathered up to the yard. */
  sail?: number;
};

/**
 * A multiplier (each channel 0-2, 1 = unchanged) packed into one float the
 * GPU reads with the copy's lean (webgpu/models.ts): 8 bits a channel, 128 =
 * 1, so a float holds it exactly (under 2^24). Never 0 (0 means no tint).
 */
export function packTint(r: number, g: number, b: number) {
  const c = (v: number) => Math.max(1, Math.min(255, Math.round(v * 128)));
  return c(r) + c(g) * 256 + c(b) * 65536;
}

import { METER } from "./units";
import { BUDGET } from "./memory";
export { METER };

// The distance (world units) up to which each level is used, and how many
// copies of one model may use it at once (the nearest first).
// Sized for an M5 MacBook and M4 iPads (Apple-silicon GPUs), not a TV.
export const LEVELS = [
  { until: 0.012, cap: 120 }, // under ~120 m: full detail (all models together)
  { until: 0.05, cap: 1500 }, // under ~500 m
  { until: 0.2, cap: 12000 }, // under ~2 km
];
// The date palms' own limits: Jericó's groves are thousands, and drew 5 to 7 M
// triangles alone. A palm's lighter levels keep its look at a smaller size than
// a house's or a person's.
export const PALM_LEVELS = [0.008, 0.018, LEVELS[2].until];
// The olives and the vines clothe whole hillsides, 0.9 M triangles each on
// Sicar's: their middle level ends nearer too. Only since their lightest one
// has its leaves back (scripts/models/fuller-leaves.mjs): it was thinner, and
// seen to change. Their cards begin where the rest's do.
export const LEAFY = new Set(["olive-tree", "grapevine"]);
export const LEAFY_LEVELS = [LEVELS[0].until, 0.022, LEVELS[2].until];
// Seen from low down (`low` to `high`: the sine of the camera's height over it)
// they are cards from here on: there the card is the model's own shape and
// colour, and a grove stands deep behind itself. From above, the card shows the
// trunk and a round crown that the model doesn't, so the model stays.
export const PALM_CARDS = { from: 0.045, low: 0.2, high: 0.4 };
// Detail follows how large a thing looks: the distances above are for a
// thing about 8 m across; a person gets full detail only much nearer, a
// temple from much further.
export const sizeFactor = (model: string) => Math.min(4, Math.max(0.25, Math.max(...MODELS[model].meters) / 8));

// Detail by how large a copy is on screen, in the pixels drawn: the
// distances above hold for the picture the levels were tuned on (745 px
// tall at 1×, a 45° view: ~900 px a radian). A larger picture (an iPad or
// the Mac at 2×) keeps detail further, up to 1.5× the distances; a smaller
// or lower-resolution one (dynamic resolution on a busy GPU) drops it sooner.
// The phones' budget never goes past the tuned distances.
const LOD_PIXELS = 745 / (2 * Math.tan((45 * Math.PI) / 360));
export function lodScale(renderer: { domElement: HTMLCanvasElement; getPixelRatio(): number }, fov: number) {
  const pixels = (renderer.domElement.clientHeight * renderer.getPixelRatio()) / (2 * Math.tan((fov * Math.PI) / 360));
  return Math.min(BUDGET.tier === "low" ? 1 : 1.5, Math.max(0.5, pixels / LOD_PIXELS));
}
/**
 * The triangles a frame may draw (the WebGPU models' copies): past it, the
 * levels are chosen as if the screen were smaller (webgpu/models.ts), so the
 * nearest keep their detail and the rest step down. Above what Jerusalén's
 * streets draw (~5.4 M) on the normal budget; the phones' a third of it.
 */
export const TRIANGLE_BUDGET = BUDGET.tier === "low" ? 2_000_000 : 7_000_000;
