// Models for a town swap. Ask for common house types first and keep the
// currently visible layout until the replacement copies reach the renderer.
import { Vector3 } from "three";
import { houseTint } from "./cityProfiles";
import { MODELS, type ModelInstance } from "./models";
import { standingIn, type TownPlan } from "./townCatalog";
import type { Built } from "./townData";
import { crossingsOf } from "./townWalkers";
import type { TownContext, OnModels } from "./townContext";

type Pending = { built: Built[]; models: ModelInstance[]; relief: number; show: () => void };

export function createTownModels(
  bring: TownContext["bring"],
  visible: () => Built[],
  shownRelief: () => number,
  resume: () => void,
) {
  const broughtBy = new WeakMap<Built, () => boolean>();
  /** How many houses of each model a town has. */
  const kindsOf = new WeakMap<Built, Map<string, number>>();
  const houseKinds = (b: Built) => {
    let kinds = kindsOf.get(b);
    if (!kinds) {
      kinds = new Map();
      for (const { model } of b.models) if (model.startsWith("house-")) kinds.set(model, (kinds.get(model) ?? 0) + 1);
      kindsOf.set(b, kinds);
    }
    return kinds;
  };

  const bringTown = (b: Built) => {
    if (!bring) return;
    // The kinds most of its houses are of first: the town shows once half of
    // its houses can be drawn (housesReady).
    const kinds = houseKinds(b);
    // Sort the handful of frequencies instead of thousands of houses.
    // Keep the order within each frequency, including the heroes last.
    const groups = new Map<number, ModelInstance[]>();
    for (const m of b.models) {
      const count = kinds.get(m.model);
      if (!count && MODELS[m.model]?.kind !== "hero") continue;
      const group = groups.get(count ?? 0);
      if (group) group.push(m);
      else groups.set(count ?? 0, [m]);
    }
    const wanted = function* () {
      for (const count of [...groups.keys()].sort((a, b) => b - a)) yield* groups.get(count)!;
    };
    broughtBy.set(b, bring(wanted()));
  };

  // Ask for buildings from the plan while the worker assembles the town.
  const bringGreat = (t: TownPlan, year: number, center: [number, number]) => {
    if (!bring) return;
    const position = new Vector3(center[0], 0, center[1]);
    bring(t.era.buildings.flatMap((b) => (b.model && standingIn(b, year) ? { model: b.model, position, scale: 1 } : [])));
  };

  // Wait for half the houses by count. A handful of common models
  // can cover the majority of a town while rarer kinds are loading.
  const housesReady = (town: Built, ready: (models: Set<string>) => boolean) => {
    let total = 0;
    let drawable = 0;
    for (const [model, n] of houseKinds(town)) {
      total += n;
      if (ready(new Set([model]))) drawable += n;
    }
    return drawable * 2 >= total;
  };

  const tinted = new WeakSet<Built>();
  // ?tinte=0: the houses as modelled, without their land's palette (to compare).
  const tintOff = typeof location !== "undefined" && new URLSearchParams(location.search).get("tinte") === "0";

  function* prepare(next: Built[], pause: () => void) {
    // [palette hook, row 2] The houses' plaster and roof in their land's
    // colours (cityProfiles.ts houseTint), once per town built, here on the
    // main thread for a town from the worker or built here alike.
    for (const b of next)
      if (!tintOff && !tinted.has(b)) {
        tinted.add(b);
        for (const m of b.models) m.tint = houseTint(m.model, b.id, m.position.x, m.position.z);
        // A step a town: all of a year's towns in one took 60-115 ms on a slow phone.
        pause();
        yield "finish";
      }
    // Both the model layer and the inspector need the same list. Gather it
    // one town at a time instead of flattening it twice during the swap.
    const nextModels = new Array<ModelInstance>(next.reduce((n, b) => n + b.models.length, 0));
    let index = 0;
    const nextCrossings: Map<string, [number, number][]>[] = [];
    for (const b of next) {
      for (const m of b.models) nextModels[index++] = m;
      nextCrossings.push(crossingsOf(b));
      pause();
      yield "finish";
    }
    return { nextModels, nextCrossings };
  }

  // Walls, yards, streets and ground must come in the frame that takes
  // the houses. If other changes keep restarting the renderer's list,
  // put up what is ready after three seconds.
  let coming: Pending | null = null;
  let onChange: OnModels = () => {};
  let timer = 0;
  const showComing = () => {
    const c = coming;
    if (!c) return;
    clearTimeout(timer);
    coming = null;
    c.show();
    resume();
  };

  const tellModels = () => {
    // Retain only the submitted list in the callback. Older responses
    // must not reveal a newer swap, even if they report the same year.
    const list = coming?.models ?? visible().flatMap((b) => b.models);
    onChange(list, coming?.relief ?? shownRelief(), () => {
      if (coming?.models === list) showComing();
    });
  };

  return {
    bringTown, bringGreat, housesReady, prepare,
    requested: (b: Built) => broughtBy.has(b),
    ready: (b: Built) => broughtBy.get(b)?.() !== false,
    onModels(fn: OnModels) { onChange = fn; },
    tellModels, showComing,
    get pending() { return coming?.built; },
    submit(next: Pending) {
      coming = next;
      timer = window.setTimeout(showComing, 3000);
      tellModels();
    },
    dispose() {
      clearTimeout(timer);
      coming = null;
    },
  };
}
