// Screenshots of the Bible map at fixed views, for looking at a change side
// by side (cards at 3 km, occlusion at street level): the bench's own
// headless Chrome, under its lock (npm run bench:mapa -- --shots 3km,calle).
// Each view settles (tiles in, cards baked) before its picture. `--js` runs
// in the page after the view is posed, e.g. turning a switch off to compare
// ("mapa.scene.debug().models.setOcclusion(false)").
//
// node scripts/bench-map/perf/shots.mjs --url http://localhost:3071 --view 3km --out bench/results/x-3km.png [--js "…"]
import { writeFileSync } from "node:fs";
import { launchChrome, openPage, waitForMap, sleep, deviceFrom } from "../chrome.mjs";
import { PRE } from "./hooks.mjs";
import { guard } from "../guard.mjs";
await guard(process.argv.slice(2));

const args = process.argv.slice(2);
const opt = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : f;
};
const DEV = deviceFrom(args);
const URL_ = opt("url", "http://localhost:3071");
const VIEW = opt("view", "3km");
const PARAMS = opt("params", "");
const RENDERER = opt("renderer", "webgpu");
const JS = opt("js", "");
const OUT = opt("out", `/tmp/bench-map-shot-${VIEW}.png`);

// The views: where the camera stands (world units, 1 = 10 km). The fixed
// poses look the same way every time, so two builds compare pixel for pixel.
const VIEWS = {
  "3km": `await B.go(30, "jerusalen", 0.3); B.pose(0.22, 0.12);`,
  "1km": `await B.go(30, "jerusalen", 0.1); B.pose(0.07, 0.05);`,
  calle: `await B.go(30, "jerusalen", 0.1); B.pose(0.004, 0.0008);`,
  babilonia: `await B.go(-539, "babilonia", 0.1); B.pose(0.07, 0.05);`,
};

const B_PAGE = `
window.B = (() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const d = () => mapa.scene.debug();
  return {
    sleep,
    async go(year, place, distance) { mapa.setYear(year); await sleep(3000); mapa.scene.flyTo([place], { distance }); await sleep(4000); },
    pose(dx, dy) { const { camera, controls } = d(); const t = controls.target; camera.position.set(t.x + dx, t.y + dy, t.z); controls.update(); },
  };
})();`;

const c = await launchChrome({ port: 9333 + Math.floor(Math.random() * 500), width: DEV.width, height: DEV.height });
const page = await openPage(c, DEV.width, DEV.height, DEV);
await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE });
let error = null;
try {
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?${RENDERER}${DEV.query}&medir${PARAMS}` });
  await waitForMap(page);
  await page.eval(B_PAGE);
  await page.eval(`(async () => { ${VIEWS[VIEW] ?? VIEWS["3km"]} })()`);
  await page.eval(`window.__settle()`);
  if (JS) await page.eval(`(async () => { ${JS} })()`);
  // A few frames for TRAA and the read-backs to come to rest.
  await sleep(3000);
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(OUT, Buffer.from(data, "base64"));
} catch (e) {
  error = String(e.stack || e);
} finally {
  page.close();
  await c.stop();
}
console.log(OUT, error ?? "");
