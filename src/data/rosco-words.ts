import { Definition, definitions } from "./definitions";
import { newDefinitions } from "./definitions-new";

// Every rosco word: the original list plus the new ones, letter by letter in
// the wheel's order.
export const roscoWords: Record<string, Definition[]> = Object.fromEntries(
  Object.entries(definitions).map(([letter, words]) => [
    letter,
    [...words, ...(newDefinitions[letter] ?? [])],
  ])
);
