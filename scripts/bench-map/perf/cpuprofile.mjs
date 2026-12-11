// A DevTools CPU profile summed by function: self time, and total time (the
// function anywhere on the stack, counted once a sample), each named through
// the build's source maps (resolve.mjs). For hitch.mjs and firstminute.mjs --profile.
import { name } from "./resolve.mjs";

export const startProfile = async (page, interval = 250) => {
  await page.send("Profiler.enable");
  await page.send("Profiler.setSamplingInterval", { interval });
  await page.send("Profiler.start");
};

export const stopProfile = async (page, { self: nSelf = 25, total: nTotal = 45 } = {}) => {
  const { profile } = await page.send("Profiler.stop");
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const key = (n) => {
    const cf = n.callFrame;
    return `${cf.functionName || "(anon)"} ${(cf.url || "").split("/").pop() || "-"}:${cf.lineNumber}:${cf.columnNumber}`;
  };
  const self = {};
  const total = {};
  profile.samples.forEach((id, i) => {
    const ms = (profile.timeDeltas[i] || 0) / 1000;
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
  const top = (o, n) =>
    Object.entries(o)
      .filter(([k]) => !/^\((idle|program|root|garbage collector)\)/.test(k))
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k, v]) => [name(k), Math.round(v)]);
  return { self: top(self, nSelf), total: top(total, nTotal) };
};

export const showProfile = (p, indent = "  ") =>
  `${indent}profile, self ms: ${p.self.map(([k, v]) => `${v} ${k}`).join(" | ")}\n${indent}profile, total ms: ${p.total.map(([k, v]) => `${v} ${k}`).join(" | ")}`;
