// Brings the 3D models made for the map (by Meshy, cleaned up and reduced to
// three levels of detail in Blender) into the app, compressed for the
// browser: geometry with meshopt and textures as WebP, which every current
// browser reads and three.js loads directly. Each file is named by its
// content's hash (the service worker keeps such files), and
// src/data/models.json lists them.
//   node scripts/import-models.mjs <folder with <id>/lod0.glb… and manifest.json> [id …]
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const [source, ...only] = process.argv.slice(2);
if (!source) {
  console.error("Usage: node scripts/import-models.mjs <models folder> [id …]");
  process.exit(1);
}
const root = new URL("../", import.meta.url);
const out = new URL("public/models/", root);
const listFile = new URL("src/data/models.json", root);

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

const manifest = JSON.parse(readFileSync(`${source}/manifest.json`, "utf8"));
const entries = Array.isArray(manifest) ? manifest : Object.values(manifest);
const list = existsSync(listFile) ? JSON.parse(readFileSync(listFile, "utf8")) : {};
let before = 0;
let after = 0;
for (const m of entries) {
  if (only.length && !only.includes(m.id)) continue;
  const files = [];
  for (const level of [0, 1, 2]) {
    const input = `${source}/${m.id}/lod${level}.glb`;
    before += readFileSync(input).length;
    const doc = await io.read(input);
    await doc.transform(
      prune(),
      dedup(),
      textureCompress({ encoder: sharp, targetFormat: "webp", quality: 82 }),
      meshopt({ encoder: MeshoptEncoder, level: "medium" })
    );
    const bytes = await io.writeBinary(doc);
    after += bytes.length;
    const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 12);
    const name = `${m.id}-lod${level}-${hash}.glb`;
    writeFileSync(new URL(name, out), bytes);
    files.push(`/models/${name}`);
  }
  // Older versions of this model's files go.
  for (const f of readdirSync(out)) if (f.startsWith(`${m.id}-lod`) && !files.includes(`/models/${f}`)) unlinkSync(new URL(f, out));
  list[m.id] = { kind: m.kind, meters: m.meters, tris: m.tris, files, referenceFrom: m.referenceFrom, ...(m.note ? { note: m.note } : {}) };
  process.stdout.write(`${m.id} `);
}
writeFileSync(listFile, JSON.stringify(list, null, 1) + "\n");
console.log(`\n${(before / 1e6).toFixed(1)} MB → ${(after / 1e6).toFixed(1)} MB`);
