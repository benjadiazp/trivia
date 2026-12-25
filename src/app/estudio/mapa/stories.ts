// The stories (journeys) as the «Historias» panel lists them: grouped by
// period, with how many steps they have, how long they play and a short
// line. journeys.json has no period or summary of its own: both come
// from the steps, so a new journey finds its place by itself.
import { ADAN_YEAR, formatYear } from "../years.mjs";
import { events, journeys, placeById, storyStep } from "./atlas.mjs";
import type { AtlasEvent } from "./atlas.mjs";
import type { StoryStep } from "./story";
import { peopleNow } from "./people";
import { narrationKey } from "./narrationKey.mjs";
import { CREATION_SECONDS, sceneSeconds } from "./storyTimes";
import { storyStepToSpeech } from "../../spokenText.mjs";
import narration from "@/data/narration-seconds.json";

/** The periods, in Bible order; a story belongs to the last one that started by its first step. */
export const PERIODS = [
  { id: "creacion", label: "Creación", from: -Infinity },
  { id: "patriarcas", label: "Patriarcas", from: ADAN_YEAR },
  { id: "egipto", label: "Egipto y Éxodo", from: -1728 },
  { id: "conquista", label: "Conquista", from: -1473 },
  { id: "reyes", label: "Reyes", from: -1117 },
  { id: "exilio", label: "Exilio y regreso", from: -607 },
  { id: "jesus", label: "Jesús", from: -2 },
  { id: "apostoles", label: "Apóstoles", from: 33 },
] as const;

/** Time to read a step's text calmly on a TV, in milliseconds: about 14 letters a second, never under 3 seconds. */
export const readingTime = (text: string) => Math.max(3000, 1200 + (text.length / 14) * 1000);

/**
 * The stories told across borders the text names (Judea, Samaria and Galilea;
 * the Roman provinces of Pablo's journeys): "Territorios" comes on with them.
 * The others play in one land, or before any borders.
 */
export const TERRITORY_STORIES = new Set(["jesus", "pablo-1", "pablo-2", "pablo-3", "pablo-roma"]);

/** The pause a step always has, in milliseconds: with the narrator on, a short one is not cut to the next at once. */
export const MIN_STEP = 1200;

// World units (10 km) a degree of latitude, and of longitude at the map's middle (terrain.ts project).
const PER_DEGREE = 11.132;
const wayLength = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180)) * PER_DEGREE;
// The browser's voice, for the lines not recorded yet: a start, then its
// pace (measured with Windows' Spanish voice over 40 steps; others differ a little).
const VOICE_START = 1.5;
const VOICE_LETTERS_A_SECOND = 12;
const RECORDED: Record<string, number> = narration;
/**
 * How long a step takes when the story plays, in seconds: its scene and the
 * narrator's reading, whichever ends last (BibleMap.tsx). A line not recorded
 * yet is read by the browser's voice, which can only be estimated; with the
 * narrator off, the text stays long enough to be read.
 */
const stepSeconds = (step: StoryStep, e: AtlasEvent, narrated: boolean) => {
  const scene = Math.max(sceneSeconds(step, step.from ? wayLength(step.from, step.to) : 0), e.period !== undefined ? CREATION_SECONDS : 0);
  const line = storyStepToSpeech(e);
  const words = narrated ? Math.max(MIN_STEP / 1000, RECORDED[narrationKey(line)] ?? VOICE_START + line.length / VOICE_LETTERS_A_SECOND) : readingTime(e.text) / 1000;
  return Math.max(scene, words);
};

export const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

export type Story = {
  id: string;
  title: string;
  color: string;
  period: (typeof PERIODS)[number]["id"];
  steps: AtlasEvent[];
  /** "Ur → Canaán · 1943–1918 a.E.C." */
  line: string;
  /** How long it plays, in seconds, with the narrator and without. */
  seconds: { narrated: number; silent: number };
  /** Every step is recorded: with the narrator, the duration is exact. */
  recorded: boolean;
  places: Set<string>;
  /** Everything the search looks in, folded; the people's names once they are loaded (people.ts). */
  readonly haystack: string;
};

const years = (a: number, b: number) => {
  if (a < ADAN_YEAR) return "";
  if (a === b) return formatYear(a);
  // Same side of the era: "1943–1918 a.E.C."; across it, both in full.
  const fa = formatYear(a);
  const fb = formatYear(b);
  const era = (s: string) => s.replace(/^[^a-zA-Z]*/, "");
  return era(fa) === era(fb) ? `${fa.replace(/\s.*$/, "")}–${fb}` : `${fa}–${fb}`;
};

export const STORIES: Story[] = journeys.map((j) => {
  const steps = events.filter((e) => e.journey === j.id).sort((a, b) => (a.step ?? 0) - (b.step ?? 0));
  const first = steps[0];
  const last = steps[steps.length - 1];
  const period = [...PERIODS].reverse().find((p) => first.when >= p.from)!.id;
  const name = (id: string) => placeById.get(id)?.name ?? "";
  // (A step without a place, as the Flood's first five: no arrow from nowhere, only the place there is.)
  const ends = [name(first.place), name(last.place)].filter(Boolean);
  const route = first.place === last.place || first.when < ADAN_YEAR ? "" : ends.join(" → ");
  const span = years(first.when, last.when);
  const seconds = (narrated: boolean) => steps.reduce((sum, e, i) => sum + stepSeconds(storyStep(j, i), e, narrated), 0);
  const text = fold([j.title, ...steps.flatMap((s) => [s.title, name(s.place)])].join(" "));
  let withNames: string | null = null;
  return {
    id: j.id,
    title: j.title,
    color: j.color,
    period,
    steps,
    line: [route, span].filter(Boolean).join(" · ") || first.title,
    seconds: { narrated: seconds(true), silent: seconds(false) },
    recorded: steps.every((e) => narrationKey(storyStepToSpeech(e)) in RECORDED),
    places: new Set(steps.map((s) => s.place)),
    get haystack() {
      if (withNames) return withNames;
      const people = peopleNow();
      if (!people) return text;
      return (withNames = `${text} ${fold(j.people.map((id) => people.get(id)?.name ?? "").join(" "))}`);
    },
  };
});

/** The stories that pass through a place. */
export const storiesAt = (placeId: string) => STORIES.filter((s) => s.places.has(placeId));
