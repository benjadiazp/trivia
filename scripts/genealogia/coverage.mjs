// How complete the genealogy is: every capitalized word in the TNM text that
// is neither a person in src/data/people.json nor the title of a Perspicacia
// article about something else (a place, a nation…). What's left is a name
// we may be missing, or a spelling we don't know yet.
//
//   node scripts/genealogia/coverage.mjs <cache> [how many to list]
import { readFileSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";
import { fold, loadBible } from "./sources.mjs";

const [cache, top = "80"] = process.argv.slice(2);
if (!cache) {
  console.error("Usage: node scripts/genealogia/coverage.mjs <cache> [how many]");
  process.exit(1);
}
const root = new URL("../../", import.meta.url).pathname;
const people = JSON.parse(readFileSync(join(root, "src/data/people.json"), "utf8"));
const known = new Set(people.flatMap((p) => p.names.map(fold)));

// What the extraction said each non-person article was about.
const other = new Map();
const extractDir = join(root, "scripts/genealogia/extract");
for (const f of readdirSync(extractDir).filter((f) => f.endsWith(".jsonl"))) {
  for (const line of readFileSync(join(extractDir, f), "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const l = JSON.parse(line);
      if (l.kind) for (const t of l.title.split(/,\s*|\s+o\s+/)) other.set(fold(t), l.kind);
    } catch {}
  }
}
// Words that start sentences or name God, not people.
const COMMON = new Set(
  "Jehová Dios Señor Altísimo Todopoderoso Soberano Padre Hijo Cristo Mesías Espíritu Rey Reino Ley Escrituras Biblia Pascua Sábado Templo Tabernáculo Arca Testimonio Excelencia Rabí Maestro Amén Aleluya Selah Ajá".split(" ").map(fold)
);

const bible = loadBible(cache);
// A word the Bible also writes in small letters is an ordinary word that
// starts a sentence ("Por", "Tumba"), not a name.
const ordinary = new Set();
for (const text of bible.values()) for (const w of text.match(/(?<![\p{L}-])[a-záéíóúñü]+/gu) ?? []) ordinary.add(w);
const counts = new Map();
for (const [ref, text] of bible) {
  // Skip the first word of each sentence: it is capitalized anyway.
  const words = text.match(/(?<![.!?“¿¡]\s|^)\b[A-ZÁÉÍÓÚÑ][\p{L}]+(?:-[A-ZÁÉÍÓÚÑ]?[\p{L}]+)*/gu) ?? [];
  for (const w of words) {
    const f = fold(w);
    if (known.has(f) || other.has(f) || COMMON.has(f) || f.length < 2 || ordinary.has(w.toLowerCase())) continue;
    const c = counts.get(f) ?? { word: w, n: 0, first: ref };
    c.n++;
    counts.set(f, c);
  }
}
const list = [...counts.values()].sort((a, b) => b.n - a.n);
const kinds = {};
for (const k of other.values()) kinds[k] = (kinds[k] ?? 0) + 1;
console.log(`${people.length} people (${known.size} names); other article names: ${JSON.stringify(kinds)}`);
console.log(`${list.length} capitalized words not accounted for. Most frequent:`);
for (const c of list.slice(0, +top)) console.log(`  ${c.word} ×${c.n} (${c.first})`);
writeFileSync(join(cache, "coverage.json"), JSON.stringify(list, null, 1));
