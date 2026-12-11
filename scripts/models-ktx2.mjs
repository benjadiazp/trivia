// Turns the models already in public/models (src/data/models.json) from
// WebP pictures to KTX2 (scripts/models/ktx2.mjs), in place: each level is
// read, its pictures encoded, and written again under a new content hash;
// models.json follows and the old files go. Their sources (the work folder's
// PNGs) are no longer at hand, so the WebP is the source: UASTC keeps it
// nearly as it is. New imports (import-models.mjs) encode from the PNGs.
//   node scripts/models-ktx2.mjs [--ktx <path>] [--dry] [id …]
// --dry: sizes only, nothing written.
import { createHash } from "node:crypto";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { ktxTool, ktxVersion, texturesToKtx2 } from "./models/ktx2.mjs";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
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
  if (only.length && !only.includes(id)) continue;
  const files = [...m.files];
  let changed = false;
  for (let level = 0; level < files.length; level++) {
    const path = new URL(`public${files[level]}`, root);
    const input = readFileSync(path);
    const doc = await io.readBinary(new Uint8Array(input));
    const { before, after } = await texturesToKtx2(doc, tool);
    if (!after) continue;
    const bytes = await io.writeBinary(doc);
    fileBefore += input.length;
    fileAfter += bytes.length;
    rows.push([`${id} lod${level}`, input.length, bytes.length, before, after]);
    if (dry) continue;
    const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 12);
    const name = `/models/${id}-lod${level}-${hash}.glb`;
    writeFileSync(new URL(`public${name}`, root), bytes);
    if (name !== files[level]) unlinkSync(path);
    files[level] = name;
    changed = true;
  }
  if (changed) list[id].files = files;
  process.stdout.write(`${id} `);
}
if (!dry) writeFileSync(listFile, JSON.stringify(list, null, 1) + "\n");
console.log(`\nktx: ${version}`);
for (const [name, a, b, ta, tb] of rows) console.log(`${name}: ${(a / 1e3).toFixed(0)} kB → ${(b / 1e3).toFixed(0)} kB (pictures ${(ta / 1e3).toFixed(0)} → ${(tb / 1e3).toFixed(0)} kB)`);
console.log(`files ${(fileBefore / 1e6).toFixed(1)} MB → ${(fileAfter / 1e6).toFixed(1)} MB`);
