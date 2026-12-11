// The models' cards (impostors.ts: 8 views around × 3 heights of a model,
// drawn for copies far away) baked once, here, instead of in every visitor's
// browser: the map loaded each kind's lightest level and drew 24 views of it
// at load (350-420 ms blocks), and kept the atlases as RGBA8 (160 MB at
// Jerusalén). Now each card is a KTX2 file (Basis ETC1S with its mipmaps:
// a phone takes the level below, half the tile) in public/models, listed in
// src/data/cards.json with its size and middle; the map copies it into a
// layer of a compressed array (webgpu/models.ts) and bakes in the browser
// only what has no file (a model imported since: import-models.mjs drops
// its entry).
//
// The cards are baked by the map itself, in the bench's headless Chrome on
// WebGPU (the same code, lights and materials as at run time), read back and
// encoded with KTX-Software's `ktx` (KTX=<path> or --ktx <path>). Under the
// bench lock (one Chrome at a time on this machine).
//   node scripts/bake-cards.mjs --url http://localhost:3071 [--ktx <path>] [--all] [id …]
// Without --all, only kinds whose lightest level changed since (or new).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { launchChrome, openPage, waitForMap } from "./bench-map/chrome.mjs";
import { guard } from "./bench-map/guard.mjs";
import { ktxTool, ktxVersion } from "./models/ktx2.mjs";

const args = process.argv.slice(2);
const opt = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : f;
};
const URL_ = opt("url", "http://localhost:3071");
const all = args.includes("--all");
const only = args.filter((a, i) => !a.startsWith("--") && !["--url", "--ktx"].includes(args[i - 1]));
const tool = ktxTool();
if (!ktxVersion(tool)) {
  console.error(`No ktx tool at "${tool}": set KTX or pass --ktx <path> (KTX-Software 4.3+).`);
  process.exit(1);
}
await guard(args);

const root = new URL("../", import.meta.url);
const listFile = new URL("src/data/cards.json", root);
const cards = existsSync(listFile) ? JSON.parse(readFileSync(listFile, "utf8")) : {};
const models = JSON.parse(readFileSync(new URL("src/data/models.json", root), "utf8"));
// What a card was baked from: the lightest level's file, or "code" for those made in code (buildings.ts).
const sourceOf = (id) => models[id]?.files?.[2] ?? "code";

const dir = mkdtempSync(join(tmpdir(), "cards-"));
const c = await launchChrome({ port: 9333 + Math.floor(Math.random() * 500), width: 800, height: 600 });
const page = await openPage(c, 800, 600);
let baked = 0;
try {
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?webgpu&medir` });
  await waitForMap(page);
  const kinds = await page.eval(`mapa.scene.debug().models.cardKinds()`);
  for (const id of kinds) {
    if (only.length && !only.includes(id)) continue;
    if (!all && !only.length && cards[id]?.from === sourceOf(id) && existsSync(new URL(`public${cards[id].file}`, root))) continue;
    // The first card baked right after the map loads can come out empty
    // (market-stall-0 three times running, 1 kB; the same kind baked fine a
    // few seconds later): baked again until something is drawn on it.
    let r = null;
    let raw = null;
    for (let tries = 0; tries < 4; tries++) {
      if (tries) await new Promise((done) => setTimeout(done, 2000));
      r = await page.eval(`mapa.scene.debug().models.bakeCard(${JSON.stringify(id)})`);
      if (!r) break;
      // Rows as the target holds them (top first on WebGPU); the KTX2 is
      // sampled unflipped, so it is written bottom row first.
      raw = Buffer.from(r.rgba, "base64");
      let drawn = false;
      for (let i = 3; i < raw.length && !drawn; i += 4) drawn = raw[i] > 0;
      if (drawn) break;
      console.warn(`\n${id}: an empty card, baking it again`);
    }
    if (!r) continue;
    // The target holds linear colour (three draws into targets in its
    // linear working space); the file is sRGB, as its format says, so the
    // darks keep their steps: each colour channel encoded with sRGB's curve.
    for (let i = 0; i < raw.length; i += 4)
      for (let c = 0; c < 3; c++) {
        const v = raw[i + c] / 255;
        raw[i + c] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
      }
    const png = join(dir, `${id}.png`);
    const ktx2 = join(dir, `${id}.ktx2`);
    await sharp(raw, { raw: { width: r.width, height: r.height, channels: 4 } }).flip().png().toFile(png);
    execFileSync(tool, ["create", "--format", "R8G8B8A8_SRGB", "--assign-tf", "srgb", "--encode", "basis-lz", "--qlevel", "255", "--clevel", "2", "--generate-mipmap", png, ktx2], { stdio: "pipe" });
    const bytes = readFileSync(ktx2);
    const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 12);
    const file = `/models/${id}-card-${hash}.ktx2`;
    writeFileSync(new URL(`public${file}`, root), bytes);
    // The older card of this kind goes.
    for (const f of readdirSync(new URL("public/models/", root))) if (f.startsWith(`${id}-card-`) && `/models/${f}` !== file) unlinkSync(new URL(`public/models/${f}`, root));
    cards[id] = { file, tile: r.tile, size: +r.size.toFixed(5), middle: +r.middle.toFixed(5), from: sourceOf(id) };
    baked++;
    process.stdout.write(`${id} (${(bytes.length / 1e3).toFixed(0)} kB) `);
  }
} finally {
  page.close();
  await c.stop();
  rmSync(dir, { recursive: true, force: true });
}
writeFileSync(listFile, JSON.stringify(Object.fromEntries(Object.entries(cards).sort(([a], [b]) => a.localeCompare(b))), null, 1) + "\n");
console.log(`\n${baked} cards baked; src/data/cards.json lists ${Object.keys(cards).length}`);
