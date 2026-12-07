// Reads the rosco word files (TypeScript modules holding a JSON object).
import { readFileSync } from "fs";
import { activeLetters } from "../src/data/rosco-letters.mjs";

const readObject = (file) => {
  const source = readFileSync(new URL(`../src/data/${file}`, import.meta.url), "utf8");
  return JSON.parse(source.slice(source.indexOf("> = {") + 4).trim().replace(/;$/, ""));
};

// existing and added are { letter: [{ word, definition, source? }] };
// all merges them the way src/data/rosco-words.ts does, and active keeps only
// the letters the wheel plays (enough words, see rosco-letters.mjs).
export const loadDefinitions = () => {
  const existing = readObject("definitions.ts");
  const added = readObject("definitions-new.ts");
  const all = Object.fromEntries(
    Object.entries(existing).map(([letter, words]) => [letter, [...words, ...(added[letter] ?? [])]])
  );
  return { existing, added, all, active: activeLetters(all) };
};
