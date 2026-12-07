// Reads the rosco word files (TypeScript modules holding a JSON object).
import { readFileSync } from "fs";

const readObject = (file) => {
  const source = readFileSync(new URL(`../src/data/${file}`, import.meta.url), "utf8");
  return JSON.parse(source.slice(source.indexOf("> = {") + 4).trim().replace(/;$/, ""));
};

// existing and added are { letter: [{ word, definition, source? }] };
// all merges them the way src/data/rosco-words.ts does.
export const loadDefinitions = () => {
  const existing = readObject("definitions.ts");
  const added = readObject("definitions-new.ts");
  const all = Object.fromEntries(
    Object.entries(existing).map(([letter, words]) => [letter, [...words, ...(added[letter] ?? [])]])
  );
  return { existing, added, all };
};
