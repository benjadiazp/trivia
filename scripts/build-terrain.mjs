// Builds the 3D map's terrain from real elevation data. Run by hand, never
// during the build:
//
//   node scripts/build-terrain.mjs <cache folder outside the repo>
//
// Source: the Terrain Tiles on AWS Open Data ("terrarium" PNG tiles,
// https://registry.opendata.aws/terrain-tiles/), which combine SRTM,
// GMTED2010, ETOPO1 and other public datasets; attribution is shown on the
// map. Downloaded tiles stay in the cache folder; only the processed heights
// are kept in public/terrain/.
//
// Output: equal-area-ish grids (longitude scaled by the cosine of the middle
// latitude) of heights in meters, Int16, row 0 = north, stored as
// differences along each row and gzipped (heights change little from one
// sample to the next, so this packs them small; the browser unzips them with
// DecompressionStream). Each file's name carries a hash of its content, so
// the offline cache can keep it forever; terrain.json names the current ones.
//
// - wide: the whole Bible world, coarse; detail: Israel and Sinai.
// - fine: the land of Israel at ~100 m, in tiles of 256×256 samples (each
//   with a one-sample border, so shading and meshes match their neighbours).
//   The map loads them only near the camera.
import { createHash } from "crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { gzipSync } from "zlib";
import { PNG } from "pngjs";

const cache = process.argv[2];
if (!cache) {
  console.error("Usage: node scripts/build-terrain.mjs <cache folder outside the repo>");
  process.exit(1);
}
mkdirSync(cache, { recursive: true });
const out = new URL("../public/terrain/", import.meta.url);
// Old outputs go: every file is written again under its new name.
rmSync(out, { recursive: true, force: true });
mkdirSync(new URL("fine/", out), { recursive: true });

/** Row differences, gzipped, under a name with the content's hash. */
const writeHeights = (dir, base, heights, width) => {
  const delta = new Int16Array(heights.length);
  for (let i = 0; i < heights.length; i++) delta[i] = i % width === 0 ? heights[i] - (i >= width ? heights[i - width] : 0) : heights[i] - heights[i - 1];
  const packed = gzipSync(Buffer.from(delta.buffer), { level: 9 });
  const hash = createHash("sha256").update(packed).digest("hex").slice(0, 10);
  const name = `${base}.${hash}.bin`;
  writeFileSync(new URL(dir + name, out), packed);
  return { file: `/terrain/${dir}${name}`, bytes: packed.length };
};

// Wide: from Rome to Mesopotamia, Egypt to Anatolia (Pablo's journeys, the
// patriarchs). Detail: Israel and Sinai, where most events happened.
const REGIONS = {
  wide: { lon: [10, 50], lat: [22, 43], zoom: 7, width: 1600 },
  detail: { lon: [33.6, 37.0], lat: [29.3, 33.7], zoom: 10, width: 720 },
  // Beer-Seba to Dan, the coast to the hills east of the Jordan, at ~100 m.
  fine: { lon: [34.2, 36.0], lat: [30.5, 33.5], zoom: 11, spacingKm: 0.1 },
};
const FINE_TILE = 256;
// The map's projection uses one cosine for both grids, so they line up.
const MID_LAT = 32.5;
const COS = Math.cos((MID_LAT * Math.PI) / 180);

const TILE = 256;
const tileX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const tileY = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
};

const download = async (z, x, y) => {
  const file = join(cache, `${z}-${x}-${y}.png`);
  if (!existsSync(file)) {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  return PNG.sync.read(readFileSync(file));
};

for (const [name, region] of Object.entries(REGIONS)) {
  const { zoom: z } = region;
  const [lon0, lon1] = region.lon;
  const [lat0, lat1] = region.lat; // south, north
  const width = region.width ?? Math.round(((lon1 - lon0) * COS * 111.32) / region.spacingKm);
  const height = Math.round((width * (lat1 - lat0)) / ((lon1 - lon0) * COS));

  const x0 = Math.floor(tileX(lon0, z));
  const x1 = Math.floor(tileX(lon1, z));
  const y0 = Math.floor(tileY(lat1, z));
  const y1 = Math.floor(tileY(lat0, z));
  const jobs = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]);
  console.log(`${name}: ${jobs.length} tiles at zoom ${z}…`);
  const tiles = new Map();
  for (let i = 0; i < jobs.length; i += 8) {
    await Promise.all(
      jobs.slice(i, i + 8).map(async ([x, y]) => tiles.set(`${x}/${y}`, await download(z, x, y)))
    );
  }

  // Height at a fractional world pixel, bilinear over decoded heights.
  const at = (px, py) => {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    const tile = tiles.get(`${tx}/${ty}`);
    if (!tile) return 0;
    const ix = Math.min(TILE - 1, Math.max(0, Math.floor(px - tx * TILE)));
    const iy = Math.min(TILE - 1, Math.max(0, Math.floor(py - ty * TILE)));
    const i = (iy * TILE + ix) * 4;
    return tile.data[i] * 256 + tile.data[i + 1] + tile.data[i + 2] / 256 - 32768;
  };
  const sample = (lon, lat) => {
    const px = tileX(lon, z) * TILE;
    const py = tileY(lat, z) * TILE;
    const fx = px - Math.floor(px);
    const fy = py - Math.floor(py);
    const a = at(Math.floor(px), Math.floor(py));
    const b = at(Math.floor(px) + 1, Math.floor(py));
    const c = at(Math.floor(px), Math.floor(py) + 1);
    const d = at(Math.floor(px) + 1, Math.floor(py) + 1);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };

  const heights = new Int16Array(width * height);
  for (let row = 0; row < height; row++) {
    const lat = lat1 - ((row + 0.5) / height) * (lat1 - lat0);
    for (let col = 0; col < width; col++) {
      const lon = lon0 + ((col + 0.5) / width) * (lon1 - lon0);
      heights[row * width + col] = Math.max(-32768, Math.min(32767, Math.round(sample(lon, lat))));
    }
  }
  if (name !== "fine") {
    const { file, bytes } = writeHeights("", name, heights, width);
    REGIONS[name] = { ...region, width, height, file };
    console.log(`${name}: ${width}×${height} heights, ${(bytes / 1e6).toFixed(2)} MB`);
    continue;
  }
  // Fine: tiles with a one-sample border, clamped at the region's edges.
  const files = {};
  let total = 0;
  const S = FINE_TILE + 2;
  for (let ty = 0; ty * FINE_TILE < height - 1; ty++) {
    for (let tx = 0; tx * FINE_TILE < width - 1; tx++) {
      const tile = new Int16Array(S * S);
      for (let r = 0; r < S; r++) {
        const row = Math.min(height - 1, Math.max(0, ty * FINE_TILE - 1 + r));
        for (let c = 0; c < S; c++) {
          const col = Math.min(width - 1, Math.max(0, tx * FINE_TILE - 1 + c));
          tile[r * S + c] = heights[row * width + col];
        }
      }
      // Open sea gains nothing from finer data: the coarse map shows it.
      if (tile.every((h) => h <= 0)) continue;
      const { file, bytes } = writeHeights("fine/", `${tx}-${ty}`, tile, S);
      files[`${tx}-${ty}`] = file;
      total += bytes;
    }
  }
  REGIONS[name] = { ...region, width, height, tile: FINE_TILE, tiles: files };
  console.log(`fine: ${width}×${height} heights in ${Object.keys(files).length} tiles, ${(total / 1e6).toFixed(2)} MB`);
}

writeFileSync(
  new URL("terrain.json", out),
  JSON.stringify(
    {
      midLat: MID_LAT,
      source: "Terrain Tiles en AWS Open Data (SRTM, GMTED2010, ETOPO1 y otros)",
      encoding: "row-delta-gzip",
      regions: Object.fromEntries(
        Object.entries(REGIONS).map(([k, r]) => [
          k,
          { lon: r.lon, lat: r.lat, width: r.width, height: r.height, ...(r.file ? { file: r.file } : { tile: r.tile, tiles: r.tiles }) },
        ])
      ),
    },
    null,
    2
  ) + "\n"
);
console.log("Wrote public/terrain/");
