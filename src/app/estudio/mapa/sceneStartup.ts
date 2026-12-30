// Asynchronous startup. No scene objects or controls are attached to the
// page until these downloads, texture jobs and renderer setup are complete.
import { currentGraphics } from "./graphics";
import { BUDGET } from "./memory";
import { TERRAIN_JSON, preloaded } from "./preload";
import { MapUnsupported } from "./sceneApi";
import type { SceneLifetime } from "./sceneLifetime";
import { puffTexture } from "./sky";
import { disposeFileWorker, fetchHeights, inRift, loadColors, RIFT, type TerrainMeta } from "./terrain";
import { buildTerrainOff, disposeTerrainPaint, startTerrainPaint } from "./terrainPaint";
import { depthTexture, LAKES, type WaterContext } from "./water";

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function prepareScene(container: HTMLDivElement, lifetime: SceneLifetime, left: AbortSignal) {
  const { check } = lifetime;
  // The benchmarks report the last stage if a map never opens.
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
    if (lifetime.disposed) return null;
    const timing = graphics.stats || (BUDGET.tier !== "low" && !graphics.sharpness);
    const renderer = await gpuModule.createRenderer(lifetime, timing, adapter);
    return renderer ? { gpu: gpuModule, renderer } : null;
  })().catch(() => null);

  // Worker startup overlaps the terrain downloads.
  lifetime.onStop(disposeTerrainPaint);
  lifetime.onStop(disposeFileWorker);
  void startTerrainPaint();

  // Pictures drawn in code that need nothing of the map, one a task while it
  // downloads: in the scene's own making they were a third of one long task
  // (2026-12-23). If one fails here it is made there, as before.
  const pictures = (async () => {
    puffTexture();
    await pause();
    const ready = await gpuReady;
    if (!ready || lifetime.disposed) return;
    for (const step of ready.gpu.prepareGround()) {
      void step;
      await pause();
      check();
    }
  })().catch(() => {});
  const meta: TerrainMeta = await (await fetch(TERRAIN_JSON, { signal: left })).json();
  check();
  // In terrain.ts's worker where there is one (the coarse maps are millions
  // of samples), once the page's preload of the file is in the HTTP cache
  // (preload.ts).
  // Leaving stops the file worker. A preload that finishes later must not
  // start it again in the home page or send old work to the next map.
  const load = async (file: string, width: number) => {
    await preloaded(file);
    check();
    return fetchHeights(file, width);
  };
  // A missing photo only costs the natural colors: the map paints by height then.
  const photo = async (r: Parameters<typeof loadColors>[0]) => {
    if (!r.color) return;
    await preloaded(r.color.file);
    check();
    return loadColors(r).catch(() => undefined);
  };
  const [wideData, detailData, wideColors, detailColors, fineColors] = await Promise.all([
    load(meta.regions.wide.file, meta.regions.wide.width),
    load(meta.regions.detail.file, meta.regions.detail.width),
    photo(meta.regions.wide),
    photo(meta.regions.detail),
    photo(meta.regions.fine),
  ]);
  // Give a stalled adapter or device 20 seconds after the downloads.
  check();
  stage("gpu");
  let timer = 0;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new MapUnsupported("timeout")), 20_000);
  });
  lifetime.onStop(() => clearTimeout(timer));
  const gpuChoice = await Promise.race([gpuReady, timeout]);
  clearTimeout(timer);
  check();
  if (!gpuChoice) throw new MapUnsupported("webgpu");
  // The coarse maps painted in terrainPaint.ts's worker where it runs (1.5-4 s
  // of the main thread before the first picture on a phone), with the normal
  // maps the ground is lit by.
  stage("ground");
  const built = await buildTerrainOff(meta, wideData, detailData, { wide: wideColors, detail: detailColors, fine: fineColors });
  const terrain = built.m;
  check();
  stage("pictures");
  await pictures;
  check();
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
      if (inRift(lat, lon) && LAKES.some((l) => lat > l.lat[0] && lat < l.lat[1] && lon > l.lon[0] && lon < l.lon[1] && h <= l.level + 40)) return 150;
      if (!terrain.waterAt(h, lat, lon)) return 0;
      // The lakes' depth isn't in the data (it records their surface).
      return inRift(lat, lon) ? 150 : Math.max(6, -h);
    },
    floorAt: (lat, lon) => (inRift(lat, lon) ? 0 : Math.max(0, terrain.meshY(lat, lon) / terrain.yOf(-1))),
    lakeY: (meters) => terrain.yRift(meters),
    rift: RIFT,
  };
  await pause();
  check();
  const depthWide = depthTexture(waterContext.wide, waterContext.depthAt, 1, terrain.wideHeights, waterContext.detail);
  await pause();
  check();
  const waterDepths = { wide: depthWide, detail: depthTexture(waterContext.detail, waterContext.depthAt, 1, terrain.detailHeights) };
  await pause();
  // The last pause before the scene is built.
  check();

  stage("scene");
  return {
    ...gpuChoice,
    graphics,
    params,
    meta,
    built,
    terrain,
    colors: { wide: wideColors, detail: detailColors, fine: fineColors },
    waterContext,
    waterDepths,
  };
}

export type PreparedScene = Awaited<ReturnType<typeof prepareScene>>;
