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
import { createLabelLayer } from "./labels";
import type { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { existsAt, type Place } from "./atlas.mjs";
import { blowClouds, cloudUniforms, createBirds, createCloudLayer, createClouds, GROUND_TILE, kindTexture, lifeTime, normalTexture, storyUniforms } from "./life";
import { cloudClimate, createSky, puffTexture } from "./sky";
import { createWeatherScene } from "./weatherView";
import { createWadis } from "./wadis";
import { currentWeather, sailSet, setWeatherYear, subscribeWeather } from "./weather";
import { createDebris } from "./debris";
import { groundDetailUniforms } from "./groundDetail";
import { createVfx } from "./vfx";
import { createTravel } from "./travel";
import { createProfiler } from "./profiler";
import { createWalk } from "./walk";
import { charactersOf, createStory, type StoryStep } from "./story";
import { createCities, sizeOf, setGpuBlocks } from "./cities";
import { townKind } from "./townSpec.mjs";
import { createContactShadows } from "./contactShadows";
import { currentGraphics, type Graphics } from "./graphics";
import { METER, MODELS } from "./models";
import { CLEARINGS } from "./tableau";
import { countrysideOf, paintableOf } from "./townQueries";
import { createTowns } from "./towns";
import { createInspect, type Inspect } from "./inspect";
import { createCamp } from "./camp";
import { fieldUniforms } from "./farmland";
import { LAKES, LAKE_RAISE, depthTexture, drawnSea, floatShip, rideHeight, type WaterContext } from "./water"; // LAKES: [gi hook, row 48] // LAKE_RAISE, rideHeight: [boats ride hook, row 32]
import { createRoads, type PaintTown } from "./roads";
import { createTerritories, shownAt } from "./territories";
import { createAmbience, levelsFor } from "./ambience";
import { createScore } from "./score";
import { RIFT, inRift as inRiftAt } from "./terrain";
import { isLiving } from "./countryside"; // [people hook]
import { createWakes } from "./wakes"; // [wakes hook, row 32]
import { SKY, disposeFileWorker, loadColors, fetchHeights as fetchHeightsOff, type FineRegion, type TerrainMeta } from "./terrain";
import { createCinema } from "./cinema";
import { releaseLoader } from "./gltf";
import { masonryStatus, onMasonryMaps } from "./masonry";
import { buildTerrainOff, disposeTerrainPaint, paintStatus, startTerrainPaint } from "./terrainPaint";
import { createPictureScale } from "./pictureScale";
import { BUDGET } from "./memory";
import { createFrameWork, type WorkHandle } from "./frameWork";
import { groundPatchSteps } from "./crowdGround";
import { TERRAIN_JSON, preloaded } from "./preload";
import type { Creation } from "./creation";
import { flood } from "./floodState";
import { creationStage } from "../years.mjs";
import { createGroundLookup, createSceneTerrain } from "./sceneGround";
import { createSceneLabels } from "./sceneLabels";
import { createDrawWarm, createSceneWarm } from "./sceneWarm";
import { createSceneLand } from "./sceneLand";

// Before the Flood the creation module may be needed (the creative days,
// Edén's garden): it loads then, and only then.
const CREATION_UNTIL = -2370;
// The year of the journey «babilonia-539», whose hall is made then.
const BABYLON_FALLS = -539;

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
  setRoutes: (routes: { id: string; color: string; points: string[]; visibleSegments: number; emphasis: boolean; name?: string; recent?: number }[]) => void;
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

/** The map can't be drawn here (BibleMap.tsx says so): no WebGPU or no adapter, or the GPU never answered. */
export class MapUnsupported extends Error {
  constructor(readonly reason: "webgpu" | "timeout") {
    super(`the map needs WebGPU (${reason})`);
    this.name = "MapUnsupported";
  }
}

/** The map was left while it loaded: nobody waits for it any more (BibleMap.tsx). */
class MapLeft extends Error {}

/** Lets the page breathe between two parts of the map's making. */
const pause = (_: unknown = 0) => (void _, new Promise<void>((resolve) => setTimeout(resolve, 0)));

export async function createMapScene(
  container: HTMLDivElement,
  places: Place[],
  importance: Map<string, number>,
  left?: AbortSignal
): Promise<MapScene> {
  // The renderer: WebGPU, with compute passes choosing the models to draw
  // and TSL materials (webgpu/). The only one since 2026-12-11 (owner): where
  // the browser has no WebGPU (or no adapter) the map is not drawn and
  // BibleMap.tsx says why (NoWebGPU). Asked for while the terrain loads.
  // Left already (before this file's code arrived): nothing is started. The
  // abort below would never be heard, and a renderer would be made for nobody.
  if (left?.aborted) throw new MapLeft("the map was left before its making began");
  // What the making waits for, for whoever finds a page that never opens
  // (seen three times in the benchmarks, 2026-12-24, with no canvas and no
  // message): read as `data-making` on the map's element.
  const stage = (part: string) => (container.dataset.making = part);
  stage("files");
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
    if (left?.aborted) return null;
    const r = await gpuModule.createRenderer(graphics.stats || (BUDGET.tier !== "low" && !graphics.sharpness));
    return r ? { module: gpuModule, renderer: r } : null;
  })().catch(() => null);
  // The ground's painting worker loads while the files download.
  void startTerrainPaint();
  // Left before there is a scene to dispose: what it started goes at once,
  // not when the rest has been made for nothing (seconds, beside the next
  // map's own making), and whatever still runs stops at the next `here()`.
  let disposed = false;
  let lateTimer = 0;
  const disposables: { dispose: () => void }[] = [{ dispose: disposeTerrainPaint }, { dispose: disposeFileWorker }];
  // The last part of startup is synchronous, but can still throw (e.g.
  // no canvas memory). Keep its cleanup armed until the API is complete.
  const interrupted: (() => void)[] = [];
  const leaveEarly = () => {
    disposed = true;
    clearTimeout(lateTimer);
    void gpuReady.then((g) => {
      if (!g) return;
      releaseLoader(g.renderer);
      g.module.endRenderer(g.renderer);
      g.renderer.domElement.remove();
    });
    for (const d of disposables) d.dispose();
    for (const stop of interrupted) stop();
  };
  left?.addEventListener("abort", leaveEarly, { once: true });
  const here = () => {
    if (left?.aborted) throw new MapLeft("the map was left while it loaded");
  };
  // Pictures drawn in code that need nothing of the map, one a task while it
  // downloads: in the scene's own making they were a third of one long task
  // (2026-12-23). If one fails here it is made there, as before.
  const pictures = (async () => {
    puffTexture();
    await pause();
    const gpu = await gpuReady;
    if (!gpu) return;
    for (const step of gpu.module.prepareGround()) {
      here();
      await pause(step);
    }
  })().catch(() => {});
  const meta: TerrainMeta = await (await fetch(TERRAIN_JSON, { signal: left })).json();
  here();
  // In terrain.ts's worker where there is one (the coarse maps are millions
  // of samples), once the page's preload of the file is in the HTTP cache
  // (preload.ts).
  // Leaving stops the file worker. A preload that finishes later must not
  // start it again in the home page or send old work to the next map.
  const load = async (file: string, width: number) => {
    await preloaded(file);
    here();
    return fetchHeightsOff(file, width);
  };
  // A missing photo only costs the natural colors: the map paints by height then.
  const photo = async (r: Parameters<typeof loadColors>[0]) => {
    if (!r.color) return;
    await preloaded(r.color.file);
    here();
    return loadColors(r).catch(() => undefined);
  };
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
  here();
  stage("gpu");
  const gpuChoice = await Promise.race([gpuReady, new Promise<"late">((resolve) => (lateTimer = window.setTimeout(() => resolve("late"), 20000)))]);
  clearTimeout(lateTimer);
  here();
  if (gpuChoice === "late") {
    left?.removeEventListener("abort", leaveEarly);
    leaveEarly();
    throw new MapUnsupported("timeout");
  }
  if (!gpuChoice) throw new MapUnsupported("webgpu");
  // The coarse maps painted in terrainPaint.ts's worker where it runs (1.5-4 s
  // of the main thread before the first picture on a phone), with the normal
  // maps the ground is lit by.
  stage("ground");
  const built = await buildTerrainOff(meta, wideData, detailData, { wide: wideColors, detail: detailColors, fine: fineColors });
  const terrain = built.m;
  stage("pictures");
  await pictures;
  stage("water");
  // --- The water's depth (webgpu/water.ts), a map a task -------------------
  // Pauses are safe only up to here: from the scene on, the closures refer to
  // what is made further down, and what they start could answer in a pause.
  const waterContext: WaterContext = {
    project: terrain.project,
    wide: terrain.meta.regions.wide,
    detail: terrain.meta.regions.detail,
    depthAt: (lat, lon) => {
      const h = terrain.heightAt(lat, lon);
      // A lake's edge cells are part hillside in these coarse heights and
      // read up to tens of metres over its surface: taken for land, they were
      // holes in the lake (off Genesaret and Capernaúm, the ground's flat
      // blue paint in them). Its surface can go there: where the ground as
      // drawn is over it, the ground hides it.
      if (inRiftAt(lat, lon) && LAKES.some((l) => lat > l.lat[0] && lat < l.lat[1] && lon > l.lon[0] && lon < l.lon[1] && h <= l.level + 40)) return 150;
      if (!terrain.waterAt(h, lat, lon)) return 0;
      // The lakes' depth isn't in the data (it records their surface).
      return inRiftAt(lat, lon) ? 150 : Math.max(6, -h);
    },
    floorAt: (lat, lon) => (inRiftAt(lat, lon) ? 0 : Math.max(0, terrain.meshY(lat, lon) / terrain.yOf(-1))),
    lakeY: (meters) => terrain.yRift(meters),
    rift: RIFT,
  };
  await pause();
  here();
  const depthWide = depthTexture(waterContext.wide, waterContext.depthAt, 1, terrain.wideHeights, waterContext.detail);
  await pause();
  here();
  const waterDepths = { wide: depthWide, detail: depthTexture(waterContext.detail, waterContext.depthAt, 1, terrain.detailHeights) };
  await pause();
  // The last pause before the scene is built.
  here();
  stage("scene");
  const project = (lat: number, lon: number) => {
    const [x, z] = terrain.project(lat, lon);
    return new THREE.Vector2(x, z);
  };
  // The map's projection is linear: back from world x/z to longitude/latitude.
  const [x0, z0] = terrain.project(0, 0);
  const perLon = terrain.project(0, 1)[0] - x0;
  const perLat = terrain.project(1, 0)[1] - z0;
  // The relief is drawn 7 times higher than real so the hills read from afar
  // (terrain.ts). Close to the ground that turns a town on a slope into a
  // cliff, so the height eases down to the real one as the camera comes
  // down: everything placed on the ground uses this factor.
  // About 1.5 times the real height from some 15 km up (a little more than real,
  // so the hills still read), the full 7 from about 300 km.
  const NEAR_RELIEF = 1.5 / 7;
  let relief = 1;
  // Bumped whenever the drawn ground changes (relief, tiles, pads): the feet on hills' ground is made again.
  let groundEpoch = 0;
  // The ground as drawn: a loaded fine tile's own heights where there is one (sceneGround.ts).
  const grounds = createGroundLookup(terrain);
  const { fineGrounds, ultraGrounds, groundOf } = grounds;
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
  interrupted.push(() => prof.dispose());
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
  // With the upscaling the canvas stays whole and the scene's share of it
  // follows the card (pictureScale.ts); without it (phones, other smoothings)
  // the canvas itself changes size, by the rule below.
  const picture = createPictureScale(gpu.MIN_RENDER_SCALE, prof.timing);
  const passScaled = () => !!post?.upscaling && !pinnedRatio;
  let compilingSince = 0;
  let compiledAt = 0;
  // The last story step whose shots directed the camera.
  let shotStep: unknown = null;
  let lastCut = 0;
  const pace = (now: number, resting: boolean) => {
    const times = prof.takeGpuTimes();
    const cut = cinema.cut !== lastCut;
    lastCut = cinema.cut;
    if (cinema.directing) shotStep = lastPlayed;
    if (prof.busy() || pinnedRatio) return;
    quicken(now, times);
    if (passScaled()) {
      // Set while the map was opening, before there was an upscaling.
      slowDevice = false;
      // Opening, or shaders being compiled: the frames and the GPU are busy
      // with that. (Compiled while frames go on, 4 s at most, one batch after
      // another counted together: on a full card it can take long, just when
      // a coarser picture helps.)
      if (post?.compiling) {
        compilingSince ||= now;
        compiledAt = now;
      } else if (now - compiledAt > 2000) compilingSince = 0;
      if (!pictured || post?.warming || (post?.compiling && now - compilingSince < 4000)) return picture.pause();
      for (const ms of times) picture.gpuTime(ms, now);
      picture.view(camera.position.distanceTo(controls.target), !!flight, now);
      // A step counts as filmed while its camera is the story's: not once the
      // user has taken it (shots let go, a drag, a walk).
      const filming = storyRunning && !userMoved && !walking && (cinema.directing || shotStep !== lastPlayed) ? lastPlayed : null;
      if (!picture.frame(now, resting, filming, cut)) return;
      bestRatio = FULL_RATIO * picture.scale;
      setRatio(bestRatio);
      prof.newSize();
      return;
    }
    // Reads the frame rate: not while frames are let go on purpose.
    if (resting) {
      lastLife = 0;
      return;
    }
    if (lastLife && now - lastLife < 100) {
      frameSum += now - lastLife;
      frameCount++;
    }
    lastLife = now;
    if (frameCount < 30) return;
    const mean = frameSum / frameCount;
    frameSum = frameCount = 0;
    // Frames held to the display (~16.7 ms) say nothing about room to spare:
    // try a little sharper now and then, and step back if it doesn't hold.
    const room = mean < 12 || (mean < 18 && now - lastProbe > 6000);
    if (room && mean >= 12) lastProbe = now;
    // Down to one pixel per point. Twice the step when frames are far too
    // slow (under ~30 a second).
    const next = mean > 20 ? Math.max(1, bestRatio - (mean > 33 ? 0.5 : 0.25)) : room ? Math.min(FULL_RATIO, bestRatio + 0.25) : bestRatio;
    if (next !== bestRatio) {
      bestRatio = next;
      setRatio(bestRatio);
      lastLife = 0;
    }
  };
  // A device found slow is given another chance, except the phones: the page
  // may have opened while the machine was busy. After 10 s, twice as long
  // each time it proves slow again, and not while the GPU still needs more
  // than half a frame.
  let slowSince = 0;
  let slowWait = 10000;
  const quicken = (now: number, times: number[]) => {
    if (!slowDevice || BUDGET.tier === "low") return;
    slowSince ||= now;
    if (times.some((ms) => ms > 9)) slowSince = Math.max(slowSince, now - slowWait + 2000);
    if (now - slowSince < slowWait) return;
    slowDevice = false;
    slowFrames = slowSince = 0;
    slowWait *= 2;
  };
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  delete container.dataset.making;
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
  interrupted.push(() => labels.dispose(), () => labelList.remove());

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
  interrupted.push(() => sky.dispose());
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
  interrupted.push(() => controls.dispose());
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
  disposables.push(detailMaterial, wideMaterial, wideTexture, detailTexture, wideKind, detailKind);
  if (post) disposables.push(post);
  // The building work's frame budget (frameWork.ts): towns, regrounding,
  // card bakes, roads, a few milliseconds after each frame. Less while the
  // camera moves (movedAt, set in render).
  let movedAt = 0;
  const work = createFrameWork({ moving: () => performance.now() - movedAt < 300, requestRender: () => requestRender(), hold: () => !!post?.warming || !!post?.compiling });
  disposables.push(work);
  // Pipelines made before they are drawn (sceneWarm.ts).
  const warmer = createSceneWarm({
    post,
    scene,
    work,
    isDisposed: () => disposed,
    requestRender: () => requestRender(),
    reflections: () => reflections,
    terrainGroup: () => terrainGroup,
    hiddenLayers: () => [...story.kit(), flora.mesh, grass.mesh, cover.group],
  });
  const { warm, warmLater } = warmer;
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

  // --- The ground: the maps' chunks, the fine tiles streamed, the pads (sceneGround.ts)
  const ground = createSceneTerrain({
    scene,
    camera,
    controls,
    params,
    gpu,
    shadows,
    built,
    meta,
    terrain,
    colors: { wide: wideColors, detail: detailColors, fine: fineColors },
    textures: { wide: wideTexture, detail: detailTexture, wideKind, detailKind, wideNormals, detailNormals },
    wideMaterial,
    detailMaterial,
    disposables,
    maxAnisotropy,
    grounds,
    frame: { x0, z0, perLat, perLon },
    groundY,
    relief: () => relief,
    isDisposed: () => disposed,
    requestRender: () => requestRender(),
    bumpEpoch: () => {
      groundEpoch++;
    },
    onGroundChanged: (areas) => {
      cities.refreshGround(areas);
      // At the same relief: only what stands where the ground is new moves.
      groundEpoch++;
      standNames();
      regroundTowns(areas);
      wadis.groundChanged(areas);
    },
    onPadsMoved: (areas) => {
      if (areas.length) cities.refreshGround(areas);
      vegetation.reground();
      flora.reground();
      grass.reground();
      cover.reground();
      roads.reground();
    },
  });
  interrupted.push(() => ground.dispose());
  const { terrainGroup, terrainBatches, occluded, tileLods, updateTileLod, drawnOf, drawnGround, padsByTown, updatePads, fineStream, ultraStream, requestStream, hideBehindHills, hiddenReport } = ground;

  // --- Places and the names on the map (sceneLabels.ts) ----------------------------
  let pick: (id: string) => void = () => {};
  let pickRoute: (id: string) => void = () => {};
  const names = createSceneLabels({
    container,
    canvas: renderer.domElement,
    camera,
    controls,
    labels,
    labelList,
    places,
    importance,
    project,
    groundY,
    frame: { x0, z0, perLat, perLon },
    isDisposed: () => disposed,
    // (Drawn over the picture, after the smoothing.)
    requestRender: () => requestRender(true),
    pick: (id) => pick(id),
    selectTerritory: (id) => inspect.select({ type: "territory", id }),
    territoryAt: (x, z) => (today ? null : (borders.pick((z - z0) / perLat, (x - x0) / perLon)?.name ?? null)),
    isWater: (x, z) => isWaterAt((z - z0) / perLat, (x - x0) / perLon),
    selectRoute: (id) => pickRoute(id),
    standsAt: (x, y) => inspect.standsAt(x, y),
    cameraTaken: () => cinema.owns,
  });
  interrupted.push(() => names.removeElements(), () => names.removeListeners());
  const { placePosition, markers, featureLabels, modernLabels, borderLabels, placeLabels } = names;
  // Today ("Hoy"): the countries, cities and landmarks of now, in place of
  // the Bible's.
  let today = false;

  // The places, their names and the journeys' lines on the ground as it is now.
  const standNames = () => {
    let moved = false;
    for (const place of places) {
      const position = placePosition.get(place.id)!;
      const y = groundY(place.lat, place.lon);
      if (y === position.y) continue;
      moved = true;
      position.y = y;
      markers.get(place.id)?.object.position.setY(y + names.lift);
    }
    for (const f of featureLabels) f.object.position.setY(Math.max(0, groundY(f.feature.lat, f.feature.lon)) + names.lift);
    for (const l of [...modernLabels, ...borderLabels]) l.object.position.setY(Math.max(0, groundY(l.at[0], l.at[1])) + names.lift);
    names.dirty = true;
    if (moved) standRoutes();
  };
  const setRelief = (k: number) => {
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
    standNames();
    cities.setRelief(k);
    towns.setRelief(k);
    gpuModels.setRelief(k);
    water.setRelief(k);
    regroundTowns();
  };

  // --- Routes ---------------------------------------------------------------------
  const routeGroup = new THREE.Group();
  scene.add(routeGroup);

  // --- Cities: small 3D towns, as they were in the year shown ---------------------
  setGpuBlocks(gpu.blockNodeMaterial as unknown as (stone?: boolean) => THREE.Material);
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
    // And its people made ready to draw, after all that this step still waits for.
    const { models: cast, named } = story.cast(step);
    gpuModels.ahead(cast.slice(0, named));
  }
  let bordersYear: WorkHandle | null = null;
  let citiesYear: WorkHandle | null = null;
  const borders = createTerritories(terrain.project, terrain.meta.regions.wide, terrain.meta.regions.detail);
  borders.setVisible(true);
  disposables.push(borders);

  // --- Water: the sea and the lakes as their own surfaces (water.ts) -------------
  // Meshes that follow the camera, with FFT waves (webgpu/water.ts).
  // The bed under the water, as the ground's meshes draw it (terrain.ts bedDrop).
  const bedAt = (x: number, z: number) => {
    const lat = (z - z0) / perLat;
    const lon = (x - x0) / perLon;
    const y = groundFull(lat, lon);
    return y - terrain.bedDrop(lat, lon, y);
  };
  const water = gpu.createGpuWater({ ...waterContext, depths: waterDepths, renderer, camera, groundAt: bedAt, environment: () => scene.environment, horizon: fog.color, hour: () => sky.hour });
  scene.add(water.group);
  disposables.push(water);
  water.setRelief(relief);
  // Kept by its module: a map left close down and opened again from afar
  // would count its heights with the last one's relief (snow on every land).
  fieldUniforms.fieldMeters.value = 10000 / 7 / relief;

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
  const gpuModels = gpu.createGpuModels(scene, camera, renderer, (quiet) => requestRender(quiet), work, (object, into, turn) => {
    // In the chain of warms, a few at once; frames go on meanwhile. A
    // level's fade draws (the view's), or a card bake (`into` its target).
    const run = (built: () => void) => {
      if (disposed || !post) return undefined;
      (object.userData.begun as (() => void) | undefined)?.();
      return post.warm(object as never, undefined, false, (into ?? null) as never, built);
    };
    return warmer.enqueue(run, turn, !into);
  }, !!shadows);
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
  // New draws have their pipelines made before they are first drawn (sceneWarm.ts).
  const { drawWarm, warmNewDraws } = createDrawWarm({
    controls,
    // [story hitch] And Babilonia's river, built when the view first comes near it.
    parents: () => [models.group, towns.group, towns.blockGroup, routeGroup, babylonRiver.group],
    reflections,
    warm,
    requestRender: () => requestRender(),
    firstWarmDone: () => firstWarm === "done",
    walking: () => walking,
    storyRunning: () => storyRunning,
    flying: () => !!flight,
    directing: () => cinema.directing,
  });
  prof.setExtra(gpuModels.stats);
  // Only cities get a town, by their kind in places.json: an id list of the
  // places without one missed every new mountain and island, which then grew
  // a village (Gólgota, Getsemaní). The stops of the Éxodo get Israel's own
  // camp (camp.ts), only while Israel is there.
  // Inside Israel's camp (camp.ts, made below): no trees, grass or stones among the tents.
  let campContains = (x: number, z: number) => (void x, void z, false);
  // Where the camera is going, told to the ground and the towns before it gets
  // there: a fresh page holds its frames while shaders are made, and a cut or
  // a flight shows only 1-2 s after it was asked for.
  let boundTo: { x: number; z: number; eye: THREE.Vector3; since: number } | null = null;
  let fieldsTask: WorkHandle | null = null;
  const towns = createTowns({
    clearings: CLEARINGS,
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
    groundWith: (pads) => {
      const at = grounds.groundWith(pads);
      return (x, z) => at((z - z0) / perLat, (x - x0) / perLon);
    },
    nearRelief: NEAR_RELIEF,
    bring: (copies) => gpuModels.bring(copies, boundTo?.eye),
    // (The land is made after the towns.)
    fieldsAhead: (next) => {
      fieldsTask?.cancel();
      const task = (fieldsTask = work.add("fields ahead", fieldsAheadSteps(next), { drawless: true, priority: -1 }));
      return () => task.done;
    },
    showFields: (shown) => {
      // The hamlets' ways and the plants follow (afterTownsSteps).
      if (!fieldsTask) return;
      fieldsTask.cancel();
      farmland.showAhead(shown);
      fieldsTask = null;
    },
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
    ground: () => ({ meta: terrain.meta, wide: terrain.wideHeights, detail: terrain.detailHeights, relief, ultra: ultraGrounds, fine: fineGrounds, ahead: { ultra: grounds.ultraAhead, fine: grounds.fineAhead } }),
    groundComing: (box) => ground.coming(box),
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
      .map((p) => ({ ...p, ...townKind(p.id) }))
      .filter((p) => p.kind === "city" || p.open === "camp")
      .map((p) => ({
        id: p.id,
        lat: p.lat,
        lon: p.lon,
        from: p.years?.[0] ?? p.from ?? undefined,
        until: p.years?.[1] ?? p.until ?? undefined,
        size: sizeOf(p.id, 0),
        israel: p.israel,
        open: p.open,
        fate: p.fate,
      })),
  });
  // The land round the towns (sceneLand.ts): its ecology, the fields, Babilonia's
  // river, the trees, and the grass, flowers, stones and shrubs round the camera.
  const land = createSceneLand({
    scene,
    camera,
    params,
    gpu,
    shadows,
    built,
    terrain,
    disposables,
    work,
    grounds,
    frame: { x0, z0, perLat, perLon },
    groundFull,
    groundY,
    relief: () => relief,
    today: () => today,
    towns,
    campContains: (x, z) => campContains(x, z),
  });
  const { landAt, ecology, babylonRiver, farmland, countryside, terraceWalls, vegetation, flora, grass, cover } = land;
  riverSurface = babylonRiver.surfaceAt; // [reflections hook, row 48]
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
  let hearthSeen: ReturnType<typeof towns.hearths> | null = null;
  let hearthStops: (() => void)[] = [];
  let kilnSeen: ReturnType<typeof countryside.smokes> | null = null;
  const lightHearths = () => {
    const list = towns.hearths();
    // The same list until the towns near the camera change (towns.ts).
    const kilns = countryside.smokes();
    if (list === hearthSeen && kilns === kilnSeen) return;
    hearthSeen = list;
    kilnSeen = kilns;
    const key = [...list.map((h) => `${h.x.toFixed(4)},${h.z.toFixed(4)}`), ...kilns.map((k) => `${k.x.toFixed(4)},${k.y.toFixed(4)},${k.z.toFixed(4)}`)].join(";");
    if (key === hearthKey) return;
    hearthKey = key;
    for (const stop of hearthStops) stop();
    hearthStops = list.flatMap((h) => {
      const at = new THREE.Vector3(h.x, groundY((h.z - z0) / perLat, (h.x - x0) / perLon) + (h.camp ? 0.3 : 3.5) * 0.0001, h.z);
      return h.camp ? [vfx.source("fire", at, 14, 0.6, 1), vfx.source("smoke", at, 2, 0.5, 1.5)] : [vfx.source("smoke", at, 0.6, 0.3, 1)];
    });
    // [countryside hook, row 29] The lime kilns and the potters'.
    for (const k of kilns) hearthStops.push(vfx.source("smoke", new THREE.Vector3(k.x, k.y, k.z), k.rate, k.spread, k.scale));
  };
  let lastVfx = performance.now() / 1000;
  let townModels: import("./models").ModelInstance[] = [];
  // The relief they stand on, and what the towns do once these copies are on screen (towns.ts onModels).
  let townRelief = 1;
  let townsShown: () => void = () => {};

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
    surfaceAt,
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
  const wadis = createWadis({ work, groundAt: (x, z) => groundFull((z - z0) / perLat, (x - x0) / perLon), requestRender: () => requestRender() });
  disposables.push(wadis);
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
  let sailedAt = 0;
  const moveBoats = (seconds: number) => {
    // The lake's surface, at its own level below the sea.
    const lakeY = terrain.yRift(-212) * relief;
    for (const b of boats) {
      const a = b.phase + seconds * b.speed;
      const x = b.home[0] + Math.cos(a) * b.r;
      const z = b.home[1] + Math.sin(a) * b.r * 0.6;
      // Heading along the way it drifts.
      b.inst.yaw = Math.atan2(-Math.sin(a) * b.r, Math.cos(a) * b.r * 0.6);
      // The sail hoisted or taken in over some three seconds, as the way it goes meets the wind.
      if (b.lake) {
        const want = sailSet(b.inst.yaw, (Math.hypot(Math.sin(a), Math.cos(a) * 0.6) * b.r * b.speed) / METER);
        const now = b.inst.sail ?? want;
        const step = Math.min(0.1, Math.max(0, seconds - sailedAt)) / 3;
        b.inst.sail = now + Math.max(-step, Math.min(step, want - now));
      }
      // [boats ride hook, row 32] The fishing boats over the drawn waves, the ships down in them (water.ts).
      if (b.lake) b.inst.position.set(x, lakeY + LAKE_RAISE + rideHeight(seconds, b.phase) * METER, z);
      else floatShip(b.inst, x, z);
    }
    sailedAt = seconds;
  };
  moveBoats(0);
  // Travellers on the roads and ships between the ports (travel.ts).
  const PORTS = ["tiro", "sidon", "cesarea", "seleucia", "salamina", "pafos", "atalia", "troas", "neapolis", "corinto", "efeso", "mileto", "mira", "siracusa", "regio", "puteoli", "bellos-puertos", "malta", "cencreas", "ason", "mitilene", "cos", "rodas", "patara", "tolemaida", "cnido"];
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
  const pickGlow = gpu.createPickGlow({
    scene: scene as never,
    camera: camera as never,
    renderer,
    copies: gpuModels.picked as never,
    requestRender: () => requestRender(),
    // Off the frame, in the chain of warms, as the models' own.
    warm: (object, into) => warmer.enqueue(() => (disposed || !post ? undefined : post.warm(object as never, undefined, false, (into ?? null) as never))),
  });
  disposables.push(pickGlow);
  let helperOn = false;
  // Not in Hoy: the territories aren't drawn there.
  const groundPicks = () => (names.territoriesOn || helperOn) && !today;
  // Name tags, highlight and picking of buildings and people (inspect.ts).
  const inspect = createInspect({
    container,
    canvas: renderer.domElement,
    tapTaken: (e) => e === names.nameTap,
    nameOver: names.nameOver,
    underPanel: names.underPanel,
    makeRoom: names.makeRoom,
    settling: () => towns.busy() || (!!afterTowns && !afterTowns.done),
    camera,
    requestRender: (quiet) => requestRender(quiet),
    project: terrain.project,
    extra: () => [vegetation.instances(), boats.map((b) => b.inst), travel.instances(), countryside.hamlets()],
    viewDistance: () => camera.position.distanceTo(controls.target),
    glow: pickGlow.set,
    shapeOf: towns.shapeOf,
    aboard: () => story.aboard(),
    cameraTaken: () => cinema.owns,
    workplaces: () => [...countryside.workplaces(), ...boats.map((b) => b.inst)],
    // With "Territorios" or «¿Qué es esto?» on, the territory under the pointer
    // where nothing stands: its id read at the ground point (territories.ts).
    onHelper: (on) => {
      helperOn = on;
      borders.setPicking(on || names.territoriesOn);
      if (!groundPicks() && borders.hover(null)) requestRender();
    },
    ground: {
      pick: (ray) => {
        const t = groundPicks() ? territoryUnder(ray) : null;
        return t ? { type: "territory", id: t.id } : null;
      },
      hover: (ray) => {
        const t = ray && groundPicks() ? territoryUnder(ray) : null;
        if (borders.hover(t?.id ?? null)) requestRender();
        return !!t;
      },
      choose: (picked) => {
        borders.choose(picked?.type === "territory" ? picked.id : null);
        requestRender();
      },
      has: (id) => borders.at(currentYear).some((t) => t.id === id),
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
  const wakes = createWakes(gpu.wakeMaterial() as unknown as Parameters<typeof createWakes>[0]); // [wakes hook, row 32]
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
  // The plants, travellers, field workers and hamlets come and go as the camera
  // moves, several times a second: a change of theirs alone replaces only them
  // (webgpu/models.ts setLoose), not the ~435,000 copies of 30 E.C.
  // A story's people too: the teachers in the temple, shown once its court
  // stands, came half a second later, after the whole city was placed again.
  let looseChanged = false;
  const pushLoose = () => {
    const loose = primeval() ? [] : flood.alone ? [...storyModels, ...(flood.bare ? [] : vegetation.instances())] : [...storyModels, ...vegetation.instances(), ...travel.instances(), ...countryside.instances() /* [countryside hook, row 29] */, ...countryside.hamlets()].filter(peopleFilter /* [people hook] */);
    contact?.setLoose(loose);
    wakes.setLoose(loose); // [wakes hook, row 32]
    return loose;
  };
  const pushModels = () => {
    // The usual view keeps everybody. Avoid filtering hundreds of
    // thousands of copies into a second temporary array on each swap.
    const own = primeval() || flood.alone ? [] : peopleShown ? townModels : townModels.filter(peopleFilter);
    const list = primeval()
      ? [...storyModels, ...creation!.models()]
      : flood.alone
      ? []
      : own.concat([...boats.map((b) => b.inst), ...camp.instances(), ...(creation?.models() ?? [])].filter(peopleFilter));
    models.set(list, pushLoose(), { count: own.length, relief: townRelief }, townsShown);
    setAside(list); // [wakes hook, row 32]
  };
  // Changes found in one frame (the trees, travellers, field workers and
  // creation's animals each move their copies as the camera goes) make one
  // new list, not one each: each list is ~175,000 copies to hand over.
  // The page's changes too (a story opened sets the year, its camp and its
  // people, one after another): each made its own list inside React's work.
  let modelsChanged = false;
  const changeModels = () => {
    modelsChanged = true;
    requestRender();
  };
  campChanged = (ground) => {
    changeModels();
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
  towns.onModels((list, relief, shown) => {
    townModels = list;
    townRelief = relief;
    townsShown = shown;
    // One list a frame (changeModels), with whatever else changed in it.
    changeModels();
  });
  towns.onShown((list) => {
    // (The new year's city wall may stand where he was.)
    if (walking && walker.setDown((x, z) => towns.streetNear(x, z, true))) requestRender();
    // What follows the towns, a part a frame just after them: all in the
    // swap's own frame it was most of a 340 ms one on a slow phone. A newer
    // swap starts it again from the top.
    afterTowns?.cancel();
    afterTowns = work.add("after towns", afterTownsSteps(list), { priority: -1, drawless: true });
  });
  let afterTowns: WorkHandle | null = null;
  function* fieldsAheadSteps(next: Parameters<typeof countrysideOf>[0]): Generator<unknown, void, undefined> {
    const towns = paintableOf(next);
    yield "ways";
    const ways = yield* roads.pathsAheadSteps(towns);
    yield "ways";
    const roadDistance = yield* ecology.roadsAheadSteps(ways.key, ways.list);
    yield* farmland.aheadSteps(yield* countrysideOf(next), currentYear, boundTo ?? controls.target, roadDistance);
  }
  // Kept outside the steps: a run cancelled between the roads and the plants
  // must not lose that the ways are new.
  let newWays = false;
  function* afterTownsSteps(list: typeof townModels): Generator<unknown, void, undefined> {
    yield* inspect.setTownSteps(list, towns.blocks());
    yield "names";
    // The highways stop at the gates of the towns built now.
    roads.reground();
    // Their farmland, and no trees in the streets of a town just built.
    const r = roads.paths();
    yield "paths";
    newWays = (yield* ecology.setRoadsSteps(r.key, r.list)) || newWays;
    yield "roads";
    const country = yield* towns.countryside();
    yield "country";
    const moved = yield* farmland.setTownsSteps(country, currentYear);
    if (moved || newWays) {
      countryside.relay(); // [countryside hook, row 29] the hamlets keep off the year's towns and ways, and the plants off the hamlets
      vegetation.reset();
    }
    // The grass, shrubs and flowers round the camera laid again off the new ways.
    if (newWays) {
      grass.reground();
      cover.reground();
      flora.reground();
    }
    newWays = false;
    requestRender();
  }
  disposables.push(models, towns);
  // How moist the country round each town is, for its soil (townZones, in
  // render). Read in steps: each look past a town's edge falls on land of its
  // own, whose ecology tile (500 m) is worked out when first read, and the
  // nearest towns' together, in the frame of a cut to a filmed step or of a
  // new year's towns, took 100-270 ms of it (2026-12-23). Until a town's is
  // known it has a middling soil.
  type SoilZone = { cx: number; cz: number; r: number; key: string };
  const moistRound = new Map<string, { value: number; ground: number; tiles: number }>();
  let soilVersion = -1;
  let soilZones: SoilZone[] = [];
  // A flight changes the nearest towns every few kilometres, but their
  // outlines only change when a new set of towns is shown.
  const nearestSoils = (target: THREE.Vector3) => {
    if (soilVersion !== towns.version()) {
      soilVersion = towns.version();
      soilZones = towns.paintable().map(({ box }) => {
        const cx = (box[0] + box[2]) / 2;
        const cz = (box[1] + box[3]) / 2;
        const r = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2;
        return { cx, cz, r, key: `${cx},${cz},${r}` };
      });
    }
    return soilZones
      .map((zone) => ({ zone, d: Math.hypot(zone.cx - target.x, zone.cz - target.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, gpu.TOWN_ZONES)
      .map(({ zone }) => zone);
  };
  let moistTask: WorkHandle | null = null;
  function* moistSteps(near: SoilZone[]): Generator<unknown, void, undefined> {
    for (const [i, t] of near.entries()) {
      // The slot was filled from the cache already. Re-sample only when
      // terrain changed, including while these eight reads were in flight.
      const cached = moistRound.get(t.key);
      const ground = groundEpoch;
      const tiles = ecology.epoch();
      if (cached?.ground === ground && cached.tiles === tiles) continue;
      // The middle of eight looks past its edge.
      const moist: number[] = [];
      for (let k = 0; k < 8; k++) {
        const f = ecology.sample(t.cx + Math.cos((k * Math.PI) / 4) * (t.r + 1200 * METER), t.cz + Math.sin((k * Math.PI) / 4) * (t.r + 1200 * METER));
        if (f.water < 0.5) moist.push(f.moist);
        yield;
      }
      moist.sort((a, b) => a - b);
      const m = moist[moist.length >> 1] ?? 0.3;
      moistRound.set(t.key, { value: m, ground, tiles });
      (gpu.townLand.array as THREE.Vector4[])[i].x = m;
      requestRender();
    }
  }
  let currentYear = NaN;
  let waysOf = 0;
  let symbolsOf = 0;
  let hallTask: WorkHandle | null = null;
  let floodTask: WorkHandle | null = null;
  let lastZones = "";
  let lastTick = performance.now() / 1000;
  let lastCreation = lastTick;
  // Building a town again on new ground, at most every so often while zooming.
  let townTimer = 0;
  // The areas of ground changed since the last time, and whether the relief did: all of it.
  let townAreas: THREE.Box3[] = [];
  let reliefMoved = false;
  const regroundTowns = (areas?: THREE.Box3[]) => {
    if (areas) townAreas = [...townAreas, ...areas];
    else reliefMoved = true;
    clearTimeout(townTimer);
    townTimer = window.setTimeout(() => {
      // Once lumped into one task of up to 1.5 s: now a step each on the
      // frame budget (frameWork.ts), before the towns it sets building. A
      // newer change starts again from the top.
      regrounding?.cancel();
      regrounding = work.add("reground", regroundSteps(), { priority: -1, drawless: true });
      // The relief steps every ~170 ms while zooming: once it rests. (At 150
      // ms each step stood every town, and laid the plants round them, again
      // in the middle of the zoom.)
    }, reliefMoved ? 220 : 150);
  };
  let regrounding: WorkHandle | null = null;
  function* regroundSteps(): Generator<unknown, void, undefined> {
    // What changed is taken here, when the step runs, not when it is queued:
    // a newer change cancels a task still waiting, and its own few tiles
    // then stood for a new relief too. The towns stayed at the old relief's
    // height, kilometres over their streets.
    const renewed = townAreas;
    const whole = reliefMoved;
    townAreas = [];
    reliefMoved = false;
    towns.reground(whole ? undefined : renewed, renewed);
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
  // With animation off, an unchanged view should come to rest.
  let lifeOn = false;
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
  let lastFlood = "falsefalse";
  let lastSea = false;
  const drawnFrom = new THREE.Vector3();
  const drawnTurn = new THREE.Quaternion();
  let inputAt = 0;
  let gripAt = 0;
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
    if (storyRunning || creationRunning || flight || walking || cinema.directing || cine || names.fading || post?.wantsFrame()) return 0;
    const w = currentWeather();
    const near = camera.position.distanceTo(controls.target) < FINE_MOTION;
    // The birds keep their size on screen from any height (life.ts): they
    // fly at 60 too while they show; so do travellers on the roads.
    const moving = near || birds.mesh.visible || travel.instances().length > 0 || vfxBusy;
    return moving || w.rain + w.snow + w.hail + w.dust > 0.02 || w.storm > 0 ? 1000 / 60 : 1000 / 30;
  };
  // The last input of any kind, and the last that moves the map itself (a
  // wheel, a pointer with a button or a finger down).
  const onInput = (e: Event) => {
    inputAt = performance.now();
    // A walker moves only in a frame, and his keys go to the window: at rest nothing drew one.
    if (walking && !lifeOn && (e.type === "keydown" || e.type === "pointerdown")) requestRender(true);
    // (On the map only, where the controls listen: a click or a wheel on a panel moves nothing.)
    if (e.target !== renderer.domElement || !(e.type === "wheel" || (e.type === "pointermove" && (e as PointerEvent).buttons))) return;
    gripAt = inputAt;
    // (The controls tell of a drag only every 10 m: in a street that is too late.)
    if (!lifeOn) requestRender(true);
  };
  const INPUTS = ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"] as const;
  for (const type of INPUTS) window.addEventListener(type, onInput, { capture: true, passive: true });
  disposables.push({ dispose: () => INPUTS.forEach((type) => window.removeEventListener(type, onInput, { capture: true })) });
  const lifeLoop = (t: number) => {
    lifeFrame = requestAnimationFrame(lifeLoop);
    if (lastRaf) picture.screenFrame(t - lastRaf);
    if (lastRaf && t - lastRaf < 50) displayFrame = displayFrame * 0.95 + (t - lastRaf) * 0.05;
    lastRaf = t;
    lifeSkip = !lifeSkip;
    if (slowDevice && lifeSkip && !pinnedRatio) return;
    if (document.visibilityState === "visible") {
      const now = performance.now();
      pace(now, idleGap(now) > 0);
      tick();
    }
  };
  const setLife = (on: boolean) => {
    // Ambient smoke can otherwise request another eight seconds of
    // frames on its own. A story still needs its fire and spray.
    if (lifeOn && !on && !names.storyOpen) vfx.sweep();
    lifeOn = on;
    cancelAnimationFrame(lifeFrame);
    lifeFrame = on ? requestAnimationFrame(lifeLoop) : 0;
    birds.mesh.visible = on;
    if (atRest) {
      atRest = false;
      setRatio(bestRatio);
      // (The still picture's full-size times are not this scale's.)
      prof.newSize();
    }
    tick();
    // The picture left standing is the still one, at full sharpness.
    if (!on) settleSoon();
  };
  // The journeys' lines shown and the places each hop goes between, to move
  // them with the ground without making them again (standRoutes).
  type RouteLine = { geometry: LineSegmentsGeometry; hops: [THREE.Vector3, THREE.Vector3][] };
  let routeLines: RouteLine[] = [];
  const HOP = 32;
  /** Writes a route's hops as segment pairs, HOP segments each. */
  const writeHops = (out: Float32Array, hops: RouteLine["hops"]) => {
    let n = 0;
    for (const [a, b] of hops) {
      const { v0, v1, v2 } = arc(a, b);
      for (let k = 0; k < HOP; k++)
        for (const t of [k / HOP, (k + 1) / HOP]) {
          const p = (1 - t) * (1 - t);
          const q = 2 * (1 - t) * t;
          const r = t * t;
          out[n++] = p * v0.x + q * v1.x + r * v2.x;
          out[n++] = p * v0.y + q * v1.y + r * v2.y;
          out[n++] = p * v0.z + q * v1.z + r * v2.z;
        }
    }
  };
  /** The places moved up or down: the lines follow, in their own buffers. */
  function standRoutes() {
    for (const { geometry, hops } of routeLines) {
      const data = (geometry.getAttribute("instanceStart") as THREE.InterleavedBufferAttribute).data;
      writeHops(data.array as Float32Array, hops);
      data.needsUpdate = true;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
  }
  const clearRoutes = () => {
    routeLines = [];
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
    names.dirty = true;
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
  // When the scale's rule last ran from a drawn frame («Animación» off).
  let pacedAt = 0;
  // «Animación» off and the map still: drawn at full sharpness, whatever the scale while it moves.
  let atRest = false;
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
      requestRender(true);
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
      // With the upscaling a slow card gets a coarser picture (pictureScale.ts), not half the frames.
      if (slowFrames > 8 && !passScaled()) slowDevice = true;
    }
    // With «Animación» off no loop runs: the frames of a moving map pace it.
    // A drag moves the camera from the pointer's own events, which the
    // controls then have nothing to add to, so those frames count too. The
    // time since the last paced frame is a frame's own only when that was the
    // frame before this one. (Soon after an input only: the last of the
    // controls' glide also moves the camera, in a map that has come to rest.)
    const dragged = !lifeOn && movedAt === now && lastFrame > 0 && now - lastFrame < 200 && now - gripAt < 500 && passScaled();
    // A story's or a creative day's people move under a still camera too.
    const playing = !lifeOn && (storyRunning || creationRunning) && lastFrame > 0 && now - lastFrame < 200 && passScaled();
    if (!lifeOn && (timed || dragged || playing) && passScaled()) {
      if (lastFrame) picture.screenFrame(now - lastFrame);
      if (atRest) {
        atRest = false;
        setRatio(bestRatio);
        prof.newSize();
      }
      pace(now, pacedAt !== lastFrame);
      pacedAt = now;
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
    const moving = cinema.owns ? cineMoved : walking ? walkMoving : glide();
    // A held opening shot can use the stationary budget for its town.
    if (flight || ((moving || cinema.directing) && !story.preparing())) movedAt = now;
    keepToGround();
    // Fog follows the zoom: close views stay crisp, far ones fade at the horizon.
    const distance = camera.position.distanceTo(controls.target);
    story.settle();
    const lift = THREE.MathUtils.clamp(distance * 0.012, 0.0003, 0.05);
    if (Math.abs(lift - names.lift) > names.lift * 0.1) {
      const dy = lift - names.lift;
      names.lift = lift;
      names.dirty = true;
      for (const m of markers.values()) m.object.position.y += dy;
      for (const f of featureLabels) f.object.position.y += dy;
      for (const m of modernLabels) m.object.position.y += dy;
      for (const b of borderLabels) b.object.position.y += dy;
    }
    // Before Adán (creation.ts): what exists yet. No towns or people; plants
    // from the third day, birds from the fifth.
    const pv = primeval();
    const world = creation?.look;
    // The Flood (flood.ts): only its own people, no plants under the water, no land under the sea.
    const nobody = pv || flood.alone;
    const floodKey = `${flood.alone}${flood.bare}`;
    if ((flood.level !== null) !== lastSea) {
      lastSea = !lastSea;
      present();
    }
    if (floodKey !== lastFlood) {
      lastFlood = floodKey;
      modelsChanged = true;
    }
    terrainGroup.visible = !flood.over;
    birds.mesh.visible = lifeOn && !flood.alone && (!pv || !!world?.birds);
    if (birds.mesh.visible) birds.update(distance);
    // From very high up the towns are specks that would only flicker.
    cities.group.visible = distance < 140 && !today && !nobody;
    // The real-size towns, at every distance, in place of the old symbols.
    // There, or taken elsewhere by whoever steers.
    if (boundTo && ((Math.hypot(controls.target.x - boundTo.x, controls.target.z - boundTo.z) < 0.02 && distance < 3) || (!flight && !cinema.directing) || performance.now() - boundTo.since > 8000)) setBound(null);
    towns.setFocus(controls.target.x, controls.target.z, camera.position.distanceTo(controls.target));
    towns.setShown(!today && !nobody);
    towns.showBlocks(gpuModels.ready);
    // The set changes only at a town swap. Avoid copying it each frame.
    if (symbolsOf !== towns.version()) {
      symbolsOf = towns.version();
      cities.setHidden(towns.standing());
    }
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
    if (farmland.update(controls.target, !nobody && !today && distance < 3)) vegetation.reset();
    if (!pv && !flood.bare && vegetation.update(controls.target, distance < 0.8)) looseChanged = true;
    if (terraceWalls(controls.target, nobody ? Infinity : distance)) requestRender();
    // Planting and laying out go on a little each frame until done.
    if (farmland.busy() || vegetation.busy()) requestRender();
    prof.end("vegetation");
    listen(distance, seconds);
    const plants = !flood.bare && (!pv || !!world?.plants);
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
    if (lifeOn && distance < 3 && !nobody) moveBoats(performance.now() / 1000);
    if (lifeOn && !pv) story.afloat();
    // [wakes hook, row 32] Foam behind the moving boats (wakes.ts).
    if (wakes.update(camera.position, controls.target, lifeOn && !nobody && distance < 3 ? performance.now() / 1000 : -1)) requestRender();
    babylonRiver.update(controls.target, distance, () => towns.eraShown("babilonia"));
    prof.begin("travel");
    if (lifeOn && !nobody && travel.update(controls.target, distance, performance.now() / 1000)) looseChanged = true;
    prof.end("travel");
    // [countryside hook, row 29] The fields' workers (countryside.ts): chosen near the camera, moved by the clock.
    prof.begin("countryside");
    if (countryside.update(controls.target, lifeOn && !nobody && !today ? distance : Infinity, performance.now() / 1000)) looseChanged = true;
    if (countryside.updateHamlets(controls.target, nobody || today ? Infinity : distance)) looseChanged = true;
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
    prof.begin("camp");
    // Elim's palms and pools stand in every year, but not before Adán.
    camp.setShown(!today && !nobody);
    const campNow = performance.now() / 1000;
    if (camp.update(controls.target, sky.hour, lifeOn && !today, campNow - lastCamp)) requestRender();
    lastCamp = campNow;
    prof.end("camp");
    // Smoke and campfires only close in, and only while the map is alive.
    // [countryside hook, row 29] Nothing grows on the workplaces' yards.
    if (countryside.yardsChanged()) {
      vegetation.reset();
      grass.reground();
      cover.reground();
      flora.reground();
    }
    if (lifeOn && distance < 0.3 && !today && !nobody) lightHearths();
    else if (hearthKey) {
      for (const stop of hearthStops) stop();
      hearthStops = [];
      hearthKey = "";
      hearthSeen = kilnSeen = null;
    }
    const vfxNow = performance.now() / 1000;
    prof.begin("vfx");
    vfxBusy = vfx.update(Math.min(0.1, vfxNow - lastVfx));
    if (vfxBusy) requestRender();
    prof.end("vfx");
    lastVfx = vfxNow;
    prof.begin("roads");
    // The towns' ways a frame after the towns: painting a great city's in the
    // frame that shows it made that one longer.
    if (roads.update(controls.target, distance, waysOf, countryside.trodden())) requestRender();
    if (waysOf !== towns.version()) {
      waysOf = towns.version();
      requestRender();
    }
    // The ancient towns nearest the view, for the ground's natural soil
    // where the photo shows a modern city (webgpu/ground.ts townZones).
    const zonesKey = `${towns.version()}|${Math.round(controls.target.x / 0.5)},${Math.round(controls.target.z / 0.5)}`;
    if (zonesKey !== lastZones) {
      lastZones = zonesKey;
      const near = nearestSoils(controls.target);
      const slots = gpu.townZones.array as THREE.Vector4[];
      for (let i = 0; i < gpu.TOWN_ZONES; i++) {
        const t = near[i];
        if (t) {
          slots[i].set(t.cx, t.cz, t.r + 150 * METER, 300 * METER);
          (gpu.townLand.array as THREE.Vector4[])[i].set(moistRound.get(t.key)?.value ?? 0.3, 0, 0, 0);
        }
        else slots[i].set(0, 0, -1, 1);
      }
      gpu.gridZones();
      moistTask?.cancel();
      moistTask = work.add("town soil", moistSteps(near), { drawless: true });
      requestRender();
    }
    prof.end("roads");
    prof.begin("models");
    // Copies out of view whose shadows fall into it are drawn too.
    if (shadows) gpuModels.setShadows(shadows.active ? shadowDir.copy(sky.keyLight.position).normalize() : null, shadows.reach, shadows.boxes());
    footGround();
    // Once, after all that can change the copies in this frame.
    if (modelsChanged) pushModels();
    else if (looseChanged) models.setLoose(pushLoose());
    modelsChanged = looseChanged = false;
    models.update();
    warmNewDraws(now);
    nameStory();
    prof.end("models");
    hideBehindHills(distance);
    const k = NEAR_RELIEF + (1 - NEAR_RELIEF) * THREE.MathUtils.smoothstep(Math.log(distance), Math.log(1.5), Math.log(30));
    if (Math.abs(k - relief) > 0.015 || (k !== relief && (k === 1 || k === NEAR_RELIEF))) setRelief(k);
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
    if (wadis.update(controls.target, distance, currentWeather().run) && lifeOn) requestRender();
    ground.setClearFar(fog.far);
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
    // (Moved by half a per cent at least, well inside those two: the haze
    // eases for about a minute until its last digit, and each new far plane,
    // centimetres off the last, counted as a move of the camera: the map did
    // not come to rest.)
    const far = fog.far * 1.02;
    if (camera.near !== near || Math.abs(far / camera.far - 1) > 0.005) {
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
    borders.setEyeHeight(camera.position.y - groundY((camera.position.z - z0) / perLat, (camera.position.x - x0) / perLon));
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
    // Seen from above, the scud lies on the land with no height to it: a
    // grey streaked smear (below Jope, looking from Belén). Only a breath there.
    const scudShows = camera.position.y > scudY ? 0.25 : 0.9;
    scud.update(camera, scudY, Math.max(40, distance * 10), layerDt, windSpeed, lifeOn ? awayFrom(scudY) * scudShows * midSky * fair : 0);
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
      // On the Flood's summit, over the map's clouds, the story brings its own.
      height: flood.ground ? Math.max(cloudY, camera.position.y + 0.14) : cloudY,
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
    flood.frame?.(camera);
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
          if (disposed) return;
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
    pickGlow.render();
    wakes.draw(renderer); // [wakes hook, row 32]
    drawAsync(() => {
      if (!post?.render({ distance, focus: controls.target, filming: cinema.directing || cine, changed: changed && !lifeOn })) renderer.render(scene, camera);
    });
    changed = false;
    // (Perf package 1 hook.) The depth just drawn, for the models' occlusion test next frame.
    gpuModels.afterRender(post.depth());
    // For the benchmarks' first minute (scripts/bench-map/perf): when the map was first drawn.
    if (!pictured) {
      pictured = true;
      performance.mark("mapa:first-picture");
      onPictured();
    }
    // TRAA settling after a move (a few frames), the film look fading in.
    if (post?.wantsFrame()) requestRender(true);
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
    if (flight || moving || dragged || playing) {
      if (slowDevice && !pinnedRatio && !passScaled()) setRatio(MOVING_RATIO);
      settleSoon();
      // (A dragged frame has nothing more to draw until the pointer moves again, and a story asks for its own.)
      if (flight || moving) {
        requestRender();
        chained = true;
      }
    }
  };
  // Asked for by something that changes the picture. («Animación» off: the
  // smoothing then gathers it again, as after a move of the camera.)
  let changed = false;
  /** One more frame. `quiet`: for something that doesn't change the scene (the names over it, the smoothing's own frames). */
  const requestRender = (quiet = false) => {
    // A texture or an unfinished compile can still answer after dispose.
    if (disposed) return;
    if (!quiet) changed = true;
    if (!frame) frame = requestAnimationFrame(render);
  };
  // Once still, draw once more at full sharpness.
  const settled = () => {
    const paced = !lifeOn && passScaled();
    const now = performance.now();
    // Not between two moves of one drag, which a full card spreads out:
    // its frames are still being timed. Nor before a frame already asked
    // for, which would leave the rest again with no timer after it. Nor
    // while a story's people move, whatever the camera does.
    if (paced && (chained || now - inputAt < 600 || ((storyRunning || creationRunning) && now - lastDrawn < 250))) {
      settle = window.setTimeout(settled, 200);
      return;
    }
    lastFrame = 0;
    // Nothing moves until the next touch, so the card has all the time it needs.
    if (paced && picture.scale < 1) {
      atRest = true;
      setRatio(FULL_RATIO);
      prof.newSize();
      requestRender();
      return;
    }
    if (renderer.getPixelRatio() !== bestRatio) {
      setRatio(bestRatio);
      requestRender();
    }
  };
  const settleSoon = () => {
    clearTimeout(settle);
    settle = window.setTimeout(settled, 180);
  };
  // Masonry's pictures are drawn in a worker: show them when they come.
  onMasonryMaps(() => requestRender());
  // A weather or a month chosen in the panel is read in a frame: a map at
  // rest («Animación» off) drew none, and kept the old sky until touched.
  disposables.push({ dispose: subscribeWeather(() => requestRender()) });
  // The camera on the land: the point it turns about sits on the ground
  // under the middle of the view (not inside a mountain, where orbiting
  // would swing the camera through the hills), and the camera itself never
  // goes below the ground. A sudden step is eased over a few frames.
  // While the deep of the first days stands over the land, the view rides on its water.
  // (So with the Flood's.)
  const groundXZ = (x: number, z: number) => Math.max(groundY((z - z0) / perLat, (x - x0) / perLon), creation?.floor() ?? -Infinity, flood.level ?? -Infinity, flood.ground?.(x, z) ?? -Infinity);
  let lastWalk = 0;
  // Walking stands on the highest of: the ground's samples, the ground as it
  // is drawn there (a chunk can stand above its samples), and a town's
  // platforms, courts and steps, or a hill house's terrace.
  const walker = createWalk({
    dom: renderer.domElement,
    groundAt: (x, z) => Math.max(groundXZ(x, z), drawnGround(x, z).at(x, z), towns.surfaceAt(x, z), towns.terraceAt(x, z)),
    blocked: (x, z, r, feet, from) => towns.blocked(x, z, r, feet, from),
  });
  interrupted.push(() => walker.dispose());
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
      names.dirty = true;
      // The journeys' arcs belong to the map, not to the street.
      routeGroup.visible = false;
      walking = true;
    } else {
      walker.stop();
      walking = false;
      controls.enabled = true;
      labels.mesh.visible = true;
      names.dirty = true;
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
  interrupted.push(() => window.removeEventListener("keydown", walkKeys, true));
  // The orbit stands on a town's platforms and courts too (as the walk and
  // the people do): on the ground alone, the camera at street level by the
  // temple sat inside the mount, whose walls are seen only from outside,
  // and the city showed through them.
  const standXZ = (x: number, z: number) => Math.max(groundXZ(x, z), towns.surfaceAt(x, z));
  /**
   * The controls' step of a frame; true while the view moves. Their own answer
   * is by distance (under 10 m they say it stands still, however near the eye) and their glide never quite ends: for 5-7 s it moved the camera by
   * less than anyone sees, and every move drew the map anew. Here by the
   * screen: once a frame's step is under GLIDE_END pixels, the rest of the
   * glide (some seven such steps) is taken at once, and the camera is still.
   */
  const GLIDE_END = 0.03;
  const beforeStep = { eye: new THREE.Vector3(), aim: new THREE.Vector3(), turn: new THREE.Quaternion() };
  const glide = () => {
    const { eye, aim, turn } = beforeStep;
    eye.copy(camera.position);
    aim.copy(controls.target);
    turn.copy(camera.quaternion);
    const said = controls.update();
    const panned = aim.distanceTo(controls.target);
    // The eye about its target: turned or nearer.
    const turned = Math.hypot(camera.position.x - controls.target.x - eye.x + aim.x, camera.position.y - controls.target.y - eye.y + aim.y, camera.position.z - controls.target.z - eye.z + aim.z);
    const focal = (container.clientHeight * FULL_RATIO) / (2 * Math.tan(toRad(camera.fov / 2)));
    // And the view's own turn: a flight has moved the eye and its target
    // before this, so the controls then only aim the camera, and from straight
    // above a turn of the map hardly moves the eye. (Without it the aim was
    // put back each frame: a flight landed looking where it had looked before.)
    const q = camera.quaternion;
    const spun = 2 * Math.hypot(q.x - turn.x, q.y - turn.y, q.z - turn.z, q.w - turn.w) * focal;
    const pixels = Math.max(((panned + turned) / camera.position.distanceTo(controls.target)) * focal, spun);
    if (pixels >= GLIDE_END) return true;
    if (pixels > 1e-5) {
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = true;
    } else {
      // Only the rounding of the controls' angles: not a move.
      camera.position.copy(eye);
      controls.target.copy(aim);
      camera.quaternion.copy(turn);
    }
    return said;
  };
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
  controls.addEventListener("change", () => requestRender());
  const observer = new ResizeObserver(resize);
  interrupted.push(() => observer.disconnect(), () => cancelAnimationFrame(frame));
  observer.observe(container);
  resize();

  // The middle of what was last framed: zooming with the buttons keeps it in view.
  let focus: THREE.Vector3 | null = null;
  /** From what was last framed to where the camera aims: what keeps it clear of the card. */
  const aside = new THREE.Vector3();
  controls.addEventListener("start", () => (focus = null));
  /** Frames these points on screen (see flyTo). */
  // `pitch`: how steeply to look down (0 level, 1 straight down); kept as it is when not given.
  const frameView = (points: THREE.Vector3[], options?: { distance?: number; shiftX?: number; shiftY?: number; pitch?: number }) => {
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
    if (options?.shiftY) {
      // Aim nearer than the places, so they appear over the card (a phone's).
      const slope = 2 * options.shiftY * Math.tan(toRad(camera.fov / 2));
      const flat = Math.hypot(direction.x, direction.z);
      const near = (distance * slope) / Math.max(0.2, direction.y - slope * flat);
      if (flat > 1e-6) center.add(new THREE.Vector3((direction.x / flat) * near, 0, (direction.z / flat) * near));
    }
    aside.copy(center).sub(focus).setY(0);
    // Landing on a platform or court there (keepToGround would lift it after the flight).
    center.y = Math.max(center.y, standXZ(center.x, center.z));
    fly(center.clone().add(direction.multiplyScalar(distance)), center);
  };
  // Stories: scenes played on the map, step by step. The camera follows the
  // travellers, until the user moves the map themselves.
  let storyShift = 0;
  let storyRise = 0;
  let lastPlayed: StoryStep | null = null;
  let userMoved = false;
  controls.addEventListener("start", () => (userMoved = true));
  let followedAt = 0;
  const follow = (to: THREE.Vector3) => {
    // By the time gone, not by the frame: at a few frames a second the camera
    // fell behind the travellers and the step ended with them under the card.
    const now = performance.now();
    const frames = Math.min(500, now - followedAt) / (1000 / 60);
    followedAt = now;
    if (userMoved || flight) return;
    const delta = to.clone().add(aside).sub(controls.target).multiplyScalar(1 - (1 - 0.035) ** frames);
    delta.y = 0;
    controls.target.add(delta);
    camera.position.add(delta);
  };
  // A slow opening can freeze through the whole way (shaders compiling), with
  // no frame to follow in. A view that kept up is left as it is.
  const arrived = (to: THREE.Vector3) => {
    if (userMoved || walking || cinema.owns) return;
    const aim = (flight?.toTarget ?? controls.target).clone();
    const eye = (flight?.to ?? camera.position).clone();
    const by = to.clone().add(aside).sub(aim).setY(0);
    if (by.length() > aim.distanceTo(eye) * 0.2) fly(eye.add(by), aim.add(by));
  };
  // Cinematic shots for the stories (cinema.ts). While they direct the
  // camera, in Cine or not, the place names and the journey lines leave the
  // frame: they belong to the map, and come back with the camera.
  let cine = false;
  let cinemaListener: ((directing: boolean) => void) | null = null;
  const present = () => {
    const clean = cinema.directing && !walking;
    // (Nor over the Flood's sea: the places are under it.)
    labels.mesh.visible = !(clean || walking || flood.level !== null);
    names.dirty = true;
    routeGroup.visible = !clean && !walking;
    inspect.setFilmed(clean);
    requestRender();
  };
  /** A story's person is named once he is drawn: on a fresh page his model came seconds after his name, which hung over nobody. */
  let namesWait = false;
  let namesAt = 0;
  let namesShown = -1;
  const nameStory = (now = performance.now()) => {
    // (What was drawn is read back some five times a second. In a crowd somebody is always out of the picture: this goes on.)
    if (!namesWait || now - namesAt < 100) return;
    namesAt = now;
    const seen = storyModels.filter(gpuModels.seen);
    namesWait = seen.length < storyModels.length;
    if (seen.length !== namesShown) inspect.setStory(seen);
    namesShown = seen.length;
  };
  const cinema = createCinema({
    camera,
    target: controls.target,
    dom: renderer.domElement,
    limits: { minDistance: controls.minDistance, maxDistance: controls.maxDistance, maxPolar: controls.maxPolarAngle },
    groundAt: (x, z) => groundXZ(x, z),
    requestRender: () => requestRender(),
    stay: () => flood.alone,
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
  interrupted.push(() => cinema.dispose(), () => storyNote.remove());
  // What a phone's story card covers of the height, and the button over the
  // map (cinema.ts `covered`). Read again a few times a second: the card is as
  // tall as the step's text.
  let covers: { top: number; bottom: number } | null = null;
  let coversAt = 0;
  const cardCovers = () => {
    if (cine || !storyRise) return null;
    const now = performance.now();
    if (covers && now - coversAt < 250) return covers;
    coversAt = now;
    const card = container.parentElement?.querySelector("[data-map-cover][aria-label^='Historia:']");
    const view = container.getBoundingClientRect();
    if (!card || !view.height) return covers;
    const top = 60 / view.height;
    const bottom = Math.min(0.75, Math.max(0, (view.bottom - card.getBoundingClientRect().top) / view.height));
    covers = { top, bottom };
    return covers;
  };
  const standCache = new Map<number, (x: number, z: number) => number>();
  let standStamp = 0;
  const story = createStory({
    cinema,
    // The sea lies at 0, with its waves as drawn (a low camera beside a ship was under them); the lakes of the rift lie at their own height (its ground).
    shotEnv: () => ({
      aspect: camera.aspect,
      groundAt: (x, z) => groundXZ(x, z),
      waterLevel: (x, z) => {
        if (flood.level !== null) return flood.level + Math.max(0, drawnSea.heightAt?.(x, z) ?? 0) * METER;
        const lat = (z - z0) / perLat;
        const lon = (x - x0) / perLon;
        return !inRiftAt(lat, lon) && terrain.waterAt(terrain.heightAt(lat, lon), lat, lon) ? Math.max(0, drawnSea.heightAt?.(x, z) ?? 0) * METER : null;
      },
      blocked: (x, z, r) => towns.blocked(x, z, r),
      shiftX: cine ? 0 : storyShift * 0.5,
      covered: cardCovers,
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
    frame: (points, distance) => frameView(points, { distance, shiftX: storyShift, shiftY: storyRise }),
    follow,
    arrived,
    requestRender: () => requestRender(),
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    townOutline: (id) => towns.outline(id),
    fallWalls: (id, since) => {
      // Asked every frame of the story: touch() reads every copy's flags, so
      // only when a gate came or went.
      if (towns.fall(id, since)) models.touch();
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
      namesWait = true;
      namesAt = 0;
      namesShown = -1;
      nameStory();
      if (primeval()) changeModels();
      else {
        looseChanged = true;
        requestRender();
      }
    },
    sound: (name, volume) => void ambience.play(name, volume),
    cue: (name, options) => score.cue(name, options),
    emit: (kind, at, count, spread, scale) => vfx.emit(kind, at, count, spread, scale),
    sweep: () => vfx.sweep(),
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
    floorAt: (x, z) => towns.surfaceAt(x, z),
    courtDrawn: (x, z) => towns.courtsDrawn(x, z),
    inRiver: (lat, lon) => land.inRiver(lat, lon),
    rock: () => gpu.rockNodeMaterial() as unknown as THREE.Material,
    brook: () => gpu.brookMaterials() as unknown as { water: THREE.Material; bed: THREE.Material },
    floodParts: () => gpu.floodParts(water.waves),
    strikeCamp: (k) => camp.strike(k),
    note: (text) => {
      storyNote.textContent = text ?? "";
      storyNote.style.opacity = text ? "1" : "0";
    },
  });

  const setBound = (at: { x: number; z: number } | null, eye = camera.position) => {
    if (!at && !boundTo) return;
    boundTo = at && { x: at.x, z: at.z, eye: eye.clone(), since: performance.now() };
    ground.setBound(at && { x: at.x, z: at.z });
    towns.setBound(at && { x: at.x, z: at.z });
  };
  const fly =(to: THREE.Vector3, toTarget: THREE.Vector3) => {
    flight = { from: camera.position.clone(), to, fromTarget: controls.target.clone(), toTarget, start: performance.now() };
    // (Close enough for its towns to be seen near by.)
    setBound(to.distanceTo(toTarget) < 3 ? toTarget : null, to);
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
      picture.reset();
      prof.newSize();
      if (passScaled()) slowDevice = false;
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
        changeModels();
      },
      creation,
      storyModels,
      wakes, // [wakes hook, row 32]
      boats: () => boats.map((b) => b.inst),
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
      camp, score: score.log(), pads: ground.allPads(), baseGroundAt: (x: number, z: number) => groundOf((z - z0) / perLat, (x - x0) / perLon, true) * relief, streams: { fine: fineStream.report(), ultra: ultraStream?.report() }, terrainBatches, camera, controls, scene, renderer, relief, models, towns, cities, heard, cinema, wadis, inspect: inspect.debug(), pickGlow: pickGlow.debug, territories: { stats: borders.stats, shown: () => borders.shown().map((t) => t.id), pick: (lat: number, lon: number) => borders.pick(lat, lon)?.id ?? null, hover: (id: string | null) => { borders.hover(id); requestRender(); }, select: (id: string) => inspect.select({ type: "territory", id }) }, water, groundAt: (x: number, z: number) => groundY((z - z0) / perLat, (x - x0) / perLon), names: () => names.debug(), profile: () => prof.snapshot(), pace: () => ({ ...picture.debug(), slowDevice }), showProfiler: (v: boolean) => prof.setVisible(v) }),
    setMarkers(states) {
      for (const [id, m] of markers) {
        const state = states.get(id) ?? "idle";
        m.object.element.dataset.state = m.state = state;
        m.object.visible = state !== "hidden";
        names.dirty = true;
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
      names.dirty = true;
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
      // The fall of Babilonia's hall, when its journey opens (it sets the year).
      if (year === BABYLON_FALLS && !hallTask)
        hallTask = work.add(
          "babylon hall",
          (function* () {
            const hall = yield* story.hall();
            // Hidden till its step: warmed without holding the frames.
            void warm(hall, true, false);
          })(),
          { idle: true }
        );
      // The borders and the far towns' symbols in budgeted steps (they took
      // up to half a second inside React's effect); a newer year drops the
      // older one's unfinished work, so scrubbing builds only the last.
      bordersYear?.cancel();
      bordersYear = work.add("borders", borders.setYearSteps(year), { priority: -1 });
      for (const b of borderLabels) b.object.visible = !today && shownAt(b, year);
      names.dirty = true;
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
      changeModels();
      requestRender();
    },
    onRoute(fn) {
      pickRoute = fn;
    },
    setRoutes(routes) {
      clearRoutes();
      const toName: Parameters<typeof names.setRoutes>[0] = [];
      for (const route of routes) {
        const points = route.points.map((id) => placePosition.get(id)).filter((p): p is THREE.Vector3 => !!p);
        // All of a route's hops in one line (segment pairs): one draw a
        // route, not one a hop (WebGPU's renderer spends CPU on each).
        const hops: RouteLine["hops"] = [];
        for (let i = 0; i < points.length - 1 && i < route.visibleSegments; i++) {
          if (points[i].distanceTo(points[i + 1]) < 0.01) continue;
          hops.push([points[i], points[i + 1]]);
        }
        if (!hops.length) continue;
        const pairs = new Float32Array(hops.length * HOP * 6);
        writeHops(pairs, hops);
        // As wide on screen at any zoom: a band up close would hide the story.
        const geometry = new LineSegmentsGeometry().setPositions(pairs) as LineGeometry;
        routeLines.push({ geometry, hops });
        const ends = () => (geometry.getAttribute("instanceStart") as THREE.InterleavedBufferAttribute).data.array;
        if (route.name) toName.push({ id: route.id, name: route.name, color: route.color, recent: route.recent ?? 0, ends });
        const look = { color: route.color, linewidth: route.emphasis ? 4 : 2, transparent: true, opacity: route.emphasis ? 0.9 : 0.45, fog: false };
        // Wide lines that size themselves to the screen (webgpu/index.ts routeLine).
        routeGroup.add(gpu.routeLine(geometry, look));
      }
      names.setRoutes(toName);
      requestRender();
    },
    flyTo(placeIds, options) {
      const points = placeIds.map((id) => placePosition.get(id)).filter((p): p is THREE.Vector3 => !!p);
      // One place: on its houses, where its name stands beside them.
      const middle = points.length === 1 && placeIds.length === 1 && !today && !primeval() ? towns.middleBeside(placeIds[0], points[0].x, points[0].z) : null;
      if (middle) points[0] = new THREE.Vector3(middle[0], groundXZ(...middle), middle[1]);
      if (options?.search && points.length === 1) {
        // Searching from a valley should not take the user back to the
        // whole region. Zoom in a little when nearby. For a distant
        // destination leave enough context to recognise the area.
        const current = camera.position.distanceTo(controls.target);
        const gap = Math.hypot(points[0].x - controls.target.x, points[0].z - controls.target.z);
        const distance = Math.min(45, Math.max(Math.min(current, 0.2), current * 0.65, gap * 0.35));
        frameView(points, { distance });
      } else frameView(points, options);
    },
    playStory(step, options) {
      storyShift = options?.shiftX ?? 0;
      storyRise = options?.shiftY ?? 0;
      userMoved = false;
      camp.setStory(step.to, step.year);
      inspect.setStoryPeople(step.people ?? [], step.event);
      names.storyOpen = true;
      const { models: cast, named } = story.cast(step);
      gpuModels.prefer(cast.slice(0, named), cast.slice(named));
      const done = story.play(step);
      // Filmed: its first shot cuts there in the next frame drawn.
      if (cinema.directing) {
        const first = cinema.poseAt(0);
        setBound(first.position.distanceTo(first.focus) < 3 ? first.focus : null, first.position);
      }
      storyRunning = true;
      // The rest of the Flood's things, in steps, once one of its steps is opened.
      if (!floodTask && step.effects.some((e) => e.type === "flood"))
        floodTask = work.add(
          "flood",
          (function* () {
            const made = yield* story.deluge();
            // Hidden till their steps: warmed without holding the frames.
            void warm(made, true, false);
          })(),
          { idle: true }
        );
      void done.finally(() => {
        if (lastPlayed === step) storyRunning = false;
      });
      // The music on the story's own clock.
      const preparing = story.preparing();
      if (preparing) {
        score.stop();
        void preparing.then((started) => {
          if (started && lastPlayed === step && !disposed) score.play(step, story.startedAt());
        });
      } else score.play(step, story.startedAt());
      const playing = step;
      done.then(() => playing === lastPlayed && score.ended());
      lastPlayed = step;
      return done;
    },
    preparingStory: story.preparing,
    seekStory(step, t) {
      score.seek(step, t, () => story.seek(step, t));
    },
    playCreation(from, to) {
      creationRunning = true;
      requestRender();
      const ended = () => {
        creationRunning = false;
      };
      if (creation) return creation.play(from, to).finally(ended);
      // Still loading: play once it is there.
      return new Promise<void>((done) => {
        pendingCreation = () => void creation?.play(from, to).then(done).finally(ended);
      });
    },
    keepClear(placeId, card) {
      if (walking || cinema.owns) return;
      const point = placeId ? placePosition.get(placeId)?.clone() : inspect.chosenAt(new THREE.Vector3());
      if (!point) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      const eye = (flight?.to ?? camera.position).clone();
      const aim = (flight?.toTarget ?? controls.target).clone();
      const view = camera.clone();
      view.position.copy(eye);
      view.lookAt(aim);
      view.updateMatrixWorld();
      const at = point.clone().project(view);
      if (at.z > 1) return;
      const x = ((at.x + 1) / 2) * w;
      const y = ((1 - at.y) / 2) * h;
      // Room for its name over it, and for what stands round it.
      const room = 40;
      if (x < card.left - room || x > card.right + room || y < card.top - room || y > card.bottom + room) return;
      // To the middle of the widest strip the card leaves free: beside it, or over it on a phone.
      const [left, right] = [card.left, w - card.right];
      const beside = Math.max(left, right) >= w * 0.4;
      const toX = beside ? (left >= right ? left / 2 : card.right + right / 2) : x;
      const toY = beside ? y : Math.max(90, card.top * 0.6);
      const hit = new THREE.Vector3((toX / w) * 2 - 1, 1 - (toY / h) * 2, 0.5).unproject(view).sub(eye);
      if (hit.y > -1e-5) return;
      hit.multiplyScalar((point.y - eye.y) / hit.y).add(eye);
      const by = point.sub(hit).setY(0);
      fly(eye.add(by), aim.add(by));
    },
    frameAt(lat, lon, distance, shiftX, pitch = 0.42) {
      const [x, z] = terrain.project(lat, lon);
      // Low over the land, so the sky of each day is seen too.
      frameView([new THREE.Vector3(x, Math.max(groundY(lat, lon), creation?.floor() ?? -Infinity, flood.level ?? -Infinity), z)], { distance, shiftX, pitch });
    },
    prefetchStory(step) {
      prefetch?.cancel();
      prefetch = work.add("prefetch", prefetchSteps(step), { idle: true, priority: 10 });
      // Its camp (the Éxodo's stops), laid out ahead too.
      if (step.year != null) camp.prepare(step.to, step.year);
    },
    stopStory() {
      // The Flood's ridge goes away with the story. From the landing
      // shot that leaves only a blank slope. Show the mountains around
      // it unless the visitor has already moved or chosen another view.
      const leaveRidge = !!flood.ground && !flight && !walking && !userMoved;
      prefetch?.cancel();
      storyRunning = false;
      story.stop();
      gpuModels.prefer([], []);
      camp.setStory(null);
      inspect.setStoryPeople([]);
      names.storyOpen = false;
      score.stop();
      cinema.release(leaveRidge ? "none" : "inPlace");
      if (leaveRidge) api.flyTo(["ararat"], { distance: 15 });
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
    onUpdatingTowns: towns.onUpdating,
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
      names.territoriesOn = on;
      names.dirty = true;
      borders.setActive(on);
      borders.setPicking(on || helperOn);
      if (!on && !helperOn) borders.hover(null);
      for (const b of borderLabels) if (b.id) b.object.element.dataset.active = on ? "1" : "0";
      requestRender();
    },
    dispose() {
      disposed = true;
      story.dispose();
      cinema.dispose();
      creation?.dispose();
      cancelAnimationFrame(lifeFrame);
      prof.dispose();
      walker.dispose();
      window.removeEventListener("keydown", walkKeys, true);
      ground.dispose();
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      clearTimeout(townTimer);
      observer.disconnect();
      controls.dispose();
      clearRoutes();
      gpu.stopCompiles(renderer);
      for (const d of disposables) d.dispose();
      names.removeElements();
      sky.dispose();
      releaseLoader(renderer);
      gpu.endRenderer(renderer);
      renderer.domElement.remove();
      labels.dispose();
      labelList.remove();
      names.removeListeners();
      storyNote.remove();
    },
  };
  left?.removeEventListener("abort", leaveEarly);
  interrupted.length = 0;
  return api;
}
