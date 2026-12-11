// Summarises firstminute JSON: freezes by 10 s bucket, the longest frames
// with their scripts (named by source maps), pipelines and textures made in them.
import { readFileSync } from "node:fs";
import { name } from "./resolve.mjs";
const dir = new URL("../../../.next/static/chunks", import.meta.url).pathname;
const texts = new Map();
const at = (loc) => {
  const m = loc.match(/^([\w.-]+\.js):(\d+)$/);
  if (!m) return loc;
  let t = texts.get(m[1]);
  if (t === undefined) {
    try { t = readFileSync(`${dir}/${m[1]}`, "utf8"); } catch { t = null; }
    texts.set(m[1], t);
  }
  if (!t) return loc;
  const before = t.slice(0, Number(m[2]));
  const line = before.split("\n").length;
  const col = Number(m[2]) - (before.lastIndexOf("\n") + 1);
  return name(`fn ${m[1]}:${line - 1}:${col}`).replace(/^fn /, "").replace(/src\/app\/estudio\/mapa\//, "").replace(/node_modules\/(three\/build|next\/dist\/compiled)\//, "");
};
for (const r of JSON.parse(readFileSync(process.argv[2], "utf8"))) {
  const f = r.frames;
  const first = f.find(([t, dt]) => dt < 40)?.[0];
  console.log(`\n=== ${r.label}: ${f.length} frames in 60 s; pipelines ${r.pipes.length} (sync JS ${r.pipes.reduce((a, p) => a + p[1], 0).toFixed(0)} ms), textures ${r.tex.length}`);
  console.log("by 10 s: [frames>50ms, frozen ms in them, longest, pipelines made, textures made]");
  for (let b = 0; b < 6; b++) {
    const lo = b * 10000, hi = lo + 10000;
    const fs = f.filter(([t]) => t >= lo && t < hi);
    const long = fs.filter(([, dt]) => dt > 50);
    console.log(`  ${b * 10}-${b * 10 + 10}s: ${long.length} frames>50, ${Math.round(long.reduce((a, x) => a + x[1], 0))} ms, longest ${Math.round(Math.max(0, ...fs.map((x) => x[1])))}, pipelines ${r.pipes.filter(([t]) => t >= lo && t < hi).length}, textures ${r.tex.filter(([t]) => t >= lo && t < hi).length}`);
  }
  // Script totals in long animation frames, by named function.
  const tot = {};
  for (const e of r.loaf) for (const s of e.scripts) {
    const k = `${s[2] || ""} ${at(s[3])} (${s[1].split(":")[0]})`;
    tot[k] = (tot[k] || 0) + s[0];
  }
  console.log("script time inside long frames over the minute (ms):");
  for (const [k, v] of Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(`  ${String(v).padStart(6)} ${k}`);
  console.log("longest frames:");
  for (const e of [...r.loaf].sort((a, b) => b.ms - a.ms).slice(0, 12)) {
    const p = r.pipes.filter(([t]) => t >= e.at && t <= e.at + e.ms);
    const tx = r.tex.filter(([t]) => t >= e.at && t <= e.at + e.ms);
    const scriptMs = e.scripts.reduce((a, s) => a + s[0], 0);
    console.log(`  at ${(e.at / 1000).toFixed(1)}s ${e.ms} ms (scripts ${scriptMs}, other ${e.ms - scriptMs}; pipelines ${p.length}, textures ${tx.length}): ${e.scripts.slice(0, 3).map((s) => `${s[0]} ${s[2] || ""} ${at(s[3])}`).join(" | ")}`);
  }
}
