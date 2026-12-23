// A DevTools CPU profile summed by function: self time, and total time (the
// function anywhere on the stack, counted once a sample), each named through
// the build's source maps (resolve.mjs). For hitch.mjs and firstminute.mjs --profile.
import { writeFileSync } from "node:fs";
import { name, nameLine } from "./resolve.mjs";

/**
 * Where inside a function its self time goes, line by line, for the functions
 * named `render` and the three with the most: a big function's own time says
 * nothing by itself (three's render and what V8 folds into it). Needs an
 * unminified build (MAP_PROFILE=1); otherwise `minified` says so.
 */
export function hotLines(profile, { functions = 3, lines = 8 } = {}) {
  const fns = new Map();
  const perSample = (profile.endTime - profile.startTime) / 1000 / Math.max(1, profile.samples.length);
  for (const n of profile.nodes) {
    const { functionName, url, lineNumber, columnNumber } = n.callFrame;
    const chunk = (url || "").split("/").pop();
    if (!n.positionTicks?.length || !/\.js$/.test(chunk)) continue;
    const key = `${functionName || "(anon)"} ${chunk}:${lineNumber}:${columnNumber}`;
    const f = fns.get(key) ?? { ms: 0, chunk, at: new Map() };
    fns.set(key, f);
    for (const { line, ticks } of n.positionTicks) {
      if (line < 1) continue; // V8 didn't know the line
      f.ms += ticks * perSample;
      f.at.set(line - 1, (f.at.get(line - 1) ?? 0) + ticks * perSample);
    }
  }
  const sorted = [...fns].sort((a, b) => b[1].ms - a[1].ms);
  return sorted
    .filter(([k], i) => i < functions || (i < 40 && /(^|\.)_?render /.test(k)))
    .map(([k, f]) => {
      const top = [...f.at].sort((a, b) => b[1] - a[1]).slice(0, lines).map(([line, ms]) => [Math.round(ms), nameLine(f.chunk, line)]);
      return { fn: name(k), ms: Math.round(f.ms), ...(top.every(([, l]) => !l) ? { minified: true } : { lines: top.filter(([, l]) => l).map(([ms, l]) => [ms, l.at, l.text]) }) };
    });
}
export const showHotLines = (list, indent = "  ") =>
  list.map((f) => `${indent}inside ${f.fn}, ${f.ms} ms of its own: ${f.minified ? "no lines (minified: build with MAP_PROFILE=1, and --build-dir if served from elsewhere)" : f.lines.map(([ms, at, text]) => `\n${indent}  ${String(ms).padStart(5)} ${at}  ${text}`).join("")}`).join("\n");

export const startProfile = async (page, interval = 250) => {
  await page.send("Profiler.enable");
  await page.send("Profiler.setSamplingInterval", { interval });
  await page.send("Profiler.start");
  // A few busy ms with a name of their own, the page's clock at their start
  // kept: the profile's zero is not the moment this returns (100-300 ms off
  // on a busy PC, 2026-12-23), and a long frame's span fell on the idle time beside it.
  await page.eval(`(function __profileMark() { const t = window.__profileMarkAt = performance.now(); while (performance.now() - t < 12); })()`);
};

// `windows`: [from, to] on the page's clock (performance.now()): the same sums
// for just those spans (a long frame's own work, not the whole action's).
export const stopProfile = async (page, { self: nSelf = 25, total: nTotal = 45, windows = [] } = {}) => {
  const { profile } = await page.send("Profiler.stop");
  const markAt = await page.eval(`window.__profileMarkAt ?? 0`);
  // BENCH_CPUPROFILE=<file>: the raw profile too (opens in DevTools; for call trees).
  if (process.env.BENCH_CPUPROFILE) writeFileSync(process.env.BENCH_CPUPROFILE, JSON.stringify(profile));
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const key = (n) => {
    const cf = n.callFrame;
    return `${cf.functionName || "(anon)"} ${(cf.url || "").split("/").pop() || "-"}:${cf.lineNumber}:${cf.columnNumber}`;
  };
  const sum = (inside) => {
  const self = {};
  const total = {};
  let at = 0;
  profile.samples.forEach((id, i) => {
    const ms = (profile.timeDeltas[i] || 0) / 1000;
    at += ms;
    if (!inside(at)) return;
    const k0 = key(byId.get(id));
    self[k0] = (self[k0] || 0) + ms;
    const seen = new Set();
    for (let at = id; at !== undefined; at = parent.get(at)) {
      const k = key(byId.get(at));
      if (seen.has(k)) continue;
      seen.add(k);
      total[k] = (total[k] || 0) + ms;
    }
  });
  return { self, total };
  };
  const top = (o, n, keepAll = false) =>
    Object.entries(o)
      .filter(([k]) => keepAll || !/^\((idle|program|root|garbage collector)\)/.test(k))
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k, v]) => [name(k), Math.round(v)]);
  const all = sum(() => true);
  // From the page's clock to the profile's: where the mark's first sample is.
  let marked = null;
  {
    const ids = new Set(profile.nodes.filter((n) => n.callFrame.functionName === "__profileMark").map((n) => n.id));
    let at = 0;
    for (let i = 0; i < profile.samples.length && marked === null; i++) {
      at += (profile.timeDeltas[i] || 0) / 1000;
      if (ids.has(profile.samples[i])) marked = at;
    }
  }
  if (windows.length && marked === null) throw new Error("cpuprofile: the mark is not in the profile, so its long frames can't be found");
  const spans = windows.map(([a, b]) => {
    const from = a - markAt + marked;
    const to = b - markAt + marked;
    const w = sum((t) => t >= from && t <= to);
    // (garbage collector) and (program) kept here: a long frame may be either.
    return { from: Math.round(from), to: Math.round(to), self: top(w.self, 15, true), total: top(w.total, 30) };
  });
  return { self: top(all.self, nSelf), total: top(all.total, nTotal), lines: hotLines(profile), ...(spans.length ? { spans } : {}) };
};

export const showProfile = (p, indent = "  ") =>
  `${indent}profile, self ms: ${p.self.map(([k, v]) => `${v} ${k}`).join(" | ")}\n${indent}profile, total ms: ${p.total.map(([k, v]) => `${v} ${k}`).join(" | ")}` +
  (p.spans ?? []).map((w) => `\n${indent}long frame ${w.from}-${w.to} ms of the profile, self: ${w.self.map(([k, v]) => `${v} ${k}`).join(" | ")}\n${indent}  total: ${w.total.map(([k, v]) => `${v} ${k}`).join(" | ")}`).join("") +
  (p.lines?.length ? `\n${showHotLines(p.lines, indent)}` : "");
