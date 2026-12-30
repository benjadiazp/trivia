// One budget for all the map's building work (plans/performance-assessment.md,
// package 0). The towns, the regrounding after finer ground arrives, the
// model cards and the roads used to run in lumps of 0.2–1.5 s on the main
// thread: the map froze, most of all in its first minute and on a phone.
// Now each is a generator whose every step is a few milliseconds, and this
// runs steps after each frame while the frame has time left: ~4 ms while the
// camera moves or a story plays, ~8 ms when still (less on phones, whose CPU
// is slower and whose Safari also compiles pipelines in those frames).
//
// Tasks run one at a time, first come first served within a priority, so a
// card atlas or a town is finished before the next starts (they share
// scratch state: the bakes' depth texture, a town's plan). `idle` tasks wait
// for nothing else to be queued, and use requestIdleCallback where there is
// one (not in Safari: there the slack after a frame).
import { BUDGET } from "./memory";

export type WorkTask = Iterator<unknown, void, undefined>;
export type WorkHandle = {
  /** Runs what is left now, in one go (something must see the result at once). */
  drain(): void;
  /** Drops it: its steps so far stay done, the rest never runs. */
  cancel(): void;
  readonly done: boolean;
};
type Entry = { name: string; task: WorkTask; priority: number; idle: boolean; drawless: boolean; done: boolean; ms: number; steps: number; onDone?: () => void };

export type FrameWork = ReturnType<typeof createFrameWork>;

/**
 * For work superseded by the next request (e.g. scrubbing the timeline).
 * Use createRefill instead if the current result must finish first.
 */
export function latestWork(work: Pick<FrameWork, "add">, name: string, options: Parameters<FrameWork["add"]>[2] = {}) {
  let current: WorkHandle | null = null;
  const cancel = () => {
    current?.cancel();
    current = null;
  };
  return {
    cancel,
    get pending() { return current !== null; },
    replace(task: WorkTask) {
      cancel();
      current = work.add(name, task, {
        ...options,
        onDone() {
          current = null;
          options.onDone?.();
        },
      });
    },
  };
}

/**
 * Small maps filled round a place (the grass's, the ground cover's), in
 * parts on the frame budget. `steps` fills them and shows them in its last
 * step. Asked for again while it runs, it finishes first and then goes on to
 * the newest place: neither a pan nor a string of new grounds starves it.
 */
export function createRefill(work: FrameWork, name: string, steps: (x: number, z: number) => WorkTask) {
  let filled: { x: number; z: number } | null = null;
  let going: { x: number; z: number } | null = null;
  let next: { x: number; z: number } | null = null;
  let handle: WorkHandle | null = null;
  const start = (x: number, z: number) => {
    going = { x, z };
    // Only computes: it goes on while pipelines compile.
    handle = work.add(name, steps(x, z), {
      drawless: true,
      onDone: () => {
        filled = going;
        going = null;
        const n = next;
        next = null;
        if (n) start(n.x, n.z);
      },
    });
  };
  const ask = (x: number, z: number) => {
    if (going) next = { x, z };
    else start(x, z);
  };
  return {
    /** Asked for round here, unless what is there (or coming) is within `slack`. */
    near(x: number, z: number, slack: number) {
      const last = next ?? going ?? filled;
      if (!last || Math.hypot(x - last.x, z - last.z) >= slack) ask(x, z);
    },
    /** The ground changed: again, at the same place. */
    again() {
      const last = next ?? going ?? filled;
      if (last) ask(last.x, last.z);
    },
    /** Whether what is filled still covers a view here (a cut goes past it). */
    covers: (x: number, z: number, reach: number) => !!filled && Math.hypot(x - filled.x, z - filled.z) < reach,
    dispose: () => handle?.cancel(),
  };
}

export function createFrameWork(o: { moving: () => boolean; requestRender: () => void; hold?: () => boolean }) {
  const low = BUDGET.tier === "low";
  // Milliseconds of building a frame may take after it is drawn.
  const budget = () => (o.moving() ? (low ? 2.5 : 4) : low ? 4 : 8);
  const queue: Entry[] = [];
  let pumping = 0;
  let idleId = 0;
  let extraId = 0;
  let disposed = false;
  // For ?depurar and the benchmarks: the longest single step so far.
  const stats = { longestStep: 0, longestName: "", steps: 0, slow: [] as [string, number, number][], failed: [] as string[] };
  // A task that throws: logged, and kept for the benchmarks, which fail on any.
  const fail = (name: string, err: unknown) => {
    console.error(`frameWork: ${name} failed`, err);
    if (stats.failed.length < 20) stats.failed.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
  };
  const channel = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;

  const step = (e: Entry) => {
    const t0 = performance.now();
    let r: IteratorResult<unknown, void>;
    try {
      r = e.task.next();
    } catch (err) {
      fail(e.name, err);
      r = { done: true, value: undefined };
    }
    const ms = performance.now() - t0;
    e.ms += ms;
    e.steps++;
    stats.steps++;
    if (ms > stats.longestStep) {
      stats.longestStep = ms;
      stats.longestName = e.name;
    }
    // The slowest steps, by task and step number (what to cut finer next).
    if (ms > 8 && (stats.slow.length < 12 || ms > stats.slow[stats.slow.length - 1][1])) {
      stats.slow.push([typeof r.value === "string" ? `${e.name} ${r.value}` : e.name, Math.round(ms), e.steps]);
      stats.slow.sort((a, b) => b[1] - a[1]);
      stats.slow.length = Math.min(stats.slow.length, 12);
    }
    if (r.done) finish(e);
    return ms;
  };
  const finish = (e: Entry) => {
    if (e.done) return;
    e.done = true;
    const i = queue.indexOf(e);
    if (i >= 0) queue.splice(i, 1);
    e.onDone?.();
    o.requestRender();
  };
  const next = (idleToo: boolean, held: boolean) => (held ? queue.find((e) => e.drawless) : queue.find((e) => !e.idle) ?? (idleToo ? queue[0] : undefined));
  /** Runs steps until `ms` are used (or nothing is left). `held`: only those that never draw. */
  const run = (ms: number, idleToo: boolean, held = false) => {
    const until = performance.now() + ms;
    let e = next(idleToo, held);
    while (e && performance.now() < until) {
      step(e);
      e = next(idleToo, held);
    }
  };
  const afterFrame = () => {
    if (disposed) return;
    // Nothing that draws may run while pipelines are compiled (post.warm).
    // What only computes goes on: arriving at Jerusalén, dozens of shaders
    // follow one another for 10-20 s on a busy GPU, and the trees and houses
    // already chosen waited for the last of them to be placed.
    run(budget(), true, !!o.hold?.());
    // A slow frame can leave a city waiting seconds for a few hundred
    // milliseconds of work. If the browser offers spare time, spend one
    // more slice on the handoff. Don't compete with a drag or a flight.
    if (hasIdle && !extraId && queue[0]?.priority < 0 && !o.moving()) {
      extraId = requestIdleCallback((deadline) => {
        extraId = 0;
        if (disposed || o.moving()) return;
        const until = performance.now() + Math.min(4, deadline.timeRemaining() - 2);
        // A held draw (e.g. the distant city symbols) can be first for
        // seconds. Use the same ordering as afterFrame while it waits.
        while (performance.now() < until) {
          const e = next(false, !!o.hold?.());
          if (!e || !e.drawless || e.priority >= 0) break;
          step(e);
        }
      });
    }
    schedule();
  };
  // After the frame is drawn: a message posted from requestAnimationFrame
  // runs once that frame's callbacks (the map's own render) are done.
  const onFrame = () => {
    pumping = 0;
    if (channel) channel.port1.postMessage(0);
    else setTimeout(afterFrame, 0);
  };
  if (channel) channel.port2.onmessage = afterFrame;
  const hasIdle = typeof requestIdleCallback === "function";
  const schedule = () => {
    if (disposed || !queue.length) return;
    // Only idle work left: in the browser's idle time where it says when that is.
    if (hasIdle && !queue.some((e) => !e.idle)) {
      if (!idleId)
        idleId = requestIdleCallback(
          (d) => {
            idleId = 0;
            if (disposed) return;
            if (!o.hold?.()) run(Math.min(budget(), Math.max(1, d.timeRemaining() - 1)), true);
            schedule();
          },
          { timeout: 500 }
        );
      return;
    }
    if (!pumping) pumping = requestAnimationFrame(onFrame);
  };

  return {
    /**
     * Queues a task (a generator: each `yield` ends a step). `priority`:
     * lower first (0 the default). `drawless`: no step of it draws (bakes,
     * render targets), so it also runs while pipelines compile. Returns a handle to drain or cancel it.
     */
    add(name: string, task: WorkTask, opts: { priority?: number; idle?: boolean; drawless?: boolean; onDone?: () => void } = {}): WorkHandle {
      const e: Entry = { name, task, priority: opts.priority ?? 0, idle: !!opts.idle, drawless: !!opts.drawless, done: false, ms: 0, steps: 0, onDone: opts.onDone };
      // Stable by priority: after every queued task of the same or a lower number.
      let i = queue.length;
      while (i > 0 && queue[i - 1].priority > e.priority) i--;
      queue.splice(i, 0, e);
      schedule();
      return {
        drain: () => {
          while (!e.done) step(e);
        },
        cancel: () => {
          if (e.done) return;
          e.done = true;
          const k = queue.indexOf(e);
          if (k >= 0) queue.splice(k, 1);
        },
        get done() {
          return e.done;
        },
      };
    },
    /** A failure inside a task that goes on (a town that failed to build): logged and counted. */
    fail,
    /** Tasks still queued (the benchmarks wait for none). */
    pending: () => queue.length,
    /** For the benchmarks: the slowest steps counted from now (an action's own, not the load's). */
    resetStats() {
      Object.assign(stats, { longestStep: 0, longestName: "", steps: 0, slow: [] });
    },
    /** For ?depurar: what is queued and the longest step so far. */
    report: () => ({ queued: queue.map((e) => `${e.name} (${e.steps} steps, ${Math.round(e.ms)} ms)`), ...stats, failed: [...stats.failed], longestStep: Math.round(stats.longestStep * 10) / 10 }),
    dispose() {
      disposed = true;
      queue.length = 0;
      if (pumping) cancelAnimationFrame(pumping);
      if (idleId && hasIdle) cancelIdleCallback(idleId);
      if (extraId && hasIdle) cancelIdleCallback(extraId);
      if (channel) channel.port2.onmessage = null;
    },
  };
}

/** Runs a generator to its end at once (where the old synchronous call is still wanted). */
export function runAll<T>(g: Generator<unknown, T, undefined>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
