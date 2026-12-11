// The models' pictures as KTX2 (Basis Universal), the way games ship them,
// for the phones' memory budget (the Mac and the iPads load the WebP set:
// estudio/mapa/models.ts): the GPU keeps them compressed (ASTC or ETC2 on the iPads and iPhones, BC7
// on the Mac: a quarter of RGBA8 or less) and the browser transcodes them in
// a worker instead of decoding WebP on the main thread.
//
// Which codec, measured on the models (plans/performance-assessment.md, #11):
// UASTC keeps the picture (47 dB against the source) but downloads 5-7× the
// WebP even with Zstandard; its RDO shrinks that only by trading away more
// quality than ETC1S does. So every picture is ETC1S at its best quality
// (37 dB for colour, 36 dB for normals against the WebP they came from; the
// files ~1.4× the WebP's). KTX2_NORMALS=uastc makes the normal maps UASTC
// with light RDO instead (41 dB, if ETC1S's blocks show in the light), at
// 2.3× the WebP's size.
//
// It needs KTX-Software's `ktx` tool (v4.3 or later): the `KTX` environment
// variable or `--ktx <path>` names it, else `ktx` on the PATH (the owner's is
// at ~/tools/ktx/bin/ktx).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KHRTextureBasisu } from "@gltf-transform/extensions";
import sharp from "sharp";

/** The `ktx` tool to use: `--ktx <path>` in argv, else $KTX, else `ktx`. */
export function ktxTool(argv = process.argv) {
  const i = argv.indexOf("--ktx");
  return i >= 0 ? argv[i + 1] : process.env.KTX || "ktx";
}

/** Whether the tool runs (its version), or null. */
export function ktxVersion(tool) {
  try {
    return execFileSync(tool, ["--version"], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

// Slots whose pictures are colour (sRGB); the rest are data (linear).
const COLOUR = new Set(["baseColorTexture", "emissiveTexture", "sheenColorTexture", "specularColorTexture"]);

/** Every texture of a document and whether a material uses it as colour. */
function textureSlots(doc) {
  const colour = new Map();
  for (const mat of doc.getRoot().listMaterials())
    for (const [slot, tex] of [
      ["baseColorTexture", mat.getBaseColorTexture()],
      ["emissiveTexture", mat.getEmissiveTexture()],
      ["normalTexture", mat.getNormalTexture()],
      ["occlusionTexture", mat.getOcclusionTexture()],
      ["metallicRoughnessTexture", mat.getMetallicRoughnessTexture()],
    ])
      if (tex) colour.set(tex, (colour.get(tex) ?? false) || COLOUR.has(slot));
  return colour;
}

/**
 * Turns every picture of `doc` into KTX2 (UASTC, mipmaps, Zstandard 18):
 * colour as sRGB, normals and ORM as linear data. Returns the bytes before
 * and after.
 */
export async function texturesToKtx2(doc, tool) {
  const slots = textureSlots(doc);
  const normals = new Set(doc.getRoot().listMaterials().map((m) => m.getNormalTexture()).filter(Boolean));
  const dir = mkdtempSync(join(tmpdir(), "ktx2-"));
  let before = 0;
  let after = 0;
  try {
    let n = 0;
    for (const tex of doc.getRoot().listTextures()) {
      if (tex.getMimeType() === "image/ktx2") continue;
      const image = tex.getImage();
      if (!image) continue;
      before += image.byteLength;
      const srgb = slots.get(tex) ?? true;
      const img = sharp(image);
      const { hasAlpha } = await img.metadata();
      // A cut-out (leaves, a fringe) keeps its alpha; the rest is RGB.
      let alpha = false;
      if (hasAlpha) {
        const { channels } = await sharp(image).stats();
        alpha = channels[3] && channels[3].min < 255;
      }
      const png = join(dir, `t${n}.png`);
      const out = join(dir, `t${n++}.ktx2`);
      await (alpha ? sharp(image).ensureAlpha() : sharp(image).removeAlpha().toColourspace("srgb")).png().toFile(png);
      const format = `R8G8B8${alpha ? "A8" : ""}_${srgb ? "SRGB" : "UNORM"}`;
      const normal = normals.has(tex);
      const codec =
        normal && process.env.KTX2_NORMALS === "uastc"
          ? ["--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", "2", "--zstd", "18"]
          : ["--encode", "basis-lz", "--qlevel", "255", "--clevel", "2"];
      execFileSync(tool, ["create", "--format", format, "--assign-tf", srgb ? "srgb" : "linear", ...codec, "--generate-mipmap", png, out], { stdio: "pipe" });
      const bytes = readFileSync(out);
      after += bytes.length;
      tex.setImage(new Uint8Array(bytes)).setMimeType("image/ktx2");
      const uri = tex.getURI();
      if (uri) tex.setURI(uri.replace(/\.[a-z0-9]+$/i, ".ktx2"));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (after) doc.createExtension(KHRTextureBasisu).setRequired(true);
  // WebP is gone from the file: its extension too.
  for (const ext of doc.getRoot().listExtensionsUsed()) if (ext.extensionName === "EXT_texture_webp" && !doc.getRoot().listTextures().some((t) => t.getMimeType() === "image/webp")) ext.dispose();
  return { before, after };
}
