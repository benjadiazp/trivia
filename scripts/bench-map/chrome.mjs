// A headless Chrome of its own over the DevTools protocol, for the map's
// benchmarks (scripts/bench-map.mjs) and heap checks (scripts/bench-map/heap.mjs).
// Node's own WebSocket, no dependency; a temporary profile, never the owner's.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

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
  close() {
    this.ws.close();
  }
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
export async function launchChrome({ port, width, height, headed = false, uncapped = false, chrome = CHROME_PATH, extra = [] }) {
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
    { stdio: "ignore" }
  );
  const c = { proc, profileDir, port };
  c.stop = async () => {
    c.browser?.close();
    if (proc.exitCode === null) {
      const exited = new Promise((r) => proc.once("exit", r));
      proc.kill();
      await exited;
    }
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  };
  if (!(await waitHttp(`http://127.0.0.1:${port}/json/version`, 30000))) {
    await c.stop();
    throw new Error("Chrome did not start");
  }
  c.version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  c.browser = new Cdp(c.version.webSocketDebuggerUrl);
  return c;
}

// A new tab with the prelude in place, at the given size.
export async function openPage(c, width, height) {
  const { targetId } = await c.browser.send("Target.createTarget", { url: "about:blank" });
  const page = new Cdp(`ws://127.0.0.1:${c.port}/devtools/page/${targetId}`);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRELUDE });
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  return page;
}

// Waits for window.mapa.scene after a navigation.
export async function waitForMap(page) {
  const ready = await page.eval(`(async () => { for (let i = 0; i < 600; i++) { if (window.mapa && window.mapa.scene) return true; await new Promise((r) => setTimeout(r, 200)); } return false; })()`);
  if (!ready) {
    const seen = await page.eval(`JSON.stringify({ url: location.href, mapa: typeof window.mapa, canvas: document.querySelectorAll("canvas").length, text: document.body?.innerText.slice(0, 160) })`).catch((e) => String(e));
    throw new Error(`window.mapa never came: ${seen}`);
  }
}
