// Pictures side by side in one JPEG: node scripts/bench-map/sheet.mjs out.jpg <columns> <width of each> a.png b.png …
import sharp from "sharp";
const [out, columns, width, ...files] = process.argv.slice(2);
const w = +width;
const tiles = await Promise.all(files.map((f) => sharp(f).resize(w).png().toBuffer({ resolveWithObject: true })));
const h = Math.max(...tiles.map((t) => t.info.height));
await sharp({ create: { width: w * columns, height: h * Math.ceil(files.length / columns), channels: 3, background: "#222" } })
  .composite(tiles.map((t, i) => ({ input: t.data, left: (i % columns) * w, top: Math.floor(i / columns) * h })))
  .jpeg({ quality: 88 })
  .toFile(out);
