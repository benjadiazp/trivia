// Load timing of the map: first picture, map ready, ground settled, bytes by kind.
// node load.mjs --url http://localhost:3057 [--net none|4g|slow] [--year 30] [--renderer webgpu]
// (npm run bench:mapa -- --load 4g serves the build and runs this.)
import { launchChrome, openPage, sleep, deviceFrom } from "../chrome.mjs";
const DEV = deviceFrom(process.argv.slice(2));
import { writeFileSync } from "node:fs";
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
const NET = opt("net", "none");
const RENDERER = opt("renderer", "webgpu");
const PARAMS = opt("params", "");
const NETS = {
  none: null,
  // A good home connection / fast 4G, and a slow 4G phone.
  "4g": { latency: 40, downloadThroughput: (20e6 / 8), uploadThroughput: (5e6 / 8) },
  slow: { latency: 150, downloadThroughput: (4e6 / 8), uploadThroughput: (1e6 / 8) },
};
const c = await launchChrome({ port: 9900 + Math.floor(Math.random() * 90), width: DEV.width, height: DEV.height });
const page = await openPage(c, DEV.width, DEV.height, DEV);
await page.send("Network.enable");
await page.send("Network.setCacheDisabled", { cacheDisabled: true });
if (NETS[NET]) await page.send("Network.emulateNetworkConditions", { offline: false, ...NETS[NET] });
const reqs = new Map();
const kinds = {};
let t0 = 0;
const timeline = [];
page.listeners.push((m) => {
  if (m.method === "Network.responseReceived") {
    const r = m.params.response;
    reqs.set(m.params.requestId, { url: r.url, mime: r.mimeType, enc: r.headers["content-encoding"] || r.headers["Content-Encoding"] || "" });
  }
  if (m.method === "Network.loadingFinished") {
    const r = reqs.get(m.params.requestId);
    if (!r) return;
    const u = new URL(r.url);
    const p = u.pathname;
    const k = p.startsWith("/_next/static/chunks") ? (p.endsWith(".css") ? "css" : "js") : p.startsWith("/models/") ? "models" : p.startsWith("/terrain/fine") ? "terrain fine" : p.startsWith("/terrain/ultra") ? "terrain ultra" : p.startsWith("/terrain") ? "terrain coarse" : p.startsWith("/audio") || p.startsWith("/sfx") ? "audio" : p.startsWith("/_next/static/media") ? "fonts/media" : r.mime.includes("html") ? "html" : "other";
    const e = (kinds[k] ??= { n: 0, bytes: 0, enc: new Set() });
    e.n++;
    e.bytes += m.params.encodedDataLength;
    if (r.enc) e.enc.add(r.enc);
    timeline.push([Math.round(m.params.timestamp * 1000 - t0), k, m.params.encodedDataLength, p.split("/").pop()]);
  }
});
const { timestamp } = await page.send("Runtime.evaluate", { expression: "0" }).then(() => ({ timestamp: 0 }));
const start = Date.now();
await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?${RENDERER}${DEV.query}&medir${PARAMS}` });
// t0 in CDP monotonic seconds: take it from the first request.
const firstReq = await new Promise((res) => page.listeners.push((m) => m.method === "Network.requestWillBeSent" && res(m.params.timestamp)));
t0 = firstReq * 1000;
const marks = {};
const until = Date.now() + 240000;
while (Date.now() < until) {
  const s = await page
    .eval(`(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const fcp = performance.getEntriesByName("first-contentful-paint")[0];
      const m = window.mapa;
      const d = m?.scene?.debug?.();
      const st = d?.streams;
      return { fcp: fcp ? Math.round(fcp.startTime) : null, dcl: nav ? Math.round(nav.domContentLoadedEventEnd) : null, canvas: document.querySelectorAll("canvas").length, mapa: !!(m && m.scene), tiles: st ? [st.fine.ready, st.fine.wanted, st.ultra?.ready, st.ultra?.wanted] : null, now: Math.round(performance.now()) };
    })()`)
    .catch(() => null);
  if (s) {
    if (s.fcp && !marks.fcp) marks.fcp = s.fcp;
    if (s.dcl && !marks.dcl) marks.dcl = s.dcl;
    if (s.canvas && !marks.canvas) marks.canvas = s.now;
    if (s.mapa && !marks.mapa) marks.mapa = s.now;
    if (s.tiles && s.tiles[1] > 0 && s.tiles[0] >= s.tiles[1] && (s.tiles[3] == null || s.tiles[2] >= s.tiles[3]) && !marks.settled) marks.settled = s.now;
    if (marks.settled && s.now - marks.settled > 3000) break;
  }
  await sleep(100);
}
// The longest main-thread blocks during load.
const loaf = await page.eval(`(window.__loaf || []).map((e) => [Math.round(e.startTime), Math.round(e.duration)]).sort((a, b) => b[1] - a[1]).slice(0, 8)`);
await page.close();
await c.stop();
const out = { net: NET, load: +(await machineLoad()).value.toFixed(2), marks, kinds: Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, { n: v.n, MB: +(v.bytes / 1e6).toFixed(2), enc: [...v.enc].join(",") }])), loafTop: loaf, firstModelMs: timeline.find((t) => t[1] === "models")?.[0], lastBeforeSettled: timeline.filter((t) => t[0] < (marks.settled ?? 1e9)).length };
console.log(JSON.stringify(out, null, 1));
if (opt("out", null)) writeFileSync(opt("out"), JSON.stringify(out, null, 1));
