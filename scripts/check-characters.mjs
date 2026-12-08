// Sanity checks for ¿Quién soy? Usage: npm run check:quien
import { readFileSync } from "fs";
import { QUIEN_CAST } from "./quien-cast.mjs";

const CLUES = 5;
const characters = JSON.parse(readFileSync(new URL("../src/data/characters.json", import.meta.url), "utf8"));
const plain = (text) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const problems = [];
const seenNames = new Set();
const seenClues = new Map();

for (const { name, clues } of characters) {
  if (seenNames.has(plain(name))) problems.push(`${name}: repeated character`);
  seenNames.add(plain(name));
  if (!QUIEN_CAST[name]) problems.push(`${name}: no voice in scripts/quien-cast.mjs`);
  if (clues.length !== CLUES) problems.push(`${name}: ${clues.length} clues instead of ${CLUES}`);
  // The clues are read aloud: none may say the name (or any word of it).
  const nameWords = plain(name).split(/\s+/).filter((w) => w.length > 2 || plain(name) === w);
  for (const [i, { text, source }] of clues.entries()) {
    const where = `${name} · clue ${i + 1}`;
    if (!text?.trim()) problems.push(`${where}: empty`);
    if (!source?.trim()) problems.push(`${where}: no source`);
    for (const word of nameWords) {
      if (new RegExp(`\\b${word}\\b`).test(plain(text))) problems.push(`${where}: says "${word}"`);
    }
    if (seenClues.has(plain(text))) problems.push(`${where}: same clue as ${seenClues.get(plain(text))}`);
    seenClues.set(plain(text), name);
  }
}

for (const name of Object.keys(QUIEN_CAST)) {
  if (!seenNames.has(plain(name))) problems.push(`quien-cast.mjs: ${name} is not a character`);
}

console.log(`${characters.length} characters, ${characters.length * CLUES} clues`);
if (problems.length) {
  console.error(`\n${problems.length} problems:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("No problems found.");
