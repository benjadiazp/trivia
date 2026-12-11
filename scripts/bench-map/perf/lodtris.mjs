// Triangles per LOD level across the map's models (from the glTF index accessors).
import { readdirSync, readFileSync } from "node:fs";
const dir = process.argv[2];
const by = {};
for (const f of readdirSync(dir).filter((f) => f.endsWith(".glb"))) {
  const b = readFileSync(`${dir}/${f}`);
  const json = JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12)));
  let tris = 0;
  for (const m of json.meshes ?? []) for (const p of m.primitives) if (p.indices != null) tris += json.accessors[p.indices].count / 3;
  const lvl = (f.match(/-(lod\d)-/) ?? [, "other"])[1];
  const e = (by[lvl] ??= { n: 0, tris: 0, max: 0, maxName: "", bytes: 0, tex: 0 });
  e.n++;
  e.tris += tris;
  e.bytes += b.length;
  e.tex += (json.images ?? []).length;
  if (tris > e.max) [e.max, e.maxName] = [tris, f];
}
for (const [k, v] of Object.entries(by)) console.log(k, `${v.n} files, mean ${Math.round(v.tris / v.n)} tris, max ${v.max} (${v.maxName}), ${(v.bytes / 1e6).toFixed(1)} MB, ${v.tex} images`);
