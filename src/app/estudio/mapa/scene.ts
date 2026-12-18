// The 3D scene of the Bible map: terrain from real elevation data, water,
// rivers, place markers and journey routes. Plain three.js, driven by the
// React page through a small API. Renders only when something changes.
//
// The look comes from a texture painted at the data's full resolution
// (colors, relief shading, coasts, lakes and rivers), draped over a lighter
// mesh: sharp coastlines and hills without more triangles for tablets.
import * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import { MapControls } from "three/addons/controls/MapControls.js";
import { LabelAnchor, createLabelLayer, createScreenGrid, fillText, roundRect, shadowsOf, textWidth, type Sprite, type SpriteSpec } from "./labels";
import type { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { existsAt, features, type Place } from "./atlas.mjs";
import styles from "./map.module.css";
import modern from "@/data/modern.json";
import { blowClouds, cloudUniforms, createBirds, createCloudLayer, createClouds, GROUND_TILE, kindTexture, lifeTime, normalTexture, pictureTexture, storyUniforms } from "./life";
import { cloudClimate, createSky } from "./sky";
import { createWeatherScene } from "./weatherView";
import { currentWeather, setWeatherYear } from "./weather";
import { createGrass } from "./grass";
import { createDebris } from "./debris";
import { createGroundCover } from "./groundCover";
import { groundDetailUniforms } from "./groundDetail";
import { createVfx } from "./vfx";
import { createTravel } from "./travel";
import { createProfiler } from "./profiler";
import { createWalk } from "./walk";
import { charactersOf, createStory, type StoryStep } from "./story";
import { createCities, sizeOf, styleOf, setGpuBlocks } from "./cities";
import { createContactShadows } from "./contactShadows";
import { currentGraphics, type Graphics } from "./graphics";
import { METER, MODELS } from "./models";
import { createTowns } from "./towns";
import { createBabylonRiver } from "./babylon";
import { createInspect, type Inspect } from "./inspect";
import { createCamp } from "./camp";
import { createVegetation } from "./vegetation";
import { createEcology } from "./ecology";
import { CROP, createFarmland, cropLook, fieldUniforms } from "./farmland";
import { LAKES, LAKE_RAISE, rideHeight, type WaterContext } from "./water"; // LAKES: [gi hook, row 48] // LAKE_RAISE, rideHeight: [boats ride hook, row 32]
import { createFlora } from "./flora";
import { createRoads, type PaintTown } from "./roads";
import { createTerrainBatch, terrainBatchDefault, type TerrainBatch, type TerrainPiece } from "./terrainBatch";
import { readTile, tileKey, writeTile, type PaintedTile } from "./tileCache";
import { TERRITORIES, TERRITORY_LABELS, createTerritories, shownAt } from "./territories";
import { createAmbience, levelsFor } from "./ambience";
import { createScore } from "./score";
import { RIFT, inRift as inRiftAt } from "./terrain";
import { createCountryside, isLiving } from "./countryside"; // [countryside hook, row 29; people hook]
import { createWakes } from "./wakes"; // [wakes hook, row 32]
import { SKY, FINE_STEPS, fineGround, fineTileMesh, fineTile, loadColors, fetchHeights as fetchHeightsOff, type Chunk, type FineGround, type FineRegion, type TerrainMeta } from "./terrain";
import { padTile, type Pad } from "./pads";
import { createCinema } from "./cinema";
import { masonryStatus, onMasonryMaps } from "./masonry";
import { buildFineTileOff, buildTerrainOff, disposeTerrainPaint, paintStatus, startTerrainPaint } from "./terrainPaint";
import { BUDGET } from "./memory";
import { createFrameWork, type WorkHandle } from "./frameWork";
import { groundPatchSteps } from "./crowdGround";
import { TERRAIN_JSON, preloaded } from "./preload";
import type { Creation } from "./creation";
import { creationStage } from "../years.mjs";

// Before the Flood the creation module may be needed (the creative days,
// Edén's garden): it loads then, and only then.
const CREATION_UNTIL = -2370;

export type MarkerState = "active" | "past" | "idle" | "selected" | "hidden";

const toRad = (d: number) => (d * Math.PI) / 180;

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
  setRoutes: (routes: { id: string; color: string; points: string[]; visibleSegments: number; emphasis: boolean }[]) => void;
  /** [people hook] The people and animals of the towns, roads, camps and fields: off hides them (a story's own stay). */
  setPeople: (on: boolean) => void;
  /** shiftX: move the places right on screen by this share of its width,
   *  to clear a card on the left. */
  flyTo: (placeIds: string[], options?: { distance?: number; shiftX?: number }) => void;
  zoomBy: (factor: number) => void;
  /** Plays a step of a story on the map; resolves when its scene ends. */
  playStory: (step: StoryStep, options?: { shiftX?: number }) => Promise<void>;
  /** Shows a story step at time t (seconds), still. */
  seekStory: (step: StoryStep, t: number) => void;
  stopStory: () => void;
  /** While a step plays: the next step's ground tiles and characters' models fetched ahead, into the HTTP cache (#27). */
  prefetchStory: (step: StoryStep) => void;
  /** The creative days: the world changes from one stage to another (creation.ts); resolves when done. */
  playCreation: (from: number, to: number) => Promise<void>;
  /** Frames a point (a creative day's view); `distance` in world units, `shiftX` as in flyTo. */
  frameAt: (lat: number, lon: number, distance: number, shiftX?: number) => void;
  /** Turns the moving water, clouds, grass and birds on or off. */
  setLife: (on: boolean) => void;
  /** Walks through the town at eye height, or back to the map view; `at`: start there instead of under the view's middle. */
  walk: (on: boolean, at?: { lat: number; lon: number }) => void;
  /** The ground under a point of the screen (the context menu's «Caminar aquí»); null over the sky. */
  groundPoint: (clientX: number, clientY: number) => { lat: number; lon: number } | null;
  /** Called when walking starts or stops (Escape stops it too). */
  onWalk: (fn: (on: boolean) => void) => void;
  reset: () => void;
  onPick: (fn: (placeId: string) => void) => void;
  dispose: () => void;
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
   * renderer it runs on, the shadow quality its materials were made with,
   * whether the AO pass and the profiler exist. A setting past these needs
   * a reload; the rest is applied live by `setGraphics`.
   */
  graphicsBuilt: { shadows: number; ao: boolean; stats: boolean; /** [gi hook, row 48] The light of the land and the water's mirror compiled in. */ gi?: boolean; probes?: boolean; reflections?: boolean };
  setGraphics: (g: Graphics) => void;
  /** Name tags, highlight and the "¿Qué es esto?" helper (inspect.ts). */
  inspect: Pick<Inspect, "setHelper" | "setHidden" | "onSelect" | "onLegend" | "clear" | "setPeople" | "select" | "peekAt" | "tapAt">;
  /** "Territorios": the year's territories stronger, lit under the pointer, a tap opens their card (territories.ts). */
  setTerritories: (on: boolean) => void;
};

/** `importance`: how many events happen at each place; busier places keep their names first. */
// The loaded tiles' grounds by key, also kept in an array (`list`) for the
// hot lookups (groundOf), which walk it by index without an iterator.
class GroundMap extends Map<string, FineGround> {
  list: FineGround[] = [];
  set(key: string, g: FineGround) {
    const old = super.get(key);
    if (old) this.list.splice(this.list.indexOf(old), 1);
    this.list.push(g);
    return super.set(key, g);
  }
  delete(key: string) {
    const old = super.get(key);
    if (old) this.list.splice(this.list.indexOf(old), 1);
    return super.delete(key);
  }
  clear() {
    this.list.length = 0;
    super.clear();
  }
}

/** The map can't be drawn here (BibleMap.tsx says so): no WebGPU or no adapter, or the GPU never answered. */
export class MapUnsupported extends Error {
  constructor(readonly reason: "webgpu" | "timeout") {
    super(`the map needs WebGPU (${reason})`);
    this.name = "MapUnsupported";
  }
}

export async function createMapScene(
  container: HTMLDivElement,
  places: Place[],
  importance: Map<string, number>
): Promise<MapScene> {
  // The renderer: WebGPU, with compute passes choosing the models to draw
  // and TSL materials (webgpu/). The only one since 2026-12-11 (owner): where
  // the browser has no WebGPU (or no adapter) the map is not drawn and
  // BibleMap.tsx says why (NoWebGPU). Asked for while the terrain loads.
  const params = new URLSearchParams(window.location.search);
  const graphics = currentGraphics();
  const gpuReady = (async () => {
    if (!("gpu" in navigator)) return null;
    // The chunk downloads while the adapter is asked for, not after.
    const chunk = import("./webgpu");
    chunk.catch(() => {});
    const adapter = await navigator.gpu.requestAdapter().catch(() => null);
    if (!adapter) return null;
    const gpuModule = await chunk;
    const r = await gpuModule.createRenderer(graphics.stats);
    return r ? { module: gpuModule, renderer: r } : null;
  })().catch(() => null);
  // The ground's painting worker loads while the files download.
  void startTerrainPaint();
  const meta: TerrainMeta = await (await fetch(TERRAIN_JSON)).json();
  // In terrain.ts's worker where there is one (the coarse maps are millions
  // of samples), once the page's preload of the file is in the HTTP cache
  // (preload.ts).
  const load = (file: string, width: number) => preloaded(file).then(() => fetchHeightsOff(file, width));
  // A missing photo only costs the natural colors: the map paints by height then.
  const photo = (r: Parameters<typeof loadColors>[0]) =>
    (r.color ? preloaded(r.color.file) : Promise.resolve()).then(() => loadColors(r)).catch(() => undefined);
  const [wideData, detailData, wideColors, detailColors, fineColors] = await Promise.all([
    load(meta.regions.wide.file, meta.regions.wide.width),
    load(meta.regions.detail.file, meta.regions.detail.width),
    photo(meta.regions.wide),
    photo(meta.regions.detail),
    photo(meta.regions.fine),
  ]);
  // A GPU that never answers gets 20 s, then the map gives up with a message
  // (BibleMap.tsx) rather than wait at «Cargando» for ever; a renderer that
  // comes later is let go. (Seen in the benchmarks: in one headless Chrome
  // with frames uncapped, the third WebGPU page in a row stayed on «Cargando»
  // with no canvas; the adapter or device request is the likely wait, not
  // confirmed.)
  const gpuChoice = await Promise.race([gpuReady, new Promise<"late">((resolve) => setTimeout(() => resolve("late"), 20000))]);
  if (gpuChoice === "late") {
    void gpuReady.then((late) => late?.renderer.dispose());
    throw new MapUnsupported("timeout");
  }
  if (!gpuChoice) throw new MapUnsupported("webgpu");
  // The coarse maps painted in terrainPaint.ts's worker where it runs (1.5-4 s
  // of the main thread before the first picture on a phone), with the normal
  // maps the ground is lit by.
  const built = await buildTerrainOff(meta, wideData, detailData, { wide: wideColors, detail: detailColors, fine: fineColors });
  const terrain = built.m;
  const project = (lat: number, lon: number) => {
    const [x, z] = terrain.project(lat, lon);
    return new THREE.Vector2(x, z);
  };
  // The relief is drawn 7 times higher than real so the hills read from afar
  // (terrain.ts). Close to the ground that turns a town on a slope into a
  // cliff, so the height eases down to the real one as the camera comes
  // down: everything placed on the ground uses this factor.
  let relief = 1;
  // Bumped whenever the drawn ground changes (relief, tiles, pads): the feet on hills' ground is made again.
  let groundEpoch = 0;
  // The ground as drawn: a loaded fine tile's own heights where there is one.
  const fineGrounds = new GroundMap();
  const ultraGrounds = new GroundMap();
  // The tile that answered last is asked first: a town asks thousands of
  // times in a row about the same few tiles.
  let lastUltra: FineGround | null = null;
  let lastFine: FineGround | null = null;
  // `base`: the ground as the data has it, before pads level it under the
  // great buildings (pads.ts); the pads' own heights are worked out from it.
  const groundOf = (lat: number, lon: number, base: boolean) => {
    // The finest loaded tile first.
    if (lastUltra) {
      const y = base ? lastUltra.baseAt(lat, lon) : lastUltra.at(lat, lon);
      if (y != null) return y;
    }
    // Walked by index: a Map's iterator is garbage, and the crowds ask
    // thousands of times a second (crowd.ts step).
    const ultras = ultraGrounds.list;
    for (let i = 0; i < ultras.length; i++) {
      const g = ultras[i];
      if (g === lastUltra) continue;
      const y = base ? g.baseAt(lat, lon) : g.at(lat, lon);
      if (y != null) {
        lastUltra = g;
        return y;
      }
    }
    if (lastFine) {
      const y = base ? lastFine.baseAt(lat, lon) : lastFine.at(lat, lon);
      if (y != null) return y;
    }
    const fines = fineGrounds.list;
    for (let i = 0; i < fines.length; i++) {
      const g = fines[i];
      if (g === lastFine) continue;
      const y = base ? g.baseAt(lat, lon) : g.at(lat, lon);
      if (y != null) {
        lastFine = g;
        return y;
      }
    }
    return terrain.groundY(lat, lon);
  };
  const groundFull = (lat: number, lon: number) => groundOf(lat, lon, false);
  const groundY = (lat: number, lon: number) => groundFull(lat, lon) * relief;
  const SKY_COLOR = new THREE.Color(SKY);

  // --- Renderer, camera, controls -------------------------------------------
  // Depth from a street to the whole map: a reversed depth buffer keeps it
  // precise and still lets the GPU skip hidden pixels before shading them
  // (webgpu/index.ts createRenderer).
  const renderer: WebGPURenderer = gpuChoice.renderer;
  // The node materials, passes and compute work (webgpu/).
  const gpu = gpuChoice.module;
  const maxAnisotropy = () => renderer.getMaxAnisotropy();
  // Full sharpness at rest. On a device too slow to keep up while the map
  // moves (frames over ~22 ms), it moves at normal resolution and sharpens
  // again when it stops.
  const FULL_RATIO = Math.min(window.devicePixelRatio, 2);
  const MOVING_RATIO = Math.min(FULL_RATIO, 1);
  let slowDevice = false;
  renderer.setPixelRatio(FULL_RATIO);
  const prof = createProfiler(renderer, container, graphics.stats, () => requestRender());
  // Dynamic resolution: the sharpness the map can hold at a smooth frame
  // rate. The painted ground at full Retina size is what the GPU feels most,
  // so while frames come slower than ~50 a second it draws a little coarser
  // (down to 1 pixel per point), and sharper again when there is room.
  // A fixed sharpness (graphics.ts, ?nitidez=1.5) holds it still, for
  // measuring (and keeps every frame, even on a device found slow).
  let pinnedRatio = graphics.sharpness;
  let bestRatio = pinnedRatio || FULL_RATIO;
  if (pinnedRatio) renderer.setPixelRatio(pinnedRatio);
  let frameSum = 0;
  let frameCount = 0;
  let lastLife = 0;
  let lastProbe = 0;
  const pace = (now: number) => {
    if (prof.busy() || pinnedRatio) return;
    if (lastLife && now - lastLife < 100) {
      frameSum += now - lastLife;
      frameCount++;
    }
    lastLife = now;
    if (frameCount < 30) return;
    const mean = frameSum / frameCount;
    frameSum = frameCount = 0;
    // Frames held to the display (~16.7 ms) say nothing about room to spare:
    // the GPU's own time does, where the browser reports it; otherwise try a
    // little sharper now and then, and step back if it doesn't hold.
    const gpu = prof.gpuTime();
    const room = gpu !== null ? gpu < 9 : mean < 12 || (mean < 18 && now - lastProbe > 6000);
    if (room && gpu === null && mean >= 12) lastProbe = now;
    // Down to one pixel per point; with the upsampling on («Reescalado»
    // automático, the default on screens over 1×), to half the canvas
    // (webgpu/post.ts MIN_RENDER_SCALE), the canvas itself staying sharp.
    // Twice the step when frames are far too slow (under ~30 a second).
    const floor = post?.upscaling && !pinnedRatio ? FULL_RATIO * 0.5 : 1;
    const next = mean > 20 ? Math.max(floor, bestRatio - (mean > 33 ? 0.5 : 0.25)) : room ? Math.min(FULL_RATIO, bestRatio + 0.25) : bestRatio;
    if (next !== bestRatio) {
      bestRatio = next;
      setRatio(bestRatio);
      lastLife = 0;
    }
  };
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";

  // The names of places, seas, lands and nations (labels.ts): drawn by the
  // GPU, one draw for all. Their buttons stay in the page out of sight, for
  // screen readers and for finding a place by its name.
  const labels = createLabelLayer({ gpuMaterial: (atlas, size) => gpu.labelNodeMaterial(atlas as never, size) as unknown as THREE.Material });
  const labelList = document.createElement("div");
  labelList.className = "sr-only";
  labelList.setAttribute("aria-label", "Lugares del mapa");
  container.appendChild(labelList);

  const scene = new THREE.Scene();
  scene.add(labels.mesh);
  scene.background = SKY_COLOR;
  // The world matrices are brought up to date once a frame, by render()
  // below: three did it again in every render() call drawing this scene (the
  // scene pass, each shadow cascade), walking every object each time (#12d).
  scene.matrixWorldAutoUpdate = false;
  const fog = new THREE.Fog(SKY, 260, 620);
  scene.fog = fog;
  // The sky, the light of the hour and its reflections (sky.ts).
  const sky = createSky(
    scene,
    renderer,
    fog,
    storyUniforms.tint.value,
    {
      dome: gpu.skyDomeMaterial,
      pmrem: () => gpu.pmremFor(renderer) as unknown as ReturnType<Parameters<typeof createSky>[4]["pmrem"]>,
      cubeTarget: gpu.skyCubeTarget as unknown as Parameters<typeof createSky>[4]["cubeTarget"],
      draws: gpu.asyncDraws(renderer, () => true, () => requestRender(), params.get("pipelines") === "frame"),
    }
  );
  let timeFlowing = false;
  let lastSkyTime = performance.now() / 1000;
  let hourListener: (hour: number) => void = () => {};
  let lastHourSent = -1;

  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 3000);
  const HOME = { position: new THREE.Vector3(0, 150, 125), target: new THREE.Vector3(0, 0, 8) };
  camera.position.copy(HOME.position);
  // Cascaded shadows from the sun (or the moon), ?sombras=0|1|2
  // (webgpu/shadows.ts); off, baked occlusion and contact shadows.
  const shadows = gpu.createShadows({ renderer, camera, light: sky.keyLight as unknown as Parameters<typeof gpu.createShadows>[0]["light"], quality: graphics.shadows });
  // Post-processing (webgpu/post.ts): glow, anti-aliasing, the grade, the
  // Cine effects, light shafts, heat shimmer, and the screen-space AO near the
  // ground that comes with the shadows. The place names are drawn over it.
  const postSettings = (g: Graphics) => ({ bloom: g.bloom, aa: g.aa, grade: g.grade, cineFx: g.cineFx, rays: g.rays, shimmer: g.shimmer, renderScale: g.renderScale, ao: shadows && g.ao && g.shadows > 0 ? graphics.shadows : 0 });
  const post = gpu.createPost({ renderer, scene: scene as unknown as THREE.Scene & Parameters<typeof gpu.createPost>[0]["scene"], camera, settings: postSettings(graphics), overlay: [labels.mesh as unknown as Parameters<typeof gpu.createPost>[0]["overlay"][number]] });

  const controls = new MapControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = false;
  // Close enough to walk among a town's houses (half a world unit is 5 km).
  controls.minDistance = 0.006;
  controls.maxDistance = 420;
  controls.maxPolarAngle = toRad(72);
  controls.zoomToCursor = true;
  controls.target.copy(HOME.target);

  const texture = (canvas: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAnisotropy();
    return t;
  };
  const wideTexture = texture(built.wideCanvas);
  const detailTexture = texture(built.detailCanvas);
  const wideKind = kindTexture(built.wideKind);
  const detailKind = kindTexture(built.detailKind);
  const wideNormals = built.wideNormals ? normalTexture(built.wideNormals, meta.regions.wide.width, meta.regions.wide.height) : null;
  const detailNormals = built.detailNormals ? normalTexture(built.detailNormals, meta.regions.detail.width, meta.regions.detail.height) : null;

  // Both sides: the skirts under the chunk edges are seen from either side.
  // Stand-ins the wide and detailed maps' meshes are built with; swapped for
  // the ground's node materials below (the wide map not drawn where the
  // detailed patch is, the detailed one not where finer tiles are loaded).
  const detailMaterial = new THREE.MeshBasicMaterial({ map: detailTexture, side: THREE.DoubleSide });
  const wideMaterial = new THREE.MeshBasicMaterial({ map: wideTexture, side: THREE.DoubleSide });
  const disposables: { dispose: () => void }[] = [detailMaterial, wideMaterial, wideTexture, detailTexture, wideKind, detailKind];
  if (post) disposables.push(post);
  // The building work's frame budget (frameWork.ts): towns, regrounding,
  // card bakes, roads, a few milliseconds after each frame. Less while the
  // camera moves (movedAt, set in render).
  let movedAt = 0;
  const work = createFrameWork({ moving: () => performance.now() - movedAt < 300, requestRender: () => requestRender(), hold: () => !!post?.warming || !!post?.compiling });
  disposables.push(work, { dispose: disposeTerrainPaint });
  // Pipelines made before they are drawn (post.warm: compileAsync). One
  // compile at a time, so a phone's Safari, slow to compile, gets them one
  // after another between frames rather than all in one.
  let warmChain: Promise<unknown> = Promise.resolve();
  // Shows a hidden subtree (and where it is) for the moment the scene is walked.
  const reveal = (root: THREE.Object3D) => () => {
    const kept: [THREE.Object3D, boolean, boolean][] = [];
    root.traverse((o) => {
      kept.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    for (let p = root.parent; p; p = p.parent) {
      kept.push([p, p.visible, p.frustumCulled]);
      p.visible = true;
    }
    return () => {
      for (const [o, v, f] of kept) {
        o.visible = v;
        o.frustumCulled = f;
      }
    };
  };
  /** Compiles what `target` (default: the scene as it is drawn now; `hidden`: also what is hidden in it) needs; resolves when done. */
  /** `hidden`: also what is hidden in `target`; or a function showing just what is to be compiled (and giving back how to hide it). */
  // `hold` false: the frames go on meanwhile (what is compiled must stay hidden till then).
  // `mirror`: for the water's mirror's pass instead (webgpu/reflections.ts; [reflections hook, row 48]).
  const warm = (target?: THREE.Object3D, hidden: boolean | (() => () => void) = false, hold = true, mirror = false): Promise<unknown> => {
    if (!post) return Promise.resolve();
    const run = () => {
      if (disposed) return undefined;
      if (mirror) {
        // Asked when the warm's turn comes (the mirror may have been turned off meanwhile).
        const into = reflections?.warmInto();
        if (!into) return undefined;
        const show = typeof hidden === "function" ? hidden : undefined;
        return post.warm(
          target,
          () => {
            const a = into.reveal();
            const b = show?.();
            return () => {
              b?.();
              a();
            };
          },
          hold,
          into
        );
      }
      return post.warm(target, typeof hidden === "function" ? hidden : target && hidden ? reveal(target) : undefined, hold);
    };
    warmChain = warmChain.then(run, run);
    return warmChain;
  };
  // The first frame waits behind «Cargando» while the view's pipelines are
  // made (at most a few seconds); then, in idle time, what is hidden now
  // and will be needed at once later (the weather, the effects' passes).
  let firstWarm: "no" | "running" | "done" = post ? "no" : "done";
  // At most this long behind «Preparando»: what isn't compiled by then is
  // compiled as it is first drawn. The phone proxy (CPU ÷4) took ~4 s more to
  // its first picture with a longer wait, for fewer freezes after it; this
  // keeps the first picture near what it was.
  const WARM_WAIT = BUDGET.tier === "low" ? 2500 : 4000;
  let pictured = false;
  let onPictured: () => void = () => {};
  const picturedPromise = new Promise<void>((resolve) => (onPictured = resolve));
  const warmLater = () =>
    work.add(
      "warm",
      (function* () {
        // The weather's layers, hidden until it rains, snows or storms.
        const weather = scene.getObjectByName("weather");
        if (weather) void warm(weather, true);
        yield;
        // [reflections hook, row 48] The water's mirror's pipelines (its own
        // target and outputs), for what it would draw now: the first flight to
        // a lake no longer makes them inside its frames. Not held: held, it
        // froze the map for its 3 s cap after loading (the mirror's ground
        // pipelines are slow to make); unheld it ran with no page errors and
        // the roads drawn (the road mask warmNewDraws warns of: not seen).
        void warm(undefined, false, false, true);
        yield;
        // The ground's pieces and batches that draw nothing now (the wide and
        // detailed maps' batches under the finer tiles at a town): their
        // pipelines were made in the frame the camera first rose over them,
        // the start of a flight (hitch «lago»: one frame in eight of ~300 ms
        // with the light of the land's larger ground shader, the GPU process
        // compiling, almost no script). Unheld, shown only for the walk.
        void warm(terrainGroup, true, false);
        yield;
        // What a story shows that is hidden now: its own objects (the sea's
        // walls, Gabaón, Babilonia's hall, the tales: story.kit()) and the
        // plants and stones round the camera, shown only down low. «Contar la
        // historia» made their pipelines in its first frames (hitch «story»:
        // 13 of its 18, on production too). Unheld, shown only for the walk.
        for (const layer of [...story.kit(), flora.mesh, grass.mesh, cover.group]) void warm(layer, true, false);
        yield;
        // Then one frame with every effect's pass run at its present
        // strength (nothing shows): their pipelines made now, not in the
        // first lightning flash or a story's first shot.
        void warmChain.then(() => {
          if (disposed) return;
          post?.warmPasses();
          requestRender();
        });
      })(),
      { idle: true, priority: 9 }
    );

  // Level of detail: each chunk shows a finer mesh near the camera and a
  // coarser one far away, and chunks off screen aren't drawn at all. The
  // whole map at once used to be 1.2 million triangles on every frame.
  // Terrain chunks and their boxes: those behind a ridge, seen from low
  // down, are not drawn (see hideBehindHills).
  // (package 2) `?terreno=lotes`: on WebGPU the pieces of each map and level
  // are drawn together, one batch each (terrainBatch.ts); a piece stands in
  // for a LOD here.
  // [terrain batches hook, #12b] `?terreno=lotes|mapas|piezas` (mapas: only the wide and detailed maps batched); without it, terrainBatch.ts's default.
  const terreno = params.get("terreno") ?? terrainBatchDefault();
  const batched = terreno === "lotes" || terreno === "lotes-fijos" || terreno === "mapas";
  const batchedTiles = batched && terreno !== "mapas";
  const terrainBatches: TerrainBatch[] = [];
  const occluded = new Map<THREE.Object3D | TerrainPiece, { minX: number; maxX: number; minZ: number; maxZ: number; top: number }>();
  // The streamed tiles' LODs, levelled by the camera's distance to the tile
  // itself (updateTileLod), not to its centre as THREE.LOD does: a tile is
  // kilometres wide, and towns, roads and people stand on the ground as
  // sampled (terrain.ts FINE_STEPS), so the every-sample level must show
  // wherever the camera is near any part of the tile. With the centre, a
  // town at a tile's corner kept a coarser mesh that stood metres over the
  // sampled ground: houses buried to their roofs, guards in the ground.
  const tileLods = new Set<THREE.LOD>();
  const updateTileLod = (lod: THREE.LOD) => {
    const box = occluded.get(lod);
    if (!box) return;
    const cam = camera.position;
    const dx = Math.max(box.minX - cam.x, 0, cam.x - box.maxX);
    const dz = Math.max(box.minZ - cam.z, 0, cam.z - box.maxZ);
    const dy = Math.max(cam.y - box.top, 0);
    const d = Math.hypot(dx, dy, dz) / (camera.zoom ?? 1);
    const levels = lod.levels;
    const current = lod.getCurrentLevel();
    let level = 0;
    for (let i = 1; i < levels.length; i++) {
      let reach = levels[i].distance;
      if (i === current) reach -= reach * levels[i].hysteresis;
      if (d >= reach) level = i;
      else break;
    }
    // A fresh LOD has every level's mesh visible (three only sorts them out
    // in its own update): the first pass always applies the choice.
    if (level === current && lod.userData.levelled) return;
    lod.userData.levelled = true;
    for (let i = 0; i < levels.length; i++) levels[i].object.visible = i === level;
    (lod as unknown as { _currentLevel: number })._currentLevel = level;
  };
  /** The level a terrain piece draws now (positions relative to its centre). */
  const drawnOf = (o: THREE.Object3D | TerrainPiece): { p: ArrayLike<number>; center: THREE.Vector3; key: object } | null => {
    if ("positions" in o) {
      const p = o.positions();
      return p ? { p, center: o.center, key: p } : null;
    }
    const lod = o as THREE.LOD;
    const mesh = lod.levels[lod.getCurrentLevel()]?.object as THREE.Mesh | undefined;
    return mesh ? { p: mesh.geometry.getAttribute("position").array, center: lod.position, key: mesh } : null;
  };
  /**
   * The ground as it is drawn now around a point: the finest chunk there at
   * the level of detail it shows. Far from the camera a chunk is coarser than
   * the samples groundY reads, and in a valley its surface can stand metres
   * above them: what stands far off (Israel's camp, camp.ts) is set on this.
   * `key` changes when the chunk switches level.
   */
  const drawnGround = (x: number, z: number) => {
    let best: ReturnType<typeof drawnOf> = null;
    let bestCell = Infinity;
    for (const [o, b] of occluded) {
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || !o.parent) continue;
      const drawn = drawnOf(o);
      if (!drawn) continue;
      const cell = Math.abs(drawn.p[3] - drawn.p[0]);
      if (cell < bestCell) {
        bestCell = cell;
        best = drawn;
      }
    }
    if (!best) return { key: null, at: (px: number, pz: number) => groundY((pz - z0) / perLat, (px - x0) / perLon) };
    const p = best.p;
    const [cx, cy, cz] = best.center.toArray();
    // The grid of the level: columns along the first row, rows down the first column.
    let cols = 1;
    while (cols * 3 + 2 < p.length && p[cols * 3 + 2] === p[2]) cols++;
    const dx = p[3] - p[0];
    // After the grid come the skirt's vertices, one for each edge vertex: 2 (cols + rows) - 4.
    const rows = Math.round((p.length / 3 - 2 * cols + 4) / (cols + 2));
    const dz = p[cols * 3 + 2] - p[2];
    const fallback = (px: number, pz: number) => groundY((pz - z0) / perLat, (px - x0) / perLon);
    const at = (px: number, pz: number) => {
      const u = (px - cx - p[0]) / dx;
      const v = (pz - cz - p[2]) / dz;
      const c = Math.floor(u);
      const r = Math.floor(v);
      if (c < 0 || r < 0 || c >= cols - 1 || r >= rows - 1) return fallback(px, pz);
      const fu = u - c;
      const fv = v - r;
      const y = (rr: number, cc: number) => p[(rr * cols + cc) * 3 + 1];
      // The two triangles of a cell (a c b, b c d).
      const h = fu + fv <= 1 ? y(r, c) + (y(r, c + 1) - y(r, c)) * fu + (y(r + 1, c) - y(r, c)) * fv : y(r + 1, c + 1) + (y(r + 1, c) - y(r + 1, c + 1)) * (1 - fu) + (y(r, c + 1) - y(r + 1, c + 1)) * (1 - fv);
      return (cy + h) * relief;
    };
    return { key: best.key, at };
  };
  // The hills shade the valleys: each piece of ground casts through a twin
  // that only the shadow maps' cameras see (layer 1), with a material that
  // draws its shape and holes alone (webgpu/ground.ts `caster`).
  const addGroundCaster = (mesh: THREE.Mesh) => {
    const caster = (mesh.material as THREE.Material).userData.caster as THREE.Material | undefined;
    if (!shadows || !caster || mesh.children.length) return;
    const twin = new THREE.Mesh(mesh.geometry, caster);
    twin.layers.set(1);
    twin.castShadow = true;
    twin.frustumCulled = mesh.frustumCulled;
    mesh.add(twin);
  };
  const makeLod = (chunk: Chunk, material: THREE.Material, geometries: THREE.BufferGeometry[]) => {
    const lod = new THREE.LOD();
    lod.position.set(...chunk.center);
    for (const level of chunk.levels) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(level.positions, 3));
      geometry.setAttribute("uv", new THREE.BufferAttribute(level.uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(level.index, 1));
      geometry.computeBoundingSphere();
      geometries.push(geometry);
      // A little hysteresis, so a chunk on the edge of two levels doesn't flicker.
      const mesh = new THREE.Mesh(geometry, material);
      addGroundCaster(mesh);
      lod.addLevel(mesh, level.distance, 0.1);
    }
    lod.matrixAutoUpdate = false;
    lod.updateMatrix();
    // With shadows the levels are chosen for the camera before each frame
    // (render), not again for each shadow map's camera far above.
    if (shadows) lod.autoUpdate = false;
    // Its box (full relief), for hiding it when a ridge stands in between.
    const p = chunk.levels[chunk.levels.length - 1].positions;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, top = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      minX = Math.min(minX, p[i]);
      maxX = Math.max(maxX, p[i]);
      top = Math.max(top, p[i + 1]);
      minZ = Math.min(minZ, p[i + 2]);
      maxZ = Math.max(maxZ, p[i + 2]);
    }
    // The finest level has the peaks the coarse one steps over.
    const fine = chunk.levels[0].positions;
    for (let i = 1; i < fine.length; i += 3) top = Math.max(top, fine[i]);
    const [cx, cy, cz] = chunk.center;
    occluded.set(lod, { minX: cx + minX, maxX: cx + maxX, minZ: cz + minZ, maxZ: cz + maxZ, top: cy + top });
    return lod;
  };
  const terrainGeometries: THREE.BufferGeometry[] = [];
  const terrainGroup = new THREE.Group();
  scene.add(terrainGroup);
  if (!batched) for (const chunk of built.wideChunks) terrainGroup.add(makeLod(chunk, wideMaterial, terrainGeometries));
  if (!batched) for (const chunk of built.detailChunks) terrainGroup.add(makeLod(chunk, detailMaterial, terrainGeometries));
  disposables.push(...terrainGeometries);

  // --- Fine terrain, streamed -------------------------------------------------------
  // Near the camera, the land is drawn from finer heights, loaded tile by
  // tile as the view comes close and let go when it moves away: "fine" (~100 m,
  // Israel and the way out of Egypt) and closer still "ultra" (~30 m, the land
  // of Israel itself). A coarser map isn't drawn under a loaded finer tile:
  // a mask, one texel per tile, tells its shader where.
  type Level = {
    name: string;
    region: FineRegion;
    tilesX: number;
    tilesY: number;
    mask: THREE.DataTexture;
    maskData: Uint8Array;
    sampleAt: (col: number, row: number) => [number, number];
  };
  const levelOf = (name: string, region: FineRegion): Level => {
    const tilesX = Math.ceil((region.width - 1) / region.tile);
    const tilesY = Math.ceil((region.height - 1) / region.tile);
    const maskData = new Uint8Array(tilesX * tilesY);
    const mask = new THREE.DataTexture(maskData, tilesX, tilesY, THREE.RedFormat, THREE.UnsignedByteType);
    mask.magFilter = THREE.NearestFilter;
    mask.minFilter = THREE.NearestFilter;
    mask.needsUpdate = true;
    disposables.push(mask);
    const sampleAt = (col: number, row: number) =>
      terrain.project(
        region.lat[1] - ((row + 0.5) / region.height) * (region.lat[1] - region.lat[0]),
        region.lon[0] + ((col + 0.5) / region.width) * (region.lon[1] - region.lon[0])
      );
    return { name, region, tilesX, tilesY, mask, maskData, sampleAt };
  };
  const fine = meta.regions.fine;
  const fineLevel = levelOf("fine", fine);
  const ultraLevel = meta.regions.ultra ? levelOf("ultra", meta.regions.ultra) : null;
  /** A level's tiles as the ground material reads them: where it leaves a hole for the finer level's loaded tiles. */
  const holeMask = (level: Level) => {
    const origin = level.sampleAt(0, 0);
    const end = level.sampleAt(level.region.width - 1, level.region.height - 1);
    return {
      mask: level.mask,
      origin: new THREE.Vector2(...origin),
      step: new THREE.Vector2((end[0] - origin[0]) / (level.region.width - 1), (end[1] - origin[1]) / (level.region.height - 1)),
      size: new THREE.Vector2(level.region.width - 1, level.region.height - 1),
      tiles: new THREE.Vector2(level.tilesX, level.tilesY),
      tile: level.region.tile,
    };
  };
  // The ground's node materials in place of the stand-ins.
  const swap = new Map<THREE.Material, THREE.Material>([
    [wideMaterial, gpu.groundNodeMaterial({ map: wideTexture, kind: wideKind, normals: wideNormals, photo: !!wideColors, hole: { min: [...terrain.hole.min], max: [...terrain.hole.max] }, shadow: shadows?.node })],
    [detailMaterial, gpu.groundNodeMaterial({ map: detailTexture, kind: detailKind, normals: detailNormals, photo: !!detailColors, under: holeMask(fineLevel), shadow: shadows?.node })],
  ]);
  const swapped: THREE.Mesh[] = [];
  terrainGroup.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const next = mesh.isMesh && swap.get(mesh.material as THREE.Material);
    if (next) {
      mesh.material = next;
      swapped.push(mesh);
    }
  });
  for (const mesh of swapped) addGroundCaster(mesh);
  disposables.push(...swap.values());
  // (package 2) The wide and detailed maps' pieces, one batch each.
  if (batched)
    for (const [chunks, material] of [
      [built.wideChunks, swap.get(wideMaterial)!],
      [built.detailChunks, swap.get(detailMaterial)!],
    ] as const) {
      let vertices = 0;
      let indices = 0;
      for (const c of chunks)
        for (const l of c.levels) {
          vertices += l.positions.length / 3;
          indices += l.index.length;
        }
      const b = createTerrainBatch({ material, caster: shadows ? (material.userData.caster as THREE.Material) : null, slots: chunks.length, total: { vertices, indices } });
      for (const c of chunks) {
        const piece = b.add(c);
        occluded.set(piece, piece.box);
      }
      terrainGroup.add(b.mesh);
      terrainBatches.push(b);
      disposables.push(b);
    }

  // When a fine tile comes or goes, what stands on the ground follows it
  // (once, after a burst of tiles).
  // Only the towns standing on the tiles that changed are built again: a
  // tile coming or going anywhere in view used to rebuild the towns by the
  // camera (~1.3 s at Jerusalén), about once a second while orbiting.
  let groundTimer = 0;
  let changedAreas: THREE.Box3[] = [];
  const groundChanged = (area: THREE.Box3) => {
    changedAreas.push(area);
    clearTimeout(groundTimer);
    groundTimer = window.setTimeout(() => {
      if (disposed) return;
      const areas = changedAreas;
      changedAreas = [];
      cities.refreshGround(areas);
      setRelief(relief, areas);
      requestRender();
    }, 120);
  };
  let disposed = false;
  let loading = 0;
  const PARALLEL = 3;

  type FineState = {
    center: THREE.Vector3;
    box: THREE.Box3;
    status: "idle" | "loading" | "ready";
    wanted: boolean;
    lod?: THREE.LOD;
    release?: () => void;
  };
  /**
   * One streamed level: tiles loaded within `load` units of the camera, let
   * go beyond `unload`, at most `max`; `grounds` gets each loaded tile's
   * heights; `under`: a finer level its tiles leave a hole for.
   */
  // --- Pads: the ground levelled under the great buildings (pads.ts) ------------
  // Set by the towns (in full relief); every loaded tile follows them.
  const padsByTown = new Map<string, Pad[]>();
  let allPads: Pad[] = [];
  let padKey = "";
  type Padded = { tile: ReturnType<typeof padTile>; geometries: THREE.BufferGeometry[]; piece?: TerrainPiece };
  const padTiles = new Map<string, Padded>();
  const padOne = (t: Padded) => {
    if (!t.tile.apply(allPads)) return;
    // A batched piece: its levels are views into the batch (terrainBatch.ts).
    t.piece?.changed();
    for (const g of t.geometries) {
      g.getAttribute("position").needsUpdate = true;
      g.computeBoundingSphere();
    }
  };
  let othersTimer = 0;
  const updatePads = () => {
    groundEpoch++;
    allPads = [...padsByTown.values()].flat();
    const key = allPads.map((p) => `${p.x.toFixed(6)},${p.z.toFixed(6)},${p.y.toFixed(6)},${p.hw.toFixed(6)},${p.hd.toFixed(6)},${p.limit.toFixed(6)}`).join(";");
    if (key === padKey) return;
    padKey = key;
    for (const t of padTiles.values()) padOne(t);
    // What else stands on the ground follows it (the towns have just been
    // built on it). Not the towns: they set the pads.
    clearTimeout(othersTimer);
    othersTimer = window.setTimeout(() => {
      if (disposed) return;
      vegetation.reground();
      flora.reground();
      grass.reground();
      cover.reground();
      roads.reground();
      requestRender();
    }, 150);
  };
  const createStream = (level: Level, opts: { load: number; unload: number; max: number; grounds: Map<string, FineGround>; under?: Level | null }) => {
    const region = level.region;
    const tiles = new Map<string, FineState>();
    for (const key of Object.keys(region.tiles)) {
      const { tx, ty, cols, rows } = fineTile(region, key);
      const a = level.sampleAt(tx * region.tile, ty * region.tile);
      const b = level.sampleAt(tx * region.tile + cols - 1, ty * region.tile + rows - 1);
      const box = new THREE.Box3(new THREE.Vector3(Math.min(a[0], b[0]), -1, Math.min(a[1], b[1])), new THREE.Vector3(Math.max(a[0], b[0]), 3, Math.max(a[1], b[1])));
      tiles.set(key, { center: box.getCenter(new THREE.Vector3()).setY(0), box, status: "idle", wanted: false });
    }
    let levelMaterial: THREE.Material | null = null;
    // Heights of tiles let go lately, so coming back doesn't fetch them again.
    const heightsCache = new Map<string, Int16Array>();
    const fetchHeights = async (key: string) => {
      const cached = heightsCache.get(key);
      if (cached) {
        heightsCache.delete(key);
        heightsCache.set(key, cached);
        return cached;
      }
      const heights = await fetchHeightsOff(region.tiles[key], region.tile + 2);
      heightsCache.set(key, heights);
      if (heightsCache.size > opts.max) heightsCache.delete(heightsCache.keys().next().value!);
      return heights;
    };
    // (package 2) `?terreno=lotes`: the level's tiles in one batch, made with its first tile.
    let levelBatch: TerrainBatch | null = null;
    const tileBatch = () => {
      if (levelBatch) return levelBatch;
      // Room for a full tile at each level (terrain.ts patch: every
      // FINE_STEPS sample across, a skirt round the edge).
      const slot = FINE_STEPS.map((s) => {
        const n = Math.ceil(region.tile / s) + 1;
        const edge = 4 * n - 4;
        return { vertices: n * n + edge, indices: (n - 1) * (n - 1) * 6 + edge * 6 };
      });
      const b = createTerrainBatch({ material: new THREE.MeshBasicMaterial(), slots: opts.max + PARALLEL + 1, slot, fixed: params.get("terreno") === "lotes-fijos", pictures: { size: region.tile + 2, normals: true, anisotropy: maxAnisotropy() } });
      const layers = b.layers()!;
      const material = gpu.groundNodeMaterial({ map: layers.map, kind: layers.kind, normals: layers.normals, photo: !!fineColors, under: opts.under ? holeMask(opts.under) : null, shadow: shadows?.node, layers: () => b.layers() });
      b.setMaterial(material, shadows ? (material.userData.caster as THREE.Material) : null);
      terrainGroup.add(b.mesh);
      terrainBatches.push(b);
      disposables.push(b, material);
      return (levelBatch = b);
    };
    const setMask = (key: string, on: boolean) => {
      const { tx, ty } = fineTile(region, key);
      level.maskData[ty * level.tilesX + tx] = on ? 255 : 0;
      level.mask.needsUpdate = true;
    };
    const loadTile = async (key: string, state: FineState) => {
      state.status = "loading";
      loading++;
      try {
        const heights = await fetchHeights(key);
        // Painting takes a few milliseconds: one tile per turn, so the map keeps moving.
        await new Promise((resolve) => setTimeout(resolve, 0));
        // Kept unless the camera has gone far away meanwhile (a fly-over).
        if (disposed || camera.position.distanceTo(state.center) > opts.unload) {
          state.status = "idle";
          return;
        }
        // (package 2) Its pictures as painted before, kept in IndexedDB
        // (tileCache.ts), or painted now and kept for next time.
        const cacheKey = tileKey(region.tiles[key], !!fineColors);
        const cached = await readTile(cacheKey);
        if (disposed || camera.position.distanceTo(state.center) > opts.unload) {
          state.status = "idle";
          return;
        }
        let pictures: PaintedTile;
        let chunk: Chunk;
        if (cached) {
          pictures = cached;
          chunk = fineTileMesh(terrain, region, key, heights);
        } else {
          // Painted in terrainPaint.ts's worker where it runs (several tiles
          // arriving together painted in one ~0.5 s frame on the main thread).
          const painted = await buildFineTileOff(terrain, level.name as "fine" | "ultra", region, key, heights, built.rivers, fineColors);
          if (disposed || camera.position.distanceTo(state.center) > opts.unload) {
            state.status = "idle";
            return;
          }
          chunk = painted.chunk;
          pictures = { width: painted.width, height: painted.height, color: painted.color, kind: painted.kind, normals: painted.normals };
          void writeTile(cacheKey, pictures);
        }
        const { color, normals } = pictures;
        if (batchedTiles) {
          // (package 2) Into the level's batch: its pictures a layer of the
          // batch's texture arrays, its levels in a slot.
          const ground = fineGround(terrain, region, key, heights);
          const piece = tileBatch().add(chunk, { map: color, kind: pictures.kind, normals });
          const padded: Padded = { tile: padTile(ground, chunk, terrain.project), geometries: [], piece };
          if (padded.tile.apply(allPads)) piece.changed();
          occluded.set(piece, piece.box);
          opts.grounds.set(key, ground);
          padTiles.set(`${level.name}/${key}`, padded);
          groundChanged(state.box);
          state.release = () => {
            piece.release();
            occluded.delete(piece);
            opts.grounds.delete(key);
            padTiles.delete(`${level.name}/${key}`);
            if (lastUltra === ground) lastUltra = null;
            if (lastFine === ground) lastFine = null;
            groundChanged(state.box);
          };
          state.status = "ready";
          setMask(key, true);
          return;
        }
        const map = pictureTexture(color, pictures.width, pictures.height, { srgb: true, anisotropy: maxAnisotropy() });
        const kindMap = pictureTexture(pictures.kind, pictures.width, pictures.height, { srgb: false });
        const normalMap = normals ? normalTexture(normals, pictures.width, pictures.height) : null;
        // The level's one material, each tile's meshes bringing their own
        // pictures (groundNodeMaterial `perTile`), so a new tile doesn't
        // build the ground's shader again.
        levelMaterial ??= gpu.groundNodeMaterial({ map, kind: kindMap, normals: normalMap, photo: !!fineColors, under: opts.under ? holeMask(opts.under) : null, shadow: shadows?.node, perTile: true });
        const material: THREE.Material = levelMaterial;
        const geometries: THREE.BufferGeometry[] = [];
        // Levelled under the great buildings already standing, before it is drawn.
        const ground = fineGround(terrain, region, key, heights);
        const padded = { tile: padTile(ground, chunk, terrain.project), geometries };
        padded.tile.apply(allPads);
        const lod = makeLod(chunk, material, geometries);
        for (const l of lod.levels) l.object.userData.ground = { map, kind: kindMap, normals: normalMap };
        // Levelled by distance to the tile itself (updateTileLod), never by three.
        lod.autoUpdate = false;
        tileLods.add(lod);
        updateTileLod(lod);
        terrainGroup.add(lod);
        state.lod = lod;
        opts.grounds.set(key, ground);
        padTiles.set(`${level.name}/${key}`, padded);
        groundChanged(state.box);
        state.release = () => {
          terrainGroup.remove(lod);
          occluded.delete(lod);
          tileLods.delete(lod);
          opts.grounds.delete(key);
          padTiles.delete(`${level.name}/${key}`);
          if (lastUltra === ground) lastUltra = null;
          if (lastFine === ground) lastFine = null;
          groundChanged(state.box);
          for (const g of geometries) g.dispose();
          map.dispose();
          kindMap.dispose();
          normalMap?.dispose();
        };
        state.status = "ready";
        setMask(key, true);
      } catch {
        // Offline and never saved, or a network hiccup: the coarser map stays.
        state.status = "idle";
      } finally {
        loading--;
        if (!disposed) requestStream();
        requestRender();
      }
    };
    const unloadTile = (key: string, state: FineState) => {
      state.release?.();
      state.release = undefined;
      state.lod = undefined;
      state.status = "idle";
      setMask(key, false);
    };
    return {
      stream(frustum: THREE.Frustum) {
        const near: [string, FineState, number][] = [];
        for (const [key, state] of tiles) {
          const d = camera.position.distanceTo(state.center);
          state.wanted = d < opts.load && frustum.intersectsBox(state.box);
          if (state.wanted) near.push([key, state, d]);
          else if (state.status === "ready" && d > opts.unload) unloadTile(key, state);
        }
        near.sort((a, b) => a[2] - b[2]);
        // Over the budget: let go of the ones out of view first, then the
        // farthest. Farthest alone let go of tiles ahead of the camera while
        // nearer ones behind it stayed, so orbiting loaded the same tiles
        // again and again (~20 a second at Jerusalén from 1 km, each painted
        // anew: most of a frame's time on WebGPU, which also makes normals).
        const ready = [...tiles].filter(([, st]) => st.status === "ready");
        if (ready.length > opts.max) {
          ready
            .map(([key, st]) => [key, st, camera.position.distanceTo(st.center)] as const)
            .sort((a, b) => Number(a[1].wanted) - Number(b[1].wanted) || b[2] - a[2])
            .slice(0, ready.length - opts.max)
            .forEach(([key, st]) => {
              st.wanted = false;
              unloadTile(key, st);
            });
          requestRender();
        }
        for (const [key, state] of near.slice(0, opts.max)) {
          if (loading >= PARALLEL) break;
          if (state.status === "idle") loadTile(key, state);
        }
      },
      /** For checking: how many tiles, wanted, loading, ready, and the nearest. */
      report() {
        const list = [...tiles.values()];
        const nearest = Math.min(...list.map((t) => camera.position.distanceTo(t.center)));
        return { tiles: list.length, wanted: list.filter((t) => t.wanted).length, ready: list.filter((t) => t.status === "ready").length, nearest };
      },
      dispose() {
        for (const [key, state] of tiles) if (state.status === "ready") unloadTile(key, state);
        levelMaterial?.dispose();
      },
    };
  };
  // Fine within 160 km (a cell of the detailed map covers several pixels
  // from there); ultra within 25 km (a 30 m cell is about a pixel there).
  // Ultra tiles are ~7.7 km: some 33 lie within 25 km, so a budget of 24
  // let go of the ones behind the camera and loaded them again as it turned.
  // 40 keeps the whole ring around the camera once seen.
  // (memory.ts: fewer and nearer on phones and tablets.)
  const fineStream = createStream(fineLevel, { load: BUDGET.fineLoad, unload: BUDGET.fineUnload, max: BUDGET.fineTiles, grounds: fineGrounds, under: ultraLevel });
  const ultraStream = ultraLevel ? createStream(ultraLevel, { load: BUDGET.ultraLoad, unload: BUDGET.ultraUnload, max: BUDGET.ultraTiles, grounds: ultraGrounds }) : null;
  const frustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  let streamTimer = 0;
  // The tiles are streamed for the view as it is in clear weather: a storm's
  // or rain's fog pulls the far plane in, and the tiles past it were let go
  // and fetched again when it lifted, each regrounding the towns (a rebuild
  // of Jerusalén, ~1 s, at the start of every storm).
  let clearFar = 0;
  const streamCamera = new THREE.PerspectiveCamera();
  const stream = () => {
    streamTimer = 0;
    if (disposed) return;
    streamCamera.copy(camera);
    if (clearFar * 1.02 > camera.far) {
      streamCamera.far = clearFar * 1.02;
      streamCamera.updateProjectionMatrix();
    }
    viewProjection.multiplyMatrices(streamCamera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection);
    // The finest first: close in, it is what the eye sees.
    ultraStream?.stream(frustum);
    fineStream.stream(frustum);
  };
  // At most a few times a second, and once more after the camera stops.
  const requestStream = () => {
    if (!streamTimer) streamTimer = window.setTimeout(stream, 120);
  };

  // --- Places ------------------------------------------------------------------
  // Places are kept on the ground, so the camera frames the town itself.
  // Their names float above it by an amount that follows the zoom: high
  // enough to clear the hills from afar, only metres up close (a fixed
  // 500 m left the camera circling a point in the air above the town).
  const placePosition = new Map<string, THREE.Vector3>();
  let labelLift = 0.05;
  type Marker = { object: LabelAnchor; alpha: number; label: HTMLElement; width: number; name: string; importance: number; state: string };
  // Something the names show changed (placeLabels then places them again).
  let labelsDirty = true;
  const markers = new Map<string, Marker>();
  let pick: (id: string) => void = () => {};
  for (const place of places) {
    const p = project(place.lat, place.lon);
    const position = new THREE.Vector3(p.x, groundY(place.lat, place.lon), p.y);
    placePosition.set(place.id, position);
    const el = document.createElement("button");
    el.className = styles.marker;
    el.dataset.state = "idle";
    el.dataset.label = "0";
    const dot = document.createElement("span");
    dot.className = styles.dot;
    const label = document.createElement("span");
    label.className = styles.label;
    label.textContent = place.name;
    el.append(dot, label);
    el.title = place.certain ? place.name : `${place.name} (ubicación probable)`;
    el.setAttribute("aria-label", el.title);
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      pick(place.id);
    });
    const object = new LabelAnchor(el);
    object.position.copy(position).setY(position.y + labelLift);
    labelList.append(el);
    markers.set(place.id, { object, label, alpha: 0, width: 0, name: place.name, importance: importance.get(place.id) ?? 0, state: "idle" });
  }

  // Seas, rivers, deserts and lands: quieter names, no marker, and only where
  // no city's name already is.
  type FeatureLabel = { object: LabelAnchor; alpha: number; width: number; feature: (typeof features)[number] };
  const featureLabels: FeatureLabel[] = features.map((feature) => {
    const el = document.createElement("span");
    el.className = styles.feature;
    el.dataset.kind = feature.kind;
    el.dataset.label = "0";
    el.textContent = feature.name;
    const p = project(feature.lat, feature.lon);
    const object = new LabelAnchor(el);
    object.position.set(p.x, Math.max(0, groundY(feature.lat, feature.lon)) + labelLift, p.y);
    labelList.append(el);
    return { object, alpha: 0, width: 0, feature };
  });
  // Today ("Hoy"): the countries, cities and landmarks of now, in place of
  // the Bible's. Shown only in that mode.
  type ModernLabel = { object: LabelAnchor; alpha: number; width: number; name: string; rank: number; at: [number, number] };
  const MODERN_RANK: Record<string, number> = { country: 6, capital: 5, territory: 4, sea: 4, city: 3, landmark: 3, lake: 2, town: 1 };
  let today = false;
  const modernLabels: ModernLabel[] = modern.map((m) => {
    const el = document.createElement("span");
    el.className = styles.modern;
    el.dataset.kind = m.kind;
    el.dataset.label = "0";
    const text = document.createElement("span");
    text.textContent = m.name;
    el.append(text);
    const p = project(m.lat, m.lon);
    const object = new LabelAnchor(el);
    object.position.set(p.x, Math.max(0, groundY(m.lat, m.lon)) + labelLift, p.y);
    object.visible = false;
    labelList.append(el);
    return { object, alpha: 0, width: 0, name: m.name, rank: MODERN_RANK[m.kind] ?? 0, at: [m.lat, m.lon] as [number, number] };
  });

  // The names of the nations, kingdoms, tribes and provinces of each era
  // (territories.ts), and the peoples the maps name without a border. With
  // "Territorios" on, a territory's name opens its card too.
  let territoriesOn = false;
  const borderLabels = [
    ...TERRITORIES.filter((t) => t.labelAt).map((t) => ({ name: t.name.replace(/ \(.*\)$/, ""), at: t.labelAt as number[], kind: t.kind, from: t.from, until: t.until, id: t.id as string | null })),
    ...TERRITORY_LABELS.map((l) => ({ name: l.name, at: l.at, kind: l.kind, from: l.from, until: l.until, id: null as string | null })),
  ].map((l) => {
    const el = document.createElement("span");
    el.className = styles.feature;
    el.dataset.kind = "nation";
    el.dataset.label = "0";
    el.textContent = l.name;
    const id = l.id;
    if (id)
      el.addEventListener("click", (e) => {
        if (!territoriesOn) return;
        e.stopPropagation();
        inspect.select({ type: "territory", id });
      });
    const p = project(l.at[0], l.at[1]);
    const object = new LabelAnchor(el);
    object.position.set(p.x, Math.max(0, groundY(l.at[0], l.at[1])) + labelLift, p.y);
    object.visible = false;
    labelList.append(el);
    // Empires named first, then kingdoms, provinces, tribes, peoples.
    const rank = { empire: 6, kingdom: 5, province: 5, tribe: 4, people: 4 }[l.kind] ?? 4;
    return { object, alpha: 0, width: 0, name: l.name, rank, from: l.from, until: l.until, at: [l.at[0], l.at[1]] as [number, number], id };
  });

  // Hiding what hills cover: seen from low down, a terrain chunk whose top
  // is hidden from the eye, all across it, by higher ground in between is
  // not drawn. A few height samples along each line are enough; checked a
  // few times a second while the view moves.
  let lastHide = 0;
  let hidePending = false;
  const eyeAt = new THREE.Vector3();
  const blocked = (qx: number, qy: number, qz: number) => {
    for (let k = 1; k <= 7; k++) {
      const t = k / 8;
      const x = eyeAt.x + (qx - eyeAt.x) * t;
      const z = eyeAt.z + (qz - eyeAt.z) * t;
      const y = eyeAt.y + (qy - eyeAt.y) * t;
      if (groundY((z - z0) / perLat, (x - x0) / perLon) > y + 0.002) return true;
    }
    return false;
  };
  /** How close a piece must be to be drawn whatever stands in between (5 km), and the points across it looked at. */
  const HIDE_BEYOND = 0.5;
  const HIDE_GRID = 4;
  const boxReach = (b: { minX: number; maxX: number; minZ: number; maxZ: number }, p: THREE.Vector3) =>
    Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));
  const hideBehindHills = (distance: number) => {
    const now = performance.now();
    if (now - lastHide < 200) {
      // Check again once the view has settled (frames are drawn on demand).
      if (!hidePending) {
        hidePending = true;
        setTimeout(() => {
          hidePending = false;
          requestRender();
        }, 220);
      }
      return;
    }
    lastHide = now;
    eyeAt.copy(camera.position);
    // Only worth it when looking across the land, not down on it.
    const across = (camera.position.y - controls.target.y) / distance < 0.5;
    for (const [lod, b] of occluded) {
      if (!across) {
        lod.visible = true;
        continue;
      }
      // Never the ground around the eye or under what it looks at: a tile
      // is kilometres wide, its corners can lie behind a ridge while the
      // camera stands on it, and the coarser maps leave a hole under it
      // (the hill at Jerusalén gone, and the sky seen through).
      if (boxReach(b, eyeAt) < HIDE_BEYOND || boxReach(b, controls.target) < HIDE_BEYOND) {
        lod.visible = true;
        continue;
      }
      const top = b.top * relief + 0.001;
      let hidden = true;
      for (let i = 0; i <= HIDE_GRID && hidden; i++)
        for (let j = 0; j <= HIDE_GRID && hidden; j++)
          hidden = blocked(b.minX + ((b.maxX - b.minX) * i) / HIDE_GRID, top, b.minZ + ((b.maxZ - b.minZ) * j) / HIDE_GRID);
      lod.visible = !hidden;
    }
  };
  /** For ?depurar: the pieces hidden now, and how many of them lie round the eye or the target (should be none). */
  const hiddenReport = () => {
    let hidden = 0;
    let near = 0;
    for (const [lod, b] of occluded) {
      if (!lod.parent || lod.visible) continue;
      hidden++;
      if (boxReach(b, camera.position) < HIDE_BEYOND || boxReach(b, controls.target) < HIDE_BEYOND) near++;
    }
    return { pieces: occluded.size, hidden, near };
  };
  let lastRoutes: Parameters<MapScene["setRoutes"]>[0] | null = null;
  /** `areas`: only the ground there changed (streamed tiles), at the same relief. */
  const setRelief = (k: number, areas?: THREE.Box3[]) => {
    // The view keeps looking at the same spot on the ground, and the camera
    // keeps its height above it.
    const t = controls.target;
    const lat = (t.z - z0) / perLat;
    const lon = (t.x - x0) / perLon;
    const dy = groundFull(lat, lon) * (k - relief);
    t.y += dy;
    camera.position.y += dy;
    // A flight on its way lands on the ground as it now is.
    if (flight) {
      flight.to.y += dy;
      flight.toTarget.y += dy;
      flight.from.y += dy;
      flight.fromTarget.y += dy;
    }
    relief = k;
    groundEpoch++;
    terrainGroup.scale.y = k;
    // The fields' terraces are drawn at heights in metres (farmland.ts).
    fieldUniforms.fieldMeters.value = 10000 / 7 / k;
    for (const place of places) {
      const position = placePosition.get(place.id)!;
      position.y = groundY(place.lat, place.lon);
      markers.get(place.id)?.object.position.setY(position.y + labelLift);
    }
    for (const f of featureLabels) f.object.position.setY(Math.max(0, groundY(f.feature.lat, f.feature.lon)) + labelLift);
    for (const l of [...modernLabels, ...borderLabels]) l.object.position.setY(Math.max(0, groundY(l.at[0], l.at[1])) + labelLift);
    cities.setRelief(k);
    labelsDirty = true;
    water.setRelief(k);
    regroundTowns(areas);
    if (lastRoutes) api.setRoutes(lastRoutes);
  };
  // Seas first, then lands, deserts, lakes and rivers.
  const FEATURE_RANK = { sea: 4, region: 3, desert: 2, lake: 1, river: 0 };

  // How each kind of name looks: read once from map.module.css through
  // elements made like the old DOM names (out of sight), so the pictures in
  // the atlas match the CSS.
  const lookOf = (build: () => [HTMLElement, HTMLElement]) => {
    const [root, target] = build();
    root.style.position = "absolute";
    root.style.visibility = "hidden";
    container.appendChild(root);
    const cs = getComputedStyle(target);
    const look = {
      font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
      size: parseFloat(cs.fontSize),
      line: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2,
      color: cs.color,
      background: cs.backgroundColor,
      spacing: parseFloat(cs.letterSpacing) || 0,
      upper: cs.textTransform === "uppercase",
      shadows: shadowsOf(cs.textShadow),
    };
    root.remove();
    return look;
  };
  type Look = ReturnType<typeof lookOf>;
  const looks = new Map<string, Look>();
  const look = (key: string, build: () => [HTMLElement, HTMLElement]) => {
    let l = looks.get(key);
    if (!l) looks.set(key, (l = lookOf(build)));
    return l;
  };
  const markerLook = (state: string) =>
    look(`marker|${state}`, () => {
      const b = document.createElement("button");
      b.className = styles.marker;
      b.dataset.state = state;
      b.dataset.label = "1";
      const l = document.createElement("span");
      l.className = styles.label;
      l.textContent = "x";
      b.append(l);
      return [b, l];
    });
  const spanLook = (cls: string, kind: string) =>
    look(`${cls}|${kind}`, () => {
      const s = document.createElement("span");
      s.className = cls;
      s.dataset.kind = kind;
      s.dataset.label = "1";
      s.textContent = "x";
      return [s, s];
    });
  const modernLook = (kind: string) =>
    look(`modern-text|${kind}`, () => {
      const s = document.createElement("span");
      s.className = styles.modern;
      s.dataset.kind = kind;
      const t = document.createElement("span");
      t.textContent = "x";
      s.append(t);
      return [s, t];
    });
  // Canvas shadows are in device pixels: scaled by the atlas's own scale.
  const withShadow = (ctx: CanvasRenderingContext2D, s: { color: string; x: number; y: number; blur: number } | null) => {
    const k = ctx.getTransform().a;
    ctx.shadowColor = s ? s.color : "transparent";
    ctx.shadowOffsetX = (s?.x ?? 0) * k;
    ctx.shadowOffsetY = (s?.y ?? 0) * k;
    ctx.shadowBlur = (s?.blur ?? 0) * k;
  };
  /** Text with its CSS shadows, the last listed drawn first (as CSS stacks them). */
  const shadowedText = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, l: Look) => {
    ctx.font = l.font;
    ctx.textBaseline = "middle";
    ctx.fillStyle = l.color;
    for (const s of [...l.shadows].reverse()) {
      withShadow(ctx, s);
      fillText(ctx, text, x, y, l.spacing);
    }
    withShadow(ctx, null);
    fillText(ctx, text, x, y, l.spacing);
  };
  // A place's name in its pill, by state (map.module.css .label).
  const pillSpec = (name: string, state: string): SpriteSpec => {
    const l = markerLook(state);
    const tw = textWidth(name, l.font, l.spacing);
    const pw = Math.ceil(tw) + 12;
    const ph = Math.round(l.line) + 2;
    return {
      w: pw + 4,
      h: ph + 4,
      draw(ctx) {
        withShadow(ctx, { color: "rgba(0,0,0,0.12)", x: 0, y: 1, blur: 2 });
        ctx.fillStyle = l.background;
        roundRect(ctx, 2, 1, pw, ph, 8);
        ctx.fill();
        withShadow(ctx, null);
        ctx.font = l.font;
        ctx.textBaseline = "middle";
        ctx.fillStyle = l.color;
        ctx.fillText(name, 8, 1 + ph / 2 + 0.5);
      },
    };
  };
  // The dot under a place's name, by state (.dot): 10 px, a white ring.
  const DOT_COLOR: Record<string, string> = { idle: "#a78bfa", past: "#7c3aed", active: "#f59e0b", selected: "#e11d48" };
  const DOT_SCALE: Record<string, number> = { active: 1.5, selected: 1.7 };
  const dotSpec = (state: string): SpriteSpec => ({
    w: 16,
    h: 16,
    draw(ctx) {
      withShadow(ctx, { color: "rgba(0,0,0,0.35)", x: 0, y: 1, blur: 3 });
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(8, 8, 5, 0, Math.PI * 2);
      ctx.fill();
      withShadow(ctx, null);
      ctx.fillStyle = DOT_COLOR[state] ?? DOT_COLOR.idle;
      ctx.beginPath();
      ctx.arc(8, 8, 3, 0, Math.PI * 2);
      ctx.fill();
    },
  });
  // Seas, rivers, lands and nations: text with shadows (.feature).
  const textSpec = (text: string, l: Look): SpriteSpec => {
    const t = l.upper ? text.toUpperCase() : text;
    const tw = Math.ceil(textWidth(t, l.font, l.spacing));
    const pad = 8;
    const h = Math.round(l.line) + pad * 2;
    return { w: tw + pad * 2, h, draw: (ctx) => shadowedText(ctx, t, pad, h / 2, l) };
  };
  // Today's names (.modern): a small mark and the name in its tag.
  const modernSpec = (name: string, kind: string): SpriteSpec => {
    const l = modernLook(kind);
    const plain = kind === "country" || kind === "territory" || kind === "sea" || kind === "lake";
    if (plain) return textSpec(name, l);
    const tw = Math.ceil(textWidth(name, l.font, l.spacing));
    const mark = kind === "capital" ? 9 : 7;
    const tagW = tw + 10;
    const tagH = Math.round(l.line) + 2;
    const w = mark + 4 + tagW + 4;
    const h = Math.max(tagH, mark) + 6;
    return {
      w,
      h,
      draw(ctx) {
        const cy = h / 2;
        withShadow(ctx, { color: "rgba(0,0,0,0.4)", x: 0, y: 1, blur: 2 });
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#ffffff";
        const mx = 2 + mark / 2;
        ctx.save();
        ctx.translate(mx, cy);
        if (kind === "landmark") ctx.rotate(Math.PI / 4);
        const r = mark / 2 + 1.5;
        if (kind === "capital") {
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          roundRect(ctx, -r, -r, r * 2, r * 2, kind === "landmark" ? 0 : 2);
          ctx.fill();
        }
        withShadow(ctx, null);
        ctx.fillStyle = kind === "capital" ? "#b91c1c" : kind === "landmark" ? "#0f766e" : "#334155";
        if (kind === "capital") {
          ctx.beginPath();
          ctx.arc(0, 0, mark / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          roundRect(ctx, -mark / 2, -mark / 2, mark, mark, kind === "landmark" ? 0 : 1.5);
          ctx.fill();
        }
        ctx.restore();
        const tx = mark + 6;
        ctx.fillStyle = l.background;
        roundRect(ctx, tx, cy - tagH / 2, tagW, tagH, 4);
        ctx.fill();
        ctx.font = l.font;
        ctx.textBaseline = "middle";
        ctx.fillStyle = l.color;
        fillText(ctx, name, tx + 5, cy + 0.5, l.spacing);
      },
    };
  };
  // Painted again once the page's fonts are in (the first pictures may have
  // been drawn with a fallback).
  void document.fonts?.ready.then(() => {
    if (disposed) return;
    looks.clear();
    labels.repaint();
    labelsDirty = true;
    requestRender();
  });

  // Which names to show: the most important first, and only where they don't
  // overlap a name already shown (a grid of the screen). Runs after each
  // frame, so zooming in reveals more names and zooming out keeps the map
  // readable. Names fade in and out as the CSS ones did.
  const RANK: Record<string, number> = { selected: 4, active: 3, past: 1, idle: 0, hidden: -1 };
  const projected = new THREE.Vector3();
  const grid = createScreenGrid();
  let lastLabels = 0;
  let hoverId: string | null = null;
  type Hit = { x0: number; y0: number; x1: number; y1: number; kind: "place" | "territory"; id: string; title: string };
  let hits: Hit[] = [];
  // A name behind a hill is hidden whole (and fades), not cut by the hill
  // pixel by pixel: the line from the eye to its point is checked against the
  // ground, each name a few times a second.
  const behindHill = new WeakMap<LabelAnchor, { hidden: boolean; at: number }>();
  const eyeLine = new THREE.Vector3();
  const hiddenByHill = (a: LabelAnchor, now: number) => {
    let c = behindHill.get(a);
    if (c && now - c.at < 150 + Math.random() * 100) return c.hidden;
    if (!c) behindHill.set(a, (c = { hidden: false, at: now }));
    c.at = now;
    const e = camera.position;
    const p = a.position;
    eyeLine.subVectors(p, e);
    c.hidden = false;
    for (let k = 1; k <= 9; k++) {
      const t = k / 10;
      const x = e.x + eyeLine.x * t;
      const z = e.z + eyeLine.z * t;
      const y = e.y + eyeLine.y * t;
      if (groundY((z - z0) / perLat, (x - x0) / perLon) > y + 0.0005) {
        c.hidden = true;
        break;
      }
    }
    return c.hidden;
  };
  // Placed again only when something about them changed (#18): the camera
  // (its matrices), the canvas size, a fade still running, or a change
  // marked by `labelsChanged` (states, the year, hover, relief, layers).
  // Otherwise last frame's quads stay as they are. A still camera re-places
  // them twice a second anyway, for the names a streamed hill now hides.
  const lastView = new Float32Array(32);
  let lastW = 0;
  let lastH = 0;
  let labelsFading = false;
  const viewUnchanged = (w: number, h: number) => {
    const e = camera.matrixWorld.elements;
    const p = camera.projectionMatrix.elements;
    let same = w === lastW && h === lastH;
    for (let i = 0; i < 16; i++) {
      if (lastView[i] !== e[i] || lastView[16 + i] !== p[i]) same = false;
      lastView[i] = e[i];
      lastView[16 + i] = p[i];
    }
    lastW = w;
    lastH = h;
    return same;
  };
  // The orders change only with the states, the year or the layers (all
  // marked), not with the camera: sorted then, not every frame.
  type Other = { f: ModernLabel | (typeof borderLabels)[number]; modern: boolean; kind: string; key: string };
  let markerOrder: [string, Marker][] = [];
  let otherOrder: Other[] = [];
  let featureOrder: { f: FeatureLabel; key: string }[] = [];
  const otherInfo = new WeakMap<object, Other>();
  const featureKey = new WeakMap<FeatureLabel, string>();
  const sortLabels = () => {
    markerOrder = [...markers.entries()].filter(([, m]) => m.object.visible).sort(([, a], [, b]) => RANK[a.state] === RANK[b.state] ? b.importance - a.importance : RANK[b.state] - RANK[a.state]);
    otherOrder = [...modernLabels.map((f) => ({ f, modern: true })), ...borderLabels.map((f) => ({ f, modern: false }))]
      .filter(({ f }) => f.object.visible)
      .sort((a, b) => b.f.rank - a.f.rank)
      .map(({ f, modern: isModern }) => {
        let o = otherInfo.get(f);
        if (!o) {
          const kind = f.object.element.dataset.kind ?? "nation";
          otherInfo.set(f, (o = { f, modern: isModern, kind, key: isModern ? `m|${f.name}|${kind}` : `n|${f.name}` }));
        }
        return o;
      });
    featureOrder = featureLabels
      .filter((f) => f.object.visible)
      .sort((a, b) => FEATURE_RANK[b.feature.kind] - FEATURE_RANK[a.feature.kind])
      .map((f) => {
        let key = featureKey.get(f);
        if (!key) featureKey.set(f, (key = `f|${f.feature.name}|${f.feature.kind}`));
        return { f, key };
      });
  };
  // The sprites' keys per marker and state, made once (not a string a name a frame).
  const markerKeys = new WeakMap<Marker, { state: string; pill: string; dot: string }>();
  const keysOf = (m: Marker) => {
    let k = markerKeys.get(m);
    if (!k || k.state !== m.state) markerKeys.set(m, (k = { state: m.state, pill: `p|${m.name}|${m.state}`, dot: `d|${m.state}` }));
    return k;
  };
  // The quads of a placing, drawn in reverse once all are known (the least
  // important first, so the important ones lie on top); reused, not made a frame.
  type Quad = { at: THREE.Vector3; s: Sprite; dx: number; dy: number; a: number; k: number };
  const quads: Quad[] = [];
  let quadCount = 0;
  const queue = (at: THREE.Vector3, s: Sprite, dx: number, dy: number, a: number, k = 1) => {
    let q = quads[quadCount];
    if (!q) quads.push((q = { at, s, dx, dy, a, k }));
    else {
      q.at = at;
      q.s = s;
      q.dx = dx;
      q.dy = dy;
      q.a = a;
      q.k = k;
    }
    quadCount++;
  };
  let sx = 0;
  let sy = 0;
  let sz = 0;
  const placeLabels = () => {
    const now = performance.now();
    const w = container.clientWidth;
    const h = container.clientHeight;
    const still = viewUnchanged(w, h);
    if (still && !labelsDirty && !labelsFading && now - lastLabels < 500) return;
    if (labelsDirty) sortLabels();
    labelsDirty = false;
    const dt = lastLabels ? Math.min(0.1, (now - lastLabels) / 1000) : 1;
    lastLabels = now;
    grid.reset(w, h);
    labels.begin();
    quadCount = 0;
    const nextHits: Hit[] = [];
    let fading = false;
    const fade = (cur: number, target: number, secs: number) => {
      const step = dt / secs;
      const next = target > cur ? Math.min(target, cur + step) : Math.max(target, cur - step);
      if (next !== target) fading = true;
      return next;
    };
    const screenOf = (p: THREE.Vector3) => {
      projected.copy(p).project(camera);
      sx = ((projected.x + 1) / 2) * w;
      sy = ((1 - projected.y) / 2) * h;
      sz = projected.z;
    };
    for (const [id, m] of markerOrder) {
      screenOf(m.object.position);
      const x = sx;
      const y = sy;
      const state = m.state;
      const keys = keysOf(m);
      const onScreen = sz < 1 && x > -50 && x < w + 50 && y > -20 && y < h + 20 && !hiddenByHill(m.object, now);
      const pill = labels.sprite(keys.pill, () => pillSpec(m.name, state));
      let show = onScreen;
      if (show && pill) show = grid.take([x - pill.w / 2 - 1, y - 34, x + pill.w / 2 + 1, y - 10]);
      const value = show ? "1" : "0";
      if (m.object.element.dataset.label !== value) m.object.element.dataset.label = value;
      m.alpha = fade(m.alpha, show || hoverId === id ? 1 : 0, 0.15);
      if (!onScreen) continue;
      const dot = labels.sprite(keys.dot, () => dotSpec(state));
      const ds = DOT_SCALE[state] ?? 1;
      const at = m.object.position;
      // As the CSS had it: the element's bottom at the point, moved 2 px
      // down; the 10 px dot at the bottom, the name 2 px above it. Queued
      // pill first: drawn in reverse, the dot goes under its name.
      if (pill && m.alpha > 0) queue(at, pill, 0, -10 - (pill.h - 4) / 2 - 1, m.alpha);
      if (dot) queue(at, dot, 0, -3, 1, ds);
      const title = m.object.element.title;
      nextHits.push({ x0: x - 7, y0: y - 10, x1: x + 7, y1: y + 4, kind: "place", id, title });
      if (pill && m.alpha > 0.5) nextHits.push({ x0: x - pill.w / 2, y0: y - 10 - (pill.h - 4), x1: x + pill.w / 2, y1: y - 10, kind: "place", id, title });
    }
    // The territories' names: clear from afar, faint down among the towns.
    const nation = 0.3 + 0.6 * THREE.MathUtils.smoothstep(camera.position.distanceTo(controls.target), 1.5, 6);
    for (const { f, modern: isModern, kind, key } of otherOrder) {
      screenOf(f.object.position);
      const x = sx;
      const y = sy;
      const sprite = isModern ? labels.sprite(key, () => modernSpec(f.name, kind)) : labels.sprite(key, () => textSpec(f.name, spanLook(styles.feature, "nation")));
      let show = sz < 1 && x > 0 && x < w && y > 0 && y < h && !hiddenByHill(f.object, now);
      if (show && sprite) show = grid.take([x - sprite.w / 2 + 2, y - 11, x + sprite.w / 2 - 2, y + 11]);
      const value = show ? "1" : "0";
      if (f.object.element.dataset.label !== value) f.object.element.dataset.label = value;
      f.alpha = fade(f.alpha, show ? 1 : 0, 0.2);
      if (sprite && f.alpha > 0) {
        queue(f.object.position, sprite, 0, 0, f.alpha * (isModern ? 1 : nation));
        const id = (f as { id?: string | null }).id;
        if (!isModern && territoriesOn && id && f.alpha > 0.5) nextHits.push({ x0: x - sprite.w / 2 + 6, y0: y - 9, x1: x + sprite.w / 2 - 6, y1: y + 9, kind: "territory", id, title: f.name });
      }
    }
    for (const { f, key } of featureOrder) {
      screenOf(f.object.position);
      const x = sx;
      const y = sy;
      const kind = f.feature.kind;
      const sprite = labels.sprite(key, () => textSpec(f.feature.name, spanLook(styles.feature, kind)));
      let show = sz < 1 && x > 0 && x < w && y > 0 && y < h && !hiddenByHill(f.object, now);
      if (show && sprite) show = grid.take([x - sprite.w / 2 + 2, y - 11, x + sprite.w / 2 - 2, y + 11]);
      const value = show ? "1" : "0";
      if (f.object.element.dataset.label !== value) f.object.element.dataset.label = value;
      f.alpha = fade(f.alpha, show ? 1 : 0, 0.2);
      const a = f.alpha * 0.9;
      if (sprite && a > 0) queue(f.object.position, sprite, 0, 0, a);
    }
    // The least important first, so the important ones lie on top.
    for (let i = quadCount - 1; i >= 0; i--) {
      const q = quads[i];
      labels.push(q.at, q.s, q.dx, q.dy, q.a, q.k);
    }
    labels.end();
    hits = labels.mesh.visible ? nextHits : [];
    labelsFading = fading;
    if (fading) requestRender();
  };
  // Hover and clicks on the names, picked against last frame's rectangles,
  // before the map's own picking (inspect.ts) sees them.
  const hitAt = (cx: number, cy: number) => {
    const r = renderer.domElement.getBoundingClientRect();
    const x = cx - r.left;
    const y = cy - r.top;
    let best: Hit | null = null;
    for (const hit of hits) if (x >= hit.x0 && x <= hit.x1 && y >= hit.y0 && y <= hit.y1 && (!best || (best.kind === "territory" && hit.kind === "place"))) best = hit;
    return best;
  };
  let overName = false;
  // When a name took the last tap: inspect.ts leaves it alone (the event goes
  // on, so the controls see the button go up too).
  let nameTap: PointerEvent | null = null;
  let downAt: { x: number; y: number; t: number } | null = null;
  const onNameMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const hit = hitAt(e.clientX, e.clientY);
    const id = hit?.kind === "place" ? hit.id : null;
    if (id !== hoverId) {
      hoverId = id;
      labelsDirty = true;
      requestRender();
    }
    if (hit) {
      overName = true;
      renderer.domElement.style.cursor = "pointer";
      renderer.domElement.title = hit.title;
      e.stopImmediatePropagation();
    } else if (overName) {
      overName = false;
      renderer.domElement.style.cursor = "";
      renderer.domElement.title = "";
    }
  };
  const onNameDown = (e: PointerEvent) => {
    downAt = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  };
  const onNameUp = (e: PointerEvent) => {
    if (!downAt || !e.isPrimary) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    const long = performance.now() - downAt.t > 600;
    downAt = null;
    if (moved > 6 || long) return;
    const hit = hitAt(e.clientX, e.clientY);
    if (!hit) return;
    nameTap = e;
    if (hit.kind === "place") pick(hit.id);
    else inspect.select({ type: "territory", id: hit.id });
  };
  const onNameLeave = () => {
    if (hoverId) {
      hoverId = null;
      labelsDirty = true;
      requestRender();
    }
  };
  renderer.domElement.addEventListener("pointermove", onNameMove);
  renderer.domElement.addEventListener("pointerdown", onNameDown);
  renderer.domElement.addEventListener("pointerup", onNameUp);
  renderer.domElement.addEventListener("pointerleave", onNameLeave);

  // --- Routes ---------------------------------------------------------------------
  const routeGroup = new THREE.Group();
  scene.add(routeGroup);

  // --- Cities: small 3D towns, as they were in the year shown ---------------------
  // The map's projection is linear: back from world x/z to longitude/latitude.
  const [x0, z0] = terrain.project(0, 0);
  const perLon = terrain.project(0, 1)[0] - x0;
  const perLat = terrain.project(1, 0)[1] - z0;
  setGpuBlocks(gpu.blockNodeMaterial as unknown as () => THREE.Material);
  const cities = createCities(
    {
      scene,
      project: terrain.project,
      // At full relief: the towns apply the current factor themselves.
      groundAt: (x, z) => groundFull((z - z0) / perLat, (x - x0) / perLon),
      waterAt: (x, z) => {
        const lat = (z - z0) / perLat;
        const lon = (x - x0) / perLon;
        return terrain.waterAt(terrain.heightAt(lat, lon), lat, lon);
      },
    },
    places
  );
  disposables.push(cities);

  // --- Roads of each era, painted into the ground (roads.ts) --------------------
  // Round a walled town, and inside one its own streets (towns, below).
  let townsToPaint: () => PaintTown[] = () => [];
  const roads = createRoads(terrain.project, terrain.meta.regions.wide, terrain.meta.regions.detail, work, { renderer, gpuMaterial: () => gpu.roadMaskNodeMaterial() as unknown as THREE.Material }, () => townsToPaint());
  roads.setVisible(true);
  disposables.push(roads);
  // The territories of each era, painted the same way (territories.ts);
  // their names are labels, above.
  // The next story step's files, fetched ahead while this one plays (#27):
  // its ground tiles around the place (fine and ultra, 3×3 each; the centre
  // alone of each on phones) and its characters' models. Only into the
  // HTTP cache (the names carry a hash), nothing built: no memory held.
  let prefetch: WorkHandle | null = null;
  const prefetched = new Set<string>();
  const tilesAround = (region: FineRegion | undefined, lat: number, lon: number) => {
    if (!region) return [];
    const x = (((lon - region.lon[0]) / (region.lon[1] - region.lon[0])) * region.width) / region.tile;
    const y = (((region.lat[1] - lat) / (region.lat[1] - region.lat[0])) * region.height) / region.tile;
    const reach = BUDGET.tier === "low" ? 0 : 1;
    const out: string[] = [];
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const file = region.tiles[`${Math.floor(x) + dx}-${Math.floor(y) + dy}`];
        if (file) out.push(file);
      }
    return out;
  };
  function* prefetchSteps(step: StoryStep) {
    const [lat, lon] = step.to;
    const files = [...tilesAround(meta.regions.fine, lat, lon), ...tilesAround(meta.regions.ultra, lat, lon), ...charactersOf(step.people, step.year).flatMap((id) => MODELS[id]?.files.slice(0, 2) ?? [])];
    for (const file of files) {
      if (prefetched.has(file)) continue;
      prefetched.add(file);
      // Read to the end (as a blob, off the JS heap), so the whole file is in the cache.
      void fetch(file, { priority: "low" } as RequestInit)
        .then((r) => r.blob())
        .catch(() => prefetched.delete(file));
      yield "prefetch";
    }
  }
  let bordersYear: WorkHandle | null = null;
  let citiesYear: WorkHandle | null = null;
  const borders = createTerritories(terrain.project, terrain.meta.regions.wide, terrain.meta.regions.detail);
  borders.setVisible(true);
  disposables.push(borders);

  // --- Water: the sea and the lakes as their own surfaces (water.ts) -------------
  // Meshes that follow the camera, with FFT waves (webgpu/water.ts).
  const waterContext: WaterContext = {
    project: terrain.project,
    wide: terrain.meta.regions.wide,
    detail: terrain.meta.regions.detail,
    depthAt: (lat, lon) => {
      const h = terrain.heightAt(lat, lon);
      if (!terrain.waterAt(h, lat, lon)) return 0;
      // The lakes' depth isn't in the data (it records their surface).
      return inRiftAt(lat, lon) ? 150 : Math.max(6, -h);
    },
    lakeY: (meters) => terrain.yRift(meters),
    rift: RIFT,
  };
  const water = gpu.createGpuWater({ ...waterContext, renderer, camera, groundAt: (x, z) => groundFull((z - z0) / perLat, (x - x0) / perLon), environment: () => scene.environment, horizon: fog.color, hour: () => sky.hour });
  scene.add(water.group);
  disposables.push(water);
  water.setRelief(relief);

  // [gi hook, row 48] The light of the land (webgpu/gi.ts): sky visibility and
  // irradiance probes from the heights round the camera, in a worker.
  const surfaceAt = (x: number, z: number) => {
    const lat = (z - z0) / perLat;
    const lon = (x - x0) / perLon;
    if (!terrain.waterAt(terrain.heightAt(lat, lon), lat, lon)) return null;
    if (!inRiftAt(lat, lon)) return 0;
    const lake = LAKES.find((l) => lat > l.lat[0] && lat < l.lat[1] && lon > l.lon[0] && lon < l.lon[1]);
    return lake ? terrain.yRift(lake.level) * relief + LAKE_RAISE : null;
  };
  const gi = gpu.createGi({ groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon), surfaceAt, work, requestRender: () => requestRender(), keyLight: sky.keyLight as unknown as Parameters<typeof gpu.createGi>[0]["keyLight"] });
  disposables.push(gi);
  // [reflections hook, row 48] The water's mirror of the land and buildings (webgpu/reflections.ts).
  // The water under the view: the sea or a lake, else Babilonia's river (babylon.ts) when it is drawn near.
  let riverSurface: ((x: number, z: number) => number | null) | null = null; // set with babylonRiver, below
  const mirrorPlane = (x: number, z: number) => surfaceAt(x, z) ?? riverSurface?.(x, z) ?? null;
  const reflections = gpu.createReflections({
    renderer,
    scene: scene as unknown as Parameters<typeof gpu.createReflections>[0]["scene"],
    camera: camera as unknown as Parameters<typeof gpu.createReflections>[0]["camera"],
    plane: () => mirrorPlane(controls.target.x, controls.target.z) ?? mirrorPlane(camera.position.x, camera.position.z),
    // Read at draw time (made below).
    models: { cullFor: (c) => gpuModels.cullFor(c as unknown as THREE.Camera) },
  });
  disposables.push(reflections);

  // --- Real-size towns and the 3D models ----------------------------------------
  const gpuModels = gpu.createGpuModels(scene, camera, renderer, () => requestRender(), work, (object, into) => {
    // In the chain of warms, one at a time; frames go on meanwhile. A
    // level's fade draws (the view's), or a card bake (`into` its target).
    const run = () => (disposed || !post ? undefined : post.warm(object as never, undefined, false, (into ?? null) as never));
    warmChain = warmChain.then(run, run);
    return warmChain;
  });
  const models = gpuModels;
  // [crowds hook, #13] The towns' crowds stepped on the GPU (webgpu/crowd.ts); `?gente=cpu` on the CPU as before.
  // --- Feet on hills: the ground round the camera (webgpu/models.ts) --------------
  // People near the camera set their feet on the ground as drawn: a grid of
  // it 120 m across round the camera (crowdGround.ts, the drawn terrain's
  // own vertices), made again when the camera has gone 25 m or the ground
  // changed (tiles, pads, the relief).
  let footAt: { x: number; z: number; epoch: number } | null = null;
  let footMaking: WorkHandle | null = null;
  const footGround = () => {
    const cam = camera.position;
    const lat = (cam.z - z0) / perLat;
    const lon = (cam.x - x0) / perLon;
    if (cam.y - groundY(lat, lon) > 400 * METER) {
      footMaking?.cancel();
      footMaking = null;
      if (footAt) gpuModels.setFootGround(null);
      footAt = null;
      return;
    }
    if (footMaking || (footAt && footAt.epoch === groundEpoch && Math.hypot(cam.x - footAt.x, cam.z - footAt.z) < 25 * METER)) return;
    const at = { x: cam.x, z: cam.z, epoch: groundEpoch };
    const half = 60 * METER;
    const k = relief;
    footMaking = work.add(
      "foot ground",
      (function* () {
        const g = yield* groundPatchSteps({
          meta: terrain.meta,
          project: terrain.project,
          groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
          relief: k,
          center: [at.x, at.z],
          box: { minX: at.x - half, minZ: at.z - half, maxX: at.x + half, maxZ: at.z + half },
          seed: 7,
        });
        footMaking = null;
        // The relief moved on meanwhile: made again next frame.
        if (k !== relief) return;
        const heights = g.heights.map((h) => h * k);
        gpuModels.setFootGround({ x0: at.x + g.x0, z0: at.z + g.z0, dx: g.dx, dz: g.dz, cols: g.cols, rows: g.rows, heights });
        footAt = at;
      })(),
      { priority: 1 }
    );
  };
  const gpuCrowds = params.get("gente") === "cpu" ? undefined : gpu.createGpuCrowds(gpuModels.driven, { requestRender: () => requestRender(), contact: () => contact?.driven ?? null });
  if (gpuCrowds) disposables.push(gpuCrowds);
  // New draws (a model kind's when its file arrives; a year's town walls,
  // great buildings and blocks; the journeys' lines) have their pipelines made (compileAsync, all that came
  // together) before they are first drawn, instead of one by one inside the
  // frame that draws them: a year change made ~30 there, a 1.1-1.8 s frame
  // on the phone proxy. They wait hidden meanwhile; the frames go on (an
  // unheld warm: post.warm's `hold` false). Only while nobody steers the
  // view (the controls, a flight, a shot; a story's own flights and shots
  // excepted): then they show at once, compiled as drawn. The camera nudged up or down by the ground under it
  // (keepToGround) doesn't count: at a year change the courts and pads
  // change under it for seconds. A draw waits at most WARM_DRAWS_FOR.
  const WARM_DRAWS_FOR = 1500;
  const seenDraws = new WeakSet<THREE.Object3D>();
  // Each watched parent's child count and last child (a mesh swapped for a new one keeps the count).
  const drawCounts = new Map<THREE.Object3D, [number, THREE.Object3D | undefined]>();
  const waitingDraws = new Map<THREE.Object3D, { since: number; visible: boolean }>();
  let drawsWarming = false;
  // Steered by someone: the controls held (and their glide after), a flight, a shot.
  let steering = false;
  let steeredAt = 0;
  controls.addEventListener("start", () => (steering = true));
  controls.addEventListener("end", () => {
    steering = false;
    steeredAt = performance.now();
  });
  // For checking (scene.debug().drawWarm): new draws warmed before shown,
  // and those that came while the view was steered (compiled as drawn).
  const drawWarm = { warmed: 0, batches: 0, moving: 0, timedOut: 0 };
  const drawable = (o: THREE.Object3D) => (o as THREE.Mesh).isMesh === true;
  const warmNewDraws = (now: number) => {
    // The models' draws, the towns' meshes and the journeys' lines. Not the
    // scene's other children: a ground piece's material draws the road mask
    // when compiled (its updateBefore), which inside a compile step went to
    // the pass's outputs and broke the mask's pipeline.
    // [story hitch] And Babilonia's river, built when the view first comes near it.
    for (const parent of [models.group, towns.group, routeGroup, babylonRiver.group]) {
      const kids = parent.children;
      const seen = drawCounts.get(parent);
      if (seen && kids.length === seen[0] && kids[kids.length - 1] === seen[1]) continue;
      drawCounts.set(parent, [kids.length, kids[kids.length - 1]]);
      // Those there by the end of the first warm are its (or are drawn as before).
      const quiet = firstWarm === "done" && now - steeredAt > 1000 && !steering && !walking && (storyRunning || (!flight && !cinema.directing));
      for (const k of kids)
        if (!seenDraws.has(k)) {
          seenDraws.add(k);
          if (!drawable(k)) continue;
          if (quiet) waitingDraws.set(k, { since: now, visible: k.visible });
          else drawWarm.moving++;
        }
    }
    if (!waitingDraws.size) return;
    // Steered, a removed draw or a wait too long: shown now, compiled as drawn.
    // A story's own flights and shots don't count: what it brings (its
    // people's models, the year's towns, Babilonia's river) comes far off
    // or in its first seconds, and waits hidden for its warm (at most
    // WARM_DRAWS_FOR) rather than stopping the frame while it compiles
    // (hitch «story»: 18 pipelines made in its frames, 5 its people's).
    const moving = steering || now - steeredAt < 300 || walking || (!storyRunning && (!!flight || cinema.directing));
    for (const [d, w] of waitingDraws)
      if (moving || !d.parent || now - w.since > WARM_DRAWS_FOR) {
        if (!drawsWarming || moving) drawWarm.timedOut++;
        d.visible = w.visible;
        waitingDraws.delete(d);
      }
    // Hidden each frame after their own parts have set them (the models set theirs every frame).
    for (const [d, w] of waitingDraws) {
      if (d.visible) w.visible = true;
      d.visible = false;
    }
    if (drawsWarming || !waitingDraws.size) return;
    drawsWarming = true;
    // One compile for all that came, in the layer they are drawn in (the
    // draws on screen find their pipelines made at once), the new ones shown
    // for the moment of the walk; started after this frame, not inside its
    // render.
    const batch = [...waitingDraws.keys()];
    drawWarm.batches++;
    drawWarm.warmed += batch.length;
    const showBatch = () => {
      const culled = batch.map((d) => d.frustumCulled);
      for (const d of batch) {
        d.visible = true;
        d.frustumCulled = false;
      }
      return () =>
        batch.forEach((d, i) => {
          d.visible = false;
          d.frustumCulled = culled[i];
        });
    };
    // Walked by layer: the models', the towns' or the lines' group whole.
    const layers = [...new Set(batch.map((d) => d.parent!))];
    // [reflections hook, row 48] Those the water's mirror draws (houses, great
    // buildings, boats, masonry), for its pass too.
    const mirrored = !!reflections && batch.some((d) => (d.userData.reflect ?? ((d as THREE.Mesh).material as THREE.Material)?.userData?.reflect) === true);
    requestAnimationFrame(() => {
      void Promise.all([...layers.map((layer) => warm(layer, showBatch, false)), ...(mirrored ? layers.map((layer) => warm(layer, showBatch, false, true)) : [])]).finally(() => {
        for (const d of batch) {
          const w = waitingDraws.get(d);
          if (w) d.visible = w.visible;
          waitingDraws.delete(d);
        }
        drawsWarming = false;
        requestRender();
      });
    });
  };
  prof.setExtra(gpuModels.stats);
  // The stops of the Éxodo get Israel's own camp (camp.ts), only while Israel is there.
  const NOT_TOWNS = new Set(["ararat", "egipto", "gosen", "mar-rojo", "sinai", "hor", "nebo", "betania-jordan", "malta", "bellos-puertos", "mara", "elim", "sucot-egipto", "sitim", "guilgal", "basan", "eden", "ayalon", "bet-horon", "carmelo" /* [tales hook: Elías on the Carmelo, a ridge] */]);
  const CAMPS = new Set(["madian"]);
  // A Midianite herders' camp while Madián is heard of: from the traders who
  // bought José (Génesis 37:28, about 1750 a.E.C.) to the days of the Judges,
  // after Gedeón (Jueces 8:28).
  const CAMP_YEARS: Record<string, [number, number]> = { madian: [-1750, -1117] };
  const VILLAGES = new Set(["nazaret", "cana", "capernaum", "betania", "penuel", "dotan", "cades"]);
  // Israel's own towns: Israelite houses after the conquest (Canaanite before).
  const ISRAEL = new Set(["siquem", "betel", "hebron", "beer-seba", "jerusalen", "penuel", "belen", "dotan", "jerico", "nazaret", "cana", "capernaum", "betania"]);
  // Inside Israel's camp (camp.ts, made below): no trees, grass or stones among the tents.
  let campContains = (x: number, z: number) => (void x, void z, false);
  const towns = createTowns({
    scene,
    work,
    gpu: {
      wall: () => gpu.wallNodeMaterial() as unknown as { material: THREE.Material; since: { value: number } },
      monument: () => gpu.masonryNodeMaterial(METER, { dressed: true }) as unknown as THREE.Material,
    },
    shadows: !!shadows,
    crowds: gpuCrowds, // [crowds hook, #13]
    project: terrain.project,
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    baseGroundAt: (x, z) => groundOf((z - z0) / perLat, (x - x0) / perLon, true) * relief,
    // Pads come at the current relief, their limit in metres; they are kept at full relief.
    padsKept: (pads) => pads.map((p) => ({ ...p, y: p.y / relief, limit: terrain.yRift(p.limit) })),
    setPads: (id, pads) => {
      const kept = pads.map((p) => ({ ...p, y: p.y / relief, limit: terrain.yRift(p.limit) }));
      if (kept.length) padsByTown.set(id, kept);
      else padsByTown.delete(id);
      updatePads();
      return kept;
    },
    roads: () => roads.lines(),
    // [towns worker hook, package 3] The ground for the towns' worker to copy (townGround.ts).
    ground: () => ({ meta: terrain.meta, wide: terrain.wideHeights, detail: terrain.detailHeights, relief, ultra: ultraGrounds, fine: fineGrounds }),
    keepPads: (pads) => {
      padsByTown.clear();
      for (const [id, list] of pads) if (list.length) padsByTown.set(id, list);
      updatePads();
    },
    centerOf: (id) => {
      const p = places.find((q) => q.id === id);
      return p ? [p.lat, p.lon] : undefined;
    },
    unproject: (x, z) => [(z - z0) / perLat, (x - x0) / perLon],
    waterAt: (x, z) => {
      const lat = (z - z0) / perLat;
      const lon = (x - x0) / perLon;
      return terrain.waterAt(terrain.heightAt(lat, lon), lat, lon);
    },
    // Mountains, seas and regions get no town; the camps of the wilderness
    // get tents; the villages are open, without walls.
    places: places
      .filter((p) => !NOT_TOWNS.has(p.id))
      .map((p) => ({
        id: p.id,
        lat: p.lat,
        lon: p.lon,
        from: CAMP_YEARS[p.id]?.[0] ?? p.from ?? undefined,
        until: CAMP_YEARS[p.id]?.[1] ?? p.until ?? undefined,
        size: sizeOf(p.id, 0),
        style: styleOf(p.id),
        israel: ISRAEL.has(p.id),
        open: CAMPS.has(p.id) ? ("camp" as const) : VILLAGES.has(p.id) ? ("village" as const) : undefined,
        fate: p.fate,
      })),
  });
  // Trees and plants near the camera, where they grow (vegetation.ts).
  const kindPixels = (canvas: HTMLCanvasElement) => canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  const kinds = [
    { r: terrain.meta.regions.detail, img: kindPixels(built.detailKind) },
    { r: terrain.meta.regions.wide, img: kindPixels(built.wideKind) },
  ];
  const landAt = (lat: number, lon: number) => {
      for (const { r, img } of kinds) {
        if (lon < r.lon[0] || lon > r.lon[1] || lat < r.lat[0] || lat > r.lat[1]) continue;
        const px = Math.min(img.width - 1, Math.floor(((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * img.width));
        const py = Math.min(img.height - 1, Math.floor(((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * img.height));
        const o = (py * img.width + px) * 4;
        const b = img.data[o + 2] / 255;
        return { water: img.data[o] > 20 || img.data[o + 1] > 120, green: Math.max(0, (b - 0.5) * 2), sand: Math.max(0, (0.5 - b) * 2), height: terrain.heightAt(lat, lon) };
      }
      return { water: true, green: 0, sand: 0, height: 0 };
  };
  // The same, read bilinearly: the ecology's fields are smooth (no squares
  // the size of the photo's pixels).
  const landSmooth = (lat: number, lon: number) => {
    for (const { r, img } of kinds) {
      if (lon < r.lon[0] || lon > r.lon[1] || lat < r.lat[0] || lat > r.lat[1]) continue;
      const fx = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * img.width - 0.5;
      const fy = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * img.height - 0.5;
      const x0 = Math.max(0, Math.min(img.width - 2, Math.floor(fx)));
      const y0 = Math.max(0, Math.min(img.height - 2, Math.floor(fy)));
      const tx = Math.max(0, Math.min(1, fx - x0));
      const ty = Math.max(0, Math.min(1, fy - y0));
      let green = 0;
      let sand = 0;
      let water = 0;
      for (const [dx, dy, w] of [
        [0, 0, (1 - tx) * (1 - ty)],
        [1, 0, tx * (1 - ty)],
        [0, 1, (1 - tx) * ty],
        [1, 1, tx * ty],
      ]) {
        const o = ((y0 + dy) * img.width + x0 + dx) * 4;
        const b = img.data[o + 2] / 255;
        green += Math.max(0, (b - 0.5) * 2) * w;
        sand += Math.max(0, (0.5 - b) * 2) * w;
        water += (img.data[o] > 20 || img.data[o + 1] > 120 ? 1 : 0) * w;
      }
      return { green, sand, water };
    }
    return { green: 0, sand: 0, water: 1 };
  };
  // The land's ecology (ecology.ts): moisture, slope, hollows, water, use.
  const ecology = createEcology({
    unproject: (x, z) => [(z - z0) / perLat, (x - x0) / perLon],
    // Metres as the mesh has them (7× over units of 10 km).
    heightAt: (x, z) => (groundFull((z - z0) / perLat, (x - x0) / perLon) * 10000) / 7,
    fineAt: (x, z) => {
      const lat = (z - z0) / perLat;
      const lon = (x - x0) / perLon;
      for (const g of ultraGrounds.list) if (g.at(lat, lon) != null) return true;
      for (const g of fineGrounds.list) if (g.at(lat, lon) != null) return true;
      return false;
    },
    land: landSmooth,
    inRift: inRiftAt,
    landData: kinds, // [plants worker hook, #28]
  });
  // The parcels round the towns of the year (farmland.ts), painted on the ground.
  // The Éufrates through Babilonia, its moat, bridge, and the canal of 539
  // a.E.C. (babylon.ts): the ground there is too coarse to hold them.
  const babylonRiver = createBabylonRiver({
    scene,
    project: terrain.project,
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    // [reflections hook, row 48] The city mirrored in the river.
    waterMaterial: (stock) => gpu.mirrorWaterMaterial(stock as unknown as Parameters<typeof gpu.mirrorWaterMaterial>[0]) as unknown as THREE.Material,
  });
  riverSurface = babylonRiver.surfaceAt; // [reflections hook, row 48]
  disposables.push(babylonRiver);
  const farmland = createFarmland({
    ecology,
    groundFull: (x, z) => groundFull((z - z0) / perLat, (x - x0) / perLon),
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    inCamp: (x, z) => campContains(x, z) || babylonRiver.keepOut(x, z),
    project: terrain.project,
  });
  disposables.push(farmland);
  // [countryside hook, row 29] People and animals at work in the fields round the towns (countryside.ts).
  const countryside = createCountryside({ farmland, groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon), project: terrain.project, isLake: (x, z) => inRiftAt((z - z0) / perLat, (x - x0) / perLon) && terrain.waterAt(terrain.heightAt((z - z0) / perLat, (x - x0) / perLon), (z - z0) / perLat, (x - x0) / perLon), ecology, camera });
  // The terraces' stone walls near the camera (farmland.ts), with the masonry surface.
  const terraceMaterial = gpu.masonryNodeMaterial(METER) as unknown as THREE.Material;
  let terraceMesh: THREE.Mesh | null = null;
  let terraceAt = { x: Infinity, z: Infinity, version: -1, relief: -1 };
  const terraceWalls = (target: THREE.Vector3, distance: number) => {
    const on = distance < 0.08 && !today;
    if (on && Math.hypot(target.x - terraceAt.x, target.z - terraceAt.z) < 0.012 && terraceAt.version === farmland.version() && terraceAt.relief === relief) return false;
    if (!on && !terraceMesh) return false;
    if (terraceMesh) {
      scene.remove(terraceMesh);
      terraceMesh.geometry.dispose();
      terraceMesh = null;
    }
    terraceAt = on ? { x: target.x, z: target.z, version: farmland.version(), relief } : { x: Infinity, z: Infinity, version: -1, relief: -1 };
    const g = on ? farmland.terraceWalls(target.x, target.z, 0.05) : null;
    if (g) {
      terraceMesh = new THREE.Mesh(g, terraceMaterial);
      // The terraces' walls shade the step below at a low sun (webgpu/shadows.ts).
      terraceMesh.castShadow = terraceMesh.receiveShadow = !!shadows;
      scene.add(terraceMesh);
    }
    return true;
  };
  disposables.push({ dispose: () => (terraceMesh?.geometry.dispose(), terraceMaterial.dispose()) });
  // The lakes as drawn: where the ground lies under a lake's surface (half a
  // metre over its level, LAKE_RAISE) nothing grows. The ecology's own test
  // (lakes.ts underLake, on its heights) missed tamarisks off Capernaúm,
  // whose ground as drawn lies lower than the ecology's samples there.
  const underLake = (x: number, z: number) => {
    const lat = (z - z0) / perLat;
    const lon = (x - x0) / perLon;
    for (const l of LAKES) if (lat >= l.lat[0] && lat <= l.lat[1] && lon >= l.lon[0] && lon <= l.lon[1]) return groundY(lat, lon) < terrain.yRift(l.level) * relief + LAKE_RAISE + 0.1 * METER;
    return false;
  };
  const vegetation = createVegetation({
    ecology,
    farmland,
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    inTown: (x, z) => towns.contains(x, z) || campContains(x, z) || underLake(x, z),
    // The GPU picks the copies (webgpu/models.ts). ?bosques=0|1 to measure.
    far: params.has("bosques") ? params.get("bosques") !== "0" : true,
    frame: [x0, z0, perLat, perLon], // [plants worker hook, #28]
  });
  disposables.push(vegetation); // [plants worker hook, #28]
  // What the grass, the ground cover and the flowers read: the ecology's
  // fields and the farmland, so they agree with the trees and the fields.
  const smoothstep = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);
  const noPlants = (x: number, z: number) => towns.contains(x, z) || campContains(x, z);
  // Nothing grows on a way (roads.ts paths: as painted, round the towns).
  const noCover = (x: number, z: number) => noPlants(x, z) || ecology.roadDistance(x, z) < 5 * METER;
  // Grass: thicker where moist (hollows, north slopes, near water), thin on
  // sand and steep rock, little under the Lebanon's cedars; in fields the
  // crops stand instead, weeds under olives and vines, a green fallow.
  const grassAt = (x: number, z: number) => {
    if (noPlants(x, z)) return 0;
    const f = ecology.sample(x, z);
    if (f.water > 0.5) return 0;
    let d = Math.max(0, Math.min(0.95, 0.2 + f.moist * 0.95 - f.sand * 0.8)) * (1 - smoothstep(0.45, 0.8, f.slope) * 0.6);
    d *= 1 - 0.6 * smoothstep(1250, 1600, f.h) * smoothstep(33.2, 33.4, f.lat);
    const c = farmland.cropAt(x, z);
    if (c.cover > 0) {
      const k = c.kind;
      const want = k === CROP.fallow ? 0.9 : k === CROP.ploughed ? 0.03 : k === CROP.olive || k === CROP.vine || k === CROP.orchard ? 0.5 : 0.06;
      d += (want - d) * smoothstep(0.2, 0.7, c.cover);
    }
    // Trodden bare along the roads.
    // None on the ways: they are painted some 4.5 m to each side of their
    // middle (roads.ts), thinning in over the next two metres.
    d *= smoothstep(4.5 * METER, 6.5 * METER, ecology.roadDistance(x, z));
    return d;
  };
  // Wildflowers and grass on the ground right around the camera (flora.ts):
  // in moist open meadows, the fallow, not in the tilled fields.
  const flora = createFlora({
    meadowAt: (x, z) => {
      const f = ecology.sample(x, z);
      const c = farmland.cropAt(x, z);
      const open = c.kind === CROP.fallow ? 1 : 1 - smoothstep(0.1, 0.5, c.cover);
      return { green: Math.min(1, f.moist * 1.2 - f.sand) * open, water: f.water > 0.5 };
    },
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    inTown: noCover,
    gpu: gpu.floraNodeMaterial,
  });
  scene.add(flora.mesh);
  disposables.push(flora);
  // Grass blades on the land around the camera, and the crops' stalks, when it is down low (grass.ts).
  const grass = createGrass({
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    densityAt: grassAt,
    cropAt: (x, z) => {
      const c = farmland.cropAt(x, z);
      if (c.cover <= 0.01 || noPlants(x, z) || ecology.roadDistance(x, z) < 5 * METER) return { density: 0, height: 0, r: 0, g: 0, b: 0 };
      const look = cropLook(c.kind, fieldUniforms.fieldSeason.value, c.seed);
      if (!look) return { density: 0, height: 0, r: 0, g: 0, b: 0 };
      return { ...look, density: look.density * smoothstep(0.25, 0.7, c.cover) };
    },
    gpu: gpu.grassNodeMaterial,
  });
  scene.add(grass.mesh);
  disposables.push(grass);
  // Stones and low shrubs on the bare land around the camera (groundCover.ts):
  // shrubs where the scrub is (moist but not wooded), none in tilled fields.
  const cover = createGroundCover({
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    landAt: (x, z) => {
      const f = ecology.sample(x, z);
      const c = farmland.cropAt(x, z);
      return { green: Math.min(1, f.moist * 1.1), sand: f.sand, water: f.water > 0.5, open: 1 - smoothstep(0.15, 0.6, c.cover) };
    },
    inTown: noCover,
    gpu: gpu.coverNodeMaterial,
  });
  scene.add(cover.group);
  // WebGPU shadows (webgpu/shadows.ts): grass, crops, stones, shrubs and
  // flowers receive; the crops' stalks and the stones and shrubs also cast.
  if (shadows) {
    for (const g of [grass.mesh, cover.group, flora.mesh])
      g.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return;
        o.receiveShadow = true;
        o.castShadow = g === cover.group || !!o.userData.casts;
      });
  }
  disposables.push(cover);
  // Particles: the stories' dust, fire and spray, and smoke from the towns (vfx.ts).
  const vfx = createVfx(scene, gpu.vfxNodeMaterial);
  // Things breaking apart in the stories (debris.ts).
  const debris = createDebris(scene, gpu.masonryNodeMaterial);
  disposables.push(debris);
  disposables.push(vfx);
  // Israel's camp in the wilderness (camp.ts), where and when the people were there.
  let campChanged = (ground: boolean) => void ground;
  const camp = createCamp({
    scene,
    camera,
    project: terrain.project,
    unproject: (x, z) => [(z - z0) / perLat, (x - x0) / perLon],
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    drawnGround,
    placeAt: (id) => {
      const p = places.find((q) => q.id === id);
      return p ? [p.lat, p.lon] : undefined;
    },
    vfx,
    changed: (ground) => campChanged(ground),
    points: (g, m) => gpu.pointSprites(g as never, m as never) as unknown as THREE.Mesh,
    work,
  });
  campContains = (x, z) => camp.contains(x, z);
  disposables.push(camp);
  let lastCamp = performance.now() / 1000;
  let hearthKey = "";
  let hearthStops: (() => void)[] = [];
  const lightHearths = () => {
    const list = towns.hearths();
    const key = list.map((h) => `${h.x.toFixed(4)},${h.z.toFixed(4)}`).join(";");
    if (key === hearthKey) return;
    hearthKey = key;
    for (const stop of hearthStops) stop();
    hearthStops = list.flatMap((h) => {
      const at = new THREE.Vector3(h.x, groundY((h.z - z0) / perLat, (h.x - x0) / perLon) + (h.camp ? 0.3 : 3.5) * 0.0001, h.z);
      return h.camp ? [vfx.source("fire", at, 14, 0.6, 1), vfx.source("smoke", at, 2, 0.5, 1.5)] : [vfx.source("smoke", at, 0.6, 0.3, 1)];
    });
  };
  let lastVfx = performance.now() / 1000;
  let townModels: import("./models").ModelInstance[] = [];

  // --- Sounds of the land (ambience.ts) ------------------------------------------
  const ambience = createAmbience();
  disposables.push(ambience);
  // The stories' music (score.ts), with the land's sounds stepping back under it.
  const score = createScore((level) => ambience.under(level));
  disposables.push(score);
  // The weather (weather.ts, weatherView.ts): the month, rain, storms, mist, dust, snow.
  const weatherFx = createWeatherScene({
    scene,
    camera,
    fog,
    latLon: (x, z) => [(z - z0) / perLat, (x - x0) / perLon],
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    gpu: gpu as unknown as Parameters<typeof createWeatherScene>[0]["gpu"],
    grass: grass.heights,
    graphics,
    onSeason: () => {
      grass.reground();
      requestRender();
    },
    requestRender: () => requestRender(),
    play: (name, volume) => void ambience.play(name, volume),
  });
  disposables.push(weatherFx);
  let lastListen = 0;
  let heard: import("./ambience").Levels = {};
  let lastPart = 0;
  const listen = (distance: number, seconds: number) => {
    // The sea opening and closing in the Exodus story.
    const part = storyUniforms.partAmount.value;
    if (part > 0.02 && lastPart <= 0.02) ambience.play("seaOpens");
    if (part < lastPart - 0.01 && lastPart > 0.9) ambience.play("seaCloses", 0.8);
    lastPart = part;
    if (seconds - lastListen < 0.3) return;
    lastListen = seconds;
    // What lies around the point the camera looks at: a 5×5 sample over an
    // area that grows with the height.
    const t = controls.target;
    const step = Math.max(0.004, distance * 0.25);
    let sea = 0;
    let lake = 0;
    let river = 0;
    let green = 0;
    let sand = 0;
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const x = t.x + i * step;
        const z = t.z + j * step;
        const lat = (z - z0) / perLat;
        const lon = (x - x0) / perLon;
        const l = landAt(lat, lon);
        if (l.water) {
          if (!inRiftAt(lat, lon)) {
            if (terrain.waterAt(terrain.heightAt(lat, lon), lat, lon)) sea++;
            else river++;
          } else if (terrain.waterAt(terrain.heightAt(lat, lon), lat, lon)) lake++;
          else river++;
        } else {
          green += l.green;
          sand += l.sand;
        }
      }
    // A town near: the closest place shown on the map.
    let town = 0;
    for (const [id, m] of markers) {
      if (m.object.element.dataset.state === "hidden" || !m.object.visible) continue;
      const p = placePosition.get(id)!;
      const d = Math.hypot(p.x - t.x, p.z - t.z);
      town = Math.max(town, 1 - Math.min(1, d / Math.max(0.03, step * 1.2)));
    }
    let palms = 0;
    for (const v of vegetation.instances()) {
      if (v.model !== "date-palm") continue;
      if (Math.hypot(v.position.x - t.x, v.position.z - t.z) < Math.max(0.01, step)) palms++;
    }
    const night = storyUniforms.tint.value.r < 0.5;
    heard = levelsFor({ distance, sea: sea / 25, lake: lake / 25, river: Math.min(1, (river / 25) * 4), green: green / 25, sand: sand / 25, town, palms: Math.min(1, palms / 15), night });
    if (creation) heard = creation.hear(heard);
    // The weather's sounds wherever the weather is on (after Adán).
    if (!primeval()) heard = weatherFx.hear(heard, distance);
    ambience.set(heard);
  };
  // A story's own models (the march around Jericó) join the town's.
  let storyModels: import("./models").ModelInstance[] = [];
  // Boats: fishing boats drifting on the Mar de Galilea (Lucas 5:2), and
  // merchant ships at anchor off the ports of the coast.
  type Boat = { inst: import("./models").ModelInstance; home: [number, number]; r: number; phase: number; speed: number; lake: boolean };
  const boats: Boat[] = [];
  const isWaterAt = (lat: number, lon: number) => terrain.waterAt(terrain.heightAt(lat, lon), lat, lon);
  {
    let seed = 99;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // Off Capernaúm, Betsaida, Magdala and Tiberíades.
    const lakeSpots: [number, number][] = [
      [32.875, 35.578],
      [32.868, 35.62],
      [32.835, 35.525],
      [32.8, 35.545],
      [32.84, 35.59],
      [32.81, 35.6],
    ];
    for (const [la, lo] of lakeSpots)
      for (let k = 0; k < 2; k++) {
        const lat = la + (rnd() - 0.5) * 0.01;
        const lon = lo + (rnd() - 0.5) * 0.01;
        if (!isWaterAt(lat, lon)) continue;
        const [x, z] = terrain.project(lat, lon);
        boats.push({ inst: { model: "fishing-boat", position: new THREE.Vector3(x, 0, z), yaw: rnd() * 6.28, scale: 1, dynamic: true }, home: [x, z], r: (60 + rnd() * 120) * 0.0001, phase: rnd() * 6.28, speed: 0.01 + rnd() * 0.015, lake: true });
      }
    // Ships at anchor off the ports (a little out to sea).
    for (const id of ["tiro", "sidon", "cesarea"]) {
      const p = places.find((q) => q.id === id);
      if (!p) continue;
      for (let k = 0; k < 3; k++) {
        const lat = p.lat + (rnd() - 0.5) * 0.012;
        const lon = p.lon - 0.012 - rnd() * 0.015;
        if (!isWaterAt(lat, lon)) continue;
        const [x, z] = terrain.project(lat, lon);
        boats.push({ inst: { model: "merchant-ship", position: new THREE.Vector3(x, 0, z), yaw: rnd() * 6.28, scale: 1, dynamic: true }, home: [x, z], r: 0.0004, phase: rnd() * 6.28, speed: 0.004, lake: false });
      }
    }
  }
  const moveBoats = (seconds: number) => {
    // The lake's surface, at its own level below the sea.
    const lakeY = terrain.yRift(-212) * relief;
    for (const b of boats) {
      const a = b.phase + seconds * b.speed;
      const x = b.home[0] + Math.cos(a) * b.r;
      const z = b.home[1] + Math.sin(a) * b.r * 0.6;
      b.inst.position.set(x, (b.lake ? lakeY + LAKE_RAISE : 0) + rideHeight(seconds, b.phase) * METER, z); // [boats ride hook, row 32] over the drawn waves (water.ts)
      // Heading along the way it drifts.
      b.inst.yaw = Math.atan2(-Math.sin(a) * b.r, Math.cos(a) * b.r * 0.6);
    }
  };
  moveBoats(0);
  // Travellers on the roads and ships between the ports (travel.ts).
  const PORTS = ["tiro", "sidon", "cesarea", "seleucia", "salamina", "pafos", "atalia", "troas", "neapolis", "corinto", "efeso", "mileto", "mira", "siracusa", "regio", "puteoli", "bellos-puertos", "malta"];
  const travel = createTravel({
    project: terrain.project,
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    ports: places.filter((p) => PORTS.includes(p.id)).map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, from: p.from ?? undefined, until: p.until ?? undefined })),
    isWater: (x, z) => isWaterAt((z - z0) / perLat, (x - x0) / perLon),
  });
  // Where a ray from the eye meets the ground: from sea level, a few steps
  // to the ground's height there (enough for regions kilometres wide).
  const territoryUnder = (ray: THREE.Ray) => {
    if (ray.direction.y > -1e-5) return null;
    let h = 0;
    let lat = 0;
    let lon = 0;
    for (let i = 0; i < 6; i++) {
      const t = (h - ray.origin.y) / ray.direction.y;
      if (t < 0) return null;
      lat = (ray.origin.z + ray.direction.z * t - z0) / perLat;
      lon = (ray.origin.x + ray.direction.x * t - x0) / perLon;
      h = Math.max(0, groundY(lat, lon));
    }
    return borders.pick(lat, lon);
  };
  // Name tags, highlight and picking of buildings and people (inspect.ts).
  const inspect = createInspect({
    container,
    canvas: renderer.domElement,
    tapTaken: (e) => e === nameTap,
    scene,
    camera,
    requestRender: () => requestRender(),
    project: terrain.project,
    extra: () => [vegetation.instances(), boats.map((b) => b.inst), travel.instances()],
    viewDistance: () => camera.position.distanceTo(controls.target),
    // With "Territorios" on, the territory under the pointer where no
    // building or person is: its id read at the ground point (territories.ts).
    ground: {
      pick: (ray) => {
        const t = territoriesOn ? territoryUnder(ray) : null;
        return t ? { type: "territory", id: t.id } : null;
      },
      hover: (ray) => {
        const t = ray && territoriesOn ? territoryUnder(ray) : null;
        if (borders.hover(t?.id ?? null)) requestRender();
        return !!t;
      },
      choose: (picked) => {
        borders.choose(picked?.type === "territory" ? picked.id : null);
        requestRender();
      },
    },
  });
  disposables.push(inspect);
  // Before Adán (creation.ts): no orchards, boats or travellers; its own animals and trees.
  let creation: Creation | null = null;
  let creationLoading = false;
  let pendingCreation: (() => void) | null = null;
  const primeval = () => !!creation?.look.active;
  // Soft contact shadows under people, animals and small things
  // (contactShadows.ts) wherever no shadow maps are drawn: with the shadows
  // off (the default; webgpu/shadows.ts).
  const contact = shadows ? null : createContactShadows(scene);
  if (contact) disposables.push(contact);
  // [people hook] «Capas» › Personas off: the moving people and animals go (not a story's).
  let peopleShown = true;
  let storySet = new Set<import("./models").ModelInstance>();
  const peopleFilter = (m: import("./models").ModelInstance) => peopleShown || !m.dynamic || storySet.has(m) || !isLiving(m.model);
  const wakes = createWakes(scene); // [wakes hook, row 32]
  disposables.push(wakes);
  // The contact shadows' and the wakes' share of a new list (their sorting
  // of ~175,000 copies: 40-55 ms a list on a slow device), on the frame
  // budget; the shadows and foam of the list before stay meanwhile.
  let asideHandle: import("./frameWork").WorkHandle | null = null;
  const ASIDE_AT_ONCE = 20000;
  const setAside = (list: import("./models").ModelInstance[]) => {
    asideHandle?.cancel();
    asideHandle = null;
    if (list.length < ASIDE_AT_ONCE) {
      contact?.set(list);
      wakes.setCopies(list);
      return;
    }
    const steps = function* () {
      if (contact) yield* contact.setSteps(list);
      yield* wakes.setCopiesSteps(list);
    };
    const handle: import("./frameWork").WorkHandle = work.add("copies aside", steps(), {
      onDone: () => {
        if (asideHandle === handle) asideHandle = null;
        requestRender();
      },
    });
    asideHandle = handle;
  };
  const pushModels = () => {
    const list = primeval()
      ? [...storyModels, ...creation!.models()]
      : [...townModels, ...vegetation.instances(), ...storyModels, ...boats.map((b) => b.inst), ...travel.instances(), ...camp.instances(), ...countryside.instances() /* [countryside hook, row 29] */, ...(creation?.models() ?? [])].filter(peopleFilter /* [people hook] */);
    models.set(list);
    setAside(list); // [wakes hook, row 32]
  };
  // Changes found in one frame (the trees, travellers, field workers and
  // creation's animals each move their copies as the camera goes) make one
  // new list, not one each: each list is ~175,000 copies to hand over.
  let modelsChanged = false;
  campChanged = (ground) => {
    pushModels();
    // No trees or grass among the tents of a camp that has just come.
    if (ground) {
      vegetation.reset();
      grass.reground();
      cover.reground();
      flora.reground();
    }
    requestRender();
  };
  townsToPaint = () => towns.paintable();
  towns.onModels((list) => {
    townModels = list;
    inspect.setTown(list, towns.blocks());
    // The highways stop at the gates of the towns built now.
    roads.reground();
    // Their farmland, and no trees in the streets of a town just built.
    const r = roads.paths();
    const newWays = ecology.setRoads(r.key, r.list);
    if (farmland.setTowns(towns.countryside(), currentYear) || newWays) vegetation.reset();
    // The grass, shrubs and flowers round the camera laid again off the new ways.
    if (newWays) {
      grass.reground();
      cover.reground();
      flora.reground();
    }
    requestRender();
    pushModels();
  });
  disposables.push(models, towns);
  let currentYear = NaN;
  let lastZones = "";
  let lastTick = performance.now() / 1000;
  let lastCreation = lastTick;
  // Building a town again on new ground, at most every so often while zooming.
  let townTimer = 0;
  // The areas of ground changed since the last time, or null: all of it.
  let townAreas: THREE.Box3[] | null = [];
  const regroundTowns = (areas?: THREE.Box3[]) => {
    townAreas = areas && townAreas ? [...townAreas, ...areas] : null;
    clearTimeout(townTimer);
    townTimer = window.setTimeout(() => {
      const changed = townAreas;
      townAreas = [];
      // Once lumped into one task of up to 1.5 s: now a step each on the
      // frame budget (frameWork.ts), before the towns it sets building. A
      // newer change starts again from the top.
      regrounding?.cancel();
      regrounding = work.add("reground", regroundSteps(changed), { priority: -1 });
    }, 150);
  };
  let regrounding: WorkHandle | null = null;
  function* regroundSteps(changed: THREE.Box3[] | null): Generator<unknown, void, undefined> {
    towns.reground(changed ?? undefined);
    yield;
    // Finer ground: the ecology's tiles on the coarse data are worked out again.
    ecology.refine();
    yield;
    yield* vegetation.regroundSteps();
    for (const layer of [flora, grass, cover, roads, creation, camp, babylonRiver, countryside /* [countryside hook, row 29] */]) {
      layer?.reground();
      yield;
    }
  }

  // --- Life: birds, and the clock of the moving water, clouds and grass ------------
  const birds = createBirds(terrain.project, groundY, gpu.birdsNodeMaterial);
  const clouds = createClouds(gpu.cloudsNodeMaterial);
  scene.add(clouds.mesh);
  // Two more layers, each with its own wind: high cirrus, low scud.
  const cirrus = createCloudLayer("cirrus", gpu.cloudLayerNodeMaterial);
  const scud = createCloudLayer("scud", gpu.cloudLayerNodeMaterial);
  scene.add(cirrus.mesh, scud.mesh);
  // The clouds show in the sky's cube map (what the water reflects).
  sky.reflect([clouds.mesh, cirrus.mesh, scud.mesh]);
  disposables.push(cirrus, scud);
  let lastLayerTime = performance.now() / 1000;
  disposables.push(clouds);
  scene.add(birds.mesh);
  // What the GPU breakdown (G with ?depurar) measures; "other" is the rest
  // (sky, roads, borders, particles, debris, story pieces).
  {
    const named = (): THREE.Object3D[][] => [[terrainGroup], [water.group], [models.group], [towns.group], [camp.group], [grass.mesh], [cover.group], [flora.mesh], [clouds.mesh, cirrus.mesh, scud.mesh, birds.mesh]];
    prof.setParts([
      { name: "terrain", objects: () => [terrainGroup] },
      { name: "water", objects: () => [water.group] },
      { name: "models", objects: () => [models.group] },
      { name: "towns", objects: () => [towns.group] },
      { name: "camp", objects: () => [camp.group] },
      { name: "grass", objects: () => [grass.mesh] },
      { name: "cover", objects: () => [cover.group] },
      { name: "flora", objects: () => [flora.mesh] },
      { name: "clouds", objects: () => [clouds.mesh, cirrus.mesh, scud.mesh, birds.mesh] },
      {
        name: "other",
        objects: () => {
          const known = new Set(named().flat());
          return scene.children.filter((o) => !known.has(o));
        },
      },
    ]);
  }
  disposables.push(birds);
  // While on, the map redraws ~30 times a second (15 on a slow device); off,
  // it draws only when something changes, as before.
  let lifeOn = false;
  let lifeTimer = 0;
  const tick = () => {
    lifeTime.value = performance.now() / 1000;
    requestRender();
  };
  // While the map is alive it is drawn on every frame of the display (60 or
  // 120 a second on the Macs and iPads it is made for); a slow device gets
  // every other frame.
  let lifeFrame = 0;
  let lifeSkip = false;
  // Idle frames (#19, for battery and heat on the iPads and iPhones): with
  // the camera still for a while, no touch, flight, walk, film, fade or TRAA
  // still settling, the map draws at most 60 frames a second while people,
  // fire or weather move in view (a 120 Hz iPad: every other frame), and 30
  // when what moves is only the far water and the clouds, seen from high up.
  // Any touch or camera move brings the full rate back on the next frame.
  let lastDrawn = 0;
  let storyRunning = false;
  let creationRunning = false;
  const drawnFrom = new THREE.Vector3();
  const drawnTurn = new THREE.Quaternion();
  let inputAt = 0;
  let vfxBusy = false;
  // The display's own frame interval, measured (16.7 ms at 60 Hz, 8.3 at 120).
  let displayFrame = 1000 / 60;
  let lastRaf = 0;
  const FINE_MOTION = 3;
  // ?reposo=0: every frame drawn, still or not (the benchmarks' uncapped and
  // ablation runs time frames by the display's clock).
  const idleFrames = params.get("reposo") !== "0";
  const idleGap = (now: number) => {
    if (!idleFrames || !lifeOn || now - movedAt < 1500 || now - inputAt < 1500) return 0;
    // A story or a creative day plays: its people, effects and camera at full rate.
    if (storyRunning || creationRunning || flight || walking || cinema.directing || cine || labelsFading || post?.wantsFrame()) return 0;
    const w = currentWeather();
    const near = camera.position.distanceTo(controls.target) < FINE_MOTION;
    // The birds keep their size on screen from any height (life.ts): they
    // fly at 60 too while they show; so do travellers on the roads.
    const moving = near || birds.mesh.visible || travel.instances().length > 0 || vfxBusy;
    return moving || w.rain + w.snow + w.hail + w.dust > 0.02 || w.storm > 0 ? 1000 / 60 : 1000 / 30;
  };
  const onInput = () => (inputAt = performance.now());
  const INPUTS = ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"] as const;
  for (const type of INPUTS) window.addEventListener(type, onInput, { capture: true, passive: true });
  disposables.push({ dispose: () => INPUTS.forEach((type) => window.removeEventListener(type, onInput, { capture: true })) });
  const lifeLoop = (t: number) => {
    lifeFrame = requestAnimationFrame(lifeLoop);
    if (lastRaf && t - lastRaf < 50) displayFrame = displayFrame * 0.95 + (t - lastRaf) * 0.05;
    lastRaf = t;
    lifeSkip = !lifeSkip;
    if (slowDevice && lifeSkip && !pinnedRatio) return;
    if (document.visibilityState === "visible") {
      const now = performance.now();
      // Dynamic resolution reads the frame rate: not while frames are let go on purpose.
      if (idleGap(now)) lastLife = 0;
      else pace(now);
      tick();
    }
  };
  const setLife = (on: boolean) => {
    lifeOn = on;
    clearInterval(lifeTimer);
    cancelAnimationFrame(lifeFrame);
    lifeFrame = on ? requestAnimationFrame(lifeLoop) : 0;
    birds.mesh.visible = on;
    tick();
  };
  const clearRoutes = () => {
    for (const child of [...routeGroup.children]) {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      routeGroup.remove(mesh);
    }
  };
  // An arc between two places, higher for longer hops (sea voyages).
  const arc = (a: THREE.Vector3, b: THREE.Vector3) => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    mid.y = Math.max(a.y, b.y) + Math.min(8, a.distanceTo(b) * 0.12) + 0.3;
    return new THREE.QuadraticBezierCurve3(a.clone().setY(a.y + 0.15), mid, b.clone().setY(b.y + 0.15));
  };

  // --- Rendering on demand -----------------------------------------------------------
  let frame = 0;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`;
    renderer.domElement.style.height = `${h}px`;
    labels.setSize(w, h);
    labelsDirty = true;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    requestRender();
  };
  let walking = false;
  let flight: { from: THREE.Vector3; to: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3; start: number } | null = null;
  let lastFrame = 0;
  let slowFrames = 0;
  let settle = 0;
  // Whether this frame was asked for by the one before it (the map moving):
  // only those come as fast as the device can draw, so only those are timed.
  let chained = false;
  const setRatio = (ratio: number) => {
    // Upsampling (webgpu/post.ts, «Reescalado» automático): the canvas stays
    // at full sharpness and the scene pass takes the lower ratio, rebuilt by
    // TAAU; the names and the effects after the pass keep every pixel.
    if (post?.upscaling && !pinnedRatio) {
      post.setRenderScale(ratio / FULL_RATIO);
      ratio = FULL_RATIO;
    } else post?.setRenderScale(1);
    if (renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(container.clientWidth, container.clientHeight, false);
  };
  const shadowDir = new THREE.Vector3();
  // The scene's own draws (its objects and their shadows) make a pipeline
  // they lack asynchronously (webgpu/asyncPipelines.ts): an object is left
  // out for a frame or a few instead of stopping the frame while the driver
  // compiles it. The startup and idle warms still make most of them ahead.
  // ?pipelines=frame: made in the frame, as three does, to compare.
  const drawAsync = gpu.asyncDraws(renderer, (ro) => ro.scene === scene, () => requestRender(), params.get("pipelines") === "frame");
  const render = () => {
    frame = 0;
    // Pipelines being made (post.warm): nothing is drawn until they are.
    if (post?.warming) {
      requestRender();
      return;
    }
    // A warm that lets frames go on leaves its outputs set between its steps.
    post?.restore();
    const now = performance.now();
    // Idle frames (#19): nothing moved for a while, so fewer frames are drawn.
    // A camera moved by anything (a script, a shot) counts as moving too.
    if (!camera.position.equals(drawnFrom) || !camera.quaternion.equals(drawnTurn)) {
      movedAt = now;
      drawnFrom.copy(camera.position);
      drawnTurn.copy(camera.quaternion);
    }
    const gap = idleGap(now);
    if (gap && now - lastDrawn < gap - displayFrame / 2) {
      requestRender();
      return;
    }
    lastDrawn = now;
    // Frame times while moving tell a slow device apart.
    const timed = chained;
    chained = false;
    if (timed && lastFrame && now - lastFrame < 200) {
      slowFrames = now - lastFrame > 22 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames > 8) slowDevice = true;
    }
    lastFrame = now;
    // Shots direct the camera: no flight pulls it elsewhere.
    if (flight && cinema.directing) flight = null;
    if (flight) {
      const t = Math.min(1, (performance.now() - flight.start) / 1100);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      camera.position.lerpVectors(flight.from, flight.to, ease);
      controls.target.lerpVectors(flight.fromTarget, flight.toTarget, ease);
      if (t >= 1) flight = null;
    }
    const walkNow = performance.now();
    const walkMoving = walking && walker.update(Math.min(0.1, (walkNow - lastWalk) / 1000), camera, controls.target);
    lastWalk = walkNow;
    // The cinema moves the camera itself (the controls would clamp its low
    // and close shots, and their aim would undo its roll).
    const cineMoved = cinema.update(now);
    controls.enabled = !walking && !cinema.owns;
    const moving = cinema.owns ? cineMoved : walking ? walkMoving : controls.update();
    if (moving || flight || cinema.directing) movedAt = now;
    keepToGround();
    // Fog follows the zoom: close views stay crisp, far ones fade at the horizon.
    const distance = camera.position.distanceTo(controls.target);
    const lift = THREE.MathUtils.clamp(distance * 0.012, 0.0003, 0.05);
    if (Math.abs(lift - labelLift) > labelLift * 0.1) {
      const dy = lift - labelLift;
      labelLift = lift;
      labelsDirty = true;
      for (const m of markers.values()) m.object.position.y += dy;
      for (const f of featureLabels) f.object.position.y += dy;
      for (const m of modernLabels) m.object.position.y += dy;
      for (const b of borderLabels) b.object.position.y += dy;
    }
    // Before Adán (creation.ts): what exists yet. No towns or people; plants
    // from the third day, birds from the fifth.
    const pv = primeval();
    const world = creation?.look;
    birds.mesh.visible = lifeOn && (!pv || !!world?.birds);
    if (birds.mesh.visible) birds.update(distance);
    // From very high up the towns are specks that would only flicker.
    cities.group.visible = distance < 140 && !today && !pv;
    // The real-size towns, at every distance, in place of the old symbols.
    towns.setFocus(controls.target.x, controls.target.z);
    towns.setShown(!today && !pv);
    cities.setHidden(towns.standing());
    // People and flocks move while the map is alive.
    const seconds = performance.now() / 1000;
    prof.begin("towns");
    if (lifeOn && towns.tick(Math.min(0.1, seconds - lastTick))) requestRender();
    prof.end("towns");
    // The wind: the same slow drift on screen from any height, but no more
    // than a few tens of metres a second near the ground, where the clouds
    // in the sky (sky.ts) are seen a kilometre or two overhead.
    if (lifeOn) blowClouds(Math.min(0.1, seconds - lastTick), Math.min(0.06, 0.002 + distance * 0.06) + distance * 0.012);
    lastTick = seconds;
    prof.begin("vegetation");
    // The farmland first (its parcels keep the wild trees out).
    if (farmland.update(controls.target, !pv && !today && distance < 3)) vegetation.reset();
    if (!pv && vegetation.update(controls.target, distance < 0.8)) modelsChanged = true;
    if (terraceWalls(controls.target, pv ? Infinity : distance)) requestRender();
    // Planting and laying out go on a little each frame until done.
    if (farmland.busy() || vegetation.busy()) requestRender();
    prof.end("vegetation");
    listen(distance, seconds);
    const plants = !pv || !!world?.plants;
    // Hidden before the plants; otherwise each layer shows itself by distance in its update.
    if (!plants) flora.mesh.visible = grass.mesh.visible = cover.group.visible = false;
    prof.begin("flora");
    if (plants) flora.update(controls.target, distance);
    prof.end("flora");
    prof.begin("grass");
    // The ground detail pictures are measured from near the camera, moved
    // in steps of 500 pictures (1.5 km): whole steps for both of their
    // sizes (0.37 and its turn give whole numbers), so nothing slides.
    {
      const step = 500 * GROUND_TILE;
      groundDetailUniforms.groundDetailOrigin.value.set(Math.floor(controls.target.x / step) * step, Math.floor(controls.target.z / step) * step);
      groundDetailUniforms.groundNoiseOrigin.value.set(Math.round(controls.target.x / 10) * 10, Math.round(controls.target.z / 10) * 10);
    }
    if (plants && grass.update(controls.target, distance)) requestRender();
    if (plants && cover.update(controls.target, distance)) requestRender();
    prof.end("grass");
    if (lifeOn && distance < 3 && !pv) moveBoats(performance.now() / 1000);
    // [wakes hook, row 32] Foam behind the moving boats (wakes.ts).
    if (wakes.update(camera.position, lifeOn && !pv && distance < 3 ? performance.now() / 1000 : -1)) requestRender();
    babylonRiver.update(controls.target, distance);
    prof.begin("travel");
    if (lifeOn && !pv && travel.update(controls.target, distance, performance.now() / 1000)) modelsChanged = true;
    prof.end("travel");
    // [countryside hook, row 29] The fields' workers (countryside.ts): chosen near the camera, moved by the clock.
    prof.begin("countryside");
    if (countryside.update(controls.target, lifeOn && !pv && !today ? distance : Infinity, performance.now() / 1000)) modelsChanged = true;
    if (lifeOn && countryside.instances().length) requestRender();
    prof.end("countryside");
    prof.begin("creation");
    if (creation) {
      const done = creation.update(Math.min(0.1, seconds - lastCreation), distance, lifeOn);
      if (done.models) modelsChanged = true;
      if (done.render || done.models) requestRender();
    }
    lastCreation = seconds;
    prof.end("creation");
    if (modelsChanged) {
      modelsChanged = false;
      pushModels();
    }
    prof.begin("camp");
    const campNow = performance.now() / 1000;
    if (camp.update(controls.target, sky.hour, lifeOn && !today, campNow - lastCamp)) requestRender();
    lastCamp = campNow;
    prof.end("camp");
    // Smoke and campfires only close in, and only while the map is alive.
    if (lifeOn && distance < 0.3 && !today && !pv) lightHearths();
    else if (hearthKey) {
      for (const stop of hearthStops) stop();
      hearthStops = [];
      hearthKey = "";
    }
    const vfxNow = performance.now() / 1000;
    prof.begin("vfx");
    vfxBusy = vfx.update(Math.min(0.1, vfxNow - lastVfx));
    if (vfxBusy) requestRender();
    prof.end("vfx");
    lastVfx = vfxNow;
    prof.begin("roads");
    if (roads.update(controls.target, distance, towns.version())) requestRender();
    // The ancient towns nearest the view, for the ground's natural soil
    // where the photo shows a modern city (webgpu/ground.ts townZones).
    const zonesKey = `${towns.version()}|${Math.round(controls.target.x / 0.5)},${Math.round(controls.target.z / 0.5)}`;
    if (zonesKey !== lastZones) {
      lastZones = zonesKey;
      const near = towns
        .paintable()
        .map((t) => {
          const cx = (t.box[0] + t.box[2]) / 2;
          const cz = (t.box[1] + t.box[3]) / 2;
          return { cx, cz, r: Math.hypot(t.box[2] - t.box[0], t.box[3] - t.box[1]) / 2, d: Math.hypot(cx - controls.target.x, cz - controls.target.z) };
        })
        .sort((a, b) => a.d - b.d);
      const slots = gpu.townZones.array as THREE.Vector4[];
      for (let i = 0; i < gpu.TOWN_ZONES; i++) {
        const t = near[i];
        if (t) slots[i].set(t.cx, t.cz, t.r + 150 * METER, 300 * METER);
        else slots[i].set(0, 0, -1, 1);
      }
      requestRender();
    }
    prof.end("roads");
    prof.begin("models");
    // Copies out of view whose shadows fall into it are drawn too.
    if (shadows) gpuModels.setShadows(shadows.active ? shadowDir.copy(sky.keyLight.position).normalize() : null, shadows.reach, shadows.size);
    footGround();
    models.update();
    warmNewDraws(now);
    prof.end("models");
    hideBehindHills(distance);
    // About 1.5× from some 15 km up (a little more than real, so the hills
    // still read), the full 7× from about 300 km.
    const nearRelief = 1.5 / 7;
    const k = nearRelief + (1 - nearRelief) * THREE.MathUtils.smoothstep(Math.log(distance), Math.log(1.5), Math.log(30));
    if (Math.abs(k - relief) > 0.015 || (k !== relief && (k === 1 || k === nearRelief))) setRelief(k);
    // The near and far planes follow the zoom, so depth stays precise from a
    // street to the whole map.
    const near = Math.max(0.00002, distance * 0.02);
    // A soft haze toward the horizon: the far hills pale into the sky, more
    // so when the camera is low and looks across the land.
    const low = 1 - THREE.MathUtils.smoothstep(Math.abs(camera.position.y - controls.target.y) / distance, 0.3, 0.9);
    fog.near = distance * (1.3 - low * 0.8);
    fog.far = distance * (3.6 + 2 * (1 - low)) + 60 - low * 45;
    // The weather where the view looks; rain, snow and dust shorten the view.
    weatherFx.frame(controls.target, sky.hour, pv, lifeOn);
    clearFar = fog.far;
    weatherFx.fogRange(fog, distance);
    // Before the second day, mist down to the water (creation.ts).
    // The ground under the view stays dimly in sight.
    if (pv && world!.mist > 0) {
      fog.near *= 1 - 0.8 * world!.mist;
      fog.far = Math.max(distance * 1.7, fog.far * (1 - 0.65 * world!.mist));
    }
    // Nothing is drawn past the point where the fog is complete: it would
    // only be sky colour. The far plane follows the fog, and the terrain
    // chunks and models beyond it are skipped.
    const far = fog.far * 1.02;
    if (camera.near !== near || camera.far !== far) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    // Light clouds: higher with the relief, gone when the camera is at their height.
    const cloudY = 0.15 + 0.35 * relief;
    const cloudDepth = 0.03 + 0.07 * relief;
    const fromLayer = Math.max(cloudY - camera.position.y, camera.position.y - cloudY - cloudDepth, 0);
    // Close to the ground (a town, a valley) the clouds clear away, so they
    // never hide what the camera is looking at.
    const clearSky = THREE.MathUtils.smoothstep(distance, 0.15, 0.8);
    // The thin layers are weather seen from the middle distance: from high
    // over the whole map they would only show their texture, so they fade.
    const farSky = 1 - THREE.MathUtils.smoothstep(distance, 4, 9);
    const midSky = clearSky * farSky;
    // Under the cloud cover of the first days, no fair-weather clouds.
    const fair = pv ? 1 - world!.overcast : 1;
    // The heaped clouds fade from atlas heights too (their specks covered
    // the whole map in white), and their shadows with them.
    clouds.update(camera, cloudY, Math.max(40, distance * 10), lifeOn ? THREE.MathUtils.smoothstep(fromLayer, 0.02, 0.3) * clearSky * fair * farSky : 0, cloudDepth);
    cloudUniforms.cloudShade.value = farSky;
    const layerNow = performance.now() / 1000;
    const layerDt = lifeOn ? Math.min(0.1, layerNow - lastLayerTime) : 0;
    lastLayerTime = layerNow;
    const windSpeed = 0.06 + distance * 0.012;
    // The cirrus far above the heaped clouds; the scud below them.
    const cirrusY = cloudY + 0.6 + 0.9 * relief;
    const scudY = Math.max(0.05, cloudY * 0.55);
    const awayFrom = (y: number) => THREE.MathUtils.smoothstep(Math.abs(camera.position.y - y), 0.01, 0.2);
    cirrus.update(camera, cirrusY, Math.max(60, distance * 14), layerDt, windSpeed, lifeOn ? awayFrom(cirrusY) * midSky * fair : 0);
    scud.update(camera, scudY, Math.max(40, distance * 10), layerDt, windSpeed, lifeOn ? awayFrom(scudY) * 0.9 * midSky * fair : 0);
    // The hour moves on by itself while the map is alive and time flows
    // (a day in about three minutes).
    const skyNow = performance.now() / 1000;
    if (timeFlowing && lifeOn) {
      sky.setHour(sky.hour + Math.min(0.1, skyNow - lastSkyTime) * (24 / 180));
      if (Math.abs(sky.hour - lastHourSent) > 0.05) {
        lastHourSent = sky.hour;
        hourListener(sky.hour);
      }
    }
    lastSkyTime = skyNow;
    prof.begin("sky");
    // The clouds in the sky itself: from where the heaped and the thin
    // layers have cleared (near the ground) and below their height.
    sky.setClouds({
      field: cloudUniforms,
      height: cloudY,
      low: lifeOn ? 1 - clearSky : 0,
      high: lifeOn ? 1 - midSky : 0,
      lat: (controls.target.z - z0) / perLat,
      lon: (controls.target.x - x0) / perLon,
      season: fieldUniforms.fieldSeason.value,
      cover: weatherFx.cover(cloudClimate((controls.target.z - z0) / perLat, (controls.target.x - x0) / perLon, fieldUniforms.fieldSeason.value)),
    });
    sky.update(camera, lifeOn && clouds.mesh.visible);
    gi?.update(controls.target, relief); // [gi hook, row 48]
    prof.end("sky");
    water.update(controls.target, (x, z) => [(z - z0) / perLat, (x - x0) / perLon]);
    prof.begin("render");
    contact?.update(camera.position);
    // (package 2) The batched terrain pieces choose their levels of detail.
    for (const b of terrainBatches) b.update(camera);
    // The streamed tiles': by distance to the tile itself (see tileLods).
    for (const lod of tileLods) updateTileLod(lod);
    if (shadows) {
      for (const o of terrainGroup.children) if ((o as THREE.LOD).isLOD && !tileLods.has(o as THREE.LOD)) (o as THREE.LOD).update(camera);
      shadows.update(distance);
    }
    // The world matrices, once for the frame, where three's render() did it
    // (it no longer does in each render() of the scene: #12d).
    scene.updateMatrixWorld();
    if (firstWarm !== "done") {
      if (firstWarm === "no") {
        firstWarm = "running";
        // Layer by layer until WARM_WAIT: a compile can't be stopped once
        // begun, so each is kept small and no new one starts past the wait.
        const until = performance.now() + WARM_WAIT;
        (async () => {
          for (const layer of [...scene.children]) {
            if (disposed || performance.now() > until) break;
            if (layer.visible) await warm(layer);
          }
        })().finally(() => {
          firstWarm = "done";
          warmLater();
          requestRender();
        });
      }
      prof.endDraw();
      prof.end("render");
      requestStream();
      return;
    }
    reflections?.render(performance.now() - movedAt < 100); // [reflections hook, row 48]
    drawAsync(() => {
      if (!post?.render({ distance, focus: controls.target, filming: cinema.directing || cine })) renderer.render(scene, camera);
    });
    // (Perf package 1 hook.) The depth just drawn, for the models' occlusion test next frame.
    gpuModels.afterRender(post.depth());
    // For the benchmarks' first minute (scripts/bench-map/perf): when the map was first drawn.
    if (!pictured) {
      pictured = true;
      performance.mark("mapa:first-picture");
      onPictured();
    }
    // TRAA settling after a move (a few frames), the film look fading in.
    if (post?.wantsFrame()) requestRender();
    prof.endDraw();
    prof.end("render");
    prof.begin("labels");
    placeLabels();
    prof.end("labels");
    prof.begin("inspect");
    inspect.update();
    prof.end("inspect");
    prof.frame();
    requestStream();
    if (flight || moving) {
      if (slowDevice && !pinnedRatio) setRatio(MOVING_RATIO);
      clearTimeout(settle);
      // Once still, draw once more at full sharpness.
      settle = window.setTimeout(() => {
        lastFrame = 0;
        if (renderer.getPixelRatio() !== bestRatio) {
          setRatio(bestRatio);
          requestRender();
        }
      }, 180);
      requestRender();
      chained = true;
    }
  };
  const requestRender = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };
  // Masonry's pictures are drawn in a worker: show them when they come.
  onMasonryMaps(() => requestRender());
  // The camera on the land: the point it turns about sits on the ground
  // under the middle of the view (not inside a mountain, where orbiting
  // would swing the camera through the hills), and the camera itself never
  // goes below the ground. A sudden step is eased over a few frames.
  // While the deep of the first days stands over the land, the view rides on its water.
  const groundXZ = (x: number, z: number) => Math.max(groundY((z - z0) / perLat, (x - x0) / perLon), creation?.floor() ?? -Infinity);
  let lastWalk = 0;
  // Walking stands on the highest of: the ground's samples, the ground as it
  // is drawn there (a chunk can stand above its samples), and a town's
  // platforms, courts and steps.
  const walker = createWalk({
    dom: renderer.domElement,
    groundAt: (x, z) => Math.max(groundXZ(x, z), drawnGround(x, z).at(x, z), towns.surfaceAt(x, z)),
    blocked: (x, z, r) => towns.blocked(x, z, r),
  });
  let walkListener: ((on: boolean) => void) | null = null;
  let beforeWalk: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  const setWalk = (on: boolean, at?: { lat: number; lon: number }) => {
    if (on === walking) return;
    if (on) {
      flight = null;
      cinema.release("none");
      const t = controls.target;
      // «Caminar aquí» starts at the point chosen, else under the view's middle.
      const [ax, az] = at ? terrain.project(at.lat, at.lon) : [t.x, t.z];
      const start = towns.streetNear(ax, az) ?? [ax, az];
      beforeWalk = { position: camera.position.clone(), target: t.clone() };
      // Facing the way the camera looked.
      const heading = Math.atan2(-(t.x - camera.position.x), -(t.z - camera.position.z));
      walker.start(start[0], start[1], heading);
      controls.enabled = false;
      labels.mesh.visible = false;
      labelsDirty = true;
      // The journeys' arcs belong to the map, not to the street.
      routeGroup.visible = false;
      walking = true;
    } else {
      walker.stop();
      walking = false;
      controls.enabled = true;
      labels.mesh.visible = true;
      labelsDirty = true;
      routeGroup.visible = true;
      if (beforeWalk) {
        camera.position.copy(beforeWalk.position);
        controls.target.copy(beforeWalk.target);
        controls.update();
      }
    }
    lastWalk = performance.now();
    walkListener?.(on);
    requestRender();
  };
  const walkKeys = (e: KeyboardEvent) => {
    if (walking && e.key === "Escape") {
      e.stopPropagation();
      setWalk(false);
    }
  };
  window.addEventListener("keydown", walkKeys, true);
  // The orbit stands on a town's platforms and courts too (as the walk and
  // the people do): on the ground alone, the camera at street level by the
  // temple sat inside the mount, whose walls are seen only from outside,
  // and the city showed through them.
  const standXZ = (x: number, z: number) => Math.max(groundXZ(x, z), towns.surfaceAt(x, z));
  const keepToGround = () => {
    if (flight || walking || cinema.owns) return;
    const t = controls.target;
    const gy = standXZ(t.x, t.z);
    const dy = gy - t.y;
    if (Math.abs(dy) > 1e-7) {
      const step = Math.abs(dy) < 2 * METER ? dy : dy * 0.35;
      t.y += step;
      camera.position.y += step;
      requestRender();
    }
    const d = camera.position.distanceTo(t);
    const floor = standXZ(camera.position.x, camera.position.z) + Math.max(4 * METER, d * 0.08);
    if (camera.position.y < floor) {
      camera.position.y = floor;
      requestRender();
    }
  };
  controls.addEventListener("change", requestRender);
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  // The middle of what was last framed: zooming with the buttons keeps it in view.
  let focus: THREE.Vector3 | null = null;
  controls.addEventListener("start", () => (focus = null));
  /** Frames these points on screen (see flyTo). */
  // `pitch`: how steeply to look down (0 level, 1 straight down); kept as it is when not given.
  const frameView = (points: THREE.Vector3[], options?: { distance?: number; shiftX?: number; pitch?: number }) => {
    if (!points.length) return;
    const box = new THREE.Box3().setFromPoints(points);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const distance = options?.distance ?? Math.min(380, Math.max(18, Math.max(size.x, size.z) * 1.35));
    focus = center.clone();
    // Look a little south of the middle, so the places sit above the
    // timeline card at the bottom of the screen.
    center.z += distance * 0.12;
    const direction = camera.position.clone().sub(controls.target).normalize();
    if (options?.pitch != null) {
      const flat = new THREE.Vector2(direction.x, direction.z);
      if (flat.lengthSq() < 1e-8) flat.set(0, 1);
      flat.normalize().multiplyScalar(Math.cos(Math.asin(options.pitch)));
      direction.set(flat.x, options.pitch, flat.y);
    } else if (direction.y < 0.55) direction.set(direction.x, 0.8, direction.z).normalize();
    if (options?.shiftX) {
      // Aim left of the places, so they appear right of the card.
      const right = new THREE.Vector3().crossVectors(direction.clone().negate(), new THREE.Vector3(0, 1, 0)).normalize();
      const visibleWidth = 2 * distance * Math.tan(toRad(camera.fov / 2)) * camera.aspect;
      center.addScaledVector(right, -options.shiftX * visibleWidth);
    }
    // Landing on a platform or court there (keepToGround would lift it after the flight).
    center.y = Math.max(center.y, standXZ(center.x, center.z));
    fly(center.clone().add(direction.multiplyScalar(distance)), center);
  };
  // Stories: scenes played on the map, step by step. The camera follows the
  // travellers, until the user moves the map themselves.
  let storyShift = 0;
  let lastPlayed: StoryStep | null = null;
  let userMoved = false;
  controls.addEventListener("start", () => (userMoved = true));
  const follow = (to: THREE.Vector3) => {
    if (userMoved || flight) return;
    const delta = to.clone().sub(controls.target).multiplyScalar(0.035);
    delta.y = 0;
    controls.target.add(delta);
    camera.position.add(delta);
  };
  // Cinematic shots for the stories (cinema.ts). While they direct the
  // camera, "Cine" clears the place names and journey lines from the frame.
  let cine = false;
  let cinemaListener: ((directing: boolean) => void) | null = null;
  const present = () => {
    const clean = cine && cinema.directing && !walking;
    labels.mesh.visible = !(clean || walking);
    labelsDirty = true;
    routeGroup.visible = !clean && !walking;
    requestRender();
  };
  const cinema = createCinema({
    camera,
    target: controls.target,
    dom: renderer.domElement,
    limits: { minDistance: controls.minDistance, maxDistance: controls.maxDistance, maxPolar: controls.maxPolarAngle },
    groundAt: (x, z) => groundXZ(x, z),
    requestRender: () => requestRender(),
    onChange: (on) => {
      present();
      cinemaListener?.(on);
    },
  });
  // A quiet line a story writes over its scene (the hours passing at Gabaón).
  const storyNote = document.createElement("div");
  Object.assign(storyNote.style, {
    position: "absolute",
    left: "50%",
    // Under the journeys bar: the timeline covers the bottom of the map.
    top: "24%",
    zIndex: "5",
    transform: "translateX(-50%)",
    padding: "0.35rem 0.9rem",
    borderRadius: "999px",
    background: "rgba(10, 12, 16, 0.45)",
    color: "rgba(255, 248, 230, 0.92)",
    font: "500 0.95rem/1.3 system-ui, sans-serif",
    letterSpacing: "0.01em",
    whiteSpace: "nowrap",
    pointerEvents: "none",
    opacity: "0",
    transition: "opacity 0.6s",
  });
  container.appendChild(storyNote);
  const standCache = new Map<number, (x: number, z: number) => number>();
  let standStamp = 0;
  const story = createStory({
    cinema,
    // The sea is flat at 0; the lakes of the rift lie at their own height (its ground).
    shotEnv: () => ({
      aspect: camera.aspect,
      groundAt: (x, z) => groundXZ(x, z),
      waterLevel: (x, z) => {
        const lat = (z - z0) / perLat;
        const lon = (x - x0) / perLon;
        return !inRiftAt(lat, lon) && terrain.waterAt(terrain.heightAt(lat, lon), lat, lon) ? 0 : null;
      },
      blocked: (x, z, r) => towns.blocked(x, z, r),
      shiftX: cine ? 0 : storyShift * 0.5,
    }),
    place: (id) => {
      const p = placePosition.get(id);
      return p ? new THREE.Vector3(p.x, groundXZ(p.x, p.z), p.z) : null;
    },
    scene,
    camera,
    target: () => controls.target,
    project: terrain.project,
    groundY,
    isWater: (lat, lon) => terrain.waterAt(terrain.heightAt(lat, lon), lat, lon),
    frame: (points, distance) => frameView(points, { distance, shiftX: storyShift }),
    follow,
    requestRender: () => requestRender(),
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    townOutline: (id) => towns.outline(id),
    fallWalls: (id, since) => {
      towns.fall(id, since);
      models.touch();
      const key = `walls-${id}`;
      if (since == null) {
        debris.clear(key);
        return;
      }
      // Jericó's walls: mud brick on a stone base, the colour of its earth.
      if (!debris.has(key))
        debris.collapse(key, towns.breakables(id, "#b39470"), {
          seed: 31,
          onLand: (at, count) => vfx.emit("dust", at, Math.min(6, 1 + Math.floor(count / 20)), 14, 1.4),
        });
      debris.at(key, since);
    },
    showModels: (list) => {
      storyModels = list;
      if (!peopleShown) storySet = new Set(list); // [people hook]
      inspect.setStory(list);
      pushModels();
    },
    sound: (name, volume) => void ambience.play(name, volume),
    cue: (name, options) => score.cue(name, options),
    emit: (kind, at, count, spread, scale) => vfx.emit(kind, at, count, spread, scale),
    // The ground as drawn (a chunk can stand above its samples, so armies set
    // on the samples alone sink out of sight), one chunk lookup per 50 m cell
    // and tenth of a second.
    standAt: (x, z) => {
      const now = performance.now();
      if (now - standStamp > 100) {
        standCache.clear();
        standStamp = now;
      }
      const k = Math.floor(x / 0.005) * 1000003 + Math.floor(z / 0.005);
      let at = standCache.get(k);
      if (!at) standCache.set(k, (at = drawnGround(x, z).at));
      return Math.max(groundXZ(x, z), at(x, z));
    },
    note: (text) => {
      storyNote.textContent = text ?? "";
      storyNote.style.opacity = text ? "1" : "0";
    },
  });

  const fly =(to: THREE.Vector3, toTarget: THREE.Vector3) => {
    flight = { from: camera.position.clone(), to, fromTarget: controls.target.clone(), toTarget, start: performance.now() };
    requestRender();
  };

  const api: MapScene = {
    pictured: picturedPromise,
    graphicsBuilt: { shadows: shadows ? graphics.shadows : 0, ao: !!post && postSettings(graphics).ao > 0, stats: graphics.stats, gi: !!gpu.GI_BUILT /* [gi hook, row 48] */, probes: !!gpu.PROBES_BUILT, reflections: !!gpu.REFLECT_BUILT },
    setGraphics(g) {
      // Shadows and AO switch off (and back on, at the quality they were made with).
      if (shadows) shadows.enabled = g.shadows > 0;
      post?.setSettings(postSettings(g));
      prof.setVisible(g.stats);
      pinnedRatio = g.sharpness;
      bestRatio = pinnedRatio || FULL_RATIO;
      setRatio(bestRatio);
      weatherFx.setGraphics(g);
      gi?.setSettings(g); // [gi hook, row 48]
      reflections?.setEnabled(g.reflections); // [reflections hook, row 48]
      requestRender();
    },
    debug: () => ({
      countryside: countryside.debug(), // [countryside hook, row 29]
      gi: gi?.debug(), // [gi hook, row 48]
      reflections: reflections?.debug(), // [reflections hook, row 48]
      babylonRiver, // [reflections hook, row 48]
      waterSurfaceAt: (x: number, z: number) => mirrorPlane(x, z), // [reflections hook, row 48]
      work: { pending: work.pending, report: work.report, resetStats: work.resetStats },
      masonry: masonryStatus,
      paint: paintStatus,
      drawWarm,
      warmStalls: post?.warmStalls,
      shadows: shadows?.report(),
      // For profiling: `.enabled = false` turns either off without a reload.
      shadowMaps: shadows,
      ao: post?.ao,
      post,
      ecology, farmland, vegetation, fieldUniforms, project: terrain.project,
      // Copies shown as a story's (to try per-copy clips: a soldier's fall on clipClock).
      showModels: (list: import("./models").ModelInstance[]) => {
        storyModels = list;
        pushModels();
      },
      creation,
      storyModels,
      wakes, // [wakes hook, row 32]
      // ?depurar: the terrain pieces over a point (cell in metres, attached, shown) and the ground as drawn there against its samples (metres).
      terrainAt: (x: number, z: number) => {
        const pieces: { cell: number | null; parent: boolean; visible: boolean }[] = [];
        for (const [o, b] of occluded) {
          if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
          const d = drawnOf(o);
          pieces.push({ cell: d ? Math.abs(d.p[3] - d.p[0]) / METER : null, parent: !!o.parent, visible: o.visible });
        }
        return { drawn: drawnGround(x, z).at(x, z) / METER, sampled: groundY((z - z0) / perLat, (x - x0) / perLon) / METER, pieces };
      },
      roads: () => roads.report(),
      /** ?depurar: the 2026-12 relief off part by part (webgpu/common.ts reliefOff). */
      reliefOff: (bits: number) => {
        gpu.reliefOff.value = bits;
        requestRender();
      },
      /** ?depurar: the close-up ground's relief by hand (bump, hollows, contrast; 1 = as drawn). */
      soilTune: (bump: number, hollows: number, contrast: number) => {
        gpu.soilTune.value.set(bump, hollows, contrast, 1);
        requestRender();
      },
      reliefGain: (k: number) => {
        gpu.reliefGain.value = k;
        requestRender();
      },
      /** ?depurar: the close-up ground with one part off (webgpu/ground.ts groundView). */
      groundView: (v: number) => {
        gpu.groundView.value = v;
        requestRender();
      },
      hidden: hiddenReport,
      camp, score: score.log(), pads: allPads, baseGroundAt: (x: number, z: number) => groundOf((z - z0) / perLat, (x - x0) / perLon, true) * relief, streams: { fine: fineStream.report(), ultra: ultraStream?.report() }, terrainBatches, camera, controls, scene, renderer, relief, models, towns, cities, heard, cinema, inspect: inspect.debug(), territories: { stats: borders.stats, shown: () => borders.shown().map((t) => t.id), pick: (lat: number, lon: number) => borders.pick(lat, lon)?.id ?? null, hover: (id: string | null) => { borders.hover(id); requestRender(); }, select: (id: string) => inspect.select({ type: "territory", id }) }, water, groundAt: (x: number, z: number) => groundY((z - z0) / perLat, (x - x0) / perLon), profile: () => prof.snapshot(), showProfiler: (v: boolean) => prof.setVisible(v) }),
    setMarkers(states) {
      for (const [id, m] of markers) {
        const state = states.get(id) ?? "idle";
        m.object.element.dataset.state = m.state = state;
        m.object.visible = state !== "hidden";
        labelsDirty = true;
      }
      requestRender();
    },
    duck(on) {
      ambience.duck(on);
      score.duck(on);
    },
    setTime(hour, flowing) {
      sky.setHour(hour);
      timeFlowing = flowing;
      requestRender();
    },
    onHour(fn) {
      hourListener = fn;
    },
    setToday(on) {
      today = on;
      inspect.setToday(on);
      roads.setVisible(!on);
      camp.setShown(!on);
      borders.setVisible(!on);
      for (const b of borderLabels) b.object.visible = !on && shownAt(b, currentYear);
      for (const m of modernLabels) m.object.visible = on;
      labelsDirty = true;
      for (const f of featureLabels) f.object.visible = !on && existsAt(f.feature, currentYear) && creationStage(currentYear) === null;
      requestRender();
    },
    setYear(year) {
      setWeatherYear(year);
      currentYear = year;
      // Before the towns: they tell the tags what stands this year.
      inspect.setYear(year);
      // The roads first: the towns join their gates to them.
      roads.setYear(year);
      towns.setYear(year);
      babylonRiver.setYear(year);
      camp.setYear(year);
      travel.setYear(year);
      // The borders and the far towns' symbols in budgeted steps (they took
      // up to half a second inside React's effect); a newer year drops the
      // older one's unfinished work, so scrubbing builds only the last.
      bordersYear?.cancel();
      bordersYear = work.add("borders", borders.setYearSteps(year), { priority: -1 });
      for (const b of borderLabels) b.object.visible = !today && shownAt(b, year);
      labelsDirty = true;
      // Before Adán nothing has a name yet.
      const stage = creationStage(year);
      for (const f of featureLabels) f.object.visible = !today && existsAt(f.feature, year) && stage === null;
      citiesYear?.cancel();
      citiesYear = work.add("cities", cities.setYearSteps(year), { priority: -1 });
      if (creation) creation.setYear(year, stage);
      else if (year < CREATION_UNTIL && !creationLoading) {
        creationLoading = true;
        import("./creation").then(({ createCreation }) => {
          if (disposed) return;
          creation = createCreation({
            scene,
            camera,
            target: () => controls.target,
            project: terrain.project,
            heightAt: terrain.heightAt,
            isWater: isWaterAt,
            groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
            yOf: (m) => terrain.yOf(m) * relief,
            box: (() => {
              const r = terrain.meta.regions.wide;
              const [ax, az] = terrain.project(r.lat[1], r.lon[0]);
              const [bx, bz] = terrain.project(r.lat[0], r.lon[1]);
              return [ax, az, bx, bz] as [number, number, number, number];
            })(),
            emit: (kind, at, count, spread, scale) => vfx.emit(kind, at, count, spread, scale),
            sound: (name, volume) => void ambience.play(name, volume),
          });
          creation.setYear(currentYear, creationStage(currentYear));
          pendingCreation?.();
          pendingCreation = null;
          requestRender();
        });
      }
      requestRender();
    },
    // [people hook]
    setPeople(on) {
      peopleShown = on;
      storySet = new Set(storyModels);
      countryside.setShown(on);
      pushModels();
      requestRender();
    },
    setRoutes(routes) {
      lastRoutes = routes;
      clearRoutes();
      for (const route of routes) {
        const points = route.points.map((id) => placePosition.get(id)).filter((p): p is THREE.Vector3 => !!p);
        // All of a route's hops in one line (segment pairs): one draw a
        // route, not one a hop (WebGPU's renderer spends CPU on each).
        const pairs: number[] = [];
        for (let i = 0; i < points.length - 1 && i < route.visibleSegments; i++) {
          if (points[i].distanceTo(points[i + 1]) < 0.01) continue;
          const curve = arc(points[i], points[i + 1]).getPoints(32);
          for (let k = 0; k < curve.length - 1; k++) pairs.push(curve[k].x, curve[k].y, curve[k].z, curve[k + 1].x, curve[k + 1].y, curve[k + 1].z);
        }
        if (!pairs.length) continue;
        // As wide on screen at any zoom: a band up close would hide the story.
        const geometry = new LineSegmentsGeometry().setPositions(pairs) as LineGeometry;
        const look = { color: route.color, linewidth: route.emphasis ? 4 : 2, transparent: true, opacity: route.emphasis ? 0.9 : 0.45, fog: false };
        // Wide lines that size themselves to the screen (webgpu/index.ts routeLine).
        routeGroup.add(gpu.routeLine(geometry, look));
      }
      requestRender();
    },
    flyTo(placeIds, options) {
      frameView(
        placeIds.map((id) => placePosition.get(id)).filter((p): p is THREE.Vector3 => !!p),
        options
      );
    },
    playStory(step, options) {
      storyShift = options?.shiftX ?? 0;
      userMoved = false;
      camp.setStory(step.to, step.year);
      const done = story.play(step);
      storyRunning = true;
      void done.finally(() => {
        if (lastPlayed === step) storyRunning = false;
      });
      // The music on the story's own clock.
      score.play(step, story.startedAt());
      const playing = step;
      done.then(() => playing === lastPlayed && score.ended());
      lastPlayed = step;
      return done;
    },
    seekStory(step, t) {
      story.seek(step, t);
      score.seek(step, t);
    },
    playCreation(from, to) {
      creationRunning = true;
      const ended = () => {
        creationRunning = false;
      };
      if (creation) return creation.play(from, to).finally(ended);
      // Still loading: play once it is there.
      return new Promise<void>((done) => {
        pendingCreation = () => void creation?.play(from, to).then(done).finally(ended);
      });
    },
    frameAt(lat, lon, distance, shiftX) {
      const [x, z] = terrain.project(lat, lon);
      // Low over the land, so the sky of each day is seen too.
      frameView([new THREE.Vector3(x, Math.max(groundY(lat, lon), creation?.floor() ?? -Infinity), z)], { distance, shiftX, pitch: 0.42 });
    },
    prefetchStory(step) {
      prefetch?.cancel();
      prefetch = work.add("prefetch", prefetchSteps(step), { idle: true, priority: 10 });
      // Its camp (the Éxodo's stops), laid out ahead too.
      if (step.year != null) camp.prepare(step.to, step.year);
    },
    stopStory() {
      prefetch?.cancel();
      storyRunning = false;
      story.stop();
      camp.setStory(null);
      score.stop();
      cinema.release("inPlace");
    },
    setCine(on) {
      cine = on;
      present();
    },
    onCinema(fn) {
      cinemaListener = fn;
    },
    releaseCamera() {
      cinema.release("restore");
    },
    setLife,
    walk: setWalk,
    groundPoint(clientX, clientY) {
      // March along the ray from the camera until it goes under the ground,
      // then halve the last step: the relief is a height field, not a mesh.
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const { origin, direction } = ray.ray;
      const far = camera.position.distanceTo(controls.target) * 6 + 1;
      const step = far / 400;
      const at = new THREE.Vector3();
      const under = (t: number) => {
        at.copy(origin).addScaledVector(direction, t);
        return at.y <= groundXZ(at.x, at.z);
      };
      let t = 0;
      while (t < far && !under(t + step)) t += step;
      if (t >= far) return null;
      let lo = t;
      let hi = t + step;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (under(mid)) hi = mid;
        else lo = mid;
      }
      at.copy(origin).addScaledVector(direction, hi);
      return { lat: (at.z - z0) / perLat, lon: (at.x - x0) / perLon };
    },
    onWalk: (fn) => {
      walkListener = fn;
    },
    zoomBy(factor) {
      const offset = camera.position.clone().sub(controls.target);
      const distance = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * factor));
      // Toward what was framed, so a place being shown stays on screen.
      const target = focus ? focus.clone().add(controls.target.clone().sub(focus).multiplyScalar(distance / offset.length())) : controls.target.clone();
      fly(target.clone().add(offset.setLength(distance)), target);
    },
    reset() {
      fly(HOME.position.clone(), HOME.target.clone());
    },
    onPick(fn) {
      pick = fn;
    },
    inspect,
    setTerritories(on) {
      territoriesOn = on;
      labelsDirty = true;
      borders.setActive(on);
      if (!on) borders.hover(null);
      for (const b of borderLabels) if (b.id) b.object.element.dataset.active = on ? "1" : "0";
      requestRender();
    },
    dispose() {
      disposed = true;
      story.dispose();
      cinema.dispose();
      creation?.dispose();
      clearInterval(lifeTimer);
      cancelAnimationFrame(lifeFrame);
      prof.dispose();
      walker.dispose();
      window.removeEventListener("keydown", walkKeys, true);
      clearTimeout(streamTimer);
      fineStream.dispose();
      ultraStream?.dispose();
      cancelAnimationFrame(frame);
    clearTimeout(settle);
      observer.disconnect();
      controls.dispose();
      clearRoutes();
      for (const d of disposables) d.dispose();
      for (const m of markers.values()) m.object.element.remove();
      for (const f of featureLabels) f.object.element.remove();
      for (const m of modernLabels) m.object.element.remove();
      for (const b of borderLabels) b.object.element.remove();
      sky.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labels.dispose();
      labelList.remove();
      renderer.domElement.removeEventListener("pointermove", onNameMove);
      renderer.domElement.removeEventListener("pointerdown", onNameDown);
      renderer.domElement.removeEventListener("pointerup", onNameUp);
      renderer.domElement.removeEventListener("pointerleave", onNameLeave);
      storyNote.remove();
    },
  };
  return api;
}
