// Brings the 3D models made for the map (by Meshy, cleaned up and reduced to
// three levels of detail in Blender) into the app, compressed for the
// browser: geometry with meshopt and textures as WebP, which every current
// browser reads and three.js loads directly. Each file is named by its
// content's hash (the service worker keeps such files), and
// src/data/models.json lists them.
//
// A person baked with its animation (scripts/models/blender-anim.py) also has
// anim.bin and anim.json: its clips as bone matrices. Its levels keep the 4
// bones and weights of each vertex, numbered as in anim.json, but lose the
// skeleton itself: the map's shader moves the vertices (models.ts).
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
  const animPath = `${source}/${m.id}/anim.json`;
  const anim = existsSync(animPath) ? JSON.parse(readFileSync(animPath, "utf8")) : null;
  for (const level of [0, 1, 2]) {
    const input = `${source}/${m.id}/lod${level}.glb`;
    before += readFileSync(input).length;
    const doc = await io.read(input);
    if (anim) unskin(doc, anim.bones, m.id);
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
  let animEntry;
  if (anim) {
    const bytes = readFileSync(`${source}/${m.id}/anim.bin`);
    const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 12);
    const name = `${m.id}-anim-${hash}.bin`;
    writeFileSync(new URL(name, out), bytes);
    files.push(`/models/${name}`);
    after += bytes.length;
    animEntry = { file: `/models/${name}`, bones: anim.bones.length, fps: anim.fps, clips: anim.clips };
  }
  // Older versions of this model's files go.
  for (const f of readdirSync(out))
    if ((f.startsWith(`${m.id}-lod`) || f.startsWith(`${m.id}-anim-`)) && !files.includes(`/models/${f}`)) unlinkSync(new URL(f, out));
  list[m.id] = {
    kind: m.kind,
    meters: m.meters,
    tris: m.tris,
    files: animEntry ? files.slice(0, 3) : files,
    ...(animEntry ? { anim: animEntry } : {}),
    referenceFrom: m.referenceFrom,
    ...(m.note ? { note: m.note } : {}),
  };
  process.stdout.write(`${m.id} `);
}
writeFileSync(listFile, JSON.stringify(list, null, 1) + "\n");
console.log(`\n${(before / 1e6).toFixed(1)} MB → ${(after / 1e6).toFixed(1)} MB`);

/**
 * Renumbers each vertex's bones (JOINTS_0) to the order of the baked
 * matrices, then drops the skin: the browser then loads a plain mesh that
 * still carries the bones and weights, and its quantization stays on the
 * node, where models.ts reads it (a skinned mesh would hide it in the
 * skeleton's bind matrices).
 */
function unskin(doc, bones, id) {
  for (const node of doc.getRoot().listNodes()) {
    const skin = node.getSkin();
    if (!skin) continue;
    const order = skin.listJoints().map((j) => {
      const k = bones.indexOf(j.getName());
      if (k < 0) throw new Error(`${id}: bone ${j.getName()} is not in anim.json`);
      return k;
    });
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const joints = prim.getAttribute("JOINTS_0");
      if (!joints) continue;
      const a = joints.getArray().slice();
      for (let i = 0; i < a.length; i++) a[i] = order[a[i]];
      joints.setArray(a);
    }
    node.setSkin(null);
    skin.dispose();
  }
}
