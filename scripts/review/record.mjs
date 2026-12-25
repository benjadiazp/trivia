// Records the app's own page to an MP4 for the outside reviewer (ask.mjs), in
// the benches' Chrome for Testing: a temporary profile, muted, headless.
//   node scripts/review/record.mjs --out <dir> [--url http://localhost:3085] jesus:10 jesus:3:cold trivia-ladder ...
// A clip is a story's step (<journey>:<step>, recorded 20 s or --secs) or a
// name in clips.mjs (the map's interactions, the other pages, the games).
// A step is recorded warm: it is opened once, the step before it is shown, and
// the clip starts as it is opened again, as a host would come to it. `:cold`
// opens it on a fresh page with no wait.
// A clock in the corner counts the seconds since the action, and a ring shows
// each press. Beside x.mp4: x.json (what it should show, when the card's title
// came, errors, the commit) and x.jpg (twelve stills). Neither is given to the
// reviewer. No bench lock: this is for looking, and a busy PC makes a clip
// stutter.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launchChrome, openPage, sleep, waitForMap } from "../bench-map/chrome.mjs";
import { CLIPS } from "./clips.mjs";
import { sheet } from "./frames.mjs";
import { mp4 } from "./mp4.mjs";

const FPS = 30;
const [W, H] = [1280, 720];
const args = process.argv.slice(2);
const take = (name, fallback) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : fallback);
const out = take("--out", null);
const url = take("--url", "http://localhost:3085");
const secsAsked = Number(take("--secs", 0));
const port = Number(take("--port", 9385));
if (!out || !args.length) {
  console.log(`node scripts/review/record.mjs --out <dir> <journey>:<step>[:cold] | ${Object.keys(CLIPS).join(" | ")}`);
  process.exit(2);
}
mkdirSync(out, { recursive: true });
const journeys = JSON.parse(readFileSync(new URL("../../src/data/journeys.json", import.meta.url), "utf8"));

// The clip is always 1280x720; the games and pages are laid out as on a TV.
const sizeOf = (clip) => clip.size ?? (clip.path.startsWith("/estudio/mapa") ? [W, H] : [1920, 1080]);

/** A story's step as a clip like those in clips.mjs. */
function stepClip(name) {
  const [journey, n, how] = name.split(":");
  const step = Number(n);
  const s = journeys.find((j) => j.id === journey)?.steps[step];
  if (!s) throw new Error(`no clip or story step ${name}`);
  const id = JSON.stringify(journey);
  return {
    path: "/estudio/mapa?medir",
    secs: 20,
    title: s.title,
    expect: `${s.title}\n\n${s.text}`,
    setup: async (p) => {
      if (how === "cold") return;
      await p.js(`mapa.chooseJourney(${id}); await sleep(1500);`);
      await p.js(`mapa.goToStep(${step}); await sleep(4000);`);
      await p.settle(90000);
      await p.js(`mapa.goToStep(${step > 0 ? step - 1 : 1}); await sleep(5000);`);
      await p.settle(40000);
    },
    // The hooks are made again once a journey is chosen: goToStep is asked of the new ones.
    run: (p) => p.js(how === "cold" ? `mapa.chooseJourney(${id}); await sleep(300); window.mapa.goToStep(${step});` : `mapa.goToStep(${step});`),
  };
}

// In the page: shares this very tab, encodes 30 frames a second (a frame
// missed by a busy PC is the one before, repeated) and draws clock and ring.
const CAPTURE = (title) => `(async () => {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: ${FPS}, width: ${W}, height: ${H} }, audio: false, preferCurrentTab: true });
  const track = stream.getVideoTracks()[0], got = track.getSettings();
  if (got.displaySurface !== "browser") { track.stop(); throw new Error("not a tab: " + got.displaySurface); }
  const top = "position:fixed;z-index:2147483647;pointer-events:none;";
  const clock = document.createElement("div");
  clock.style.cssText = top + "right:8px;top:8px;background:#000;color:#fff;font:bold 34px/1.2 monospace;padding:2px 10px";
  clock.style.zoom = innerWidth / ${W};
  clock.textContent = "0.0 s";
  // On <html>: a page may draw its body again.
  document.documentElement.append(clock);
  addEventListener("pointerdown", (e) => {
    const ring = document.createElement("div");
    ring.style.cssText = top + "width:44px;height:44px;margin:-22px;border:5px solid #f0f;border-radius:50%;left:" + e.clientX + "px;top:" + e.clientY + "px";
    document.documentElement.append(ring);
    setTimeout(() => ring.remove(), 600);
  }, true);
  const R = (window.__review = { t0: null, titleAt: null, chunks: [], sizes: [], keys: [], avcC: null, missed: 0, held: [0, 0], failed: null });
  const tick = () => {
    if (R.t0 !== null) {
      const t = (performance.now() - R.t0) / 1000;
      clock.textContent = t.toFixed(1) + " s";
      if (R.titleAt === null && [...document.querySelectorAll("h2")].some((h) => h.textContent === ${JSON.stringify(title ?? null)} && h.getClientRects().length)) R.titleAt = t;
    }
    if (!R.over) requestAnimationFrame(tick);
  };
  tick();
  const enc = new VideoEncoder({
    output: (c, meta) => {
      if (meta?.decoderConfig?.description && !R.avcC) R.avcC = new Uint8Array(meta.decoderConfig.description instanceof ArrayBuffer ? meta.decoderConfig.description : meta.decoderConfig.description.buffer);
      const b = new Uint8Array(c.byteLength);
      c.copyTo(b);
      if (c.type === "key") R.keys.push(R.sizes.length);
      R.sizes.push(b.length);
      R.chunks.push(b);
    },
    error: (e) => (R.failed = String(e)),
  });
  const config = { codec: "avc1.640028", width: ${W}, height: ${H}, bitrate: 6e6, framerate: ${FPS}, latencyMode: "realtime", avc: { format: "avc" } };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error("this Chrome writes no H.264");
  enc.configure(config);
  const canvas = new OffscreenCanvas(${W}, ${H}), g = canvas.getContext("2d", { alpha: false });
  const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 4 }).readable.getReader();
  let sent = 0, first = null;
  const send = () => {
    const f = new VideoFrame(canvas, { timestamp: Math.round((sent * 1e6) / ${FPS}), duration: Math.round(1e6 / ${FPS}) });
    enc.encode(f, { keyFrame: sent % ${FPS} === 0 });
    f.close();
    sent++;
  };
  R.done = (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done || R.over) { value?.close(); break; }
      if (R.t0 === null) { value.close(); continue; }
      first ??= value.timestamp;
      const n = Math.round(((value.timestamp - first) / 1e6) * ${FPS});
      // The frames before this one still show the picture before it.
      if (n - sent > R.held[1]) R.held = [sent / ${FPS}, n - sent];
      while (sent > 0 && sent < n) { send(); R.missed++; }
      g.drawImage(value, 0, 0, ${W}, ${H});
      value.close();
      if (n >= sent) send();
    }
    track.stop();
    await enc.flush();
  })();
  return { width: got.width, height: got.height, frameRate: got.frameRate };
})()`;

async function record(chrome, name, clip) {
  const file = join(out, `${name.replaceAll(":", "-")}.mp4`);
  const page = await openPage(chrome, ...sizeOf(clip));
  const errors = [];
  page.listeners.push((m) => {
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 300) ?? m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
  });
  // The benches' pages keep localStorage from being written. This profile is
  // thrown away, and the games' records are part of what is looked at.
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "Storage.prototype.setItem = function (k, v) { this[k] = v; };" });
  const mouse = (type, x, y, more = {}) => page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, ...more });
  // What was done, and when: for whoever checks the answers.
  let began = null;
  const done = [];
  const p = {
    page,
    sleep,
    note: (what) => began && done.push(`${((Date.now() - began) / 1000).toFixed(1)} s: ${what}`),
    js: (body) => page.eval(`(async () => { const mapa = window.mapa; const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); ${body}\n})()`),
    settle: async (ms = 60000) => console.log("  settled", JSON.stringify(await page.eval(`window.__settle(2500, ${ms})`))),
    async tap(x, y) {
      await mouse("mouseMoved", x, y, { button: "none" });
      await mouse("mousePressed", x, y);
      await sleep(60);
      await mouse("mouseReleased", x, y);
    },
    /** Presses the first shown button, link or field whose name (text, label or title) matches `re`; waits for it up to `ms`. */
    async press(re, ms = 6000) {
      for (const until = Date.now() + ms; ; await sleep(150)) {
        const at = await page.eval(`(() => { const re = ${re}; for (const e of document.querySelectorAll("button, a, input, [role=button], [role=option], summary, label")) { const b = e.getBoundingClientRect(); if (!b.width || e.disabled || getComputedStyle(e).visibility === "hidden") continue; if ([e.textContent, e.getAttribute("aria-label"), e.title, e.placeholder].some((t) => t && re.test(t.trim()))) { e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; } } return null; })()`);
        if (at) return p.tap(...at);
        if (Date.now() > until) throw new Error(`nothing to press for ${re}`);
      }
    },
    async drag(x0, y0, x1, y1, ms = 1500) {
      await mouse("mouseMoved", x0, y0, { button: "none" });
      await mouse("mousePressed", x0, y0);
      const n = Math.round(ms / 33);
      for (let i = 1; i <= n; i++) {
        await mouse("mouseMoved", x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, { buttons: 1 });
        await sleep(33);
      }
      await mouse("mouseReleased", x1, y1);
    },
    wheel: (x, y, deltaY) => page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY }),
    async key(key) {
      const more = key === "Enter" ? { code: "Enter", windowsVirtualKeyCode: 13, text: "\r" } : key === "Escape" ? { code: "Escape", windowsVirtualKeyCode: 27 } : key.length === 1 ? { text: key } : {};
      await page.send("Input.dispatchKeyEvent", { type: "keyDown", key, ...more });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, ...more, text: undefined });
    },
    type: (text) => page.send("Input.insertText", { text }),
    text: () => page.eval("document.body.innerText"),
  };
  // ?medir gives the map's hooks without ?depurar's panel, which would be in the shot.
  await page.send("Page.navigate", { url: url + clip.path });
  if (clip.path.startsWith("/estudio/mapa")) await waitForMap(page);
  else await sleep(3000);
  await clip.setup?.(p);
  const r = await page.send("Runtime.evaluate", { userGesture: true, awaitPromise: true, returnByValue: true, expression: CAPTURE(clip.title) });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  const secs = secsAsked || clip.secs;
  began = Date.now();
  await page.eval("void (window.__review.t0 = performance.now())");
  let scriptError = null;
  void Promise.resolve(clip.run(p)).catch((e) => (scriptError = String(e.message ?? e)));
  await sleep(secs * 1000);
  const n = await p.js(`const R = window.__review; R.over = true; await R.done; if (R.failed) throw new Error(R.failed); R.file = new Uint8Array(await new Blob(R.chunks).arrayBuffer()); return { bytes: R.file.length, sizes: R.sizes, keys: R.keys, missed: R.missed, held: R.held, avcC: [...R.avcC], titleAt: R.titleAt, lost: window.__deviceLost ?? null };`);
  const parts = [];
  for (let at = 0; at < n.bytes; at += 3e6)
    parts.push(Buffer.from(await p.js(`const b = window.__review.file.subarray(${at}, ${at + 3e6}); let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s);`), "base64"));
  await page.close();
  writeFileSync(file, mp4({ data: Buffer.concat(parts), sizes: n.sizes, keys: n.keys, avcC: Buffer.from(n.avcC), width: W, height: H, fps: FPS }));
  const read = await sheet(chrome, file, file.replace(/mp4$/, "jpg"));
  const note = { clip: name, expect: clip.expect ?? null, titleAt: n.titleAt, done, scriptError, capture: r.result.value, bytes: n.bytes, frames: n.sizes.length, repeated: n.missed, longestHold: { from: n.held[0], secs: n.held[1] / FPS }, read, lost: n.lost, errors: [...new Set(errors)].slice(0, 20), commit: execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(), at: new Date().toISOString() };
  writeFileSync(file.replace(/mp4$/, "json"), JSON.stringify(note, null, 1));
  console.log(name, JSON.stringify({ secs: read.secs, capture: note.capture, repeated: n.missed, longestHold: note.longestHold, titleAt: n.titleAt, scriptError, lost: n.lost, errors: note.errors.length }));
}

/** In a Chrome of its own: a fresh profile, and no map left from the clip before. */
async function recordAlone(name) {
  const clip = CLIPS[name] ?? stepClip(name);
  const [width, height] = sizeOf(clip);
  const chrome = await launchChrome({
    port,
    // What is captured is the window's inside, whatever size is emulated: this leaves the page its whole size.
    width: width + 22,
    height: height + 212,
    // Shares the tab that asks, with no picker: nothing else can be chosen.
    extra: ["--auto-accept-this-tab-capture"],
  });
  try {
    await record(chrome, name, clip);
  } finally {
    await chrome.stop();
  }
}

for (const name of args)
  try {
    // A busy PC sometimes gives no picture in time: once more, then left.
    await recordAlone(name).catch((e) => {
      if (!/Timeout starting video source|did not open/.test(e.message)) throw e;
      return recordAlone(name);
    });
  } catch (e) {
    console.log(`${name}: NOT RECORDED: ${e.message}`);
  }
