import { useCallback, useEffect, useMemo, useState } from "react";
import { events, eventsOf, existsAt, journeys, placeById, storyStep, whenOf, type AtlasEvent } from "./atlas.mjs";
import { ACTIVE_YEARS, isCreation } from "./atlasLayers";
import { adjacentStop, frameStep, frameStop, timelineText } from "./mapNavigation";
import { loadPeople } from "./people";
import { STORIES } from "./stories";
import type { SceneHost } from "./useMapScene";

export function useMapTimeline(
  { sceneRef, shift }: Pick<SceneHost, "sceneRef" | "shift">,
  placeId: string | null,
  setPlaceId: (id: string | null) => void,
) {
  // The last event played, so play goes through events that share a year.
  // A different event at the same place and date must restart narration.
  const [playedId, setPlayedId] = useState<string | null>(null);
  const [year, setYear] = useState(-1943);
  const [journeyId, setJourneyId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [personId, setPersonId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  // Today ("Hoy"): the year it was pressed at; moving in time leaves it.
  const [todayYear, setTodayYear] = useState<number | null>(null);
  // With a story open only its card shows; «Más» brings the map's controls back.
  const [chrome, setChrome] = useState(false);
  // Leaving today is moving in time.
  const today = todayYear === year && !journeyId;
  const journey = journeys.find((j) => j.id === journeyId) ?? null;
  const personEvents = useMemo(() => (personId ? eventsOf(personId) : []), [personId]);
  // Those with a place on the map: the ark was built nobody knows where.
  const personPlaced = useMemo(() => personEvents.filter((e) => e.place), [personEvents]);
  const list = personId ? personEvents : events;
  const personPlaces = useMemo(() => new Set(personPlaced.map((e) => e.place)).size, [personPlaced]);
  const place = placeId ? placeById.get(placeId) ?? null : null;
  const story = journey ? STORIES.find((s) => s.id === journey.id) ?? null : null;
  const currentStep = story?.steps[step] ?? null;
  const happening = useMemo(() => timelineText(list, year, today, journey, step), [list, year, today, journey, step]);

  // ?persona=<id> (from the genealogy): follow that person.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("persona");
    if (!id) return;
    let gone = false;
    void loadPeople().then((people) => {
      if (!gone && people.has(id)) setPersonId(id);
    });
    return () => {
      gone = true;
    };
  }, []);

  const selectEvent = useCallback((event: AtlasEvent) => {
    setPlayedId(event.id);
    setYear(event.when);
  }, []);

  // Choosing a journey: fly over it and go to its first step.
  const chooseJourney = useCallback((id: string | null) => {
    setPlaying(false);
    setChrome(false);
    setJourneyId(id);
    setPlayedId(null);
    setPersonId(null);
    setPlaceId(null);
    const j = journeys.find((x) => x.id === id);
    if (!j) return;
    // Its people are named over their heads: on a fresh page the list waited
    // for the browser to be idle, up to 4 s that a story keeps busy.
    void loadPeople();
    setStep(0);
    const first = j.steps[0];
    setYear(whenOf(first));
    const offset = shift();
    if (!frameStep(sceneRef.current, first, offset)) sceneRef.current?.flyTo(j.steps.map((s) => s.place), offset);
  }, [sceneRef, setPlaceId, shift]);

  const goToStep = useCallback((i: number) => {
    if (!journey) return;
    const clamped = Math.max(0, Math.min(journey.steps.length - 1, i));
    setStep(clamped);
    setYear(whenOf(journey.steps[clamped]));
    // The step card already tells the story; the place's own panel would
    // cover the map on a tablet. It opens when the place is tapped. A step
    // with travelling frames its own way (the story does).
    setPlaceId(null);
    frameStop(sceneRef.current, journey, clamped, shift());
  }, [journey, sceneRef, setPlaceId, shift]);

  // The next or previous event (or journey step). Events that share a year
  // are visited one by one, thanks to the last one shown (`playedId`).
  const moveEvent = useCallback((direction: 1 | -1) => {
    if (journey) {
      const target = step + direction;
      if (target < 0 || target >= journey.steps.length) return false;
      goToStep(target);
      return true;
    }
    const target = adjacentStop(list, year, playedId, direction);
    if (!target) return false;
    selectEvent(target);
    // Before Adán no place panel: the step frames its own view.
    if (isCreation(target.when)) {
      setPlaceId(null);
      frameStep(sceneRef.current, target, shift());
      return true;
    }
    setPlaceId(target.place);
    sceneRef.current?.flyTo([target.place], { distance: 60 });
    return true;
  }, [journey, step, goToStep, list, year, playedId, selectEvent, setPlaceId, sceneRef, shift]);

  const seek = (next: number) => {
    setPlaying(false);
    setPlayedId(null);
    setTodayYear(null);
    setYear(next);
    // A place found by searching in another era stays open.
    if (place && existsAt(place, year) && !existsAt(place, next)) setPlaceId(null);
  };

  // Jumping to an era: show the places of what happens in the next years.
  const goToEra = (eraYear: number) => {
    setPlaying(false);
    setTodayYear(null);
    setJourneyId(null);
    setPlaceId(null);
    setPlayedId(null);
    setYear(eraYear);
    const soon = list.filter((e) => e.when >= eraYear && e.when < eraYear + ACTIVE_YEARS);
    // The creative days: the first one's own view, not a place.
    if (soon[0] && isCreation(soon[0].when)) frameStep(sceneRef.current, soon[0], shift());
    else if (soon.length) sceneRef.current?.flyTo(soon.map((e) => e.place).filter(Boolean));
  };

  // Today: the map of now over the same land.
  const goToToday = () => {
    setPlaying(false);
    setJourneyId(null);
    setPlaceId(null);
    setTodayYear(today ? null : year);
  };

  return {
    year, setYear, today, seek, goToEra, goToToday, happening,
    journey, journeyId, chooseJourney, story, currentStep, step, goToStep,
    chrome, setChrome, playing, setPlaying, moveEvent, playedId, selectEvent, place,
    personId, setPersonId, personEvents, personPlaced, personPlaces,
  };
}

export type MapTimeline = ReturnType<typeof useMapTimeline>;

export function useMapDebug(
  { ready, sceneRef }: Pick<SceneHost, "ready" | "sceneRef">,
  { journey, step, setYear, chooseJourney, goToStep }: Pick<MapTimeline, "journey" | "step" | "setYear" | "chooseJourney" | "goToStep">,
) {
  // ?depurar: scenes can be frozen at any second from the console, to check
  // them frame by frame (window.mapa.seek(8)), and the view sent anywhere
  // (window.mapa.scene.flyTo(["jerusalen"], { distance: 1 })).
  useEffect(() => {
    // ?medir gives the same hooks without the profiler, whose GPU timestamps
    // cost frames of their own: for measuring frame times as the owner sees them.
    const params = new URLSearchParams(window.location.search);
    if (!ready || !(params.has("depurar") || params.has("medir"))) return;
    const scene = sceneRef.current;
    Promise.all([import("./life"), import("./sky"), import("./animation"), import("./weather")]).then(([{ storyUniforms }, { setCelestialOverride, setStoryWeather, setDomeClouds }, { clipClock }, { weatherDebug }]) => {
      // A page can close or reopen while the debug modules are loading.
      if (!scene || scene !== sceneRef.current) return;
      (window as unknown as { mapa: object }).mapa = {
        // The weather (weather.ts): weather.setWeatherMonth(9), setWeatherMode("storm"), forceStrike(2), currentWeather().
        weather: weatherDebug,
        setCelestialOverride,
        // A story's cloud cover and gloom (creation.ts), to check the sky by hand.
        setStoryWeather,
        // The clouds painted in the sky (sky.ts), off and on, to measure them.
        setDomeClouds,
        // The story clock per-copy clips play on (a soldier's fall), to set by hand.
        clipClock,
        seek: (t: number) => journey && sceneRef.current?.seekStory(storyStep(journey, step), t),
        storyUniforms,
        scene,
        setYear,
        // A journey and its steps, as «Historias» and the arrows choose them.
        chooseJourney,
        goToStep,
        // The profiler's last half second (fps, GPU, CPU by part, draws), its
        // panel hidden: for the benchmarks (npm run bench:mapa).
        bench: () => {
          const d = sceneRef.current?.debug() as { profile: () => unknown; showProfiler: (v: boolean) => boolean } | undefined;
          d?.showProfiler(false);
          return d?.profile() ?? null;
        },
      };
    });
  }, [ready, sceneRef, journey, step, setYear, chooseJourney, goToStep]);
}
