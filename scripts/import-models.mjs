// Brings the 3D models made for the map (by Meshy, cleaned up and reduced to
// three levels of detail in Blender) into the app, compressed for the
// browser: geometry with meshopt, and each level written twice, its pictures
// as WebP (`files` in src/data/models.json: the Mac and the iPads load these,
// the pictures as they were made and the smaller download) and as KTX2
// (`ktx2`: scripts/models/ktx2.mjs, Basis ETC1S kept compressed on the GPU,
// for the phones' memory budget; the map's loader is gltf.ts). Both are made
// from the work folder's PNGs, one lossy step each. KTX2 needs
// KTX-Software's `ktx` (KTX=<path> or --ktx <path>; the owner's is at
// ~/tools/ktx/bin/ktx); `--webp` writes the WebP set only (the phones then
// load it too). Each file is named by its content's hash (the service worker
// keeps such files).
//
// A person baked with its animation (scripts/models/blender-anim.py) also has
// anim.bin and anim.json: its clips as bone matrices. Its levels keep the 4
// bones and weights of each vertex, numbered as in anim.json, but lose the
// skeleton itself: the map's shader moves the vertices (models.ts).
// A person of the Mixamo family (scripts/import-mixamo.mjs) has no anim.bin:
// its anim.json names the shared motions file, and each level keeps its
// skeleton's rest pose in the scene's extras (`mixamoRig`) for the browser's
// retarget (mixamo.ts).
//   node scripts/import-models.mjs <folder with <id>/lod0.glb… and manifest.json> [--ktx <path>] [--webp] [id …]
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { ktxTool, ktxVersion, texturesToKtx2 } from "./models/ktx2.mjs";
import { mendPerson } from "./models/mend-weights.mjs";
import { rigOf } from "./models/mixamo-rig.mjs";

const argv = process.argv.slice(2);
const webp = argv.includes("--webp");
const [source, ...only] = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--ktx");
const ktx = webp ? null : ktxTool();
if (ktx && !ktxVersion(ktx)) {
  console.error(`No ktx tool at "${ktx}": set KTX or pass --ktx <path> (KTX-Software 4.3+), or --webp.`);
  process.exit(1);
}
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
  const animPath = `${source}/${m.id}/anim.json`;
  const anim = existsSync(animPath) ? JSON.parse(readFileSync(animPath, "utf8")) : null;
  const sets = { webp: [], ktx2: [] };
  // A Mixamo person's lighter levels take their weights from the full one.
  const full = { webp: null, ktx2: null };
  for (const level of [0, 1, 2]) {
    const input = `${source}/${m.id}/lod${level}.glb`;
    before += readFileSync(input).length;
    for (const format of ktx ? ["webp", "ktx2"] : ["webp"]) {
      const bytes = await mended(m.id, level, await importLevel(m, level, input, anim, format === "ktx2" ? ktx : null), anim, full, format);
      after += bytes.length;
      const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 12);
      const name = `${m.id}-lod${level}-${hash}.glb`;
      writeFileSync(new URL(name, out), bytes);
      sets[format].push(`/models/${name}`);
    }
  }
  const files = [...sets.webp, ...sets.ktx2];
  let animEntry;
  if (anim?.family === "mixamo") {
    // The Mixamo family: the motions are one shared file
    // (scripts/import-mixamo.mjs), retargeted in the browser to the
    // skeleton each level carries in its extras.
    animEntry = { family: "mixamo", file: anim.file, bones: anim.bones.length, fps: anim.fps, clips: anim.clips };
  } else if (anim) {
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
    files: sets.webp,
    ...(sets.ktx2.length ? { ktx2: sets.ktx2 } : {}),
    ...(animEntry ? { anim: animEntry } : {}),
    referenceFrom: m.referenceFrom,
    ...(m.note ? { note: m.note } : {}),
  };
  process.stdout.write(`${m.id} `);
}
writeFileSync(listFile, JSON.stringify(list, null, 1) + "\n");
// Their cards were baked from the old files: the map bakes them in the
// browser until scripts/bake-cards.mjs is run again.
const cardsFile = new URL("src/data/cards.json", root);
if (existsSync(cardsFile)) {
  const cards = JSON.parse(readFileSync(cardsFile, "utf8"));
  const stale = entries.filter((m) => (!only.length || only.includes(m.id)) && cards[m.id]).map((m) => m.id);
  for (const id of stale) delete cards[id];
  writeFileSync(cardsFile, JSON.stringify(cards, null, 1) + "\n");
  if (stale.length) console.log(`Cards to bake again (node scripts/bake-cards.mjs --url …): ${stale.join(" ")}`);
}
console.log(`\n${(before / 1e6).toFixed(1)} MB → ${(after / 1e6).toFixed(1)} MB`);

/** A level with the seams of its weights closed (mend-weights.mjs), if it is of the Mixamo family. */
async function mended(id, level, bytes, anim, full, format) {
  if (anim?.family !== "mixamo") return bytes;
  const doc = await io.readBinary(new Uint8Array(bytes));
  if (!level) full[format] = bytes;
  // (The full one is mended again each time, from the same weights: a second.)
  mendPerson(id, level ? [await io.readBinary(new Uint8Array(full[format])), doc] : [doc]);
  return io.writeBinary(doc);
}

/**
 * One level of a model, as a GLB: its pictures as WebP, or as KTX2 when
 * `ktxTool` is given (every picture encoded from the PNGs).
 */
async function importLevel(m, level, input, anim, ktxTool) {
  const doc = await io.read(input);
  if (anim?.family === "mixamo") {
    // The skeleton in the order of the bones the vertices will be numbered by.
    const rig = rigOf(doc, m.id);
    const at = anim.bones.map((b) => rig.names.indexOf(b));
    if (at.some((i) => i < 0)) throw new Error(`${m.id}: anim.json names a bone the skin lacks`);
    const mixamoRig = { names: anim.bones, parents: at.map((i) => (rig.parents[i] < 0 ? -1 : at.indexOf(rig.parents[i]))), rest: at.map((i) => rig.rest[i]) };
    doc.getRoot().listScenes()[0].setExtras({ mixamoRig });
  }
  if (anim) unskin(doc, anim.bones, m.id);
  const pbr = await addPbrMaps(doc, `${source}/${m.id}/lod${level}`, m.metal === true, !!ktxTool);
  if (pbr && level > 0) addTangents(doc);
  // A model with Meshy's own PBR keeps its maps, and gets our occlusion.
  if (!pbr) await addOcclusion(doc, `${source}/${m.id}/lod${level}_orm.png`, !!ktxTool);
  // The baked occlusion, contact, cavity and worn edges in the colour
  // itself, on every level (lod2 too, so nothing pops between them).
  await bakeIntoAlbedo(doc, `${source}/${m.id}/lod0_bake.png`);
  // A level without maps (lod2) takes the mean roughness of the one before,
  // so the switch between them doesn't show.
  const prevOrm = `${source}/${m.id}/lod${level - 1}_orm.png`;
  if (!pbr && level > 0 && existsSync(prevOrm)) {
    const { channels } = await sharp(prevOrm).stats();
    for (const mat of doc.getRoot().listMaterials()) if (!mat.getMetallicRoughnessTexture()) mat.setRoughnessFactor(+(channels[1].mean / 255).toFixed(3));
  }
  await doc.transform(
    prune(),
    dedup(),
    // The baked maps come already encoded (addPbrMaps); only the colour is compressed here.
    ...(ktxTool ? [] : [textureCompress({ encoder: sharp, targetFormat: "webp", quality: 82, slots: pbr ? /^baseColorTexture$/ : null })]),
    meshopt({ encoder: MeshoptEncoder, level: "medium" })
  );
  // Every picture as KTX2, from the PNGs (one lossy step, not WebP's and then Basis's).
  if (ktxTool) await texturesToKtx2(doc, ktxTool);
  return io.writeBinary(doc);
}

/**
 * The PBR maps baked for a level (scripts/models/blender-pbr.py), if any:
 * `<base>_normal.png` as the normal map and `<base>_orm.png` (occlusion,
 * roughness, metal) as both the occlusion and the metal-roughness map, on
 * every material of the level. Encoded here as WebP: the normals at their
 * size, the ORM at half (occlusion and roughness change slowly). Returns
 * whether it added them.
 */
async function addPbrMaps(doc, base, metal, png = false) {
  const normalPath = `${base}_normal.png`;
  const ormPath = `${base}_orm.png`;
  if (!existsSync(normalPath) || !existsSync(ormPath)) return false;
  // Meshy's own PBR (meshy-7 with enable_pbr: its normal and metal-roughness
  // pictures) is better than ours: keep it.
  if (doc.getRoot().listMaterials().some((mat) => mat.getNormalTexture())) return false;
  // PNG when the pictures go on to KTX2 (texturesToKtx2), else WebP.
  const enc = (img) => (png ? img.png() : img.webp({ quality: 85 }));
  const type = png ? "png" : "webp";
  const normalBytes = await enc(sharp(normalPath)).toBuffer();
  const { width } = await sharp(ormPath).metadata();
  const ormBytes = await enc(sharp(ormPath).resize(Math.max(64, width >> 1))).toBuffer();
  if (!png) doc.createExtension(EXTTextureWebP).setRequired(true);
  const normal = doc.createTexture("normal").setImage(normalBytes).setMimeType(`image/${type}`).setURI(`normal.${type}`);
  const orm = doc.createTexture("orm").setImage(ormBytes).setMimeType(`image/${type}`).setURI(`orm.${type}`);
  for (const mat of doc.getRoot().listMaterials()) {
    mat.setNormalTexture(normal).setNormalScale(1);
    mat.setOcclusionTexture(orm).setOcclusionStrength(1);
    mat.setMetallicRoughnessTexture(orm).setRoughnessFactor(1).setMetallicFactor(metal ? 1 : 0);
  }
  return true;
}

/**
 * The bake's factors (scripts/models/blender-pbr.py lod0_bake.png: R the
 * albedo's factor, linear; G the lightening of worn edges, ×0.25) applied to
 * the colour picture of every material, at its own size. The colour is
 * sRGB, so a linear factor f is f^(1/2.2) on it. The work folder's GLBs are
 * left as they are: importing again doesn't darken twice.
 */
async function bakeIntoAlbedo(doc, bakePath) {
  if (!existsSync(bakePath)) return false;
  const done = new Set();
  for (const mat of doc.getRoot().listMaterials()) {
    const tex = mat.getBaseColorTexture();
    if (!tex || done.has(tex)) continue;
    done.add(tex);
    const img = sharp(tex.getImage());
    const { width, height } = await img.metadata();
    const { data: px, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { data: k } = await sharp(bakePath).resize(width, height, { kernel: "linear" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const out = Buffer.alloc(width * height * 3);
    for (let i = 0, j = 0; i < width * height; i++, j += 3) {
      const f = Math.pow(k[j] / 255, 1 / 2.2) * (1 + (k[j + 1] / 255) * 0.25);
      for (let c = 0; c < 3; c++) out[j + c] = Math.min(255, Math.round(px[i * info.channels + c] * f));
    }
    const bytes = await sharp(out, { raw: { width, height, channels: 3 } }).png().toBuffer();
    tex.setImage(bytes).setMimeType("image/png");
  }
  return true;
}

/**
 * Our baked occlusion (R of `<base>_orm.png`) for a model that keeps Meshy's
 * own normal and metal-roughness maps: its own small texture, at half size.
 */
async function addOcclusion(doc, ormPath, png = false) {
  if (!existsSync(ormPath)) return false;
  const { width } = await sharp(ormPath).metadata();
  const grey = sharp(ormPath).resize(Math.max(64, width >> 1)).extractChannel(0).toColourspace("b-w");
  const bytes = await (png ? grey.png() : grey.webp({ quality: 85 })).toBuffer();
  if (!png) doc.createExtension(EXTTextureWebP).setRequired(true);
  const type = png ? "png" : "webp";
  const occlusion = doc.createTexture("occlusion").setImage(bytes).setMimeType(`image/${type}`).setURI(`occlusion.${type}`);
  for (const mat of doc.getRoot().listMaterials()) if (!mat.getOcclusionTexture()) mat.setOcclusionTexture(occlusion).setOcclusionStrength(1);
  return true;
}

/**
 * Per-vertex tangents (TANGENT, xyz and handedness w) for a level whose
 * normal map was baked from another mesh: the bake is in Blender's tangent
 * frame, smooth across each vertex's faces, and the browser's own frame
 * (from screen derivatives, per triangle) would show every triangle's edge.
 * Lengyel's method, close to Blender's MikkTSpace: the faces' dP/du and
 * dP/dv summed per vertex, made orthogonal to its normal. Blender's v runs
 * up the picture, glTF's down, so the bitangent is −dP/dv here.
 */
function addTangents(doc) {
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      const nor = prim.getAttribute("NORMAL");
      const uv = prim.getAttribute("TEXCOORD_0");
      const idx = prim.getIndices();
      if (!pos || !nor || !uv || prim.getAttribute("TANGENT")) continue;
      const n = pos.getCount();
      const t = new Float64Array(n * 3);
      const b = new Float64Array(n * 3);
      const P = [[], [], []].map(() => [0, 0, 0]);
      const U = [[], [], []].map(() => [0, 0]);
      const count = idx ? idx.getCount() : n;
      for (let f = 0; f < count; f += 3) {
        const v = [0, 1, 2].map((k) => (idx ? idx.getScalar(f + k) : f + k));
        v.forEach((vi, k) => {
          pos.getElement(vi, P[k]);
          uv.getElement(vi, U[k]);
        });
        const e1 = [0, 1, 2].map((c) => P[1][c] - P[0][c]);
        const e2 = [0, 1, 2].map((c) => P[2][c] - P[0][c]);
        const du1 = U[1][0] - U[0][0];
        const dv1 = U[1][1] - U[0][1];
        const du2 = U[2][0] - U[0][0];
        const dv2 = U[2][1] - U[0][1];
        const det = du1 * dv2 - du2 * dv1;
        if (Math.abs(det) < 1e-12) continue;
        const r = 1 / det;
        for (const vi of v)
          for (let c = 0; c < 3; c++) {
            t[vi * 3 + c] += (e1[c] * dv2 - e2[c] * dv1) * r;
            b[vi * 3 + c] += (e2[c] * du1 - e1[c] * du2) * r;
          }
      }
      const out = new Float32Array(n * 4);
      const N = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        nor.getElement(i, N);
        let [tx, ty, tz] = [t[i * 3], t[i * 3 + 1], t[i * 3 + 2]];
        const d = tx * N[0] + ty * N[1] + tz * N[2];
        tx -= N[0] * d;
        ty -= N[1] * d;
        tz -= N[2] * d;
        let l = Math.hypot(tx, ty, tz);
        if (l < 1e-9) {
          // No UV gradient here: any direction across the normal.
          [tx, ty, tz] = Math.abs(N[0]) < 0.9 ? [0, -N[2], N[1]] : [N[2], 0, -N[0]];
          l = Math.hypot(tx, ty, tz) || 1;
        }
        tx /= l;
        ty /= l;
        tz /= l;
        // Handedness: does cross(N, T) point along −dP/dv (up the picture)?
        const cx = N[1] * tz - N[2] * ty;
        const cy = N[2] * tx - N[0] * tz;
        const cz = N[0] * ty - N[1] * tx;
        const w = cx * -b[i * 3] + cy * -b[i * 3 + 1] + cz * -b[i * 3 + 2] < 0 ? -1 : 1;
        out.set([tx, ty, tz, w], i * 4);
      }
      prim.setAttribute("TANGENT", doc.createAccessor().setType("VEC4").setArray(out).setBuffer(pos.getBuffer()));
    }
}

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
