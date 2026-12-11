// The first 60 s after opening the map: every long frame, what ran in it
// (long-animation-frame scripts), pipelines and textures created in it.
// Cold (fresh profile) then warm (same profile, a new tab: HTTP cache,
// service worker, Chrome's own shader cache).
// node firstminute.mjs --url http://localhost:3057 [--secs 60] [--orbit] [--params ""]
import { launchChrome, openPage, sleep } from "../chrome.mjs";
import { writeFileSync, readFileSync } from "node:fs";
const args = process.argv.slice(2);
const opt = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : f;
};
const URL_ = opt("url", "http://localhost:3057");
const SECS = Number(opt("secs", 60));
const PARAMS = opt("params", "");
const ORBIT = args.includes("--orbit");
const probeSrc = readFileSync(new URL("./probe.mjs", import.meta.url), "utf8");
const PRE = eval(probeSrc.match(/const PRE = (`[\s\S]*?`);\n/)[1]);
const FRAMES = `
(() => {
  window.__fm = { frames: [], tex: [] };
  let last = 0;
  const step = (now) => { if (last) window.__fm.frames.push([Math.round(last), +(now - last).toFixed(1)]); last = now; requestAnimationFrame(step); };
  requestAnimationFrame(step);
  const ct = GPUDevice.prototype.createTexture;
  GPUDevice.prototype.createTexture = function (d) { const t0 = performance.now(); const r = ct.call(this, d); window.__fm.tex.push([Math.round(t0), d.size.width ?? d.size[0], d.size.height ?? d.size[1], d.format]); return r; };
})();`;
const ORBITER = `
(() => {
  let last = 0, angle = 0, center = null, radius = 0, lift = 0;
  const step = (now) => {
    const d = window.mapa?.scene?.debug?.();
    if (d && !center && performance.now() > 9000) { center = d.controls.target.clone(); const off = d.camera.position.clone().sub(center); radius = Math.hypot(off.x, off.z); lift = off.y; angle = Math.atan2(off.z, off.x); }
    if (center) { angle += (12 * Math.PI / 180) * (last ? (now - last) / 1000 : 0); d.camera.position.set(center.x + radius * Math.cos(angle), center.y + lift, center.z + radius * Math.sin(angle)); d.controls.update(); }
    last = now; requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
})();`;

const run = async (c, label) => {
  const page = await openPage(c, 1470, 745);
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: FRAMES });
  if (ORBIT) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: ORBITER });
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?webgpu&medir${PARAMS}` });
  await sleep(SECS * 1000);
  const r = await page.eval(`(() => {
    const fm = window.__fm, g = window.__gpu;
    const pipes = g.pipes.map((p) => [Math.round(p.t), +p.ms.toFixed(1), p.kind]);
    const loaf = (window.__loaf || []).map((e) => ({ at: Math.round(e.startTime), ms: Math.round(e.duration), block: Math.round(e.blockingDuration), scripts: e.scripts.map((s) => [Math.round(s.duration), s.invokerType + ":" + s.invoker, s.sourceFunctionName, (s.sourceURL || "").split("/").pop() + ":" + s.sourceCharPosition]).sort((a, b) => b[0] - a[0]).slice(0, 4) }));
    const nav = performance.getEntriesByType("navigation")[0];
    return { frames: fm.frames, pipes, tex: fm.tex, loaf, mapaAt: null, canvasAt: null, dcl: Math.round(nav.domContentLoadedEventEnd) };
  })()`);
  page.close();
  return { label, ...r };
};

const c = await launchChrome({ port: 9500 + Math.floor(Math.random() * 300), width: 1470, height: 745 });
const out = [];
try {
  out.push(await run(c, "cold"));
  out.push(await run(c, "warm"));
} finally {
  await c.stop();
}
const file = `/tmp/bench-map-perf-firstminute${ORBIT ? "-orbit" : ""}${PARAMS.replace(/[^a-z0-9]/gi, "")}.json`;
writeFileSync(file, JSON.stringify(out));
console.log("written", file);
