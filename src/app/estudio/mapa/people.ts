// The genealogy's people (people.json, ~600 kB, 3,000 people) for the map,
// loaded on their own after the map's first picture rather than with the
// page: the map needs them only for a person's card, a name in a story's
// step and the stories' search, all of which come later. Whoever needs them
// sooner (?persona=, a person picked) asks for them and waits.
import { useSyncExternalStore } from "react";
import { resolvePeople, type PersonData } from "../genealogia/genealogy.mjs";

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

/** A person's name, or undefined before the people are loaded or for an unknown id. */
export const personNameOf = (id: string) => people?.get(id)?.name;
