#!/usr/bin/env node
// What the map leaves behind when it is left or loaded again, in one tab:
//   node scripts/bench-map/visits.mjs [--url http://localhost:3064 | --serve --port 3064] [--visits 8]
//     [--route client|reload] [--at 1,4,8] [--leave-early 1500] [--snapshot]
//     [--chrome-flag=--disable-features=BackForwardCache] [--out file.json]
//     [--picture back.jpg] [--hold-terrain] [--pressure] [--gpu-dump] [--verify-exit]
//   --verify-exit: fail if map resources or an exception survive a client exit.
//     Use --params "&sombras=1" to exercise the terrain's shadow copies.
//
// The heap tool (heap.mjs) follows one map over its years; this one opens the
// map, settles at Jerusalén 30 E.C. (1 km), leaves, and comes back, N times.
//   client: home → «Mapa bíblico» → «Inicio», by the page's own links, so the
//     map's component unmounts and mounts again in the same document.
//   reload: the same address loaded again (another query each time). React
//     never cleans up there: what goes, the map lets go as the page hides
//     (BibleMap.tsx), or the browser frees. At the end, another page
//     and Back: the map kept by the browser must be built again.
// Each row is read twice: on the map, settled, and (client) back at home 5 s
// later, where nothing of the map should run. It counts what lives (workers,
// GPU devices, audio contexts, timers, frames asked for a second), the heap
// after a forced collection, and the tab's processes from outside: memory,
// CPU, and the card's memory (Windows).
//   --hold-terrain: return home before terrain.json is read, then let it
//     through. No worker should be started by the abandoned opening.
//   --pressure: after the last home reading, tell this test browser it is
//     short on memory. Read again, then once more after the tab closes.
//   --gpu-dump: Chromium's GPU process allocators. Windows' dedicated usage
//     alone rose ~30 MB a visit even with committed and tracked sizes flat.
//     These measures overlap. Never add one to another.
import { execFileSync } from "node:child_process";
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { launchChrome, openPage, sleep, waitForMap, waitHttp } from "./chrome.mjs";
import { guard, serveBuild } from "./guard.mjs";
import { TMP, WINDOWS } from "./machine.mjs";
const args = process.argv.slice(2);
await guard(args);

const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const port = Number(opt("port", 3064));
const URL_ = opt("url", `http://localhost:${port}`);
if (args.includes("--serve")) {
  if (args.includes("--url") || (await waitHttp(URL_, 500))) throw new Error("--serve needs a free --port and no --url");
  serveBuild(port);
  if (!(await waitHttp(URL_ + "/estudio/mapa", 30000))) throw new Error("Could not serve map");
}
const VISITS = Number(opt("visits", 8));
const ROUTE = opt("route", "client");
const HOLD = args.includes("--hold-terrain");
const VERIFY_EXIT = args.includes("--verify-exit");
if (VERIFY_EXIT && ROUTE !== "client") throw new Error("--verify-exit needs --route client");
const PRESSURE = args.includes("--pressure");
if (ROUTE !== "client" && (HOLD || PRESSURE)) throw new Error("--hold-terrain and --pressure need --route client");
const AT = opt("at", "") ? opt("at", "").split(",").map(Number) : null;
// Leave this many ms after the map's page opens, settled or not (0: once settled).
const EARLY = Number(opt("leave-early", 0));
const EXTRA = args.filter((a) => a.startsWith("--chrome-flag=")).map((a) => a.slice("--chrome-flag=".length));
const QUERY = `medir&nitidez=1${opt("params", "")}`;

// In every document before its own scripts: what it starts and what it ends.
const COUNT = `(() => {
  const L = window.__left = { workers: new Set(), devices: new Set(), audio: new Set(), timers: new Map(), raf: 0, errors: [], persisted: [], softMark: 0 };
  if (${HOLD}) {
    const read = window.fetch;
    window.fetch = async (...args) => {
      const response = await read(...args);
      if (String(args[0]) === "/terrain/terrain.json") await new Promise(r => L.resume = r);
      return response;
    };
  }
  // A lost device should have released its allocations even if its wrapper
  // lives on. Weak references tell a retained wrapper from Chrome's own caches.
  if (${PRESSURE} && window.GPUDevice) {
    const seen = { textures: [], buffers: [], canvases: [] };
    const watch = (api, key, list, canvas = false) => {
      const make = api[key];
      api[key] = function (...args) {
        const result = make.apply(this, args);
        if (!canvas || result instanceof HTMLCanvasElement) list.push(new WeakRef(result));
        return result;
      };
    };
    watch(GPUDevice.prototype, "createTexture", seen.textures);
    watch(GPUDevice.prototype, "createBuffer", seen.buffers);
    watch(Document.prototype, "createElement", seen.canvases, true);
    L.live = () => {
      const kept = {};
      for (const [key, refs] of Object.entries(seen)) {
        // The watcher keeps this very array, so compact it in place.
        let n = 0;
        kept[key + "Sampled"] = refs.length;
        for (const ref of refs) if (ref.deref()) refs[n++] = ref;
        kept[key] = refs.length = n;
        if (key === "canvases") kept.canvasMP = +(refs.reduce((sum, ref) => sum + ref.deref().width * ref.deref().height, 0) / 1e6).toFixed(2);
      }
      return kept;
    };
  }
  // The page's own frames of who asked, to name what is left.
  const by = () => (new Error().stack ?? "").split("\\n").slice(3, 7).map((l) => l.trim().replace(/https?:\\/\\/[^/]+\\/_next\\/static\\/chunks\\//, "")).join(" < ");
  // Worker scripts are Blob URLs. A terminated worker may leave its URL
  // alive across client visits even when its thread is gone.
  const scripts = L.scripts = new Set();
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = url => { scripts.delete(String(url)); revoke(url); };
  const W = window.Worker;
  window.Worker = class extends W { constructor(...a) { super(...a); if (String(a[0]).startsWith("blob:")) scripts.add(String(a[0])); L.workers.add(this); this.__by = by(); } terminate() { L.workers.delete(this); return super.terminate(); } };
  if (window.GPUAdapter) {
    const rd = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...a) { const d = await rd.apply(this, a); const rec = { by: "device" }; L.devices.add(rec); d.lost.then(() => L.devices.delete(rec)); return d; };
  }
  const A = window.AudioContext;
  if (A) window.AudioContext = class extends A { constructor(...a) { super(...a); L.audio.add(this); } };
  const si = window.setInterval, ci = window.clearInterval;
  window.setInterval = (...a) => { const id = si(...a); L.timers.set(id, by()); return id; };
  window.clearInterval = (id) => { L.timers.delete(id); return ci(id); };
  const raf = window.requestAnimationFrame.bind(window);
  window.__raf = raf;
  window.requestAnimationFrame = (f) => raf((t) => { L.raf++; return f(t); });
  addEventListener("error", (e) => L.errors.push(String(e.message).slice(0, 200)));
  addEventListener("unhandledrejection", (e) => L.errors.push("rejected: " + String(e.reason?.stack ?? e.reason).slice(0, 300)));
  addEventListener("pageshow", (e) => L.persisted.push(e.persisted));
  // The links go to /estudio/mapa with no query: the hooks (window.mapa) need theirs.
  const ps = history.pushState.bind(history);
  history.pushState = (s, t, u) => ps(s, t, u && String(new URL(u, location.href).pathname) === "/estudio/mapa" ? "/estudio/mapa?${QUERY}" : u);
})();`;

const c = await launchChrome({ port: 9333 + Math.floor(Math.random() * 500), width: 1470, height: 745, extra: ["--js-flags=--expose-gc", "--enable-precise-memory-info", ...EXTRA] });
const page = await openPage(c, 1470, 745);
await page.send("Page.addScriptToEvaluateOnNewDocument", { source: COUNT });
await page.send("Performance.enable");
await page.send("HeapProfiler.enable");
const said = [];
// A tab that dies answers nothing: the run ends, and lets the bench lock go.
await c.browser.send("Target.setDiscoverTargets", { discover: true });
c.browser.listeners.push((m) => {
  if (m.method !== "Target.targetCrashed" || m.params.targetId !== page.targetId) return;
  console.log("FAILED: the tab crashed");
  void c.stop().finally(() => process.exit(1));
});
page.listeners.push((m) => {
  if (m.method === "Runtime.consoleAPICalled" && m.params.args[0]?.value === "Map cleanup failed") {
    said.push(m.params.args[1]?.description ?? "Map cleanup failed");
  }
  if (m.method === "Runtime.exceptionThrown") said.push(m.params.exceptionDetails.exception?.description?.split("\n").slice(0, 3).join(" ") ?? m.params.exceptionDetails.text);
});

const MB = 1e6;
// Memory-infra reports hexadecimal byte sizes. Retain just the GPU totals
// for this process, never the full trace or the per-resource addresses.
async function gpuDump(pid) {
  if (!pid) return null;
  let listener;
  let timer;
  let tracing = false;
  try {
    const done = new Promise((resolve) => {
      let summary = null;
      listener = (m) => {
        if (m.method === "Tracing.tracingComplete") resolve(summary);
        if (m.method !== "Tracing.dataCollected") return;
        for (const e of m.params.value) {
          const a = e.args?.dumps?.allocators;
          if (e.pid !== pid || !a?.gpu) continue;
          const mb = (name) => {
            const hex = a[name]?.attrs?.size?.value;
            return hex ? +(parseInt(hex, 16) / MB).toFixed(3) : null;
          };
          summary = { pid, total: mb("gpu"), dawn: mb("gpu/dawn"), images: mb("gpu/shared_images"), transfers: mb("gpu/transfer_memory"), shaders: mb("gpu/shader_cache") };
        }
      };
      c.browser.listeners.push(listener);
    });
    await c.browser.send("Tracing.start", { categories: "-*,disabled-by-default-memory-infra", transferMode: "ReportEvents" });
    tracing = true;
    await c.browser.send("Tracing.requestMemoryDump", { levelOfDetail: "detailed" });
    await c.browser.send("Tracing.end");
    tracing = false;
    return await Promise.race([done, new Promise((resolve) => (timer = setTimeout(resolve, 5000, null)))]);
  } catch (e) {
    console.warn("GPU dump unavailable:", e.message);
    return null;
  } finally {
    clearTimeout(timer);
    c.browser.listeners.splice(c.browser.listeners.indexOf(listener), 1);
    if (tracing) await c.browser.send("Tracing.end").catch(() => {});
  }
}
/** The tab's processes from outside: memory and the CPU used in `ms`, by kind. */
async function outside(ms = 5000) {
  const list = async () => (await c.browser.send("SystemInfo.getProcessInfo")).processInfo;
  const a = await list();
  const t0 = Date.now();
  await sleep(ms);
  const b = await list();
  const secs = (Date.now() - t0) / 1000;
  const cpu = (type) => +(b.filter((p) => p.type === type).reduce((s, p) => s + p.cpuTime - (a.find((q) => q.id === p.id)?.cpuTime ?? 0), 0) / secs).toFixed(2);
  const of = (type) => b.filter((p) => p.type === type).map((p) => p.id);
  const out = { renderers: of("renderer").length, cpuTab: cpu("renderer"), cpuGpu: cpu("GPU") };
  const gpu = of("GPU")[0];
  if (args.includes("--gpu-dump")) out.trackedGpuMB = await gpuDump(gpu);
  if (!WINDOWS) return out;
  const mem = (pids) => {
    if (!pids.length) return 0;
    const text = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${pids.join(",")} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum`], { encoding: "utf8", windowsHide: true });
    return Math.round(Number(text.trim()) / MB);
  };
  out.tabMB = mem(of("renderer"));
  out.gpuProcMB = mem(of("GPU"));
  try {
    // Match the underscore as well: pid_12* would include pid_123, etc.
    // On this PC Dedicated Usage kept rising across visits after even the
    // native allocations stabilised. Compare other readings (KB 4490156).
    const counters = ["Dedicated Usage", "Shared Usage", "Total Committed", "Local Usage"];
    const names = counters.map((name) => `\\GPU Process Memory(pid_${gpu}_*)\\${name}`);
    const csv = execFileSync("typeperf", [...names, "-sc", "1"], { encoding: "utf8", windowsHide: true });
    const [keys, row] = csv.split("\n").filter((l) => l.startsWith('"')).slice(0, 2).map((l) => l.trim().slice(1, -1).split('","'));
    const sum = (name) => {
      const matches = keys.flatMap((key, i) => key.endsWith(`\\${name}`) ? [Number(row[i])] : []);
      return matches.length ? Math.round(matches.reduce((s, v) => s + v, 0) / MB) : null;
    };
    [out.cardMB, out.sharedMB, out.committedMB, out.localMB] = counters.map(sum);
  } catch {
    out.cardMB = out.sharedMB = out.committedMB = out.localMB = null;
  }
  return out;
}
const collect = async () => {
  for (let i = 0; i < 3; i++) {
    await page.send("HeapProfiler.collectGarbage");
    await sleep(300);
  }
};
const inside = async () => {
  const left = await page.eval(`(async () => { const L = window.__left; const r0 = L.raf; await new Promise((r) => setTimeout(r, 2000)); return { workers: [...L.workers].map((w) => w.__by), workerURLs: L.scripts.size, devices: L.devices.size, audio: [...L.audio].map((a) => a.state), timers: [...L.timers.values()], rafPerSec: Math.round((L.raf - r0) / 2), errors: L.errors.splice(0), canvases: document.querySelectorAll("canvas").length, soft: L.softMark }; })()`);
  await collect();
  if (PRESSURE) left.wrappers = await page.eval("window.__left.live?.() ?? null");
  const { metrics } = await page.send("Performance.getMetrics");
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  return { ...left, heapMB: Math.round(m.JSHeapUsedSize / MB), documents: m.Documents, nodes: m.Nodes, listeners: m.JSEventListeners, workerScopes: m.WorkerGlobalScopes, contexts: m.V8PerContextDatas };
};
// Workers of every document of the browser, a page kept in the back/forward cache too.
const workerTargets = async () => (await c.browser.send("Target.getTargets", { filter: [{}] })).targetInfos.filter((t) => t.type === "worker").length;
const fps = () => page.eval(`(async () => { let n = 0, on = true; const dt = []; let last = performance.now(); const f = (t) => { n++; const now = performance.now(); dt.push(now - last); last = now; if (on) window.__raf(f); }; window.__raf(f); const t0 = performance.now(); await new Promise((r) => setTimeout(r, 5000)); on = false; dt.sort((a, b) => a - b); return { fps: Math.round(n / ((performance.now() - t0) / 1000)), p95: Math.round(dt[Math.floor(dt.length * 0.95)]) }; })()`);
const settleAtJerusalem = async () => {
  const t0 = Date.now();
  await page.eval(`(async () => { mapa.setYear(30); await new Promise((r) => setTimeout(r, 1000)); mapa.scene.flyTo(["jerusalen"], { distance: 0.1 }); await new Promise((r) => setTimeout(r, 4000)); })()`);
  const s = await page.eval(`window.__settle(3000, 90000)`);
  return { settleS: Math.round((Date.now() - t0) / 1000), settled: s.settled };
};
const waitFor = async (expression, ms = 20000) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await page.eval(`!!(${expression})`).catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`never came: ${expression}`);
};
async function snapshot(file) {
  mkdirSync(`${TMP}/bench-map-heap`, { recursive: true });
  const out = createWriteStream(file);
  const onChunk = (m) => m.method === "HeapProfiler.addHeapSnapshotChunk" && out.write(m.params.chunk);
  page.listeners.push(onChunk);
  await page.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false, captureNumericValue: false });
  page.listeners.splice(page.listeners.indexOf(onChunk), 1);
  await new Promise((r) => out.end(r));
  console.log(`  snapshot ${file}`);
}

const rows = [];
const say = (visit, where, r) => {
  rows.push({ visit, where, ...r });
  const short = { ...r, workers: r.workers?.length, timers: r.timers?.length, audio: r.audio?.join() };
  console.log(`${ROUTE} ${visit} ${where}: ${Object.entries(short).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${k} ${typeof v === "object" ? JSON.stringify(v) : v}`).join(", ")}`);
};
const HOME_LINK = `document.querySelector('a[aria-label="Inicio"][href="/"]')`;
const MAP_LINK = `document.querySelector('a[href="/estudio/mapa"]')`;
let failed = null;
try {
  if (ROUTE === "client") {
    await page.send("Page.navigate", { url: `${URL_}/` });
    await waitFor(MAP_LINK);
    await sleep(3000);
    await page.eval(`window.__left.softMark = 1`);
    say(0, "home", { ...(await inside()), ...(await outside()) });
  }
  for (let v = 1; v <= VISITS; v++) {
    const read = !AT || AT.includes(v);
    if (ROUTE === "client") await page.eval(`${MAP_LINK}.click()`);
    else await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?${QUERY}&v=${v}` });
    if (HOLD) {
      await waitFor("window.__left.resume");
    } else if (EARLY) {
      await sleep(EARLY);
      if (read && ROUTE === "reload") say(v, "early", { ...(await outside()), workerTargets: await workerTargets() });
    } else {
      await waitForMap(page);
      const s = await settleAtJerusalem();
      if (read) say(v, "map", { ...s, ...(await fps()), ...(await outside()), ...(await inside()), workerTargets: await workerTargets() });
    }
    if (ROUTE === "client") {
      await waitFor(HOME_LINK);
      await page.eval(`${HOME_LINK}.click()`);
      await waitFor(`location.pathname === "/" && ${MAP_LINK}`);
      if (HOLD) {
        // The link can appear just before React runs the map's cleanup.
        await waitFor("window.__left.workers.size === 0");
        await page.eval("window.__left.resume(); delete window.__left.resume");
      }
      await sleep(5000);
      if (read) {
        const home = { ...(await inside()), ...(await outside()), workerTargets: await workerTargets(), debugHook: await page.eval("!!window.mapa") };
        say(v, "home", home);
        if ((HOLD || VERIFY_EXIT) && (home.workers.length || home.workerURLs || home.workerTargets || home.devices || home.canvases || home.debugHook)) throw new Error("The abandoned map still owns resources at home");
        if (VERIFY_EXIT && (home.errors.length || said.length)) throw new Error("Uncaught exception during the map visit or cleanup");
      }
    }
  }
  if (args.includes("--snapshot")) await snapshot(`${TMP}/bench-map-heap/visits-${ROUTE}.heapsnapshot`);
  if (PRESSURE) {
    await c.browser.send("Memory.simulatePressureNotification", { level: "critical" });
    say(VISITS, "pressure", { ...(await inside()), ...(await outside()) });
  }
  if (ROUTE === "reload") {
    // Another page of the site, then Back: is the map kept (back/forward cache), and built again?
    if (EARLY) await waitForMap(page);
    await page.eval(`mapa.setYear(-1000)`);
    await sleep(3000);
    await page.send("Page.navigate", { url: `${URL_}/` });
    await sleep(8000);
    say(VISITS, "elsewhere", { ...(await outside()), ...(await inside()), workerTargets: await workerTargets() });
    const { currentIndex, entries } = await page.send("Page.getNavigationHistory");
    await page.send("Page.navigateToHistoryEntry", { entryId: entries[currentIndex - 1].id });
    await sleep(3000);
    // Let go as it was left, that page builds its map again: it must come whole, in the year it had.
    await waitForMap(page);
    const back = await page.eval(`(async () => { const s = await window.__settle(3000, 60000); return { persisted: window.__left.persisted, settled: s.settled, canvases: document.querySelectorAll("canvas").length, message: /El mapa no pudo|No se pudo cargar/.test(document.body.innerText), year: mapa.scene.debug().year ?? null, people: mapa.scene.debug().models?.stats?.().copies ?? null }; })()`);
    say(VISITS + 1, "back", { ...back, ...(await fps()), ...(await outside()), ...(await inside()), workerTargets: await workerTargets() });
    if (args.includes("--picture")) {
      const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 80 });
      writeFileSync(opt("picture"), Buffer.from(data, "base64"));
    }
  }
} catch (e) {
  failed = e;
  console.log(`FAILED ${e.stack ?? e}`);
}
const last = rows.at(-1);
await page.close();
if (PRESSURE && !failed) say(VISITS, "closed", await outside());
if (last?.workers?.length) console.log(`workers left:\n  ${last.workers.join("\n  ")}`);
if (last?.timers?.length) console.log(`timers left:\n  ${last.timers.join("\n  ")}`);
if (said.length) console.log(`uncaught (${said.length}):\n  ${[...new Set(said)].join("\n  ")}`);
if (opt("out", null)) writeFileSync(opt("out"), JSON.stringify({ route: ROUTE, url: URL_, early: EARLY, holdTerrain: HOLD, extra: EXTRA, rows, said }, null, 1));
await c.stop();
process.exit(failed ? 1 : 0);
