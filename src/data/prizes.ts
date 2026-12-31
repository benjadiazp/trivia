// Prize animals shown when a player wins the trivia.
// Photos live in public/prizes/<slug>/01.webp … NN.webp (see PHOTOS_PER_ANIMAL).
// This list is the single source of truth: the Codex prompt in
// prompts/codex-animal-photos.md and scripts/check-prizes.mjs both follow it.

export const PHOTOS_PER_ANIMAL = 5;

export type Animal = {
  slug: string; // folder name in public/prizes
  name: string; // Spanish name, including its article: "un oso", "una jirafa"
  emoji: string; // shown if a photo is missing or fails to load
  tier: PrizeTier; // which safe level of the trivia ladder awards it
};

// Trivia prize ladder: tier 1 is secured at question 5, tier 2 at question
// 10 and tier 3 for answering all 15.
export type PrizeTier = 1 | 2 | 3;

export const animals: Animal[] = [
  { slug: "oso", name: "un oso", emoji: "🐻", tier: 3 },
  { slug: "leon", name: "un león", emoji: "🦁", tier: 3 },
  { slug: "caballo", name: "un caballo", emoji: "🐴", tier: 2 },
  { slug: "oveja", name: "una oveja", emoji: "🐑", tier: 1 },
  { slug: "burro", name: "un burro", emoji: "🫏", tier: 1 },
  { slug: "camello", name: "un camello", emoji: "🐫", tier: 2 },
  { slug: "paloma", name: "una paloma", emoji: "🕊️", tier: 1 },
  { slug: "aguila", name: "un águila", emoji: "🦅", tier: 2 },
  { slug: "ciervo", name: "un ciervo", emoji: "🦌", tier: 2 },
  { slug: "cabra", name: "una cabra", emoji: "🐐", tier: 1 },
  { slug: "zorro", name: "un zorro", emoji: "🦊", tier: 1 },
  { slug: "leopardo", name: "un leopardo", emoji: "🐆", tier: 3 },
  { slug: "lobo", name: "un lobo", emoji: "🐺", tier: 2 },
  { slug: "jirafa", name: "una jirafa", emoji: "🦒", tier: 3 },
  { slug: "elefante", name: "un elefante", emoji: "🐘", tier: 3 },
  { slug: "panda", name: "un panda", emoji: "🐼", tier: 2 },
  { slug: "pinguino", name: "un pingüino", emoji: "🐧", tier: 1 },
  { slug: "buho", name: "un búho", emoji: "🦉", tier: 1 },
  { slug: "tortuga", name: "una tortuga", emoji: "🐢", tier: 1 },
  { slug: "delfin", name: "un delfín", emoji: "🐬", tier: 2 },
];

export type Prize = Animal & { src: string };

export const photoPath = (slug: string, index: number) =>
  `/prizes/${slug}/${String(index).padStart(2, "0")}.webp`;

// A prize picked earlier, from its animal and photo (a game gone on with).
export const findPrize = (slug: string, src: string): Prize | undefined => {
  const animal = animals.find((a) => a.slug === slug);
  const isPhoto = Array.from({ length: PHOTOS_PER_ANIMAL }, (_, i) => photoPath(slug, i + 1)).includes(src);
  return animal && isPhoto ? { ...animal, src } : undefined;
};

export const pickPrize = (tier: PrizeTier): Prize => {
  const candidates = animals.filter((animal) => animal.tier === tier);
  const animal = candidates[Math.floor(Math.random() * candidates.length)];
  const photo = 1 + Math.floor(Math.random() * PHOTOS_PER_ANIMAL);
  return { ...animal, src: photoPath(animal.slug, photo) };
};
