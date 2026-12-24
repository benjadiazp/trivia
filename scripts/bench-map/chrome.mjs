// A headless Chrome of its own over the DevTools protocol, for the map's
// benchmarks (scripts/bench-map.mjs) and heap checks (scripts/bench-map/heap.mjs).
// Node's own WebSocket, no dependency; Chrome for Testing (chromePath) with a
// temporary profile, never the owner's Chrome or profile.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { dropProfile, killTree, track } from "./guard.mjs";
import { WINDOWS } from "./machine.mjs";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Chrome for Testing, a separate app bundle (`npm run bench:chrome` installs
// or updates it here). Never the owner's /Applications/Google Chrome: while a
// headless copy of it ran, macOS took Chrome for already open and the owner's
// own Chrome would not start until the bench ended.
export const CFT_DIR = join(homedir(), ".cache", "chrome-for-testing");
// The binary inside a build's folder: the Mac's app bundle, or Windows' exe.
const CFT_BINARY = WINDOWS ? "chrome.exe" : "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
const CFT_BUILD = WINDOWS ? /^win.*-\d+\.\d+\.\d+\.\d+$/ : /^mac.*-\d+\.\d+\.\d+\.\d+$/;
const ownersChrome = (path) => path.startsWith("/Applications/Google Chrome.app/") || (WINDOWS && /[\\/]Google[\\/]Chrome[\\/]Application[\\/]/i.test(path));

// Newest build first (folders are named like mac_arm-159.0.8154.59 or win64-159.0.8154.59).
const versionOf = (name) => (name.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/) ?? []).slice(1).map(Number);
const newestFirst = (a, b) => {
  const [x, y] = [versionOf(a), versionOf(b)];
  for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
  return 0;
};

/**
 * The one place a bench's Chrome is chosen: $BENCH_CHROME if set (a binary),
 * else the newest Chrome for Testing in CFT_DIR, else an error saying how to
 * install it. Never falls back to the owner's Chrome. Resolved when a Chrome
 * is launched, so scripts that only read results need none.
 */
export function chromePath() {
  const env = process.env.BENCH_CHROME;
  if (env) {
    if (ownersChrome(env)) throw new Error(`BENCH_CHROME is the owner's Chrome (${env}): while a bench ran, their own Chrome would not open. Use Chrome for Testing: npm run bench:chrome`);
    if (!existsSync(env)) throw new Error(`BENCH_CHROME is set, but ${env} does not exist`);
    return env;
  }
  const root = join(CFT_DIR, "chrome");
  const builds = existsSync(root) ? readdirSync(root).filter((d) => CFT_BUILD.test(d)).sort(newestFirst) : [];
  for (const b of builds)
    for (const sub of readdirSync(join(root, b))) {
      const bin = join(root, b, sub, CFT_BINARY);
      if (existsSync(bin)) return bin;
    }
  throw new Error(`No Chrome for Testing in ${root}. Install it with \`npm run bench:chrome\` (or set BENCH_CHROME to another Chrome binary, never /Applications/Google Chrome.app).`);
}

// Installed before the page's own scripts: silences audio, keeps
// localStorage as it is, collects long animation frames from the start.
export const PRELUDE = `
(() => {
  const AC = window.AudioContext;
  if (AC) window.AudioContext = class extends AC { constructor(...a) { super(...a); const g = this.createGain(); g.gain.value = 0; g.connect(super.destination); Object.defineProperty(this, "destination", { get: () => g }); } };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { this.muted = true; return play.call(this); };
  Storage.prototype.setItem = function () {};
  window.__loaf = [];
  // What the settle wait (bench-map.mjs B.settle) and the freezes read: when
  // the last GPU texture was made, and how many pipelines so far.
  window.__made = { lastTexture: 0, textures: 0, pipelines: 0, shaders: 0 };
  if (window.GPUDevice) {
    const P = GPUDevice.prototype;
    const ct = P.createTexture;
    P.createTexture = function (d) { window.__made.lastTexture = performance.now(); window.__made.textures++; return ct.call(this, d); };
    const cs = P.createShaderModule;
    P.createShaderModule = function (d) { window.__made.shaders++; return cs.call(this, d); };
    for (const name of ["createRenderPipeline", "createComputePipeline", "createRenderPipelineAsync", "createComputePipelineAsync"]) {
      const f = P[name];
      P[name] = function (d) { window.__made.pipelines++; return f.call(this, d); };
    }
  }
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__loaf.push(e); }).observe({ type: "long-animation-frame", buffered: true }); } catch {}
})();`;

export class Cdp {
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
  /**
   * Closes the tab itself (Target.closeTarget through the browser), not
   * only this connection: a tab left open went on drawing the map at 60
   * frames a second, a second bench's worth of load on the machine.
   */
  close() {
    const done = this.browser && this.targetId ? this.browser.send("Target.closeTarget", { targetId: this.targetId }).catch(() => {}) : Promise.resolve();
    this.ws.close();
    // A Chrome that no longer answers doesn't hold the run up (its stop follows).
    return Promise.race([done, new Promise((r) => setTimeout(r, 3000))]);
  }
}

/**
 * Closes every tab of a Chrome that isn't about:blank (none left drawing),
 * before a run hands the bench lock on and waits (guard.mjs
 * shareBenchLock): the next scenario opens its own tab and loads the map
 * again.
 */
export async function idleChrome(c) {
  if (!c?.browser) return;
  const { targetInfos } = await Promise.race([c.browser.send("Target.getTargets").catch(() => ({ targetInfos: [] })), new Promise((r) => setTimeout(() => r({ targetInfos: [] }), 3000))]);
  for (const t of targetInfos)
    if (t.type === "page" && t.url !== "about:blank")
      await Promise.race([c.browser.send("Target.closeTarget", { targetId: t.targetId }).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
}

/** The numbers of a Chrome's own processes, and the CPU time they have used (ms). */
export async function processesOf(c) {
  const { processInfo } = await c.browser.send("SystemInfo.getProcessInfo");
  return { pids: new Set(processInfo.map((p) => p.id)), cpuMs: processInfo.reduce((a, p) => a + p.cpuTime * 1000, 0) };
}

export const waitHttp = async (url, ms) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return true;
    } catch {}
    await sleep(500);
  }
  return false;
};

// Starts Chrome on its own debugging port. Returns { proc, profileDir, port,
// version, browser, stop() }.
export async function launchChrome({ port, width, height, headed = false, uncapped = false, chrome = chromePath(), extra = [] }) {
  if (ownersChrome(chrome)) throw new Error(`Not launching the owner's Chrome (${chrome}) for a bench: use Chrome for Testing (npm run bench:chrome)`);
  // Another agent's Chrome on this port would answer in ours' place, and its
  // tabs would be closed as if they were the bench's. (Windows only: the Mac
  // is left as it was.)
  if (WINDOWS && (await waitHttp(`http://127.0.0.1:${port}/json/version`, 1))) throw new Error(`port ${port} already has a Chrome`);
  const profileDir = mkdtempSync(join(tmpdir(), "bench-map-chrome-"));
  const proc = spawn(
    chrome,
    [
      ...(headed ? [] : ["--headless=new"]),
      "--enable-unsafe-webgpu",
      // Frames as fast as they come, not held to the display's 60: shows the
      // headroom two renderers both at 60 would hide.
      ...(uncapped ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : []),
      "--mute-audio",
      `--user-data-dir=${profileDir}`,
      `--remote-debugging-port=${port}`,
      `--window-size=${width},${height}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      ...extra,
      "about:blank",
    ],
    { stdio: "ignore", detached: false }
  );
  // Killed with this process however it ends (guard.mjs): an orphaned
  // headless Chrome kept its renderer at ~90 % CPU for hours.
  track(proc, profileDir);
  const c = { proc, profileDir, port };
  c.stop = async () => {
    c.browser?.close();
    if (proc.exitCode === null) {
      const exited = new Promise((r) => proc.once("exit", r));
      killTree(proc.pid);
      // Not gone in 5 s: killed outright.
      const hard = setTimeout(() => killTree(proc.pid, "SIGKILL"), 5000);
      await exited;
      clearTimeout(hard);
    }
    dropProfile(profileDir);
  };
  if (!(await waitHttp(`http://127.0.0.1:${port}/json/version`, 30000))) {
    await c.stop();
    throw new Error("Chrome did not start");
  }
  c.version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  c.browser = new Cdp(c.version.webSocketDebuggerUrl);
  return c;
}

// The device a tool measures as: the Mac (1470×745 at 1×, the sharpness
// held at 1) or, with --phone, a proxy for the iPhone 17 the owner saw the
// freezes on: its viewport (402×874 CSS px at 3×, touch), the phones' memory
// budget (memory.ts, ?memoria=baja), the CPU slowed 4× (CDP) and the map's
// own dynamic resolution (no ?nitidez). Only a proxy: Safari compiles
// pipelines and paints canvases at its own pace.
export const PHONE = { width: 402, height: 874, dpr: 3, mobile: true, throttle: 4 };
export function deviceFrom(args) {
  const phone = args.includes("--phone");
  const i = args.indexOf("--throttle");
  const throttle = i >= 0 ? Number(args[i + 1]) : phone ? PHONE.throttle : 1;
  // --display 2560x1440@1.5: a real screen (CSS size at its pixel ratio:
  // a 4K panel at 150 %; 1512x982@2 a 14" MacBook Pro), with the map's own
  // dynamic resolution, as the owner sees it (the default measures a small
  // window at 1× with the sharpness held).
  const k = args.indexOf("--display");
  if (k >= 0) {
    const m = /^(\d+)x(\d+)(?:@([\d.]+))?$/.exec(args[k + 1] ?? "");
    if (!m) throw new Error("--display WIDTHxHEIGHT[@ratio]");
    return { width: +m[1], height: +m[2], dpr: +(m[3] ?? 1), mobile: false, throttle, phone: false, query: "" };
  }
  return phone
    ? { ...PHONE, throttle, phone: true, query: "&memoria=baja" }
    : { width: 1470, height: 745, dpr: 1, mobile: false, throttle, phone: false, query: "&nitidez=1" };
}

// A new tab with the prelude in place, at the given size (and, for the
// phone proxy, its pixel ratio, touch and a slowed CPU).
export async function openPage(c, width, height, { dpr = 1, mobile = false, throttle = 1 } = {}) {
  const { targetId } = await c.browser.send("Target.createTarget", { url: "about:blank" });
  const page = new Cdp(`ws://127.0.0.1:${c.port}/devtools/page/${targetId}`);
  page.browser = c.browser;
  page.targetId = targetId;
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDE });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: SETTLE });
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile });
  if (mobile) await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  if (throttle > 1) await page.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  return page;
}

// Waits, in the page, until the map has settled after a setup: the fine and
// ultra tiles wanted are all ready, no GPU texture made
// for `quietMs`, no model card waiting to be baked and no budgeted work
// queued (frameWork.ts). Gives up after `maxMs`. Returns how long it took and
// whether it settled.
export const SETTLE = `
window.__settle = async (quietMs = 3000, maxMs = 30000) => {
  const t0 = performance.now();
  let texCount = -1, texAt = performance.now();
  for (;;) {
    const d = window.mapa.scene.debug();
    const s = d.streams;
    const tiles = s.fine.ready >= s.fine.wanted && (!s.ultra || s.ultra.ready >= s.ultra.wanted);
    const n = d.renderer.info?.memory?.textures ?? 0;
    if (n !== texCount) { texCount = n; texAt = performance.now(); }
    const lastTex = Math.max(texAt, window.__made?.lastTexture ?? 0);
    const cards = d.models?.cardsPending?.() ?? 0;
    // [package 3] Towns built in the worker queue no budgeted work while they build.
    const work = (d.work?.pending?.() ?? 0) + (d.towns?.busy?.() ? 1 : 0);
    const now = performance.now();
    if (tiles && now - lastTex >= quietMs && cards === 0 && work === 0) return { ms: Math.round(now - t0), settled: true };
    if (now - t0 > maxMs) return { ms: Math.round(now - t0), settled: false, tiles: s.fine.ready + "/" + s.fine.wanted, cards, work, sinceTexture: Math.round(now - lastTex) };
    await new Promise((r) => setTimeout(r, 250));
  }
};`;

// Waits for window.mapa.scene after a navigation.
export async function waitForMap(page) {
  // The map's own message (BibleMap.tsx: no graphics device, no WebGPU, not loaded) ends the wait at once.
  // Asked in short questions, each with its own limit: a map that opens makes
  // Chrome drop the map the tab had before (BibleMap.tsx), and a question on
  // its way just then was never answered, with the machine's bench lock held.
  const ask = () =>
    Promise.race([
      page.eval(`(() => { if (window.mapa && window.mapa.scene) return true; const said = /El mapa no pudo preparar los gráficos|No se pudo cargar el mapa|El mapa en 3D necesita un navegador reciente/.exec(document.body?.innerText ?? ""); return said ? said[0] : false; })()`).catch(() => false),
      sleep(5000).then(() => false),
    ]);
  let ready = false;
  for (const until = Date.now() + 120000; !ready && Date.now() < until; ) if (!(ready = await ask())) await sleep(200);
  if (typeof ready === "string") throw new Error(`the map did not open, nothing was measured: «${ready}»${/gráficos/.test(ready) ? " (no graphics device: too many map tabs or a game on the card; try again when it is freer)" : ""}`);
  if (!ready) {
    const seen = await Promise.race([page.eval(`JSON.stringify({ url: location.href, mapa: typeof window.mapa, canvas: document.querySelectorAll("canvas").length, making: document.querySelector("[data-making]")?.dataset.making ?? null, text: document.body?.innerText.slice(0, 160) })`).catch((e) => String(e)), sleep(5000).then(() => "the tab does not answer")]);
    throw new Error(`window.mapa never came: ${seen}`);
  }
  // A device lost later leaves the page counting frames with nothing drawn: the bench asks for __deviceLost at the end.
  await page.eval(`(() => { window.mapa.scene.debug().renderer.backend?.device?.lost.then((i) => (window.__deviceLost = i.message || i.reason || "lost")); return true; })()`);
  // Windows always has a software adapter to fall back on (the Mac has none):
  // every tool that waits for the map refuses it here.
  if (WINDOWS) await adapterOf(page);
}

/**
 * The graphics adapter the map draws on (its renderer's own device), in
 * words. A software one (SwiftShader, or Windows' Basic Render Driver) throws
 * an error marked `fatal`: its times say nothing about the map.
 */
export async function adapterOf(page) {
  const { name, fallback } = await page.eval(`(async () => {
    const i = window.mapa?.scene?.debug().renderer.backend?.device?.adapterInfo ?? (await navigator.gpu?.requestAdapter())?.info;
    return i ? { name: [i.vendor, i.architecture, i.description].filter(Boolean).join(" ") || "adapter", fallback: !!i.isFallbackAdapter } : { name: "no WebGPU adapter" };
  })()`);
  if (fallback || /swiftshader|llvmpipe|warp|basic render|^microsoft/i.test(name))
    throw Object.assign(new Error(`Chrome draws in software (${name}), not on the graphics card: nothing to measure. Look at chrome://gpu in ${chromePath()} (--headed), and at the card's driver.`), { fatal: true });
  return name;
}
