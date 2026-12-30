import { useEffect, useState } from "react";
import { markersFor, routesFor } from "./atlasLayers";
import { TERRITORY_STORIES } from "./stories";
import type { SceneHost } from "./useMapScene";
import type { MapTimeline } from "./useMapTimeline";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The session's layer choices, replayed once a replacement scene is ready. */
export function useMapLayers({ sceneRef, ready }: Pick<SceneHost, "sceneRef" | "ready">, timeline: MapTimeline, placeId: string | null) {
  const { year, today, journey, journeyId, step, personId, personPlaced } = timeline;
  // The moving water, clouds, flowers and birds. Unset: on, unless the device
  // asks for less motion.
  const [life, setLife] = useState<boolean | null>(null);
  const [helper, setHelper] = useState(false);
  // Capas: the places' names and the journeys' lines. Not saved: they come back on reload.
  const [showPlaces, setShowPlaces] = useState(true);
  // «Capas» › Personas: the people and animals of the towns and fields (session only, like Lugares).
  const [showPeople, setShowPeople] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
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

  useEffect(() => {
    if (!ready) return;
    sceneRef.current?.setLife(life ?? !reducedMotion());
  }, [sceneRef, ready, life]);

  // What each marker looks like at this moment.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setMarkers(markersFor({ year, today, journey, step, placeId, personId, personPlaced, showPlaces }));
  }, [sceneRef, ready, year, journey, step, placeId, personId, personPlaced, today, showPlaces]);

  // A selection or marker toggle must not restart the towns and borders.
  useEffect(() => {
    if (ready) sceneRef.current?.setYear(year);
  }, [sceneRef, ready, year]);

  useEffect(() => {
    if (ready) sceneRef.current?.setToday(today);
  }, [sceneRef, ready, today]);

  // Capas › Personas (scene.ts setPeople).
  useEffect(() => {
    if (ready) sceneRef.current?.setPeople(showPeople);
  }, [sceneRef, ready, showPeople]);

  // Routes: every journey faintly up to this moment; the chosen one (or the
  // person's path) strongly.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setRoutes(routesFor({ year, today, journeyId, step, personId, personPlaced, showRoutes }));
  }, [sceneRef, ready, year, journeyId, step, personId, personPlaced, today, showRoutes]);

  useEffect(() => {
    if (ready) sceneRef.current?.setCine(cine);
  }, [sceneRef, ready, cine]);

  useEffect(() => {
    if (ready) sceneRef.current?.setTerritories(territories);
  }, [sceneRef, ready, territories]);

  const lifeOn = life ?? (typeof window !== "undefined" && !reducedMotion());
  return {
    cine, setCine, territories, setTerritories, helper, setHelper,
    showPlaces, setShowPlaces, showPeople, setShowPeople, showRoutes, setShowRoutes,
    lifeOn, setLife,
  };
}

export type MapLayers = ReturnType<typeof useMapLayers>;
