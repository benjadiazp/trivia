#!/usr/bin/env node
// Compares two folders of poses.mjs (or look.mjs) screenshots: per picture, the mean
// difference and the share of pixels that differ visibly (> 24 of 255 in
// any channel), and a picture of where (×4, in <b>/diff-<name>.png).
// node scripts/bench-map/perf/lookdiff.mjs /tmp/look-base /tmp/look-new
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";

const [a, b] = process.argv.slice(2);
for (const name of readdirSync(a).filter((f) => f.endsWith(".png") && !f.startsWith("diff-"))) {
  let pa, pb;
  try {
    pa = PNG.sync.read(readFileSync(`${a}/${name}`));
    pb = PNG.sync.read(readFileSync(`${b}/${name}`));
  } catch {
    continue;
  }
  if (pa.width !== pb.width || pa.height !== pb.height) {
    console.log(`${name}: sizes differ`);
    continue;
  }
  const out = new PNG({ width: pa.width, height: pa.height });
  let sum = 0;
  let big = 0;
  const n = pa.width * pa.height;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const d = Math.max(Math.abs(pa.data[o] - pb.data[o]), Math.abs(pa.data[o + 1] - pb.data[o + 1]), Math.abs(pa.data[o + 2] - pb.data[o + 2]));
    sum += d;
    if (d > 24) big++;
    out.data[o] = out.data[o + 1] = out.data[o + 2] = Math.min(255, d * 4);
    out.data[o + 3] = 255;
  }
  writeFileSync(`${b}/diff-${name}`, PNG.sync.write(out));
  console.log(`${name}: mean ${(sum / n).toFixed(2)}, visibly different ${((big / n) * 100).toFixed(2)} %`);
}
