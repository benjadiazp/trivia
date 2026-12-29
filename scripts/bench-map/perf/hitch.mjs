// The freeze after an action, on first use: the longest frame, frames over
// 50 and 100 ms, pipelines and shader modules made, and the long animation
// frames with their scripts (named through the build's source maps when it
// was built with MAP_SOURCEMAPS=1 or MAP_PROFILE=1).
//
// node hitch.mjs --url http://localhost:3057 --view storm|story|flood|flood-cold|cine|gabaon|year|new-era|fly|lago [--verify-slots] [--secs 10] [--params "&memoria=baja"] [--out file.json]
// (npm run bench:mapa -- --hitch storm,story serves the build and runs this.)
import { launchChrome, openPage, waitForMap, sleep, deviceFrom } from "../chrome.mjs";
const DEV = deviceFrom(process.argv.slice(2));
import { writeFileSync } from "node:fs";
import { CAMERA } from "../camera.mjs";
import { PRE, TIMERS } from "./hooks.mjs";
import { nameAt, name as srcName, showTimers } from "./resolve.mjs";
import { presentGaps } from "./fmshow.mjs";
import { showProfile, startProfile, stopProfile } from "./cpuprofile.mjs";
import { guard } from "../guard.mjs";
import { machineLoad } from "../machine.mjs";
// One bench at a time machine-wide (or under the bench that started this), no orphaned Chrome.
await guard(process.argv.slice(2));

const args = process.argv.slice(2);
const opt = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : f;
};
const URL_ = opt("url", "http://localhost:3057");
const VIEW = opt("view", "storm");
const SECS = Number(opt("secs", 10));
const PARAMS = opt("params", "");
const RENDERER = opt("renderer", "webgpu");

const B_PAGE = `
window.B = (() => {
${CAMERA}  window.__frames = null;
  let last = 0;
  const step = (now) => { if (window.__frames && last) window.__frames.push([now - last, now]); last = now; requestAnimationFrame(step); };
  requestAnimationFrame(step);
  // The pictures shown (a frame held while pipelines are made shows none).
  window.__presents = null;
  if (window.GPUCanvasContext) {
    const gct = GPUCanvasContext.prototype.getCurrentTexture;
    let lastP = -1;
    GPUCanvasContext.prototype.getCurrentTexture = function () { const t = performance.now(); if (window.__presents && t !== lastP) { window.__presents.push(t); lastP = t; } return gct.call(this); };
  }
  return {
    sleep,
    go,
    arrive,
  };
})();`;

// Each starts settled at Jerusalén 1 km (or the year before), then acts.
const JERUSALEN = `await B.go(30, "jerusalen", 0.1);`;
export const ACTIONS = {
  storm: { setup: JERUSALEN, act: `mapa.weather.setWeatherMode("storm")` },
  story: { setup: JERUSALEN, act: `mapa.chooseJourney("babilonia-539"); setTimeout(() => mapa.goToStep(2), 4000)` },
  // Jump to Ararat without playing through the preceding scenes.
  flood: { setup: `await B.sleep(8000)`, jump: 2500 },
  // A visitor can skip straight there while startup work is still in flight.
  "flood-cold": { setup: "", jump: 350 },
  // Cine (C): the stories' shots, with their depth of field, bars and no panels.
  cine: { setup: JERUSALEN, act: `mapa.scene.setCine(true); mapa.chooseJourney("gabaon"); setTimeout(() => mapa.goToStep(3), 4000)` },
  gabaon: { setup: JERUSALEN, act: `mapa.chooseJourney("gabaon"); setTimeout(() => mapa.goToStep(3), 4000)` },
  year: { setup: `await B.go(-1000, "jerusalen", 0.1);`, year: 30 },
  // A year whose towns, roads and borders were never built in this page.
  "new-era": { setup: JERUSALEN, year: -700 },
  fly: { setup: JERUSALEN, act: `mapa.scene.flyTo(["capernaum"], { distance: 0.1 })` },
  // Row 48: flying to the Mar de Galilea and 1.2 km out over the water toward its middle once the flight is over, looking back across it (the water's mirror's first frames: its own pipelines).
  lago: { setup: JERUSALEN, act: `(async () => { mapa.scene.flyTo(["capernaum"], { distance: 0.05 }); const D = mapa.scene.debug(); const at = D.camera.position.clone(); await B.sleep(1500); for (let i = 0, still = 0; i < 60 && still < 3; i++) { await B.sleep(150); still = D.camera.position.distanceTo(at) < 1e-7 ? still + 1 : 0; at.copy(D.camera.position); } const t = D.controls.target; const [lx, lz] = D.project(32.83, 35.59); const k = 0.12 / Math.hypot(lx - t.x, lz - t.z); D.camera.position.set(t.x + (lx - t.x) * k, t.y + 0.03, t.z + (lz - t.z) * k); D.controls.update(); window.__lagoPosed = performance.now(); })()` },
  // The owner's freezes "at different distances": from 20 km over Jerusalén
  // down to the street in 8 s at an even rate in the log of the distance,
  // then back out in 6 s, the camera's angle kept (run with --secs 16).
  // The owner (2026-12-18): the frame rate drops most when changing eras,
  // above all to Jesús, moving right after the switch. From the kings'
  // Jerusalén (-1000) to 30 E.C., then at once round the city and in and
  // out (1 km to 200 m) for 12 s (run with --secs 14).
  "era-move": {
    setup: `await B.go(-1000, "jerusalen", 0.1);`,
    act: `(() => { mapa.setYear(30); const D = mapa.scene.debug(); const t = D.controls.target.clone(); const off = D.camera.position.clone().sub(t); const r0 = off.length(); const t0 = performance.now(); const step = () => { const s = (performance.now() - t0) / 1000; const a = s * 0.5; const r = r0 * (0.6 + 0.4 * Math.cos(s * 0.9)) ; const o = off.clone().applyAxisAngle({ x: 0, y: 1, z: 0, isVector3: true }, a).setLength(r); D.camera.position.copy(t).add(o); D.controls.update(); if (s < 12) requestAnimationFrame(step); }; requestAnimationFrame(step); })()`,
  },
  zoom: {
    setup: JERUSALEN,
    act: `(() => { const D = mapa.scene.debug(); const t = D.controls.target.clone(); const dir = D.camera.position.clone().sub(t).normalize(); const far = 2, near = 0.004; const t0 = performance.now(); const step = () => { const s = (performance.now() - t0) / 1000; const k = s < 8 ? s / 8 : Math.max(0, 1 - (s - 8) / 6); D.camera.position.copy(t).addScaledVector(dir, far * Math.pow(near / far, k)); D.controls.update(); if (s < 14) requestAnimationFrame(step); }; requestAnimationFrame(step); })()`,
  },
};

const A = ACTIONS[VIEW];
if (!A) throw new Error(`unknown action ${VIEW}: ${Object.keys(ACTIONS).join(", ")}`);
const c = await launchChrome({ port: 9333 + Math.floor(Math.random() * 500), width: DEV.width, height: DEV.height });
const page = await openPage(c, DEV.width, DEV.height, DEV);
await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE });
if (args.includes("--timers")) await page.send("Page.addScriptToEvaluateOnNewDocument", { source: TIMERS });
let res;
const load0 = (await machineLoad()).value;
try {
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?${RENDERER}${DEV.query}&medir${PARAMS}` });
  await waitForMap(page);
  await page.eval(B_PAGE);
  await page.eval(`(async () => { ${A.setup} })()`);
  const settle = VIEW === "flood-cold" ? { settled: false, cold: true } : await page.eval(`window.__settle()`);
  // Each warm (renderer.compileAsync) from here on: what it was given, the
  // meshes visible in it at the call, and how many objects three walked.
  await page.eval(`(() => {
    const r = mapa.scene.debug().renderer;
    if (!r.compileAsync || r.__wrapped) return;
    r.__wrapped = true;
    const orig = r.compileAsync.bind(r);
    window.__warms = [];
    // The page's errors and warnings from here on (a pipeline made for the wrong outputs, a failed task).
    window.__errs = [];
    addEventListener("error", (e) => window.__errs.push(String(e.message).slice(0, 200)));
    for (const k of ["error", "warn"]) { const f = console[k]; console[k] = (...a) => { window.__errs.push(k + ": " + a.map(String).join(" ").slice(0, 200)); return f.apply(console, a); }; }
    r.compileAsync = function (s, c, t, onP) {
      const rec = { target: s.name || s.type, visible: 0, walked: 0, loaded: 0, at: Math.round(performance.now()) };
      s.traverseVisible((o) => { if (o.isMesh) rec.visible++; });
      window.__warms.push(rec);
      return orig(s, c, t, (e) => { rec.walked = e.total; rec.loaded = e.loaded; onP?.(e); });
    };
  })()`);
  // --profile: a JS CPU profile of the action's seconds (it slows them a little).
  const PROFILE = args.includes("--profile");
  if (PROFILE) await startProfile(page);
  res = await page.eval(`(async () => {
    const p0 = window.__made.pipelines, s0 = window.__made.shaders, t0n = window.__made.textures, g0 = window.__gpu.pipes.length;
    window.__loaf.length = 0; window.__frames = []; window.__presents = [];
    const dw0 = { ...(mapa.scene.debug().drawWarm ?? {}) };
    // Frames in which the camera moved (a moving view shows new model draws at once, unwarmed).
    const cam = mapa.scene.debug().camera; let camMoved = 0; const lastCam = cam.position.clone(); let watching = true;
    const watch = () => { if (!watching) return; if (!cam.position.equals(lastCam)) { camMoved++; lastCam.copy(cam.position); } requestAnimationFrame(watch); }; requestAnimationFrame(watch);
    mapa.scene.debug().work?.resetStats?.();
    const t0 = performance.now();
    window.__t0 = t0;
    // A slow switch can outlast --secs. Include the frame that placed
    // its models. The requested duration remains the minimum.
    let arrival, jump;
    ${A.jump != null ? `mapa.chooseJourney("diluvio"); await B.sleep(${A.jump}); jump = performance.now(); mapa.goToStep(5)` : A.year == null ? A.act : `arrival = await B.arrive(${A.year})`};
    await B.sleep(Math.max(0, ${SECS * 1000} - (performance.now() - t0)));
    watching = false;
    const f = window.__frames; window.__frames = null;
    const pr = window.__presents; window.__presents = null;
    const dt = f.map((x) => x[0]);
    const long = dt.filter((x) => x > 50);
    // Include the interval across the jump, and a final gap even if drawing
    // never resumes. A busy renderer can miss pictures while RAF keeps firing.
    const jumpFrames = jump && f.filter(([, end]) => end >= jump);
    const after = jump && pr.filter(t => t >= jump);
    const landing = jump && {
      at: Math.round(jump - t0),
      preparing: Math.round(Math.max(0, (performance.getEntriesByName("mapa:first-picture")[0]?.startTime ?? jump) - jump)),
      firstPicture: after.length ? Math.round(after[0] - jump) : null,
      inPlay: after,
      longest: Math.round(jumpFrames.reduce((ms, [dt]) => Math.max(ms, dt), 0)),
      pictures: after.length,
      times: [pr.findLast(t => t < jump) ?? jump, ...after, performance.now()],
      stalls: mapa.scene.debug().warmStalls.filter(s => s.at + s.took >= jump),
    };
    return { landing, arrival: arrival && { ...arrival, copies: arrival.copies() }, timers: window.__timersSince?.(t0), presents: pr, frames: f.length, over50: long.length, over100: dt.filter((x) => x > 100).length, longest: Math.round(Math.max(...dt)), sumOver50: Math.round(long.reduce((a, b) => a + b, 0)),
      work: mapa.scene.debug().work?.report?.(), towns: mapa.scene.debug().towns?.lastRebuild?.(),
      pipelinesBy: Object.entries(window.__gpu.pipes.slice(g0).reduce((m, p) => { const k = (p.label || p.kind).replace(/_\\d+$/, ""); m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]),
      // Made in a frame (sync) or ahead by a warm (async), and which of the
      // scene's objects uses each sync one's material (the label ends in the material's id).
      pipelinesSync: window.__gpu.pipes.slice(g0).filter((p) => !p.async).length,
      pipelinesAsync: window.__gpu.pipes.slice(g0).filter((p) => p.async).length,
      computeStacks: window.__gpu.pipes.slice(g0).filter((p) => p.stack && p.kind === "createComputePipeline").map((p) => p.stack),
      // Every render pipeline made in a frame, with who asked for it (by stack).
      renderStacks: window.__gpu.pipes.slice(g0).filter((p) => p.stack && p.kind !== "createComputePipeline").map((p) => p.label + " " + p.fmt + " :: " + p.stack),
      syncWho: (() => {
        const users = new Map();
        // Unnamed groups named by the scene.debug() part that holds them (models, towns...).
        for (const [k, v] of Object.entries(mapa.scene.debug())) if (v && v.group && v.group.isObject3D && !v.group.name) v.group.name = k;
        const path = (o) => { const n = [(o.name || o.type) + "[" + Object.keys(o.geometry?.attributes ?? {}).filter((a) => a !== "position").slice(0, 4).join(",") + "]"]; for (let p = o.parent; p && n.length < 4; p = p.parent) n.push(p.name || p.type); return n.join("<"); };
        mapa.scene.debug().scene.traverse((o) => { for (const m of [].concat(o.material || [])) if (m && !users.has(m.id)) users.set(m.id, path(o) + (o.isInstancedMesh ? " (instanced)" : o.isBatchedMesh ? " (batched)" : "")); });
        const out = {};
        for (const p of window.__gpu.pipes.slice(g0)) {
          if (p.async) continue;
          const id = Number((p.label.match(/_(\\d+)$/) || [])[1]);
          const k = (p.label || p.kind) + " @ " + (p.kind.includes("Compute") ? "compute" : (users.get(id) ?? "not in scene") + " " + p.fmt);
          out[k] = (out[k] || 0) + 1;
        }
        return Object.entries(out).sort((a, b) => b[1] - a[1]);
      })(),
      errors: window.__errs || [], drawWarm: Object.fromEntries(Object.entries(mapa.scene.debug().drawWarm ?? {}).map(([k, v]) => [k, v - (dw0[k] ?? 0)])), camMoved, warms: (window.__warms || []).filter((w) => w.at >= t0).map((w) => ({ ...w, at: Math.round(w.at - t0) })),
      newPipelines: window.__made.pipelines - p0, newShaders: window.__made.shaders - s0, newTextures: window.__made.textures - t0n,
      longFrames: f.filter((x) => x[0] > 50).map((x) => [Math.round(x[1] - x[0] - t0), Math.round(x[0])]),
      loafTop: window.__loaf.map((e) => ({ at: Math.round(e.startTime - t0), ms: Math.round(e.duration), scripts: e.scripts.slice().sort((a, b) => b.duration - a.duration).slice(0, 4).map((s) => [Math.round(s.duration), s.sourceFunctionName, (s.sourceURL || "").split("/").pop() + ":" + s.sourceCharPosition]) })).sort((a, b) => b.ms - a.ms).slice(0, 8) };
  })()`);
  res.settle = settle;
  if (res.landing) {
    Object.assign(res.landing, presentGaps(res.landing.times), {
      betweenPictures: presentGaps(res.landing.inPlay).pictureGap,
    });
    delete res.landing.inPlay;
    delete res.landing.times;
  }
  // The longest gap between pictures shown, from the action on.
  if (res.presents) {
    Object.assign(res, presentGaps(res.presents));
    delete res.presents;
  }
  if (PROFILE) {
    // Frames over --long-ms (150), as spans of the page's clock.
    const t0 = await page.eval(`window.__t0`);
    const windows = (res.longFrames ?? []).filter(([, ms]) => ms > Number(opt("long-ms", 150))).map(([at, ms]) => [at + t0, at + t0 + ms]);
    res.profile = await stopProfile(page, { windows });
  }
  // Reading hundreds of thousands of copies back stalls the page.
  // Keep this outside the measurement and CPU profile.
  if (args.includes("--verify-slots")) {
    res.placement = await page.eval(`(async () => {
      const { models } = mapa.scene.debug();
      const until = performance.now() + 10000;
      let check;
      do {
        check = await models.slotsCheck();
        if (!check.busy) break;
        await B.sleep(100);
      } while (performance.now() < until);
      return { ...check, ...models.pollCheck(), memory: models.placementMemory() };
    })()`);
  }
  for (const e of res.loafTop) for (const s of e.scripts) s[3] = nameAt(s[2]);
} catch (e) {
  res = { error: String(e) };
}
await page.close();
await c.stop();
res = { action: VIEW, renderer: RENDERER, phone: DEV.phone, throttle: DEV.throttle, params: PARAMS, load: [+load0.toFixed(2), +(await machineLoad()).value.toFixed(2)], ...res };
const out = opt("out", null);
if (out) writeFileSync(out, JSON.stringify(res, null, 1));
// A budgeted task that threw (frameWork: a town that never got built) fails the run.
if (res.work?.failed?.length) {
  console.log(`${VIEW}: FAILED budgeted tasks: ${res.work.failed.join(" | ")}`);
  process.exitCode = 1;
}
if (res.landing) {
  const a = res.landing;
  console.log(`${VIEW}: step 6 at ${a.at} ms, longest frame ${a.longest} ms, first picture +${a.firstPicture} ms (${a.preparing} ms loading), longest gap after first picture ${a.betweenPictures} ms, ${a.pictures} pictures, ${a.stalls.length} warm stalls`);
  if (!a.pictures) process.exitCode = 1;
}
if (res.placement) {
  const p = res.placement;
  const failed = p.busy || p.stale || p.copies !== p.slots || Object.values(p.wrong).some(Boolean);
  console.log(`${VIEW}: placement ${failed ? "FAILED" : "ok"} ${JSON.stringify(p)}`);
  if (failed) process.exitCode = 1;
}
if (res.arrival) {
  const a = res.arrival;
  console.log(`${VIEW}: towns of ${a.year} ${a.arrived ? "placed after " + a.placedMs : "NOT SEEN TO ARRIVE in " + a.ms} ms`);
  if (!a.arrived) process.exitCode = 1;
}
if (res.error) {
  console.log(`${VIEW}: error ${res.error}`);
  process.exitCode = 1;
}
else {
  console.log(`${VIEW}: longest ${res.longest} ms, frames > 50 ms ${res.over50} (${res.sumOver50} ms), > 100 ms ${res.over100}, pictures: longest gap ${res.pictureGap} ms, ${res.pictureGaps100} gaps > 100 ms, new pipelines ${res.newPipelines}, shader modules ${res.newShaders}, textures ${res.newTextures}; load ${res.load.join(" → ")}${res.settle.settled ? "" : ` (not settled: ${JSON.stringify(res.settle)})`}`);
  if (res.work) console.log(`  slowest budgeted steps: ${res.work.slow.map((x) => `${x[0]}#${x[2]} ${x[1]} ms`).join(", ")}`);
  if (res.pipelinesBy?.length) console.log(`  new pipelines by material: ${res.pipelinesBy.slice(0, 25).map(([k, n]) => `${n} ${k}`).join(", ")}`);
  if (res.pipelinesBy?.length) console.log(`  made in a frame ${res.pipelinesSync}, by a warm ${res.pipelinesAsync}; draw warm in the action ${JSON.stringify(res.drawWarm)}, camera moved in ${res.camMoved} frames`);
  if (res.errors?.length) console.log(`  page errors and warnings: ${res.errors.length}: ${res.errors.slice(0, 3).join(" | ")}`);
  if (res.warms?.length) console.log(`  warms: ${res.warms.map((w) => `${w.at} ms ${w.target}: ${w.visible} meshes shown, ${w.walked} walked`).join("; ")}`);
  for (const s of res.renderStacks ?? []) console.log(`  render pipeline made in a frame: ${s.split(" :: ")[0]} :: ${s.split(" :: ")[1].split(" < ").map((f) => srcName(f.replace(/^(.*?) \((.*)\)$/, "$1 $2"))).filter((f) => !/three\//.test(f)).slice(0, 5).join(" < ")}`);
  for (const s of res.computeStacks ?? []) console.log(`  compute pipeline made in a frame: ${s.split(" < ").map((f) => srcName(f.replace(/^(.*?) \((.*)\)$/, "$1 $2"))).filter((f) => !/three\//.test(f)).slice(0, 4).join(" < ")}`);
  if (res.syncWho?.length) console.log(`  made in a frame, by user: ${res.syncWho.slice(0, 30).map(([k, n]) => `${n} ${k}`).join(" | ")}`);
  if (res.towns) console.log(`  towns: ${JSON.stringify(res.towns).slice(0, 400)}`);
  if (res.profile) console.log(showProfile(res.profile));
  if (res.timers) console.log(showTimers(res.timers));
  for (const e of res.loafTop.slice(0, 5)) console.log(`  at ${e.at} ms ${e.ms} ms: ${e.scripts.map((s) => `${s[0]} ${s[3]}`).join(" | ")}`);
}
