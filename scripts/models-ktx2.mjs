// Makes the KTX2 set (`ktx2` in src/data/models.json, the phones' budget:
// estudio/mapa/models.ts) of models that have only their WebP set in
// public/models (`files`, kept as it is): each level is read, its pictures
// encoded (scripts/models/ktx2.mjs) and written under its content hash; an
// older KTX2 set of the model goes. The work folder's PNGs are the better
// source (import-models.mjs writes both sets from them); this one starts
// from the WebP, a second lossy step.
//   node scripts/models-ktx2.mjs [--ktx <path>] [--dry] [--all] [id …]
// Without --all or ids, only models with no KTX2 set. --dry: sizes only.
import { createHash } from "node:crypto";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { ktxTool, ktxVersion, texturesToKtx2 } from "./models/ktx2.mjs";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const all = args.includes("--all");
const only = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--ktx");
const tool = ktxTool();
const version = ktxVersion(tool);
if (!version) {
  console.error(`No ktx tool at "${tool}": set KTX or pass --ktx <path> (KTX-Software 4.3+).`);
  process.exit(1);
}
const root = new URL("../", import.meta.url);
const listFile = new URL("src/data/models.json", root);
const list = JSON.parse(readFileSync(listFile, "utf8"));
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

let fileBefore = 0;
let fileAfter = 0;
const rows = [];
for (const [id, m] of Object.entries(list)) {
  if (only.length ? !only.includes(id) : !all && m.ktx2) continue;
  const files = [];
  for (let level = 0; level < m.files.length; level++) {
    const input = readFileSync(new URL(`public${m.files[level]}`, root));
    const doc = await io.readBinary(new Uint8Array(input));
    const { before, after } = await texturesToKtx2(doc, tool);
    const bytes = await io.writeBinary(doc);
    fileBefore += input.length;
    fileAfter += bytes.length;
    rows.push([`${id} lod${level}`, input.length, bytes.length, before, after]);
    const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 12);
    const name = `/models/${id}-lod${level}-${hash}.glb`;
    if (!dry) writeFileSync(new URL(`public${name}`, root), bytes);
    files.push(name);
  }
  if (!dry) {
    for (const old of m.ktx2 ?? []) if (!files.includes(old) && !m.files.includes(old)) unlinkSync(new URL(`public${old}`, root));
    // Right after `files`, as import-models.mjs writes it.
    list[id] = Object.fromEntries(Object.entries(m).flatMap(([k, v]) => (k === "ktx2" ? [] : k === "files" ? [[k, v], ["ktx2", files]] : [[k, v]])));
  }
  process.stdout.write(`${id} `);
}
if (!dry) writeFileSync(listFile, JSON.stringify(list, null, 1) + "\n");
console.log(`\nktx: ${version}`);
for (const [name, a, b, ta, tb] of rows) console.log(`${name}: ${(a / 1e3).toFixed(0)} kB → ${(b / 1e3).toFixed(0)} kB (pictures ${(ta / 1e3).toFixed(0)} → ${(tb / 1e3).toFixed(0)} kB)`);
console.log(`files ${(fileBefore / 1e6).toFixed(1)} MB → ${(fileAfter / 1e6).toFixed(1)} MB`);
