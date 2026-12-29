"use client";

import { setMusicEnabled, setSfxEnabled, unlockSfx, useMusicEnabled, useSfxEnabled } from "../../sfx";
import Link from "next/link";
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  BookOpenIcon,
  Cog6ToothIcon,
  FilmIcon,
  GlobeEuropeAfricaIcon,
  InformationCircleIcon,
  MapIcon,
  MapPinIcon,
  MinusIcon,
  MoonIcon,
  MusicalNoteIcon,
  PlusIcon,
  QuestionMarkCircleIcon,
  SparklesIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
  Square3Stack3DIcon,
  SunIcon,
  UsersIcon,
  VideoCameraIcon,
  XMarkIcon,
} from "@heroicons/react/24/solid";
import useKeyboard from "../../useKeyboard";
import styles from "./map.module.css";
import { springPop } from "../../ui/motion";
import { ADAN_YEAR, CREATION_START, formatYear } from "../years.mjs";
import { loadPeople, loadPeopleWhenIdle, personNameOf, usePeople } from "./people";
import { events, eventsOf, existsAt, isApprox, isStop, journeys, placeById, places, storyStep, whenNote, whenText } from "./atlas.mjs";
import type { AtlasEvent, Journey } from "./atlas.mjs";
import type { MapScene, MarkerState } from "./scene";
import type { Picked } from "./inspect";
import useSpeech from "../../useSpeech";
import { storyStepToSpeech } from "../../spokenText.mjs";
import Inspector, { personOf } from "./Inspector";
import GraphicsPanel from "./GraphicsPanel";
import MapTopBar from "./MapTopBar";
import MapToolbar, { type Tool } from "./MapToolbar";
import Timeline from "./Timeline";
import StoryPlayer from "./StoryPlayer";
import StoriesPanel from "./StoriesPanel";
import ContextMenu, { type MenuItem } from "./ContextMenu";
import { MIN_STEP, STORIES, TERRITORY_STORIES, readingTime, storiesAt } from "./stories";
import { ActionRow, ToggleRow, WalkIcon, cardSmall, glass, personChip } from "./mapUi";
// The weather controls load with weather.ts, which needs three.js: kept off the page's first load.
const ConnectedWeatherControls = lazy(() => import("./WeatherControls").then((m) => ({ default: m.ConnectedWeatherControls })));

// The scene's chunk (three.js and the map) starts downloading as this
// module runs, while the page hydrates, not after its first effect.
if (typeof window !== "undefined") import("./scene").catch(() => {});

// Before the people arrive (people.ts), a name reads as its id for a moment.
const personName = (id: string, year?: number, eventId?: string) => personNameOf(id, year, eventId) ?? id;

// The timeline, from the beginning to the end of Hechos, isn't linear (its
// stretches and weights are in years.mjs). Before Adán it has no years: the
// creative days are named periods, and formatYear gives their names.
/** Before Adán: the creative days, which have no dates. */
const isCreation = (year: number) => year < ADAN_YEAR;
// The story of the creative days: its steps frame their own views, and its
// place (only to have one) is no place where things happened.
const CREATION_JOURNEY = "creacion";
// Busier places keep their names on screen first.
const importance = new Map<string, number>();
for (const e of events) if (!isCreation(e.when)) importance.set(e.place, (importance.get(e.place) ?? 0) + 1);
// Events stay "active" (lit up) for this many years after they happen.
const ACTIVE_YEARS = 35;
// Quick jumps along the timeline.
const ERAS = [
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

// Before Adán, the period's name alone (never "hacia" a year).

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function BibleMap() {
  const container = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MapScene | null>(null);
  const [ready, setReady] = useState(false);
  const [updatingTowns, setUpdatingTowns] = useState(false);
  // The first picture: the map's pipelines are made before it (scene.ts).
  const [pictured, setPictured] = useState(false);
  // The moving water, clouds, flowers and birds. Unset: on, unless the device
  // asks for less motion.
  const [life, setLife] = useState<boolean | null>(null);
  // Why the map can't show: no WebGPU (the map draws only with it since
  // 2026-12-11), a GPU that never answered, or the terrain didn't load
  // (offline without the saved files).
  const [failed, setFailed] = useState<"webgpu" | "gpu" | "load" | null>(null);
  // The last event played, so play goes through events that share a year.
  // A different event at the same place and date must restart narration.
  const [playedId, setPlayedId] = useState<string | null>(null);
  const [year, setYear] = useState(-1943);
  const [journeyId, setJourneyId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  // Today ("Hoy"): the year it was pressed at; moving in time leaves it.
  const [todayYear, setTodayYear] = useState<number | null>(null);
  // The hour of the day on the map (sky, light, night), and whether it moves on.
  const [hour, setHour] = useState(15);
  const [timeFlows, setTimeFlows] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // The toolbar's popover open (Cámara, Capas, Hora y clima, Sonido, Ajustes): one at a time.
  const [tool, setTool] = useState<string | null>(null);
  // «Historias», and the place it was opened for («Historias de este lugar»).
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [storiesPlace, setStoriesPlace] = useState<{ id: string; name: string } | null>(null);
  // With a story open only its card shows; «Más» brings the map's controls back.
  const [chrome, setChrome] = useState(false);
  // The context menu (right click or long press on the map), where it opened and what is there.
  const [menu, setMenu] = useState<{ x: number; y: number; cx: number; cy: number; picked: Picked | null; point: { lat: number; lon: number } | null; place: string | null } | null>(null);
  // What the Inspector's card shows, and the «¿Qué es esto?» names (Capas, the context menu, Q).
  const [picked, setPicked] = useState<Picked | null>(null);
  const [helper, setHelper] = useState(false);
  // Capas: the places' names and the journeys' lines. Not saved: they come back on reload.
  const [showPlaces, setShowPlaces] = useState(true);
  // «Capas» › Personas: the people and animals of the towns and fields (session only, like Lugares).
  const [showPeople, setShowPeople] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  // Full screen and nobody touching anything: the timeline slides away.
  const [idle, setIdle] = useState(false);
  // The profiler's panel (?depurar) is moved here, into its own corner.
  const profilerSlot = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [walking, setWalking] = useState(false);
  // "Cine": the stories' shots fill the screen (bars, no panels); `filming`
  // while shots direct the camera.
  const [cine, setCine] = useState(false);
  // "Territorios": the year's territories stronger, with hover and a card on
  // tap (territories.ts). Off by default (the faint borders show anyway), on
  // in the stories told across them (not in Cine: a film has no map colours);
  // null: as the story asks, else the host's choice.
  const [territoriesChoice, setTerritoriesChoice] = useState<boolean | null>(null);
  const storyTerritories = !!journeyId && TERRITORY_STORIES.has(journeyId) && !cine;
  const territories = territoriesChoice ?? storyTerritories;
  const setTerritories = (on: boolean) => setTerritoriesChoice(on === storyTerritories ? null : on);
  const [filming, setFilming] = useState(false);
  // Leaving today is moving in time.
  const today = todayYear === year && !journeyId;
  const speech = useSpeech("mapa");
  // The names in the panels show once the people arrive.
  usePeople();
  // The stories' music (score.ts) follows the games' music setting.
  const musicOn = useMusicEnabled();
  // The sounds of the land (ambience.ts) follow the games' sound effects setting.
  const sfxOn = useSfxEnabled();
  // The scene of the step on screen; play waits for it before going on.
  const storyDone = useRef<Promise<void>>(Promise.resolve());

  const journey = journeys.find((j) => j.id === journeyId) ?? null;
  const personEvents = useMemo(() => (personId ? eventsOf(personId) : []), [personId]);
  // Those with a place on the map: the ark was built nobody knows where.
  const personPlaced = useMemo(() => personEvents.filter((e) => e.place), [personEvents]);

  // Build the scene once; dispose it on leaving (the dev server remounts).
  // The page itself can be left too, without React knowing (a reload, the
  // address bar, another site). The browser then keeps the whole page for its
  // Back button, workers and GPU memory included, and up to six maps of ~2 GB
  // on the card each piled up in one tab (2026-12-24). So the map is let go as
  // the page hides, and built again, at the same year and story, if Back
  // brings that page to life. That frees the card and the workers, not the
  // heap: a page put away is frozen with its timers and GPU promises pending,
  // and any of them holds the scene (~1.5 GB). So each map says it opens, and
  // Chrome drops a page put away that gets a message: one old map at most.
  const [opening, setOpening] = useState(0);
  const restoreStep = useRef(false);
  useEffect(() => {
    let disposed = false;
    const left = new AbortController();
    let scene: MapScene | null = null;
    const el = container.current;
    if (!el) return;
    if (!("gpu" in navigator) || !navigator.gpu) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- no WebGPU: show a message instead of the map
      setFailed("webgpu");
      return;
    }
    const maps = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("mapa-abierto");
    if (maps) {
      // Listening is what matters (nothing to do in a map that is alive).
      maps.onmessage = () => {};
      maps.postMessage("open");
    }
    // The sounds of the land can start only after the user touches the page.
    const unlock = () => unlockSfx();
    el.addEventListener("pointerdown", unlock);
    // (scene.ts goes on from here: what the making waits for.)
    el.dataset.making = "code";
    import("./scene")
      .then(({ createMapScene }) => createMapScene(el, places, importance, left.signal))
      .then((created) => {
        if (disposed) return created.dispose();
        scene = created;
        sceneRef.current = created;
        created.onWalk(setWalking);
        created.onUpdatingTowns(setUpdatingTowns);
        created.onCinema(setFilming);
        created.onPick((id) => setPlaceId(id));
        setReady(true);
        void created.pictured.then(() => {
          if (disposed) return;
          setPictured(true);
          // The genealogy's people, off the page's first load (people.ts).
          loadPeopleWhenIdle();
        });
      })
      // createMapScene throws MapUnsupported (scene.ts) when there is no
      // adapter or the GPU never answers; anything else is the download.
      .catch((e: unknown) => {
        if (disposed) return;
        // A failed download can leave workers and a device waiting for a
        // scene that will never finish, even while the error message is up.
        left.abort();
        setFailed(e instanceof Error && e.name === "MapUnsupported" ? ((e as Error & { reason?: string }).reason === "timeout" ? "gpu" : "webgpu") : "load");
      });
    const leave = () => {
      if (disposed) return;
      disposed = true;
      left.abort();
      el.removeEventListener("pointerdown", unlock);
      scene?.dispose();
      // Not held by this effect either, should anything still hold the effect.
      scene = null;
      sceneRef.current = null;
      // The hooks of ?depurar would hold the whole scene just left.
      delete (window as unknown as { mapa?: object }).mapa;
    };
    const back = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      restoreStep.current = true;
      setReady(false);
      setUpdatingTowns(false);
      setPictured(false);
      setFailed(null);
      setOpening((n) => n + 1);
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", back);
      leave();
      // Not in leave(): a page put away must still hear the next map.
      maps?.close();
    };
  }, [opening]);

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

  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.onHour(setHour);
    sceneRef.current?.setTime(hour, timeFlows);
  }, [ready, hour, timeFlows]);

  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.setLife(life ?? !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, [ready, life]);

  // What each marker looks like at this moment.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const states = new Map<string, MarkerState>();
    const focus = journey ? new Set(journey.steps.map((s) => s.place)) : personId ? new Set(personPlaced.map((e) => e.place)) : null;
    // On a journey, what counts is the step, not the year: several stops
    // can share one year.
    const journeySteps = journey ? events.filter((e) => e.journey === journey.id) : null;
    for (const place of places) {
      if (journeySteps) {
        const visits = journeySteps.filter((e) => e.place === place.id);
        let state: MarkerState = "idle";
        if (visits.some((e) => e.step === step)) state = "active";
        else if (visits.some((e) => (e.step ?? 0) < step)) state = "past";
        if (place.id === placeId && state !== "idle") state = "selected";
        // A city not yet founded at this step isn't on the map.
        if (state === "idle" && !existsAt(place, year)) state = "hidden";
        states.set(place.id, state);
        continue;
      }
      const here = events.filter((e) => e.place === place.id);
      const active = here.some((e) => e.when <= year && e.when > year - ACTIVE_YEARS);
      const past = here.some((e) => e.when <= year);
      let state: MarkerState = active ? "active" : past ? "past" : "idle";
      if (focus && !focus.has(place.id)) state = "idle";
      // Cities appear on the timeline when they were founded or first known.
      if (!existsAt(place, year)) state = "hidden";
      if (place.id === placeId) state = "selected";
      states.set(place.id, state);
    }
    // Before Adán no place has a name yet.
    if (today || isCreation(year)) for (const id of states.keys()) states.set(id, "hidden");
    // Capas: without the places, only what is happening now or chosen stays.
    if (!showPlaces) for (const [id, st] of states) if (st !== "active" && st !== "selected") states.set(id, "hidden");
    scene.setMarkers(states);
    scene.setYear(year);
    scene.setToday(today);
  }, [ready, year, journey, step, placeId, personId, personPlaced, today, showPlaces]);

  // Capas › Personas (scene.ts setPeople).
  useEffect(() => {
    if (ready) sceneRef.current?.setPeople(showPeople);
  }, [ready, showPeople]);

  // Routes: every journey faintly up to this moment; the chosen one (or the
  // person's path) strongly.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const reached = (steps: { when: number }[]) => steps.filter((s) => s.when <= year).length - 1;
    // The creative days aren't a journey over the land: no route.
    const routes: Parameters<typeof scene.setRoutes>[0] = journeys.filter((j) => j.id !== CREATION_JOURNEY).map((j) => {
      const steps = events.filter((e) => e.journey === j.id).sort((a, b) => (a.step ?? 0) - (b.step ?? 0));
      return {
        id: j.id,
        color: j.color,
        // (The ark was built nobody knows where: a step with no place.)
        points: steps.map((s) => s.place).filter(Boolean),
        visibleSegments: j.id === journeyId ? step : Math.max(0, reached(steps)),
        emphasis: j.id === journeyId,
        // Whose line it is, outside a story (sceneLabels.ts), the latest first.
        name: journeyId ? undefined : j.title,
        recent: steps[Math.max(0, reached(steps))]?.when ?? 0,
      };
    });
    if (personId && !journeyId) {
      routes.push({
        id: `persona-${personId}`,
        color: "#7c3aed",
        points: personPlaced.map((e) => e.place),
        visibleSegments: Math.max(0, reached(personPlaced)),
        emphasis: true,
      });
    }
    // With a journey or a person chosen, only their route is drawn.
    const only = journeyId ?? (personId ? `persona-${personId}` : null);
    // Capas: without the routes, only an open story's own line stays.
    scene.setRoutes(today ? [] : only ? routes.filter((r) => r.id === only && (showRoutes || r.id === journeyId)) : showRoutes ? routes : []);
  }, [ready, year, journeyId, step, personId, personPlaced, today, showRoutes]);

  // Choosing a journey: fly over it and go to its first step.
  const chooseJourney = (id: string | null) => {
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
    const first = events.find((e) => e.journey === j.id && e.step === 0)!;
    setYear(first.when);
    if (!frameStep(first)) sceneRef.current?.flyTo(j.steps.map((s) => s.place), cardShift());
  };

  // The story card covers about 25rem on the left: half of that, as a
  // share of the screen, keeps the place in the free part. On a phone the
  // card sits at the bottom instead, over half of it: the place goes above.
  const cardShift = () => {
    const width = Math.max(1, container.current?.clientWidth ?? window.innerWidth);
    return width < 640 ? { shiftX: 0, shiftY: 0.2 } : { shiftX: Math.min(0.3, 210 / width) };
  };
  // A step with a view of its own (the creative days) frames it.
  const frameStep = (e: Pick<AtlasEvent, "scene">) => {
    const v = e.scene?.view;
    if (!v) return false;
    sceneRef.current?.frameAt(v.lat, v.lon, v.distance, cardShift().shiftX);
    return true;
  };

  // Travellers and filmed shots frame themselves in playStory. An ordinary
  // stop needs its own flight, including when Back rebuilt the whole scene.
  const frameStop = (j: Journey, i: number) => {
    const e = j.steps[i];
    if (!frameStep(e) && e.place && !e.scene?.shots && !storyStep(j, i).from) sceneRef.current?.flyTo([e.place], { distance: 45, ...cardShift() });
  };

  const goToStep = (i: number) => {
    if (!journey) return;
    const clamped = Math.max(0, Math.min(journey.steps.length - 1, i));
    const e = events.find((x) => x.journey === journey.id && x.step === clamped)!;
    setStep(clamped);
    setYear(e.when);
    // The step card already tells the story; the place's own panel would
    // cover the map on a tablet. It opens when the place is tapped. A step
    // with travelling frames its own way (the story does).
    setPlaceId(null);
    frameStop(journey, clamped);
  };

  useEffect(() => {
    if (ready) sceneRef.current?.setCine(cine);
  }, [ready, cine]);

  useEffect(() => {
    if (ready) sceneRef.current?.setTerritories(territories);
  }, [ready, territories]);

  // Each step of a journey plays as a scene on the map: the people travel
  // there, and what happened there is shown.
  useEffect(() => {
    const scene = sceneRef.current;
    // A step selected under «Preparando» used to lose its opening shots
    // while the first pipelines compiled. Start both clocks on the first
    // picture, with the latest selection, including after browser Back.
    if (!pictured || !scene) return;
    if (!journey) {
      scene.stopStory();
      storyDone.current = Promise.resolve();
      return;
    }
    const played = scene.playStory(storyStep(journey, step), cardShift());
    // The next step's ground and characters, fetched while this one plays.
    if (step + 1 < journey.steps.length) scene.prefetchStory(storyStep(journey, step + 1));
    // A creative day plays the world changing, from its own period to the next one's.
    const here = journey.steps[step];
    if (here.period !== undefined) {
      const next = journey.steps[step + 1]?.period ?? 7;
      storyDone.current = Promise.all([played, scene.playCreation(here.period, next)]).then(() => undefined);
    } else storyDone.current = played;
  }, [pictured, journey, step]);

  // ?depurar: scenes can be frozen at any second from the console, to check
  // them frame by frame (window.mapa.seek(8)), and the view sent anywhere
  // (window.mapa.scene.flyTo(["jerusalen"], { distance: 1 })).
  useEffect(() => {
    // ?medir gives the same hooks without the profiler, whose GPU timestamps
    // cost frames of their own: for measuring frame times as the owner sees them.
    const params = new URLSearchParams(window.location.search);
    if (!ready || !(params.has("depurar") || params.has("medir"))) return;
    Promise.all([import("./life"), import("./sky"), import("./animation"), import("./weather")]).then(([{ storyUniforms }, { setCelestialOverride, setStoryWeather, setDomeClouds }, { clipClock }, { weatherDebug }]) => {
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
        scene: sceneRef.current,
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
    // The journey helpers are remade with the journey and step, which are here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, journey, step]);

  // Following a person: fly over all their places.
  useEffect(() => {
    if (!ready || !personId || !personEvents.length) return;
    sceneRef.current?.flyTo(personPlaced.map((e) => e.place));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- start at the person's first event
    setYear(personEvents[0].when);
  }, [ready, personId, personEvents, personPlaced]);

  // The next or previous event (or journey step). Events that share a year
  // are visited one by one, thanks to the last one shown (`played`).
  const moveEvent = (direction: 1 | -1) => {
    if (journey) {
      const target = step + direction;
      if (target < 0 || target >= journey.steps.length) return false;
      goToStep(target);
      return true;
    }
    const list = (personId ? personEvents : events).filter(isStop);
    const last = list.findIndex((e) => e.id === playedId);
    const onIt = last >= 0 && list[last].when === year;
    let target: AtlasEvent | undefined;
    // An era button or slider picks a year, not an event. Include the
    // first stop of that year before walking through the rest of them.
    if (direction === 1) target = onIt ? list[last + 1] : list.find((e) => e.when >= year);
    else target = onIt ? list[last - 1] : [...list].reverse().find((e) => e.when < year);
    if (!target) return false;
    setPlayedId(target.id);
    setYear(target.when);
    // Before Adán no place panel: the step frames its own view.
    if (isCreation(target.when)) {
      setPlaceId(null);
      frameStep(target);
      return true;
    }
    setPlaceId(target.place);
    sceneRef.current?.flyTo([target.place], { distance: 60 });
    return true;
  };

  // Pressing Play starts where the story starts: the camera comes down to
  // the step's place (Madián for the Exodus) instead of staying on the
  // overview of the whole route. A step that travels frames itself.
  useEffect(() => {
    if (!ready) return;
    const restore = restoreStep.current;
    restoreStep.current = false;
    if (journey && (restore || playing)) frameStop(journey, step);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on Play or restoring the scene
  }, [ready, playing]);

  // Play tells the story at its own pace: the narrator reads each step
  // while its scene plays, and the next step waits for both to end. With the
  // voice off, the step stays up long enough to be read.
  useEffect(() => {
    if (!pictured || !playing) return;
    let cancelled = false;
    const event = journey ? events.find((e) => e.journey === journey.id && e.step === step) : events.find((e) => e.id === playedId);
    const text = event?.text ?? "";
    const play = async () => {
      const preparing = journey && sceneRef.current?.preparingStory();
      if (preparing && (!(await preparing) || cancelled)) return;
      const narrated = new Promise<void>((done) => {
        if (!event || !speech.enabled) return done();
        // The land's sounds step back so the narrator is easy to follow.
        sceneRef.current?.duck(true);
        speech.speak(storyStepToSpeech(event), () => {
          sceneRef.current?.duck(false);
          done();
        });
      });
      await Promise.all([journey ? storyDone.current : Promise.resolve(), narrated, wait(speech.enabled ? MIN_STEP : readingTime(text))]);
      if (!cancelled && sceneRef.current && !moveEvent(1)) setPlaying(false);
    };
    void play();
    return () => {
      cancelled = true;
      speech.cancel();
      sceneRef.current?.duck(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pictured, playing, step, year, journey, personId, playedId]);

  // Jumping to an era: show the places of what happens in the next years.
  const goToEra = (eraYear: number) => {
    setPlaying(false);
    setTodayYear(null);
    setJourneyId(null);
    setPlaceId(null);
    setPlayedId(null);
    setYear(eraYear);
    const soon = (personId ? personEvents : events).filter((e) => e.when >= eraYear && e.when < eraYear + ACTIVE_YEARS);
    // The creative days: the first one's own view, not a place.
    if (soon[0] && isCreation(soon[0].when)) frameStep(soon[0]);
    else if (soon.length) sceneRef.current?.flyTo(soon.map((e) => e.place).filter(Boolean));
  };

  // Today: the map of now over the same land.
  const goToToday = () => {
    setPlaying(false);
    setJourneyId(null);
    setPlaceId(null);
    setTodayYear(today ? null : year);
  };

  // Full screen: the map alone, without the site's menu.
  useEffect(() => {
    const changed = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else root.current?.requestFullscreen?.().catch(() => {});
  };

  // Place search (the top bar's).
  const choosePlace = (id: string) => {
    setPlaceId(id);
    setTool(null);
    sceneRef.current?.flyTo([id], { search: true });
  };

  // «Historias»: choosing one opens it as a story; the panel closes.
  const openStories = (place: { id: string; name: string } | null = null) => {
    setStoriesPlace(place);
    setStoriesOpen(true);
    setTool(null);
    setMenu(null);
  };
  const chooseStory = (id: string) => {
    setStoriesOpen(false);
    setStoriesPlace(null);
    chooseJourney(id);
  };
  // A tap on a journey's name, on its line, opens it (every render: it closes over the state).
  useEffect(() => {
    sceneRef.current?.onRoute(chooseStory);
  });


  const closeCard = useCallback(() => {
    setPicked(null);
    sceneRef.current?.inspect.clear();
  }, []);
  // One card at a time on each side: a place's card closes the toolbar's popover.
  const openTool = (id: string | null) => {
    setTool(id);
    if (id) {
      setPlaceId(null);
      setMenu(null);
    }
  };

  // The context menu: a right click without dragging (a right drag turns
  // the map), or a long press of a finger that doesn't move. Longer than
  // inspect.ts's tap (600 ms), so the finger lifting doesn't also open a card.
  const blocked = walking || (cine && filming) || today;
  const blockedRef = useRef(blocked);
  const yearRef = useRef(year);
  useLayoutEffect(() => {
    blockedRef.current = blocked;
    yearRef.current = year;
  });
  const openMenu = useCallback((clientX: number, clientY: number) => {
    const scene = sceneRef.current;
    const box = root.current?.getBoundingClientRect();
    if (!scene || !box || blockedRef.current) return;
    const point = scene.groundPoint(clientX, clientY);
    // The nearest place standing in this year, within about 25 km.
    let place: string | null = null;
    if (point) {
      let best = 0.25 ** 2;
      const k = Math.cos((point.lat * Math.PI) / 180) ** 2;
      for (const p of places) {
        if (!existsAt(p, yearRef.current)) continue;
        const d = (p.lat - point.lat) ** 2 + (p.lon - point.lon) ** 2 * k;
        if (d < best) {
          best = d;
          place = p.id;
        }
      }
    }
    setTool(null);
    setMenu({ x: clientX - box.left, y: clientY - box.top, cx: clientX, cy: clientY, picked: scene.inspect.peekAt(clientX, clientY), point, place });
  }, []);
  useEffect(() => {
    const el = container.current;
    if (!ready || !el) return;
    let right: { x: number; y: number } | null = null;
    let press: { x: number; y: number; id: number; timer: number } | null = null;
    const cancelPress = () => {
      if (press) clearTimeout(press.timer);
      press = null;
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        right = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
        return;
      }
      // A second finger is a pinch, not a press.
      if (!e.isPrimary || press) return cancelPress();
      const at = { x: e.clientX, y: e.clientY };
      press = { ...at, id: e.pointerId, timer: window.setTimeout(() => {
        press = null;
        openMenu(at.x, at.y);
      }, 650) };
    };
    const move = (e: PointerEvent) => {
      if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) cancelPress();
    };
    const up = (e: PointerEvent) => {
      if (press && e.pointerId === press.id) cancelPress();
      if (e.pointerType === "mouse" && e.button === 2 && right && Math.hypot(e.clientX - right.x, e.clientY - right.y) < 6) openMenu(e.clientX, e.clientY);
      right = null;
    };
    const noMenu = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", cancelPress, true);
    el.addEventListener("contextmenu", noMenu);
    return () => {
      cancelPress();
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", cancelPress, true);
      el.removeEventListener("contextmenu", noMenu);
    };
  }, [ready, openMenu]);
  // A tap on the map that closes a menu or a popover does only that: it
  // doesn't also open a card or start a drag.
  const swallowOnMap = (e: Event) => {
    if (e.type === "pointerdown" && e.target instanceof Node && container.current?.contains(e.target)) e.stopPropagation();
  };
  // The menu goes when the map is touched elsewhere or moves.
  useEffect(() => {
    if (!menu) return;
    const away = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-map-menu]")) return;
      swallowOnMap(e);
      setMenu(null);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("wheel", away, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("wheel", away, true);
    };
  }, [menu]);
  // And the toolbar's popover when something else is touched.
  useEffect(() => {
    if (!tool) return;
    const away = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-map-toolbar]")) return;
      swallowOnMap(e);
      setTool(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [tool]);

  // A place tapped on the map (or found) closes the toolbar's popover and
  // the Inspector's card, and a card closes the place: one card at a time.
  useEffect(() => {
    if (!placeId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the place comes from the scene's own tap
    setTool(null);
    closeCard();
  }, [placeId, closeCard]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the card comes from the scene's own tap
    if (picked) setPlaceId(null);
  }, [picked]);

  // A card that comes up over what it tells of (on a phone it takes half the
  // screen) moves the map, not itself. Its place in the page, not on the
  // screen: it is still sliding in.
  const clearOf = (id: string | null, card: HTMLElement) => {
    const box = root.current?.getBoundingClientRect();
    const column = card.offsetParent?.getBoundingClientRect();
    if (!box || !column) return;
    const left = column.left - box.left + card.offsetLeft;
    const top = column.top - box.top + card.offsetTop;
    sceneRef.current?.keepClear(id, { left, top, right: left + card.offsetWidth, bottom: top + card.offsetHeight });
  };
  const placeCard = useRef<HTMLElement>(null);
  const placeBody = useRef<HTMLDivElement>(null);
  // The three Ararat events even share the same place card. Keep the
  // current row in view without scrolling the page or hiding its title.
  useEffect(() => {
    if (!playedId) return;
    const body = placeBody.current;
    const row = body?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!row || !body) return;
    const offset = row.getBoundingClientRect().top - body.getBoundingClientRect().top;
    if (offset < 0 || offset + row.offsetHeight > body.clientHeight) body.scrollTop += offset;
  }, [playedId, placeId]);
  useEffect(() => {
    if (placeId && placeCard.current) clearOf(placeId, placeCard.current);
  }, [placeId]);

  // ?depurar: the profiler's panel leaves the stage (where every panel
  // would cover it) for its own place under the toolbar.
  useEffect(() => {
    const pre = container.current?.querySelector<HTMLPreElement>(":scope > pre");
    const slot = profilerSlot.current;
    if (!ready || !pre || !slot) return;
    Object.assign(pre.style, { position: "static", right: "", top: "", fontSize: "10px", lineHeight: "1.3" });
    slot.appendChild(pre);
  }, [ready]);

  // Full screen: the timeline slides away after a few quiet seconds and
  // comes back with any touch, move or key.
  useEffect(() => {
    if (!fullscreen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leaving full screen shows the timeline again
      setIdle(false);
      return;
    }
    let timer = 0;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 3500);
    };
    wake();
    const events = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    for (const e of events) window.addEventListener(e, wake, true);
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, wake, true);
    };
  }, [fullscreen]);

  const inStory = !!journey;
  // A story shows only its card; «Más» brings the bar, the toolbar and the timeline back.
  const chromeShown = !inStory || chrome;

  // Host keys. ← → previous/next event or step, space play/pause (on the
  // timeline or the story card, always on screen once the map has loaded);
  // + − 0 zoom, F full screen, C Cine, T territories, Q names, H Historias:
  // the toolbar's popovers and the top bar keep their buttons one tap away,
  // so these act whenever the map is shown. Esc closes one thing at a time,
  // the nearest first: the menu, a popover, Historias, the camera's shots,
  // a card, the place, the story.
  useKeyboard((key) => {
    if (!ready) return false;
    switch (key) {
      case "arrowright":
        moveEvent(1);
        return true;
      case "arrowleft":
        moveEvent(-1);
        return true;
      case " ":
        setPlaying((p) => !p);
        return true;
      case "+":
      case "=":
        sceneRef.current?.zoomBy(0.6);
        return true;
      case "-":
        sceneRef.current?.zoomBy(1.6);
        return true;
      case "0":
        sceneRef.current?.reset();
        return true;
      case "f":
        toggleFullscreen();
        return true;
      case "c":
        setCine((on) => !on);
        return true;
      case "t":
        setTerritories(!territories);
        return true;
      case "q":
        if (today || (cine && filming)) return false;
        setHelper((on) => !on);
        return true;
      case "h":
        if (storiesOpen) setStoriesOpen(false);
        else openStories();
        return true;
      case "escape":
        if (menu) setMenu(null);
        else if (tool) setTool(null);
        else if (storiesOpen) setStoriesOpen(false);
        // Walking: the scene's own key handler takes it back to the map.
        else if (walking) return false;
        else if (filming) sceneRef.current?.releaseCamera();
        else if (picked) closeCard();
        else if (placeId) setPlaceId(null);
        else if (helper) setHelper(false);
        else if (journey) chooseJourney(null);
        else return false;
        return true;
    }
    return false;
  });

  const recent = journey
    ? events.filter((e) => e.journey === journey.id && (e.step ?? 0) <= step)
    : (personId ? personEvents : events).filter((e) => !e.toldBy && e.when <= year && e.when > year - ACTIVE_YEARS);
  const personPlaces = new Set(personPlaced.map((e) => e.place)).size;
  const place = placeId ? placeById.get(placeId) ?? null : null;
  const placeEvents = place ? events.filter((e) => e.place === place.id && !isCreation(e.when)) : [];
  const placeStories = place ? storiesAt(place.id) : [];
  const currentStep = journey ? events.find((e) => e.journey === journey.id && e.step === step) ?? null : null;
  const story = journey ? STORIES.find((s) => s.id === journey.id) ?? null : null;
  const happening = today
    ? "El mundo de hoy: países, ciudades y lugares de interés"
    : recent.length
      ? recent
          .slice(-3)
          .map((e) => {
            if (isCreation(e.when)) return e.title;
            const where = placeById.get(e.place)?.name ?? "";
            if (!where) return e.title;
            // Between two years: said here too, or the big year beside it would pass for its date.
            if (e.span) return `${e.title} (${where}, ${whenText(e)})`;
            return where.startsWith(e.title) || e.title.startsWith(where) ? where : `${e.title} (${where})`;
          })
          .join(" · ")
      : "Mueve la línea del tiempo o abre una historia";

  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lifeOn = life ?? (typeof window !== "undefined" && !reducedMotion());
  const tools: Tool[] = [
    {
      id: "camara",
      label: "Cámara",
      icon: <VideoCameraIcon className="w-5 h-5" />,
      active: cine || walking || fullscreen,
      content: () => (
        <div className="flex flex-col gap-0.5">
          <div className="flex gap-2 mb-1">
            <button onClick={() => sceneRef.current?.zoomBy(0.6)} className="flex-1 min-h-11 flex items-center justify-center gap-1.5 rounded-xl bg-violet-50 font-bold text-violet-700 hover:bg-violet-100" title="Acercar (+)">
              <PlusIcon className="w-5 h-5" /> Acercar
            </button>
            <button onClick={() => sceneRef.current?.zoomBy(1.6)} className="flex-1 min-h-11 flex items-center justify-center gap-1.5 rounded-xl bg-violet-50 font-bold text-violet-700 hover:bg-violet-100" title="Alejar (−)">
              <MinusIcon className="w-5 h-5" /> Alejar
            </button>
          </div>
          <ActionRow label="Ver todo el mapa" shortcut="0" icon={<GlobeEuropeAfricaIcon />} onClick={() => sceneRef.current?.reset()} />
          <ActionRow label={fullscreen ? "Salir de pantalla completa" : "Pantalla completa"} shortcut="F" icon={fullscreen ? <ArrowsPointingInIcon /> : <ArrowsPointingOutIcon />} onClick={toggleFullscreen} active={fullscreen} />
          <ActionRow label="Modo cine: las historias con tomas de película" shortcut="C" icon={<FilmIcon />} onClick={() => setCine((on) => !on)} active={cine} />
          <ActionRow
            label={walking ? "Volver al mapa" : "Caminar por la ciudad"}
            icon={<WalkIcon />}
            onClick={() => {
              setTool(null);
              sceneRef.current?.walk(!walking);
            }}
            active={walking}
          />
          {filming && !cine && <ActionRow label="Tomar la cámara" shortcut="Esc" icon={<VideoCameraIcon />} onClick={() => sceneRef.current?.releaseCamera()} />}
          <p className="text-xs mt-1">Clic derecho o mantén el dedo sobre el mapa para caminar en ese lugar.</p>
        </div>
      ),
    },
    {
      id: "capas",
      label: "Capas",
      icon: <Square3Stack3DIcon className="w-5 h-5" />,
      active: territories || helper,
      content: () => (
        <div className="flex flex-col gap-0.5">
          <ToggleRow label="Territorios" hint="Tribus, reinos, imperios y provincias de la época; tócalos para saber más" shortcut="T" icon={<MapIcon />} on={territories} onChange={setTerritories} />
          <ToggleRow label="Lugares" hint="Los nombres de las ciudades y los sitios" icon={<MapPinIcon />} on={showPlaces} onChange={setShowPlaces} />
          <ToggleRow label="Personas" hint="La gente y los animales de las ciudades, los caminos y los campos" icon={<UsersIcon />} on={showPeople} onChange={setShowPeople} />
          <ToggleRow label="Rutas de los viajes" hint="Las líneas de las historias hasta este año" icon={<BookOpenIcon />} on={showRoutes} onChange={setShowRoutes} />
          <ToggleRow label="¿Qué es esto?" hint="Nombra lo que se ve: edificios, personas, animales y cosas" shortcut="Q" icon={<QuestionMarkCircleIcon />} on={helper} onChange={setHelper} />
          <ToggleRow label="Animación" hint="El agua, las nubes, las plantas y las aves" icon={<SparklesIcon />} on={lifeOn} onChange={setLife} />
        </div>
      ),
    },
    {
      id: "hora",
      label: "Hora y clima",
      icon: hour >= 6 && hour < 18.5 ? <SunIcon className="w-5 h-5" /> : <MoonIcon className="w-5 h-5" />,
      active: timeFlows,
      content: () => (
        <div className="flex flex-col gap-3">
          <p className="font-semibold text-ink flex items-baseline justify-between">
            Hora del día
            <span className="font-display font-bold text-violet-700 tabular-nums">
              {String(Math.floor(hour)).padStart(2, "0")}:{String(Math.floor((hour % 1) * 60)).padStart(2, "0")}
            </span>
          </p>
          <input type="range" min={0} max={24} step={0.25} value={hour} onChange={(e) => setHour(Number(e.target.value))} className="w-full h-8 accent-violet-600" aria-label="Hora del día" />
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["Amanecer", 6.3],
                ["Mediodía", 12],
                ["Tarde", 15],
                ["Atardecer", 17.7],
                ["Noche", 22],
              ] as const
            ).map(([label, h]) => (
              <button key={label} onClick={() => setHour(h)} className="min-h-9 px-3 rounded-full bg-violet-50 font-bold text-violet-700 hover:bg-violet-100">
                {label}
              </button>
            ))}
          </div>
          <ToggleRow label="El tiempo pasa" hint="Un día en unos 3 minutos" on={timeFlows} onChange={setTimeFlows} />
          {/* The month and the weather (roadmap row 50). */}
          <Suspense fallback={null}>
            <ConnectedWeatherControls />
          </Suspense>
        </div>
      ),
    },
    {
      id: "sonido",
      label: "Sonido",
      icon: speech.enabled || musicOn || sfxOn ? <SpeakerWaveIcon className="w-5 h-5" /> : <SpeakerXMarkIcon className="w-5 h-5" />,
      content: () => (
        <div className="flex flex-col gap-0.5">
          <ToggleRow label="Narrador" hint="Lee cada paso de las historias" icon={<SpeakerWaveIcon />} on={speech.enabled} onChange={speech.setEnabled} />
          <ToggleRow label="Música" hint="La música de las historias" icon={<MusicalNoteIcon />} on={musicOn} onChange={setMusicEnabled} />
          <ToggleRow label="Sonidos del lugar" hint="El mar, el viento, las aves, la ciudad (los mismos que los efectos de los juegos)" icon={<SparklesIcon />} on={sfxOn} onChange={setSfxEnabled} />
        </div>
      ),
    },
    {
      id: "ajustes",
      label: "Ajustes",
      icon: <Cog6ToothIcon className="w-5 h-5" />,
      content: () => (
        <div className="flex flex-col gap-4">
          <GraphicsPanel getScene={() => sceneRef.current} />
          <section className="flex flex-col gap-1.5 pt-3 border-t border-violet-100" aria-label="Fuentes del mapa">
            <p className="font-display font-bold text-ink flex items-center gap-1.5">
              <InformationCircleIcon className="w-5 h-5 text-violet-600" /> Sobre este mapa
            </p>
            <p>Relieve: Terrain Tiles (AWS Open Data: SRTM, GMTED2010, ETOPO1). Colores: NASA Blue Marble.</p>
            <p>La altura se exagera de lejos para que se vean los montes; de cerca es casi la real.</p>
            <p>Los ríos, los caminos y las fechas de las ciudades son aproximados.</p>
          </section>
        </div>
      ),
    },
  ];

  // The context menu's choices for what lies under the pointer.
  const menuPlace = menu?.place ? placeById.get(menu.place) : undefined;
  const menuPerson = personOf(menu?.picked ?? null);
  const menuItems: MenuItem[] = menu
    ? [
        {
          label: "¿Qué es esto?",
          icon: <QuestionMarkCircleIcon />,
          // What is under the pointer gets its card; on open ground, everything in view is named.
          onSelect: () => (menu.picked ? sceneRef.current?.inspect.tapAt(menu.cx, menu.cy) : setHelper(true)),
        },
        ...(menu.point ? [{ label: "Caminar aquí", icon: <WalkIcon />, onSelect: () => menu.point && sceneRef.current?.walk(true, menu.point) }] : []),
        ...(menuPlace
          ? [
              storiesAt(menuPlace.id).length
                ? { label: `Historias de ${menuPlace.name}`, icon: <BookOpenIcon />, onSelect: () => openStories({ id: menuPlace.id, name: menuPlace.name }) }
                : { label: `Qué pasó en ${menuPlace.name}`, icon: <MapPinIcon />, onSelect: () => choosePlace(menuPlace.id) },
            ]
          : []),
        ...(menuPerson ? [{ label: "Ver en la genealogía", icon: <span aria-hidden>🌳</span>, href: `/estudio/genealogia?persona=${menuPerson}` }] : []),
      ]
    : [];

  // The timeline's room (map.module.css).
  const dock = chromeShown && !idle ? styles.dock : "[--dock:0.75rem]";
  const topBarShown = chromeShown && !walking;

  return (
    <div
      ref={root}
      data-map-page
      className={`${dock} relative h-dvh w-full overflow-hidden bg-[#dfe9f2] ${cine && filming ? styles.filming : ""}`}
    >
      {/* isolate: the labels' z-indexes stay under the panels */}
      <div ref={container} className={`absolute inset-0 isolate ${styles.stage} ${styles.noCallout}`} />

      {/* Cine: bars top and bottom while the story's shots play; Esc or a touch gives the camera back */}
      <AnimatePresence>
        {cine && filming && (
          <motion.div key="cine" className={`${styles.stage} pointer-events-none absolute inset-0`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
            <div className={styles.vignette} />
            <div className="absolute inset-x-0 top-0 h-[10%] bg-black" />
            <div className="absolute inset-x-0 bottom-0 h-[10%] bg-black flex items-center justify-end px-6">
              <button onClick={() => sceneRef.current?.releaseCamera()} className="pointer-events-auto min-h-11 text-sm font-semibold text-white/50 hover:text-white">
                Salir del cine (Esc)
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {filming && !cine && (
        // On a phone the story's card and its buttons are at the bottom.
        <button
          data-map-cover
          onClick={() => sceneRef.current?.releaseCamera()}
          className={`absolute z-10 left-1/2 -translate-x-1/2 bottom-[calc(var(--dock)+0.5rem)] max-[639px]:bottom-auto ${chromeShown ? "max-[639px]:top-20" : "max-[639px]:top-3"} min-h-11 px-4 rounded-xl ${glass} text-sm font-semibold text-violet-900`}
        >
          Tomar la cámara (Esc)
        </button>
      )}

      {failed && (
        <div className="absolute inset-0 grid place-items-center p-8 text-center">
          <p className="card p-6 text-xl font-semibold text-ink max-w-xl">
            {failed === "webgpu"
              ? "El mapa en 3D necesita un navegador reciente: Safari 26 o más nuevo, o Chrome. El resto del sitio funciona igual en este."
              : failed === "gpu"
                ? "El mapa no pudo preparar los gráficos. Vuelve a cargar la página."
                : "No se pudo cargar el mapa. Revisa la conexión a internet; para usarlo sin internet, guarda todo desde la página de inicio."}
          </p>
        </div>
      )}
      {!pictured && !failed && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#dfe9f2]">
          <p className="font-display font-extrabold text-3xl text-violet-500 animate-pulse">{ready ? "Preparando el mapa…" : "Cargando el mapa…"}</p>
        </div>
      )}

      {/* Left: the slim bar, who is being followed, and an open story's card */}
      <div
        className={`pointer-events-none absolute left-3 top-3 bottom-[var(--dock)] w-[min(25rem,calc(100%-4.5rem))] flex flex-col items-start gap-2 ${
          chromeShown ? "" : "max-[639px]:w-[calc(100%-1.5rem)] max-[639px]:justify-end"
        }`}
      >
        {topBarShown && <MapTopBar onChoosePlace={choosePlace} storiesOpen={storiesOpen} onToggleStories={() => (storiesOpen ? setStoriesOpen(false) : openStories())} />}
        {personId && !inStory && (
          <div data-map-cover className="pointer-events-auto flex items-center gap-2 pl-4 pr-1 py-1 rounded-2xl bg-violet-600/95 text-white font-display font-bold shadow-soft">
            <span>
              Siguiendo a {personName(personId)} · {personPlaces} {personPlaces === 1 ? "lugar" : "lugares"}
            </span>
            <Link href={`/estudio/genealogia?persona=${personId}`} className="underline underline-offset-2 font-semibold">
              genealogía
            </Link>
            <button onClick={() => setPersonId(null)} title="Dejar de seguir" aria-label="Dejar de seguir" className="grid place-items-center w-11 h-11 rounded-full hover:bg-violet-700">
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>
        )}
        <AnimatePresence>
          {story && currentStep && (
            <StoryPlayer
              story={story}
              step={step}
              current={currentStep}
              playing={playing}
              setPlaying={setPlaying}
              goToStep={goToStep}
              onExit={() => chooseJourney(null)}
              cine={cine}
              setCine={setCine}
              chrome={chrome}
              setChrome={setChrome}
              personName={personName}
              showPeople={story.id === CREATION_JOURNEY}
            />
          )}
        </AnimatePresence>
      </div>

      {/* What is this, who is that: the card and the names' legend. Bottom left;
          on the right while a story's card holds the left. Hidden in Hoy and while Cine films. */}
      <Inspector
        sceneRef={sceneRef}
        ready={ready}
        hidden={today || (cine && filming)}
        picked={picked}
        setPicked={setPicked}
        helper={helper}
        setHelper={setHelper}
        onCard={(card) => clearOf(null, card)}
        className={`absolute bottom-[calc(var(--dock)+0.25rem)] w-[min(24rem,calc(100%-4.5rem))] max-h-[calc(100dvh-var(--dock)-5rem)] ${inStory ? "right-3 items-end" : "left-3"}`}
      />

      {/* Walking: how to move, and the way back */}
      {walking && (
        <div className={`absolute left-1/2 -translate-x-1/2 top-3 flex items-center gap-3 pl-4 pr-1 py-1 rounded-2xl ${glass} text-sm text-violet-950`}>
          <span className="hidden md:inline">W A S D o flechas para caminar · arrastra para mirar · Mayús para correr</span>
          <span className="md:hidden">Izquierda: caminar · derecha: mirar</span>
          <button onClick={() => sceneRef.current?.walk(false)} className="min-h-11 px-4 rounded-xl bg-violet-600 text-white font-semibold">
            Volver al mapa
          </button>
        </div>
      )}

      {/* Right: the toolbar, the profiler (?depurar) under it, and a place's card at the bottom */}
      <div className="pointer-events-none absolute right-3 top-3 bottom-[var(--dock)] w-[min(24rem,calc(100%-1.5rem))] min-[1400px]:w-[28rem] flex flex-col items-end gap-2">
        {chromeShown && <MapToolbar tools={tools} open={tool} setOpen={openTool} />}
        <div ref={profilerSlot} className={`pointer-events-none min-h-0 shrink overflow-hidden rounded-lg ${tool ? "invisible" : ""}`} />
        <AnimatePresence>
          {place && (
            <motion.aside
              key={place.id}
              ref={placeCard}
              data-map-cover
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              transition={springPop}
              className="pointer-events-auto mt-auto w-full min-h-0 max-[639px]:max-h-[45dvh] card p-4 flex flex-col gap-2"
            >
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <h2 className="font-display font-extrabold text-2xl text-ink leading-tight">{place.name}</h2>
                  {!place.certain && <p className={`${cardSmall} font-bold text-amber-700`}>Ubicación probable</p>}
                  {place.from != null && (
                    <p className={`${cardSmall} font-semibold text-ink-soft`} title={place.whenSource}>
                      {place.fromApprox ? "Existe desde hacia " : "Existe desde "}
                      {formatYear(place.from)}
                      {place.until != null && ` hasta ${formatYear(place.until)}`}
                    </p>
                  )}
                </div>
                <button onClick={() => setPlaceId(null)} title="Cerrar (Esc)" aria-label="Cerrar" className="grid place-items-center w-11 h-11 -m-2 rounded-full text-violet-500 hover:bg-violet-50">
                  <XMarkIcon className="w-6 h-6" />
                </button>
              </div>
              <div ref={placeBody} className={`${styles.cardBody} min-h-0 overflow-y-auto overscroll-contain flex flex-col gap-2`}>
                <p className="text-ink">{place.about}</p>
                {placeStories.length > 0 && (
                  <button
                    onClick={() => openStories({ id: place.id, name: place.name })}
                    className="self-start min-h-11 flex items-center gap-1.5 px-3.5 rounded-full bg-violet-50 border border-violet-200 font-display font-bold text-sm text-violet-700 hover:bg-violet-100"
                  >
                    <BookOpenIcon className="w-5 h-5" />
                    {placeStories.length === 1 ? "1 historia pasa por aquí" : `${placeStories.length} historias pasan por aquí`}
                  </button>
                )}
                <ol className="flex flex-col gap-2">
                  {placeEvents.map((e) => (
                    <li key={e.id} aria-current={playedId === e.id && e.when === year ? "step" : undefined} className={`${styles.row} rounded-2xl px-3 py-2 aria-[current=step]:ring-2 aria-[current=step]:ring-inset aria-[current=step]:ring-violet-500 ${e.when <= year ? "bg-violet-50" : "bg-white border border-violet-100"}`}>
                      <button onClick={() => { setPlayedId(e.id); setYear(e.when); }} className="text-left w-full">
                        <span className={`block ${cardSmall} font-bold text-violet-600`}>
                          {whenText(e)}
                          {isApprox(e) && <span className="font-semibold text-ink-soft"> · año aproximado</span>}
                        </span>
                        <span className="block font-display font-bold text-lg text-ink">{e.title}</span>
                      </button>
                      <span className="block text-ink">{e.text}</span>
                      {e.people.length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {e.people.map((id) => (
                            <Link
                              key={id}
                              href={`/estudio/genealogia?persona=${id}`}
                              className={personChip}
                              title="Ver en la genealogía"
                            >
                              {personName(id, e.when, e.id)}
                            </Link>
                          ))}
                        </span>
                      )}
                      {/* After the people: their buttons are in reach without scrolling past it. */}
                      {whenNote(e) && <span className={`block mt-1.5 pl-2 border-l-2 border-violet-200 ${cardSmall} text-ink-soft`}>{whenNote(e)}</span>}
                      <span className={`block mt-1 ${cardSmall} text-ink-soft`}>{e.refs.join("; ")}</span>
                    </li>
                  ))}
                </ol>
                <p className={`${cardSmall} text-ink-soft`}>{place.refs.join("; ")}</p>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Timeline: one line; more while it is used */}
      {chromeShown && (
        <Timeline
          year={year}
          today={today}
          inStory={inStory}
          updatingTowns={updatingTowns}
          eras={ERAS}
          happening={happening}
          playing={playing}
          onPlay={() => setPlaying(!playing)}
          onMove={moveEvent}
          onSeek={(y) => {
            setPlaying(false);
            setPlayedId(null);
            setTodayYear(null);
            setYear(y);
            // A place's card goes with its place (one searched for in another time stays).
            if (place && existsAt(place, year) && !existsAt(place, y)) setPlaceId(null);
          }}
          goToEra={goToEra}
          goToToday={goToToday}
          idle={idle}
        />
      )}

      <AnimatePresence>
        {storiesOpen && (
          <StoriesPanel
            onClose={() => setStoriesOpen(false)}
            onChoose={chooseStory}
            current={journeyId}
            place={storiesPlace}
            clearPlace={() => setStoriesPlace(null)}
            narrated={speech.enabled}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>{menu && <ContextMenu key={`${menu.x},${menu.y}`} x={menu.x} y={menu.y} items={menuItems} title={menu.place ? placeById.get(menu.place)?.name : undefined} onClose={() => setMenu(null)} />}</AnimatePresence>
    </div>
  );
}
