#!/usr/bin/env node
// Where the map's JS heap grows over year switches: node scripts/bench-map/heap.mjs
//
// Opens the map in the benchmarks' own headless Chrome (scripts/bench-map/chrome.mjs),
// settles at Jerusalén, then switches years in rounds (-1943, -1000, 30,
// -539, 50, as bench:mapa's year switch). The heap after a forced collection
// is printed per round. The sampling heap profiler runs from the end of the
// first round on, so what it still holds at the end is memory allocated in
// the later rounds and still alive: a leak, listed by the code that
// allocated it (named through the source maps when the build has them:
// MAP_SOURCEMAPS=1 npm run build).
//
//   node scripts/bench-map/heap.mjs [--rounds 4]
//     [--url http://localhost:3057] [--port 3057] [--snapshot]
//
// --calle: instead, what the page allocates each second at the street of
// Jerusalén (30 E.C., 68 m from the target, the camera still, no profiler
// panel), garbage included: what makes the collector run in the middle of a
// walk. [--secs 10] a reading, three of them, [--warm 20] before.
//
// --snapshot also writes heap snapshots after the second and the last round
// to /tmp/bench-map-heap/; compare them with scripts/bench-map/snapshot.mjs
// (or DevTools' Memory panel, "Comparison", if they are small enough).
import { createWriteStream, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
// source-map-js comes with Next (not a dependency of ours): without it, positions stay unnamed.
const SourceMapConsumer = await import("source-map-js").then((m) => m.SourceMapConsumer).catch(() => null);
import { launchChrome, openPage, sleep, waitForMap, waitHttp } from "./chrome.mjs";
import { CAMERA } from "./camera.mjs";
import { guard, killTree, serveBuild } from "./guard.mjs";
import { TMP } from "./machine.mjs";
// One bench at a time machine-wide (or under the bench that started this), no orphaned Chrome.
await guard(process.argv.slice(2));

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);
const PORT = Number(opt("port", 3057));
const BASE = opt("url", `http://localhost:${PORT}`);
const RENDERER = opt("renderer", "webgpu");
const ROUNDS = Number(opt("rounds", 4));
const YEARS = (opt("years", "-1943,-1000,30,-539,50")).split(",").map(Number);
// An explicit pause reproduces older stress tests that interrupt a build.
const PAUSE = flag("pause") ? Number(opt("pause", 4000)) : null;
const OUT = `${TMP}/bench-map-heap`;

// Source maps of the built chunks, to name the allocating code.
const maps = new Map();
const original = (url, line, column) => {
  const file = url.split("/_next/")[1];
  if (!file) return null;
  const path = join(".next", file.split("?")[0]);
  if (!maps.has(path)) {
    // Turbopack names the map by its own hash: read it from the chunk's comment.
    const ref = existsSync(path) && readFileSync(path, "utf8").match(/sourceMappingURL=(\S+)\s*$/)?.[1];
    const mapPath = ref && join(path, "..", ref);
    maps.set(path, SourceMapConsumer && mapPath && existsSync(mapPath) ? new SourceMapConsumer(JSON.parse(readFileSync(mapPath, "utf8"))) : null);
  }
  const m = maps.get(path);
  if (!m) return null;
  const p = m.originalPositionFor({ line: line + 1, column });
  return p.source ? `${p.source.replace(/^.*?(src\/|node_modules\/)/, "$1")}:${p.line}${p.name ? ` ${p.name}` : ""}` : null;
};
const frameName = (f) => {
  const o = f.url ? original(f.url, f.lineNumber, f.columnNumber) : null;
  return o ?? `${f.functionName || "(anonymous)"} ${f.url ? f.url.split("/").pop() + ":" + f.lineNumber + ":" + f.columnNumber : ""}`.trim();
};

async function snapshot(page, file) {
  mkdirSync(OUT, { recursive: true });
  const out = createWriteStream(file);
  const onChunk = (msg) => {
    if (msg.method === "HeapProfiler.addHeapSnapshotChunk") out.write(msg.params.chunk);
  };
  page.listeners.push(onChunk);
  await page.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false, captureNumericValue: false });
  page.listeners.splice(page.listeners.indexOf(onChunk), 1);
  await new Promise((r) => out.end(r));
  console.log(`  snapshot ${file}`);
}

/** The bytes of a sampling profile by allocating function and by stack (the top few frames of our own code). */
function sumUp(profile) {
  const bySite = new Map();
  const byTop = new Map();
  let total = 0;
  const walk = (node, stack) => {
    const here = [...stack, node.callFrame];
    const self = node.selfSize;
    if (self) {
      total += self;
      const frames = here.filter((f) => f.url).reverse();
      const top = frames[0] ? frameName(frames[0]) : "(native)";
      byTop.set(top, (byTop.get(top) ?? 0) + self);
      const site = frames.slice(0, 6).map(frameName).join(" ← ");
      bySite.set(site, (bySite.get(site) ?? 0) + self);
    }
    for (const c of node.children) walk(c, here);
  };
  walk(profile.head, []);
  return { total, bySite, byTop };
}
function print(title, bySite, byTop, unit = "MB", per = 1e6) {
  const n = (x) => (x / per).toFixed(unit === "MB" ? 1 : 3).padStart(7);
  console.log(`\n${title}`);
  console.log("\nBy allocating function:");
  for (const [k, v] of [...byTop].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${n(v)} ${unit}  ${k}`);
  console.log("\nBy stack (6 frames):");
  for (const [k, v] of [...bySite].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${n(v)} ${unit}  ${k}`);
}

/** What the street allocates a second, garbage included. */
async function street(page) {
  const secs = Number(opt("secs", 10));
  const pose = await page.eval(`(async () => { ${CAMERA} await go(30, "jerusalen", 0.1); return pose(0.004, 0.0008); })()`);
  console.log(`street: posed ${JSON.stringify(pose)}`);
  await sleep(Number(opt("warm", 20)) * 1000);
  let last;
  for (let i = 1; i <= 3; i++) {
    // The heap only as it fills: a drop is a collection, not counted.
    const grown = await page.eval(`(async () => { let up = 0, last = performance.memory.usedJSHeapSize, frames = 0, on = true; const tick = () => { frames++; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); const t0 = performance.now(); while (performance.now() - t0 < ${secs * 1000}) { await new Promise((r) => setTimeout(r, 100)); const now = performance.memory.usedJSHeapSize; if (now > last) up += now - last; last = now; } on = false; return { up, secs: (performance.now() - t0) / 1000, frames }; })()`);
    await page.send("HeapProfiler.startSampling", { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    const t0 = Date.now();
    await sleep(secs * 1000);
    const { profile } = await page.send("HeapProfiler.stopSampling");
    last = { ...sumUp(profile), secs: (Date.now() - t0) / 1000 };
    console.log(`reading ${i}: allocated ${(last.total / 1e6 / last.secs).toFixed(2)} MB/s; the heap grew ${(grown.up / 1e6 / grown.secs).toFixed(2)} MB/s between collections, ${Math.round(grown.frames / grown.secs)} frames a second`);
  }
  print("A second of the last reading:", last.bySite, last.byTop, "MB/s", 1e6 * last.secs);
}

async function main() {
  let server = null;
  if (!opt("url", null)) {
    // Something already there would be measured instead (an old build whose chunks are gone hangs at «Cargando»).
    if (await waitHttp(`${BASE}/`, 500)) throw new Error(`port ${PORT} is taken: stop that server or pass --url`);
    server = serveBuild(PORT);
    if (!(await waitHttp(`${BASE}/estudio/mapa`, 30000))) throw new Error(`no server on ${BASE}`);
  }
  const chrome = await launchChrome({ port: PORT + 1000, width: 1470, height: 745, extra: ["--js-flags=--expose-gc", "--enable-precise-memory-info"] });
  try {
    const page = await openPage(chrome, 1470, 745);
    const said = new Set();
    const sayOnce = (...a) => {
      const k = a.join(" ");
      if (!said.has(k)) console.log(...a);
      said.add(k);
    };
    page.listeners.push((msg) => {
      if (msg.method === "Runtime.exceptionThrown") sayOnce("  page exception:", msg.params.exceptionDetails.exception?.description?.split("\n")[0] ?? msg.params.exceptionDetails.text);
      else if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "warning")) sayOnce(`  page ${msg.params.type}:`, msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
    });
    await page.send("Page.navigate", { url: `${BASE}/estudio/mapa?${RENDERER}&nitidez=1&medir${opt("memoria", null) ? `&memoria=${opt("memoria")}` : ""}` });
    await waitForMap(page);
    await page.send("HeapProfiler.enable");
    if (flag("calle")) {
      await street(page);
      await page.close();
      return;
    }
    const heap = async () => {
      await page.send("HeapProfiler.collectGarbage");
      await sleep(300);
      await page.send("HeapProfiler.collectGarbage");
      return page.eval(`Math.round(performance.memory.usedJSHeapSize / 1e6)`);
    };
    await page.eval(`window.__years = (() => { ${CAMERA} return { arrive, sleep }; })(); true`);
    const round = async (years) => {
      for (const year of years) {
        if (PAUSE !== null) {
          await page.eval(`mapa.setYear(${year}); window.__years.sleep(${PAUSE})`);
          continue;
        }
        const a = await page.eval(`window.__years.arrive(${year}).then(({ arrived, ms }) => ({ arrived, ms }))`);
        if (!a.arrived) throw new Error(`towns of ${year} not seen to arrive in ${a.ms} ms`);
      }
    };
    await page.eval(`(async () => { mapa.setYear(-1000); await new Promise((r) => setTimeout(r, 3000)); mapa.scene.flyTo(["jerusalen"], { distance: 0.1 }); await new Promise((r) => setTimeout(r, 12000)); })()`);
    console.log(`${RENDERER}: settled, heap ${await heap()} MB`);
    await round(YEARS);
    const first = await heap();
    console.log(`round 1: heap ${first} MB (after a collection)`);
    await page.send("HeapProfiler.startSampling", { samplingInterval: 16384 });
    const heaps = [first];
    for (let i = 2; i <= ROUNDS; i++) {
      await round(YEARS);
      heaps.push(await heap());
      console.log(`round ${i}: heap ${heaps.at(-1)} MB`);
      // The first snapshot after round 2: caches by year are full by then.
      if (i === 2 && flag("snapshot")) await snapshot(page, `${OUT}/${RENDERER}-round2.heapsnapshot`);
    }
    if (flag("snapshot")) await snapshot(page, `${OUT}/${RENDERER}-round${ROUNDS}.heapsnapshot`);
    await page.send("HeapProfiler.collectGarbage");
    const { profile } = await page.send("HeapProfiler.getSamplingProfile");
    await page.send("HeapProfiler.stopSampling");

    // Live samples by allocating stack (the top few frames of our own code).
    const { total, bySite, byTop } = sumUp(profile);
    print(`Still alive at the end, allocated after round 1: ${(total / 1e6).toFixed(1)} MB (heap ${heaps.join(" → ")} MB)`, bySite, byTop);
    page.close();
  } finally {
    await chrome.stop();
    if (server?.pid && server.exitCode === null) killTree(server.pid);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
