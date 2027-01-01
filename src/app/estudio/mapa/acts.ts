// Accounts told in code, each a scene of a module of its own: the shipwreck
// at Malta (wreck.ts), the end of Jerusalén (siege607.ts), Babel
// (babel.ts), the birth in Belén (birth.ts), the flight to Egipto (flight.ts),
// the entry into Jerusalén (entry.ts), the herd of the gerasenos (swine.ts). The effect `{ type: "act", scene }`
// (journeys.json); how long each lasts is the step's own `scene.seconds`.
//
// A new account: a module that makes an `Act` (below), its scenes in SCENES,
// the names of its shots' subjects in shots.mjs. A module is made the first
// time one of its scenes is asked for.
import * as THREE from "three";
import { BABEL_GROUND, createBabel } from "./babel";
import { BIRTH_GROUND, createBirth } from "./birth";
import type { Subject } from "./cinema";
import { createEntry, ENTRY_GROUND } from "./entry";
import { createFlight } from "./flight";
import type { ModelInstance } from "./models";
import type { StoryContext } from "./story";
import type { setWeatherStory } from "./weather";
import { SIEGE_GROUND, createSiege } from "./siege607";
import { createSwine, SWINE_GROUND } from "./swine";
import { METER } from "./units";
import { createWreck } from "./wreck";

export type ActFrame = {
  /** Its people, the same list while the same are there. */
  list: ModelInstance[];
  night: number;
  weather?: Parameters<typeof setWeatherStory>[0];
};
export type Act = {
  group: THREE.Group;
  /** The scene at second t: a pure function of it, but for what `live` throws up (particles, sounds). */
  at: (scene: string, t: number, live: boolean) => ActFrame;
  subject: (ref: string, scene: string) => Subject | null;
  /** The models of its people. */
  models: (scene: string) => string[];
  clear: () => void;
  /** The step stands still, but the sea goes on: what floats is laid on it again. */
  afloat?: () => void;
  dispose: () => void;
};

const SCENES: { scenes: string[]; make: (ctx: StoryContext) => Act }[] = [
  { scenes: ["aground", "ashore", "wreck"], make: createWreck },
  { scenes: ["siege", "breach", "burning", "captives", "desolate"], make: createSiege },
  { scenes: ["arrival", "tower", "tongues", "scattered"], make: createBabel },
  { scenes: ["entry"], make: createEntry },
  { scenes: ["birth"], make: createBirth },
  { scenes: ["flight"], make: createFlight },
  { scenes: ["swine"], make: createSwine },
];

/** Whether a point is where an account is told: nothing grows there, in any year, as with the tableaux (sceneLand.ts). */
export function actGround(project: (lat: number, lon: number) => [number, number]) {
  const spots = [...BABEL_GROUND, ...SIEGE_GROUND, ...ENTRY_GROUND, ...BIRTH_GROUND, ...SWINE_GROUND].map(([lat, lon, r]) => ({ at: project(lat, lon), r: r * METER }));
  return (x: number, z: number) => spots.some((c) => Math.abs(x - c.at[0]) < c.r && Math.abs(z - c.at[1]) < c.r && Math.hypot(x - c.at[0], z - c.at[1]) < c.r);
}

export function createActs(ctx: StoryContext) {
  const made = new Map<(typeof SCENES)[number], Act>();
  const actOf = (scene: string) => {
    const entry = SCENES.find((a) => a.scenes.includes(scene));
    if (!entry) throw new Error(`no act "${scene}"`);
    let act = made.get(entry);
    if (!act) {
      made.set(entry, (act = entry.make(ctx)));
      act.group.visible = false;
      ctx.scene.add(act.group);
    }
    return act;
  };
  return {
    at(scene: string, t: number, live: boolean) {
      const act = actOf(scene);
      act.group.visible = true;
      return act.at(scene, t, live);
    },
    subject: (ref: string, scene: string) => actOf(scene).subject(ref, scene),
    models: (scene: string) => actOf(scene).models(scene),
    afloat() {
      for (const act of made.values()) if (act.group.visible) act.afloat?.();
    },
    clear() {
      for (const act of made.values()) {
        if (act.group.visible) act.clear();
        act.group.visible = false;
      }
    },
    dispose() {
      for (const act of made.values()) {
        ctx.scene.remove(act.group);
        act.dispose();
      }
    },
  };
}
