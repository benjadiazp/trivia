// The map's terrain as plain numbers and arrays: the heights, the painted
// texture and the meshes. Built in steps that let the page breathe between
// them, so the loading message keeps moving. The file worker reads photos
// and heights. terrainPaint.worker.ts makes the textures and geometry.
//
// The meshes come in chunks, each at several levels of detail: the scene
// draws the fine ones near the camera and coarse ones far away, and skips
// chunks off screen. The texture carries the fine look (coasts, rivers,
// shading), so a coarse mesh far away loses nothing visible.

import { blobWorker } from "./bundledWorker";
import { EXAGGERATION, UNIT_KM } from "./units";
import { LAKES, inRift, lakeDepth } from "./lakes";

/** A grid of samples: sample (col, row) sits at the centre of its cell. */
export type Grid = { lon: [number, number]; lat: [number, number]; width: number; height: number };
/** A photo of the land on a region's area (Blue Marble): its file and size. */
export type ColorFile = { file: string; width: number; height: number };
export type Region = Grid & { file: string; color?: ColorFile };
/** The fine heights, in tiles of `tile`×`tile` samples (plus a one-sample border). */
export type FineRegion = Grid & { tile: number; tiles: Record<string, string>; color?: ColorFile };
/** A loaded photo: its pixels (RGBA) over a region's area. */
export type ColorGrid = Grid & { rgba: Uint8ClampedArray };

/** The height files' row differences undone (each sample stored as its difference from the one before it in the row, the first of a row from the one above). */
function undelta(delta: Int16Array, width: number) {
  // The decompressed buffer is ours. Accumulate in place one row at a
  // time so a coarse map never needs two full height arrays to load.
  if (!Number.isInteger(width) || width < 1) throw new Error("invalid terrain width");
  for (let start = 0; start < delta.length; start += width) {
    if (start) delta[start] += delta[start - width];
    const end = Math.min(start + width, delta.length);
    for (let i = start + 1; i < end; i++) delta[i] += delta[i - 1];
  }
  return delta;
}

/**
 * A file whose name carries its hash, asked again past the browser's cache if
 * it isn't there: a 404 comes with the folder's cache rule (public/_headers
 * can't tell it apart), so a browser that once asked for a file in the middle
 * of a deploy kept "not found" for a year. (Self-contained: the worker below
 * is made from its text.)
 */
async function fetchHashed(url: string) {
  let response = await fetch(url);
  if (!response.ok) response = await fetch(url, { cache: "reload" });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

// The ground's files read off the main thread (plans/performance-assessment.md,
// package 0). Drawing a photo of up to ~25 megapixels into a canvas and
// reading it back with getImageData took the main thread 80–600 ms each as
// the map opened, and so did undoing the height files' row differences.
// A worker does both: the photo decoded with createImageBitmap and read from
// an OffscreenCanvas (Safari 17+, Chrome), the heights unzipped and summed,
// the result handed over without a copy. Its program is this function, run
// from a Blob: the bundler's worker loader never started it here, and a
// file of its own was what the offline cache once kept stale. Where there
// is no OffscreenCanvas, or it fails, the files are read here as before.
function terrainWorker(unpackRows: typeof undelta, fetchFile: typeof fetchHashed) {
  const scope = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage(m: unknown, transfer?: Transferable[]): void };
  scope.onmessage = async (e) => {
    const ask = e.data as { id: number; kind: "photo" | "heights"; url: string; width: number };
    try {
      const response = await fetchFile(ask.url);
      if (ask.kind === "heights") {
        const stream = response.body!.pipeThrough(new DecompressionStream("gzip"));
        const heights = unpackRows(new Int16Array(await new Response(stream).arrayBuffer()), ask.width);
        scope.postMessage({ id: ask.id, heights }, [heights.buffer]);
        return;
      }
      const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(image, 0, 0);
      image.close();
      const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      scope.postMessage({ id: ask.id, width: canvas.width, height: canvas.height, rgba }, [rgba.buffer]);
    } catch (err) {
      scope.postMessage({ id: ask.id, error: String(err) });
    }
  };
}
let fileWorker: Worker | null | undefined;
let askId = 0;
type WorkerAnswer = { width: number; height: number; rgba: Uint8ClampedArray; heights: Int16Array };
const asked = new Map<number, { resolve: (r: WorkerAnswer) => void; reject: (e: Error) => void }>();
const inWorker = (ask: { kind: "photo"; url: string } | { kind: "heights"; url: string; width: number }) => {
  if (fileWorker === undefined) {
    fileWorker = null;
    if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof DecompressionStream !== "undefined")
      try {
        const current = blobWorker(`(${terrainWorker.toString()})(${undelta.toString()}, ${fetchHashed.toString()});`);
        fileWorker = current;
        fileWorker.onmessage = (e) => {
          const w = asked.get(e.data.id);
          asked.delete(e.data.id);
          if ("error" in e.data) w?.reject(new Error(e.data.error));
          else w?.resolve(e.data);
        };
        fileWorker.onerror = (e) => {
          if (fileWorker !== current) {
            e.preventDefault();
            return;
          }
          for (const w of asked.values()) w.reject(new Error("terrain worker"));
          asked.clear();
          fileWorker?.terminate();
          fileWorker = null;
        };
      } catch {
        fileWorker = null;
      }
  }
  const worker = fileWorker;
  if (!worker) return null;
  return new Promise<WorkerAnswer>((resolve, reject) => {
    const id = ++askId;
    asked.set(id, { resolve, reject });
    worker.postMessage({ ...ask, id, url: new URL(ask.url, location.href).href });
  });
};

/** The map is left: its files' worker goes (the next map starts another); what was asked of it has nobody waiting. */
export const disposeFileWorker = () => {
  fileWorker?.terminate();
  fileWorker = undefined;
  asked.clear();
};

/** A height file fetched and unpacked (in the worker where there is one). */
export async function fetchHeights(url: string, width: number) {
  const off = inWorker({ kind: "heights", url, width });
  if (off) {
    // Not there (or no network): asking again here would say the same.
    const got = await off.catch((e) => {
      if (/: \d{3}$|Failed to fetch|Load failed|NetworkError/.test(String(e))) throw e;
      console.warn("terrain worker:", String(e));
      return null;
    });
    if (got) return got.heights;
  }
  return unpack(await fetchHashed(url), width);
}

/** Loads a region's photo into pixels. */
export async function loadColors(region: Grid & { color?: ColorFile }): Promise<ColorGrid | undefined> {
  if (!region.color) return undefined;
  const off = inWorker({ kind: "photo", url: region.color.file });
  if (off) {
    const got = await off.catch((e) => (console.warn("terrain worker:", String(e)), null));
    if (got) return { lon: region.lon, lat: region.lat, width: got.width, height: got.height, rgba: got.rgba };
  }
  const response = await fetchHashed(region.color.file);
  const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  image.close();
  return { lon: region.lon, lat: region.lat, width: canvas.width, height: canvas.height, rgba: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
}

// Irrigated fields, in linear light (sRGB about 103, 126, 60).
const FIELDS: [number, number, number] = [0.135, 0.21, 0.045];
// sRGB byte → linear light, for mixing the photo the way three.js mixes colors.
const LINEAR = new Float32Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
export type TerrainMeta = { midLat: number; source: string; regions: { wide: Region; detail: Region; fine: FineRegion; ultra?: FineRegion } };

/** Heights as the build script stores them: row differences, gzipped. */
export async function unpack(response: Response, width: number) {
  const stream = response.body!.pipeThrough(new DecompressionStream("gzip"));
  return undelta(new Int16Array(await new Response(stream).arrayBuffer()), width);
}

// World units: 1 unit = 10 km. Heights are exaggerated so the hills show.
export const KM_PER_DEGREE = 111.32;
export { UNIT_KM };
export const CENTER = { lon: 35.2, lat: 32 };
// The sky, the fog and the map's faded edges share one color, so the map
// has no hard edge against the sky.
export const SKY = "#e4eef4";

// The rift's box and its lakes are in lakes.ts (the plants' worker reads them too).
export { RIFT, inRift } from "./lakes";
const isLake = (h: number, lat: number, lon: number) =>
  // Mar Muerto (northern basin): its surface reads −412 m in the data; what
  // lies higher is its shore (painted as water up to −405 m, it showed as a
  // blue belt round the lake).
  (lat > 31.2 && lat < 31.85 && lon > 35.3 && lon < 35.65 && h <= -411.5) ||
  // Mar de Galilea: its surface reads −213 m in the data; the shore it
  // lies in (Capernaúm, Betsaida, Magdala) runs from about −211 m up, so
  // anything higher than the surface is land.
  (lat > 32.69 && lat < 32.93 && lon > 35.5 && lon < 35.67 && h <= -212.5 && h >= -225);

// Main rivers, as rough polylines [lat, lon]. They are snapped to the
// valley floor before drawing, so they follow the terrain.
const RIVERS: { points: [number, number][]; width: number }[] = [
  // Jordán
  { width: 1, points: [[32.7, 35.57], [32.5, 35.57], [32.3, 35.55], [32.1, 35.53], [31.9, 35.54], [31.77, 35.56]] },
  // Nilo y los dos brazos del delta
  { width: 1.6, points: [[24.1, 32.9], [25.7, 32.65], [26.6, 32.0], [27.6, 30.85], [28.6, 30.8], [29.6, 31.25], [30.1, 31.25], [30.6, 31.0], [31.2, 30.6], [31.45, 30.4]] },
  { width: 1.2, points: [[30.1, 31.25], [30.5, 31.5], [31.0, 31.7], [31.4, 31.85]] },
  // Éufrates
  { width: 1.4, points: [[38.5, 39.0], [37.5, 38.2], [36.8, 38.05], [36.0, 38.3], [35.5, 39.6], [34.9, 40.5], [34.4, 41.0], [33.5, 42.5], [33.0, 43.8], [32.5, 44.4], [31.3, 45.8], [31.0, 46.5], [30.5, 47.5]] },
  // Tigris
  { width: 1.4, points: [[37.8, 40.6], [37.3, 42.2], [36.3, 43.2], [35.3, 43.6], [34.2, 44.0], [33.3, 44.4], [32.5, 45.8], [31.6, 46.9], [31.0, 47.4], [30.5, 47.5]] },
];

const toRad = (d: number) => (d * Math.PI) / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Heights and positions for the elevation data of both regions. */
export function terrainMath(meta: TerrainMeta, wideHeights: Int16Array, detailHeights: Int16Array) {
  const cos = Math.cos(toRad(meta.midLat));
  const { wide, detail } = meta.regions;
  /** [x, z] in world units. */
  const project = (lat: number, lon: number): [number, number] => [
    ((lon - CENTER.lon) * cos * KM_PER_DEGREE) / UNIT_KM,
    (-(lat - CENTER.lat) * KM_PER_DEGREE) / UNIT_KM,
  ];
  // Use the same inverse on the map and in town workers. The coefficients
  // are also available to loops that need a single axis without an array.
  const [x0, z0] = project(0, 0);
  const perLon = project(0, 1)[0] - x0;
  const perLat = project(1, 0)[1] - z0;
  const frame = { x0, z0, perLat, perLon };
  const unproject = (x: number, z: number): [number, number] => [(z - z0) / perLat, (x - x0) / perLon];
  const yOf = (meters: number) => (Math.max(meters, -300) / 1000 / UNIT_KM) * EXAGGERATION;
  // In the rift, lakes and valley go below 0 for real (yOf caps the sea floor).
  const yRift = (meters: number) => (meters / 1000 / UNIT_KM) * EXAGGERATION;
  const inside = (r: Region, lat: number, lon: number) => lon >= r.lon[0] && lon <= r.lon[1] && lat >= r.lat[0] && lat <= r.lat[1];
  const sampleFrom = (r: Region, data: Int16Array, lat: number, lon: number) => {
    const fx = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width - 0.5;
    const fy = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height - 0.5;
    const x0 = Math.max(0, Math.min(r.width - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(r.height - 2, Math.floor(fy)));
    const tx = clamp01(fx - x0);
    const ty = clamp01(fy - y0);
    const at = (x: number, y: number) => data[y * r.width + x];
    return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
  };
  const heightAt = (lat: number, lon: number) =>
    inside(detail, lat, lon) ? sampleFrom(detail, detailHeights, lat, lon) : sampleFrom(wide, wideHeights, lat, lon);
  // The Nile Delta is farmland lying at about sea level: there only what is
  // below it is water (its lagoons), or its fields would show as sea.
  // The Delta's fields are at or below sea level in the data, with noise of a
  // few metres: south of its coastal lagoons all of it is land.
  const inDelta = (lat: number, lon: number) => lat > 30 && lat < 31.7 && lon > 29.8 && lon < 32.4;
  // North of the lagoons the sea is at 0 m or just under in the data (it
  // showed as green fields on the finer tiles): there, sea level is water.
  const waterAt = (h: number, lat: number, lon: number) =>
    inRift(lat, lon) ? isLake(h, lat, lon) : inDelta(lat, lon) ? (lat > 31.3 ? h <= 0 : h < -1 && lat > 31.2) : h <= 0;
  // The beds of the two lakes under their surfaces, which are all the data
  // has: how far each point of a lake's box is from the shore, on a grid of
  // ~100 m, worked out once from the detailed map (the same for every tile
  // and level of detail, so their edges meet).
  type Lake = (typeof LAKES)[number];
  const beds = LAKES.map((lake) => ({
    lake: lake as Lake,
    LC: Math.round((lake.lon[1] - lake.lon[0]) * 1000),
    LR: Math.round((lake.lat[1] - lake.lat[0]) * 1100),
    shoreOf: null as Float32Array | null,
  }));
  const lakeShore = ({ lake, LC, LR }: (typeof beds)[number]) => {
    const mx = (((lake.lon[1] - lake.lon[0]) / LC) * cos * KM_PER_DEGREE) * 1000;
    const mz = (((lake.lat[1] - lake.lat[0]) / LR) * KM_PER_DEGREE) * 1000;
    const dist = new Float32Array(LC * LR);
    for (let j = 0; j < LR; j++)
      for (let i = 0; i < LC; i++) {
        const lat = lake.lat[1] - ((j + 0.5) / LR) * (lake.lat[1] - lake.lat[0]);
        const lon = lake.lon[0] + ((i + 0.5) / LC) * (lake.lon[1] - lake.lon[0]);
        const edge = i === 0 || j === 0 || i === LC - 1 || j === LR - 1;
        dist[j * LC + i] = !edge && sampleFrom(detail, detailHeights, lat, lon) <= lake.level - 0.5 ? 1e9 : 0;
      }
    const diag = Math.hypot(mx, mz);
    const sweep = (from: number, to: number, by: number) => {
      for (let k = from; k !== to; k += by) {
        const i = k % LC;
        const j = (k / LC) | 0;
        if (!i || !j || i === LC - 1 || j === LR - 1) continue;
        dist[k] = Math.min(dist[k], dist[k - by] + mx, dist[k - by * LC] + mz, dist[k - by * (LC + 1)] + diag, dist[k - by * (LC - 1)] + diag);
      }
    };
    sweep(0, LC * LR, 1);
    sweep(LC * LR - 1, -1, -1);
    return dist;
  };
  /** How far a lake's bed lies under the ground as the data has it (`y`, scene units at full relief). */
  const bedDrop = (lat: number, lon: number, y: number) => {
    const bed = beds.find(({ lake: l }) => lat >= l.lat[0] && lat <= l.lat[1] && lon >= l.lon[0] && lon <= l.lon[1]);
    if (!bed) return 0;
    const { lake, LC, LR } = bed;
    // Only what is under the surface: the shore stays where it is.
    const under = clamp01((yRift(lake.level) - y) / yRift(1));
    if (!under) return 0;
    const dist = (bed.shoreOf ??= lakeShore(bed));
    const fx = Math.min(LC - 1.001, Math.max(0, ((lon - lake.lon[0]) / (lake.lon[1] - lake.lon[0])) * LC - 0.5));
    const fy = Math.min(LR - 1.001, Math.max(0, ((lake.lat[1] - lat) / (lake.lat[1] - lake.lat[0])) * LR - 0.5));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const d = (dist[j * LC + i] * (1 - u) + dist[j * LC + i + 1] * u) * (1 - v) + (dist[(j + 1) * LC + i] * (1 - u) + dist[(j + 1) * LC + i + 1] * u) * v;
    return yRift(lakeDepth[lake.id](d)) * under;
  };
  // How far a point of the wide map is from its edge (0 at the edge, 1 well
  // inside): the map fades into the sky and flattens toward its edges.
  const edgeFade = (col: number, row: number, r: Grid) => {
    const e = Math.min(col / r.width, 1 - col / r.width, (row / r.height) * 1.4, (1 - row / r.height) * 1.4);
    return smoothstep(0, 0.06, e);
  };
  // The ground's height in the scene, exactly as drawn up close: the same
  // vertices as the finest level of the meshes (every other sample), the
  // same triangles, the same rules for water and the rift. Towns, roads and
  // trees stand on it, so they sit on the ground the eye sees (a smooth
  // in-between of the samples left hills over houses, or houses in the air).
  // The sea is flat at 0; the Jordan valley and its lakes are at their real
  // height, below sea level.
  const vertexY = (r: Region, data: Int16Array, col: number, row: number, fade: boolean) => {
    const lat = r.lat[1] - ((row + 0.5) / r.height) * (r.lat[1] - r.lat[0]);
    const lon = r.lon[0] + ((col + 0.5) / r.width) * (r.lon[1] - r.lon[0]);
    const h = data[row * r.width + col];
    const y = inRift(lat, lon) ? yRift(h) : waterAt(h, lat, lon) ? yOf(Math.min(h, -6)) : yOf(Math.max(h, 2));
    return fade ? y * edgeFade(col, row, r as Grid) : y;
  };
  const drawnFrom = (r: Region, data: Int16Array, lat: number, lon: number, fade: boolean) => {
    const fx = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width - 0.5;
    const fy = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height - 0.5;
    const c0 = Math.max(0, Math.min(r.width - 3, Math.floor(fx / 2) * 2));
    const r0 = Math.max(0, Math.min(r.height - 3, Math.floor(fy / 2) * 2));
    const u = clamp01((fx - c0) / 2);
    const v = clamp01((fy - r0) / 2);
    // Each cell is split along the diagonal from its top right to its bottom left.
    const b = vertexY(r, data, c0 + 2, r0, fade);
    const c = vertexY(r, data, c0, r0 + 2, fade);
    if (u + v <= 1) {
      const a = vertexY(r, data, c0, r0, fade);
      return a + (b - a) * u + (c - a) * v;
    }
    const d = vertexY(r, data, c0 + 2, r0 + 2, fade);
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
  // The coarse mesh itself, the sea's floor and all.
  const meshY = (lat: number, lon: number) => (inside(detail, lat, lon) ? drawnFrom(detail, detailHeights, lat, lon, false) : drawnFrom(wide, wideHeights, lat, lon, true));
  const groundY = (lat: number, lon: number) => {
    const y = meshY(lat, lon);
    return inRift(lat, lon) ? y : Math.max(0, y);
  };
  // Where the wide map leaves a hole for the detailed patch (a little inside
  // its edge, so the two overlap instead of leaving a gap).
  const margin = 0.012;
  const hole = {
    min: project(detail.lat[1] - margin, detail.lon[0] + margin),
    max: project(detail.lat[0] + margin, detail.lon[1] - margin),
  };
  return { cos, project, frame, unproject, yOf, yRift, bedDrop, heightAt, waterAt, groundY, meshY, edgeFade, hole, wideHeights, detailHeights, meta };
}
type TerrainMath = ReturnType<typeof terrainMath>;
export type MapFrame = TerrainMath["frame"];

export type Rivers = { width: number; points: [number, number][] }[];

// --- Painting --------------------------------------------------------------------
// three.js mixes colors in linear light; the map was designed that way, so
// the colors are converted to linear and mixed the same way here.
const linear = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
const SKY_C = linear(SKY);
// The seabed, seen through the water (water.ts): sand in the shallows,
// darker further out.
const SEABED_SAND = linear("#cdb995");
const SEABED_DEEP = linear("#203f52");
const LAKE = linear("#5aaed6");
/** The Mar Salado's floor: under its clear shelf the other's blue shone like a lamp. */
const SALT_LAKE = linear("#55808c");
const SILT = linear("#8d7f61");
const RIVER = "#4a9fd0";
const STOPS: [number, [number, number, number]][] = [
  [-400, linear("#c4b98a")],
  [0, linear("#b5c98c")],
  [300, linear("#cdc68e")],
  [800, linear("#c8a870")],
  [1600, linear("#a47e57")],
  [2600, linear("#8d725e")],
  [3600, linear("#f1eee9")],
];
const DESERT = linear("#e6d4a2");

/** The rivers' width on the detailed map and its tiles, in metres per unit of `width`: half of what it was, still some ten times the Jordán. The detailed map (samples of 440 m) draws none under 545 m, so much less here would jump between its bank and the tiles'. The baptism (stages.ts) stands on this bank. */
const RIVER_METRES = 484;

/**
 * Whether a point is in a river as painted on the detailed map and its tiles
 * (paint's strokes), `margin` metres round it included. The painted kinds
 * answer it only to the coarse map's 440 m sample, so what grew by them stood
 * up to 200 m out in the Jordán and the Nilo.
 */
export function riverTest(m: TerrainMath, rivers: Rivers) {
  const { detail, fine } = m.meta.regions;
  // Metres from (0° N, 0° E), and a segment's index by cells of 5 km.
  const mx = m.cos * KM_PER_DEGREE * 1000;
  const mz = KM_PER_DEGREE * 1000;
  const sample = ((detail.lat[1] - detail.lat[0]) / detail.height) * mz;
  const CELL = 5000;
  const cells = new Map<string, number[][]>();
  for (const river of rivers) {
    const wide = riverHalf(river.width, RIVER_METRES, sample);
    const near = river.width * RIVER_METRES * 0.5;
    for (let i = 1; i < river.points.length; i++) {
      const [az, ax] = [river.points[i - 1][0] * mz, river.points[i - 1][1] * mx];
      const [bz, bx] = [river.points[i][0] * mz, river.points[i][1] * mx];
      const far = wide + 200;
      for (let cx = Math.floor((Math.min(ax, bx) - far) / CELL); cx <= Math.floor((Math.max(ax, bx) + far) / CELL); cx++)
        for (let cz = Math.floor((Math.min(az, bz) - far) / CELL); cz <= Math.floor((Math.max(az, bz) + far) / CELL); cz++) {
          const key = `${cx},${cz}`;
          const list = cells.get(key);
          if (list) list.push([ax, az, bx, bz, wide, near]);
          else cells.set(key, [[ax, az, bx, bz, wide, near]]);
        }
    }
  }
  return (lat: number, lon: number, margin = 0) => {
    // The wide map's rivers are only lines of colour (paint's kindRiver).
    if (lat < detail.lat[0] || lat > detail.lat[1] || lon < detail.lon[0] || lon > detail.lon[1]) return false;
    const x = lon * mx;
    const z = lat * mz;
    const list = cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
    if (!list) return false;
    // Without fine tiles (the Nilo) the river is the detailed map's, whose
    // samples are 440 m apart: never thinner than they can draw.
    const tiled = fine && lat > fine.lat[0] && lat < fine.lat[1] && lon > fine.lon[0] && lon < fine.lon[1];
    for (const [ax, az, bx, bz, wide, near] of list) {
      const dx = bx - ax;
      const dz = bz - az;
      const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < (tiled ? near : wide + 30) + margin) return true;
    }
    return false;
  };
}

const METRES = KM_PER_DEGREE * 1000;
/** A river's line with its corners rounded and a gentle winding, `sway` metres to each side at most, in points ~300 m apart. */
function meander(line: [number, number][], sway: number, cos: number): [number, number][] {
  // In metres, corners cut three times (Chaikin).
  let p = line.map(([lat, lon]): [number, number] => [lon * cos * METRES, lat * METRES]);
  for (let pass = 0; pass < 3; pass++) {
    const cut: [number, number][] = [p[0]];
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]];
      cut.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    cut.push(p[p.length - 1]);
    p = cut;
  }
  const length = p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
  const out: [number, number][] = [];
  let along = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b] = [p[i], p[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(l / 300));
    for (let k = 0; k < n; k++) {
      const s = along + (l * k) / n;
      const off = sway * (0.6 * Math.sin(s / (sway * 4.6)) + 0.4 * Math.sin(s / (sway * 2.1) + 1.7)) * smoothstep(0, 3000, Math.min(s, length - s));
      out.push([(a[1] + ((b[1] - a[1]) * k) / n + ((b[0] - a[0]) / l) * off) / METRES, (a[0] + ((b[0] - a[0]) * k) / n - ((b[1] - a[1]) / l) * off) / (cos * METRES)]);
    }
    along += l;
  }
  out.push(line[line.length - 1]);
  return out;
}

/** Snaps the rivers to the lowest ground near each point, then smooths them. */
export function snapRivers(m: TerrainMath): Rivers {
  const snapRiver = (points: [number, number][]) => {
    const dense: [number, number][] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.03));
      for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    dense.push(points[points.length - 1]);
    const snapped = dense.map(([lat, lon]) => {
      const radius = inRift(lat, lon) ? 0.02 : 0.07;
      let best: [number, number] = [lat, lon];
      let lowest = Infinity;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const la = lat + (dy * radius) / 2;
          const lo = lon + (dx * radius) / 2;
          const h = m.heightAt(la, lo);
          // Never into the sea: the river would vanish under the water.
          if (h <= 0 && !inRift(la, lo)) continue;
          if (h < lowest) {
            lowest = h;
            best = [la, lo];
          }
        }
      }
      return best;
    });
    // Smooth the zigzag that snapping leaves.
    return snapped.map((p, i) => {
      const from = Math.max(0, i - 2);
      const to = Math.min(snapped.length - 1, i + 2);
      if (i === 0 || i === snapped.length - 1) return p;
      let lat = 0;
      let lon = 0;
      for (let k = from; k <= to; k++) {
        lat += snapped[k][0];
        lon += snapped[k][1];
      }
      return [lat / (to - from + 1), lon / (to - from + 1)] as [number, number];
    });
  };
  // The land of Israel's and Egipto's are seen close: from their snapped
  // points, 3 km apart, they ran in straight stretches with corners.
  const near = ([lat, lon]: [number, number]) => lat < 33.5 && lon < 36;
  return RIVERS.map((r) => {
    const points = snapRiver(r.points);
    return { width: r.width, points: r.points.every(near) ? meander(points, 110 * r.width, m.cos) : points };
  });
}


/** A river's half width as painted on a grid of `sample` metres: under about a sample across, the line would break up. */
const riverHalf = (width: number, metres: number, sample: number) => Math.max((width * metres) / 2, sample * 0.62);
/** The distance, in samples, over which a river's G runs from 1 to 0 across its bank. */
const RIVER_RAMP = 4;
/**
 * The rivers in a grid's kinds: G is a half on the bank, more in the water
 * and less on the land, by the distance to the river's line. A distance
 * between two samples is still a distance, so the bank the ground's shader
 * finds at a half is a clean line at any zoom. (Stroked in or out sample by
 * sample, the Jordán's bank was a row of scallops 200 m long, and the stroke's
 * blurred blue a dark band along it.)
 */
function riversInto(kp: Uint8ClampedArray, r: Grid, dxm: number, dym: number, rivers: Rivers, metres: number) {
  const sample = Math.max(dxm, dym);
  const ramp = RIVER_RAMP * sample;
  for (const river of rivers) {
    const half = riverHalf(river.width, metres, sample);
    const reach = half + ramp / 2;
    const line = river.points.map(([lat, lon]) => [((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width * dxm, ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height * dym]);
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const [bx, by] = line[i];
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1;
      const c1 = Math.min(r.width - 1, Math.ceil((Math.max(ax, bx) + reach) / dxm));
      const r1 = Math.min(r.height - 1, Math.ceil((Math.max(ay, by) + reach) / dym));
      for (let row = Math.max(0, Math.floor((Math.min(ay, by) - reach) / dym)); row <= r1; row++)
        for (let col = Math.max(0, Math.floor((Math.min(ax, bx) - reach) / dxm)); col <= c1; col++) {
          const x = (col + 0.5) * dxm - ax;
          const y = (row + 0.5) * dym - ay;
          const t = clamp01((x * dx + y * dy) / len2);
          const g = 255 * (0.5 + (half - Math.hypot(x - dx * t, y - dy * t)) / ramp);
          const o = (row * r.width + col) * 4 + 1;
          if (g > kp[o]) kp[o] = g;
        }
    }
  }
}

/**
 * Paints a region at full resolution: colors, relief shading, water and
 * rivers. `fade`: the wide map fades into the sky at its edges.
 */
export function paint(
  m: TerrainMath,
  r: Grid,
  data: Int16Array,
  canvas: HTMLCanvasElement,
  rivers: Rivers,
  // z: how strong the relief shading is (more on the coarse map, where
  // slopes look flatter); riverScale: stroked rivers' width in pixels per unit.
  {
    fade,
    riverScale = 1,
    riverMetres,
    z,
    colors,
    kind,
    kindRiver = 255,
    coarseSea,
    normals,
    shore,
  }: {
    fade: boolean;
    riverScale?: number;
    // The rivers' width on the ground, per unit of `width`: given, they are
    // not stroked but written into the kinds as distances (riversInto).
    riverMetres?: number;
    z: number;
    colors?: ColorGrid;
    kind?: HTMLCanvasElement;
    // The G (fresh water) the rivers are stroked with into the kind canvas.
    // On the wide map a texel is ~2.3 km: a river stroked at full strength
    // painted moving water kilometres wide there (a lake over Nínive), so it
    // is stroked under the shader's and the ecology's thresholds, and the
    // river stays only a line of colour.
    kindRiver?: number;
    // The fine heights have no sea floor (the sea reads 0): take its depth
    // from the coarser maps, so the sea's color matches theirs.
    coarseSea?: boolean;
    // The ground is relit with the sun of the hour: the
    // surface's normal (world x, z), two bytes a sample, rows from the
    // south edge up (as the colour canvases are read, flipped). Its shader
    // works out from it the relief shading painted into the colours, to take
    // it out again (webgpu/ground.ts `baked`).
    normals?: Uint8Array;
    // The shore as the mesh draws it (shoreHeights): the paint follows it, or
    // the samples the data calls sea lay on dry ground as an orange rim, and
    // land painted green lay under a lake.
    shore?: Float32Array | null;
  }
) {
  // The photo is resampled bilinearly. Each column has one pair of
  // source columns for the whole map, and each row one pair of rows.
  const lonAt = (i: number) => r.lon[0] + ((i + 0.5) / r.width) * (r.lon[1] - r.lon[0]);
  const offsets = new Uint32Array(r.width);
  const weights = new Float64Array(r.width);
  if (colors) for (let col = 0; col < r.width; col++) {
    const fx = ((lonAt(col) - colors.lon[0]) / (colors.lon[1] - colors.lon[0])) * colors.width - 0.5;
    const x = Math.max(0, Math.min(colors.width - 2, Math.floor(fx)));
    offsets[col] = x * 4;
    weights[col] = clamp01(fx - x);
  }
  const channel = (px: Uint8ClampedArray, a: number, b: number, tx: number, ty: number) =>
    (LINEAR[px[a]] * (1 - tx) + LINEAR[px[a + 4]] * tx) * (1 - ty) + (LINEAR[px[b]] * (1 - tx) + LINEAR[px[b + 4]] * tx) * ty;
  canvas.width = r.width;
  canvas.height = r.height;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(r.width, r.height);
  const px = image.data;
  // What the ground is, for the map's living shaders (water that moves, sand,
  // flowers): R = sea (depth, 0 on land), G = fresh water, B = 0.5 for plain
  // land, toward 0 for sand, toward 1 for green land. Alpha stays opaque:
  // canvases store colors premultiplied, so a low alpha would lose them.
  const kindImage = kind ? new ImageData(r.width, r.height) : undefined;
  const kp = kindImage?.data;
  const np = normals;
  // Meters per pixel, for slopes.
  const dxm = ((r.lon[1] - r.lon[0]) / r.width) * m.cos * KM_PER_DEGREE * 1000;
  const dym = ((r.lat[1] - r.lat[0]) / r.height) * KM_PER_DEGREE * 1000;
  // Light from the north-west, 45° high: the classic relief map.
  const L0 = -0.5;
  const L1 = 0.5;
  const L2 = Math.SQRT1_2;
  const W = r.width;
  const Hh = r.height;
  const at = (x: number, y: number) => data[Math.min(Hh - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  let cr = 0;
  let cg = 0;
  let cb = 0;
  const set = (c: [number, number, number]) => {
    cr = c[0];
    cg = c[1];
    cb = c[2];
  };
  const mix = (c: [number, number, number], t: number) => {
    cr += (c[0] - cr) * t;
    cg += (c[1] - cg) * t;
    cb += (c[2] - cb) * t;
  };
  const byte = (v: number) => Math.round(clamp01(v) * 255);
  for (let row = 0; row < Hh; row++) {
    const lat = r.lat[1] - ((row + 0.5) / Hh) * (r.lat[1] - r.lat[0]);
    const fy = colors ? ((colors.lat[1] - lat) / (colors.lat[1] - colors.lat[0])) * colors.height - 0.5 : 0;
    const y = colors ? Math.max(0, Math.min(colors.height - 2, Math.floor(fy))) : 0;
    const ty = clamp01(fy - y);
    const start = colors ? y * colors.width * 4 : 0;
    // Drier toward the south (Egypt, Sinai, Arabia).
    const dry = clamp01((31.5 - lat) / 4) * 0.65;
    for (let col = 0; col < W; col++) {
      const lon = lonAt(col);
      const h = data[row * W + col];
      const ko = (row * W + col) * 4;
      if (kp) kp[ko + 3] = 255;
      const no = ((Hh - 1 - row) * W + col) * 2;
      const rift = inRift(lat, lon);
      // How far this is the water's floor rather than land: by the shore's
      // slope where there is one, easing in from just under the surface.
      const s = shore ? shore[row * W + col] : NaN;
      const under = (rift ? lakeTop(lat) : 0) - s;
      const wet = s === s ? (rift ? smoothstep(0.15, 0.7, under) : smoothstep(0.4, 1.4, under)) : m.waterAt(h, lat, lon) ? 1 : 0;
      if (wet < 1) {
        if (colors) {
          // The land as it looks from space (Blue Marble).
          const a = start + offsets[col];
          const b = a + colors.width * 4;
          const tx = weights[col];
          cr = channel(colors.rgba, a, b, tx, ty);
          cg = channel(colors.rgba, a + 1, b + 1, tx, ty);
          cb = channel(colors.rgba, a + 2, b + 2, tx, ty);
          // Dense farmland (the Nile Delta and valley) is almost black in the
          // photo; it is lifted toward the green of irrigated fields.
          const dark = (cr + cg + cb) / 3;
          if (dark < 0.075 && cg >= cr * 0.9) mix(FIELDS, clamp01((0.075 - dark) / 0.035));
          if (kp) {
            // Green where plants grow; sand where it's bright and yellow.
            const lum = (cr + cg + cb) / 3;
            const green = clamp01(((cg - cr * 0.95) / (lum + 0.02)) * 3);
            const sand = clamp01((lum - 0.22) * 5) * clamp01(((cr - cb) / (cr + 0.01)) * 2) * (1 - green);
            kp[ko + 2] = byte(0.5 + 0.5 * green - 0.5 * sand);
          }
        } else {
          if (kp) kp[ko + 2] = byte(0.5 - 0.5 * (dry / 0.65) * (h < 600 ? 1 : 0));
          let i = 0;
          while (i < STOPS.length - 2 && h > STOPS[i + 1][0]) i++;
          const a = STOPS[i];
          const b = STOPS[i + 1];
          set(a[1]);
          mix(b[1], clamp01((h - a[0]) / (b[0] - a[0])));
          if (h < 2000) mix(DESERT, dry);
        }
        const east = ((at(col + 1, row) - at(col - 1, row)) / (2 * dxm)) * z;
        const north = ((at(col, row - 1) - at(col, row + 1)) / (2 * dym)) * z;
        const len = Math.sqrt(east * east + north * north + 1);
        const shade = Math.max(0, (-east * L0 - north * L1 + L2) / len);
        // Over the photo the shading is gentler: it already has its own light.
        const k = colors ? Math.min(1.25, 0.5 + (0.62 * shade) / Math.SQRT1_2) : Math.min(1.3, 0.32 + (0.74 * shade) / Math.SQRT1_2);
        cr *= k;
        cg *= k;
        cb *= k;
        if (np) {
          np[no] = byte(-east / len / 2 + 0.5);
          np[no + 1] = byte(north / len / 2 + 0.5);
        }
      } else if (np) {
        np[no] = np[no + 1] = 128;
      }
      // A lake's shelf is shallow and its water clear: the land's green shone
      // through it as patches. It is bare silt from the waterline down.
      if (rift && under > 0 && wet < 1) {
        const silt = smoothstep(0, 0.2, under);
        mix(SILT, silt);
        if (kp) kp[ko + 2] += (128 - kp[ko + 2]) * silt;
      }
      if (wet > 0) {
        if (kp) kp[ko + 2] += (128 - kp[ko + 2]) * wet;
        if (rift) {
          mix(lat > 32.3 ? LAKE : SALT_LAKE, wet);
          if (kp) {
            kp[ko + 1] = byte(wet);
            // A mark well under any sea's: the shader keeps a lake's own colour here, not the rivers'.
            kp[ko] = byte(0.045 * wet);
          }
        } else {
          const depth = Math.sqrt(clamp01(-(coarseSea ? Math.min(h, m.heightAt(lat, lon)) : h) / 2500));
          const deep = Math.min(1, depth * 1.6);
          cr += (SEABED_SAND[0] + (SEABED_DEEP[0] - SEABED_SAND[0]) * deep - cr) * wet;
          cg += (SEABED_SAND[1] + (SEABED_DEEP[1] - SEABED_SAND[1]) * deep - cg) * wet;
          cb += (SEABED_SAND[2] + (SEABED_DEEP[2] - SEABED_SAND[2]) * deep - cb) * wet;
          if (kp) kp[ko] = byte((0.1 + 0.9 * depth) * wet);
        }
      }
      if (fade) mix(SKY_C, 1 - m.edgeFade(col, row, r));
      const o = (row * W + col) * 4;
      px[o] = byte(cr);
      px[o + 1] = byte(cg);
      px[o + 2] = byte(cb);
      px[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  if (kp && riverMetres) riversInto(kp, r, dxm, dym, rivers, riverMetres);
  const kctx = kind && kindImage ? kind.getContext("2d")! : undefined;
  if (kind && kctx && kindImage) {
    kind.width = r.width;
    kind.height = r.height;
    kctx.putImageData(kindImage, 0, 0);
    kctx.strokeStyle = `rgb(0, ${kindRiver}, 128)`;
    kctx.lineCap = "round";
    kctx.lineJoin = "round";
  }
  // The shader paints them, from the kinds.
  if (riverMetres) return;
  ctx.strokeStyle = RIVER;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const river of rivers) {
    for (const c of kctx ? [ctx, kctx] : [ctx]) {
      c.lineWidth = river.width * riverScale;
      c.beginPath();
      river.points.forEach(([lat, lon], i) => {
        const x = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width;
        const y = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height;
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      });
      c.stroke();
    }
  }
}

// --- Puddles in the fine heights -------------------------------------------------
// The heights are whole metres with a noise of a few: on the flat land by a
// shore some samples read at or under the water, and each was a pond (bright
// blue by Capernaúm, brown sea floor in Tiro's fields). A patch of water
// smaller than this, away from the tile's edge, is land. Betsaida's lagoons
// (8 ha and more, there today) stay.
const PUDDLE_SEA = 36e4; // m²
const PUDDLE_LAKE = 5e4;
/** The height a lake's drawn surface stands at (webgpu/water.ts LAKE_RAISE over its level). */
const lakeTop = (lat: number) => LAKES[lat > 32.3 ? 0 : 1].level + 0.5;
// Beside its pits the radar also left towers: 57 and 70 m high and one to
// three samples wide on Tiro's flat cape, 127 m on the shore south of it, grey
// cones to the eye. On the low coast north of Sinaí (its own mountains do
// rise from the sea) a sample over three times the ground round it, with ten metres to spare,
// takes that ground's height: some 60 samples on the finest tiles.
const TOWER_LAT = 30.9;
const TOWER_GROUND = 12;
function fellTowers(r: Grid, data: Int16Array) {
  const W = r.width;
  const H = r.height;
  if (r.lat[0] < TOWER_LAT) return;
  const found: [number, number][] = [];
  const round: number[] = [];
  for (let j = 0; j < H; j++) {
    const lat = r.lat[1] - ((j + 0.5) / H) * (r.lat[1] - r.lat[0]);
    for (let i = 0; i < W; i++) {
      const h = data[j * W + i];
      if (h <= 20 || inRift(lat, r.lon[0] + ((i + 0.5) / W) * (r.lon[1] - r.lon[0]))) continue;
      // Quick: some ground two samples off must be low.
      if (Math.min(data[j * W + Math.max(0, i - 2)], data[j * W + Math.min(W - 1, i + 2)], data[Math.max(0, j - 2) * W + i], data[Math.min(H - 1, j + 2) * W + i]) > TOWER_GROUND) continue;
      round.length = 0;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) round.push(data[Math.max(0, Math.min(H - 1, j + b)) * W + Math.max(0, Math.min(W - 1, i + a))]);
      const ground = round.sort((a, b) => a - b)[12];
      if (ground <= TOWER_GROUND && h > 3 * ground + 10) found.push([j * W + i, Math.max(2, ground)]);
    }
  }
  for (const [k, h] of found) data[k] = h;
}
const settled = new WeakSet<Int16Array>();
/** Fills a fine tile's puddles in its heights, in place (once). */
function fillPuddles(m: TerrainMath, r: Grid, data: Int16Array) {
  if (settled.has(data)) return;
  settled.add(data);
  const W = r.width;
  const H = r.height;
  // 1 the sea, 2 a lake's surface (and the shelf at its very height round it), 0 land or done.
  const wet = new Uint8Array(W * H);
  let some = false;
  const latOf = (j: number) => r.lat[1] - ((j + 0.5) / H) * (r.lat[1] - r.lat[0]);
  const lonOf = (i: number) => r.lon[0] + ((i + 0.5) / W) * (r.lon[1] - r.lon[0]);
  for (let j = 0; j < H; j++) {
    const lat = latOf(j);
    for (let i = 0; i < W; i++) {
      const h = data[j * W + i];
      if (h > 0) continue;
      const lon = lonOf(i);
      if (inRift(lat, lon)) {
        if (LAKES.some((l) => h <= l.level && lat > l.lat[0] && lat < l.lat[1] && lon > l.lon[0] && lon < l.lon[1])) wet[j * W + i] = 2;
      } else if (m.waterAt(h, lat, lon)) wet[j * W + i] = 1;
      some ||= wet[j * W + i] > 0;
    }
  }
  if (!some) return;
  if (wet.includes(1)) fellTowers(r, data);
  const cell = (((r.lon[1] - r.lon[0]) / W) * m.cos * KM_PER_DEGREE * 1000) * (((r.lat[1] - r.lat[0]) / H) * KM_PER_DEGREE * 1000);
  const patch: number[] = [];
  for (let k0 = 0; k0 < wet.length; k0++) {
    const kind = wet[k0];
    if (!kind) continue;
    patch.length = 0;
    patch.push(k0);
    wet[k0] = 0;
    let open = false;
    for (let q = 0; q < patch.length; q++) {
      const k = patch[q];
      const i = k % W;
      const j = (k / W) | 0;
      // Cut by the tile's edge: it may be a corner of the sea. The coarse map
      // says, the same to both tiles (land there: a puddle in two halves).
      if (i === 0 || j === 0 || i === W - 1 || j === H - 1) open ||= kind === 2 || m.heightAt(latOf(j), lonOf(i)) <= 1;
      for (const n of [i > 0 ? k - 1 : -1, i < W - 1 ? k + 1 : -1, k - W, k + W])
        if (n >= 0 && n < wet.length && wet[n] === kind) {
          wet[n] = 0;
          patch.push(n);
        }
    }
    if (open || patch.length * cell > (kind === 1 ? PUDDLE_SEA : PUDDLE_LAKE)) continue;
    // The sea's to the lowest land there is; a lake's a metre over its surface.
    for (const k of patch) data[k] = kind === 1 ? 2 : 1 + (data[k] > -300 ? LAKES[0] : LAKES[1]).level;
  }
}

// --- The shores on the fine tiles ------------------------------------------------
// The tiles say land or sea sample by sample, and the ground drops from 2 m
// to -6 m between two of them: the shore followed the samples' squares, a
// staircase of 30 m steps along Tiro and all the coast. Here the shore is the
// middle line of the two, blurred together over a few samples: within that
// belt the ground slopes from the land down under the sea (a beach).
// The lakes the same: their surface and the metre over it, whole metres with
// their noise, drew spikes and specks along the Mar de Galilea.
const SHORE_BLUR = 2;
/**
 * The small scraps in `a` (1 land, 0 water) go: specks of land in a lake
 * (left to the blur they were dark shoals off Betsaida), and after the blur
 * what it cut off, as an inlet whose neck closed. One cut by the tile's edge
 * as in fillPuddles. `wet`, `dryTo`: what land and water become.
 */
function dropScraps(m: TerrainMath, r: Grid, data: Int16Array, a: Float32Array, wet: number, dryTo: number) {
  const W = r.width;
  const H = r.height;
  const latOf = (j: number) => r.lat[1] - ((j + 0.5) / H) * (r.lat[1] - r.lat[0]);
  const lonOf = (i: number) => r.lon[0] + ((i + 0.5) / W) * (r.lon[1] - r.lon[0]);
  const cell = (((r.lon[1] - r.lon[0]) / W) * m.cos * KM_PER_DEGREE * 1000) * (((r.lat[1] - r.lat[0]) / H) * KM_PER_DEGREE * 1000);
  const seen = new Uint8Array(W * H);
  const patch: number[] = [];
  for (let k0 = 0; k0 < a.length; k0++) {
    if (seen[k0]) continue;
    const dry = a[k0] >= 0.5;
    patch.length = 0;
    patch.push(k0);
    seen[k0] = 1;
    let open = false;
    for (let q = 0; q < patch.length; q++) {
      const k = patch[q];
      const i = k % W;
      const j = (k / W) | 0;
      if (i === 0 || j === 0 || i === W - 1 || j === H - 1) open ||= dry || inRift(latOf(j), lonOf(i)) || m.heightAt(latOf(j), lonOf(i)) <= 1;
      for (const n of [i > 0 ? k - 1 : -1, i < W - 1 ? k + 1 : -1, k - W, k + W])
        if (n >= 0 && n < a.length && !seen[n] && a[n] >= 0.5 === dry) {
          seen[n] = 1;
          patch.push(n);
        }
    }
    const rift = inRift(latOf((k0 / W) | 0), lonOf(k0 % W));
    // Islets of the sea are real rocks: only the lakes' specks go.
    if (open || (dry && !rift) || patch.length * cell > (rift ? PUDDLE_LAKE : PUDDLE_SEA)) continue;
    for (const k of patch) {
      a[k] = dry ? wet : dryTo;
      const level = rift ? LAKES[data[k0] > -300 ? 0 : 1].level : 0;
      data[k] = dry ? level - 1 : level + (rift ? 1 : 2);
    }
  }
}
/** Heights (metres) for the samples near a shore, NaN elsewhere; null for a tile with no shore. */
const shoreOf = new WeakMap<Int16Array, { m: Float32Array | null }>();
function shoreHeights(m: TerrainMath, r: Grid, data: Int16Array): Float32Array | null {
  const known = shoreOf.get(data);
  if (known) return known.m;
  const W = r.width;
  const H = r.height;
  const land = new Float32Array(W * H);
  let some = 0;
  for (let j = 0; j < H; j++) {
    const lat = r.lat[1] - ((j + 0.5) / H) * (r.lat[1] - r.lat[0]);
    for (let i = 0; i < W; i++) {
      const h = data[j * W + i];
      const lon = r.lon[0] + ((i + 0.5) / W) * (r.lon[1] - r.lon[0]);
      if (h > 0 || (inRift(lat, lon) ? !LAKES.some((l) => h <= l.level && lat > l.lat[0] && lat < l.lat[1] && lon > l.lon[0] && lon < l.lon[1]) : !m.waterAt(h, lat, lon))) {
        land[j * W + i] = 1;
        some++;
      } else if (inRift(lat, lon)) data[j * W + i] = Math.min(h, LAKES[h > -300 ? 0 : 1].level - 1); // the lake's own height, not a sample's noise over it (painted as land)
    }
  }
  let out: Float32Array | null = null;
  if (some && some < W * H) {
    dropScraps(m, r, data, land, 0, 1);
    // Two box blurs along the rows and the columns.
    const a = land.slice();
    const line = new Float32Array(Math.max(W, H));
    const n = 2 * SHORE_BLUR + 1;
    for (let pass = 0; pass < 2; pass++)
      for (const [count, length, step, next] of [[H, W, 1, W], [W, H, W, 1]])
        for (let l = 0; l < count; l++) {
          const at = (k: number) => a[l * next + Math.max(0, Math.min(length - 1, k)) * step];
          for (let k = 0; k < length; k++) {
            let sum = 0;
            for (let q = -SHORE_BLUR; q <= SHORE_BLUR; q++) sum += at(k + q);
            line[k] = sum / n;
          }
          for (let k = 0; k < length; k++) a[l * next + k * step] = line[k];
        }
    dropScraps(m, r, data, a, 0.1, 0.6);
    out = new Float32Array(W * H).fill(NaN);
    for (let k = 0; k < a.length; k++) {
      const f = a[k];
      if (f < 0.001 || f > 0.999) continue;
      // The land's own height comes back within the belt; the sea's floor falls to its 6 m.
      const lat = r.lat[1] - ((Math.floor(k / W) + 0.5) / H) * (r.lat[1] - r.lat[0]);
      const lon = r.lon[0] + (((k % W) + 0.5) / W) * (r.lon[1] - r.lon[0]);
      if (inRift(lat, lon)) {
        // From the lake's drawn surface down to the data's flat lake, a metre and a half under it.
        const top = lakeTop(lat);
        out[k] = top + (f - 0.5) * 2 * (f >= 0.5 ? Math.max(data[k] - top, 1) : 1.5);
      } else out[k] = f >= 0.5 ? (f - 0.5) * 2 * Math.max(data[k], 2) : (f - 0.5) * 2 * 6;
    }
  }
  shoreOf.set(data, { m: out });
  return out;
}

// --- Meshes ------------------------------------------------------------------------

/** One level of a chunk: positions relative to the chunk's centre. */
export type ChunkLevel = {
  distance: number;
  positions: Float32Array;
  uvs: Float32Array;
  index: Uint16Array | Uint32Array;
  /** The grid samples of its columns and rows, its edge vertices and how deep its skirt hangs: to set its heights again (pads.ts). */
  xs: number[];
  ys: number[];
  edge: number[];
  skirt: number;
};
export type Chunk = { center: [number, number, number]; levels: ChunkLevel[] };

// Samples between vertices at each level, and the chunk size in samples
// (a multiple of the coarsest step, so neighbouring chunks line up).
const STEPS = [2, 4, 8, 16];
// The fine tiles also have every sample close in: towns, roads and trees stand
// on the ground as sampled, so the ground must be drawn the same way there
// (every other sample left hills a few metres over the houses on slopes).
export const FINE_STEPS = [1, 2, 4, 8, 16];
const CHUNK = 128;
// A level is used until a cell of it would cover more than about 7 pixels
// on a 1080p screen: beyond that, the next coarser one looks the same.
const SWITCH = 240;

/**
 * The height a fine tile's edge has, to meet its neighbours: the coarse
 * mesh's. Off the coast the coarse map can have sea where the tile has land
 * and land where it has sea, and its surface for a floor: every edge was a
 * brown bar across the sea, or a ditch across the shore. There the sample
 * itself says which it is (both tiles have it), and skirts hide the rest.
 */
const tileEdge = (m: TerrainMath, h: number, lat: number, lon: number, shore: number) =>
  // On a shore the shore's own height: easing to the coarse map bent the
  // waterline at every tile, and dammed an inlet at Tiro into a pond.
  shore === shore ? (inRift(lat, lon) ? m.yRift(shore) : m.yOf(shore)) :
  // (On a lake no higher than the lake: where the coarse map has a hillside there, the edge was a bar across the water.)
  inRift(lat, lon) ? (LAKES.some((l) => h <= l.level && lat > l.lat[0] && lat < l.lat[1] && lon > l.lon[0] && lon < l.lon[1]) ? Math.min(m.yRift(h), m.meshY(lat, lon)) : m.meshY(lat, lon)) : m.waterAt(h, lat, lon) ? m.yOf(Math.min(h, -6)) : Math.max(m.yOf(2), m.meshY(lat, lon));

type PatchLevel = Omit<ChunkLevel, "uvs" | "index">;
type Patch = { center: Chunk["center"]; levels: PatchLevel[] };

function indices({ xs, ys, edge }: PatchLevel) {
  const cols = xs.length;
  const rows = ys.length;
  const count = cols * rows + edge.length;
  const size = (cols - 1) * (rows - 1) * 6 + edge.length * 6;
  const index = count > 65535 ? new Uint32Array(size) : new Uint16Array(size);
  let k = 0;
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      index[k++] = a;
      index[k++] = c;
      index[k++] = b;
      index[k++] = b;
      index[k++] = c;
      index[k++] = d;
    }
  }
  const base = cols * rows;
  for (let i = 0; i < edge.length; i++) {
    const a = edge[i];
    const b = edge[(i + 1) % edge.length];
    const a2 = base + i;
    const b2 = base + ((i + 1) % edge.length);
    index[k++] = a;
    index[k++] = a2;
    index[k++] = b;
    index[k++] = b;
    index[k++] = a2;
    index[k++] = b2;
  }
  return index;
}

function textureCoords(r: Grid, { xs, ys, edge }: PatchLevel) {
  const uvs = new Float32Array((xs.length * ys.length + edge.length) * 2);
  let n = 0;
  for (const py of ys) {
    const v = 1 - (py + 0.5) / r.height;
    for (const px of xs) {
      uvs[n++] = (px + 0.5) / r.width;
      uvs[n++] = v;
    }
  }
  for (const e of edge) {
    uvs[n++] = uvs[e * 2];
    uvs[n++] = uvs[e * 2 + 1];
  }
  return uvs;
}

/**
 * A patch of a grid, samples [x0..x1] × [y0..y1], at every level of
 * detail. Each level has a skirt, a strip hanging down from its edges, so
 * the seam between a fine patch and a coarse neighbour shows no gap.
 */
function patch(m: TerrainMath, r: Grid, data: Int16Array, x0: number, x1: number, y0: number, y1: number, fade: boolean, mesh?: Float32Array): Patch {
  // World units between two samples (east–west; north–south is similar).
  const unitsPerSample = (((r.lon[1] - r.lon[0]) / r.width) * m.cos * KM_PER_DEGREE) / UNIT_KM;
  const lonOf = (px: number) => r.lon[0] + ((px + 0.5) / r.width) * (r.lon[1] - r.lon[0]);
  const latOf = (py: number) => r.lat[1] - ((py + 0.5) / r.height) * (r.lat[1] - r.lat[0]);
  const xOf = (px: number) => ((lonOf(px) - CENTER.lon) * m.cos * KM_PER_DEGREE) / UNIT_KM;
  const zOf = (py: number) => (-(latOf(py) - CENTER.lat) * KM_PER_DEGREE) / UNIT_KM;
  // Streamed tiles already worked this out at every sample in fineHeights.
  // The two coarse maps have no smoothed shores or tile edges to blend.
  const yAt = (px: number, py: number) => {
    const lat = latOf(py);
    const lon = lonOf(px);
    const h = data[py * r.width + px];
    const y = inRift(lat, lon) ? m.yRift(h) : m.waterAt(h, lat, lon) ? m.yOf(Math.min(h, -6)) : m.yOf(Math.max(h, 2));
    const ground = fade ? y * m.edgeFade(px, py, r) : y;
    return ground - m.bedDrop(lat, lon, ground);
  };
  const samples = (from: number, to: number, step: number) => {
    const out: number[] = [];
    for (let v = from; v < to; v += step) out.push(v);
    out.push(to);
    return out;
  };
  const center: [number, number, number] = [xOf(Math.round((x0 + x1) / 2)), 0, zOf(Math.round((y0 + y1) / 2))];
  const steps = mesh ? FINE_STEPS : STEPS;
  const levels = steps.map((step, li) => {
    const xs = samples(x0, x1, step);
    const ys = samples(y0, y1, step);
    const cols = xs.length;
    const rows = ys.length;
    // The skirt hangs a little deeper than the coarsest gap it must hide.
    const skirt = Math.max(0.15, step * unitsPerSample * 1.5);
    const edge: number[] = [];
    for (let c = 0; c < cols; c++) edge.push(c);
    for (let rr = 1; rr < rows; rr++) edge.push(rr * cols + cols - 1);
    for (let c = cols - 2; c >= 0; c--) edge.push((rows - 1) * cols + c);
    for (let rr = rows - 2; rr > 0; rr--) edge.push(rr * cols);
    const count = cols * rows + edge.length;
    const positions = new Float32Array(count * 3);
    const x = xs.map((px) => xOf(px) - center[0]);
    let n = 0;
    for (const py of ys) {
      const z = zOf(py) - center[2];
      for (let i = 0; i < cols; i++) {
        positions[n * 3] = x[i];
        positions[n * 3 + 1] = mesh ? mesh[py * r.width + xs[i]] : yAt(xs[i], py);
        positions[n * 3 + 2] = z;
        n++;
      }
    }
    for (const e of edge) {
      positions[n * 3] = positions[e * 3];
      positions[n * 3 + 1] = positions[e * 3 + 1] - skirt;
      positions[n * 3 + 2] = positions[e * 3 + 2];
      n++;
    }
    // Every sample only where towns can stand on it (some 6 km around).
    const distance = li === 0 ? 0 : steps[li - 1] === 1 ? SWITCH * 0.25 * unitsPerSample : SWITCH * steps[li - 1] * unitsPerSample;
    return { distance, positions, xs, ys, edge, skirt };
  });
  return { center, levels };
}

/** The terrain of a whole region in chunks. */
export function buildChunks(m: TerrainMath, which: "wide" | "detail"): Chunk[] {
  const r = m.meta.regions[which];
  const data = which === "wide" ? m.wideHeights : m.detailHeights;
  const fade = which === "wide";
  const lonOf = (px: number) => r.lon[0] + ((px + 0.5) / r.width) * (r.lon[1] - r.lon[0]);
  const latOf = (py: number) => r.lat[1] - ((py + 0.5) / r.height) * (r.lat[1] - r.lat[0]);
  const chunks: Chunk[] = [];
  // The maps' pieces have their own UVs but the same triangles at each size.
  const triangles = new Map<string, ChunkLevel["index"]>();
  for (let y0 = 0; y0 < r.height - 1; y0 += CHUNK) {
    for (let x0 = 0; x0 < r.width - 1; x0 += CHUNK) {
      const x1 = Math.min(x0 + CHUNK, r.width - 1);
      const y1 = Math.min(y0 + CHUNK, r.height - 1);
      // Chunks of the wide map that lie inside the detailed patch are never seen.
      if (fade) {
        const [ax, az] = m.project(latOf(y0), lonOf(x0));
        const [bx, bz] = m.project(latOf(y1), lonOf(x1));
        const { min, max } = m.hole;
        if (Math.min(ax, bx) > min[0] && Math.max(ax, bx) < max[0] && Math.min(az, bz) > min[1] && Math.max(az, bz) < max[1]) continue;
      }
      const { center, levels } = patch(m, r, data, x0, x1, y0, y1, fade);
      chunks.push({
        center,
        levels: levels.map((l) => {
          const key = `${l.xs.length}x${l.ys.length}`;
          let index = triangles.get(key);
          if (!index) {
            index = indices(l);
            triangles.set(key, index);
          }
          return { ...l, index, uvs: textureCoords(r, l) };
        }),
      });
    }
  }
  return chunks;
}

// --- Fine tiles ------------------------------------------------------------------

/** Where a fine tile sits: its grid (with the border) and the samples it covers. */
export function fineTile(f: FineRegion, key: string) {
  const [tx, ty] = key.split("-").map(Number);
  const T = f.tile;
  const S = T + 2;
  // Sample j of the tile is sample tx*T − 1 + j of the region.
  const c0 = tx * T - 1;
  const r0 = ty * T - 1;
  const lonSpan = f.lon[1] - f.lon[0];
  const latSpan = f.lat[1] - f.lat[0];
  const grid: Grid = {
    lon: [f.lon[0] + (c0 / f.width) * lonSpan, f.lon[0] + ((c0 + S) / f.width) * lonSpan],
    lat: [f.lat[1] - ((r0 + S) / f.height) * latSpan, f.lat[1] - (r0 / f.height) * latSpan],
    width: S,
    height: S,
  };
  // The last tiles stop at the region's edge.
  const cols = Math.min(T + 1, f.width - tx * T);
  const rows = Math.min(T + 1, f.height - ty * T);
  return { tx, ty, grid, cols, rows };
}

/**
 * The fine tile's ground exactly as its mesh draws it (scene units, full
 * relief), edge blending included, so things set on the ground up close
 * stand on what is seen and not on the coarser map. `base` is the ground
 * as the data has it; `y` the ground drawn: `base` itself until pads.ts
 * levels it under great buildings (`own` gives the tile heights of its own
 * then, `restore` lets them go: few tiles ever have a pad).
 */
export function fineGround(f: FineRegion, key: string, heights: FineHeights) {
  const { grid, cols, rows } = fineTile(f, key);
  const { base, drop } = heights;
  const lonOf = (px: number) => grid.lon[0] + ((px + 0.5) / grid.width) * (grid.lon[1] - grid.lon[0]);
  const latOf = (py: number) => grid.lat[1] - ((py + 0.5) / grid.height) * (grid.lat[1] - grid.lat[0]);
  // On the mesh's own triangles (every sample, split as the mesh is); null
  // outside the tile's inner part. (NaN for "outside" was tried against it,
  // to make no garbage: ~6 bytes a call either way.)
  const sample = (heights: Float32Array, lat: number, lon: number) => through((x, y) => heights[y * grid.width + x], lat, lon);
  const through = (at: (x: number, y: number) => number, lat: number, lon: number): number | null => {
    const fx = ((lon - grid.lon[0]) / (grid.lon[1] - grid.lon[0])) * grid.width - 0.5;
    const fy = ((grid.lat[1] - lat) / (grid.lat[1] - grid.lat[0])) * grid.height - 0.5;
    if (fx < 1 || fy < 1 || fx > cols || fy > rows) return null;
    const x0 = Math.min(grid.width - 2, Math.floor(fx));
    const y0 = Math.min(grid.height - 2, Math.floor(fy));
    const u = fx - x0;
    const v = fy - y0;
    const b = at(x0 + 1, y0);
    const c = at(x0, y0 + 1);
    if (u + v <= 1) {
      const a = at(x0, y0);
      return a + (b - a) * u + (c - a) * v;
    }
    const d = at(x0 + 1, y0 + 1);
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
  const ground = {
    grid,
    base,
    drop,
    y: base,
    own: () => (ground.y === base ? (ground.y = base.slice()) : ground.y),
    restore: () => void (ground.y = base),
    at: (lat: number, lon: number) => sample(ground.y, lat, lon),
    baseAt: (lat: number, lon: number) => sample(base, lat, lon),
    /** As `at`, with each sample's height (its column and row) given by the first argument. */
    through,
    lonOf,
    latOf,
  };
  return ground;
}
export type FineGround = ReturnType<typeof fineGround>;

/** A tile's ground heights (fineGround's `base`), and how far under it the mesh is drawn (a lake's bed), or null where there is none. */
export type FineHeights = { base: Float32Array; drop: Float32Array | null };
export function fineHeights(m: TerrainMath, f: FineRegion, key: string, data: Int16Array, mesh?: Float32Array): FineHeights {
  const { grid, cols, rows } = fineTile(f, key);
  const base = new Float32Array(grid.width * grid.height);
  let drop: Float32Array | null = null;
  fillPuddles(m, grid, data);
  const lonOf = (px: number) => grid.lon[0] + ((px + 0.5) / grid.width) * (grid.lon[1] - grid.lon[0]);
  const latOf = (py: number) => grid.lat[1] - ((py + 0.5) / grid.height) * (grid.lat[1] - grid.lat[0]);
  const coast = shoreHeights(m, grid, data);
  for (let py = 0; py < grid.height; py++)
    for (let px = 0; px < grid.width; px++) {
      const lat = latOf(py);
      const lon = lonOf(px);
      const h = data[py * grid.width + px];
      const shore = coast ? coast[py * grid.width + px] : NaN;
      let v = inRift(lat, lon) ? m.yRift(shore === shore ? shore : h) : shore === shore ? m.yOf(shore) : m.waterAt(h, lat, lon) ? m.yOf(Math.min(h, -6)) : m.yOf(Math.max(h, 2));
      const d = Math.min(px - 1, cols - px, py - 1, rows - py);
      if (d < 4) {
        const t = Math.max(0, d) / 4;
        v = tileEdge(m, h, lat, lon, shore) * (1 - t) + v * t;
      }
      base[py * grid.width + px] = v;
      const bed = m.bedDrop(lat, lon, v);
      // Round after subtracting the bed, as the original mesh does. Using
      // the rounded base and drop arrays here would move some lake vertices.
      if (mesh) mesh[py * grid.width + px] = v - bed;
      if (bed) (drop ??= new Float32Array(grid.width * grid.height))[py * grid.width + px] = bed;
    }
  return { base, drop };
}

/** A fine tile's painted texture and meshes, once its heights are loaded. */
/** With its normal map (the ground's lighting, see paint). */
export function buildFineTile(m: TerrainMath, f: FineRegion, key: string, data: Int16Array, rivers: Rivers, colors?: ColorGrid) {
  const { grid } = fineTile(f, key);
  fillPuddles(m, grid, data);
  const canvas = makeCanvas();
  const kind = makeCanvas();
  const normals = new Uint8Array(grid.width * grid.height * 2);
  paint(m, grid, data, canvas, rivers, { fade: false, riverMetres: RIVER_METRES, z: 2, colors, kind, coarseSea: true, normals, shore: shoreHeights(m, grid, data) });
  return { canvas, kind, normals, ...fineTileMesh(m, f, key, data) };
}

/** A fine tile's meshes alone (its pictures kept from before: tileCache.ts). */
export function fineTileMesh(m: TerrainMath, f: FineRegion, key: string, data: Int16Array) {
  const { grid, cols, rows } = fineTile(f, key);
  const mesh = new Float32Array(grid.width * grid.height);
  const heights = fineHeights(m, f, key, data, mesh);
  return { chunk: patch(m, grid, data, 1, cols, 1, rows, false, mesh), heights };
}

// All full streamed tiles use the same triangles and UVs (~2.6 MB for five
// levels). Tiles at the east and south edges can be shorter. Share these
// immutable arrays on the page, never transferring them per tile. Positions
// and skirts stay private because a town's pads can change their heights.
export type TileGrid = Pick<ChunkLevel, "index" | "uvs">[];
const shapeOf = ({ grid, cols, rows }: ReturnType<typeof fineTile>) => `${grid.width}/${cols}x${rows}`;
const gridOf = (grid: Grid, levels: PatchLevel[]): TileGrid => levels.map((l) => ({ index: indices(l), uvs: textureCoords(grid, l) }));

/** The worker supplies the grid on the first tile of each shape to keep even that work off the page. */
export function firstTileGrid(f: FineRegion, key: string, chunk: Patch, sent: Set<string>) {
  const tile = fineTile(f, key);
  const shape = shapeOf(tile);
  if (sent.has(shape)) return;
  sent.add(shape);
  return gridOf(tile.grid, chunk.levels);
}

const tileGrids = new WeakMap<TerrainMath, Map<string, TileGrid>>();
export function tileChunk(m: TerrainMath, f: FineRegion, key: string, { center, levels }: Patch, first?: TileGrid): Chunk {
  let grids = tileGrids.get(m);
  if (!grids) {
    grids = new Map();
    tileGrids.set(m, grids);
  }
  const tile = fineTile(f, key);
  const shape = shapeOf(tile);
  let shared = grids.get(shape);
  if (!shared) {
    shared = first ?? gridOf(tile.grid, levels);
    grids.set(shape, shared);
  }
  return { center, levels: levels.map((l, i) => ({ ...l, ...shared[i] })) };
}

// A canvas to paint into: in the page, or in terrainPaint.worker.ts (which
// sends the pixels back, terrainPaint.ts) an OffscreenCanvas, same calls.
const makeCanvas = () => (typeof document !== "undefined" ? document.createElement("canvas") : (new OffscreenCanvas(1, 1) as unknown as HTMLCanvasElement));

// Lets the browser draw a frame (the loading message) between steps.
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Everything the scene needs, built in steps. */
export async function buildTerrain(
  meta: TerrainMeta,
  wideHeights: Int16Array,
  detailHeights: Int16Array,
  colors: { wide?: ColorGrid; detail?: ColorGrid } = {}
) {
  const m = terrainMath(meta, wideHeights, detailHeights);
  const rivers = snapRivers(m);
  const wideCanvas = makeCanvas();
  const detailCanvas = makeCanvas();
  const wideKind = makeCanvas();
  const detailKind = makeCanvas();
  const { wide, detail } = meta.regions;
  // With the normal maps (the ground's lighting, see paint).
  const wideNormals = new Uint8Array(wide.width * wide.height * 2);
  const detailNormals = new Uint8Array(detail.width * detail.height * 2);
  paint(m, wide, wideHeights, wideCanvas, rivers, { fade: true, riverScale: 1, z: 5, colors: colors.wide, kind: wideKind, kindRiver: 96, normals: wideNormals });
  await breathe();
  paint(m, detail, detailHeights, detailCanvas, rivers, { fade: false, riverMetres: RIVER_METRES, z: 2.5, colors: colors.detail, kind: detailKind, normals: detailNormals });
  await breathe();
  const wideChunks = buildChunks(m, "wide");
  await breathe();
  const detailChunks = buildChunks(m, "detail");
  return { m, rivers, wideCanvas, detailCanvas, wideKind, detailKind, wideNormals, detailNormals, wideChunks, detailChunks };
}
