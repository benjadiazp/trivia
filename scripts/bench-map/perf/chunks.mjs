// Which sources make up each built chunk (by source map), and sizes.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { gzipSync, brotliCompressSync } from "node:zlib";
const dir = process.argv[2];
const files = readdirSync(dir).filter((f) => f.endsWith(".js")).map((f) => [f, statSync(`${dir}/${f}`).size]).sort((a, b) => b[1] - a[1]).slice(0, Number(process.argv[3] ?? 16));
for (const [f, size] of files) {
  const buf = readFileSync(`${dir}/${f}`);
  const br = brotliCompressSync(buf).length;
  let top = "";
  const tail = buf.subarray(-200).toString(); const mm = tail.match(/sourceMappingURL=(\S+)/); const mapf = mm ? `${dir}/${mm[1]}` : ""; if (mapf && existsSync(mapf)) {
    const m = JSON.parse(readFileSync(mapf, "utf8"));
    const by = {};
    const maps = m.sections ? m.sections.map((x) => x.map) : [m];
    for (const mp of maps) (mp.sources || []).forEach((p, i) => {
      const len = mp.sourcesContent?.[i]?.length ?? 0;
      let k = p.includes("node_modules/") ? "nm/" + p.split("node_modules/").pop().split("/").slice(0, 3).join("/") : p.includes("src/") ? p.split("src/").pop().split("/").slice(0, 4).join("/") : p;
      by[k] = (by[k] || 0) + len;
    });
    top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k}:${Math.round(v / 1024)}k`).join(" ");
  }
  console.log(`${f} ${Math.round(size / 1024)}k br ${Math.round(br / 1024)}k | ${top}`);
}
