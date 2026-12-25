#!/usr/bin/env node
// Benchmarks for the Bible map (src/app/estudio/mapa): npm run bench:mapa.
//
// Serves a production build (wrangler dev on out/, port 3056, or --url), opens its
// own headless Chrome for Testing (`npm run bench:chrome` installs it; never
// the owner's Chrome, which macOS would then take for open; a temporary
// profile, WebGPU on, audio muted) and drives it over the DevTools protocol with Node's own
// WebSocket, no extension and no shared tabs. Each scenario of
// scripts/bench-map/scenarios.mjs runs in a fresh tab per renderer and
// records frame times, long animation frames with the scripts behind them
// (what finds work the profiler's parts don't time), the profiler's CPU
// parts and GPU time (window.mapa.bench(), its panel hidden), draws,
// triangles, the JS heap and the renderer's memory.
//
//   npm run bench:mapa                      all scenarios (WebGPU: the map's only renderer since 2026-12-11)
//   npm run bench:mapa -- --only jerusalen-1km,jerusalen-calle --renderers webgpu
//   npm run bench:mapa -- --build           build first
//   npm run bench:mapa -- --url http://localhost:3055   a server already running (another build)
//   --name before                 names the run in its files and report. With --url the commit
//                                 shown is this folder's, not the served build's: name the build here
//   --compare a.json --with b.json   compares two saved runs (a before, b after) and measures nothing
//   --url A --against B           two builds in pairs, each scenario on A then on B, --runs times
//                                 (3 by default): the change in each pair and the median of the
//                                 changes, so that others' work on the machine falls on both alike
//   npm run bench:mapa -- --wait-quiet      wait for load < 4.5 (--quiet N) before each scenario
//                                           (Windows: under 25 % busy; machine.mjs LIMITS)
//   npm run bench:mapa -- --compare bench/baseline.json   exit 1 on a regression (--threshold 10 %),
//                                 or when a row's runs drew different views (camera distance, fine tiles wanted)
//   npm run bench:mapa -- --save-baseline   also write bench/baseline.json
//   npm run bench:mapa -- --no-profiler     ?medir instead of ?depurar (GPU timestamps only when the sharpness is not held: --nitidez, --display)
//   npm run bench:mapa -- --uncapped        frames not held to 60 a second (headroom)
//   --memoria baja                the phones' memory budget (memory.ts, ?memoria=baja)
//   npm run bench:mapa -- --params "post=0"   extra URL parameters (an effect off, for its cost)
//   npm run bench:mapa -- --nitidez 2       the pixel ratio held (1 by default)
//   --warm 30 --secs 10 --runs 1 --headed
//   --rounds 4 --heap-growth 60   the year switch's rounds; --compare calls it a
//                                 leak when the heap after a collection grows
//                                 more than 60 MB from the second round to the last
//   --quick                       two WebGPU scenarios, shorter (an inner loop)
//   --max-load 12 / --force       refuse to start over this 1-min load (or mark noisy and go; Windows: 85 % busy)
//   --max-minutes 20, --scenario-minutes 4   wall-clock caps (12 for the year switch)
//   --pose-secs 120     how long a pose may wait for the town and tiles under it (camera.mjs)
//   --hold-minutes 10   after this, the lock is handed on between scenarios when others wait
//   --fresh-chrome                a new Chrome per scenario (one serves the run by default)
// One bench at a time machine-wide (scripts/bench-map/guard.mjs: a lock in
// $TMPDIR, waited for); its Chrome and server die with it however it ends.
//   --phone [--throttle 4]        a proxy for the iPhone 17: 402×874 at 3×, touch,
//                                 ?memoria=baja, CPU slowed 4×, dynamic resolution
//   --ablate post=0,nubes=0       each switch against the default, interleaved
//                                 (--runs), and the frame-time change of each
//
// The performance tools (scripts/bench-map/perf, plans/performance-assessment.md),
// on the same served build:
//   --first-minute [--orbit] [--profile]   the first 60 s after opening, cold then warm
//                                 frames over 100 ms after the first picture,
//                                 over 50 ms in its first 10 s, and what ran
//   --probe calle,1km,…           GPU passes, CPU per drawn object, JS profile,
//                                 allocations, every GPU texture and buffer
//   --hitch storm,story,cine,year,new-era,fly,gabaon   the freeze after an action
//                                 (--profile: with a JS CPU profile of it, its functions named)
//   --timers (with --first-minute or --hitch)   setTimeout callbacks of 5 ms and more, and who set them
//   --load none,4g,slow           load timings with the network throttled
//   --shots 3km,1km,calle,babilonia   screenshots at fixed poses (PNG in bench/results),
//                                 to compare two builds by eye; --js "…" runs in the page first
// Scripts are named through source maps when the build has them
// (MAP_SOURCEMAPS=1 npm run build; MAP_PROFILE=1 also leaves it unminified).
// --build-dir <project dir> names those of a build served from elsewhere (--url).
//
// Every frame scenario first waits for the map to settle (tiles in, no new
// texture for 3 s, no card or budgeted work queued: chrome.mjs SETTLE).
//
// Results: bench/results/<date>T<time>-<commit>.json and .md (git-ignored). A
// scenario that started with the load average at --quiet (4.5: the owner's own apps keep this machine at ~2.5-3.3 idle) or more, or ended 2 over it, is marked noisy.
// On Windows so is one while whose measuring other programs used the card or
// the CPU as much (`others` in the result: mean, peak and the busiest of them).
import { execSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { adapterOf, chromePath, deviceFrom, idleChrome, launchChrome as launch, openPage, processesOf, sleep, waitForMap, waitHttp } from "./bench-map/chrome.mjs";
import { CAMERA } from "./bench-map/camera.mjs";
import { SCENARIOS } from "./bench-map/scenarios.mjs";
import { guard, killTree, shareBenchLock, track } from "./bench-map/guard.mjs";
import { LIMITS, LOAD_MEASURE, WATCH_LEAD, WINDOWS, machineLoad, otherServers, watchOthers } from "./bench-map/machine.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const PORT = Number(opt("port", 3056));
const BASE = opt("url", `http://localhost:${PORT}`);
// --quick: the inner loop's check (two WebGPU scenarios, shorter).
const QUICK = flag("quick");
// --against: a second build, measured in turns with --url's (A B A B).
const AGAINST = opt("against", null);
const SIDES = AGAINST ? [{ side: "A", url: BASE }, { side: "B", url: AGAINST }] : [{ url: BASE }];
// --shots: screenshots per scenario and variant (bench/results/shots/), to compare by eye.
const SHOTS = flag("shots");
// WebGPU only: the map lost its WebGL path on 2026-12-11. `--renderers webgl`
// (old commands) is let through as nothing: it runs WebGPU.
const ASKED = opt("renderers", "webgpu").split(",");
if (ASKED.includes("webgl")) console.log("--renderers webgl: the map has no WebGL path any more; measuring WebGPU");
const RENDERERS = [...new Set(ASKED.map(() => "webgpu"))];
const ONLY = opt("only", QUICK ? "jerusalen-1km,tormenta" : null)?.split(",");
const WARM = Number(opt("warm", QUICK ? 10 : 30));
const SECS = Number(opt("secs", QUICK ? 5 : 10));
// The whole run's wall-clock cap, and one scenario's (minutes).
const MAX_MINUTES = Number(opt("max-minutes", AGAINST ? 60 : 20));
const SCENARIO_MINUTES = Number(opt("scenario-minutes", 4));
// The year switch waits for the towns of 21 years to arrive: it has more.
const minutesOf = (sc) => (sc.kind === "switch" ? Number(opt("scenario-minutes", 12)) : SCENARIO_MINUTES);
// The longest wait for a year's towns (ms): B.arrive.
const ARRIVAL = 90000;
const RUNS = Number(opt("runs", AGAINST ? 3 : 1));
const THRESHOLD = Number(opt("threshold", 10));
const NAME = opt("name", null);
// Chrome for Testing (chrome.mjs chromePath; `npm run bench:chrome` installs
// it), or --chrome <binary> / $BENCH_CHROME. Resolved before anything is
// served, so a missing install fails at once; handed to the tools this runs
// through $BENCH_CHROME.
if (opt("chrome", null)) process.env.BENCH_CHROME = opt("chrome", null);
const CHROME = chromePath();
process.env.BENCH_CHROME = CHROME;
// --phone: a proxy for the iPhone 17 (chrome.mjs PHONE): its viewport at 3×,
// the low memory budget, the CPU slowed 4× (--throttle N), dynamic resolution.
const DEVICE = deviceFrom(args);
const WIDTH = DEVICE.width;
const HEIGHT = DEVICE.height;
const QUIET = Number(opt("quiet", LIMITS.quiet));
// Rounds of years in the year switch, and the heap growth over them (MB,
// first round to last, after a forced collection) --compare calls a leak.
const ROUNDS = Number(opt("rounds", 4));
const HEAP_GROWTH = Number(opt("heap-growth", 60));
// The memory budget (memory.ts): --memoria baja measures the phones' one on this machine.
const MEMORIA = opt("memoria", DEVICE.phone ? "baja" : null);
// Extra URL parameters (e.g. "post=0" or "brillo=0&suavizado=no"), and the sharpness held.
const PARAMS = opt("params", "");
// With --display (a real screen) the sharpness is left to the map's own
// dynamic resolution, as the owner sees it, unless --nitidez holds it: it
// was held at 1 there too, so a 4K screen at 150 % was measured with less
// than half its pixels (2026-12-24).
const NITIDEZ = opt("nitidez", DEVICE.phone || opt("display", null) ? null : "1");
// Ablation: each switch (URL parameters) run against the default.
const ABLATE = opt("ablate", null)?.split(",");
// The performance tools (scripts/bench-map/perf).
const TOOLS = {
  "first-minute": flag("first-minute") ? [flag("orbit") ? "orbit" : "still"] : null,
  probe: opt("probe", null)?.split(","),
  hitch: opt("hitch", null)?.split(","),
  load: opt("load", null)?.split(","),
  shots: opt("shots", null)?.split(","),
};
const TOOL = Object.keys(TOOLS).find((k) => TOOLS[k]);
if (flag("against") && (!AGAINST || AGAINST === BASE || TOOL || ABLATE || ["compare", "with", "save-baseline"].some(flag))) {
  console.error("--against <url> needs a second server's address, and goes with the scenarios only: not with a tool, --ablate, --compare or --save-baseline");
  process.exit(1);
}

// The Mac's baselines and this machine's are kept apart: a --save-baseline
// with no name writes bench/baseline.json there and its own file on Windows,
// and one kind never overwrites the other. Checked before anything runs.
const PLATFORM = WINDOWS ? "win32" : null;
const BASELINE = flag("save-baseline") ? opt("save-baseline", WINDOWS ? "bench/baseline-windows.json" : "bench/baseline.json") : null;
if (BASELINE && existsSync(BASELINE) && (JSON.parse(readFileSync(BASELINE, "utf8")).machine.platform ?? null) !== PLATFORM) {
  console.error(`${BASELINE} was measured on another kind of machine: give --save-baseline another name`);
  process.exit(1);
}
// On Windows the profiler's GPU time is that of the whole pass (PAGE, wholePass).
const WHOLE_PASS = WINDOWS && !flag("no-profiler");
const sh = (cmd) => {
  try {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

// --- The page side -----------------------------------------------------------
// Helpers in the page (B): go somewhere, pose the camera, orbit, measure.
const PAGE = `
window.B = (() => {
${CAMERA}  let orbiting = false, frames = null, last = 0, angle = 0, center = null, radius = 0, lift = 0;
  const step = (now) => {
    if (orbiting && center) {
      angle += (12 * Math.PI / 180) * (last ? (now - last) / 1000 : 0);
      const { camera, controls } = d();
      camera.position.set(center.x + radius * Math.cos(angle), center.y + lift, center.z + radius * Math.sin(angle));
      controls.update();
    }
    if (frames && last) frames.push(now - last);
    last = now;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  const B = {
    sleep,
    async fresh() { await sleep(300); },
    // The GPU time of the whole pass. The water copies the frame drawn so far,
    // for which three ends the render pass and begins it again with the same
    // two timestamps: the second start overwrites the first, and all that was
    // drawn before the copy goes untimed (plans/estudio/water.md, "The
    // seabed's copy"). Here the second half writes only its end.
    wholePass() {
      const be = d().renderer.backend;
      // A copy each: three hands every pass the same object, so a pass begun
      // in the middle of another would leave its own slots in it.
      const init = be.initTimestampQuery;
      be.initTimestampQuery = function (type, uid, descriptor) {
        init.call(this, type, uid, descriptor);
        const w = descriptor.timestampWrites;
        if (w) descriptor.timestampWrites = { querySet: w.querySet, beginningOfPassWriteIndex: w.beginningOfPassWriteIndex, endOfPassWriteIndex: w.endOfPassWriteIndex };
      };
      const copy = be.copyFramebufferToTexture;
      be.copyFramebufferToTexture = function (texture, context, rectangle) {
        const data = this.get(context);
        const w = data.currentPass && data.descriptor?.timestampWrites;
        if (w) data.descriptor.timestampWrites = { querySet: w.querySet, endOfPassWriteIndex: w.endOfPassWriteIndex };
        return copy.call(this, texture, context, rectangle);
      };
    },
    go,
    pose,
    posed: () => posed,
    orbit(on) {
      if (on) {
        const { camera, controls } = d();
        center = controls.target.clone();
        const off = camera.position.clone().sub(center);
        radius = Math.hypot(off.x, off.z);
        lift = off.y;
        angle = Math.atan2(off.z, off.x);
      }
      orbiting = on;
    },
    // Frame times, long animation frames and the profiler for 'secs' seconds.
    async measure(secs) {
      const start = performance.now();
      window.__loaf.length = 0;
      frames = [];
      const prof = [];
      for (let i = 0; i < secs; i++) {
        await sleep(1000);
        const p = mapa.bench?.();
        if (p) prof.push(JSON.parse(JSON.stringify(p)));
      }
      const f = frames;
      frames = null;
      const span = (performance.now() - start) / 1000;
      return { span, frames: f, loaf: B.loaf(start), prof, state: B.state() };
    },
    loaf(since) {
      const list = window.__loaf.filter((e) => e.startTime >= since);
      const scripts = {};
      for (const e of list) for (const s of e.scripts) {
        const k = [s.invokerType, s.invoker, s.sourceFunctionName || "", (s.sourceURL || "").split("/").pop() + ":" + s.sourceCharPosition].join(" | ");
        scripts[k] = (scripts[k] || 0) + s.duration;
      }
      return {
        count: list.length,
        total: list.reduce((a, e) => a + e.duration, 0),
        blocking: list.reduce((a, e) => a + e.blockingDuration, 0),
        longest: list.reduce((a, e) => Math.max(a, e.duration), 0),
        scripts: Object.entries(scripts).sort((a, b) => b[1] - a[1]).slice(0, 6),
      };
    },
    state() {
      const r = d().renderer;
      const m = r.info?.memory ?? {};
      const s = d().streams;
      return {
        renderer: r.isWebGPURenderer ? "webgpu" : "webgl",
        camDistM: Math.round(d().camera.position.distanceTo(d().controls.target) * 10000),
        heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
        gpuMemMB: m.total ? Math.round(m.total / 1e6) : null,
        geometries: m.geometries ?? null,
        textures: m.textures ?? null,
        tiles: s.fine.ready + "/" + s.fine.wanted + " fine, " + (s.ultra ? s.ultra.ready + "/" + s.ultra.wanted : "-") + " ultra",
      };
    },
    // A year set, and waited for until its towns are on the map: built and
    // swapped in, then their copies laid out in the models' list
    // (webgpu/models.ts driven.onPlaced), nothing more queued, and 1.5 s of
    // frames after it. At 30 E.C. that takes 10 to 12 s, longer on a busy PC:
    // a fixed wait closed before it (2026-12-23). 'copies' is the crowds and
    // whatever else moves, before and after (counted outside the window).
    async arrive(year, limit) {
      const { models, towns, work } = d();
      const copies = () => { try { const c = models.pollCheck(); return c.polled + c.driven; } catch { return null; } };
      const before = copies();
      const start = performance.now();
      let placed = 0;
      const off = models.driven.onPlaced(() => (placed = performance.now()));
      mapa.setYear(year);
      let idle = start, arrived = false;
      try {
        for (;;) {
          await sleep(100);
          const now = performance.now();
          const shown = towns.workStats().lastShownAt;
          if (towns.busy() || (work?.pending?.() ?? 0) > 0) idle = now;
          arrived = shown > start && placed > shown && now - placed >= 1500 && now - idle >= 500;
          // Nothing under way for 5 s: this year's towns are those there already.
          if (arrived || now - idle > 5000 || now - start > limit) break;
        }
      } finally {
        off();
      }
      const ms = Math.round(performance.now() - start);
      return { year, arrived, limitHit: !arrived && ms > limit, placedMs: arrived ? Math.round(placed - start) : null, ms, start, copies: () => [before, copies()] };
    },
    // The year switch: the longest freeze going -1000 → 30, then rounds of years.
    async yearSwitch(limit) {
      window.__loaf.length = 0;
      frames = [];
      const a = await B.arrive(30, limit);
      const f = frames;
      frames = null;
      const loaf = B.loaf(a.start);
      return { loaf, longestFrame: Math.max(...f), arrival: { ...a, start: undefined, copies: a.copies() } };
    },
    // The timeline dragged (mapa.scrub, as the slider): 10 years in 2 s, then
    // 15 s for the last to be built. The JS heap and GPU memory are sampled
    // every 100 ms: their peaks are what a phone must hold (iOS reloads a
    // tab that goes over its limit).
    async scrub() {
      const years = [-1000, -900, -700, -539, -400, -200, -4, 30, 50, 70];
      const heap = () => (performance.memory ? performance.memory.usedJSHeapSize : 0);
      const gpu = () => d().renderer.info?.memory?.total ?? 0;
      const before = { heap: heap(), gpu: gpu() };
      let peakHeap = before.heap, peakGpu = before.gpu;
      const t = setInterval(() => { peakHeap = Math.max(peakHeap, heap()); peakGpu = Math.max(peakGpu, gpu()); }, 100);
      const start = performance.now();
      window.__loaf.length = 0;
      for (const y of years) { (mapa.scrub ?? mapa.setYear)(y); await sleep(200); }
      await sleep(15000);
      clearInterval(t);
      const mb = (x) => Math.round(x / 1e6);
      return { beforeHeapMB: mb(before.heap), peakHeapMB: mb(peakHeap), afterHeapMB: mb(heap()), beforeGpuMB: mb(before.gpu), peakGpuMB: mb(peakGpu), longestTaskMs: Math.round(B.loaf(start).longest), state: B.state() };
    },
    // One round of years (the leak check); the heap is read after it by the
    // runner, once it has forced a collection.
    async yearRound(limit) {
      const missed = [];
      for (const y of [-1943, -1000, 30, -539, 50]) if (!(await B.arrive(y, limit)).arrived) missed.push(y);
      return { ...B.state(), ...(missed.length ? { missed } : {}) };
    },
  };
  return B;
})();`;

const waitQuiet = async () => {
  const until = Date.now() + 60 * 60 * 1000;
  for (let load = await machineLoad(); load.value >= QUIET && Date.now() < until; load = await machineLoad()) {
    process.stdout.write(`  waiting for a quiet machine (load ${load.text})\r`);
    await sleep(10000);
  }
  process.stdout.write(" ".repeat(60) + "\r");
};

// --- Statistics --------------------------------------------------------------
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : NaN);
const median = (list) => {
  const s = list.filter((x) => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const round = (x, n = 1) => (x == null || Number.isNaN(x) ? null : Number(x.toFixed(n)));

const summarize = (m) => {
  const f = [...m.frames].sort((a, b) => a - b);
  const mean = f.reduce((a, b) => a + b, 0) / Math.max(1, f.length);
  const parts = {};
  for (const p of m.prof) for (const [k, v] of Object.entries(p.parts ?? {})) (parts[k] ??= []).push(v);
  return {
    fps: round(f.length / m.span),
    frameMs: { mean: round(mean), p50: round(pct(f, 0.5)), p95: round(pct(f, 0.95)), p99: round(pct(f, 0.99)), over20: round((100 * f.filter((x) => x > 20).length) / Math.max(1, f.length), 0) },
    loaf: { perSecMs: round(m.loaf.total / m.span, 0), blockingPerSecMs: round(m.loaf.blocking / m.span, 0), count: m.loaf.count, longestMs: round(m.loaf.longest, 0), scripts: m.loaf.scripts.map(([k, v]) => [k, round(v / m.span, 0)]) },
    profiler: m.prof.length
      ? {
          gpuMs: round(median(m.prof.map((p) => p.gpuMs)), 2),
          draws: median(m.prof.map((p) => p.draws)),
          trisK: round(median(m.prof.map((p) => p.tris)) / 1000, 0),
          size: `${m.prof.at(-1).width}×${m.prof.at(-1).height}`,
          cpuMs: Object.fromEntries(
            Object.entries(parts)
              .map(([k, v]) => [k, round(median(v), 2)])
              .filter(([, v]) => v >= 0.05)
              .sort((a, b) => b[1] - a[1])
          ),
        }
      : null,
    state: m.state,
  };
};

// --- Running -----------------------------------------------------------------
async function main() {
  // One bench at a time on this machine, no orphans, a load ceiling (guard.mjs).
  await guard(args);
  const deadline = Date.now() + MAX_MINUTES * 60000;
  setTimeout(() => {
    console.error(`\nstopped: over --max-minutes ${MAX_MINUTES}`);
    process.exit(3);
  }, MAX_MINUTES * 60000).unref();
  const commit = sh("git rev-parse --short HEAD") || "unknown";
  const dirty = sh("git status --porcelain --untracked-files=no") ? "+dirty" : "";
  let server = null;
  if (!opt("url", null)) {
    if (flag("build")) execSync("npm run build", { stdio: "inherit" });
    // Something already there would be measured instead (an old build whose chunks are gone hangs at «Cargando»).
    if (await waitHttp(`${BASE}/`, 500)) throw new Error(`port ${PORT} is taken: stop that server or pass --url`);
    // The build is a static export (out/), served as Cloudflare serves it:
    // wrangler dev with the same headers and Worker (wrangler.jsonc). Run
    // directly, not through npx: killing npx left the server running. Never
    // the .env (the ElevenLabs key) as a Worker binding.
    server = track(
      spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", String(PORT)], {
        stdio: "ignore",
        env: { ...process.env, CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false" },
      })
    );
    if (!(await waitHttp(`${BASE}/estudio/mapa`, 30000))) throw new Error(`no server on ${BASE}`);
  }
  for (const { url } of AGAINST ? SIDES : []) if (!(await waitHttp(`${url}/estudio/mapa`, 5000))) throw new Error(`no server on ${url}`);
  // One Chrome for the run, a fresh tab per scenario (--fresh-chrome: a
  // new Chrome each time). After a few WebGPU pages in one browser the next
  // one's adapter request could hang: a scenario that fails starts a new
  // Chrome. Each on a port of its own (the last one may still hold its port
  // a moment), and tried again if it doesn't answer (a slow start on a busy
  // machine).
  let chrome = null;
  let launches = 0;
  const startChrome = async () => {
    if (chrome && !flag("fresh-chrome")) return chrome;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await launchChrome();
      } catch (e) {
        await stopChrome();
        if (attempt === 2) throw e;
      }
    }
  };
  const launchChrome = async () => {
    chrome = await launch({ port: PORT + 1000 + (launches++ % 100), width: WIDTH, height: HEIGHT, headed: flag("headed"), uncapped: flag("uncapped"), chrome: CHROME });
    return chrome;
  };
  const stopChrome = async () => {
    if (!chrome) return;
    const c = chrome;
    chrome = null;
    await c.stop();
  };
  const cleanup = () => {
    // Only while they run: Windows may have given a finished one's number to another process.
    const running = (p) => p?.pid && (!WINDOWS || (p.exitCode === null && p.signalCode === null));
    if (running(chrome?.proc)) killTree(chrome.proc.pid, "SIGKILL");
    if (running(server)) killTree(server.pid);
  };
  try {
    if (TOOL) return await runTool(commit + dirty);
    const { version } = await startChrome();
    const machine = {
      date: new Date().toISOString(),
      ...(NAME ? { name: NAME } : {}),
      commit: commit + dirty,
      url: BASE,
      against: AGAINST ?? undefined,
      params: PARAMS || undefined,
      nitidez: NITIDEZ,
      chrome: version.Browser,
      load: (await machineLoad()).list,
      ...(WINDOWS ? { platform: PLATFORM, loadMeasure: LOAD_MEASURE, ...(WHOLE_PASS ? { gpuTime: "whole pass" } : {}) } : {}),
      // Other servers on 30xx share the machine (another agent's map, the owner's dev server).
      servers: otherServers(PORT),
      gpu: null,
      warm: WARM,
      secs: SECS,
      size: `${WIDTH}×${HEIGHT}${DEVICE.dpr > 1 ? ` at ${DEVICE.dpr}×` : ""}`,
      uncapped: flag("uncapped"),
      quiet: QUIET,
      profiler: !flag("no-profiler"),
      memoria: MEMORIA ?? "auto",
      phone: DEVICE.phone || undefined,
      throttle: DEVICE.throttle > 1 ? DEVICE.throttle : undefined,
    };
    const results = [];
    mkdirSync("bench/results", { recursive: true });
    const stem = `bench/results/${machine.date.slice(0, 16).replace(":", "")}-${NAME ? `${NAME.replace(/[^\w.-]+/g, "_")}-` : ""}${commit}${dirty}`;
    // After every scenario: a run cut short keeps what it measured.
    const save = () => writeFileSync(`${stem}.json`, JSON.stringify({ machine, results }, null, 2));
    const scenarios = SCENARIOS.filter((s) => !ONLY || ONLY.includes(s.id));
    const variants = ABLATE ? ["", ...ABLATE] : [""];
    if (ABLATE) machine.ablate = ABLATE;
    // Runs interleaved (each round goes through every scenario and renderer),
    // so a busy spell on the machine doesn't land on one of them only.
    for (let run = 0; run < RUNS; run++)
      for (const variant of variants)
      for (const sc of scenarios.filter((s) => !ABLATE || !s.kind))
        for (const renderer of RENDERERS)
        for (const { side, url } of SIDES) {
          // Nothing comes between the two halves of a pair (--against).
          if (side !== "B") {
            await shareBenchLock(args, () => idleChrome(chrome));
            if (flag("wait-quiet")) await waitQuiet();
            if (Date.now() > deadline - SIDES.length * SCENARIO_MINUTES * 60000) {
              console.log(`SKIPPED ${sc.id}: not enough of --max-minutes ${MAX_MINUTES} left`);
              (machine.skipped ??= []).push(`${sc.id}${RUNS > 1 ? ` #${run + 1}` : ""}`);
              break;
            }
          }
          const before = await machineLoad();
          const loadStart = before.value;
          const label = `${sc.id} ${renderer}${variant ? ` ${variant}` : ""}${RUNS > 1 ? ` #${run + 1}` : ""}${side ? ` ${side}` : ""}`;
          process.stdout.write(`${label.padEnd(36)} load ${before.text} … `);
          const page = await openPage(await startChrome(), WIDTH, HEIGHT, DEVICE);
          let out;
          // The page's errors (an exception, a console error, a lost GPU device), kept with the result.
          const errors = [];
          let settle = null;
          let posed = null;
          let others = null;
          // Runs the measuring itself (Windows: watching what other programs
          // use of the card and the CPU meanwhile, machine.mjs watchOthers).
          const measuring = async (run) => {
            const watch = watchOthers(track);
            if (!watch) return run();
            await sleep(WATCH_LEAD);
            const was = await processesOf(chrome).catch(() => null);
            watch.begin();
            const from = Date.now();
            try {
              return await run();
            } finally {
              const to = Date.now();
              const now = await processesOf(chrome).catch(() => null);
              // The last second's reading comes a moment after it.
              await sleep(300);
              others = watch.stop(from, to, now?.pids ?? new Set(), now && was ? now.cpuMs - was.cpuMs : null);
              if (!now) others.gpu = others.busiest = null; // which are ours isn't known
            }
          };
          page.listeners.push((msg) => {
            if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.exception?.description?.split("\n")[0] ?? msg.params.exceptionDetails.text);
            else if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "warning")) errors.push(`${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200)}`);
          });
          // A scenario that hangs is given up after --scenario-minutes.
          let timer = 0;
          const limit = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(`over --scenario-minutes ${minutesOf(sc)}`)), minutesOf(sc) * 60000)));
          // The rounds of years stop in time for this scenario's cap and the run's
          // (half of what is left of it when the other build's turn follows).
          const opened = Date.now();
          const roundsEnd = Math.min(opened + minutesOf(sc) * 60000, side === "A" ? (opened + deadline) / 2 : deadline) - 30000;
          let failed = false;
          // Where a scenario was when it failed or hung, kept with its error.
          let step = "navigate";
          try {
            await Promise.race([limit, (async () => {
            const debugParam = flag("no-profiler") ? "medir" : "depurar";
            // reposo=0: every frame drawn, so a still view is timed as before idle frames (scene.ts).
            await page.send("Page.navigate", { url: `${url}/estudio/mapa?${renderer}${NITIDEZ ? `&nitidez=${NITIDEZ}` : ""}&reposo=0&${debugParam}${MEMORIA ? `&memoria=${MEMORIA}` : ""}${PARAMS ? `&${PARAMS}` : ""}${variant ? `&${variant}` : ""}` });
            step = "wait for window.mapa";
            await waitForMap(page);
            await page.eval(PAGE);
            step = "WebGPU adapter";
            if (!machine.gpu) {
              machine.gpu = await adapterOf(page);
              if (WINDOWS) process.stdout.write(`adapter: ${machine.gpu} … `);
            }
            if (WHOLE_PASS) await page.eval(`B.wholePass()`);
            step = "setup";
            if (opt("pose-secs", null)) await page.eval(`window.__poseLimit = ${Number(opt("pose-secs")) * 1000}`);
            await page.eval(`(async () => { ${sc.setup} })()`);
            // Scenarios posed by hand (camera.mjs pose): whether the camera came to rest, and where.
            posed = await page.eval(`B.posed()`);
            if (posed && !posed.settled) console.log(`  the pose never came to rest: ${JSON.stringify(posed)}`);
            step = "settle";
            // Tiles in, textures made, cards and budgeted work done: what is measured is the steady state.
            // The owner's PC needs over the 30 s that do on the Mac when others use it
            // (cold shaders): it was timed while still building.
            // (A pose that hit its limit has waited long enough for the same things.)
            settle = await page.eval(`window.__settle(3000, ${posed?.settled === false ? 5000 : WINDOWS ? 90000 : 30000})`);
            if (!settle.settled) console.log(`  not settled after ${settle.ms} ms: ${JSON.stringify(settle)}`);
            const got = await page.eval(`window.mapa.scene.debug().renderer.isWebGPURenderer ? "webgpu" : "webgl"`);
            if (got !== renderer) throw new Error(`asked for ${renderer}, got ${got}`);
            if (sc.kind === "scrub") {
              out = { scrub: await measuring(() => page.eval(`B.scrub()`)) };
            } else if (sc.kind === "switch") {
              const f = await measuring(() => page.eval(`B.yearSwitch(${ARRIVAL})`));
              if (!f.arrival.arrived) console.log(`  the towns of 30 E.C. were never seen to arrive (${f.arrival.ms} ms): the freeze is not the switch's`);
              // Rounds of years, the heap read after a forced collection
              // (usedJSHeapSize alone counts garbage not yet collected).
              const rounds = [];
              let longest = 0;
              for (let i = 0; i < ROUNDS; i++) {
                // Fewer rounds rather than none: the cap would drop the whole scenario.
                if (Date.now() + Math.max(longest * 1.3, 60000) > roundsEnd) {
                  console.log(`  ${i} of ${ROUNDS} rounds of years: no time left for more (--scenario-minutes, --max-minutes)`);
                  break;
                }
                const from = Date.now();
                step = `round ${i + 1} of years`;
                const state = await page.eval(`B.yearRound(${ARRIVAL})`);
                longest = Math.max(longest, Date.now() - from);
                await page.send("HeapProfiler.collectGarbage");
                await sleep(500);
                state.heapGcMB = await page.eval(`performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null`);
                rounds.push(state);
              }
              out = {
                arrival: f.arrival,
                freeze: { longestFrameMs: round(f.longestFrame, 0), longestTaskMs: round(f.loaf.longest, 0), blockingMs: round(f.loaf.blocking, 0), count: f.loaf.count, scripts: f.loaf.scripts.map(([k, v]) => [k, round(v, 0)]) },
                rounds,
              };
            } else {
              // --shots: the same still pose for every variant (settled), then one
              // frame a second into the orbit (what TRAA/TAAU do to motion).
              const shot = async (name) => {
                const { data } = await page.send("Page.captureScreenshot", { format: "png" });
                mkdirSync("bench/results/shots", { recursive: true });
                writeFileSync(`bench/results/shots/${sc.id}-${(variant || "default").replace(/[^a-z0-9.=]+/gi, "_")}-${name}.png`, Buffer.from(data, "base64"));
              };
              if (SHOTS) {
                await page.eval(`B.sleep(4000)`);
                await shot("still");
                if (sc.motion !== "still") {
                  await page.eval(`B.orbit(true)`);
                  await page.eval(`B.sleep(1000)`);
                  await shot("moving");
                  await page.eval(`B.orbit(false)`);
                }
              }
              step = "warm and measure";
              if (sc.motion !== "still") await page.eval(`B.orbit(true)`);
              await page.eval(`B.sleep(${WARM * 1000})`);
              out = summarize(await measuring(() => page.eval(`B.measure(${SECS})`)));
              // The card's clock while measured (Windows): it follows the work, and at
              // a lower clock the same frame takes longer.
              if (others?.clockMHz) out.gpuClockMHz = others.clockMHz;
              // Which post effects ran (package 5's ablation: a gated effect prices at ~0 where it was idle).
              out.post = await page.eval(`(() => { const p = mapa.scene.debug().post?.debug(); return p ? { bloom: p.bloomOn, rays: +p.rays.toFixed(2), shimmer: +p.shimmer.toFixed(2), ao: p.aoOn, film: +p.film.toFixed(2), scale: p.passScale, upscale: p.upscale, warming: mapa.scene.debug().post?.warming, shadowSkips: mapa.scene.debug().shadows?.skipped } : null; })()`).catch(() => null);
            }
            // Nothing was drawn from the moment the graphics device was lost.
            const lost = await page.eval(`window.__deviceLost ?? null`);
            if (lost) throw new Error(`the graphics device was lost, the times are of an empty map: ${lost}`);
            // A budgeted task that threw (a town that never got built) fails the run.
            const workFailed = await page.eval(`window.mapa.scene.debug().work?.report?.().failed ?? []`);
            if (workFailed.length) {
              out.workFailed = workFailed;
              process.exitCode = 1;
              console.log(`  FAILED budgeted tasks: ${workFailed.slice(0, 3).join(" | ")}`);
            }
            })()]);
          } catch (e) {
            if (e.fatal) throw e; // software drawing: every other scenario would fail the same way
            // What the page showed (e.g. the map's own «no pudo preparar los gráficos»).
            const shown = await Promise.race([page.eval(`document.body?.innerText.replace(/\\s+/g, " ").slice(0, 200)`).catch(() => null), sleep(3000).then(() => "(page did not answer)")]);
            out = { error: String(e.message ?? e), step, shown };
            failed = true;
          } finally {
            clearTimeout(timer);
            await page.close();
            if (failed || flag("fresh-chrome")) await stopChrome();
          }
          // On Windows the load is read at once, not over a minute: let this tab's own work end first.
          if (WINDOWS) await sleep(1500);
          const after = await machineLoad();
          const loadEnd = after.value;
          // The bench's own Chrome lifts the load by about one while it runs,
          // so the end is allowed more: noisy is someone else's work.
          // On Windows a map that never settled counts as noisy too: it was still building.
          // And there, whoever used the card or the CPU while it was measured: on
          // the mean over the window, or on one second of it well over the limit.
          const disturbed = !!others && (others.gpu?.mean >= QUIET || others.gpu?.peak >= QUIET + LIMITS.rise || others.cpu >= QUIET);
          const noisy = disturbed || loadStart >= QUIET || loadEnd >= QUIET + LIMITS.rise || (WINDOWS && settle?.settled === false) || posed?.settled === false || out.arrival?.arrived === false;
          results.push({ scenario: sc.id, label: sc.label, renderer, run, ...(side ? { side } : {}), ...(variant ? { variant } : {}), settleMs: settle?.ms, settled: settle?.settled, ...(posed ? { posed } : {}), load: [round(loadStart, 2), round(loadEnd, 2)], ...(WINDOWS ? { loadCpuGpu: [before.list, after.list], others } : {}), noisy, ...out, ...(errors.length ? { errors: [...new Set(errors)].slice(0, 10) } : {}) });
          save();
          if (others) process.stdout.write(`${othersText(others)} … `);
          if (errors.length) console.log(`  page errors: ${[...new Set(errors)].slice(0, 3).join(" | ")}`);
          console.log(out.error ? `error: ${out.error} (at: ${out.step}; page: ${out.shown})` : out.scrub ? `peak heap ${out.scrub.peakHeapMB} MB, GPU ${out.scrub.peakGpuMB} MB` : out.fps != null ? `${out.fps} fps, mean ${out.frameMs.mean} ms, p95 ${out.frameMs.p95}${noisy ? " (noisy)" : ""}` : `longest frame ${out.freeze.longestFrameMs} ms, longest task ${out.freeze.longestTaskMs} ms, ${arrivalText(out.arrival)}${noisy ? " (noisy)" : ""}`);
        }
    await stopChrome();
    // The machine's load at the end too: what the numbers were measured under.
    machine.loadEnd = (await machineLoad()).list;
    const report = { machine, results };
    save();
    const md = markdown(report) + (AGAINST ? `\n${pairs(report)}` : "");
    writeFileSync(`${stem}.md`, md);
    console.log(`\n${md}\nWritten ${stem}.json and .md`);
    if (flag("save-baseline")) {
      // --save-baseline bench/baseline-uncapped.json keeps another configuration's.
      const file = BASELINE;
      mkdirSync("bench", { recursive: true });
      writeFileSync(file, JSON.stringify(slim(report), null, 2) + "\n");
      console.log(`Written ${file}`);
    }
    if (ABLATE) {
      const abl = ablation(results);
      writeFileSync(`${stem}-ablation.md`, abl);
      console.log(`\n${abl}`);
    }
    const against = opt("compare", null);
    if (against && compare(JSON.parse(readFileSync(against, "utf8")), report)) process.exitCode = 1;
  } finally {
    cleanup();
  }
}

// The committed baseline keeps the numbers, not the scripts' names.
const slim = (report) => ({
  machine: report.machine,
  results: report.results.map(({ loaf, ...r }) => ({ ...r, ...(loaf ? { loaf: { perSecMs: loaf.perSecMs, longestMs: loaf.longestMs } } : {}), ...(r.freeze ? { freeze: { ...r.freeze, scripts: undefined } } : {}) })),
});

// What other programs used while a scenario was measured (Windows).
const othersText = (o) => `others: GPU ${o.gpu ? `${o.gpu.mean} %, peak ${o.gpu.peak}` : "not read"}${o.busiest ? ` (${o.busiest.name} ${o.busiest.gpu} %)` : ""}, CPU ${o.cpu ?? "?"} %`;
const arrivalText = (a) => (a.arrived ? `towns in after ${round(a.placedMs / 1000)} s (moving copies ${a.copies.join(" → ")})` : `TOWNS NOT SEEN TO ARRIVE in ${round(a.ms / 1000)} s${a.limitHit ? " (limit hit)" : " (nothing under way)"}`);

function markdown({ machine, results }) {
  const title = (r) => `${r.scenario}${r.variant ? ` ${r.variant}` : ""}${r.side ? ` ${r.side}` : ""}`;
  const lines = [
    `Map benchmark ${machine.name ? `«${machine.name}» (${machine.url}${machine.against ? ` and ${machine.against}` : ""}) ` : ""}${machine.date.slice(0, 16)}, ${machine.commit}, ${machine.chrome}, ${machine.gpu ?? "?"}, load ${machine.load.join(" ")}${machine.loadEnd ? ` → ${machine.loadEnd.join(" ")}` : ""}${machine.servers.length ? `, other servers: ${machine.servers.join("; ")}` : ""}. ${machine.size} ${machine.phone ? `(phone proxy, CPU ÷${machine.throttle})` : "at 1×"}${machine.uncapped ? ", uncapped" : ""}${machine.profiler ? "" : ", no profiler"}, warm-up ${machine.warm} s, measured ${machine.secs} s, noisy from load ${machine.quiet}${machine.loadMeasure ? ` (load: ${machine.loadMeasure}; above, CPU then GPU)` : ""}${machine.gpuTime ? ", GPU ms of the whole pass" : ""}${machine.memoria && machine.memoria !== "auto" ? `, memoria ${machine.memoria}` : ""}.`,
    "",
    "| Scenario | Renderer | fps | mean | p50 | p95 | p99 | >20 ms | LoAF ms/s | longest | GPU ms | CPU parts (ms) | draws | tris | GPU MB | heap MB | load |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const r of results) {
    if (r.error) {
      lines.push(`| ${title(r)} | ${r.renderer} | error: ${r.error} |`);
      continue;
    }
    const load = `${r.load[0]}${r.noisy ? " noisy" : ""}${r.others ? `; ${othersText(r.others)}` : ""}`;
    if (r.scrub) {
      const x = r.scrub;
      lines.push(`| ${title(r)} | ${r.renderer} | JS heap ${x.beforeHeapMB} → peak ${x.peakHeapMB} → ${x.afterHeapMB} MB; GPU ${x.beforeGpuMB} → peak ${x.peakGpuMB} MB; longest task ${x.longestTaskMs} ms |||||||||||||| ${load} |`);
      continue;
    }
    if (r.freeze) {
      const mem = r.rounds.map((x) => (x.gpuMemMB != null ? `${x.gpuMemMB} MB` : `${x.geometries} geometries, ${x.textures} textures`)).join(" → ");
      lines.push(`| ${title(r)} | ${r.renderer} | ${r.arrival ? `${arrivalText(r.arrival)}; ` : ""}longest frame ${r.freeze.longestFrameMs} ms, longest task ${r.freeze.longestTaskMs} ms, blocking ${r.freeze.blockingMs} ms; after each round of years: ${mem}, ${r.rounds.some((x) => x.missed) ? `YEARS NOT SEEN TO ARRIVE: ${r.rounds.map((x) => x.missed?.join(" ") ?? "-").join(" → ")}, ` : ""}heap ${r.rounds.map((x) => x.heapMB).join(" → ")} MB, after a collection ${r.rounds.map((x) => x.heapGcMB ?? "?").join(" → ")} MB |||||||||||||| ${load} |`);
      continue;
    }
    const p = r.profiler;
    const parts = p ? Object.entries(p.cpuMs).slice(0, 4).map(([k, v]) => `${k} ${v}`).join(", ") : "";
    lines.push(`| ${title(r)} | ${r.renderer} | ${r.fps} | ${r.frameMs.mean} | ${r.frameMs.p50} | ${r.frameMs.p95} | ${r.frameMs.p99} | ${r.frameMs.over20}% | ${r.loaf.perSecMs} | ${r.loaf.longestMs} | ${p?.gpuMs ?? ""} | ${parts} | ${p?.draws ?? ""} | ${p ? `${p.trisK}k` : ""} | ${r.state.gpuMemMB ?? ""} | ${r.state.heapMB ?? ""} | ${load} |`);
  }
  const clocks = results.filter((r) => r.gpuClockMHz);
  if (clocks.length) lines.push("", `GPU clock while measured (MHz): ${clocks.map((r) => `${title(r)} ${r.gpuClockMHz}`).join(", ")}. The clock follows the work: frames held to 60 a second run at a low one, so compare GPU ms only at like clocks, or measure with --uncapped.`);
  // Runs of one scenario seen from different distances don't add up to one figure.
  const views = new Map();
  for (const r of results) if (r.state?.camDistM != null) views.set(r.scenario, [...(views.get(r.scenario) ?? []), r]);
  for (const [id, list] of views) if (list.some((r) => !sameView(list[0], r))) lines.push("", `DIFFERENT VIEWS of ${id} in this run: ${list.map(viewText).join("; ")}.`);
  if (machine.skipped) lines.push("", `NOT RUN, --max-minutes was over: ${machine.skipped.join(", ")}.`);
  const lost = results.filter((r) => r.posed && !r.posed.settled);
  if (lost.length) lines.push("", `The camera's pose never came to rest (limit hit): ${lost.map((r) => `${r.scenario} #${r.run + 1}, ${viewText(r)}`).join("; ")}.`);
  const top = results.filter((r) => r.loaf?.scripts?.length && r.loaf.perSecMs > 50);
  if (top.length) {
    lines.push("", "Long animation frames, by script (ms a second):");
    for (const r of top) lines.push(`- ${r.scenario} ${r.renderer}: ${r.loaf.scripts.map(([k, v]) => `${v} ${k}`).join("; ")}`);
  }
  return lines.join("\n") + "\n";
}

// Whether two runs drew the same view: times of different ones compare
// nothing (the street from 126 m against 68 m, 2026-12-23). The distance may
// differ by 2 m or 2 %, the fine tiles the view asks for by 3 or a quarter
// (12 to 14 from 68 m, 4 or 5 from 126). How many are in ("53/14": the first
// figure) depends on the load too, 24 to 40 at one camera on a busy PC: said, not refused.
const fineTiles = (r, n) => Number(/^(\d+)\/(\d+)/.exec(r.state?.tiles ?? "")?.[n] ?? NaN);
const viewText = (r) => `${r.state?.camDistM} m, ${r.state?.tiles}`;
const near = (x, y, least, share) => x == null || y == null || Number.isNaN(x) || Number.isNaN(y) || Math.abs(x - y) <= Math.max(least, share * Math.max(x, y));
const sameView = (a, b) => near(a.state?.camDistM, b.state?.camDistM, 2, 0.02) && near(fineTiles(a, 2), fineTiles(b, 2), 3, 0.25);
const tilesNote = (list) => {
  const n = list.map((r) => fineTiles(r, 1)).filter((x) => !Number.isNaN(x));
  return n.length && !near(Math.min(...n), Math.max(...n), 5, 0.25) ? `FINE TILES DIFFER: ${n.join(", ")} in` : "";
};

// Worse by more than THRESHOLD % and 0.5 ms: frame time (mean, p95) and,
// since frames held to 60 a second all read 16.7 ms, the CPU parts' sum and
// the GPU time too (with the profiler).
function compare(base, now) {
  const key = (r) => `${r.scenario} ${r.renderer}${r.variant ? ` ${r.variant}` : ""}`;
  const metrics = {
    mean: (r) => r.frameMs.mean,
    p95: (r) => r.frameMs.p95,
    cpu: (r) => (r.profiler ? round(Object.values(r.profiler.cpuMs).reduce((a, b) => a + b, 0), 2) : null),
    gpu: (r) => r.profiler?.gpuMs ?? null,
  };
  // With --runs N each scenario has N results: their median per metric.
  const byKey = (results) => {
    const groups = new Map();
    for (const r of results.filter((x) => x.frameMs)) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
    return new Map(
      [...groups].map(([k, list]) => [k, { list, noisy: list.some((x) => x.noisy), n: list.length, ...Object.fromEntries(Object.entries(metrics).map(([m, get]) => [m, median(list.map(get))])) }])
    );
  };
  const old = byKey(base.results);
  let regressions = 0;
  let refused = 0;
  console.log(`\nAgainst ${base.machine.name ? `«${base.machine.name}», ` : ""}${base.machine.commit} (${base.machine.date.slice(0, 16)}, load ${base.machine.load?.join(" ")}):`);
  // Frames held to 60 against uncapped ones, or with the profiler against without, compare nothing.
  for (const k of ["uncapped", "profiler", "memoria", "nitidez", "phone", "throttle", "gpu", "gpuTime"]) if ((base.machine[k] ?? null) !== (now.machine[k] ?? null)) console.log(`  warning: ${k} differs (baseline ${base.machine[k]}, now ${now.machine[k]})`);
  for (const [k, r] of byKey(now.results)) {
    const b = old.get(k);
    if (!b) continue;
    // Every run of both sides, not the medians: one run of three may be the odd one.
    if ([...b.list, ...r.list].some((x) => !sameView(b.list[0], x))) {
      refused++;
      const seen = (list) => [...new Set(list.map(viewText))].join("; ");
      console.log(`  ${k.padEnd(34)} DIFFERENT VIEW, not compared: ${seen(b.list)} → ${seen(r.list)}`);
      continue;
    }
    const cells = Object.keys(metrics).flatMap((m) => {
      const was = b[m];
      const is = r[m];
      if (was == null || is == null) return [];
      const d = is - was;
      const worse = d > 0.5 && d / was > THRESHOLD / 100;
      // The GPU figure is the last frame's sum of pass timestamps, which
      // overlap on Apple's tile-based GPUs: an upper bound, flagged but never
      // a failure on its own (plans/performance-assessment.md).
      if (worse && m !== "gpu") regressions++;
      return [`${m} ${was} → ${is} ms${worse ? (m === "gpu" ? " higher (upper bound)" : " REGRESSION") : ""}`];
    });
    const tiles = tilesNote([...b.list, ...r.list]);
    console.log(`  ${k.padEnd(34)} ${cells.join(", ")}${r.n > 1 ? ` (median of ${r.n})` : ""}${r.noisy || b.noisy ? " (noisy)" : ""}${tiles ? ` (${tiles})` : ""}`);
  }
  // The year switch: the heap after a collection should stay flat over the
  // rounds (a leak grows it every round, whatever the baseline did). From the
  // second round: the first still takes in first loads (models, plans by year).
  for (const r of now.results) {
    const heaps = r.rounds?.slice(1).map((x) => x.heapGcMB).filter((x) => x != null);
    if (!heaps || heaps.length < 2) continue;
    const growth = heaps.at(-1) - heaps[0];
    const leak = growth > HEAP_GROWTH;
    if (leak) regressions++;
    console.log(`  ${key(r).padEnd(34)} heap after a collection ${heaps.join(" → ")} MB (${growth >= 0 ? "+" : ""}${growth})${leak ? ` LEAK (over ${HEAP_GROWTH} MB)` : ""}`);
  }
  if (regressions) console.log(`${regressions} regression(s) over ${THRESHOLD} %`);
  if (refused) console.log(`${refused} row(s) not compared: the runs drew different views. Measure them again (a baseline from before 2026-12-23 may hold the street's old pose).`);
  return regressions + refused > 0;
}

// --against: B less A in each pair (run after run, side by side), and the
// median of those: what others did to the machine is in both halves. A pair
// with an error or two different views is named, and left out.
function pairs({ machine, results }) {
  const metrics = {
    "mean ms": (r) => r.frameMs?.mean,
    "p95 ms": (r) => r.frameMs?.p95,
    "CPU parts ms": (r) => (r.profiler ? Object.values(r.profiler.cpuMs).reduce((a, b) => a + b, 0) : null),
    "GPU ms": (r) => r.profiler?.gpuMs,
    draws: (r) => r.profiler?.draws,
    "longest frame ms": (r) => r.freeze?.longestFrameMs,
    "longest task ms": (r) => r.freeze?.longestTaskMs ?? r.scrub?.longestTaskMs,
    "peak heap MB": (r) => r.scrub?.peakHeapMB,
    "GPU MB": (r) => r.scrub?.peakGpuMB ?? r.rounds?.at(-1)?.gpuMemMB ?? r.state?.gpuMemMB,
  };
  const signed = (x) => `${x > 0 ? "+" : ""}${round(x, 2)}`;
  const middle = (list) => {
    const s = [...list].sort((a, b) => a - b);
    return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
  };
  const lines = [`In pairs: B (${machine.against}) less A (${machine.url}); + is more in B.`, "", "| Scenario | | A, median | B less A, pair by pair | median of these |", "|---|---|---|---|---|"];
  const out = [];
  for (const id of new Set(results.map((r) => r.scenario))) {
    const good = [];
    for (const run of new Set(results.filter((r) => r.scenario === id).map((r) => r.run))) {
      const [a, b] = ["A", "B"].map((side) => results.find((r) => r.scenario === id && r.run === run && r.side === side));
      const why = !a || !b ? "half of it is missing" : a.error || b.error ? `error: ${a.error ?? b.error}` : a.arrival?.arrived === false || b.arrival?.arrived === false ? "the towns were not seen to arrive" : !sameView(a, b) ? `DIFFERENT VIEW, ${viewText(a)} → ${viewText(b)}` : null;
      if (why) out.push(`- ${id} #${run + 1} left out: ${why}`);
      else good.push([a, b]);
      if (!why && tilesNote([a, b])) out.push(`- ${id} #${run + 1}: ${tilesNote([a, b])}`);
      if (!why && (a.noisy || b.noisy)) out.push(`- ${id} #${run + 1} noisy (${[a, b].filter((r) => r.noisy).map((r) => `${r.side}: load ${r.load.join(" → ")}${r.others ? `, ${othersText(r.others)}` : ""}`).join("; ")})`);
    }
    for (const [name, get] of Object.entries(metrics)) {
      const both = good.map(([a, b]) => [get(a), get(b)]).filter(([a, b]) => a != null && b != null);
      if (!both.length) continue;
      const change = both.map(([a, b]) => b - a);
      lines.push(`| ${id} | ${name} | ${round(middle(both.map(([a]) => a)), 2)} | ${change.map(signed).join(", ")} | ${signed(middle(change))} |`);
    }
    if (!good.length) process.exitCode = 1; // nothing to say about it
  }
  return [...lines, ...(out.length ? ["", ...out] : [])].join("\n") + "\n";
}

// --ablate: each switch against the default, the medians over --runs.
function ablation(results) {
  const groups = new Map();
  for (const r of results.filter((x) => x.frameMs)) {
    const k = `${r.scenario} ${r.renderer}`;
    const g = groups.get(k) ?? new Map();
    groups.set(k, g);
    g.set(r.variant ?? "", [...(g.get(r.variant ?? "") ?? []), r]);
  }
  const lines = ["Ablation (median over runs; change against the default; negative = the switch saves that much):", "", "| Scenario | Switch | runs | mean ms | Δ mean | p95 ms | Δ p95 | fps | load |", "|---|---|---|---|---|---|---|---|---|"];
  for (const [k, g] of groups) {
    const stat = (list) => ({ mean: median(list.map((r) => r.frameMs.mean)), p95: median(list.map((r) => r.frameMs.p95)), fps: median(list.map((r) => r.fps)), load: median(list.map((r) => r.load[0])) });
    const base = g.has("") ? stat(g.get("")) : null;
    for (const [v, list] of g) {
      const x = stat(list);
      const d = (a, b) => (base ? `${a - b >= 0 ? "+" : ""}${round(a - b, 2)}` : "");
      lines.push(`| ${k} | ${v || "default"} | ${list.length} | ${x.mean} | ${v ? d(x.mean, base?.mean) : ""} | ${x.p95} | ${v ? d(x.p95, base?.p95) : ""} | ${x.fps} | ${x.load} |`);
    }
  }
  return lines.join("\n") + "\n";
}

// The performance tools (scripts/bench-map/perf), each a process of its own
// against the server this run serves; their JSON and a summary go to
// bench/results/.
async function runTool(commit) {
  const { show: showFirstMinute, summary } = await import("./bench-map/perf/fmshow.mjs");
  const stem = `bench/results/${new Date().toISOString().slice(0, 16).replace(":", "")}-${commit}-${TOOL}`;
  mkdirSync("bench/results", { recursive: true });
  const env = { ...process.env, BENCH_BUILD: opt("build-dir", process.env.BENCH_BUILD ?? process.cwd()) };
  const params = `${MEMORIA && !DEVICE.phone ? `&memoria=${MEMORIA}` : ""}${PARAMS ? `&${PARAMS}` : ""}`;
  const device = [...(DEVICE.phone ? ["--phone"] : []), ...(opt("throttle", null) ? ["--throttle", opt("throttle")] : []), ...(opt("display", null) ? ["--display", opt("display")] : [])];
  const renderer = opt("renderers", "webgpu").split(",")[0];
  const run = (script, extra) => {
    // Under this run's lock (BENCH_LOCK_PID, in env), killed past --scenario-minutes.
    const r = spawnSync(process.execPath, [`scripts/bench-map/perf/${script}`, "--url", BASE, "--renderer", renderer, ...(params ? ["--params", params] : []), ...device, ...extra], { stdio: "inherit", env, timeout: SCENARIO_MINUTES * 60000 + 120000, killSignal: "SIGTERM" });
    if (r.status) {
      console.log(`${script} exited ${r.status}`);
      process.exitCode = r.status;
    }
  };
  const md = [`${TOOL} ${new Date().toISOString().slice(0, 16)}, ${commit}, ${renderer}${DEVICE.phone ? `, phone proxy (402×874 at 3×, memoria baja, CPU ÷${DEVICE.throttle})` : ""}${params ? ` ${params}` : ""}, load at start ${(await machineLoad()).list.join(" ")}${WINDOWS ? ` (${LOAD_MEASURE})` : ""}`];
  const rows = [];
  for (let n = 0; n < RUNS; n++)
    for (const item of TOOLS[TOOL]) {
      await shareBenchLock(args);
      if (flag("wait-quiet")) await waitQuiet();
      const out = `${stem}-${item}${RUNS > 1 ? `-${n + 1}` : ""}.json`;
      console.log(`\n${TOOL} ${item}${RUNS > 1 ? ` #${n + 1}` : ""} (load ${(await machineLoad()).text})`);
      if (TOOL === "first-minute") {
        run("firstminute.mjs", ["--out", out, ...(item === "orbit" ? ["--orbit"] : []), "--secs", String(opt("secs", 60)), ...(flag("profile") ? ["--profile"] : []), ...(flag("timers") ? ["--timers"] : [])]);
        const runs = JSON.parse(readFileSync(out, "utf8"));
        const text = showFirstMinute(runs);
        console.log(text);
        md.push(text);
        for (const r of runs) rows.push([`${item} ${r.label}`, summary(r), r.load]);
      } else if (TOOL === "probe") {
        run("probe.mjs", ["--view", item, "--out", out, "--secs", String(opt("secs", 8)), "--warm", String(opt("warm", 20)), ...(flag("uncapped") ? ["--uncapped"] : [])]);
        const r = spawnSync(process.execPath, ["scripts/bench-map/perf/show.mjs", out], { encoding: "utf8", env });
        console.log(r.stdout);
        md.push(`\n### ${item}\n\n\`\`\`\n${r.stdout}\`\`\``);
      } else if (TOOL === "hitch") {
        run("hitch.mjs", ["--view", item, "--out", out, "--secs", String(opt("secs", 10)), ...(flag("profile") ? ["--profile"] : []), ...(flag("timers") ? ["--timers"] : []), ...(opt("long-ms", null) ? ["--long-ms", opt("long-ms")] : [])]);
        const h = JSON.parse(readFileSync(out, "utf8"));
        rows.push([item, h]);
      } else if (TOOL === "shots") {
        const png = out.replace(/\.json$/, ".png");
        run("shots.mjs", ["--view", item, "--out", png, ...(opt("js", null) ? ["--js", opt("js")] : [])]);
        md.push(`- ${item}: ${png}`);
      } else if (TOOL === "load") {
        run("load.mjs", ["--net", item, "--out", out]);
        rows.push([item, JSON.parse(readFileSync(out, "utf8"))]);
      }
    }
  if (TOOL === "first-minute") {
    md.push("", "| Run | first picture s | frames > 100 ms after it | longest ms | frames > 50 ms in its first 10 s | frozen ms | picture gaps > 100 ms (longest) | pipelines (after it) | load |", "|---|---|---|---|---|---|---|---|---|");
    for (const [label, x, load] of rows) md.push(`| ${label} | ${(x.firstPicture / 1000).toFixed(2)} | ${x.over100} | ${x.longest} | ${x.over50first10} | ${x.frozenFirst10} | ${x.pictureGaps100 ?? "-"} (${x.pictureGap ?? "-"}) | ${x.pipelines} (${x.pipelinesAfter}) | ${load?.join(" → ")} |`);
  } else if (TOOL === "hitch") {
    md.push("", "| Action | longest ms | frames > 100 ms | > 50 ms (ms) | picture gaps > 100 ms (longest) | new pipelines | shader modules | textures | top scripts | load |", "|---|---|---|---|---|---|---|---|---|---|");
    for (const [item, h] of rows)
      md.push(h.error ? `| ${item} | error: ${h.error} |` : `| ${item} | ${h.longest} | ${h.over100} | ${h.over50} (${h.sumOver50}) | ${h.pictureGaps100 ?? "-"} (${h.pictureGap ?? "-"}) | ${h.newPipelines} | ${h.newShaders} | ${h.newTextures} | ${h.loafTop.slice(0, 3).map((e) => `${e.ms}: ${e.scripts.slice(0, 2).map((x) => `${x[0]} ${x[3]}`).join(", ")}`).join("; ")} | ${h.load.join(" → ")} |`);
  } else if (TOOL === "load") {
    md.push("", "| Network | first paint | canvas | map ready | settled | longest tasks | load |", "|---|---|---|---|---|---|---|");
    for (const [item, l] of rows) md.push(`| ${item} | ${l.marks.fcp} | ${l.marks.canvas} | ${l.marks.mapa} | ${l.marks.settled} | ${l.loafTop.slice(0, 3).map((x) => `${x[1]} at ${x[0]}`).join(", ")} | ${l.load} |`);
  }
  const text = md.join("\n") + "\n";
  writeFileSync(`${stem}.md`, text);
  if (TOOL !== "probe") console.log(`\n${text.split("\n").filter((l) => l.startsWith("|")).join("\n")}`);
  console.log(`\nWritten ${stem}.md and its JSON`);
}

// Two saved runs compared: no Chrome, no server, no turn at the lock.
if (opt("with", null)) {
  if (!opt("compare", null)) {
    console.error("--with <after.json> needs --compare <before.json>");
    process.exit(1);
  }
  const [before, after] = [opt("compare"), opt("with")].map((f) => JSON.parse(readFileSync(f, "utf8")));
  process.exit(compare(before, after) ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
