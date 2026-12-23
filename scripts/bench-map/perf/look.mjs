// Looks at the Bible map: runs a script of steps in the benchmarks' own
// headless Chrome (temporary profile, muted, localStorage untouched, the
// machine-wide bench lock held) and saves screenshots. For checking what a
// change looks like, not for timing.
//
// node scripts/bench-map/perf/look.mjs --url http://localhost:3081 --steps steps.mjs [--out /tmp/look] [--renderer webgpu] [--phone]
//
// steps.mjs exports `steps`: an array of { js, shot?, wait?, settle? }.
// `js` runs in the page (await allowed; window.B as in the bench: B.go,
// B.pose, B.sleep), its value is printed; `settle` waits for tiles and
// building work (chrome.mjs SETTLE) before the shot; `shot` names the PNG.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { launchChrome, openPage, waitForMap, sleep, deviceFrom } from "../chrome.mjs";
import { guard } from "../guard.mjs";
import { TMP } from "../machine.mjs";

await guard(process.argv.slice(2));
const args = process.argv.slice(2);
const opt = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : f;
};
const DEV = deviceFrom(args);
const URL_ = opt("url", "http://localhost:3081");
const OUT = opt("out", `${TMP}/bench-map-look`);
const RENDERER = opt("renderer", "webgpu");
const PARAMS = opt("params", "");
const { steps } = await import(pathToFileURL(resolve(opt("steps", "steps.mjs"))).href);
mkdirSync(OUT, { recursive: true });

const HELPERS = `
window.B = {
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  async go(year, place, distance) { mapa.setYear(year); await B.sleep(3000); mapa.scene.flyTo([place], { distance }); await B.sleep(4000); },
  pose(dx, dy, dz = 0) { const { camera, controls } = mapa.scene.debug(); const t = controls.target; camera.position.set(t.x + dx, t.y + dy, t.z + dz); controls.update(); },
  look(tx, ty, tz, px, py, pz) { const { camera, controls } = mapa.scene.debug(); controls.minDistance = 0; controls.target.set(tx, ty, tz); camera.position.set(px, py, pz); controls.update(); },
};`;

const chrome = await launchChrome({ port: 9381, width: DEV.width, height: DEV.height });
try {
  const page = await openPage(chrome, DEV.width, DEV.height, DEV);
  // The page's errors and warnings from the start (printed at the end).
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__errs = []; addEventListener("error", (e) => window.__errs.push(String(e.message).slice(0, 300))); for (const k of ["error", "warn"]) { const f = console[k]; console[k] = (...a) => { window.__errs.push(k + ": " + a.map(String).join(" ").slice(0, 300)); return f.apply(console, a); }; }`,
  });
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?depurar&${RENDERER}${DEV.query}${PARAMS}` });
  await waitForMap(page);
  await page.eval(HELPERS);
  await sleep(3000);
  for (const s of steps) {
    if (s.js) {
      const v = await page.eval(`(async () => { ${s.js} })()`).catch((e) => `error: ${e.message}`);
      if (v !== undefined) console.log(s.shot ?? "step", typeof v === "string" ? v : JSON.stringify(v));
    }
    if (s.settle) console.log("settle", JSON.stringify(await page.eval(`window.__settle(2000, ${s.settle === true ? 25000 : s.settle})`)));
    if (s.wait) await sleep(s.wait);
    if (s.shot) {
      const { data } = await page.send("Page.captureScreenshot", { format: "png" });
      const file = `${OUT}/${s.shot}.png`;
      writeFileSync(file, Buffer.from(data, "base64"));
      console.log("saved", file);
    }
  }
  const errs = await page.eval(`window.__errs`).catch(() => null);
  console.log(`page errors and warnings: ${errs ? errs.length : "?"}`);
  for (const e of (errs ?? []).slice(0, 20)) console.log(`  ${e.replace(/\n/g, " ").slice(0, 300)}`);
} finally {
  await chrome.stop();
}
