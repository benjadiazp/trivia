#!/usr/bin/env node
// The towns' own checks (plans/performance-assessment.md, package 3), in the
// benchmarks' headless Chrome under their lock (guard.mjs), on a server
// already running (--url):
//
//   --mode workers       which workers the page starts, whether they answer or fail
//   --mode fingerprint   each built town's layout hashed (towns.fingerprint():
//                        model kinds and places, streets, houses, blocks, pads,
//                        walls) at the poses below, settled: the same hashes
//                        before and after a change mean the same towns
//   --mode year          main-thread ms the towns take per year change (and
//                        their longest single step), at Jerusalén 1 km
//   --mode shots         same-pose screenshots (--out dir), for the look
//
// node scripts/bench-map/perf/towns.mjs --url http://localhost:3195 --mode fingerprint [--out file.json] [--phone] [--renderer webgpu]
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
const URL_ = opt("url", "http://localhost:3195");
const MODE = opt("mode", "fingerprint");
const OUT = opt("out", null);
const RENDERER = opt("renderer", "webgpu");
const PARAMS = opt("params", "");
const DEV = deviceFrom(args);

// place, year, flight distance, camera offset (× distance) from the target.
const POSES = {
  "jerusalen-30": ["jerusalen", 30, 0.1, [0.55, 0.6, 0.55]],
  "jerusalen-30-calle": ["jerusalen", 30, 0.012, [0.6, 0.22, 0.6]],
  "babilonia-539": ["babilonia", -539, 0.25, [0.5, 0.6, 0.5]],
  "belen-30": ["belen", 30, 0.06, [0.55, 0.5, 0.55]],
  // A year change at the same place: the towns of -1000, then of 30 again.
  "jerusalen-1000": ["jerusalen", -1000, 0.1, [0.55, 0.6, 0.55]],
  "jerusalen-30-again": ["jerusalen", 30, 0.1, [0.55, 0.6, 0.55]],
  // In the streets: the point looked at moved off the temple (world units, 1 = 10 km) into the houses.
  "jerusalen-30-casas": ["jerusalen", 30, 0.01, [0.6, 0.4, 0.6], [-0.03, 0.015]],
  "jerusalen-30-casas2": ["jerusalen", 30, 0.01, [-0.6, 0.4, 0.5], [-0.01, 0.035]],
  // A paved classical town (row 2: slabs of its stone).
  "antioquia-30": ["antioquia", 30, 0.02, [0.55, 0.5, 0.55]],
  "antioquia-30-calle": ["antioquia", 30, 0.008, [0.6, 0.35, 0.6], [0.01, 0.01]],
};
const poses = opt("poses", Object.keys(POSES).filter((n) => !/casas|antioquia/.test(n)).join(",")).split(",");

// Workers: every one the page makes, its script, whether it answered or failed.
const WATCH = `
window.__workers = [];
(() => {
  const W = window.Worker;
  if (!W) return;
  window.Worker = class extends W {
    constructor(url, opts) {
      super(url, opts);
      const rec = { url: String(url).slice(0, 160), type: opts?.type ?? "classic", messages: 0, errors: [], at: Math.round(performance.now()) };
      window.__workers.push(rec);
      rec.types = [];
      this.addEventListener("message", (e) => { rec.messages++; if (rec.types.length < 8) rec.types.push(String(e.data?.type ?? typeof e.data) + "@" + Math.round(performance.now())); });
      this.addEventListener("error", (e) => rec.errors.push(String(e.message || e.type)));
      this.addEventListener("messageerror", () => rec.errors.push("messageerror"));
    }
  };
})();`;

// Settled, and no town still being built (in the worker no task is queued for it).
const SETTLE_TOWNS = `
window.__settleTowns = async () => {
  const t0 = performance.now();
  for (let i = 0; i < 3; i++) {
    const s = await window.__settle(3000, 60000);
    let n = 0;
    while (mapa.scene.debug().towns.busy?.() && n++ < 240) await new Promise((r) => setTimeout(r, 250));
    if (!mapa.scene.debug().towns.busy?.()) return { ...s, ms: Math.round(performance.now() - t0) };
  }
  return { settled: false, busy: true, ms: Math.round(performance.now() - t0) };
};`;
const GO = (name) => {
  const [place, year, distance, [dx, dy, dz], [sx, sz] = [0, 0]] = POSES[name];
  return `(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    mapa.setYear(${year}); await sleep(2500);
    mapa.scene.flyTo(["${place}"], { distance: ${distance} }); await sleep(3000);
    const { camera, controls } = mapa.scene.debug();
    const at = camera.position.clone();
    for (let i = 0, still = 0; i < 80 && still < 4; i++) {
      await sleep(250);
      still = camera.position.distanceTo(at) < 1e-7 ? still + 1 : 0;
      at.copy(camera.position);
    }
    const t = controls.target;
    t.x += ${sx};
    t.z += ${sz};
    const len = Math.hypot(${dx}, ${dy}, ${dz});
    camera.position.set(t.x + ${dx} / len * ${distance}, t.y + ${dy} / len * ${distance}, t.z + ${dz} / len * ${distance});
    controls.update();
    await sleep(1500);
    return true;
  })()`;
};

const c = await launchChrome({ port: 9333 + Math.floor(Math.random() * 500), width: DEV.width, height: DEV.height });
const page = await openPage(c, DEV.width, DEV.height, DEV);
await page.send("Page.addScriptToEvaluateOnNewDocument", { source: WATCH });
await page.send("Page.addScriptToEvaluateOnNewDocument", { source: SETTLE_TOWNS });
await page.send("Page.addScriptToEvaluateOnNewDocument", {
  source: `window.__errors = []; addEventListener("error", (e) => window.__errors.push(String(e.message))); { const ce = console.error; console.error = function (...a) { window.__errors.push(a.map(String).join(" ").slice(0, 300)); return ce.apply(this, a); }; }`,
});
const result = { url: URL_, mode: MODE, phone: DEV.phone, renderer: RENDERER, at: new Date().toISOString(), poses: {} };
try {
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?${RENDERER}${DEV.query}&depurar${PARAMS}` });
  await waitForMap(page);
  if (MODE === "workers") {
    await page.eval(GO("jerusalen-30"));
    await page.eval(`window.__settleTowns()`);
    result.workers = await page.eval(`window.__workers`);
    result.towns = await page.eval(`(() => { const t = mapa.scene.debug().towns; return t.workStats ? t.workStats() : null; })()`);
    console.log(JSON.stringify(result.workers, null, 1));
    console.log("towns:", JSON.stringify(result.towns));
  } else if (MODE === "fingerprint" || MODE === "shots") {
    if (OUT && MODE === "shots") mkdirSync(OUT, { recursive: true });
    for (const name of poses) {
      await page.eval(GO(name));
      const settle = await page.eval(`window.__settleTowns()`);
      await sleep(1000);
      if (MODE === "fingerprint") {
        const fp = await page.eval(`mapa.scene.debug().towns.fingerprint()`);
        const place = POSES[name][0];
        const ground = await page.eval(`(() => { const t = mapa.scene.debug().towns; return t.groundCheck ? t.groundCheck("${place}") : null; })()`);
        const stats = await page.eval(`(() => { const t = mapa.scene.debug().towns; return t.workStats ? t.workStats() : null; })()`);
        result.poses[name] = { settle, fp, ground, stats };
        if (ground) console.log(`  ground copy at ${place}: ${JSON.stringify(ground)}`);
        if (stats) console.log(`  work: ${JSON.stringify(stats)}`);
        const total = Object.keys(fp.towns).length;
        console.log(`${name}: ${total} towns, all ${fp.all}${settle.settled ? "" : ` (not settled: ${JSON.stringify(settle)})`}`);
        for (const id of ["jerusalen", "babilonia", "belen", "hebron", "jerico", "siquem", "capernaum"]) if (fp.towns[id]) console.log(`  ${id}: ${JSON.stringify(fp.towns[id])}`);
      } else {
        const shot = await page.send("Page.captureScreenshot", { format: "png" });
        const file = `${OUT ?? `${TMP}/towns-shots`}/${RENDERER}${DEV.phone ? "-phone" : ""}-${name}.png`;
        if (!OUT) mkdirSync(`${TMP}/towns-shots`, { recursive: true });
        writeFileSync(file, Buffer.from(shot.data, "base64"));
        console.log(`${name}: ${file}${settle.settled ? "" : ` (not settled: ${JSON.stringify(settle)})`}`);
      }
    }
  } else if (MODE === "year") {
    // At Jerusalén 1 km, settled; then each change, settled again, with the
    // towns' main-thread time and longest step over it.
    await page.eval(GO("jerusalen-30"));
    await page.eval(`window.__settleTowns()`);
    const years = opt("years", "-1000,30,-539,30,-1943,30").split(",").map(Number);
    result.changes = [];
    for (const y of years) {
      const r = await page.eval(`(async () => {
        const t = mapa.scene.debug().towns;
        const before = t.workStats();
        t.resetLongest?.();
        const frames = [];
        let last = performance.now(), on = true;
        const tick = (now) => { frames.push(now - last); last = now; if (on) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        performance.clearMeasures();
        const t0 = performance.now();
        mapa.setYear(${y});
        const s = await window.__settleTowns();
        on = false;
        const after = t.workStats();
        const rb = t.lastRebuild ? t.lastRebuild() : t.rebuildStats();
        // The swap frame's parts that time themselves (performance.measure "swap:…").
        const parts = {};
        for (const m of performance.getEntriesByType("measure")) if (m.name.startsWith("swap:")) parts[m.name.slice(5)] = Math.max(parts[m.name.slice(5)] ?? 0, Math.round(m.duration * 10) / 10);
        return { year: ${y}, ms: Math.round(after.mainMs - before.mainMs), longest: after.longest, longestName: after.longestName, worker: after.worker - before.worker, inline: after.inline - before.inline, settledMs: s.ms, framesOver100: frames.filter((f) => f > 100).length, framesOver50: frames.filter((f) => f > 50).length, worstFrame: Math.round(Math.max(...frames)), shownMs: Math.round((after.lastShownAt ?? t0) - t0), swapMs: rb.swapMs, changeMs: rb.changeMs, planMs: rb.planMs, workerMs: (after.workerMs ?? 0) - (before.workerMs ?? 0), missed: after.missed ?? 0, state: after.workerState, parts };
      })()`);
      result.changes.push(r);
      console.log(JSON.stringify(r));
    }
  }
  result.errors = await page.eval(`(window.__errors || []).slice(0, 20)`).catch(() => []);
  if (result.errors?.length) console.log("page errors:", JSON.stringify(result.errors));
} catch (e) {
  console.log(`error: ${e}`);
  result.error = String(e);
} finally {
  await page.close();
  await c.stop();
}
if (OUT && MODE !== "shots") writeFileSync(OUT, JSON.stringify(result, null, 1));
