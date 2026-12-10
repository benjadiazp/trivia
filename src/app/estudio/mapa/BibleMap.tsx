"use client";

import { setMusicEnabled, unlockSfx, useMusicEnabled } from "../../sfx";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  GlobeEuropeAfricaIcon,
  InformationCircleIcon,
  BackwardIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Cog6ToothIcon,
  FilmIcon,
  ForwardIcon,
  MagnifyingGlassIcon,
  MapIcon,
  MinusIcon,
  MoonIcon,
  MusicalNoteIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SparklesIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
  SunIcon,
  XMarkIcon,
} from "@heroicons/react/24/solid";
import useKeyboard from "../../useKeyboard";
import styles from "./map.module.css";
import peopleData from "@/data/people.json";
import { springPop } from "../../ui/motion";
import { ADAN_YEAR, CREATION_START, TIMELINE, TIMELINE_END, TIMELINE_STEPS, formatYear, knotPos, posToYear, yearToPos } from "../years.mjs";
import { resolvePeople } from "../genealogia/genealogy.mjs";
import type { PersonData } from "../genealogia/genealogy.mjs";
import { events, eventsOf, existsAt, journeys, placeById, places, storyStep } from "./atlas.mjs";
import type { AtlasEvent } from "./atlas.mjs";
import type { MapScene, MarkerState } from "./scene";
import useSpeech from "../../useSpeech";
import { storyStepToSpeech } from "../../spokenText.mjs";
import Inspector from "./Inspector";
import GraphicsPanel from "./GraphicsPanel";
import { ConnectedWeatherControls } from "./WeatherControls";

const people = resolvePeople(peopleData as PersonData[]);
const personName = (id: string) => people.get(id)?.name ?? id;

// The timeline, from the beginning to the end of Hechos, isn't linear (its
// stretches and weights are in years.mjs). Before Adán it has no years: the
// creative days are named periods, and formatYear gives their names.
const END = TIMELINE_END;
const STEPS = TIMELINE_STEPS;
/** Before Adán: the creative days, which have no dates. */
const isCreation = (year: number) => year < ADAN_YEAR;
// The story of the creative days: its steps frame their own views, and its
// place (only to have one) is no place where things happened.
const CREATION_JOURNEY = "creacion";
// Busier places keep their names on screen first.
const importance = new Map<string, number>();
for (const e of events) if (!isCreation(e.when)) importance.set(e.place, (importance.get(e.place) ?? 0) + 1);
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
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
const when = (e: AtlasEvent) => (e.exact || isCreation(e.when) ? formatYear(e.when) : `hacia ${formatYear(e.when)}`);

// Time to read a step's text calmly on a TV, in milliseconds: about 14
// letters a second, never under 3 seconds.
const readingTime = (text: string) => Math.max(3000, 1200 + (text.length / 14) * 1000);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function BibleMap() {
  const container = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MapScene | null>(null);
  const [ready, setReady] = useState(false);
  // The moving water, clouds, flowers and birds. Unset: on, unless the device
  // asks for less motion.
  const [life, setLife] = useState<boolean | null>(null);
  // Why the map can't show: no WebGL, or the terrain didn't load (offline
  // without the saved files).
  const [failed, setFailed] = useState<"webgl" | "load" | null>(null);
  // The last event played, so play goes through events that share a year.
  const played = useRef<string | null>(null);
  const [year, setYear] = useState(-1943);
  const [journeyId, setJourneyId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  // Today ("Hoy"): the year it was pressed at; moving in time leaves it.
  const [todayYear, setTodayYear] = useState<number | null>(null);
  const [info, setInfo] = useState(false);
  // The hour of the day on the map (sky, light, night), and whether it moves on.
  const [hour, setHour] = useState(15);
  const [timeFlows, setTimeFlows] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  // The graphics settings panel (GraphicsPanel.tsx).
  const [graphicsOpen, setGraphicsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // The right-hand controls must stay above the timeline: on a short screen
  // they fold into a second column instead of running under it.
  const toolbar = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [walking, setWalking] = useState(false);
  // "Cine": the stories' shots fill the screen (bars, no panels); `filming`
  // while shots direct the camera.
  const [cine, setCine] = useState(false);
  // "Territorios": the year's territories stronger, with hover and a card on
  // tap (territories.ts). Off by default: the faint borders show anyway.
  const [territories, setTerritories] = useState(false);
  const [filming, setFilming] = useState(false);
  // Leaving today is moving in time.
  const today = todayYear === year && !journeyId;
  const speech = useSpeech("mapa");
  // The stories' music (score.ts) follows the games' music setting.
  const musicOn = useMusicEnabled();
  // The scene of the step on screen; play waits for it before going on.
  const storyDone = useRef<Promise<void>>(Promise.resolve());

  const journey = journeys.find((j) => j.id === journeyId) ?? null;
  const personEvents = useMemo(() => (personId ? eventsOf(personId) : []), [personId]);

  // Build the scene once; dispose it on leaving (the dev server remounts).
  useEffect(() => {
    let disposed = false;
    let scene: MapScene | null = null;
    const el = container.current;
    if (!el) return;
    const probe = document.createElement("canvas");
    if (!probe.getContext("webgl2") && !probe.getContext("webgl")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- no WebGL: show a message instead of the map
      setFailed("webgl");
      return;
    }
    // The sounds of the land can start only after the user touches the page.
    const unlock = () => unlockSfx();
    el.addEventListener("pointerdown", unlock);
    import("./scene")
      .then(({ createMapScene }) => createMapScene(el, places, importance))
      .then((created) => {
        if (disposed) return created.dispose();
        scene = created;
        sceneRef.current = created;
        created.onWalk(setWalking);
        created.onCinema(setFilming);
        created.onPick((id) => setPlaceId(id));
        setReady(true);
      })
      .catch(() => setFailed("load"));
    return () => {
      disposed = true;
      el.removeEventListener("pointerdown", unlock);
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  // ?persona=<id> (from the genealogy): follow that person.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("persona");
    if (id && people.has(id)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address after mounting
      setPersonId(id);
    }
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
    const focus = journey ? new Set(journey.steps.map((s) => s.place)) : personId ? new Set(personEvents.map((e) => e.place)) : null;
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
    scene.setMarkers(states);
    scene.setYear(year);
    scene.setToday(today);
  }, [ready, year, journey, step, placeId, personId, personEvents, today]);

  // Routes: every journey faintly up to this moment; the chosen one (or the
  // person's path) strongly.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const reached = (steps: { when: number }[]) => steps.filter((s) => s.when <= year).length - 1;
    // The creative days aren't a journey over the land: no route.
    const routes = journeys.filter((j) => j.id !== CREATION_JOURNEY).map((j) => {
      const steps = events.filter((e) => e.journey === j.id).sort((a, b) => (a.step ?? 0) - (b.step ?? 0));
      return {
        id: j.id,
        color: j.color,
        points: steps.map((s) => s.place),
        visibleSegments: j.id === journeyId ? step : Math.max(0, reached(steps)),
        emphasis: j.id === journeyId,
      };
    });
    if (personId && !journeyId) {
      routes.push({
        id: `persona-${personId}`,
        color: "#7c3aed",
        points: personEvents.map((e) => e.place),
        visibleSegments: Math.max(0, reached(personEvents)),
        emphasis: true,
      });
    }
    // With a journey or a person chosen, only their route is drawn.
    const only = journeyId ?? (personId ? `persona-${personId}` : null);
    scene.setRoutes(today ? [] : only ? routes.filter((r) => r.id === only) : routes);
  }, [ready, year, journeyId, step, personId, personEvents, today]);

  // Choosing a journey: fly over it and go to its first step.
  const chooseJourney = (id: string | null) => {
    setPlaying(false);
    setJourneyId(id);
    setPersonId(null);
    setPlaceId(null);
    const j = journeys.find((x) => x.id === id);
    if (!j) return;
    setStep(0);
    const first = events.find((e) => e.journey === j.id && e.step === 0)!;
    setYear(first.when);
    if (!frameStep(first)) sceneRef.current?.flyTo(j.steps.map((s) => s.place), { shiftX: cardShift() });
  };

  // The journey card covers about 25rem on the left: half of that, as a
  // share of the screen, keeps the place in the free part.
  const cardShift = () => Math.min(0.3, 210 / Math.max(1, container.current?.clientWidth ?? window.innerWidth));
  // A step with a view of its own (the creative days) frames it.
  const frameStep = (e: AtlasEvent) => {
    const v = e.scene?.view;
    if (!v) return false;
    sceneRef.current?.frameAt(v.lat, v.lon, v.distance, cardShift());
    return true;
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
    if (!frameStep(e) && !storyStep(journey, clamped).from) sceneRef.current?.flyTo([e.place], { distance: 45, shiftX: cardShift() });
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
    if (!ready || !scene) return;
    if (!journey) {
      scene.stopStory();
      storyDone.current = Promise.resolve();
      return;
    }
    const played = scene.playStory(storyStep(journey, step), { shiftX: cardShift() });
    // A creative day plays the world changing, from its own period to the next one's.
    const here = journey.steps[step];
    if (here.period !== undefined) {
      const next = journey.steps[step + 1]?.period ?? 7;
      storyDone.current = Promise.all([played, scene.playCreation(here.period, next)]).then(() => undefined);
    } else storyDone.current = played;
  }, [ready, journey, step]);

  // ?depurar: scenes can be frozen at any second from the console, to check
  // them frame by frame (window.mapa.seek(8)), and the view sent anywhere
  // (window.mapa.scene.flyTo(["jerusalen"], { distance: 1 })).
  useEffect(() => {
    if (!ready || !new URLSearchParams(window.location.search).has("depurar")) return;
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
        // A journey and its steps, as the chips and arrows choose them.
        chooseJourney,
        goToStep,
      };
    });
    // The journey helpers are remade with the journey and step, which are here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, journey, step]);

  // Following a person: fly over all their places.
  useEffect(() => {
    if (!ready || !personId || !personEvents.length) return;
    sceneRef.current?.flyTo(personEvents.map((e) => e.place));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- start at the person's first event
    setYear(personEvents[0].when);
  }, [ready, personId, personEvents]);

  // The next or previous event (or journey step). Events that share a year
  // are visited one by one, thanks to the last one shown (`played`).
  const moveEvent = (direction: 1 | -1) => {
    if (journey) {
      const target = step + direction;
      if (target < 0 || target >= journey.steps.length) return false;
      goToStep(target);
      return true;
    }
    const list = personId ? personEvents : events;
    const last = list.findIndex((e) => e.id === played.current);
    const onIt = last >= 0 && list[last].when === year;
    let target: AtlasEvent | undefined;
    if (direction === 1) target = onIt ? list[last + 1] : list.find((e) => e.when > year);
    else target = onIt ? list[last - 1] : [...list].reverse().find((e) => e.when < year);
    if (!target) return false;
    played.current = target.id;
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
    if (!playing || !journey) return;
    const e = events.find((x) => x.journey === journey.id && x.step === step);
    if (e && !frameStep(e) && !storyStep(journey, step).from) sceneRef.current?.flyTo([e.place], { distance: 45, shiftX: cardShift() });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when Play is pressed
  }, [playing]);

  // Play tells the story at its own pace: the narrator reads each step
  // while its scene plays, and the next step waits for both to end. With the
  // voice off, the step stays up long enough to be read.
  useEffect(() => {
    if (!playing) return;
    let cancelled = false;
    const event = journey ? events.find((e) => e.journey === journey.id && e.step === step) : events.find((e) => e.id === played.current);
    const text = event?.text ?? "";
    const narrated = new Promise<void>((done) => {
      if (!event || !speech.enabled) return done();
      // The land's sounds step back so the narrator is easy to follow.
      sceneRef.current?.duck(true);
      speech.speak(storyStepToSpeech(event), () => {
        sceneRef.current?.duck(false);
        done();
      });
    });
    Promise.all([journey ? storyDone.current : Promise.resolve(), narrated, wait(speech.enabled ? 1200 : readingTime(text))]).then(() => {
      if (!cancelled && !moveEvent(1)) setPlaying(false);
    });
    return () => {
      cancelled = true;
      speech.cancel();
      sceneRef.current?.duck(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, step, year, journey, personId]);

  // Jumping to an era: show the places of what happens in the next years.
  const goToEra = (eraYear: number) => {
    setPlaying(false);
    setTodayYear(null);
    setJourneyId(null);
    setPlaceId(null);
    played.current = null;
    setYear(eraYear);
    const soon = (personId ? personEvents : events).filter((e) => e.when >= eraYear && e.when < eraYear + ACTIVE_YEARS);
    // The creative days: the first one's own view, not a place.
    if (soon[0] && isCreation(soon[0].when)) frameStep(soon[0]);
    else if (soon.length) sceneRef.current?.flyTo(soon.map((e) => e.place));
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

  // Place search.
  const [query, setQuery] = useState("");
  const matches = query.trim() ? places.filter((p) => fold(p.name).includes(fold(query.trim()))).slice(0, 8) : [];
  const choosePlace = (id: string) => {
    setQuery("");
    setPlaceId(id);
    sceneRef.current?.flyTo([id], { distance: 45 });
  };

  // Host keys: ← → previous/next event or step, space play/pause, + − zoom,
  // 0 the whole map, Esc closes the place panel. All of these controls are
  // always on screen once the map has loaded.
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
        setTerritories((on) => !on);
        return true;
      case "escape":
        if (graphicsOpen) {
          setGraphicsOpen(false);
          return true;
        }
        // The story's camera first (its button is on screen while it films).
        if (filming) {
          sceneRef.current?.releaseCamera();
          return true;
        }
        if (!placeId) return false;
        setPlaceId(null);
        return true;
    }
    return false;
  });

  const recent = journey
    ? events.filter((e) => e.journey === journey.id && (e.step ?? 0) <= step)
    : (personId ? personEvents : events).filter((e) => e.when <= year && e.when > year - ACTIVE_YEARS);
  const personPlaces = new Set(personEvents.map((e) => e.place)).size;
  const place = placeId ? placeById.get(placeId) ?? null : null;
  const placeEvents = place ? events.filter((e) => e.place === place.id && !isCreation(e.when)) : [];
  const currentStep = journey ? events.find((e) => e.journey === journey.id && e.step === step) ?? null : null;

  const journeyChip = (j: (typeof journeys)[number]) => {
    const on = j.id === journeyId;
    return (
      <button
        key={j.id}
        onClick={() => chooseJourney(on ? null : j.id)}
        aria-pressed={on}
        className={`shrink-0 flex items-center gap-1.5 whitespace-nowrap pl-2 pr-3 py-1 rounded-full font-display font-bold text-sm transition-colors ${
          on ? "text-white shadow-soft" : "text-ink hover:bg-white/80"
        }`}
        style={{ backgroundColor: on ? j.color : undefined }}
      >
        <span className="w-2.5 h-2.5 rounded-full ring-2 ring-white/80" style={{ backgroundColor: on ? "white" : j.color }} />
        {j.title}
      </button>
    );
  };
  const [toolRows, setToolRows] = useState(0);
  useEffect(() => {
    const bar = toolbar.current;
    const bottom = dock.current;
    if (!bar || !bottom) return;
    const fit = () => {
      const buttons = bar.querySelectorAll("button").length + 1; // and the separator
      const room = bottom.getBoundingClientRect().top + 12 - bar.getBoundingClientRect().top - 8;
      const per = 44; // a 40 px button and its gap
      const rows = Math.floor(room / per);
      setToolRows(rows >= buttons || rows < 2 ? 0 : rows);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(bottom);
    watch.observe(document.documentElement);
    window.addEventListener("resize", fit);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [fullscreen]);
  const tool = "grid place-items-center w-10 h-10 rounded-xl text-violet-700 hover:bg-violet-100 transition-colors";
  const glass = "bg-white/75 backdrop-blur-md border border-white/70 shadow-soft";

  return (
    <div ref={root} className={`relative h-dvh w-full overflow-hidden bg-[#dfe9f2] ${cine && filming ? styles.filming : ""}`}>
      {/* isolate: the labels' z-indexes stay under the panels */}
      <div ref={container} className={`absolute inset-0 isolate ${styles.stage}`} />

      {/* Cine: bars top and bottom while the story's shots play; Esc or a touch gives the camera back */}
      <AnimatePresence>
        {cine && filming && (
          <motion.div key="cine" className={`${styles.stage} pointer-events-none absolute inset-0`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
            <div className={styles.vignette} />
            <div className="absolute inset-x-0 top-0 h-[10%] bg-black" />
            <div className="absolute inset-x-0 bottom-0 h-[10%] bg-black flex items-center justify-end px-6">
              <button onClick={() => sceneRef.current?.releaseCamera()} className="pointer-events-auto text-sm font-semibold text-white/50 hover:text-white">
                Salir del cine (Esc)
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {filming && !cine && (
        <button
          onClick={() => sceneRef.current?.releaseCamera()}
          className={`absolute left-1/2 -translate-x-1/2 bottom-44 md:bottom-40 px-3 py-1 rounded-xl ${glass} text-sm font-semibold text-violet-900`}
        >
          Tomar la cámara (Esc)
        </button>
      )}

      {failed && (
        <div className="absolute inset-0 grid place-items-center p-8 text-center">
          <p className="card p-6 text-xl font-semibold text-ink max-w-xl">
            {failed === "webgl"
              ? "Este dispositivo no puede mostrar el mapa en 3D. Prueba con otro navegador o con la computadora."
              : "No se pudo cargar el mapa. Revisa la conexión a internet; para usarlo sin internet, guarda todo desde la página de inicio."}
          </p>
        </div>
      )}
      {!ready && !failed && (
        <div className="absolute inset-0 grid place-items-center">
          <p className="font-display font-extrabold text-3xl text-violet-500 animate-pulse">Cargando el mapa…</p>
        </div>
      )}

      {/* Top left: title, search, journeys, and what is being followed */}
      <div className={`pointer-events-none absolute left-0 top-0 right-16 p-3 md:p-4 flex flex-col gap-2 ${fullscreen ? "" : "pt-16 md:pt-16"}`}>
        <div className={`pointer-events-auto self-start max-w-full flex flex-col gap-1.5 rounded-2xl px-3 py-2 ${glass}`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="title text-2xl md:text-3xl leading-none">Mapa bíblico</h1>
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-violet-400" aria-hidden />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && matches[0]) choosePlace(matches[0].id);
                  if (e.key === "Escape") setQuery("");
                }}
                placeholder="Buscar lugar"
                aria-label="Buscar lugar"
                className="w-40 md:w-52 pl-8 pr-3 py-1.5 rounded-full bg-white border border-violet-100 font-semibold text-sm text-ink outline-none focus:border-violet-300 focus:ring-2 focus:ring-violet-200"
              />
              {matches.length > 0 && (
                <ul className="absolute left-0 top-full mt-1 w-64 card p-1 z-10">
                  {matches.map((p) => (
                    <li key={p.id}>
                      <button
                        onClick={() => choosePlace(p.id)}
                        className="w-full text-left px-3 py-1.5 rounded-xl font-semibold text-ink hover:bg-violet-50"
                      >
                        {p.name}
                        {!p.certain && <span className="ml-1 text-xs text-amber-700">(probable)</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Link
              href="/estudio/genealogia"
              className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 font-display font-bold text-sm text-emerald-800 hover:bg-emerald-100"
            >
              🌳 Genealogía
            </Link>
          </div>
          {/* Journeys: one row that scrolls sideways when it doesn't fit */}
          <div className="max-w-full flex items-center gap-1 overflow-x-auto [scrollbar-width:none] -mx-1 px-1">
            <span className="shrink-0 mr-1 text-xs font-bold uppercase tracking-wider text-ink-soft">Viajes</span>
            {journeys.map(journeyChip)}
          </div>
        </div>
        {personId && (
          <div className="pointer-events-auto self-start flex items-center gap-2 px-4 py-2 rounded-2xl bg-violet-600/95 text-white font-display font-bold shadow-soft">
            Siguiendo a {personName(personId)} · {personPlaces} {personPlaces === 1 ? "lugar" : "lugares"}
            <Link href={`/estudio/genealogia?persona=${personId}`} className="underline underline-offset-2 font-semibold">
              ver en la genealogía
            </Link>
            <button onClick={() => setPersonId(null)} title="Dejar de seguir" className="p-1 rounded-full hover:bg-violet-700">
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>
        )}
        {/* Journey steps */}
        <AnimatePresence>
          {journey && currentStep && (
            <motion.div
              key={journey.id}
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -30 }}
              transition={springPop}
              className="pointer-events-auto self-start w-[min(24rem,100%)] card p-4 flex flex-col gap-2 border-l-8"
              style={{ borderLeftColor: journey.color }}
            >
              <p className="font-display font-bold text-sm" style={{ color: journey.color }}>
                {journey.title} · paso {step + 1} de {journey.steps.length}
              </p>
              <h2 className="font-display font-extrabold text-2xl text-ink leading-tight">{currentStep.title}</h2>
              <p className="text-ink-soft font-semibold">
                {/* The creative days happen over the whole earth, at no place in particular. */}
                {isCreation(currentStep.when) ? when(currentStep) : `${placeById.get(currentStep.place)?.name} · ${when(currentStep)}`}
              </p>
              <p className="text-lg text-ink">{currentStep.text}</p>
              {isCreation(currentStep.when) && currentStep.note && <p className="text-sm text-ink-soft italic">{currentStep.note}</p>}
              {journey.id === CREATION_JOURNEY && currentStep.people.length > 0 && (
                <span className="flex flex-wrap gap-1">
                  {currentStep.people.map((id) => (
                    <Link
                      key={id}
                      href={`/estudio/genealogia?persona=${id}`}
                      className="px-2 py-0.5 rounded-full bg-white border border-violet-200 text-sm font-bold text-violet-700 hover:bg-violet-100"
                    >
                      {personName(id)}
                    </Link>
                  ))}
                </span>
              )}
              <p className="text-sm text-ink-soft">{currentStep.refs.join("; ")}</p>
              <div className="flex items-center gap-2 mt-1">
                <button
                  onClick={() => goToStep(step - 1)}
                  disabled={step === 0}
                  className="p-2 rounded-xl bg-violet-50 text-violet-600 disabled:opacity-30"
                  title="Paso anterior"
                >
                  <ChevronLeftIcon className="w-6 h-6" />
                </button>
                <button
                  onClick={() => goToStep(step + 1)}
                  disabled={step === journey.steps.length - 1}
                  className="flex-1 flex items-center justify-center gap-1 px-4 py-2 rounded-xl bg-violet-500 text-white font-display font-bold disabled:opacity-30"
                >
                  Siguiente paso
                  <ChevronRightIcon className="w-5 h-5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* What is this, who is that: the card and the "¿Qué es esto?" helper.
          Hidden in Hoy and while the cinematic mode films. */}
      <Inspector sceneRef={sceneRef} ready={ready} hidden={today || (cine && filming)} />

      {/* Walking: how to move, and the way back */}
      {walking && (
        <div className={`absolute left-1/2 -translate-x-1/2 top-3 md:top-4 flex items-center gap-3 px-4 py-2 rounded-2xl ${glass} text-sm text-violet-950`}>
          <span className="hidden md:inline">W A S D o flechas para caminar · arrastra para mirar · Mayús para correr</span>
          <span className="md:hidden">Izquierda: caminar · derecha: mirar</span>
          <button onClick={() => sceneRef.current?.walk(false)} className="px-3 py-1 rounded-xl bg-violet-600 text-white font-semibold">
            Volver al mapa
          </button>
        </div>
      )}

      {/* Right edge: the map's own controls, as in a map app */}
      <div
        ref={toolbar}
        style={toolRows ? { gridTemplateRows: `repeat(${toolRows}, auto)` } : undefined}
        className={`absolute right-3 md:right-4 gap-1 p-1 rounded-2xl ${toolRows ? "grid grid-flow-col" : "flex flex-col"} ${glass} ${fullscreen ? "top-3 md:top-4" : "top-16"}`}
      >
        <button onClick={() => sceneRef.current?.zoomBy(0.6)} className={tool} title="Acercar (+)">
          <PlusIcon className="w-5 h-5" />
        </button>
        <button onClick={() => sceneRef.current?.zoomBy(1.6)} className={tool} title="Alejar (−)">
          <MinusIcon className="w-5 h-5" />
        </button>
        <button onClick={() => sceneRef.current?.reset()} className={tool} title="Ver todo el mapa (0)">
          <GlobeEuropeAfricaIcon className="w-5 h-5" />
        </button>
        <button onClick={toggleFullscreen} className={tool} title={fullscreen ? "Salir de pantalla completa (F)" : "Pantalla completa (F)"}>
          {fullscreen ? <ArrowsPointingInIcon className="w-5 h-5" /> : <ArrowsPointingOutIcon className="w-5 h-5" />}
        </button>
        <button
          onClick={() => setCine((on) => !on)}
          className={`${tool} ${cine ? "bg-violet-600 text-white" : ""}`}
          title={cine ? "Salir del modo cine (C)" : "Modo cine: las historias a pantalla completa, con tomas de película (C)"}
          aria-pressed={cine}
        >
          <FilmIcon className="w-5 h-5" />
        </button>
        <button
          onClick={() => sceneRef.current?.walk(!walking)}
          className={`${tool} ${walking ? "bg-violet-600 text-white" : ""}`}
          title={walking ? "Volver al mapa (Esc)" : "Caminar por la ciudad"}
          aria-pressed={walking}
        >
          <WalkIcon className="w-5 h-5" />
        </button>
        <button
          onClick={() => setTerritories((on) => !on)}
          className={`${tool} ${territories ? "bg-violet-600 text-white" : ""}`}
          title={territories ? "Quitar el resalte de los territorios (T)" : "Territorios de la época: tribus, reinos, imperios y provincias; tócalos para saber más (T)"}
          aria-pressed={territories}
        >
          <MapIcon className="w-5 h-5" />
        </button>
        <span className="mx-2 my-0.5 h-px bg-violet-100" />
        <button
          onClick={() => setLife((on) => !(on ?? !window.matchMedia("(prefers-reduced-motion: reduce)").matches))}
          className={`${tool} ${life === false ? "text-violet-300" : ""}`}
          title={life === false ? "Animar el mapa (agua, nubes, aves)" : "Detener la animación del mapa"}
          aria-pressed={life !== false}
        >
          <SparklesIcon className="w-5 h-5" />
        </button>
        <button
          onClick={() => speech.setEnabled(!speech.enabled)}
          className={`${tool} ${speech.enabled ? "" : "text-violet-300"}`}
          title={speech.enabled ? "Silenciar al narrador" : "Activar al narrador"}
          aria-pressed={speech.enabled}
        >
          {speech.enabled ? <SpeakerWaveIcon className="w-5 h-5" /> : <SpeakerXMarkIcon className="w-5 h-5" />}
        </button>
        <button
          onClick={() => setMusicEnabled(!musicOn)}
          className={`${tool} ${musicOn ? "" : "text-violet-300"}`}
          title={musicOn ? "Quitar la música" : "Poner música"}
          aria-pressed={musicOn}
        >
          <MusicalNoteIcon className="w-5 h-5" />
        </button>
        <button
          onClick={() => {
            setTimeOpen((v) => !v);
            setInfo(false);
            setGraphicsOpen(false);
          }}
          className={tool}
          title="Hora del día"
          aria-pressed={timeOpen}
        >
          {hour >= 6 && hour < 18.5 ? <SunIcon className="w-5 h-5" /> : <MoonIcon className="w-5 h-5" />}
        </button>
        <button
          onClick={() => {
            setInfo((v) => !v);
            setTimeOpen(false);
            setGraphicsOpen(false);
          }}
          className={tool}
          title="Fuentes del mapa"
          aria-pressed={info}
        >
          <InformationCircleIcon className="w-5 h-5" />
        </button>
        <button
          onClick={() => {
            setGraphicsOpen((v) => !v);
            setTimeOpen(false);
            setInfo(false);
          }}
          className={tool}
          title="Gráficos"
          aria-pressed={graphicsOpen}
        >
          <Cog6ToothIcon className="w-5 h-5" />
        </button>
      </div>
      <AnimatePresence>
        {timeOpen && (
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={springPop}
            className={`absolute right-16 md:right-[4.5rem] w-[min(20rem,calc(100%-5rem))] card p-4 text-sm text-ink-soft flex flex-col gap-3 ${fullscreen ? "top-3 md:top-4" : "top-16"}`}
          >
            <p className="font-display font-bold text-ink flex items-baseline justify-between">
              Hora del día
              <span className="text-violet-700 tabular-nums">
                {String(Math.floor(hour)).padStart(2, "0")}:{String(Math.floor((hour % 1) * 60)).padStart(2, "0")}
              </span>
            </p>
            <input
              type="range"
              min={0}
              max={24}
              step={0.25}
              value={hour}
              onChange={(e) => setHour(Number(e.target.value))}
              className="w-full accent-violet-600"
              aria-label="Hora del día"
            />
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
                <button key={label} onClick={() => setHour(h)} className="px-2.5 py-1 rounded-full bg-violet-50 font-bold text-violet-700 hover:bg-violet-100">
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 font-semibold text-ink">
              <input type="checkbox" checked={timeFlows} onChange={(e) => setTimeFlows(e.target.checked)} className="accent-violet-600 w-4 h-4" />
              El tiempo pasa (un día en unos 3 minutos)
            </label>
            <ConnectedWeatherControls />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>{graphicsOpen && <GraphicsPanel getScene={() => sceneRef.current} className={fullscreen ? "top-3 md:top-4" : "top-16"} />}</AnimatePresence>
      <AnimatePresence>
        {info && (
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={springPop}
            className={`absolute right-16 md:right-[4.5rem] w-[min(22rem,calc(100%-5rem))] card p-4 text-sm text-ink-soft flex flex-col gap-2 ${fullscreen ? "top-3 md:top-4" : "top-16"}`}
          >
            <p className="font-display font-bold text-ink">Sobre este mapa</p>
            <p>Relieve: Terrain Tiles (AWS Open Data: SRTM, GMTED2010, ETOPO1). Colores: NASA Blue Marble.</p>
            <p>La altura se exagera de lejos para que se vean los montes; de cerca es casi la real.</p>
            <p>Los ríos, los caminos y las fechas de las ciudades son aproximados.</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Selected place */}
      <AnimatePresence>
        {place && (
          <motion.aside
            key={place.id}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            transition={springPop}
            className="absolute right-16 md:right-[4.5rem] bottom-48 md:bottom-44 w-[min(24rem,calc(100%-5rem))] max-h-[45dvh] overflow-y-auto card p-4 flex flex-col gap-2"
          >
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <h2 className="font-display font-extrabold text-2xl text-ink leading-tight">{place.name}</h2>
                {!place.certain && <p className="text-sm font-bold text-amber-700">Ubicación probable</p>}
                {place.from != null && (
                  <p className="text-sm font-semibold text-ink-soft" title={place.whenSource}>
                    {place.fromApprox ? "Existe desde hacia " : "Existe desde "}
                    {formatYear(place.from)}
                    {place.until != null && ` hasta ${formatYear(place.until)}`}
                  </p>
                )}
              </div>
              <button onClick={() => setPlaceId(null)} title="Cerrar" className="p-1.5 rounded-full text-violet-500 hover:bg-violet-50">
                <XMarkIcon className="w-6 h-6" />
              </button>
            </div>
            <p className="text-ink">{place.about}</p>
            <ol className="flex flex-col gap-2">
              {placeEvents.map((e) => (
                <li key={e.id} className={`rounded-2xl px-3 py-2 ${e.when <= year ? "bg-violet-50" : "bg-white border border-violet-100"}`}>
                  <button onClick={() => setYear(e.when)} className="text-left w-full">
                    <span className="block text-sm font-bold text-violet-600">{when(e)}</span>
                    <span className="block font-display font-bold text-lg text-ink">{e.title}</span>
                  </button>
                  <span className="block text-ink-soft">{e.text}</span>
                  {e.people.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {e.people.map((id) => (
                        <Link
                          key={id}
                          href={`/estudio/genealogia?persona=${id}`}
                          className="px-2 py-0.5 rounded-full bg-white border border-violet-200 text-sm font-bold text-violet-700 hover:bg-violet-100"
                        >
                          {personName(id)}
                        </Link>
                      ))}
                    </span>
                  )}
                  <span className="block mt-1 text-xs text-ink-soft">{e.refs.join("; ")}</span>
                </li>
              ))}
            </ol>
            <p className="text-xs text-ink-soft">{place.refs.join("; ")}</p>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Timeline */}
      <div ref={dock} className="absolute inset-x-0 bottom-0 p-3 md:p-4">
        <div className={`rounded-3xl px-3 py-2.5 md:px-5 md:py-3 flex flex-col gap-1.5 ${glass}`}>
          <div className="flex items-center gap-2 md:gap-3">
            <button
              onClick={() => moveEvent(-1)}
              className="grid place-items-center w-9 h-9 shrink-0 rounded-full text-violet-600 hover:bg-violet-100"
              title={journey ? "Paso anterior (←)" : "Suceso anterior (←)"}
            >
              <BackwardIcon className="w-5 h-5" />
            </button>
            <button
              onClick={() => setPlaying(!playing)}
              className="grid place-items-center w-11 h-11 shrink-0 rounded-full bg-violet-500 text-white shadow-[0_3px_0_#6d28d9] hover:bg-violet-600 active:translate-y-px"
              title={playing ? "Pausar (espacio)" : "Reproducir (espacio)"}
            >
              {playing ? <PauseIcon className="w-6 h-6" /> : <PlayIcon className="w-6 h-6 translate-x-px" />}
            </button>
            <button
              onClick={() => moveEvent(1)}
              className="grid place-items-center w-9 h-9 shrink-0 rounded-full text-violet-600 hover:bg-violet-100"
              title={journey ? "Paso siguiente (→)" : "Suceso siguiente (→)"}
            >
              <ForwardIcon className="w-5 h-5" />
            </button>
            <p className="ml-1 font-display font-extrabold text-2xl md:text-3xl text-violet-700 tabular-nums whitespace-nowrap">
              {today ? "Hoy" : formatYear(year)}
            </p>
            <div className="flex-1 min-w-0 truncate text-ink-soft font-semibold">
              {today
                ? "El mundo de hoy: países, ciudades y lugares de interés"
                : recent.length
                  ? recent
                      .slice(-3)
                      .map((e) => {
                        if (isCreation(e.when)) return e.title;
                        const where = placeById.get(e.place)?.name ?? "";
                        return where.startsWith(e.title) || e.title.startsWith(where) ? where : `${e.title} (${where})`;
                      })
                      .join(" · ")
                  : "Mueve la línea del tiempo o elige un viaje"}
            </div>
          </div>
          {/* Eras: chips on narrow screens; on wide ones, names over the track where each era starts */}
          <div className="md:hidden flex gap-1 overflow-x-auto [scrollbar-width:none] -mx-1 px-1">
            {ERAS.map((era, i) => {
              const next = ERAS[i + 1]?.year ?? END + 1;
              const current = !journey && !today && year >= era.year && year < next;
              return (
                <button
                  key={era.label}
                  onClick={() => goToEra(era.year)}
                  className={`shrink-0 px-3 py-1 rounded-full text-sm font-bold ${current ? "bg-violet-500 text-white" : "text-violet-600 bg-violet-50"}`}
                >
                  {era.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-end gap-3">
            <div className="flex-1 min-w-0">
              <div className="hidden md:block relative h-5">
                {ERAS.map((era, i) => {
                  const next = ERAS[i + 1]?.year ?? END + 1;
                  const current = !journey && !today && year >= era.year && year < next;
                  return (
                    <button
                      key={era.label}
                      onClick={() => goToEra(era.year)}
                      className={`absolute bottom-0 -translate-x-1/2 px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                        current ? "bg-violet-500 text-white" : "text-violet-600 hover:bg-violet-100"
                      }`}
                      style={{ left: `${Math.max(3, (yearToPos(era.year) / STEPS) * 100)}%` }}
                    >
                      {era.label}
                    </button>
                  );
                })}
              </div>
              <div className={`relative transition-opacity ${today ? "opacity-40" : ""}`}>
                <input
                  type="range"
                  min={0}
                  max={STEPS}
                  value={yearToPos(year)}
                  onChange={(e) => {
                    setPlaying(false);
                    played.current = null;
                    setTodayYear(null);
                    // There is no year 0: 1 a.E.C. is followed by 1 E.C.
                    const value = posToYear(Number(e.target.value));
                    setYear(value === 0 ? (year < 0 ? 1 : -1) : value);
                  }}
                  aria-label="Año"
                  className="w-full accent-violet-500"
                />
                {/* A tick for every event */}
                <div className="pointer-events-none absolute inset-x-0 -bottom-1 h-2">
                  {events.map((e) => (
                    <span
                      key={e.id}
                      className="absolute top-0 w-0.5 h-2 rounded bg-violet-300"
                      style={{ left: `${(yearToPos(e.when) / STEPS) * 100}%` }}
                    />
                  ))}
                </div>
              </div>
              {/* The scale isn't linear: mark where each stretch starts */}
              <div className="relative h-3.5 mt-0.5 text-[10px] font-semibold text-ink-soft/70">
                {TIMELINE.slice(0, -1).map((k, i) => (
                  <span
                    key={k.from}
                    className={`absolute whitespace-nowrap ${i === 0 ? "" : "-translate-x-1/2"}`}
                    style={{ left: `${(knotPos(i) / STEPS) * 100}%` }}
                  >
                    {/* Before Adán: the name of the era, never a year. */}
                    {i === 0 ? "Creación" : formatYear(k.from)}
                  </span>
                ))}
              </div>
            </div>
            {/* Today: the countries and cities of now, over the same land */}
            <button
              onClick={goToToday}
              aria-pressed={today}
              className={`shrink-0 mb-3 px-3 py-1.5 rounded-full font-display font-bold text-sm border-2 transition-colors ${
                today ? "bg-slate-700 border-slate-700 text-white" : "border-slate-300 text-slate-700 hover:bg-white"
              }`}
              title="Ver los países y ciudades de hoy"
            >
              Hoy
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A person walking, for the walk button. */
function WalkIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="13" cy="4" r="1.8" />
      <path d="M10 21l2-6 3 3v3M12 15l-1-5 4 1 3 3M11 10l-3 2-1 4" />
    </svg>
  );
}
