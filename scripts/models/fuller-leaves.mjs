#!/usr/bin/env node
// Fills out the lightest level of a leafy model (lod2), which decimation
// leaves thinner than the middle one: it takes back some of the middle
// level's leaves (both levels share their places and the layout of their
// picture), and grows every leaf about its own middle. The pictures stay as
// they are, so no encoder is needed and the WebP and KTX2 files both work.
//
//   node scripts/models/fuller-leaves.mjs <model> --tris 1200 --grow 1.35 [--shade 1,1,1]
//
// Run so far (2026-12-30), for models.ts LEAFY_LEVELS:
//   olive-tree --tris 1000 --grow 1.25 --shade 0.736,0.689,0.68
//   grapevine --tris 1400 --grow 1.4 --shade 0.828,0.782,0.763
//
// `--shade`: a factor (linear, each channel) on the level's colour: it has no
// occlusion map, and read paler than the middle one. Measured in the map, both
// levels from the same camera at 9 and 15 h (setLodScale). It writes
// new files into public/models and names them in src/data/models.json; run
// again, it would fill out the filled one: start from the imported files
// (scripts/import-models.mjs), whose cards (scripts/bake-cards.mjs) stay.
import { createHash } from "node:crypto";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dequantize, meshopt } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const args = process.argv.slice(2);
const option = (name, or) => (args.includes(name) ? args[args.indexOf(name) + 1] : or);
const model = args[0];
const tris = Number(option("--tris", 1200));
const grow = Number(option("--grow", 1.35));
const shade = option("--shade", "1,1,1").split(",").map(Number);
const root = new URL("../../", import.meta.url);
const listFile = new URL("src/data/models.json", root);
const list = JSON.parse(readFileSync(listFile, "utf8"));
if (!list[model]) throw Error(`which model? (${model})`);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

/** A level's only mesh: places and normals in metres (the node's transform applied), with its parts. */
async function read(path) {
  const doc = await io.read(new URL(`public${path}`, root).pathname.replace(/^\/(\w:)/, "$1"));
  await doc.transform(dequantize());
  const node = doc.getRoot().listNodes().find((n) => n.getMesh());
  const prim = node.getMesh().listPrimitives()[0];
  const [x, y, z] = node.getWorldTranslation();
  const scale = node.getWorldScale()[0];
  const get = (name) => {
    const a = prim.getAttribute(name);
    return Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, []));
  };
  const P = get("POSITION").map((p) => [p[0] * scale + x, p[1] * scale + y, p[2] * scale + z]);
  const index = [...prim.getIndices().getArray()];
  return { doc, node, prim, P, N: get("NORMAL"), U: get("TEXCOORD_0"), index, at: [x, y, z], scale };
}
const keyOf = (p, per) => p.map((v) => Math.round(v * per)).join();
/** Vertices that hang together, as lists. */
function partsOf({ P, index }) {
  const ids = new Map();
  const id = P.map((p) => ids.get(keyOf(p, 2000)) ?? ids.set(keyOf(p, 2000), ids.size).get(keyOf(p, 2000)));
  const up = [...ids.values()];
  const find = (a) => (up[a] === a ? a : (up[a] = find(up[a])));
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) up[find(id[index[t + k]])] = find(id[index[t]]);
  const parts = new Map();
  P.forEach((_, i) => (parts.get(find(id[i])) ?? parts.set(find(id[i]), []).get(find(id[i]))).push(i));
  return [...parts.values()];
}

const [middle, light] = [await read(list[model].files[1]), await read(list[model].files[2])];
const picture = await sharp(Buffer.from(middle.prim.getMaterial().getBaseColorTexture().getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
/** Leaves are green in the picture; wood isn't. */
const leafy = (level, part) => {
  const { width, height } = picture.info;
  const sum = [0, 0, 0];
  const mean = [0, 1].map((k) => part.reduce((s, i) => s + level.U[i][k], 0) / part.length);
  for (const [u, v] of [...part.map((i) => level.U[i]), mean]) {
    const o = (Math.min(height - 1, Math.floor(v * height)) * width + Math.min(width - 1, Math.floor(u * width))) * 3;
    for (const c of [0, 1, 2]) sum[c] += picture.data[o + c];
  }
  return sum[1] > sum[0] * 1.04 && sum[1] >= sum[2];
};

const P = [...light.P];
const N = [...light.N];
const U = [...light.U];
const index = [...light.index];
const parts = partsOf(light).filter((part) => leafy(light, part));
const missing = tris - index.length / 3;
if (missing > 0) {
  const has = new Set(light.P.map((p) => keyOf(p, 100)));
  const whole = partsOf(middle);
  const partOf = [];
  whole.forEach((part, k) => part.forEach((i) => (partOf[i] = k)));
  const trisOf = whole.map(() => []);
  for (let t = 0; t < middle.index.length; t += 3) trisOf[partOf[middle.index[t]]].push(t);
  // The small parts the light level lost, taken evenly from one side to the other.
  const lost = whole.map((_, k) => k).filter((k) => trisOf[k].length && trisOf[k].length <= 6 && leafy(middle, whole[k]) && !whole[k].some((i) => has.has(keyOf(middle.P[i], 100))));
  const share = missing / lost.reduce((s, k) => s + trisOf[k].length, 0);
  let due = 0;
  for (const k of lost.sort((a, b) => middle.P[whole[a][0]][0] - middle.P[whole[b][0]][0])) {
    due += trisOf[k].length * share;
    if (due < trisOf[k].length / 2) continue;
    due -= trisOf[k].length;
    const to = new Map();
    for (const i of whole[k]) {
      to.set(i, P.length);
      P.push(middle.P[i]);
      N.push(middle.N[i]);
      U.push(middle.U[i]);
    }
    for (const t of trisOf[k]) for (const c of [0, 1, 2]) index.push(to.get(middle.index[t + c]));
    parts.push([...to.values()]);
  }
}
for (const part of parts) {
  const mid = [0, 1, 2].map((k) => part.reduce((s, i) => s + P[i][k], 0) / part.length);
  for (const i of part) P[i] = P[i].map((v, k) => mid[k] + (v - mid[k]) * grow);
}
// Never under the ground: the lowest place stays where it was.
const floor = Math.min(...light.P.map((p) => p[1]));
for (const p of P) p[1] = Math.max(p[1], floor);

for (const set of ["files", "ktx2"]) {
  if (!list[model][set]) continue;
  const old = list[model][set][2];
  const level = await read(old);
  const accessor = (name, values, type) => level.prim.getAttribute(name).setType(type).setArray(new Float32Array(values.flat())).setNormalized(false);
  accessor("POSITION", P.map((p) => p.map((v, k) => (v - level.at[k]) / level.scale)), "VEC3");
  accessor("NORMAL", N, "VEC3");
  accessor("TEXCOORD_0", U, "VEC2");
  level.prim.getIndices().setArray(new Uint16Array(index));
  const material = level.prim.getMaterial();
  material.setBaseColorFactor([...material.getBaseColorFactor().slice(0, 3).map((v, k) => v * shade[k]), 1]);
  await level.doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const bytes = await io.writeBinary(level.doc);
  const name = `/models/${model}-lod2-${createHash("sha1").update(bytes).digest("hex").slice(0, 12)}.glb`;
  writeFileSync(new URL(`public${name}`, root), bytes);
  if (name !== old) unlinkSync(new URL(`public${old}`, root));
  list[model][set][2] = name;
  console.log(`${old} -> ${name}, ${bytes.length} bytes`);
}
list[model].tris[2] = index.length / 3;
writeFileSync(listFile, JSON.stringify(list, null, 1) + "\n");
console.log(`${model}: ${index.length / 3} triangles, ${parts.length} leaves grown ${grow} times`);
