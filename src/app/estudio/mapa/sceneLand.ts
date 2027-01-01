// The land round the towns (scene.ts): what the ground's photo says grows
// where, the land's ecology, the fields and their terraces, Babilonia's
// river, the trees, and the grass, flowers, stones and shrubs round the
// camera. Built at the same point of createMapScene as before.
import { actGround } from "./acts";
import * as THREE from "three";
import type { SceneLifetime } from "./sceneLifetime";
import { createBabylonRiver } from "./babylon";
import { createNinevehWater } from "./nineveh";
import { createRiversides } from "./riversideWater";
import { createVegetation } from "./vegetation";
import { createEcology, riverShare } from "./ecology";
import { CROP, createFarmland, cropLook, fieldUniforms } from "./farmland";
import { LAKES, LAKE_RAISE } from "./water";
import { createFlora } from "./flora";
import { createGrass } from "./grass";
import { createGroundCover } from "./groundCover";
import { createCountryside } from "./countryside"; // [countryside hook, row 29]
import { SITES } from "./campLayout";
import { oasisGreen } from "./campOasis";
import { GALILEE_HILLS, HILLS_MOIST, galileeHills } from "./plantScatter";
import { inRift as inRiftAt, riverTest } from "./terrain";
import { METER } from "./models";
import { stageGround, stageSpots } from "./stages";
import { tableauGround, tableauSpots, wildGround } from "./tableau";
import { taleGround } from "./tales";
import { gabaonCamps, gabaonSpots, gabaonGround } from "./gabaon";
import { floodGround } from "./floodSpots";
import type { buildTerrainOff } from "./terrainPaint";
import type { GroundLookup } from "./sceneGround";
import type { FrameWork, WorkHandle } from "./frameWork";

type Built = Awaited<ReturnType<typeof buildTerrainOff>>;
type Gpu = typeof import("./webgpu");

export type SceneLandDeps = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  params: URLSearchParams;
  gpu: Gpu;
  shadows: unknown;
  built: Built;
  terrain: Built["m"];
  own: SceneLifetime["own"];
  /** The frame's building budget (frameWork.ts). */
  work: FrameWork;
  grounds: GroundLookup;
  /** The ground at full relief, and as drawn now. */
  groundFull: (lat: number, lon: number) => number;
  groundY: (lat: number, lon: number) => number;
  relief: () => number;
  /** "Hoy": today's map, no terraces. */
  today: () => boolean;
  towns: { contains: (x: number, z: number) => boolean };
  /** Inside Israel's camp (camp.ts, made after this). */
  campContains: (x: number, z: number) => boolean;
};

export function createSceneLand(deps: SceneLandDeps) {
  const { scene, camera, params, gpu, shadows, built, terrain, own, groundFull, groundY, towns, campContains } = deps;
  const { x0, z0, perLat, perLon } = terrain.frame;
  const { fineGrounds, ultraGrounds } = deps.grounds;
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
      let river = 0;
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
        water += (img.data[o] > 0 ? 1 : 0) * w;
        river += (img.data[o + 1] / 255) * w;
      }
      return { green, sand, water: Math.max(water, riverShare(river)) };
    }
    return { green: 0, sand: 0, water: 1 };
  };
  // The land's ecology (ecology.ts): moisture, slope, hollows, water, use.
  /** The ground loaded at a world point: 0 coarse, 1 fine, 2 ultra. */
  const fineAt = (x: number, z: number) => {
    const lat = (z - z0) / perLat;
    const lon = (x - x0) / perLon;
    if (ultraGrounds.tileAt(lat, lon)) return 2;
    if (fineGrounds.tileAt(lat, lon)) return 1;
    return 0;
  };
  {
    const { lat, lon } = GALILEE_HILLS;
    gpu.hillsWest.value.fromArray(lon.map((l) => terrain.project(32.8, l)[0]));
    gpu.hillsNorth.value.fromArray([...lat].reverse().map((l) => terrain.project(l, 35.3)[1]));
  }
  // Elim's springs (campOasis.ts): green ground round them.
  const [elimX, elimZ] = terrain.project(...SITES.elim.center);
  gpu.oasisMiddle.value.set(elimX, elimZ);
  gpu.graniteMiddle.value.set(...terrain.project(28.553, 33.962));
  const springGreen = (x: number, z: number) => oasisGreen((x - elimX) / METER, (z - elimZ) / METER);
  const ecology = createEcology({
    unproject: (x, z) => [(z - z0) / perLat, (x - x0) / perLon],
    // Metres as the mesh has them (7× over units of 10 km).
    heightAt: (x, z) => (groundFull((z - z0) / perLat, (x - x0) / perLon) * 10000) / 7,
    coarseHeightAt: (x, z) => (terrain.groundY((z - z0) / perLat, (x - x0) / perLon) * 10000) / 7,
    fineAt,
    land: landSmooth,
    inRift: inRiftAt,
    landData: kinds, // [plants worker hook, #28]
  });
  // The parcels round the towns of the year (farmland.ts), painted on the ground.
  // The Éufrates through Babilonia, its moat, bridge, and the canal of 539
  // a.E.C. (babylon.ts): the ground there is too coarse to hold them.
  // [reflections hook, row 48] The city mirrored in the river.
  const mirrorWater = (stock: THREE.MeshStandardMaterial) => gpu.mirrorWaterMaterial(stock as unknown as Parameters<typeof gpu.mirrorWaterMaterial>[0]) as unknown as THREE.Material;
  const babylonRiver = createBabylonRiver({
    scene,
    project: terrain.project,
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    waterMaterial: mirrorWater,
  });
  own(babylonRiver);
  // Nínive's river and moat (nineveh.ts).
  const ninevehWater = createNinevehWater({ scene, project: terrain.project, groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon), waterMaterial: mirrorWater });
  own(ninevehWater);
  // Roma's Tíber, Ur's Éufrates and canal (riversideWater.ts).
  const riversides = createRiversides({ scene, project: terrain.project, groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon), waterMaterial: mirrorWater });
  own(riversides);
  const [untilled, camps] = [wildGround(terrain.project), gabaonCamps(terrain.project)];
  const wild = (x: number, z: number) => untilled(x, z) || camps(x, z);
  const farmland = createFarmland({
    ecology,
    fineAt,
    underWater: (x, z) => underWater(x, z),
    groundFull: (x, z) => groundFull((z - z0) / perLat, (x - x0) / perLon),
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    inCamp: (x, z) => campContains(x, z) || babylonRiver.keepOut(x, z) || ninevehWater.keepOut(x, z) || riversides.keepOut(x, z) || wild(x, z),
    wayDistance: (x, z) => countryside.wayDistance(x, z),
    onStage: (x, z) => onStage(x, z),
    clearings: [...stageSpots(terrain.project), ...tableauSpots(terrain.project), ...gabaonSpots(terrain.project)],
    project: terrain.project,
  });
  own(farmland);
  // [countryside hook, row 29] People and animals at work in the fields round the towns (countryside.ts).
  const countryside = createCountryside({ work: deps.work, farmland, groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon), project: terrain.project, isLake: (x, z) => inRiftAt((z - z0) / perLat, (x - x0) / perLon) && terrain.waterAt(terrain.heightAt((z - z0) / perLat, (x - x0) / perLon), (z - z0) / perLat, (x - x0) / perLon), ecology, camera, hamlets: { unproject: (x, z) => [(z - z0) / perLat, (x - x0) / perLon], coarseHeight: (x, z) => (terrain.groundY((z - z0) / perLat, (x - x0) / perLon) * 10000) / 7, land: landSmooth, inWater: (x, z) => underWater(x, z) } });
  // The terraces' stone walls near the camera (farmland.ts), with the masonry surface.
  const terraceMaterial = gpu.masonryNodeMaterial(METER) as unknown as THREE.Material;
  let terraceMesh: THREE.Mesh | null = null;
  const NO_WALLS = { x: Infinity, z: Infinity, version: -1, relief: -1 };
  let terraceAt = NO_WALLS;
  // The walls asked for: since when (they wait for the fields and the relief
  // to rest: an arrival changes both, and made them three times), and the
  // task making them.
  let wallsWanted = { ...NO_WALLS, since: 0, from: 0 };
  let wallsTask: WorkHandle | null = null;
  const WALLS_REST = 250;
  const WALLS_LATEST = 1500;
  function* wallSteps(at: typeof NO_WALLS): Generator<unknown, void, undefined> {
    const g = yield* farmland.terraceWallsSteps(at.x, at.z, 0.05);
    removeWalls();
    terraceAt = at;
    if (!g) return;
    terraceMesh = new THREE.Mesh(g, terraceMaterial);
    // The terraces' walls shade the step below at a low sun (webgpu/shadows.ts).
    terraceMesh.castShadow = terraceMesh.receiveShadow = !!shadows;
    scene.add(terraceMesh);
  }
  const removeWalls = () => {
    if (!terraceMesh) return;
    scene.remove(terraceMesh);
    terraceMesh.geometry.dispose();
    terraceMesh = null;
  };
  const sameWalls = (a: typeof NO_WALLS, b: typeof NO_WALLS) => Math.hypot(a.x - b.x, a.z - b.z) < 0.012 && a.version === b.version && a.relief === b.relief;
  /** True when the picture changed, or more frames are needed. */
  const terraceWalls = (target: THREE.Vector3, distance: number) => {
    const on = distance < 0.08 && !deps.today();
    if (!on) {
      wallsTask?.cancel();
      wallsTask = null;
      wallsWanted.from = 0;
      terraceAt = NO_WALLS;
      const had = !!terraceMesh;
      removeWalls();
      return had;
    }
    const at = { x: target.x, z: target.z, version: farmland.version(), relief: deps.relief() };
    if (sameWalls(at, terraceAt) || (wallsTask && !wallsTask.done)) return false;
    const now = performance.now();
    if (!wallsWanted.from) wallsWanted = { ...at, since: now, from: now };
    else if (!sameWalls(at, wallsWanted)) wallsWanted = { ...at, since: now, from: wallsWanted.from };
    if (now - wallsWanted.since < WALLS_REST && now - wallsWanted.from < WALLS_LATEST) return true;
    wallsWanted.from = 0;
    wallsTask = deps.work.add("terrace walls", wallSteps(at), { drawless: true });
    return false;
  };
  own({ dispose: () => (wallsTask?.cancel(), terraceMesh?.geometry.dispose(), terraceMaterial.dispose()) });
  // In the water as drawn. The rivers as they are painted; the sea, where the
  // ground goes under it (its coarse map stops at the surface).
  const inRiver = riverTest(terrain, built.rivers);
  function inWater(x: number, z: number) {
    const lat = (z - z0) / perLat;
    const lon = (x - x0) / perLon;
    if (inRiver(lat, lon, 2)) return true;
    return !inRiftAt(lat, lon) && groundFull(lat, lon) < terrain.yRift(0.2);
  }
  // The lakes as drawn: where the ground lies under a lake's surface (half a
  // metre over its level, LAKE_RAISE) nothing grows. The ecology's own test
  // (lakes.ts underLake, on its heights) missed tamarisks off Capernaúm,
  // whose ground as drawn lies lower than the ecology's samples there.
  const underLake = (x: number, z: number) => {
    const lat = (z - z0) / perLat;
    const lon = (x - x0) / perLon;
    for (const l of LAKES) if (lat >= l.lat[0] && lat <= l.lat[1] && lon >= l.lon[0] && lon <= l.lon[1]) return groundY(lat, lon) < terrain.yRift(l.level) * deps.relief() + LAKE_RAISE + 0.1 * METER;
    return false;
  };
  /**
   * Is this point water as drawn now? The one question the wild plants, the
   * fields, their trees and the hamlets ask, when they are set and again when
   * finer ground comes: along a shore the coarse map lies metres over the
   * fine one, and what was planted on it was left standing in the lake.
   */
  const underWater = (x: number, z: number) => underLake(x, z) || inWater(x, z);
  // The bare spots the staged accounts are told on (stages.ts, tableau.ts, tales.ts, acts.ts, gabaon.ts).
  const [staged, setOut, byArk, told, inAct, byCave] = [stageGround(terrain.project), tableauGround(terrain.project), floodGround(terrain.project), taleGround(terrain.project), actGround(terrain.project), gabaonGround(terrain.project)];
  const onStage = (x: number, z: number) => staged(x, z) || setOut(x, z) || byArk(x, z) || told(x, z) || inAct(x, z) || byCave(x, z);
  const vegetation = createVegetation({
    ecology,
    farmland,
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    inTown: (x, z) => towns.contains(x, z) || campContains(x, z) || babylonRiver.atWorks(x, z) || ninevehWater.keepOut(x, z) || riversides.keepOut(x, z) || underWater(x, z) || countryside.onYard(x, z) || onStage(x, z),
    underWater,
    wayDistance: countryside.wayDistance,
    // The GPU picks the copies (webgpu/models.ts). ?bosques=0|1 to measure.
    far: params.has("bosques") ? params.get("bosques") !== "0" : true,
    frame: [x0, z0, perLat, perLon], // [plants worker hook, #28]
  });
  own(vegetation); // [plants worker hook, #28]
  // What the grass, the ground cover and the flowers read: the ecology's
  // fields and the farmland, so they agree with the trees and the fields.
  const smoothstep = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);
  const noPlants = (x: number, z: number) => towns.contains(x, z) || campContains(x, z) || babylonRiver.inHall(x, z) || babylonRiver.atWorks(x, z) || ninevehWater.keepOut(x, z) || riversides.keepOut(x, z) || countryside.onYard(x, z) || onStage(x, z) || underWater(x, z);
  // Nothing grows on a way (roads.ts paths: as painted, round the towns).
  // A hamlet's path is some 3 m narrower than a road.
  const wayDistance = (x: number, z: number) => Math.min(ecology.roadDistance(x, z), countryside.wayDistance(x, z) + 3 * METER);
  const noCover = (x: number, z: number) => noPlants(x, z) || wayDistance(x, z) < 5 * METER;
  // As the woods take it (plantScatter.ts): Galilea's hills are not today's photo's.
  const moistOf = (f: { moist: number; lat: number; lon: number }) => Math.max(f.moist, HILLS_MOIST * galileeHills(f.lat, f.lon));
  // Grass: thicker where moist (hollows, north slopes, near water), thin on
  // sand and steep rock, little under the Lebanon's cedars; in fields the
  // crops stand instead, weeds under olives and vines, a green fallow.
  const grassAt = (x: number, z: number) => {
    if (noPlants(x, z)) return 0;
    const f = ecology.sample(x, z);
    if (f.water > 0.5) return 0;
    let d = Math.max(0, Math.min(0.95, 0.2 + moistOf(f) * 0.95 - f.sand * 0.8)) * (1 - smoothstep(0.45, 0.8, f.slope) * 0.6);
    d = Math.max(d, 0.9 * springGreen(x, z));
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
    d *= smoothstep(4.5 * METER, 6.5 * METER, wayDistance(x, z));
    return d;
  };
  // Wildflowers and grass on the ground right around the camera (flora.ts):
  // in moist open meadows, the fallow, not in the tilled fields.
  const flora = createFlora({
    meadowAt: (x, z) => {
      const f = ecology.sample(x, z);
      const c = farmland.cropAt(x, z);
      const open = c.kind === CROP.fallow ? 1 : 1 - smoothstep(0.1, 0.5, c.cover);
      // (A little on dry soil too, not on sand: Isaías 35:1.)
      return { green: Math.max(Math.min(1, moistOf(f) * 1.2 - f.sand), 0.16 * (1 - f.sand)) * open, water: f.water > 0.5 };
    },
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    inTown: noCover,
    gpu: gpu.floraNodeMaterial,
  });
  scene.add(flora.mesh);
  own(flora);
  // Grass blades on the land around the camera, and the crops' stalks, when it is down low (grass.ts).
  const grass = createGrass({
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    densityAt: grassAt,
    cropAt: (x, z) => {
      const c = farmland.cropAt(x, z);
      if (c.cover <= 0.01 || noPlants(x, z) || wayDistance(x, z) < 5 * METER) return { density: 0, height: 0, r: 0, g: 0, b: 0 };
      const look = cropLook(c.kind, fieldUniforms.fieldSeason.value, c.seed);
      if (!look) return { density: 0, height: 0, r: 0, g: 0, b: 0 };
      return { ...look, density: look.density * smoothstep(0.25, 0.7, c.cover) };
    },
    gpu: gpu.grassNodeMaterial,
    camera,
    casts: !!shadows,
    work: deps.work,
  });
  scene.add(grass.mesh);
  own(grass);
  // Stones and low shrubs on the bare land around the camera (groundCover.ts):
  // shrubs where the scrub is (moist but not wooded), none in tilled fields.
  const cover = createGroundCover({
    groundAt: (x, z) => groundY((z - z0) / perLat, (x - x0) / perLon),
    landAt: (x, z) => {
      const f = ecology.sample(x, z);
      const c = farmland.cropAt(x, z);
      return { green: Math.min(1, moistOf(f) * 1.1), sand: f.sand * (1 - springGreen(x, z)), water: f.water > 0.5, open: 1 - smoothstep(0.15, 0.6, c.cover) };
    },
    inTown: noCover,
    round: (x, z, reach, shown) => gpu.scrubRound.value.set(x, z, reach, shown),
    gpu: gpu.coverNodeMaterial,
    camera,
    casts: !!shadows,
    work: deps.work,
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
  own(cover);
  return { inRiver, landAt, ecology, babylonRiver, ninevehWater, riversides, farmland, countryside, terraceWalls, vegetation, flora, grass, cover };
}
