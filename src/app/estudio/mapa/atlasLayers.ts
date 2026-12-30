// The atlas is fixed. Index its events and journey paths once so changing
// the year or a layer only has to choose what to show.
import { ADAN_YEAR } from "../years.mjs";
import { events, existsAt, journeys, places, whenOf, type AtlasEvent, type Journey } from "./atlas.mjs";
import type { MapRoute, MarkerState } from "./sceneApi";

export const isCreation = (year: number) => year < ADAN_YEAR;
export const CREATION_JOURNEY = "creacion";
export const ACTIVE_YEARS = 35;

// Busier places keep their labels first. The creative days have placeholder
// places, so they contribute no weight.
export const importance = new Map<string, number>();
const yearsByPlace = new Map<string, number[]>();
for (const { place, when } of events) {
  const years = yearsByPlace.get(place);
  if (years) years.push(when);
  else yearsByPlace.set(place, [when]);
  if (!isCreation(when)) importance.set(place, (importance.get(place) ?? 0) + 1);
}

type View = {
  year: number;
  today: boolean;
  step: number;
  personId: string | null;
  personPlaced: readonly AtlasEvent[];
};

type MarkerView = View & { journey: Journey | null; placeId: string | null; showPlaces: boolean };

export function markersFor({ year, today, journey, step, placeId, personId, personPlaced, showPlaces }: MarkerView) {
  const states = new Map<string, MarkerState>();
  const hidden = today || isCreation(year);
  const focus = personId && !journey ? new Set(personPlaced.map((e) => e.place)) : null;
  // Several stops can share a year or revisit the same place. The current
  // stop takes precedence over an earlier visit.
  const visited = journey && new Set(journey.steps.slice(0, step).map((s) => s.place));
  const current = journey?.steps[step]?.place;
  for (const place of places) {
    const { id } = place;
    let state: MarkerState = "idle";
    if (hidden) state = "hidden";
    else if (visited) {
      if (id === current) state = "active";
      else if (visited.has(id)) state = "past";
      if (id === placeId && state !== "idle") state = "selected";
      if (state === "idle" && !existsAt(place, year)) state = "hidden";
    } else if (id === placeId) state = "selected";
    else if (!existsAt(place, year)) state = "hidden";
    else if (!focus || focus.has(id)) {
      // Atlas events are chronological. Only the last one up to this year
      // decides whether the marker is still lit.
      const last = yearsByPlace.get(id)?.findLast((when) => when <= year);
      if (last !== undefined) state = last > year - ACTIVE_YEARS ? "active" : "past";
    }
    if (!showPlaces && state !== "active" && state !== "selected") state = "hidden";
    states.set(id, state);
  }
  return states;
}

// Creation frames its own views. A step without a known location (the
// building of the ark) still counts for timing but supplies no point.
const paths = journeys.filter((j) => j.id !== CREATION_JOURNEY).map(({ id, title, color, steps }) => ({
  id, title, color,
  points: steps.map((s) => s.place).filter(Boolean),
  years: steps.map(whenOf),
}));

function segmentsAt(years: readonly number[], year: number) {
  let reached = 0;
  for (const when of years) if (when <= year) reached++;
  return Math.max(0, reached - 1);
}

type RouteView = View & { journeyId: string | null; showRoutes: boolean };

export function routesFor({ year, today, journeyId, step, personId, personPlaced, showRoutes }: RouteView): MapRoute[] {
  // An open story keeps its own line when the routes layer is off.
  if (today || (!showRoutes && !journeyId)) return [];
  if (personId && !journeyId) {
    return [{
      id: `persona-${personId}`,
      color: "#7c3aed",
      points: personPlaced.map((e) => e.place),
      visibleSegments: segmentsAt(personPlaced.map((e) => e.when), year),
      emphasis: true,
    }];
  }
  const routes: MapRoute[] = [];
  for (const { id, title, color, points, years } of paths) {
    if (journeyId && journeyId !== id) continue;
    const reached = segmentsAt(years, year);
    routes.push({
      id, color,
      points: points.slice(),
      visibleSegments: journeyId ? step : reached,
      emphasis: id === journeyId,
      name: journeyId ? undefined : title,
      recent: years[reached] ?? 0,
    });
  }
  return routes;
}
