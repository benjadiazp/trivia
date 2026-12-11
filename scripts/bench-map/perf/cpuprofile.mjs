// A DevTools CPU profile summed by function: self time, and total time (the
// function anywhere on the stack, counted once a sample), each named through
// the build's source maps (resolve.mjs). For hitch.mjs and firstminute.mjs --profile.
import { writeFileSync } from "node:fs";
import { name } from "./resolve.mjs";

export const startProfile = async (page, interval = 250) => {
  await page.send("Profiler.enable");
  await page.send("Profiler.setSamplingInterval", { interval });
  await page.send("Profiler.start");
};

// `windows`: [from, to] in ms since the profile started: the same sums for
// just those spans (a long frame's own work, not the whole action's).
export const stopProfile = async (page, { self: nSelf = 25, total: nTotal = 45, windows = [] } = {}) => {
  const { profile } = await page.send("Profiler.stop");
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
  const spans = windows.map(([from, to]) => {
    const w = sum((t) => t >= from && t <= to);
    // (garbage collector) and (program) kept here: a long frame may be either.
    return { from: Math.round(from), to: Math.round(to), self: top(w.self, 15, true), total: top(w.total, 30) };
  });
  return { self: top(all.self, nSelf), total: top(all.total, nTotal), ...(spans.length ? { spans } : {}) };
};

export const showProfile = (p, indent = "  ") =>
  `${indent}profile, self ms: ${p.self.map(([k, v]) => `${v} ${k}`).join(" | ")}\n${indent}profile, total ms: ${p.total.map(([k, v]) => `${v} ${k}`).join(" | ")}` +
  (p.spans ?? []).map((w) => `\n${indent}long frame ${w.from}-${w.to} ms of the profile, self: ${w.self.map(([k, v]) => `${v} ${k}`).join(" | ")}\n${indent}  total: ${w.total.map(([k, v]) => `${v} ${k}`).join(" | ")}`).join("");
