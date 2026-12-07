// Reads the question data files (TypeScript modules holding a JSON array).
import { readFileSync } from "fs";

const readArray = (file) => {
  const source = readFileSync(new URL(`../src/data/${file}`, import.meta.url), "utf8");
  const json = source.slice(source.indexOf("= [") + 2).trim().replace(/;$/, "");
  return JSON.parse(json);
};

export const loadQuestions = () => ({
  existing: readArray("questions.ts"),
  added: readArray("questions-new.ts"),
});
