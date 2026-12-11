#!/usr/bin/env node
// A part of a screenshot, enlarged 3× without smoothing, to compare details:
// node scripts/bench-map/perf/lookcrop.mjs in.png out.png x y w h
import sharp from "sharp";

const [src, out, x, y, w, h] = process.argv.slice(2);
await sharp(src).extract({ left: +x, top: +y, width: +w, height: +h }).resize(+w * 3, +h * 3, { kernel: "nearest" }).toFile(out);
