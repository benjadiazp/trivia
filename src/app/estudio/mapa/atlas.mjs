// The map's content, shared by the page and scripts/check-atlas.mjs: places,
// journeys and single events, joined into one list of dated events. People
// get their places through events, so the genealogy and the map stay linked.
import placesData from "../../../data/places.json" with { type: "json" };
import journeysData from "../../../data/journeys.json" with { type: "json" };
import eventsData from "../../../data/events.json" with { type: "json" };
import featuresData from "../../../data/features.json" with { type: "json" };
import { ADAN_YEAR, formatYear, stageYear } from "../years.mjs";

/**
 * @typedef {{ id: string, name: string, lat: number, lon: number, certain: boolean,
 *   about: string, refs: string[], kind?: "city" | "region" | "natural", from?: number | null,
 *   aka?: string[], fromApprox?: boolean, until?: number, stoodUntil?: number, fate?: "ruins" | "burned" | "fire", whenSource?: string }} Place
 * @typedef {{ travel?: import("./story").Travel, effects?: import("./story").Effect[], party?: string[], at?: [number, number], shots?: import("./cinema").Shot[], scale?: number, seconds?: number, music?: import("./score").MusicPlan,
 *   view?: { lat: number, lon: number, distance: number, pitch?: number } }} SceneData
 * `period`: a step before Adán, which has no year: 0 is the beginning
 * (Génesis 1:1, 2), 1 to 6.99 the creative days (years.mjs).
 * `span`: when the sources only settle the years it happened between, the
 * first and the last; `around` is then just where it stands on the timeline.
 * `toldBy`: the journey whose steps tell this single event in full.
 * @typedef {{ place: string, year?: number, around?: number, span?: [number, number], period?: number, source?: string, note?: string,
 *   title: string, text: string, people: string[], refs: string[], scene?: SceneData, toldBy?: string }} EventData
 * @typedef {EventData & { id: string, when: number, exact: boolean, journey?: string,
 *   step?: number }} AtlasEvent
 * @typedef {{ id: string, title: string, color: string, people: string[],
 *   travel: import("./story").Travel, music?: string, steps: EventData[] }} Journey
 */

/**
 * `aka`: other names of the place in the TNM or the JW publications, found by
 * the search (MapTopBar.tsx) but never shown as its name.
 * @type {Place[]}
 */
export const places = placesData;
export const placeById = new Map(places.map((p) => [p.id, p]));

/**
 * Seas, rivers, deserts and lands: named on the map in a quieter style, with
 * no marker. Regions named only in some eras carry from/until like cities.
 * @typedef {{ id: string, name: string, kind: "sea" | "lake" | "river" | "desert" | "region",
 *   lat: number, lon: number, refs: string[], from?: number, until?: number, whenSource?: string }} Feature
 */
/** @type {Feature[]} */
export const features = /** @type {Feature[]} */ (featuresData);

/**
 * Whether a place existed in a year: cities appear from their founding or
 * first mention (estimates are fine) and go when destroyed; seas, mountains
 * and lands are always there. `stoodUntil`: it goes later than its card says
 * (Sodoma stands all through the year it was destroyed in, for the step in
 * which Lot leaves it).
 * @param {{ from?: number | null, until?: number, stoodUntil?: number }} place @param {number} year
 */
export const existsAt = (place, year) => (place.from == null || year >= place.from) && year < (goneFrom(place) ?? Infinity);
/** The first year a place is no longer drawn standing. @param {{ until?: number, stoodUntil?: number }} place */
export const goneFrom = (place) => place.stoodUntil ?? place.until;
/** @type {Journey[]} */
export const journeys = journeysData;

/**
 * A journey's step as a scene for the map: who travels there from the step
 * before, and what happens.
 * @param {Journey} journey @param {number} i
 * @returns {import("./story").StoryStep}
 */
export const storyStep = (journey, i) => {
  const step = journey.steps[i];
  const here = placeById.get(step.place);
  const before = i > 0 ? placeById.get(journey.steps[i - 1].place) : undefined;
  // A step with a view of its own (the creative days, Edén) frames itself: nobody travels to it.
  // Nor to one filmed with its party already there.
  const moved = before && before.id !== here?.id && !step.scene?.view && !(step.scene?.party && step.scene.travel === "none");
  return {
    from: moved ? [before.lat, before.lon] : undefined,
    // Its place, or the very spot its party stands on.
    to: step.scene?.at ?? [here?.lat ?? 0, here?.lon ?? 0],
    travel: moved ? (step.scene?.travel ?? journey.travel) : "none",
    effects: step.scene?.effects ?? [],
    // Its camera: a shot list (shots.mjs), and how many times life size its people are drawn.
    shots: step.scene?.shots,
    scale: step.scene?.scale,
    seconds: step.scene?.seconds,
    standing: step.scene?.standing,
    // The music (score.ts): the step's own, or the journey's bed.
    music: step.scene?.music ?? journey.music,
    // Who is in the scene: the people the step names, its year (a character's look can change with time).
    // Only its `party`, when it says who: a step names (and links) people
    // who don't walk in it, as Lot, held captive while Abrán comes for him.
    people: step.scene?.party ?? step.people ?? journey.people ?? [],
    year: step.year ?? step.around,
    // Which event it is (`events` below): a name can change within a year.
    event: `${journey.id}-${i}`,
  };
};

/** An event's place on the timeline: its year, or its period's stand-in number before Adán. @param {EventData} e */
export const whenOf = (e) => /** @type {number} */ (e.year ?? e.around ?? (e.period !== undefined ? stageYear(e.period) : undefined));

/**
 * An event's date in words: its year, "hacia" an approximate one, or the two
 * years it fell between. Before Adán, the period's name.
 * @param {AtlasEvent} e
 */
export const whenText = (e) => {
  if (e.exact || e.when < ADAN_YEAR) return formatYear(e.when);
  if (!e.span) return `hacia ${formatYear(e.when)}`;
  const [from, until] = e.span.map(formatYear);
  // The same era is said once: "entre 1450 y 1173 a.E.C.".
  const era = / (a\.E\.C\.|E\.C\.)$/;
  return `entre ${from.match(era)?.[0] === until.match(era)?.[0] ? from.replace(era, "") : from} y ${until}`;
};

/** Whether a dated event's year is only approximate. @param {AtlasEvent} e */
export const isApprox = (e) => !e.exact && e.when >= ADAN_YEAR;

/**
 * What an approximate date rests on, to show under it; nothing when the note
 * only repeats the date ("Hacia el 47 E.C.").
 * @param {AtlasEvent} e
 */
export const whenNote = (e) => (e.exact || !e.note || /^(Hacia (el )?[\d-]+ (a\.)?E\.C\.|Fecha aproximada\.)$/.test(e.note) ? undefined : e.note);

/** Every event, journeys' steps included, in time order. */
/** @type {AtlasEvent[]} */
export const events = [
  ...journeys.flatMap((j) =>
    j.steps.map((s, i) => ({
      ...s,
      id: `${j.id}-${i}`,
      journey: j.id,
      step: i,
      when: whenOf(s),
      exact: s.year !== undefined,
    }))
  ),
  .../** @type {EventData[]} */ (eventsData).map((e, i) => ({
    ...e,
    id: `evento-${i}`,
    when: whenOf(e),
    exact: e.year !== undefined,
  })),
].sort((a, b) => a.when - b.when);

/** The events a person takes part in, in time order. */
export const eventsOf = (/** @type {string} */ personId) => events.filter((e) => e.people.includes(personId));

/**
 * Whether the timeline stops at an event, going event by event outside a
 * story. Not at a step with no place (the ark was built nobody knows where:
 * only its own story can show it), nor at an event a journey's steps tell.
 * @param {AtlasEvent} e
 */
export const isStop = (e) => e.place !== "" && !e.toldBy;

/** The journeys that follow a person. */
export const journeysOf = (/** @type {string} */ personId) => journeys.filter((j) => j.people.includes(personId));
