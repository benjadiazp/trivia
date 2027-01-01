// How long the stories' scenes last, in seconds, kept apart from the scenes
// (which need three.js) so that «Historias» can add up a story's real
// duration without loading them (stories.ts).
import type { StoryStep } from "./story";
import type { GabaonPhase } from "./gabaon";
import type { BabylonStage } from "./babylon";
import type { TaleScene } from "./tales";
import type { StageScene } from "./stages";
import { FLOOD_LENGTH } from "./floodTimes";

export const GABAON_LENGTH: Record<GabaonPhase, number> = { siege: 12, march: 14, rout: 16, hail: 14, sun: 18, cave: 11, kings: 17 };
export const BABYLON_LENGTH: Record<BabylonStage, number> = { secure: 14, siege: 20, feast: 16, writing: 24, wade: 20, taken: 16, dawn: 14 };
export const TALE_LENGTH: Record<TaleScene, number> = { carmel: 20, cloud: 19, run: 16, jonahStorm: 20, calm: 20, walkWater: 21, sinai: 16, march: 20, ascension: 17, bush: 14, mira: 14, cnido: 14, salmone: 14, cauda: 15, siracusa: 14, regio: 14 };
export const STAGE_LENGTH: Record<StageScene, number> = { ladder: 19, chariot: 14, baptism: 21, lazarus: 18, gethsemane: 18, golgotha: 18 };

// Jericó (Josué 6), in seconds: the people come over the Jordan, the view
// comes down to the town, they march around it with the horns (the seven
// days, and the seven times of the last, told in two of them: from `again` it
// is another day), the
// long blast and the shout, the walls fall, and every man goes straight in.
export const JERICHO = { arrive: 3.5, march: 3.5, again: 6.1, blast: 8.6, shout: 9.2, fall: 9.7, fallen: 13.2, end: 18 };

// The mar Rojo (Éxodo 14), in seconds: they are at the shore, the sea stands
// open, they cross with the chariots after them, all of them over before it
// closes on the army. (They stood before it till second 5, and what the step
// is about was seen for three seconds.)
export const RED_SEA = { shore: 1.1, opens: [0.2, 1.9], cross: 1.1, over: 11.4, after: 4.5, closes: 12.6, closed: 14.6, end: 16 } as const;

/** A creative day: the world goes from one stage to the next (creation.ts play). */
export const CREATION_SECONDS = 10;

/** How long a step's scene lasts, in seconds. `length`: the way travelled, in world units (1 = 10 km). */
export function sceneSeconds(step: Pick<StoryStep, "effects" | "travel" | "from" | "seconds">, length: number) {
  const gabaon = step.effects.find((e) => e.type === "gabaon");
  if (gabaon) return GABAON_LENGTH[gabaon.phase];
  const babylon = step.effects.find((e) => e.type === "babylon");
  if (babylon) return BABYLON_LENGTH[babylon.stage];
  const tale = step.effects.find((e) => e.type === "tale");
  if (tale) return TALE_LENGTH[tale.scene];
  const stage = step.effects.find((e) => e.type === "stage");
  if (stage) return STAGE_LENGTH[stage.scene];
  const flood = step.effects.find((e) => e.type === "flood");
  if (flood) return FLOOD_LENGTH[flood.scene];
  if (step.effects.some((e) => e.type === "wallsFall")) return JERICHO.end;
  if (step.effects.some((e) => e.type === "partSea")) return RED_SEA.end;
  // A filmed step whose way there says nothing of how long it lasts (journeys.json `scene.seconds`).
  if (step.seconds) return step.seconds;
  if (step.travel === "none" || !step.from) return 3;
  return Math.min(9, Math.max(3.5, 2.5 + length * 0.06));
}
