// Where things can stand on each modelled house (house-<style>-mN): flat
// open spots on its roofs and in its yard, found by casting rays down onto
// its finest level. The towns put code-made things there (townBuild.ts
// houseExtras: booths, laundry, jars, ovens...), so the same model looks
// lived in differently at every place. Run again when a house model changes:
//   node scripts/models/house-roofs.mjs        (GRID=1 prints the height grids)
// Writes src/data/house-spots.json: per model, spots [x, z, y, r] in the
// model's metres (its frame as the map draws it: centred, feet at 0), r the
// radius of level, open ground round it.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import fs from "node:fs";

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const models = JSON.parse(fs.readFileSync("src/data/models.json", "utf8"));
const CELL = 0.25; // metres between rays
const FLAT = 0.12; // how far a spot's ground may rise or fall round it
const ROOF = 1.8; // higher than this is a roof, lower the yard's floor
const YARD = 0.9;
const out = {};

for (const [id, m] of Object.entries(models)) {
  if (!/^house-[a-z]+-m\d+$/.test(id)) continue;
  const doc = await io.read("public" + m.files[0]);
  const tris = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const W = node.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute("POSITION");
      const ix = p.getIndices();
      const v = (i) => {
        const a = pos.getElement(i, []);
        return [W[0] * a[0] + W[4] * a[1] + W[8] * a[2] + W[12], W[1] * a[0] + W[5] * a[1] + W[9] * a[2] + W[13], W[2] * a[0] + W[6] * a[1] + W[10] * a[2] + W[14]];
      };
      const n = ix ? ix.getCount() : pos.getCount();
      for (let i = 0; i < n; i += 3) tris.push([v(ix ? ix.getScalar(i) : i), v(ix ? ix.getScalar(i + 1) : i + 1), v(ix ? ix.getScalar(i + 2) : i + 2)]);
    }
  }
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  for (const t of tris) for (const p of t) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], p[k])), (hi[k] = Math.max(hi[k], p[k]));
  // The levels are imported in metres, centred, feet at 0: check, since the
  // spots are used in that frame.
  if (Math.abs(hi[1] - lo[1] - m.meters[1]) > 0.02 || Math.abs(lo[0] + hi[0]) > 0.05 || Math.abs(lo[2] + hi[2]) > 0.05) throw new Error(`${id}: not centred in metres`);
  const nx = Math.round((hi[0] - lo[0]) / CELL);
  const nz = Math.round((hi[2] - lo[2]) / CELL);
  const cx = (i) => lo[0] + ((i + 0.5) / nx) * (hi[0] - lo[0]);
  const cz = (j) => lo[2] + ((j + 0.5) / nz) * (hi[2] - lo[2]);
  // The highest surface under each ray (NaN: nothing there, outside the house).
  const top = new Float64Array(nx * nz).fill(NaN);
  const boxes = tris.map(([a, b, c]) => [Math.min(a[0], b[0], c[0]), Math.max(a[0], b[0], c[0]), Math.min(a[2], b[2], c[2]), Math.max(a[2], b[2], c[2])]);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = cx(i);
      const z = cz(j);
      let best = -Infinity;
      for (let t = 0; t < tris.length; t++) {
        const bb = boxes[t];
        if (x < bb[0] || x > bb[1] || z < bb[2] || z > bb[3]) continue;
        const [a, b, c] = tris[t];
        const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
        if (Math.abs(d) < 1e-12) continue;
        const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
        const l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        best = Math.max(best, l1 * a[1] + l2 * b[1] + l3 * c[1] - lo[1]);
      }
      if (best > -Infinity) top[j * nx + i] = best;
    }
  // Each cell's radius of level ground round it (rings of cells outward).
  const radius = (i, j) => {
    const h = top[j * nx + i];
    if (Number.isNaN(h)) return 0;
    for (let r = 1; r < 16; r++) {
      for (let b = -r; b <= r; b++)
        for (let a = -r; a <= r; a++) {
          if (Math.max(Math.abs(a), Math.abs(b)) !== r || a * a + b * b > r * r + r) continue;
          const ii = i + a;
          const jj = j + b;
          if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) return (r - 0.5) * CELL;
          const o = top[jj * nx + ii];
          if (Number.isNaN(o) || Math.abs(o - h) > FLAT) return (r - 0.5) * CELL;
        }
    }
    return 15.5 * CELL;
  };
  const cand = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const h = top[j * nx + i];
      if (Number.isNaN(h) || (h > YARD && h < ROOF)) continue;
      const r = radius(i, j);
      if (r >= 0.6) cand.push([cx(i), cz(j), h, r]);
    }
  // The widest first, none overlapping another.
  cand.sort((a, b) => b[3] - a[3]);
  const spots = [];
  for (const c of cand) if (spots.every((s) => Math.hypot(s[0] - c[0], s[1] - c[1]) > Math.max(s[3], c[3]) * 0.9 + 0.3)) spots.push(c);
  const r2 = (v) => Math.round(v * 100) / 100;
  out[id] = spots.slice(0, 12).map((s) => s.map(r2));
  console.log(id, spots.length, "spots:", out[id].map((s) => `${s[2] >= ROOF ? "roof" : "yard"}@${s[2]} r${s[3]}`).join(" "));
  if (process.env.GRID)
    for (let j = 0; j < nz; j += 2) console.log([...Array(Math.ceil(nx / 2))].map((_, k) => (Number.isNaN(top[j * nx + k * 2]) ? "  ." : top[j * nx + k * 2].toFixed(1).padStart(4))).join(""));
}
fs.writeFileSync("src/data/house-spots.json", JSON.stringify(out) + "\n");
console.log("wrote src/data/house-spots.json");
