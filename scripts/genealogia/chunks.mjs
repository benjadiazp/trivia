// Splits Perspicacia's articles into reading lists for the extraction step
// (see plans/genealogia-import.md). Long articles are cut: who someone's
// parents and spouses were is said at the start.
//
//   node scripts/genealogia/chunks.mjs <cache> [articles per list]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

const [cache, size = "220"] = process.argv.slice(2);
if (!cache) {
  console.error("Usage: node scripts/genealogia/chunks.mjs <cache> [articles per list]");
  process.exit(1);
}
const MAX = 4000;
const index = JSON.parse(readFileSync(join(cache, "it/index.json"), "utf8"));
mkdirSync(join(cache, "chunks"), { recursive: true });
mkdirSync(join(cache, "extract"), { recursive: true });
const ids = Object.keys(index);
let n = 0;
for (let i = 0; i < ids.length; i += +size) {
  const parts = ids.slice(i, i + +size).map((id) => {
    const path = join(cache, `it/text/${id}.txt`);
    let text = existsSync(path) ? readFileSync(path, "utf8").trim() : "(MISSING)";
    // Long articles: the start, plus the first lines of every numbered entry
    // further down ("2. …", "5, 6, 7. …"), so no person is lost.
    if (text.length > MAX) {
      const head = text.slice(0, MAX);
      const later = text
        .slice(MAX)
        .split("\n")
        .filter((l) => /^\d+(?:, \d+)*(?: y \d+)?\. /.test(l))
        .map((l) => (l.length > 700 ? l.slice(0, 700) + " […]" : l));
      text = [head + " […cut…]", ...later].join("\n");
    }
    return `=== ${id} | ${index[id]}\n${text}`;
  });
  writeFileSync(join(cache, `chunks/${String(++n).padStart(2, "0")}.txt`), parts.join("\n\n") + "\n");
}
console.log(`${ids.length} articles in ${n} lists`);
