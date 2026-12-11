// Asset sizes by folder and type, and how much gzip/brotli would save on a sample.
import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { gzipSync, brotliCompressSync, constants } from "node:zlib";
const root = process.argv[2];
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const sub of process.argv.slice(3)) {
  const files = walk(join(root, sub));
  const by = {};
  for (const f of files) {
    const e = extname(f) || "(none)";
    by[e] ??= { n: 0, bytes: 0, sample: [] };
    by[e].n++;
    by[e].bytes += statSync(f).size;
    if (by[e].sample.length < 6) by[e].sample.push(f);
  }
  for (const [e, v] of Object.entries(by)) {
    let ratio = "";
    if ([".bin", ".json", ".glb", ".ktx2", ".js"].includes(e)) {
      let raw = 0, gz = 0, br = 0;
      for (const f of v.sample) {
        const b = readFileSync(f);
        raw += b.length;
        gz += gzipSync(b, { level: 6 }).length;
        br += brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }).length;
      }
      ratio = ` gzip ${(gz / raw * 100).toFixed(0)}% brotli ${(br / raw * 100).toFixed(0)}% (sample ${v.sample.length})`;
    }
    console.log(`${sub} ${e}: ${v.n} files, ${(v.bytes / 1e6).toFixed(1)} MB, avg ${(v.bytes / v.n / 1e3).toFixed(0)} kB${ratio}`);
  }
}
