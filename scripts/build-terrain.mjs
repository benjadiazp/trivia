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
// Output: an equal-area-ish grid (longitude scaled by the cosine of the
// middle latitude) of heights in meters, little-endian Int16, row 0 = north.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { PNG } from "pngjs";

const cache = process.argv[2];
if (!cache) {
  console.error("Usage: node scripts/build-terrain.mjs <cache folder outside the repo>");
  process.exit(1);
}
mkdirSync(cache, { recursive: true });
const out = new URL("../public/terrain/", import.meta.url);
mkdirSync(out, { recursive: true });

// Wide: from Rome to Mesopotamia, Egypt to Anatolia (Pablo's journeys, the
// patriarchs). Detail: Israel and Sinai, where most events happened.
const REGIONS = {
  wide: { lon: [10, 50], lat: [22, 43], zoom: 7, width: 1600 },
  detail: { lon: [33.6, 37.0], lat: [29.3, 33.7], zoom: 10, width: 720 },
};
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
  const width = region.width;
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
  writeFileSync(new URL(`${name}.bin`, out), Buffer.from(heights.buffer));
  REGIONS[name] = { ...region, height, file: `/terrain/${name}.bin` };
  console.log(`${name}: ${width}×${height} heights`);
}

writeFileSync(
  new URL("terrain.json", out),
  JSON.stringify(
    {
      midLat: MID_LAT,
      source: "Terrain Tiles en AWS Open Data (SRTM, GMTED2010, ETOPO1 y otros)",
      regions: Object.fromEntries(
        Object.entries(REGIONS).map(([k, r]) => [k, { lon: r.lon, lat: r.lat, width: r.width, height: r.height, file: r.file }])
      ),
    },
    null,
    2
  ) + "\n"
);
console.log("Wrote public/terrain/");
