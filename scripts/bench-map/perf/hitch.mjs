// Deep probe of the Bible map (WebGPU): per-pass GPU timestamps, CPU per
// rendered object, the JS CPU profile, allocation sampling, GPU textures and
// buffers created, pipelines compiled, React commits, while orbiting a view.
//
// node /tmp/bench-map-perf-probe.mjs --url http://localhost:3057 --view calle [--secs 8] [--warm 20] [--params "&memoria=baja"]
import { launchChrome, openPage, waitForMap, sleep } from "../chrome.mjs";
import { writeFileSync } from "node:fs";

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
const OUT = opt("out", `/tmp/bench-map-perf-probe-${VIEW}${PARAMS.replace(/[^a-z0-9]/gi, "")}.json`);

const VIEWS = {
  "1km": `await B.go(30, "jerusalen", 0.1);`,
  calle: `await B.go(30, "jerusalen", 0.1); B.pose(0.004, 0.0008);`,
  mediterraneo: `await B.go(30, "jerusalen", 60);`,
  patios: `await B.go(-1000, "jerusalen", 0.025);`,
  babilonia: `await B.go(-539, "babilonia", 0.1);`,
  tormenta: `await B.go(30, "jerusalen", 0.1); mapa.weather.setWeatherMode("storm");`,
  historia: `mapa.chooseJourney("babilonia-539"); await B.sleep(6000); mapa.goToStep(2); await B.sleep(2000);`,
  gabaon: `mapa.chooseJourney("gabaon"); await B.sleep(6000); mapa.goToStep(3); await B.sleep(2000);`,
};

// Installed before the page: GPU object inventory, pipeline compiles, React commits.
const PRE = `
(() => {
  window.__gpu = { tex: new Map(), buf: new Map(), pipes: [], shaders: 0, shaderMs: 0, pipeMs: 0 };
  const bpp = (f) => /^(rgba32|rg32float.*)/.test(f) ? 16 : /rgba16|rg32/.test(f) ? 8 : /^(rgba8|bgra8|rg16|r32|depth32|depth24|rgb10|rg11|rgb9)/.test(f) ? 4 : /^(rg8|r16|depth16)/.test(f) ? 2 : /^r8/.test(f) ? 1 : /bc1|etc2-rgb8|eac-r11/.test(f) ? 0.5 : /bc|astc-4x4|etc2-rgba|eac-rg/.test(f) ? 1 : 4;
  let tid = 0;
  const P = GPUDevice.prototype;
  const ct = P.createTexture;
  P.createTexture = function (d) {
    const t = ct.call(this, d);
    const s = d.size;
    const w = s.width ?? s[0], h = s.height ?? s[1] ?? 1, l = s.depthOrArrayLayers ?? s[2] ?? 1;
    const mips = d.mipLevelCount ?? 1;
    const samples = d.sampleCount ?? 1;
    let bytes = 0;
    for (let m = 0; m < mips; m++) bytes += Math.max(1, w >> m) * Math.max(1, h >> m) * (d.dimension === "3d" ? Math.max(1, l >> m) : l);
    bytes *= bpp(d.format) * samples;
    const st = (new Error().stack || "").split("\\n").slice(2, 9).map((x) => x.trim().replace(/^at /, "").replace(/https?:\\/\\/[^/]+\\/_next\\/static\\/chunks\\//, "")).join(" < ");
    const rec = { id: ++tid, label: d.label || "", w, h, l, mips, format: d.format, samples, usage: d.usage, bytes, stack: st };
    window.__gpu.tex.set(t, rec);
    const de = t.destroy;
    t.destroy = function () { window.__gpu.tex.delete(t); return de.call(this); };
    return t;
  };
  const cb = P.createBuffer;
  P.createBuffer = function (d) {
    const b = cb.call(this, d);
    window.__gpu.buf.set(b, { label: d.label || "", size: d.size, usage: d.usage });
    const de = b.destroy;
    b.destroy = function () { window.__gpu.buf.delete(b); return de.call(this); };
    return b;
  };
  const cs = P.createShaderModule;
  P.createShaderModule = function (d) { const t0 = performance.now(); const r = cs.call(this, d); window.__gpu.shaders++; window.__gpu.shaderMs += performance.now() - t0; return r; };
  for (const name of ["createRenderPipeline", "createComputePipeline"]) {
    const f = P[name];
    P[name] = function (d) { const t0 = performance.now(); const r = f.call(this, d); const ms = performance.now() - t0; window.__gpu.pipeMs += ms; window.__gpu.pipes.push({ t: t0, ms, kind: name, label: d.label || "", async: false }); return r; };
  }
  for (const name of ["createRenderPipelineAsync", "createComputePipelineAsync"]) {
    const f = P[name];
    P[name] = function (d) { const t0 = performance.now(); return f.call(this, d).then((r) => { window.__gpu.pipes.push({ t: t0, ms: performance.now() - t0, kind: name, label: d.label || "", async: true }); return r; }); };
  }
  window.__react = { commits: 0 };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject() { return 1; }, onCommitFiberRoot() { window.__react.commits++; }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, checkDCE() {} };
})();`;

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
    if (cam?.isOrthographicCamera) l = "ortho(shadow?) " + l;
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
    const k = (c.isOrthographicCamera ? "[shadow] " : "") + name(o, m);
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


const ACTIONS = {
  storm: { setup: `await B.go(30, "jerusalen", 0.1); await B.sleep(12000);`, act: `mapa.weather.setWeatherMode("storm")` },
  story: { setup: `await B.go(30, "jerusalen", 0.1); await B.sleep(12000);`, act: `mapa.chooseJourney("babilonia-539"); setTimeout(() => mapa.goToStep(2), 4000)` },
  gabaon: { setup: `await B.go(30, "jerusalen", 0.1); await B.sleep(12000);`, act: `mapa.chooseJourney("gabaon"); setTimeout(() => mapa.goToStep(3), 4000)` },
  year: { setup: `await B.go(-1000, "jerusalen", 0.1); await B.sleep(12000);`, act: `mapa.setYear(30)` },
  fly: { setup: `await B.go(30, "jerusalen", 0.1); await B.sleep(12000);`, act: `mapa.scene.flyTo(["capernaum"], { distance: 0.1 })` },
};
const A = ACTIONS[VIEW];
const c = await launchChrome({ port: 9333 + Math.floor(Math.random() * 500), width: 1470, height: 745 });
const page = await openPage(c, 1470, 745);
await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PRE });
let res;
try {
  await page.send("Page.navigate", { url: `${URL_}/estudio/mapa?${RENDERER}&nitidez=1&medir${PARAMS}` });
  await waitForMap(page);
  await page.eval(B_PAGE);
  await page.eval(`(async () => { ${A.setup} })()`);
  res = await page.eval(`(async () => {
    const p0 = window.__gpu.pipes.length, s0 = window.__gpu.shaders;
    window.__loaf.length = 0; window.__frames = [];
    const t0 = performance.now();
    ${A.act};
    await B.sleep(${SECS * 1000});
    const f = window.__frames; window.__frames = null;
    const long = f.filter((x) => x > 50);
    return { frames: f.length, over50: long.length, over100: f.filter((x) => x > 100).length, longest: Math.round(Math.max(...f)), sumOver50: Math.round(long.reduce((a, b) => a + b, 0)),
      newPipelines: window.__gpu.pipes.length - p0, newShaders: window.__gpu.shaders - s0,
      loafTop: window.__loaf.map((e) => ({ at: Math.round(e.startTime - t0), ms: Math.round(e.duration), scripts: e.scripts.slice(0, 3).map((s) => [Math.round(s.duration), s.sourceFunctionName, (s.sourceURL || "").split("/").pop() + ":" + s.sourceCharPosition]) })).sort((a, b) => b.ms - a.ms).slice(0, 6) };
  })()`);
} catch (e) { res = { error: String(e) }; }
page.close();
await c.stop();
console.log(VIEW, JSON.stringify(res));
