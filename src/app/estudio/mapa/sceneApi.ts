// Shared by the UI and the scene. The page can handle startup failures
// without loading any renderer code.
import type { Graphics } from "./graphics";
import type { Inspect } from "./inspect";
import type { StoryStep } from "./story";

export type MarkerState = "active" | "past" | "idle" | "selected" | "hidden";

export type MapRoute = {
  id: string;
  color: string;
  points: string[];
  visibleSegments: number;
  emphasis: boolean;
  name?: string;
  recent?: number;
};

export type MapScene = {
  setMarkers: (states: Map<string, MarkerState>) => void;
  /** Shows the names of seas, rivers and lands that existed in this year. */
  setYear: (year: number) => void;
  /** Today's countries, cities and landmarks instead of the Bible's. */
  setToday: (on: boolean) => void;
  /** The hour of the day (0–24), and whether it moves on by itself. */
  setTime: (hour: number, flowing: boolean) => void;
  /** Hears the hour as it moves on. */
  onHour: (fn: (hour: number) => void) => void;
  /** Lowers the sounds of the land while the narrator speaks. */
  duck: (on: boolean) => void;
  setRoutes: (routes: MapRoute[]) => void;
  /** Hears a tap on a journey's name, on its line. */
  onRoute: (fn: (id: string) => void) => void;
  /** [people hook] The people and animals of the towns, roads, camps and fields: off hides them (a story's own stay). */
  setPeople: (on: boolean) => void;
  /** shiftX, shiftY: move the places right (up) on screen by this share of its width (height),
   *  to clear a card on the left. */
  flyTo: (placeIds: string[], options?: { distance?: number; shiftX?: number; shiftY?: number; search?: boolean }) => void;
  zoomBy: (factor: number) => void;
  /** Plays a step of a story on the map; resolves when its scene ends. */
  playStory: (step: StoryStep, options?: { shiftX?: number; shiftY?: number }) => Promise<void>;
  preparingStory: () => Promise<boolean> | null;
  /** Shows a story step at time t (seconds), still. */
  seekStory: (step: StoryStep, t: number) => void;
  stopStory: () => void;
  /** While a step plays: the next step's ground tiles and characters' models fetched ahead, into the HTTP cache (#27). */
  prefetchStory: (step: StoryStep) => void;
  /** The creative days: the world changes from one stage to another (creation.ts); resolves when done. */
  playCreation: (from: number, to: number) => Promise<void>;
  /**
   * Moves the view (or where it is flying to) if a card would lie over what it
   * tells of: a place, or null for what was picked on the map. `card`: its box
   * in the map's pixels.
   */
  keepClear: (placeId: string | null, card: { left: number; top: number; right: number; bottom: number }) => void;
  /** Frames a point (a creative day's view); `distance` in world units, `shiftX` as in flyTo. */
  frameAt: (lat: number, lon: number, distance: number, shiftX?: number, pitch?: number) => void;
  /** Turns the moving water, clouds, grass and birds on or off. */
  setLife: (on: boolean) => void;
  /** Walks through the town at eye height, or back to the map view; `at`: start there instead of under the view's middle. */
  walk: (on: boolean, at?: { lat: number; lon: number }) => void;
  /** The ground under a point of the screen (the context menu's «Caminar aquí»); null over the sky. */
  groundPoint: (clientX: number, clientY: number) => { lat: number; lon: number } | null;
  /** Called when walking starts or stops (Escape stops it too). */
  onWalk: (fn: (on: boolean) => void) => void;
  onUpdatingTowns: (fn: (waiting: boolean) => void) => void;
  reset: () => void;
  onPick: (fn: (placeId: string) => void) => void;
  dispose: () => void;
  /** The profiler's current summary for the graphics panel. */
  performanceLabel: () => string | null;
  /** For ?depurar: the camera, controls and layers. */
  debug: () => Record<string, unknown>;
  /** Resolves once the map is first drawn (its pipelines are made before that: «Preparando»). */
  pictured: Promise<void>;
  /** "Cine": while shots direct the camera, the place names and journey lines step aside. */
  setCine: (on: boolean) => void;
  /** Hears when a story's shots start and stop directing the camera. */
  onCinema: (fn: (directing: boolean) => void) => void;
  /** Gives the camera back from the shots, to the view the user had. */
  releaseCamera: () => void;
  /**
   * The graphics settings (graphics.ts) as this scene was built: the
   * renderer it runs on, the shadow quality asked for (none, on a device short of textures),
   * whether the AO pass and the profiler exist. A setting past these needs
   * a reload; the rest is applied live by `setGraphics`.
   */
  graphicsBuilt: {
    shadows: number;
    ao: boolean;
    stats: boolean;
    gi?: boolean;
    probes?: boolean;
    reflections?: boolean;
  };
  setGraphics: (g: Graphics) => void;
  /** Name tags, highlight and the "¿Qué es esto?" helper (inspect.ts). */
  inspect: Pick<Inspect, "setHelper" | "setHidden" | "onSelect" | "onLegend" | "clear" | "setPeople" | "select" | "peekAt" | "tapAt">;
  /** "Territorios": the year's territories stronger, lit under the pointer, a tap opens their card (territories.ts). */
  setTerritories: (on: boolean) => void;
};

/** The map can't be drawn here (BibleMap.tsx says so): no WebGPU or no adapter, or the GPU never answered. */
export class MapUnsupported extends Error {
  readonly reason: "webgpu" | "timeout";

  constructor(reason: "webgpu" | "timeout") {
    super(`the map needs WebGPU (${reason})`);
    this.name = "MapUnsupported";
    this.reason = reason;
  }
}
