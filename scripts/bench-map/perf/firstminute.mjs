// The first 60 s after opening the map: every long frame, what ran in it
// (long-animation-frame scripts), pipelines and textures created in it.
// Cold (fresh profile) then warm (same profile, a new tab: HTTP cache,
// service worker, Chrome's own shader cache).
// node firstminute.mjs --url http://localhost:3057 [--secs 60] [--orbit] [--params "&memoria=baja"] [--renderer webgpu] [--out file.json]
// (npm run bench:mapa -- --first-minute [--orbit] serves the build, runs this, then fmshow.mjs.)
import { launchChrome, openPage, sleep, deviceFrom } from "../chrome.mjs";
const DEV = deviceFrom(process.argv.slice(2));
import { writeFileSync } from "node:fs";
import { PRE, TIMERS } from "./hooks.mjs";
import { showTimers } from "./resolve.mjs";
import { guard } from "../guard.mjs";
import { machineLoad, TMP } from "../machine.mjs";
import { showProfile, startProfile, stopProfile } from "./cpuprofile.mjs";
// One bench at a time machine-wide (or under the bench that started this), no orphaned Chrome.
await guard(process.argv.slice(2));
const args = process.argv.slice(2);
const opt = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : f;
};
const URL_ = opt("url", "http://localhost:3057");
const SECS = Number(opt("secs", 60));
const PARAMS = opt("params", "");
const ORBIT = args.includes("--orbit");
const RENDERER = opt("renderer", "webgpu");
const PROFILE = args.includes("--profile");
const PROFILE_SECS = Number(opt("profile-secs", 15));
const FRAMES = `
(() => {
  window.__fm = { frames: [], tex: [], firstPicture: null, presents: [] };
  let last = 0;
  const step = (now) => { if (last) window.__fm.frames.push([Math.round(last), +(now - last).toFixed(1)]); last = now; requestAnimationFrame(step); };
  requestAnimationFrame(step);
  if (!window.GPUDevice) return;
  const ct = GPUDevice.prototype.createTexture;
  GPUDevice.prototype.createTexture = function (d) { const t0 = performance.now(); const r = ct.call(this, d); window.__fm.tex.push([Math.round(t0), d.size.width ?? d.size[0], d.size.height ?? d.size[1], d.format]); return r; };
  // The first picture: the first time the page's canvas is drawn to.
  const gct = GPUCanvasContext.prototype.getCurrentTexture;
  // Every picture shown, once a frame (a held or let-go frame shows none).
  let lastPresent = -1;
  GPUCanvasContext.prototype.getCurrentTexture = function () { const t = Math.round(performance.now()); window.__fm.firstPicture ??= t; if (t !== lastPresent) { window.__fm.presents.push(t); lastPresent = t; } return gct.call(this); };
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
  const page = await openPage(c, DEV.width, DEV.height, DEV);
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: FRAMES });
  if (args.includes("--timers")) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: TIMERS });
  if (ORBIT) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: ORBITER });
  const load0 = (await machineLoad()).value;
  // --profile: a JS CPU profile of the cold run's first PROFILE_SECS (to read
  // what runs before and around the first picture; it slows the run, so its
  // timings are not the bench's).
  const profiling = PROFILE && label === "cold";
  if (profiling) await startProfile(page);
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?${RENDERER}${DEV.query}&medir${PARAMS}` });
  let profile = null;
  if (profiling) {
    await sleep(Math.min(SECS, PROFILE_SECS) * 1000);
    profile = await stopProfile(page, { self: 30, total: 60 });
    await sleep(Math.max(0, SECS - PROFILE_SECS) * 1000);
  } else await sleep(SECS * 1000);
  const r = await page.eval(`(() => {
    const fm = window.__fm, g = window.__gpu;
    const pipes = g.pipes.map((p) => [Math.round(p.t), +p.ms.toFixed(1), p.kind]);
    const loaf = (window.__loaf || []).map((e) => ({ at: Math.round(e.startTime), ms: Math.round(e.duration), block: Math.round(e.blockingDuration), scripts: e.scripts.map((s) => [Math.round(s.duration), s.invokerType + ":" + s.invoker, s.sourceFunctionName, (s.sourceURL || "").split("/").pop() + ":" + s.sourceCharPosition]).sort((a, b) => b[0] - a[0]).slice(0, 4) }));
    const nav = performance.getEntriesByType("navigation")[0];
    const marks = Object.fromEntries(performance.getEntriesByType("mark").filter((m) => m.name.startsWith("mapa:")).map((m) => [m.name.slice(5), Math.round(m.startTime)]));
    const failed = window.mapa?.scene?.debug?.().work?.report?.().failed ?? [];
    return { timers: window.__timersSince?.(0), failed, frames: fm.frames, presents: fm.presents, pipes, tex: fm.tex, loaf, firstPicture: fm.firstPicture, marks, dcl: Math.round(nav.domContentLoadedEventEnd) };
  })()`);
  await page.close();
  if (r.timers) console.log(`${label}:\n${showTimers(r.timers)}`);
  if (profile) console.log(`${label}, first ${PROFILE_SECS} s:\n${showProfile(profile)}`);
  return { label, renderer: RENDERER, phone: DEV.phone, throttle: DEV.throttle, params: PARAMS, orbit: ORBIT, load: [+load0.toFixed(2), +(await machineLoad()).value.toFixed(2)], profile, ...r };
};

const c = await launchChrome({ port: 9500 + Math.floor(Math.random() * 300), width: DEV.width, height: DEV.height });
const out = [];
try {
  out.push(await run(c, "cold"));
  out.push(await run(c, "warm"));
} finally {
  await c.stop();
}
const file = opt("out", `${TMP}/bench-map-perf-firstminute${ORBIT ? "-orbit" : ""}${PARAMS.replace(/[^a-z0-9]/gi, "")}.json`);
writeFileSync(file, JSON.stringify(out));
console.log("written", file);
// A budgeted task that threw (frameWork: a town that never got built) fails the run.
for (const r of out)
  if (r.failed?.length) {
    console.log(`${r.label}: FAILED budgeted tasks: ${r.failed.join(" | ")}`);
    process.exitCode = 1;
  }
