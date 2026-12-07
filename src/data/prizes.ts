// Prize animals shown when a player wins the trivia.
// Photos live in public/prizes/<slug>/01.webp … NN.webp (see PHOTOS_PER_ANIMAL).
// This list is the single source of truth: the Codex prompt in
// prompts/codex-animal-photos.md and scripts/check-prizes.mjs both follow it.

export const PHOTOS_PER_ANIMAL = 5;

export type Animal = {
  slug: string; // folder name in public/prizes
  name: string; // Spanish name, including its article: "un oso", "una jirafa"
  emoji: string; // shown if a photo is missing or fails to load
};

export const animals: Animal[] = [
  { slug: "oso", name: "un oso", emoji: "🐻" },
  { slug: "leon", name: "un león", emoji: "🦁" },
  { slug: "caballo", name: "un caballo", emoji: "🐴" },
  { slug: "oveja", name: "una oveja", emoji: "🐑" },
  { slug: "burro", name: "un burro", emoji: "🫏" },
  { slug: "camello", name: "un camello", emoji: "🐫" },
  { slug: "paloma", name: "una paloma", emoji: "🕊️" },
  { slug: "aguila", name: "un águila", emoji: "🦅" },
  { slug: "ciervo", name: "un ciervo", emoji: "🦌" },
  { slug: "cabra", name: "una cabra", emoji: "🐐" },
  { slug: "zorro", name: "un zorro", emoji: "🦊" },
  { slug: "leopardo", name: "un leopardo", emoji: "🐆" },
  { slug: "lobo", name: "un lobo", emoji: "🐺" },
  { slug: "jirafa", name: "una jirafa", emoji: "🦒" },
  { slug: "elefante", name: "un elefante", emoji: "🐘" },
  { slug: "panda", name: "un panda", emoji: "🐼" },
  { slug: "pinguino", name: "un pingüino", emoji: "🐧" },
  { slug: "buho", name: "un búho", emoji: "🦉" },
  { slug: "tortuga", name: "una tortuga", emoji: "🐢" },
  { slug: "delfin", name: "un delfín", emoji: "🐬" },
];

export type Prize = Animal & { src: string };

export const photoPath = (slug: string, index: number) =>
  `/prizes/${slug}/${String(index).padStart(2, "0")}.webp`;

export const pickPrize = (): Prize => {
  const animal = animals[Math.floor(Math.random() * animals.length)];
  const photo = 1 + Math.floor(Math.random() * PHOTOS_PER_ANIMAL);
  return { ...animal, src: photoPath(animal.slug, photo) };
};
