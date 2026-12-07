import { Definition, definitions } from "./definitions";
import { newDefinitions } from "./definitions-new";
import { activeLetters } from "./rosco-letters.mjs";

// Every rosco word: the original list plus the new ones, letter by letter in
// the wheel's order.
const allRoscoWords: Record<string, Definition[]> = Object.fromEntries(
  Object.entries(definitions).map(([letter, words]) => [
    letter,
    [...words, ...(newDefinitions[letter] ?? [])],
  ])
);

// The letters on the wheel: those with enough words (see rosco-letters.mjs).
export const roscoWords: Record<string, Definition[]> = activeLetters(allRoscoWords);
