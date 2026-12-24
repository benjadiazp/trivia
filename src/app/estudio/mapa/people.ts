// The genealogy's people (people.json, ~600 kB, 3,000 people) for the map,
// loaded on their own after the map's first picture rather than with the
// page: the map needs them only for a person's card, a name in a story's
// step and the stories' search, all of which come later. Whoever needs them
// sooner (?persona=, a person picked) asks for them and waits.
import { useSyncExternalStore } from "react";
import { resolvePeople, type PersonData } from "../genealogia/genealogy.mjs";
import { events } from "./atlas.mjs";

export type People = ReturnType<typeof resolvePeople>;

let people: People | null = null;
let loading: Promise<People> | null = null;
const listeners = new Set<() => void>();

/** The people, once loaded (null before). */
export const peopleNow = () => people;

/** Loads the people (once); resolves when they are there. */
export const loadPeople = () =>
  (loading ??= import("@/data/people.json").then((m) => {
    people = resolvePeople(m.default as PersonData[]);
    for (const fn of listeners) fn();
    return people;
  }));

/** Loads them when the browser is idle (after the first picture). */
export const loadPeopleWhenIdle = () => {
  if (people || loading) return;
  const go = () => void loadPeople();
  if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 1500);
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** For components: the people, re-rendering when they arrive. */
export const usePeople = () => useSyncExternalStore(subscribe, peopleNow, () => null);

/** The names the map gives instead of the genealogy's: one of a joined pair, the one Hechos uses. */
const MAP_NAME: Record<string, string> = { silas: "Silas" };
/**
 * The names people had before the Bible changes them for good, up to (not
 * including) a year. Not those whose old and new names it goes on using side
 * by side (Jacob and Israel, Simón and Pedro), nor Josué, whom Éxodo already
 * calls Josué before Moisés gives him that name (Números 13:16).
 * `change`: the step of a journey where the name changes, when that year has
 * steps before it too: those still give the old name.
 */
const NAMED_BEFORE: Record<string, { name: string; until: number; change?: { journey: string; place: string } }> = {
  // Génesis 17:1, 5, 15: Abrahán, born in 2018 a.E.C., was 99.
  abrahan: { name: "Abrán", until: -1919 },
  sara: { name: "Sarái", until: -1919 },
  // Hechos 13:9, in Pafos on the first journey: Pablo from there on.
  pablo: { name: "Saulo", until: 47, change: { journey: "pablo-1", place: "pafos" } },
};

/** Whether an event is a step of the journey in which the name changes, before it does. */
const beforeChange = (change: { journey: string; place: string }, eventId: string) => {
  const now = events.find((e) => e.id === eventId);
  const then = events.find((e) => e.journey === change.journey && e.place === change.place);
  return !!now && !!then && now.journey === change.journey && now.step! < then.step!;
};

/**
 * A person's name on the map in a year (none given: their name in the
 * genealogy), and in an event of that year (its id in atlas.mjs) when one is
 * being told. Undefined before the people are loaded or for an unknown id.
 */
export const personNameOf = (id: string, year?: number, eventId?: string) => {
  const name = people?.get(id)?.name;
  if (!name) return undefined;
  const before = NAMED_BEFORE[id];
  const old = before && ((year !== undefined && year < before.until) || (!!before.change && eventId !== undefined && beforeChange(before.change, eventId)));
  return old ? before.name : (MAP_NAME[id] ?? name);
};
