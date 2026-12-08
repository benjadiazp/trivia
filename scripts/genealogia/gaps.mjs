// After the readers: numbered Perspicacia entries that got no line, and
// people written without verses (their article was cut). Writes
// <cache>/chunks/repair.txt with those articles in full, for a repair reader
// whose lines go in scripts/genealogia/extract/zz-repair.jsonl.
//
//   node scripts/genealogia/gaps.mjs <cache>
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";

const [cache] = process.argv.slice(2);
if (!cache) {
  console.error("Usage: node scripts/genealogia/gaps.mjs <cache>");
  process.exit(1);
}
const root = new URL("../../", import.meta.url).pathname;
const index = JSON.parse(readFileSync(join(cache, "it/index.json"), "utf8"));
const got = new Map();
const noRefs = new Set();
const repaired = new Set();
const dir = join(root, "scripts/genealogia/extract");
for (const f of readdirSync(dir).filter((f) => f.endsWith(".jsonl"))) {
  for (const line of readFileSync(join(dir, f), "utf8").split("\n")) {
    if (!line.trim()) continue;
    const l = JSON.parse(line);
    if (!got.has(l.art)) got.set(l.art, new Set());
    got.get(l.art).add(l.n ?? null);
    if (!l.kind && !(l.refs ?? "").trim() && !l.see) noRefs.add(l.art);
    if (f.startsWith("zz")) repaired.add(l.art);
  }
}
const out = [];
for (const id of Object.keys(index)) {
  const text = readFileSync(join(cache, `it/text/${id}.txt`), "utf8");
  const numbers = new Set();
  for (const m of text.matchAll(/^(\d+(?:, \d+)*(?: y \d+)?)\. /gm)) for (const n of m[1].match(/\d+/g)) numbers.add(+n);
  const have = got.get(id) ?? new Set();
  const missing = have.size && !have.has(null) && numbers.size < 60 ? [...numbers].filter((n) => !have.has(n)) : [];
  const why = [...missing, ...(noRefs.has(id) && !repaired.has(id) ? ["norefs"] : [])];
  if (why.length) out.push(`=== ${id} | ${index[id]} | missing: ${JSON.stringify(why)}\n${text.trim()}`);
}
mkdirSync(join(cache, "chunks"), { recursive: true });
writeFileSync(join(cache, "chunks/repair.txt"), out.join("\n\n") + "\n");
console.log(`${out.length} articles to repair → ${join(cache, "chunks/repair.txt")}`);
