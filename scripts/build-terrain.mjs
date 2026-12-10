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
// - colors: what the land really looks like, from NASA's Blue Marble Next
//   Generation (public domain, ~500 m, cloud-free, via NASA GIBS), one image
//   per region on the same grid as its heights. The map shades it with its
//   own relief; water still comes from the heights.
// - fine: the land of Israel at ~100 m, in tiles of 256×256 samples (each
//   with a one-sample border, so shading and meshes match their neighbours).
//   The map loads them only near the camera.
import { createHash } from "crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { pathToFileURL } from "url";
import { gzipSync } from "zlib";
import { PNG } from "pngjs";
import sharp from "sharp";

const cache = process.argv[2];
if (!cache) {
  console.error("Usage: node scripts/build-terrain.mjs <cache folder outside the repo>");
  process.exit(1);
}
mkdirSync(cache, { recursive: true });
// An optional second folder takes the output instead of public/terrain/
// (to build without emptying the map a running server is showing).
const out = process.argv[3] ? pathToFileURL(process.argv[3].replace(/\/?$/, "/")) : new URL("../public/terrain/", import.meta.url);
// Old outputs go: every file is written again under its new name.
rmSync(out, { recursive: true, force: true });
mkdirSync(new URL("fine/", out), { recursive: true });
mkdirSync(new URL("ultra/", out), { recursive: true });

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
  // The land of the Bible from the Nile delta to Damascus, Sinai included
  // (the Exodus is told on it), at ~470 m.
  detail: { lon: [30.9, 37.0], lat: [27.8, 33.7], zoom: 10, width: 1292 },
  // Dan to Beer-Seba, the coast to the hills east of the Jordan, and the way
  // out of Egypt (Ramesés, the Red Sea, Mount Sinai), at ~100 m.
  fine: { lon: [31.4, 36.0], lat: [28.3, 33.5], zoom: 11, spacingKm: 0.1 },
  // The land of Israel itself, Dan to Beer-Seba and the coast to the hills
  // east of the Jordan, at ~30 m (SRTM's own resolution): close in, the
  // valleys, terraces and wadis where the towns stand.
  ultra: { lon: [34.2, 36.0], lat: [30.9, 33.4], zoom: 12, spacingKm: 0.03 },
};
const TILED = new Set(["fine", "ultra"]);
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
    if (i % 400 === 0 && i) console.log(`  ${i}/${jobs.length}`);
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
  // Needles: the elevation data has modern towers (Tel Aviv, Cairo, Amán)
  // and bad samples standing alone far above the ground around them, which
  // the map's relief turns into spires. A sample above all 8 neighbours by
  // more than 1.5× the spacing (a slope over ~56°, steeper than any hill at
  // this resolution) takes the median of its neighbours; a few passes take
  // clusters of towers down one by one. Cliff edges are kept: they have
  // neighbours as high as themselves.
  {
    const spacing = ((lat1 - lat0) * 111000) / height;
    const limit = Math.max(30, 1.5 * spacing);
    let fixed = 0;
    const n = new Array(8);
    for (let pass = 0; pass < 6; pass++) {
      let changed = 0;
      for (let row = 1; row < height - 1; row++)
        for (let col = 1; col < width - 1; col++) {
          const i = row * width + col;
          const v = heights[i];
          if (v <= 0) continue;
          let k = 0;
          let top = -Infinity;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              if (!dx && !dy) continue;
              const h = heights[i + dy * width + dx];
              n[k++] = h;
              if (h > top) top = h;
            }
          if (v - top <= limit) continue;
          n.sort((a, b) => a - b);
          heights[i] = Math.round((n[3] + n[4]) / 2);
          changed++;
        }
      fixed += changed;
      if (!changed) break;
    }
    if (fixed) console.log(`${name}: ${fixed} needle samples taken down`);
  }
  if (!TILED.has(name)) {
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
      const { file, bytes } = writeHeights(`${name}/`, `${tx}-${ty}`, tile, S);
      files[`${tx}-${ty}`] = file;
      total += bytes;
    }
  }
  REGIONS[name] = { ...region, width, height, tile: FINE_TILE, tiles: files };
  console.log(`${name}: ${width}×${height} heights in ${Object.keys(files).length} tiles, ${(total / 1e6).toFixed(2)} MB`);
}

// --- Natural colors (Blue Marble) ---------------------------------------------
// GIBS serves it in plain longitude/latitude, like our grids: level 7 tiles
// are 512 px over 2.25°.
const BM = { level: 7, deg: 2.25, px: 512 };
const bmTile = async (row, col) => {
  const file = join(cache, `bm-${BM.level}-${row}-${col}.jpg`);
  if (!existsSync(file)) {
    const url = `https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/BlueMarble_NextGeneration/default/2004-08-01/500m/${BM.level}/${row}/${col}.jpeg`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  return sharp(readFileSync(file)).removeAlpha().raw().toBuffer();
};
const { wide } = REGIONS;
const c0 = Math.floor((wide.lon[0] + 180) / BM.deg);
const c1 = Math.floor((wide.lon[1] + 180) / BM.deg);
const r0 = Math.floor((90 - wide.lat[1]) / BM.deg);
const r1 = Math.floor((90 - wide.lat[0]) / BM.deg);
const MW = (c1 - c0 + 1) * BM.px;
const MH = (r1 - r0 + 1) * BM.px;
const mosaic = Buffer.alloc(MW * MH * 3);
console.log(`colors: ${(c1 - c0 + 1) * (r1 - r0 + 1)} Blue Marble tiles…`);
for (let r = r0; r <= r1; r++) {
  const row = await Promise.all(Array.from({ length: c1 - c0 + 1 }, (_, i) => bmTile(r, c0 + i)));
  row.forEach((tile, i) => {
    for (let y = 0; y < BM.px; y++) tile.copy(mosaic, (((r - r0) * BM.px + y) * MW + i * BM.px) * 3, y * BM.px * 3, (y + 1) * BM.px * 3);
  });
}
const lon0 = -180 + c0 * BM.deg;
const lat0 = 90 - r0 * BM.deg;
const perPx = BM.deg / BM.px;
/** The mosaic's color at a point, bilinear. */
const colorAt = (lon, lat, out, o) => {
  const fx = (lon - lon0) / perPx - 0.5;
  const fy = (lat0 - lat) / perPx - 0.5;
  const x = Math.max(0, Math.min(MW - 2, Math.floor(fx)));
  const y = Math.max(0, Math.min(MH - 2, Math.floor(fy)));
  const tx = Math.min(1, Math.max(0, fx - x));
  const ty = Math.min(1, Math.max(0, fy - y));
  for (let ch = 0; ch < 3; ch++) {
    const at = (xx, yy) => mosaic[(yy * MW + xx) * 3 + ch];
    out[o + ch] = Math.round((at(x, y) * (1 - tx) + at(x + 1, y) * tx) * (1 - ty) + (at(x, y + 1) * (1 - tx) + at(x + 1, y + 1) * tx) * ty);
  }
};
/** A region's colors, `scale` times its height grid, as a hashed JPEG. */
const writeColors = async (name, r, scale) => {
  const w = Math.round(r.width * scale);
  const h = Math.round(r.height * scale);
  const rgb = Buffer.alloc(w * h * 3);
  for (let row = 0; row < h; row++) {
    const lat = r.lat[1] - ((row + 0.5) / h) * (r.lat[1] - r.lat[0]);
    for (let col = 0; col < w; col++) colorAt(r.lon[0] + ((col + 0.5) / w) * (r.lon[1] - r.lon[0]), lat, rgb, (row * w + col) * 3);
  }
  // South of the Dead Sea the photo shows today's evaporation ponds, bright
  // green and turquoise: there, such pixels become the salt and marl flats
  // the land was before.
  for (let row = 0; row < h; row++) {
    const lat = r.lat[1] - ((row + 0.5) / h) * (r.lat[1] - r.lat[0]);
    if (lat < 30.8 || lat > 31.25) continue;
    for (let col = 0; col < w; col++) {
      const lon = r.lon[0] + ((col + 0.5) / w) * (r.lon[1] - r.lon[0]);
      if (lon < 35.3 || lon > 35.6) continue;
      const o = (row * w + col) * 3;
      const [R, G, B] = [rgb[o], rgb[o + 1], rgb[o + 2]];
      if (G > R * 0.98 || B > R * 0.98) {
        const k = Math.max(0.88, Math.min(1.04, 0.96 + ((R + G + B) / 3 - 140) / 700)); // a little of the photo's light
        rgb[o] = Math.min(255, Math.round(216 * k));
        rgb[o + 1] = Math.min(255, Math.round(205 * k));
        rgb[o + 2] = Math.min(255, Math.round(180 * k));
      }
    }
  }
  const jpg = await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  const hash = createHash("sha256").update(jpg).digest("hex").slice(0, 10);
  writeFileSync(new URL(`${name}-color.${hash}.jpg`, out), jpg);
  console.log(`colors: ${name} ${w}×${h}, ${(jpg.length / 1e6).toFixed(2)} MB`);
  return { file: `/terrain/${name}-color.${hash}.jpg`, width: w, height: h };
};
// Each region's colors on its height grid (the map paints one pixel per
// height); the fine region at the photo's own size, a quarter of its grid
// (its detail comes from the ~100 m relief).
REGIONS.wide.color = await writeColors("wide", { ...REGIONS.wide }, 1);
REGIONS.detail.color = await writeColors("detail", { ...REGIONS.detail }, 1);
REGIONS.fine.color = await writeColors("fine", { ...REGIONS.fine }, 0.25);

writeFileSync(
  new URL("terrain.json", out),
  JSON.stringify(
    {
      midLat: MID_LAT,
      source: "Terrain Tiles en AWS Open Data (SRTM, GMTED2010, ETOPO1 y otros)",
      colorSource: "NASA Blue Marble Next Generation (dominio público), vía NASA GIBS",
      encoding: "row-delta-gzip",
      regions: Object.fromEntries(
        Object.entries(REGIONS).map(([k, r]) => [
          k,
          { lon: r.lon, lat: r.lat, width: r.width, height: r.height, color: r.color, ...(r.file ? { file: r.file } : { tile: r.tile, tiles: r.tiles }) },
        ])
      ),
    },
    null,
    2
  ) + "\n"
);
console.log("Wrote public/terrain/");
