#!/usr/bin/env node
// What the map leaves behind when it is left or loaded again, in one tab:
//   node scripts/bench-map/visits.mjs --url http://localhost:3064 [--visits 8]
//     [--route client|reload] [--at 1,4,8] [--leave-early 1500] [--snapshot]
//     [--chrome-flag=--disable-features=BackForwardCache] [--out file.json]
//     [--picture back.jpg]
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
import { execFileSync } from "node:child_process";
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { launchChrome, openPage, sleep, waitForMap } from "./chrome.mjs";
import { guard } from "./guard.mjs";
import { TMP, WINDOWS } from "./machine.mjs";
const args = process.argv.slice(2);
await guard(args);

const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const URL_ = opt("url", "http://localhost:3064");
const VISITS = Number(opt("visits", 8));
const ROUTE = opt("route", "client");
const AT = opt("at", "") ? opt("at", "").split(",").map(Number) : null;
// Leave this many ms after the map's page opens, settled or not (0: once settled).
const EARLY = Number(opt("leave-early", 0));
const EXTRA = args.filter((a) => a.startsWith("--chrome-flag=")).map((a) => a.slice("--chrome-flag=".length));
const QUERY = `medir&nitidez=1${opt("params", "")}`;

// In every document before its own scripts: what it starts and what it ends.
const COUNT = `(() => {
  const L = window.__left = { workers: new Set(), devices: new Set(), audio: new Set(), timers: new Map(), raf: 0, errors: [], persisted: [], softMark: 0 };
  // The page's own frames of who asked, to name what is left.
  const by = () => (new Error().stack ?? "").split("\\n").slice(3, 7).map((l) => l.trim().replace(/https?:\\/\\/[^/]+\\/_next\\/static\\/chunks\\//, "")).join(" < ");
  const W = window.Worker;
  window.Worker = class extends W { constructor(...a) { super(...a); L.workers.add(this); this.__by = by(); } terminate() { L.workers.delete(this); return super.terminate(); } };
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
  if (m.method === "Runtime.exceptionThrown") said.push(m.params.exceptionDetails.exception?.description?.split("\n").slice(0, 3).join(" ") ?? m.params.exceptionDetails.text);
});

const MB = 1e6;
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
  if (!WINDOWS) return out;
  const mem = (pids) => {
    if (!pids.length) return 0;
    const text = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${pids.join(",")} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum`], { encoding: "utf8", windowsHide: true });
    return Math.round(Number(text.trim()) / MB);
  };
  out.tabMB = mem(of("renderer"));
  out.gpuProcMB = mem(of("GPU"));
  try {
    const csv = execFileSync("typeperf", [`\\GPU Process Memory(pid_${of("GPU")[0]}*)\\Dedicated Usage`, "-sc", "1"], { encoding: "utf8", windowsHide: true });
    const row = csv.split("\n").filter((l) => /^"\d/.test(l))[0];
    out.cardMB = Math.round(row.split('","').slice(1).reduce((s, x) => s + (Number(x.replaceAll('"', "")) || 0), 0) / MB);
  } catch {
    out.cardMB = null;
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
  const left = await page.eval(`(async () => { const L = window.__left; const r0 = L.raf; await new Promise((r) => setTimeout(r, 2000)); return { workers: [...L.workers].map((w) => w.__by), devices: L.devices.size, audio: [...L.audio].map((a) => a.state), timers: [...L.timers.values()], rafPerSec: Math.round((L.raf - r0) / 2), errors: L.errors.splice(0), canvases: document.querySelectorAll("canvas").length, soft: L.softMark }; })()`);
  await collect();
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
    if (EARLY) {
      await sleep(EARLY);
      if (read && ROUTE === "reload") say(v, "early", { ...(await outside()), workerTargets: await workerTargets() });
    } else {
      // The new map makes Chrome drop the page before it (BibleMap.tsx): a
      // question sent to the tab just then is never answered.
      if (ROUTE === "reload") await sleep(6000);
      await waitForMap(page);
      const s = await settleAtJerusalem();
      if (read) say(v, "map", { ...s, ...(await fps()), ...(await outside()), ...(await inside()), workerTargets: await workerTargets() });
    }
    if (ROUTE === "client") {
      await waitFor(HOME_LINK);
      // The hook window.mapa would hold the scene just left: the host has none.
      await page.eval(`(${HOME_LINK}.click(), delete window.mapa)`);
      await waitFor(`location.pathname === "/" && ${MAP_LINK}`);
      await page.eval(`delete window.mapa`);
      await sleep(5000);
      if (read) say(v, "home", { ...(await inside()), ...(await outside()), workerTargets: await workerTargets() });
    }
  }
  if (args.includes("--snapshot")) await snapshot(`${TMP}/bench-map-heap/visits-${ROUTE}.heapsnapshot`);
  if (ROUTE === "reload") {
    // Another page of the site, then Back: is the map kept (back/forward cache), and built again?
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
if (last?.workers?.length) console.log(`workers left:\n  ${last.workers.join("\n  ")}`);
if (last?.timers?.length) console.log(`timers left:\n  ${last.timers.join("\n  ")}`);
if (said.length) console.log(`uncaught (${said.length}):\n  ${[...new Set(said)].join("\n  ")}`);
if (opt("out", null)) writeFileSync(opt("out"), JSON.stringify({ route: ROUTE, url: URL_, early: EARLY, extra: EXTRA, rows, said }, null, 1));
await page.close();
await c.stop();
process.exit(failed ? 1 : 0);
