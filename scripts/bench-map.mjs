#!/usr/bin/env node
// Benchmarks for the Bible map (src/app/estudio/mapa): npm run bench:mapa.
//
// Serves a production build (next start on port 3056, or --url), opens its
// own headless Chrome (a temporary profile, never the owner's; WebGPU on,
// audio muted) and drives it over the DevTools protocol with Node's own
// WebSocket, no extension and no shared tabs. Each scenario of
// scripts/bench-map/scenarios.mjs runs in a fresh tab per renderer and
// records frame times, long animation frames with the scripts behind them
// (what finds work the profiler's parts don't time), the profiler's CPU
// parts and GPU time (window.mapa.bench(), its panel hidden), draws,
// triangles, the JS heap and the renderer's memory.
//
//   npm run bench:mapa                      all scenarios, webgl and webgpu
//   npm run bench:mapa -- --only jerusalen-1km,jerusalen-calle --renderers webgpu
//   npm run bench:mapa -- --build           build first
//   npm run bench:mapa -- --url http://localhost:3055   a server already running (another build)
//   npm run bench:mapa -- --wait-quiet      wait for load < 4.5 (--quiet N) before each scenario
//   npm run bench:mapa -- --compare bench/baseline.json   exit 1 on a regression (--threshold 10 %)
//   npm run bench:mapa -- --save-baseline   also write bench/baseline.json
//   npm run bench:mapa -- --no-profiler     ?medir instead of ?depurar (no GPU timestamps)
//   npm run bench:mapa -- --uncapped        frames not held to 60 a second (headroom)
//   npm run bench:mapa -- --params "post=0"   extra URL parameters (an effect off, for its cost)
//   npm run bench:mapa -- --nitidez 2       the pixel ratio held (1 by default)
//   --warm 30 --secs 10 --runs 1 --headed
//
// Results: bench/results/<date>T<time>-<commit>.json and .md (git-ignored). A
// scenario that started with the load average at --quiet (4.5: the owner's own apps keep this machine at ~2.5-3.3 idle) or more, or ended 2 over it, is marked noisy.
import { execSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { loadavg, tmpdir } from "node:os";
import { join } from "node:path";
import { SCENARIOS } from "./bench-map/scenarios.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const PORT = Number(opt("port", 3056));
const BASE = opt("url", `http://localhost:${PORT}`);
const RENDERERS = opt("renderers", "webgl,webgpu").split(",");
const ONLY = opt("only", null)?.split(",");
const WARM = Number(opt("warm", 30));
const SECS = Number(opt("secs", 10));
const RUNS = Number(opt("runs", 1));
const THRESHOLD = Number(opt("threshold", 10));
const CHROME = opt("chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
const WIDTH = 1470;
const HEIGHT = 745;
const QUIET = Number(opt("quiet", 4.5));
// Extra URL parameters (e.g. "post=0" or "brillo=0&suavizado=no"), and the sharpness held.
const PARAMS = opt("params", "");
const NITIDEZ = opt("nitidez", "1");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const load1 = () => loadavg()[0];
const sh = (cmd) => {
  try {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

// --- The page side -----------------------------------------------------------
// Installed before the page's own scripts: silences audio, keeps
// localStorage as it is, collects long animation frames from the start.
const PRELUDE = `
(() => {
  const AC = window.AudioContext;
  if (AC) window.AudioContext = class extends AC { constructor(...a) { super(...a); const g = this.createGain(); g.gain.value = 0; g.connect(super.destination); Object.defineProperty(this, "destination", { get: () => g }); } };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this); };
  Storage.prototype.setItem = function () {};
  window.__loaf = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__loaf.push(e); }).observe({ type: "long-animation-frame", buffered: true }); } catch {}
})();`;

// Helpers in the page (B): go somewhere, pose the camera, orbit, measure.
const PAGE = `
window.B = (() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const d = () => mapa.scene.debug();
  let orbiting = false, frames = null, last = 0, angle = 0, center = null, radius = 0, lift = 0;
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
    async go(year, place, distance) {
      mapa.setYear(year);
      await sleep(3000);
      mapa.scene.flyTo([place], { distance });
      await sleep(4000);
    },
    pose(dx, dy) {
      const { camera, controls } = d();
      const t = controls.target;
      camera.position.set(t.x + dx, t.y + dy, t.z);
      controls.update();
    },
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
    // The year switch: the longest freeze going -1000 → 30, then rounds of years.
    async yearSwitch() {
      const start = performance.now();
      window.__loaf.length = 0;
      frames = [];
      mapa.setYear(30);
      await sleep(12000);
      const f = frames;
      frames = null;
      const freeze = { loaf: B.loaf(start), longestFrame: Math.max(...f), span: (performance.now() - start) / 1000 };
      const rounds = [];
      for (let round = 0; round < 3; round++) {
        for (const y of [-1943, -1000, 30, -539, 50]) {
          mapa.setYear(y);
          await sleep(4000);
        }
        rounds.push(B.state());
      }
      return { freeze, rounds };
    },
  };
  return B;
})();`;

// --- DevTools protocol -------------------------------------------------------
class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.waiting = new Map();
    this.listeners = [];
    this.ws.addEventListener("message", (e) => {
      const msg = JSON.parse(e.data);
      if (msg.method) for (const fn of this.listeners) fn(msg);
      const w = msg.id && this.waiting.get(msg.id);
      if (!w) return;
      this.waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(msg.error.message));
      else w.resolve(msg.result);
    });
    this.open = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    // Closed before it opened (Chrome going away): only a send would care.
    this.open.catch(() => {});
  }
  async send(method, params = {}) {
    await this.open;
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.waiting.set(id, { resolve, reject }));
  }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  close() {
    this.ws.close();
  }
}

const waitHttp = async (url, ms) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return true;
    } catch {}
    await sleep(500);
  }
  return false;
};

const waitQuiet = async () => {
  const until = Date.now() + 60 * 60 * 1000;
  while (load1() >= QUIET && Date.now() < until) {
    process.stdout.write(`  waiting for a quiet machine (load ${load1().toFixed(1)})\r`);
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
  const commit = sh("git rev-parse --short HEAD") || "unknown";
  const dirty = sh("git status --porcelain --untracked-files=no") ? "+dirty" : "";
  let server = null;
  if (!opt("url", null)) {
    if (flag("build")) execSync("npm run build", { stdio: "inherit" });
    // next itself, not through npx: killing npx left the server running.
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore" });
    if (!(await waitHttp(`${BASE}/estudio/mapa`, 30000))) throw new Error(`no server on ${BASE}`);
  }
  // A fresh Chrome for every run: after a few WebGPU pages in one browser the
  // next one's adapter request could hang, and so each run starts equal. Each
  // on a port of its own (the last one may still hold its port a moment), and
  // tried again if it doesn't answer (a slow start on a busy machine).
  let chrome = null;
  let launches = 0;
  const startChrome = async () => {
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
    const debugPort = PORT + 1000 + (launches++ % 100);
    const profileDir = mkdtempSync(join(tmpdir(), "bench-map-chrome-"));
    const proc = spawn(
      CHROME,
      [
        ...(flag("headed") ? [] : ["--headless=new"]),
        "--enable-unsafe-webgpu",
        // Frames as fast as they come, not held to the display's 60: shows the
        // headroom two renderers both at 60 would hide.
        ...(flag("uncapped") ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : []),
        "--mute-audio",
        `--user-data-dir=${profileDir}`,
        `--remote-debugging-port=${debugPort}`,
        `--window-size=${WIDTH},${HEIGHT}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        "--disable-backgrounding-occluded-windows",
        "about:blank",
      ],
      { stdio: "ignore" }
    );
    chrome = { proc, profileDir, port: debugPort };
    if (!(await waitHttp(`http://127.0.0.1:${debugPort}/json/version`, 30000))) throw new Error("Chrome did not start");
    chrome.version = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();
    chrome.browser = new Cdp(chrome.version.webSocketDebuggerUrl);
    return chrome;
  };
  const stopChrome = async () => {
    if (!chrome) return;
    const { proc, profileDir, browser } = chrome;
    chrome = null;
    browser?.close();
    if (proc.exitCode === null) {
      const exited = new Promise((r) => proc.once("exit", r));
      proc.kill();
      await exited;
    }
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  };
  const cleanup = () => {
    chrome?.proc.kill();
    server?.kill();
  };
  process.on("SIGINT", () => {
    cleanup();
    process.exit(130);
  });
  try {
    const { version } = await startChrome();
    await stopChrome();
    const machine = {
      date: new Date().toISOString(),
      commit: commit + dirty,
      url: BASE,
      params: PARAMS || undefined,
      nitidez: NITIDEZ,
      chrome: version.Browser,
      load: loadavg().map((x) => round(x, 2)),
      // Other servers on 30xx share the machine (another agent's map, the owner's dev server).
      servers: sh("lsof -nP -iTCP -sTCP:LISTEN")
        .split("\n")
        .filter((l) => /:30\d\d\b/.test(l))
        .map((l) => l.replace(/\s+/g, " ").split(" ").slice(-2).join(" "))
        .filter((l) => !l.includes(`:${PORT} `)),
      gpu: null,
      warm: WARM,
      secs: SECS,
      size: `${WIDTH}×${HEIGHT}`,
      uncapped: flag("uncapped"),
      quiet: QUIET,
      profiler: !flag("no-profiler"),
    };
    const results = [];
    const scenarios = SCENARIOS.filter((s) => !ONLY || ONLY.includes(s.id));
    // Runs interleaved (each round goes through every scenario and renderer),
    // so a busy spell on the machine doesn't land on one of them only.
    for (let run = 0; run < RUNS; run++)
      for (const sc of scenarios)
        for (const renderer of RENDERERS) {
          if (flag("wait-quiet")) await waitQuiet();
          const loadStart = load1();
          const label = `${sc.id} ${renderer}${RUNS > 1 ? ` #${run + 1}` : ""}`;
          process.stdout.write(`${label.padEnd(36)} load ${loadStart.toFixed(1)} … `);
          const { browser, port } = await startChrome();
          const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
          const page = new Cdp(`ws://127.0.0.1:${port}/devtools/page/${targetId}`);
          let out;
          // The page's errors (an exception, a console error, a lost GPU device), kept with the result.
          const errors = [];
          page.listeners.push((msg) => {
            if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.exception?.description?.split("\n")[0] ?? msg.params.exceptionDetails.text);
            else if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "warning")) errors.push(`${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200)}`);
          });
          try {
            await page.send("Page.enable");
            await page.send("Runtime.enable");
            await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDE });
            await page.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
            const debugParam = flag("no-profiler") ? "medir" : "depurar";
            await page.send("Page.navigate", { url: `${BASE}/estudio/mapa?${renderer}&nitidez=${NITIDEZ}&${debugParam}${PARAMS ? `&${PARAMS}` : ""}` });
            const ready = await page.eval(`(async () => { for (let i = 0; i < 600; i++) { if (window.mapa && window.mapa.scene) return true; await new Promise((r) => setTimeout(r, 200)); } return false; })()`);
            if (!ready) {
              const seen = await page.eval(`JSON.stringify({ url: location.href, mapa: typeof window.mapa, canvas: document.querySelectorAll("canvas").length, text: document.body?.innerText.slice(0, 160) })`).catch((e) => String(e));
              throw new Error(`window.mapa never came: ${seen}`);
            }
            await page.eval(PAGE);
            if (!machine.gpu)
              machine.gpu = await page.eval(`(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? [a.info?.vendor, a.info?.architecture, a.info?.description].filter(Boolean).join(" ") || "adapter" : "no WebGPU adapter"; })()`);
            await page.eval(`(async () => { ${sc.setup} })()`);
            const got = await page.eval(`window.mapa.scene.debug().renderer.isWebGPURenderer ? "webgpu" : "webgl"`);
            if (got !== renderer) throw new Error(`asked for ${renderer}, got ${got}`);
            if (sc.kind === "switch") {
              const r = await page.eval(`B.yearSwitch()`);
              out = {
                freeze: { longestFrameMs: round(r.freeze.longestFrame, 0), longestTaskMs: round(r.freeze.loaf.longest, 0), blockingMs: round(r.freeze.loaf.blocking, 0), count: r.freeze.loaf.count, scripts: r.freeze.loaf.scripts.map(([k, v]) => [k, round(v, 0)]) },
                rounds: r.rounds,
              };
            } else {
              if (sc.motion !== "still") await page.eval(`B.orbit(true)`);
              await page.eval(`B.sleep(${WARM * 1000})`);
              out = summarize(await page.eval(`B.measure(${SECS})`));
            }
          } catch (e) {
            out = { error: String(e.message ?? e) };
          } finally {
            page.close();
            await stopChrome();
          }
          const loadEnd = load1();
          // The bench's own Chrome lifts the load by about one while it runs,
          // so the end is allowed more: noisy is someone else's work.
          const noisy = loadStart >= QUIET || loadEnd >= QUIET + 2;
          results.push({ scenario: sc.id, label: sc.label, renderer, run, load: [round(loadStart, 2), round(loadEnd, 2)], noisy, ...out, ...(errors.length ? { errors: [...new Set(errors)].slice(0, 10) } : {}) });
          if (errors.length) console.log(`  page errors: ${[...new Set(errors)].slice(0, 3).join(" | ")}`);
          console.log(out.error ? `error: ${out.error}` : out.fps != null ? `${out.fps} fps, mean ${out.frameMs.mean} ms, p95 ${out.frameMs.p95}${noisy ? " (noisy)" : ""}` : `longest task ${out.freeze.longestTaskMs} ms${noisy ? " (noisy)" : ""}`);
        }
    const report = { machine, results };
    mkdirSync("bench/results", { recursive: true });
    const stem = `bench/results/${machine.date.slice(0, 16).replace(":", "")}-${commit}${dirty}`;
    writeFileSync(`${stem}.json`, JSON.stringify(report, null, 2));
    const md = markdown(report);
    writeFileSync(`${stem}.md`, md);
    console.log(`\n${md}\nWritten ${stem}.json and .md`);
    if (flag("save-baseline")) {
      mkdirSync("bench", { recursive: true });
      writeFileSync("bench/baseline.json", JSON.stringify(slim(report), null, 2) + "\n");
      console.log("Written bench/baseline.json");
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

function markdown({ machine, results }) {
  const lines = [
    `Map benchmark ${machine.date.slice(0, 16)}, ${machine.commit}, ${machine.chrome}, ${machine.gpu ?? "?"}, load ${machine.load.join(" ")}${machine.servers.length ? `, other servers: ${machine.servers.join("; ")}` : ""}. ${machine.size} at 1×${machine.uncapped ? ", uncapped" : ""}${machine.profiler ? "" : ", no profiler"}, warm-up ${machine.warm} s, measured ${machine.secs} s, noisy from load ${machine.quiet}.`,
    "",
    "| Scenario | Renderer | fps | mean | p50 | p95 | p99 | >20 ms | LoAF ms/s | longest | GPU ms | CPU parts (ms) | draws | tris | GPU MB | heap MB | load |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const r of results) {
    if (r.error) {
      lines.push(`| ${r.scenario} | ${r.renderer} | error: ${r.error} |`);
      continue;
    }
    const load = `${r.load[0]}${r.noisy ? " noisy" : ""}`;
    if (r.freeze) {
      const mem = r.rounds.map((x) => (x.gpuMemMB != null ? `${x.gpuMemMB} MB` : `${x.geometries} geometries, ${x.textures} textures`)).join(" → ");
      lines.push(`| ${r.scenario} | ${r.renderer} | longest frame ${r.freeze.longestFrameMs} ms, longest task ${r.freeze.longestTaskMs} ms, blocking ${r.freeze.blockingMs} ms; after each round of years: ${mem}, heap ${r.rounds.map((x) => x.heapMB).join(" → ")} MB |||||||||||||| ${load} |`);
      continue;
    }
    const p = r.profiler;
    const parts = p ? Object.entries(p.cpuMs).slice(0, 4).map(([k, v]) => `${k} ${v}`).join(", ") : "";
    lines.push(`| ${r.scenario} | ${r.renderer} | ${r.fps} | ${r.frameMs.mean} | ${r.frameMs.p50} | ${r.frameMs.p95} | ${r.frameMs.p99} | ${r.frameMs.over20}% | ${r.loaf.perSecMs} | ${r.loaf.longestMs} | ${p?.gpuMs ?? ""} | ${parts} | ${p?.draws ?? ""} | ${p ? `${p.trisK}k` : ""} | ${r.state.gpuMemMB ?? ""} | ${r.state.heapMB ?? ""} | ${load} |`);
  }
  const top = results.filter((r) => r.loaf?.scripts?.length && r.loaf.perSecMs > 50);
  if (top.length) {
    lines.push("", "Long animation frames, by script (ms a second):");
    for (const r of top) lines.push(`- ${r.scenario} ${r.renderer}: ${r.loaf.scripts.map(([k, v]) => `${v} ${k}`).join("; ")}`);
  }
  return lines.join("\n") + "\n";
}

// Worse by more than THRESHOLD % and 0.5 ms: frame time (mean, p95) and,
// since frames held to 60 a second all read 16.7 ms, the CPU parts' sum and
// the GPU time too (with the profiler).
function compare(base, now) {
  const key = (r) => `${r.scenario} ${r.renderer}`;
  const old = new Map(base.results.filter((r) => r.frameMs).map((r) => [key(r), r]));
  const metrics = {
    mean: (r) => r.frameMs.mean,
    p95: (r) => r.frameMs.p95,
    cpu: (r) => (r.profiler ? round(Object.values(r.profiler.cpuMs).reduce((a, b) => a + b, 0), 2) : null),
    gpu: (r) => r.profiler?.gpuMs ?? null,
  };
  let regressions = 0;
  console.log(`\nAgainst ${base.machine.commit} (${base.machine.date.slice(0, 16)}):`);
  for (const r of now.results) {
    const b = r.frameMs && old.get(key(r));
    if (!b) continue;
    const cells = Object.entries(metrics).flatMap(([m, get]) => {
      const was = get(b);
      const is = get(r);
      if (was == null || is == null) return [];
      const d = is - was;
      const worse = d > 0.5 && d / was > THRESHOLD / 100;
      if (worse) regressions++;
      return [`${m} ${was} → ${is} ms${worse ? " REGRESSION" : ""}`];
    });
    console.log(`  ${key(r).padEnd(34)} ${cells.join(", ")}${r.noisy || b.noisy ? " (noisy)" : ""}`);
  }
  if (regressions) console.log(`${regressions} regression(s) over ${THRESHOLD} %`);
  return regressions > 0;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
