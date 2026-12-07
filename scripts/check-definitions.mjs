// Sanity checks for the rosco words. Usage: npm run check:rosco
import { loadDefinitions } from "./definitions-lib.mjs";
import { MIN_WORDS } from "../src/data/rosco-letters.mjs";

const { existing, added, all, active } = loadDefinitions();
const plain = (text) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const problems = [];
const seenWords = new Map();
const seenDefinitions = new Map();

for (const letter of Object.keys(added)) {
  if (!existing[letter]) problems.push(`definitions-new.ts: letter ${letter} is not on the wheel`);
}
for (const [letter, words] of Object.entries(all)) {
  for (const { word, definition, source } of words) {
    const where = `${letter} · ${word}`;
    if (!plain(word).startsWith(plain(letter))) problems.push(`${where}: doesn't start with ${letter}`);
    if (!definition?.trim()) problems.push(`${where}: empty definition`);
    // The definition is read aloud: it must not say the answer.
    const stem = plain(word).replace(/s$/, "");
    if (new RegExp(`\\b${stem}`).test(plain(definition))) problems.push(`${where}: the definition contains the word`);
    if (seenWords.has(plain(word))) problems.push(`${where}: repeated word (also under ${seenWords.get(plain(word))})`);
    seenWords.set(plain(word), letter);
    if (seenDefinitions.has(plain(definition))) problems.push(`${where}: same definition as ${seenDefinitions.get(plain(definition))}`);
    seenDefinitions.set(plain(definition), word);
    if (added[letter]?.some((w) => w.word === word) && !source) problems.push(`${where}: new word without a source`);
  }
}

const count = (set) => Object.values(set).reduce((sum, words) => sum + words.length, 0);
console.log(`${count(all)} words (${count(existing)} existing + ${count(added)} new) on ${Object.keys(all).length} letters`);
console.log(Object.entries(all).map(([l, w]) => `${l} ${w.length}`).join(" · "));
const off = Object.keys(all).filter((letter) => !active[letter]);
console.log(`${Object.keys(active).length} letters on the wheel` + (off.length ? `; off (fewer than ${MIN_WORDS} words): ${off.join(", ")}` : ""));
if (problems.length) {
  console.error(`\n${problems.length} problems:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("No problems found.");
