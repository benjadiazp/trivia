// The stories (journeys) as the «Historias» panel lists them: grouped by
// period, with how many steps they have, about how long they play and a
// short line. journeys.json has no period or summary of its own: both come
// from the steps, so a new journey finds its place by itself.
import { ADAN_YEAR, formatYear } from "../years.mjs";
import { events, journeys, placeById } from "./atlas.mjs";
import type { AtlasEvent } from "./atlas.mjs";
import { peopleNow } from "./people";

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
  minutes: number;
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
  const route = first.place === last.place || first.when < ADAN_YEAR ? "" : `${name(first.place)} → ${name(last.place)}`;
  const span = years(first.when, last.when);
  // The narrator reads each step while its scene plays: a step takes about
  // as long as its text, at least 9 s (Abrahán played at about 10 s a
  // step), plus the pause before the next one.
  const ms = steps.reduce((sum, s) => sum + Math.max(readingTime(s.text), 9000) + 1200, 0);
  const text = fold([j.title, ...steps.flatMap((s) => [s.title, name(s.place)])].join(" "));
  let withNames: string | null = null;
  return {
    id: j.id,
    title: j.title,
    color: j.color,
    period,
    steps,
    line: [route, span].filter(Boolean).join(" · ") || first.title,
    minutes: Math.max(1, Math.round(ms / 60000)),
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
