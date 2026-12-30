// Reconcile unfinished work with a requested year or a change of terrain.
// Only the town id and its visible contents determine reuse. A different
// year can ask for exactly the same layout.
import type { WorkHandle } from "./frameWork";
import type { TownPlan } from "./townCatalog";
import type { Built } from "./townData";
import type { GroundStamp } from "./townSites";

// The town being built here when a rebuild came (new ground streaming in):
// it goes on from where it was rather than starting again, so a stream of
// tiles can't keep a great town from ever being finished. It is regrounded
// at the end, and built again exactly once the ground rests (stale).
type Current = { todo: TownPlan; steps: Generator<unknown, Built, undefined>; on: GroundStamp; cpu: number };
export type TownJob = {
  list: TownPlan[];
  /** To ask the worker for, nearest first. */
  todo: TownPlan[];
  /** To build here (no worker, or the worker couldn't). */
  inline: TownPlan[];
  done: Map<string, Built>;
  /** Near towns built on ground that has changed since: shown early only if theirs on the new ground is long in coming. */
  old: Map<string, Built>;
  /** When this year's towns were first asked for (a rebuild for new ground keeps it). */
  since: number;
  /** When the files of towns otherwise ready were first waited for (filesIn). */
  filesSince: number;
  /** Showing the towns round the camera before the rest are built. */
  earlyHandle: WorkHandle | null;
  /** Where the camera looked when `todo` was sorted. */
  sortedAt: { x: number; z: number } | null;
  t0: number;
  timed: [string, number][];
  year: number;
  frames: number;
  /** The finishing task, once everything is in. */
  handle: WorkHandle | null;
  inlineHandle: WorkHandle | null;
  current: Current | null;
  finishing: boolean;
};

export function wanted(job: TownJob, plan: TownPlan) {
  return !job.done.has(plan.id) && job.list.some((t) => t.id === plan.id && t.key === plan.key);
}

/** A matching plan is already underway. Remove its duplicate from the queue. */
export function claim(todo: TownPlan[], plan: TownPlan) {
  const i = todo.findIndex((t) => t.id === plan.id && t.key === plan.key);
  if (i < 0) return false;
  todo.splice(i, 1);
  return true;
}

export function reconcileTowns(
  list: TownPlan[],
  previous: TownJob | null,
  cache: Map<string, Built>,
  isNear: (b: Built) => boolean,
  stale: (b: Built) => boolean,
) {
  const done = new Map<string, Built>();
  const old = new Map<string, Built>();
  const todo = list.filter((t) => {
    const c = previous?.done.get(t.id) ?? previous?.old.get(t.id);
    if (c && c.key === t.key && ((c.exact && !c.noYards) || !isNear(c))) {
      done.set(t.id, c);
      return false;
    }
    if (c && c.key === t.key) old.set(t.id, c);
    const b = cache.get(t.id);
    return !b || b.key !== t.key || stale(b);
  });
  return { list, todo, done, old };
}

export function beginTownJob(
  plans: ReturnType<typeof reconcileTowns>,
  year: number,
  previous: TownJob | null,
  unpacking: Map<WorkHandle, TownPlan>,
): TownJob {
  // Cancel answers superseded by another year before making thousands
  // of model copies on the main thread.
  for (const [handle, request] of unpacking) {
    if (claim(plans.todo, request)) continue;
    handle.cancel();
    unpacking.delete(handle);
  }
  const sameYear = previous?.year === year ? previous : null;
  const going = previous?.current;
  const now = performance.now();
  return {
    ...plans,
    year,
    current: going && claim(plans.todo, going.todo) ? going : null,
    since: sameYear?.since ?? now,
    filesSince: sameYear?.filesSince ?? 0,
    earlyHandle: sameYear?.earlyHandle ?? null,
    t0: now,
    timed: [],
    frames: 0,
    inline: [],
    inlineHandle: null,
    sortedAt: null,
    handle: null,
    finishing: false,
  };
}

const EARLY_WAIT_MS = 8000;

/** Give the exact replacement a chance before falling back to older terrain. */
export function availableTown(j: TownJob, t: TownPlan, cache: Map<string, Built>) {
  const kept = cache.get(t.id);
  return j.done.get(t.id) ?? (performance.now() - j.since > EARLY_WAIT_MS ? j.old.get(t.id) : undefined) ?? (kept?.key === t.key ? kept : undefined);
}

/** Until all towns have arrived, retain the previous distant towns on screen. */
export function nextTowns(j: TownJob, early: boolean, built: Built[], cache: Map<string, Built>) {
  const visible = early ? new Map(built.map((b) => [b.id, b] as const)) : null;
  const next: Built[] = [];
  for (const t of j.list) {
    const town = visible ? availableTown(j, t, cache) ?? visible.get(t.id) : j.done.get(t.id) ?? cache.get(t.id);
    if (town) next.push(town);
  }
  return next;
}
