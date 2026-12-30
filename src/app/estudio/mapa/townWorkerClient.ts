// Main-thread side of towns.worker.ts. One request at a time, since the
// next town can depend on the building pads returned by the previous one.
// The rebuild scheduler decides which town to request and when to retry.
import { blobWorker, bundledWorker } from "./bundledWorker";
import type { TownPlan } from "./townCatalog";
import type { LatLon } from "./townData";
import type { TileData } from "./townGround";
import type { GroundStamp, TownSites } from "./townSites";
import type { TownContext } from "./townContext";
import type { TownsAnswer, TownsAsk } from "./towns.worker";

/** The towns' worker, started from a Blob (bundledWorker.ts says why). */
const townsWorker = () => bundledWorker(() => new Worker(new URL("./towns.worker.ts", import.meta.url), { type: "module" }));

type WorkerContext = Pick<TownContext, "ground" | "work" | "nearRelief" | "roads" | "centerOf" | "clearings">;
export type Inflight = GroundStamp & { seq: number; todo: TownPlan; /** Every tile loaded when the request was sent. */ all: Set<string> };
export type TownResult = Exclude<TownsAnswer, { type: "ready" }>;

type Events = {
  note: (message: string) => void;
  receive: (request: Inflight, answer: TownResult, start: number) => void;
  retry: (town: TownPlan | undefined) => void;
};

export function createTownWorker(ctx: WorkerContext, sites: TownSites, { note, receive, retry }: Events) {
  const params = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
  const wanted = !!ctx.ground && !!ctx.work && typeof Worker !== "undefined" && params.get("pueblos") !== "principal";
  let worker: Worker | null = null;
  // A slow worker may still answer. Until it does, build on this thread.
  let state: "off" | "starting" | "slow" | "ready" | "failed" = wanted ? "starting" : "off";
  let readyTimer = 0;
  let seq = 0;
  let inflight: Inflight | null = null;
  // The tiles the worker holds a copy of, and the highways it was last sent.
  const workerTiles = new Set<string>();
  let workerRoads = "";

  const post = (m: TownsAsk, transfer: Transferable[] = []) => {
    note(`post ${m.type}${m.type === "build" ? ` ${m.id}` : ""}`);
    worker?.postMessage(m, transfer);
  };
  const cancelBuild = () => {
    if (!inflight) return;
    // The answer may already be in transit. Retire its sequence first
    // so onAnswer cannot install stale pads or monument geometry.
    const retiring = inflight.seq;
    inflight = null;
    post({ type: "cancel", seq: retiring });
  };

  const fallback = () => {
    const town = inflight?.todo;
    inflight = null;
    retry(town);
  };

  const close = () => {
    clearTimeout(readyTimer);
    worker?.terminate();
    worker = null;
  };
  const fail = (why: unknown) => {
    if (state === "failed") return;
    console.warn("towns: the worker failed, building here:", why);
    note(`failed: ${String(why)}`);
    ctx.work?.fail("towns worker", why);
    state = "failed";
    close();
    fallback();
  };
  const onAnswer = (a: TownsAnswer) => {
    const t0 = performance.now();
    note(`got ${a?.type}${a?.type === "built" ? ` ${a.data.id} ${Math.round(a.ms)} ms` : a?.type === "failed" ? ` ${a.error.slice(0, 200)}` : ""}`);
    if (a.type === "ready") {
      if (state === "starting" || state === "slow") state = "ready";
      clearTimeout(readyTimer);
      return;
    }
    const f = inflight;
    // An answer to a town given up (built here meanwhile): nothing to do.
    if (!f || f.seq !== a.seq) return;
    inflight = null;
    receive(f, a, t0);
  };

  const start = (real: Iterable<string>, places: Iterable<string>) => {
    if (worker || state !== "starting") return;
    try {
      // ?pueblos=mudo simulates a worker whose entry never runs.
      worker = params.get("pueblos") === "mudo" ? blobWorker("") : townsWorker();
    } catch (error) {
      fail(error);
      return;
    }
    const active = worker;
    worker.onmessage = (e: MessageEvent<TownsAnswer>) => {
      if (worker === active) onAnswer(e.data);
    };
    worker.onerror = (e) => {
      e.preventDefault?.();
      if (worker === active) fail(e.message || "error");
    };
    const g = ctx.ground!();
    const centers: Record<string, LatLon> = {};
    for (const id of [...real, ...places]) {
      const c = ctx.centerOf(id);
      if (c) centers[id] = c;
    }
    post({ type: "init", meta: g.meta, wide: g.wide, detail: g.detail, centers, crowdCap: sites.buildCtx.crowdCap, clearings: ctx.clearings, vary: params.get("variar") !== "0" });
    // A worker that never answers (its script never loaded): here instead.
    readyTimer = window.setTimeout(() => {
      if (state !== "starting") return;
      state = "slow";
      note("slow: no answer in 6 s");
      fallback();
    }, 6000);
  };

  // Transfer a copy of each new tile once. The worker keeps tiles across
  // cancellations and deletes them when the scene unloads them.
  const send = (t: TownPlan, year: number, skipWall: boolean, skipYards: boolean, monuments: string[]) => {
    const g = ctx.ground!();
    const roads = ctx.roads();
    if (roads.key !== workerRoads) {
      workerRoads = roads.key;
      post({ type: "roads", key: roads.key, list: roads.list });
    }
    // Tiles the scene has let go are dropped there too.
    const loaded = new Set<string>();
    for (const map of [g.ultra, g.ahead.ultra]) for (const k of map.keys()) loaded.add(`ultra/${k}`);
    for (const map of [g.fine, g.ahead.fine]) for (const k of map.keys()) loaded.add(`fine/${k}`);
    const gone = [...workerTiles].filter((id) => !loaded.has(id));
    if (gone.length) {
      for (const id of gone) workerTiles.delete(id);
      post({ type: "drop", ids: gone });
    }
    const tiles = sites.tilesOver(sites.reachOf(t), true);
    const add: TileData[] = [];
    for (const x of tiles)
      if (!workerTiles.has(x.id)) {
        workerTiles.add(x.id);
        add.push({ level: x.level, key: x.key, base: x.ground.base.slice() });
      }
    const ids = tiles.map((x) => x.id);
    inflight = { seq: ++seq, todo: t, epoch: sites.epoch, tiles: new Set(ids), all: loaded };
    post(
      { type: "build", seq, id: t.id, era: t.era, year, skipWall, skipYards, tiles: ids, add, pads: sites.pads(), relief: ctx.nearRelief, monuments },
      add.map((a) => a.base.buffer as ArrayBuffer)
    );
  };

  return {
    get state() { return state; },
    get available() { return !!worker && state !== "slow"; },
    get pending() { return inflight?.todo; },
    start, send, cancelBuild,
    dispose() {
      state = "off";
      inflight = null;
      close();
    },
  };
}
