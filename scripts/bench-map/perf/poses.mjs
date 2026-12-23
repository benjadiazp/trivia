#!/usr/bin/env node
// Same-pose screenshots of the Bible map, to compare two builds by eye (the
// benchmarks' headless Chrome, under their lock: guard.mjs). Each pose flies
// to a place in a year, then sets the camera by hand at a fixed offset from
// the target, waits for the map to settle and takes a picture.
//
// node scripts/bench-map/perf/poses.mjs --url http://localhost:3083 --out /tmp/look-new [--phone]
//   [--poses 1km,20km,200km,calle] [--eval "js expression"]   (--eval: printed as JSON after the first pose)
import { mkdirSync, writeFileSync } from "node:fs";
import { launchChrome, openPage, waitForMap, sleep, deviceFrom } from "../chrome.mjs";
import { guard } from "../guard.mjs";
import { TMP } from "../machine.mjs";

await guard(process.argv.slice(2));
const args = process.argv.slice(2);
const opt = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : f;
};
const URL_ = opt("url", "http://localhost:3083");
const OUT = opt("out", `${TMP}/look`);
const RENDERER = opt("renderer", "webgpu");
const PARAMS = opt("params", "");
const EVAL = opt("eval", null);
const DEV = deviceFrom(args);

// place, year, flight distance; then the camera at (dx, dy, dz) × distance from the target.
const POSES = {
  "1km": ["jerusalen", 30, 0.1, [0.55, 0.6, 0.55]],
  calle: ["jerusalen", 30, 0.01, [0.6, 0.25, 0.6]],
  "20km": ["jerusalen", 30, 2, [0.5, 0.75, 0.45]],
  "200km": ["jerusalen", 30, 20, [0.2, 0.95, 0.25]],
  mar: ["jerusalen", 30, 60, [0, 1, 0.3]],
  "50km": ["jerusalen", 30, 5, [0.4, 0.8, 0.45]],
  // Outside the detailed region: the whole map's coarser road mask.
  mesopotamia: ["babilonia", -539, 20, [0.2, 0.95, 0.25]],
  cesarea: ["cesarea", 30, 0.4, [0.5, 0.5, 0.6]],
};
const poses = opt("poses", "1km,calle,20km,200km").split(",");
mkdirSync(OUT, { recursive: true });

const c = await launchChrome({ port: 9333 + Math.floor(Math.random() * 500), width: DEV.width, height: DEV.height });
const page = await openPage(c, DEV.width, DEV.height, DEV);
// Errors, and every shader's count of textures (window.__textures(): the
// most per shader first, e.g. the ground's).
await page.send("Page.addScriptToEvaluateOnNewDocument", {
  source: `
  window.__errors = [];
  addEventListener("error", (e) => window.__errors.push(String(e.message)));
  const ce = console.error;
  console.error = function (...a) { window.__errors.push(a.map(String).join(" ").slice(0, 300)); return ce.apply(this, a); };
  window.__codes = [];
  if (window.GPUDevice) {
    const P = GPUDevice.prototype;
    const cs = P.createShaderModule;
    P.createShaderModule = function (d) { window.__codes.push(d.code || ""); return cs.call(this, d); };
  }
  window.__textures = () => window.__codes.map((code) => ({ textures: (code.match(/: texture_(2d|depth|cube|3d)[^;]*;/g) || []).length, length: code.length, label: (code.match(/fn main|@fragment|@vertex|@compute/g) || []).join(" ") }))
    .sort((a, b) => b.textures - a.textures).slice(0, 6);
`,
});
// --reload: the poses again in a reloaded page (same profile: what a second
// visit keeps, e.g. tileCache.ts); --eval-each: --eval after every pose.
const PASSES = args.includes("--reload") ? 2 : 1;
const EACH = args.includes("--eval-each");
try {
 for (let pass = 0; pass < PASSES; pass++) {
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?${RENDERER}${DEV.query}&medir${PARAMS}` });
  await waitForMap(page);
  // The map keeps the owner's nothing: localStorage writes go nowhere here.
  await page.eval(`localStorage.setItem = () => {}; true`);
  let evaluated = false;
  for (const name of poses) {
    const [place, year, distance, [dx, dy, dz]] = POSES[name];
    await page.eval(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      mapa.setYear(${year}); await sleep(2500);
      mapa.scene.flyTo(["${place}"], { distance: ${distance} }); await sleep(3000);
      const { camera, controls } = mapa.scene.debug();
      // The flight over (the camera still for a second), or 20 s.
      const at = camera.position.clone();
      for (let i = 0, still = 0; i < 80 && still < 4; i++) {
        await sleep(250);
        still = camera.position.distanceTo(at) < 1e-7 ? still + 1 : 0;
        at.copy(camera.position);
      }
      const t = controls.target;
      const len = Math.hypot(${dx}, ${dy}, ${dz});
      camera.position.set(t.x + ${dx} / len * ${distance}, t.y + ${dy} / len * ${distance}, t.z + ${dz} / len * ${distance});
      controls.update();
      await sleep(1500);
      return true;
    })()`);
    const settle = await page.eval(`window.__settle()`);
    await sleep(1500);
    const shot = await page.send("Page.captureScreenshot", { format: "png" });
    const file = `${OUT}/${RENDERER}${DEV.phone ? "-phone" : ""}-${name}${pass ? "-again" : ""}.png`;
    writeFileSync(file, Buffer.from(shot.data, "base64"));
    console.log(`${name}: ${file}${settle.settled ? "" : ` (not settled: ${JSON.stringify(settle)})`}`);
    if (EVAL && (EACH || !evaluated)) {
      evaluated = true;
      console.log(JSON.stringify(await page.eval(EVAL), null, 1));
    }
  }
 }
  const errors = await page.eval(`(window.__errors || []).slice(0, 10)`).catch(() => []);
  if (errors?.length) console.log("page errors:", JSON.stringify(errors));
} catch (e) {
  console.log(`error: ${e}`);
} finally {
  await page.close();
  await c.stop();
}
