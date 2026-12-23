// Names "fn chunk.js:line:col" entries of a probe JSON through the build's source maps.
// node resolve.mjs probe-calle.json
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
// fileURLToPath, not .pathname: on Windows that gives "/C:/...", which no file call finds.
const ROOT = fileURLToPath(new URL("../../../", import.meta.url)).replace(/[\\/]$/, "");
const require = createRequire(ROOT + "/package.json");
const { SourceMapConsumer } = require("source-map-js");
// The build named: this checkout's, or another one served with --url (BENCH_BUILD=<project dir>).
const dir = (process.env.BENCH_BUILD || ROOT) + "/.next/static/chunks";
const cache = new Map();
const consumer = (chunk) => {
  if (cache.has(chunk)) return cache.get(chunk);
  let c = null;
  const f = `${dir}/${chunk}`;
  if (existsSync(f)) {
    const tail = readFileSync(f).subarray(-200).toString();
    const m = tail.match(/sourceMappingURL=(\S+)/);
    if (m && existsSync(`${dir}/${m[1]}`)) {
      const raw = JSON.parse(readFileSync(`${dir}/${m[1]}`, "utf8"));
      c = raw.sections ? raw.sections.map((s) => ({ off: s.offset, c: new SourceMapConsumer(s.map) })) : [{ off: { line: 0, column: 0 }, c: new SourceMapConsumer(raw) }];
    }
  }
  cache.set(chunk, c);
  return c;
};
export const name = (k) => {
  const m = k.match(/^(.*) ([\w.-]+\.js):(\d+):(\d+)$/);
  if (!m) return k;
  const [, fn, chunk, line, col] = m;
  const secs = consumer(chunk);
  if (!secs) return k;
  const L = Number(line), C = Number(col);
  let sec = null;
  for (const s of secs) if (s.off.line < L || (s.off.line === L && s.off.column <= C)) sec = s;
  if (!sec) return k;
  const p = sec.c.originalPositionFor({ line: L - sec.off.line + 1, column: sec.off.line === L ? C - sec.off.column : C });
  if (!p.source) return k;
  return `${p.name || fn} ${p.source.replace(/.*\[project\]\//, "").replace(/node_modules\/three\/src\//, "three/")}:${p.line}`;
};
// A whole line of a chunk → { at: "file:line", text }, for a function's
// self time by line (cpuprofile.mjs). Null when the build is minified: all
// of a chunk is then on a few lines (build with MAP_PROFILE=1).
export const nameLine = (chunk, line) => {
  const t = chunkText(chunk)?.split("\n")[line];
  if (!t || t.length > 2000) return null;
  const at = name(`fn ${chunk}:${line}:${t.length - t.trimStart().length}`).replace(/^\S* /, "");
  return { at, text: t.trim().slice(0, 90) };
};
// "chunk.js:charPosition" (a long animation frame's script) → "name file:line".
const texts = new Map();
const chunkText = (chunk) => {
  let t = texts.get(chunk);
  if (t === undefined) {
    try {
      t = readFileSync(`${dir}/${chunk}`, "utf8");
    } catch {
      t = null;
    }
    texts.set(chunk, t);
  }
  return t;
};
export const nameAt = (loc) => {
  const m = loc?.match(/^([\w.-]+\.js):(\d+)$/);
  if (!m) return loc;
  const t = chunkText(m[1]);
  if (!t) return loc;
  const before = t.slice(0, Number(m[2]));
  const line = before.split("\n").length;
  const col = Number(m[2]) - (before.lastIndexOf("\n") + 1);
  return name(`fn ${m[1]}:${line - 1}:${col}`).replace(/^fn /, "").replace(/src\/app\/estudio\/mapa\//, "").replace(/node_modules\/(three\/build|next\/dist\/compiled)\//, "");
};
/** What --timers found (hooks.mjs), the longest first, named. */
export const showTimers = (list, indent = "  ") =>
  `${indent}setTimeout callbacks of 5 ms and more: ${list.length ? "" : "none"}` +
  [...list]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 12)
    .map((t) => `\n${indent}  at ${t.at} ms, ${t.ms} ms (the callback alone ${t.self}): ${t.fn}, set by ${t.by.map((f) => name(f.replace(/^(.*?) \((.*)\)$/, "$1 $2").replace(/^([\w.-]+\.js:)/, "(anon) $1").replace(/:(\d+):(\d+)$/, (_, l, c) => `:${l - 1}:${c - 1}`))).slice(0, 4).join(" < ") || "(no script: the bench itself)"}`)
    .join("");
if (process.argv[2]?.endsWith(".json") && import.meta.url.endsWith("resolve.mjs") && process.argv[1].endsWith("resolve.mjs")) {
  const o = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const show = (title, list, n = 35) => {
    console.log(title);
    for (const [k, v] of list.slice(0, n)) console.log("  " + String(v).padStart(7), name(k));
  };
  if (o.cpuProfile) show("CPU self ms/s:", o.cpuProfile.top.map(([k, v]) => [k, v]));
  if (o.alloc) show(`ALLOC MB/s (total ${o.alloc.MBperSec}):`, o.alloc.top.map(([k, v]) => [k, v]), 20);
}
