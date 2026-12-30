"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpenIcon, MapPinIcon, QuestionMarkCircleIcon, XMarkIcon } from "@heroicons/react/24/solid";
import useKeyboard from "../../useKeyboard";
import { placeById } from "./atlas.mjs";
import { CREATION_JOURNEY } from "./atlasLayers";
import type { Picked } from "./inspect";
import { ERAS } from "./mapNavigation";
import { personNameOf } from "./people";
import { storiesAt } from "./stories";
import { usePeople } from "./usePeople";
import { useMapScene, useMapViewport } from "./useMapScene";
import { useMapDebug, useMapTimeline } from "./useMapTimeline";
import { useMapLayers } from "./useMapLayers";
import { useMapMenus } from "./useMapMenus";
import { useMapPlayback } from "./useMapPlayback";
import Inspector, { personOf } from "./Inspector";
import MapTopBar from "./MapTopBar";
import MapTools from "./MapTools";
import PlaceCard from "./PlaceCard";
import Timeline from "./Timeline";
import StoryPlayer from "./StoryPlayer";
import StoriesPanel from "./StoriesPanel";
import ContextMenu, { type MenuItem } from "./ContextMenu";
import { WalkIcon, glass } from "./mapUi";
import styles from "./map.module.css";

// Before the people arrive (people.ts), a name reads as its id for a moment.
const personName = (id: string, year?: number, eventId?: string) => personNameOf(id, year, eventId) ?? id;

export default function BibleMap() {
  // Only one card is active. Closing a previous Inspector highlight must
  // leave a newer place selection intact, and vice versa.
  const [selection, setSelection] = useState<string | Picked | null>(null);
  const placeId = typeof selection === "string" ? selection : null;
  const picked = typeof selection === "string" ? null : selection;
  const setPlaceId = useCallback((id: string | null) => {
    setSelection((old) => id ?? (typeof old === "string" ? null : old));
  }, []);
  const setPicked = useCallback((item: Picked | null) => {
    setSelection((old) => item ?? (typeof old === "string" ? old : null));
  }, []);
  const host = useMapScene(setPlaceId);
  const { container, sceneRef, ready, pictured, failed, updatingTowns, walking, filming, profilerSlot } = host;
  const viewport = useMapViewport(host);
  const { root, idle, clearOf, toggleFullscreen } = viewport;
  const timeline = useMapTimeline(host, placeId, setPlaceId);
  const {
    year, today, seek, goToEra, goToToday, happening,
    journey, journeyId, chooseJourney, step, goToStep, currentStep, story,
    chrome, setChrome, playing, setPlaying, moveEvent, playedId, selectEvent, place,
    personId, setPersonId, personPlaces,
  } = timeline;
  const layers = useMapLayers(host, timeline, placeId);
  const { cine, setCine, territories, setTerritories, helper, setHelper } = layers;
  const speech = useMapPlayback(host, timeline);
  useMapDebug(host, timeline);
  // The names in the panels show once the people arrive.
  usePeople();

  // «Historias», and the place it was opened for («Historias de este lugar»).
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [storiesPlace, setStoriesPlace] = useState<{ id: string; name: string } | null>(null);
  const blocked = walking || (cine && filming) || today;
  const { tool, setTool, menu, setMenu } = useMapMenus(host, root, year, blocked);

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
  const chooseStory = useCallback((id: string) => {
    setStoriesOpen(false);
    setStoriesPlace(null);
    chooseJourney(id);
  }, [chooseJourney]);

  // A tap on a journey's route opens the story.
  useEffect(() => {
    if (ready) sceneRef.current?.onRoute(chooseStory);
  }, [ready, sceneRef, chooseStory]);

  const closeCard = () => {
    setPicked(null);
    sceneRef.current?.inspect.clear();
  };
  // One card at a time on each side: a place's card closes the toolbar's popover.
  const openTool = (id: string | null) => {
    setTool(id);
    if (id) {
      setPlaceId(null);
      setMenu(null);
    }
  };

  useEffect(() => {
    if (!placeId) return;
    setTool(null);
    sceneRef.current?.inspect.clear();
  }, [placeId, setTool, sceneRef]);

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
        <MapTools host={host} viewport={viewport} layers={layers} speech={speech} visible={chromeShown} open={tool} setOpen={openTool} />
        <div ref={profilerSlot} className={`pointer-events-none min-h-0 shrink overflow-hidden rounded-lg ${tool ? "invisible" : ""}`} />
        <AnimatePresence>
          {place && (
            <PlaceCard
              key={place.id}
              place={place}
              playedId={playedId}
              year={year}
              onSelect={selectEvent}
              onClose={() => setPlaceId(null)}
              openStories={openStories}
              clearOf={clearOf}
              personName={personName}
            />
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
          onSeek={seek}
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
