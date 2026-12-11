// Summarise GLB files: extensions, image mime types and bytes, geometry bytes, accessors' types.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
const dir = process.argv[2];
const files = readdirSync(dir).filter((f) => f.endsWith(".glb"));
const tot = { files: 0, bytes: 0, img: 0, geo: 0, ext: {}, mime: {}, imgDims: {}, compType: {}, idx: {}, maxDim: {} };
const pngDims = (b) => (b[0] === 0x89 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null);
const webpDims = (b) => {
  if (b.toString("ascii", 0, 4) !== "RIFF") return null;
  const k = b.toString("ascii", 12, 16);
  if (k === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (k === "VP8L") { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  if (k === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  return null;
};
const jpgDims = (b) => {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
};
for (const f of files) {
  const b = readFileSync(join(dir, f));
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.toString("utf8", 20, 20 + jsonLen));
  const binStart = 20 + jsonLen + 8;
  tot.files++;
  tot.bytes += b.length;
  for (const e of json.extensionsUsed ?? []) tot.ext[e] = (tot.ext[e] ?? 0) + 1;
  const imgViews = new Set();
  for (const im of json.images ?? []) {
    const bv = json.bufferViews[im.bufferView];
    imgViews.add(im.bufferView);
    tot.img += bv.byteLength;
    tot.mime[im.mimeType] = (tot.mime[im.mimeType] ?? 0) + bv.byteLength;
    const data = b.subarray(binStart + (bv.byteOffset ?? 0), binStart + (bv.byteOffset ?? 0) + bv.byteLength);
    const d = pngDims(data) ?? webpDims(data) ?? jpgDims(data);
    const key = d ? `${d[0]}x${d[1]}` : "?";
    tot.imgDims[key] = (tot.imgDims[key] ?? 0) + 1;
  }
  for (const [i, bv] of (json.bufferViews ?? []).entries()) if (!imgViews.has(i)) tot.geo += bv.byteLength;
  for (const a of json.accessors ?? []) {
    const k = `${a.type}:${a.componentType}${a.normalized ? "n" : ""}`;
    tot.compType[k] = (tot.compType[k] ?? 0) + a.count;
  }
}
console.log(JSON.stringify({ ...tot, bytesMB: (tot.bytes / 1e6).toFixed(1), imgMB: (tot.img / 1e6).toFixed(1), geoMB: (tot.geo / 1e6).toFixed(1) }, null, 1));
