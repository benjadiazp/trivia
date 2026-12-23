// Page hooks shared by the performance tools (probe, first minute, hitch).
// Installed before the page: GPU object inventory, pipeline compiles, React commits.
export const PRE = `
(() => {
  // Deep enough to get past three's own frames to the map's code that drew.
  Error.stackTraceLimit = 40;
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
    P[name] = function (d) { const t0 = performance.now(); const r = f.call(this, d); const ms = performance.now() - t0; window.__gpu.pipeMs += ms; window.__gpu.pipes.push({ t: t0, ms, kind: name, label: d.label || "", async: false, fmt: (d.fragment?.targets ?? []).map((t) => t?.format ?? "-").join("+") + "|" + (d.depthStencil?.format ?? "") + "|" + (d.multisample?.count ?? 1) + "|" + (d.primitive?.cullMode ?? ""), stack: (new Error().stack || "").split("\\n").slice(2, 40).map((x) => x.trim().replace(/^at /, "").replace(/https?:\\/\\/[^/]+\\/_next\\/static\\/chunks\\//, "")).join(" < ") }); return r; };
  }
  for (const name of ["createRenderPipelineAsync", "createComputePipelineAsync"]) {
    const f = P[name];
    P[name] = function (d) { const t0 = performance.now(); return f.call(this, d).then((r) => { window.__gpu.pipes.push({ t: t0, ms: performance.now() - t0, kind: name, label: d.label || "", async: true }); return r; }); };
  }
  window.__react = { commits: 0 };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject() { return 1; }, onCommitFiberRoot() { window.__react.commits++; }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onScheduleFiberRoot() {}, checkDCE() {} };
})();`;

// --timers: which setTimeout callbacks took 5 ms and more, with the callback's
// own name and who set them. A long animation frame gives some no source at
// all. Many only end a wait (a promise's resolve): what then runs comes after
// the callback, so its time is the long frame's own figure for it, matched by
// when it started ('ms'; the callback alone is 'self').
// Asked for apart: with every callback wrapped, the frames' own lists name the
// wrapper in its place.
export const TIMERS = `
(() => {
  const ran = [];
  const set = window.setTimeout;
  window.setTimeout = function (fn, ms, ...args) {
    if (typeof fn !== "function") return set.call(this, fn, ms, ...args);
    const by = new Error();
    return set.call(this, function () {
      const t = { at: performance.now(), self: 0, delay: ms ?? 0, fn, by };
      ran.push(t);
      try { return fn.apply(this, args); } finally { t.self = performance.now() - t.at; }
    }, ms);
  };
  // The slow ones since 'from' (performance.now()), at from it.
  window.__timersSince = (from) => {
    const whole = new Map();
    for (const e of window.__loaf) for (const s of e.scripts) {
      if (!/setTimeout/.test(s.invoker)) continue;
      const t = ran.find((r) => r.at >= s.startTime - 1 && r.at <= s.startTime + s.duration);
      if (t) whole.set(t, s.duration);
    }
    return ran.filter((t) => t.at >= from && Math.max(t.self, whole.get(t) ?? 0) >= 5).map((t) => ({
      at: Math.round(t.at - from), ms: Math.round(Math.max(t.self, whole.get(t) ?? 0)), self: Math.round(t.self), delay: t.delay,
      fn: t.fn.name || (/native code/.test(String(t.fn)) ? "(a promise's resolve)" : String(t.fn).replace(/\\s+/g, " ").slice(0, 80)),
      by: (t.by.stack || "").split("\\n").slice(2, 10).map((x) => x.trim().replace(/^at /, "").replace(/https?:\\/\\/[^/]+\\/_next\\/static\\/chunks\\//, "")),
    }));
  };
})();`;
