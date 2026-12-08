import data from "./characters.json";

// ¿Quién soy?: Bible characters, each with clues from hardest to easiest.
// The clues are first person and read aloud, so none may contain the name
// (npm run check:quien). Review list: docs/quien-soy.md (npm run review:quien)
export type Clue = { text: string; source: string };
export type Character = {
  name: string;
  note?: string; // which one, when the name is shared ("hijo de Jacob")
  female?: boolean; // her clues are recorded with a woman's voice
  clues: Clue[];
};

export const CLUES_PER_CHARACTER = 5;
export const characters: Character[] = data;
