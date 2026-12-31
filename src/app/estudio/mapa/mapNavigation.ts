// Decisions shared by the timeline, story controls, host keys and map menu.
// Events stay in atlas order, even when a year has more than one stop.
import { ADAN_YEAR, CREATION_START } from "../years.mjs";
import { events, existsAt, isStop, placeById, places, storyStep, whenText, type AtlasEvent, type Journey } from "./atlas.mjs";
import { ACTIVE_YEARS, isCreation } from "./atlasLayers";
import type { MapScene } from "./sceneApi";

// Quick jumps along the timeline.
export const ERAS = [
  { label: "Creación", year: CREATION_START },
  { label: "Adán", year: ADAN_YEAR },
  { label: "Diluvio", year: -2369 },
  { label: "Patriarcas", year: -1943 },
  { label: "Egipto", year: -1728 },
  { label: "Éxodo", year: -1513 },
  { label: "Reyes", year: -1070 },
  { label: "Babilonia", year: -607 },
  { label: "Jesús", year: 29 },
  { label: "Apóstoles", year: 49 },
];

export function adjacentStop(list: readonly AtlasEvent[], year: number, playedId: string | null, direction: 1 | -1) {
  const last = playedId ? list.findIndex((e) => e.id === playedId && e.when === year && isStop(e)) : -1;
  // From a slider year, forward includes its first stop and back goes to
  // the preceding year. From a stop, use its position within the year.
  if (last < 0) {
    return direction === 1
      ? list.find((e) => e.when >= year && isStop(e))
      : list.findLast((e) => e.when < year && isStop(e));
  }
  for (let i = last + direction; i >= 0 && i < list.length; i += direction) {
    if (isStop(list[i])) return list[i];
  }
}

function headline(e: AtlasEvent) {
  if (isCreation(e.when)) return e.title;
  const where = placeById.get(e.place)?.name ?? "";
  if (!where) return e.title;
  // Between two years: said here too, or the big year beside it would pass for its date.
  if (e.span) return `${e.title} (${where}, ${whenText(e)})`;
  return where.startsWith(e.title) || e.title.startsWith(where) ? where : `${e.title} (${where})`;
}

export function timelineText(list: readonly AtlasEvent[], year: number, today: boolean, journey: Journey | null, step: number) {
  if (today) return "El mundo de hoy: países, ciudades y lugares de interés";
  const recent = journey
    ? events.filter((e) => e.journey === journey.id && (e.step ?? 0) <= step)
    : list.filter((e) => !e.toldBy && e.when <= year && e.when > year - ACTIVE_YEARS);
  return recent.length ? recent.slice(-3).map(headline).join(" · ") : "Mueve la línea del tiempo o abre una historia";
}

/** A quarter of a degree of latitude is about 25 km. */
export function nearestPlace(point: { lat: number; lon: number } | null, year: number) {
  if (!point) return null;
  let place: string | null = null;
  let best = 0.25 ** 2;
  const k = Math.cos((point.lat * Math.PI) / 180) ** 2;
  for (const p of places) {
    if (!existsAt(p, year)) continue;
    const d = (p.lat - point.lat) ** 2 + (p.lon - point.lon) ** 2 * k;
    if (d < best) {
      best = d;
      place = p.id;
    }
  }
  return place;
}

// The story card covers about 25rem on the left: half of that, as a
// share of the screen, keeps the place in the free part. On a phone the
// card sits at the bottom instead, over half of it: the place goes above.
export function cardShift(width: number) {
  return width < 640 ? { shiftX: 0, shiftY: 0.2 } : { shiftX: Math.min(0.3, 210 / width) };
}

type Camera = Pick<MapScene, "flyTo" | "frameAt">;
type Shift = ReturnType<typeof cardShift>;

export function frameStep(scene: Camera | null, event: Pick<AtlasEvent, "scene">, shift: Shift) {
  const view = event.scene?.view;
  if (!view) return false;
  scene?.frameAt(view.lat, view.lon, view.distance, shift.shiftX, ...(view.pitch == null ? [] : [view.pitch]));
  return true;
}

// Travellers and filmed shots frame themselves in playStory. An ordinary
// stop needs its own flight, including when Back rebuilt the whole scene.
export function frameStop(scene: Camera | null, journey: Journey, step: number, shift: Shift) {
  const event = journey.steps[step];
  if (frameStep(scene, event, shift) || !event.place || event.scene?.shots || storyStep(journey, step).from) return;
  scene?.flyTo([event.place], { distance: 45, ...shift });
}
