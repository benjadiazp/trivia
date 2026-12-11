// Summarises firstminute JSON: the acceptance figures (frames over 100 ms
// after the first picture, frames over 50 ms in its first 10 s), freezes by
// 10 s bucket, the longest frames with their scripts (named by source maps),
// pipelines and textures made in them.
// node fmshow.mjs file.json [--brief]
import { readFileSync } from "node:fs";
import { nameAt as at } from "./resolve.mjs";

export function summary(r) {
  const f = r.frames;
  // The map's own mark (scene.ts); older builds: the first pipeline made (the first frame drawn).
  const pic = r.marks?.["first-picture"] ?? r.pipes?.[0]?.[0] ?? r.firstPicture ?? 0;
  const after = f.filter(([t]) => t >= pic);
  const first10 = after.filter(([t]) => t < pic + 10000);
  return {
    firstPicture: pic,
    over100: after.filter(([, dt]) => dt > 100).length,
    longest: Math.round(Math.max(0, ...after.map((x) => x[1]))),
    over50first10: first10.filter(([, dt]) => dt > 50).length,
    frozenFirst10: Math.round(first10.filter(([, dt]) => dt > 50).reduce((a, x) => a + x[1], 0)),
    pipelines: r.pipes.length,
    pipelinesAfter: r.pipes.filter(([t]) => t > pic).length,
    ...presentGaps(r.presents, pic),
  };
}

/**
 * The pictures actually shown (each getCurrentTexture of the map's canvas):
 * frames held while pipelines are made, or let go while the map is idle,
 * keep the display's frames (rAF) short but show nothing new. The longest
 * gap between pictures after `from`, and how many exceed 100 ms.
 */
export function presentGaps(presents, from = 0) {
  if (!presents?.length) return { pictureGap: null, pictureGaps100: null };
  const p = presents.filter((t) => t >= from);
  let longest = 0;
  let over = 0;
  for (let i = 1; i < p.length; i++) {
    const g = p[i] - p[i - 1];
    longest = Math.max(longest, g);
    if (g > 100) over++;
  }
  return { pictureGap: Math.round(longest), pictureGaps100: over };
}

export function show(runs, brief = false) {
  const lines = [];
  const log = (s) => lines.push(s);
  for (const r of runs) {
    const f = r.frames;
    const s = summary(r);
    log(`\n=== ${r.label}${r.orbit ? " (orbiting from 9 s)" : ""}${r.params ? ` ${r.params}` : ""}: first picture ${(s.firstPicture / 1000).toFixed(2)} s; after it: ${s.over100} frames > 100 ms (longest ${s.longest}), ${s.over50first10} frames > 50 ms in its first 10 s (${s.frozenFirst10} ms)${s.pictureGap != null ? `; pictures: longest gap ${s.pictureGap} ms, ${s.pictureGaps100} gaps > 100 ms` : ""}; pipelines ${s.pipelines} (${s.pipelinesAfter} after the first picture), textures ${r.tex.length}; load ${r.load?.join(" → ") ?? "?"}`);
    if (r.marks && Object.keys(r.marks).length) log(`marks: ${Object.entries(r.marks).map(([k, v]) => `${k} ${(v / 1000).toFixed(2)} s`).join(", ")}`);
    log("by 10 s: [frames>50ms, frozen ms in them, longest, pipelines made, textures made]");
    for (let b = 0; b < 6; b++) {
      const lo = b * 10000,
        hi = lo + 10000;
      const fs = f.filter(([t]) => t >= lo && t < hi);
      const long = fs.filter(([, dt]) => dt > 50);
      log(`  ${b * 10}-${b * 10 + 10}s: ${long.length} frames>50, ${Math.round(long.reduce((a, x) => a + x[1], 0))} ms, longest ${Math.round(Math.max(0, ...fs.map((x) => x[1])))}, pipelines ${r.pipes.filter(([t]) => t >= lo && t < hi).length}, textures ${r.tex.filter(([t]) => t >= lo && t < hi).length}`);
    }
    if (brief) continue;
    // Script totals in long animation frames, by named function.
    const tot = {};
    for (const e of r.loaf)
      for (const sc of e.scripts) {
        const k = `${sc[2] || ""} ${at(sc[3])} (${sc[1].split(":")[0]})`;
        tot[k] = (tot[k] || 0) + sc[0];
      }
    log("script time inside long frames over the minute (ms):");
    for (const [k, v] of Object.entries(tot)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14))
      log(`  ${String(v).padStart(6)} ${k}`);
    log("longest frames:");
    for (const e of [...r.loaf].sort((a, b) => b.ms - a.ms).slice(0, 12)) {
      const p = r.pipes.filter(([t]) => t >= e.at && t <= e.at + e.ms);
      const tx = r.tex.filter(([t]) => t >= e.at && t <= e.at + e.ms);
      const scriptMs = e.scripts.reduce((a, sc) => a + sc[0], 0);
      log(`  at ${(e.at / 1000).toFixed(1)}s ${e.ms} ms (scripts ${scriptMs}, other ${e.ms - scriptMs}; pipelines ${p.length}, textures ${tx.length}): ${e.scripts
        .slice(0, 3)
        .map((sc) => `${sc[0]} ${sc[2] || ""} ${at(sc[3])}`)
        .join(" | ")}`);
    }
  }
  return lines.join("\n");
}

if (process.argv[1]?.endsWith("fmshow.mjs")) console.log(show(JSON.parse(readFileSync(process.argv[2], "utf8")), process.argv.includes("--brief")));
