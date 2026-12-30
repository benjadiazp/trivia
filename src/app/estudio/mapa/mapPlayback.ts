import { storyStep, type AtlasEvent, type Journey } from "./atlas.mjs";
import type { MapScene } from "./sceneApi";
import { MIN_STEP, readingTime } from "./stories";
import { storyStepToSpeech } from "../../spokenText.mjs";
import type useSpeech from "../../useSpeech";

type Projection = Pick<MapScene, "playStory" | "prefetchStory" | "playCreation">;

/** A selected step plays even while automatic progression is paused. */
export function showStep(scene: Projection, journey: Journey, step: number, shift: { shiftX: number; shiftY?: number }) {
  const playing = scene.playStory(storyStep(journey, step), shift);
  const next = journey.steps[step + 1];
  if (next) scene.prefetchStory(storyStep(journey, step + 1));
  const { period } = journey.steps[step];
  if (period === undefined) return playing;
  // Creation advances only once both the story and the changing land finish.
  return Promise.all([playing, scene.playCreation(period, next?.period ?? 7)]).then(() => undefined);
}

type Narrator = Pick<ReturnType<typeof useSpeech>, "enabled" | "speak" | "cancel">;

/** The scene, speech and minimum reading time must all finish before moving
 * on. A cut while the court is being built must never start the old line. */
export function narrateStep(
  duck: MapScene["duck"],
  speech: Narrator,
  event: AtlasEvent | undefined,
  preparation: Promise<boolean> | null,
  shown: Promise<void> | null,
  advance: () => void,
) {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const play = async () => {
    if (preparation && (!(await preparation) || cancelled)) return;
    const narrated = new Promise<void>((done) => {
      if (!event || !speech.enabled) return done();
      duck(true);
      speech.speak(storyStepToSpeech(event), () => {
        if (!cancelled) duck(false);
        done();
      });
    });
    const duration = speech.enabled ? MIN_STEP : readingTime(event?.text ?? "");
    const read = new Promise<void>((done) => { timer = setTimeout(done, duration); });
    await Promise.all([shown, narrated, read]);
    if (!cancelled) advance();
  };
  void play();
  return () => {
    cancelled = true;
    clearTimeout(timer);
    speech.cancel();
    duck(false);
  };
}
