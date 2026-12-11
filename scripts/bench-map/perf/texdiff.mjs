#!/usr/bin/env node
// Two probe results' GPU textures side by side, by kind (size and format):
// what changed and by how many MB.
// node scripts/bench-map/perf/texdiff.mjs before-probe-1km.json after-probe-1km.json
import { readFileSync } from "node:fs";

const read = (f) => {
  const g = JSON.parse(readFileSync(f, "utf8")).gpu;
  const m = new Map();
  for (const [name, count, mb] of g.texGroups) {
    const k = name.replace(/^RT /, "");
    const e = m.get(k) ?? { count: 0, mb: 0 };
    e.count += count;
    e.mb += mb;
    m.set(k, e);
  }
  return { total: g.texMB, count: g.texCount, groups: m };
};
const [a, b] = process.argv.slice(2).map(read);
console.log(`textures: ${a.total} MB (${a.count}) -> ${b.total} MB (${b.count}): ${(b.total - a.total).toFixed(1)} MB`);
const keys = new Set([...a.groups.keys(), ...b.groups.keys()]);
const rows = [...keys]
  .map((k) => {
    const x = a.groups.get(k) ?? { count: 0, mb: 0 };
    const y = b.groups.get(k) ?? { count: 0, mb: 0 };
    return [k, x, y, y.mb - x.mb];
  })
  .filter((r) => Math.abs(r[3]) >= 0.5)
  .sort((p, q) => p[3] - q[3]);
for (const [k, x, y, d] of rows) console.log(`${d > 0 ? "+" : ""}${d.toFixed(1)} MB  ${k}: ${x.count}x ${x.mb.toFixed(1)} -> ${y.count}x ${y.mb.toFixed(1)}`);
