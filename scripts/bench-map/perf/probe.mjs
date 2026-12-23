// Deep probe of the Bible map (WebGPU): per-pass GPU timestamps, CPU per
// rendered object, the JS CPU profile, allocation sampling, GPU textures and
// buffers created, pipelines compiled, React commits, while orbiting a view.
//
// node /tmp/bench-map-perf-probe.mjs --url http://localhost:3057 --view calle [--secs 8] [--warm 20] [--params "&memoria=baja"]
import { launchChrome, openPage, waitForMap, sleep, deviceFrom } from "../chrome.mjs";
const DEV = deviceFrom(process.argv.slice(2));
import { writeFileSync } from "node:fs";
import { PRE } from "./hooks.mjs";
import { guard } from "../guard.mjs";
import { TMP } from "../machine.mjs";
// One bench at a time machine-wide (or under the bench that started this), no orphaned Chrome.
await guard(process.argv.slice(2));

const args = process.argv.slice(2);
const opt = (n, f) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : f;
};
const URL_ = opt("url", "http://localhost:3057");
const VIEW = opt("view", "calle");
const SECS = Number(opt("secs", 8));
const WARM = Number(opt("warm", 20));
const PARAMS = opt("params", "");
const RENDERER = opt("renderer", "webgpu");
const OUT = opt("out", `${TMP}/bench-map-perf-probe-${VIEW}${PARAMS.replace(/[^a-z0-9]/gi, "")}.json`);

const VIEWS = {
  "1km": `await B.go(30, "jerusalen", 0.1);`,
  calle: `await B.go(30, "jerusalen", 0.1); B.pose(0.004, 0.0008);`,
  mediterraneo: `await B.go(30, "jerusalen", 60);`,
  patios: `await B.go(-1000, "jerusalen", 0.025);`,
  babilonia: `await B.go(-539, "babilonia", 0.1);`,
  tormenta: `await B.go(30, "jerusalen", 0.1); mapa.weather.setWeatherMode("storm");`,
  historia: `mapa.chooseJourney("babilonia-539"); await B.sleep(6000); mapa.goToStep(2); await B.sleep(2000);`,
  gabaon: `mapa.chooseJourney("gabaon"); await B.sleep(6000); mapa.goToStep(3); await B.sleep(2000);`,
  // The countryside at work (countryside.ts): over a reaping crew by Jerusalén, ~150 m off.
  campo: `await B.go(30, "jerusalen", 0.1); await B.sleep(4000); const c = mapa.scene.debug().countryside; const w = c.where("reap") ?? c.where("glean") ?? c.where("flock"); if (w) { const { camera, controls } = mapa.scene.debug(); controls.target.set(w.x, w.y, w.z); camera.position.set(w.x + 0.012, w.y + 0.006, w.z + 0.008); controls.update(); } await B.sleep(3000);`,
};


// After the map is up: per-pass timestamps and CPU per rendered object.
const HOOK = `
(() => {
  const r = mapa.scene.debug().renderer;
  const be = r.backend;
  const P = window.__probe = { passes: {}, passFrames: 0, objs: {}, renders: 0, renderMs: 0, on: false, labels: new Map() };
  let cur = null;
  const label = (ctx) => {
    const rt = ctx.renderTarget;
    const cam = ctx.camera;
    let l = rt ? (rt.texture?.name || rt.name || "rt") + " " + (rt.width + "x" + rt.height) + (rt.depthTexture && rt.textures?.length === 0 ? " depth" : "") : "screen";
    // Shadow maps are drawn into three's "ShadowMap" targets; the post chain's
    // full-screen quads use an orthographic camera too, but into its own targets.
    if (rt?.texture?.name === "ShadowMap") l = "shadow " + l;
    else if (cam?.isOrthographicCamera) l = "post quad " + l;
    if (ctx.activeCubeFace) l += " cube" + ctx.activeCubeFace;
    return l;
  };
  const br = be.beginRender.bind(be);
  be.beginRender = (ctx) => { cur = label(ctx); return br(ctx); };
  const bc = be.beginCompute.bind(be);
  be.beginCompute = (g) => { cur = "compute " + (g?.name || (Array.isArray(g) ? "group" + g.length : g?.constructor?.name) || "?"); return bc(g); };
  const it = be.initTimestampQuery.bind(be);
  be.initTimestampQuery = (type, uid, d) => { P.labels.set(uid, cur); return it(type, uid, d); };
  for (const type of ["render", "compute"]) {
    const pool = be.timestampQueryPool[type];
    if (!pool) continue;
    const rq = pool._resolveQueries.bind(pool);
    pool._resolveQueries = async () => {
      const v = await rq();
      if (P.on) {
        const frames = new Set();
        for (const [uid, ms] of pool.timestamps) {
          const l = P.labels.get(uid) ?? uid.replace(/:f\\d+$/, "");
          P.passes[l] = P.passes[l] ?? { ms: 0, n: 0 };
          P.passes[l].ms += ms; P.passes[l].n++;
          frames.add(uid.match(/:f(\\d+)$/)?.[1]);
        }
        if (type === "render") P.passFrames += frames.size;
      }
      for (const uid of pool.timestamps.keys()) P.labels.delete(uid);
      return v;
    };
  }
  const name = (o, m) => {
    let n = o.name || "";
    let p = o.parent;
    let k = 0;
    while (!n && p && k++ < 6) { n = p.name || ""; p = p.parent; }
    return (n || o.type) + " | " + (m.name || m.type);
  };
  const rod = r._renderObjectDirect.bind(r);
  r._renderObjectDirect = (o, m, s, c, l, g, cc, pid) => {
    if (!P.on) return rod(o, m, s, c, l, g, cc, pid);
    const t0 = performance.now();
    const res = rod(o, m, s, c, l, g, cc, pid);
    const rt = r.getRenderTarget();
    const k = (rt?.texture?.name === "ShadowMap" ? "[shadow] " : c.isOrthographicCamera ? "[post] " : "") + name(o, m);
    const e = P.objs[k] ?? (P.objs[k] = { ms: 0, n: 0 });
    e.ms += performance.now() - t0; e.n++;
    return res;
  };
  const rr = r.render.bind(r);
  r.render = (s, c) => { const t0 = performance.now(); const x = rr(s, c); if (P.on) { P.renders++; P.renderMs += performance.now() - t0; } return x; };
  return "hooked";
})()`;

const B_PAGE = `
window.B = (() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const d = () => mapa.scene.debug();
  let orbiting = false, last = 0, angle = 0, center = null, radius = 0, lift = 0;
  window.__frames = null;
  const step = (now) => {
    if (orbiting && center) {
      angle += (12 * Math.PI / 180) * (last ? (now - last) / 1000 : 0);
      const { camera, controls } = d();
      camera.position.set(center.x + radius * Math.cos(angle), center.y + lift, center.z + radius * Math.sin(angle));
      controls.update();
    }
    if (window.__frames && last) window.__frames.push(now - last);
    last = now;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return {
    sleep,
    async go(year, place, distance) { mapa.setYear(year); await sleep(3000); mapa.scene.flyTo([place], { distance }); await sleep(4000); },
    pose(dx, dy) { const { camera, controls } = d(); const t = controls.target; camera.position.set(t.x + dx, t.y + dy, t.z); controls.update(); },
    orbit(on) {
      if (on) { const { camera, controls } = d(); center = controls.target.clone(); const off = camera.position.clone().sub(center); radius = Math.hypot(off.x, off.z); lift = off.y; angle = Math.atan2(off.z, off.x); }
      orbiting = on;
    },
  };
})();`;

const c = await launchChrome({ port: 9333 + Math.floor(Math.random() * 500), width: DEV.width, height: DEV.height, uncapped: args.includes("--uncapped") });
const page = await openPage(c, DEV.width, DEV.height, DEV);
await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE });
const out = { view: VIEW, params: PARAMS };
try {
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?${RENDERER}${PARAMS.includes("nitidez=") ? DEV.query.replace(/&nitidez=[^&]*/, "") : DEV.query}&depurar${PARAMS}` });
  await waitForMap(page);
  await page.eval(B_PAGE);
  out.hook = await page.eval(HOOK);
  await page.eval(`(async () => { ${VIEWS[VIEW]} })()`);
  // Tiles in, textures made and cards baked before the warm-up (B.settle).
  out.settle = await page.eval(`window.__settle()`);
  if (VIEW !== "historia" && VIEW !== "gabaon") await page.eval(`B.orbit(true)`);
  await sleep(WARM * 1000);
  // Phase 1: timing (no profiler).
  await page.eval(`(() => { const P = window.__probe; P.on = true; P.passes = {}; P.passFrames = 0; P.objs = {}; P.renders = 0; P.renderMs = 0; window.__frames = []; window.__react.commits = 0; window.__t0 = performance.now(); window.__heap0 = performance.memory.usedJSHeapSize; })()`);
  await sleep(SECS * 1000);
  Object.assign(
    out,
    await page.eval(`(() => {
      const P = window.__probe; P.on = false;
      const span = (performance.now() - window.__t0) / 1000;
      const f = window.__frames; window.__frames = null;
      const s = [...f].sort((a, b) => a - b);
      const frames = f.length;
      const passes = Object.entries(P.passes).map(([k, v]) => [k, +(v.ms / Math.max(1, P.passFrames)).toFixed(3), +(v.n / Math.max(1, P.passFrames)).toFixed(2)]).sort((a, b) => b[1] - a[1]);
      const objs = Object.entries(P.objs).map(([k, v]) => [k, +(v.ms / frames).toFixed(3), +(v.n / frames).toFixed(1)]).sort((a, b) => b[1] - a[1]);
      const prof = mapa.bench?.();
      return {
        span, fps: +(frames / span).toFixed(1), meanMs: +(f.reduce((a, b) => a + b, 0) / frames).toFixed(2), p95: s[Math.floor(s.length * 0.95)],
        renderCpuMs: +(P.renderMs / Math.max(1, P.renders)).toFixed(2), rendersPerFrame: +(P.renders / frames).toFixed(2),
        gpuPassesMsPerFrame: passes, gpuPassSum: +passes.reduce((a, p) => a + p[1], 0).toFixed(2),
        objCpu: objs.slice(0, 40), objCount: objs.length, objCpuSum: +objs.reduce((a, o) => a + o[1], 0).toFixed(2), drawsPerFrame: +objs.reduce((a, o) => a + o[2], 0).toFixed(0),
        reactCommitsPerSec: +(window.__react.commits / span).toFixed(1),
        heapDeltaMBperSec: +((performance.memory.usedJSHeapSize - window.__heap0) / 1e6 / span).toFixed(2),
        profiler: prof,
      };
    })()`)
  );
  // Phase 2: JS CPU profile.
  await page.send("Profiler.enable");
  await page.send("Profiler.setSamplingInterval", { interval: 200 });
  await page.send("Profiler.start");
  await sleep(SECS * 1000);
  const { profile } = await page.send("Profiler.stop");
  const self = {};
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const dt = profile.timeDeltas;
  const total = (profile.endTime - profile.startTime) / 1000;
  profile.samples.forEach((id, i) => {
    const n = byId.get(id);
    const cf = n.callFrame;
    const k = `${cf.functionName || "(anon)"} ${(cf.url || "").split("/").pop()}:${cf.lineNumber}:${cf.columnNumber}`;
    self[k] = (self[k] || 0) + (dt[i] || 0) / 1000;
  });
  out.cpuProfile = { spanMs: total, top: Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, v]) => [k, +(v / (total / 1000)).toFixed(1)]) };
  // Phase 3: allocation sampling (including garbage).
  await page.send("HeapProfiler.enable");
  await page.send("HeapProfiler.startSampling", { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const t0 = Date.now();
  await sleep(SECS * 1000);
  const { profile: hp } = await page.send("HeapProfiler.stopSampling");
  const span = (Date.now() - t0) / 1000;
  const alloc = {};
  let all = 0;
  const walk = (n) => {
    const cf = n.callFrame;
    const k = `${cf.functionName || "(anon)"} ${(cf.url || "").split("/").pop()}:${cf.lineNumber}:${cf.columnNumber}`;
    alloc[k] = (alloc[k] || 0) + n.selfSize;
    all += n.selfSize;
    for (const ch of n.children) walk(ch);
  };
  walk(hp.head);
  out.alloc = { MBperSec: +(all / 1e6 / span).toFixed(2), top: Object.entries(alloc).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => [k, +(v / 1e6 / span).toFixed(3)]) };
  // GPU inventory.
  out.gpu = await page.eval(`(() => {
    const g = window.__gpu;
    const tex = [...g.tex.values()];
    const groups = {};
    for (const t of tex) {
      const rt = (t.usage & 16) ? "RT " : "";
      const k = rt + (t.label || "(unnamed)") + " " + t.w + "x" + t.h + (t.l > 1 ? "x" + t.l : "") + " " + t.format + (t.mips > 1 ? " mips" : "") + (t.samples > 1 ? " msaa" + t.samples : "");
      const e = groups[k] ?? (groups[k] = { n: 0, MB: 0, stack: t.stack });
      e.n++; e.MB += t.bytes / 1e6;
    }
    const buf = [...g.buf.values()];
    const bgroups = {};
    for (const b of buf) { const k = (b.label || "(unnamed)") + " u" + b.usage; const e = bgroups[k] ?? (bgroups[k] = { n: 0, MB: 0 }); e.n++; e.MB += b.size / 1e6; }
    const r = mapa.scene.debug().renderer;
    return {
      texCount: tex.length, texMB: +(tex.reduce((a, t) => a + t.bytes, 0) / 1e6).toFixed(1),
      rtMB: +(tex.filter((t) => t.usage & 16).reduce((a, t) => a + t.bytes, 0) / 1e6).toFixed(1),
      texGroups: Object.entries(groups).sort((a, b) => b[1].MB - a[1].MB).slice(0, 60).map(([k, v]) => [k, v.n, +v.MB.toFixed(1), v.stack.slice(0, 300)]),
      bufCount: buf.length, bufMB: +(buf.reduce((a, b) => a + b.size, 0) / 1e6).toFixed(1),
      bufGroups: Object.entries(bgroups).sort((a, b) => b[1].MB - a[1].MB).slice(0, 15).map(([k, v]) => [k, v.n, +v.MB.toFixed(1)]),
      shaders: g.shaders, shaderMs: +g.shaderMs.toFixed(0), pipelines: g.pipes.length, pipeSyncMs: +g.pipeMs.toFixed(0),
      pipesAsync: g.pipes.filter((p) => p.async).length,
      info: r.info.memory,
      heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6),
    };
  })()`);
} catch (e) {
  out.error = String(e.stack || e);
} finally {
  await page.close();
  await c.stop();
}
writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(OUT, out.error ?? "", out.fps, "fps", out.gpuPassSum, "ms GPU passes");
