import { useEffect, useRef } from "react";
import useSpeech from "../../useSpeech";
import { events } from "./atlas.mjs";
import { frameStop } from "./mapNavigation";
import { narrateStep, showStep } from "./mapPlayback";
import type { SceneHost } from "./useMapScene";
import type { MapTimeline } from "./useMapTimeline";

/** Apply the current selection after the map's layers and year are in sync. */
export function useMapPlayback(host: SceneHost, timeline: MapTimeline) {
  const { ready, pictured, sceneRef, opening, shift } = host;
  const { journey, step, currentStep, personId, personEvents, personPlaced, setYear, playedId, playing, setPlaying, moveEvent } = timeline;
  const { enabled, speak, cancel, setEnabled } = useSpeech("mapa");
  const storyDone = useRef<Promise<void> | null>(null);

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
      storyDone.current = null;
      return;
    }
    storyDone.current = showStep(scene, journey, step, shift());
  }, [sceneRef, pictured, journey, step, shift]);

  // Following a person: fly over all their places.
  useEffect(() => {
    if (!ready || !personId || !personEvents.length) return;
    sceneRef.current?.flyTo(personPlaced.map((e) => e.place));
    setYear(personEvents[0].when);
  }, [sceneRef, ready, personId, personEvents, personPlaced, setYear]);

  // goToStep already framed the stop. Only repeat that flight on Play
  // (from the route overview) or when Back has rebuilt the scene.
  const lastOpening = useRef(0);
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (journey && (opening !== lastOpening.current || (playing && !wasPlaying.current))) {
      frameStop(sceneRef.current, journey, step, shift());
    }
    lastOpening.current = opening;
    wasPlaying.current = playing;
  }, [sceneRef, ready, playing, journey, step, opening, shift]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!pictured || !playing || !scene) return;
    const event = currentStep ?? events.find((e) => e.id === playedId);
    return narrateStep(
      (on) => sceneRef.current?.duck(on),
      { enabled, speak, cancel },
      event,
      journey ? scene.preparingStory() : null,
      storyDone.current,
      () => {
        if (sceneRef.current && !moveEvent(1)) setPlaying(false);
      },
    );
  }, [sceneRef, pictured, playing, journey, currentStep, playedId, enabled, speak, cancel, moveEvent, setPlaying]);

  return { enabled, setEnabled };
}
