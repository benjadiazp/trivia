// The main thread's side of the planting worker (plants.worker.ts,
// plans/performance-assessment.md #28): asks it for the candidates of the
// tiles vegetation.ts wants, a few at a time, and hands them back when they
// come. Each ask carries the heights the ecology's tiles are worked out from,
// read here from the scene's own ground (or the tile itself when the ecology
// has it), and the tiles the worker builds join the ecology here. An answer
// to ground that has changed since (ecology.epoch) is dropped and asked again.
//
// No worker (?plantas=principal, no photo, it failed or is slow to start):
// vegetation.ts plants on the main thread as before.
import type { Ecology, EcoTile } from "./ecology";
import { farPoints, tilesRead, unpackCandidates, type Candidate } from "./plantScatter";
import type { PlantsAnswer, PlantsAsk, TileAsk } from "./plants.worker";

/**
 * The worker, started from a Blob over the bundler's chunk list, as towns.ts
 * starts the towns' (its comment says why: the bundler's shared entry ran the
 * wrong worker), with the same `window` and `screen` shims.
 */
function plantsWorker(): Worker {
  let asked = "";
  const Real = globalThis.Worker;
  class Keep {
    constructor(url: string | URL) {
      asked = String(url);
    }
  }
  (globalThis as { Worker: unknown }).Worker = Keep;
  try {
    new Worker(new URL("./plants.worker.ts", import.meta.url), { type: "module" });
  } finally {
    (globalThis as { Worker: unknown }).Worker = Real;
  }
  const at = asked.indexOf("#params=");
  if (at < 0) return new Real(asked, { type: "module" });
  const params = decodeURIComponent(asked.slice(at + 8));
  const program = `(() => {
    const i = ${params};
    const origin = ${JSON.stringify(location.origin)};
    const t = Array.isArray(i[0]) ? i[0] : [];
    const n = (k) => (typeof i[k] === "string" ? i[k] : "");
    const a = t.length > 0 ? t.shift() : undefined;
    self.window = self;
    self.screen = ${JSON.stringify({ width: screen.width, height: screen.height })};
    Object.assign(self, { TURBOPACK_NEXT_CHUNK_URLS: t, TURBOPACK_ASSET_SUFFIX: n(1), TURBOPACK_CHUNK_BASE_PATH: n(2), NEXT_DEPLOYMENT_ID: n(3), NEXT_CLIENT_ASSET_SUFFIX: n(4) });
    const urls = t.map((u) => new URL(u, origin).toString());
    t.reverse();
    if (a) urls.push(new URL(a, origin).toString());
    importScripts(...urls);
  })();`;
  return new Real(URL.createObjectURL(new Blob([program], { type: "text/javascript" })));
}

// Asks in flight at once: enough to keep the worker busy, few enough that a
// camera that moves on doesn't leave a long queue of tiles no longer wanted.
const MAX_IN_FLIGHT = 3;

type Inflight = { kind: "near" | "far"; key: string; at: number; sent: number };

export function createPlanter(eco: Ecology, o: { frame: [number, number, number, number]; rift: { lon: number[]; lat: number[] } }) {
  const land = eco.landData();
  const off = typeof Worker === "undefined" || !land || new URLSearchParams(location.search).get("plantas") === "principal";
  let state: "off" | "starting" | "ready" | "failed" = off ? "off" : "starting";
  let worker: Worker | null = null;
  let seq = 0;
  let readyTimer = 0;
  const inflight = new Map<number, Inflight>();
  const asked = new Set<string>();
  const ready = new Map<string, { list: Candidate[]; at: number }>();
  const stats = { near: 0, far: 0, dropped: 0, failed: 0, workerMs: 0, askMs: 0, error: "" };

  const fail = (why: string) => {
    state = "failed";
    stats.error = why.slice(0, 300);
    worker?.terminate();
    worker = null;
    inflight.clear();
    asked.clear();
  };
  const onAnswer = (a: PlantsAnswer) => {
    if (a.type === "ready") {
      if (state === "starting") state = "ready";
      clearTimeout(readyTimer);
      return;
    }
    const f = inflight.get(a.seq);
    if (!f) return;
    inflight.delete(a.seq);
    asked.delete(f.key);
    if (a.type === "failed") {
      stats.failed++;
      // A bad answer: that tile is planted here instead (vegetation.ts asks inline once the worker has failed).
      fail(a.error);
      return;
    }
    stats.workerMs += a.ms;
    // The ground changed since the ask: what came is for the old ground.
    if (f.at !== eco.epoch()) {
      stats.dropped++;
      return;
    }
    if (a.type === "near") {
      for (const b of a.built) if (!eco.adopt(b.tx, b.tz, b.tile, f.at)) return void stats.dropped++;
      stats.near++;
    } else stats.far++;
    ready.set(f.key, { list: unpackCandidates(a.candidates), at: f.at });
    // Kept for a while if not taken (the camera went on), then dropped.
    if (ready.size > 48) ready.delete(ready.keys().next().value!);
  };
  const start = () => {
    if (state !== "starting" || worker) return;
    try {
      worker = plantsWorker();
    } catch (err) {
      fail(String(err));
      return;
    }
    worker.onmessage = (e: MessageEvent<PlantsAnswer>) => onAnswer(e.data);
    worker.onerror = (e) => {
      e.preventDefault?.();
      fail(e.message || "error");
    };
    // The land kinds copied once (the main thread keeps reading its own);
    // packed there, not here (a loop over every pixel of both pictures).
    const copies = land!.map(({ r, img }) => ({ r: { lon: r.lon, lat: r.lat }, img: { width: img.width, height: img.height, data: img.data.slice() } }));
    post({ type: "init", land: copies, rift: o.rift, frame: o.frame }, copies.map((c) => c.img.data.buffer as ArrayBuffer));
    // A worker that never answers: planted here, as before.
    readyTimer = window.setTimeout(() => {
      if (state === "starting") fail("no answer in 8 s");
    }, 8000);
  };
  const post = (m: PlantsAsk, transfer: Transferable[] = []) => worker!.postMessage(m, transfer);
  const copyTile = (t: EcoTile): Omit<EcoTile, "stamp"> => ({ fine: t.fine, h: t.h.slice(), gx: t.gx.slice(), gz: t.gz.slice(), valley: t.valley.slice(), wet: t.wet.slice(), green: t.green.slice(), sand: t.sand.slice(), water: t.water.slice(), rift: t.rift.slice() });

  /** A tile's result if it came (taken), else asked for (if there is room) and null. */
  const take = (kind: "near" | "far", tx: number, tz: number): Candidate[] | null => {
    const key = `${kind}:${tx},${tz}`;
    const r = ready.get(key);
    if (r) {
      ready.delete(key);
      if (r.at === eco.epoch()) return r.list;
    }
    if (asked.has(key) || inflight.size >= MAX_IN_FLIGHT || state !== "ready") return null;
    const t0 = performance.now();
    const at = eco.epoch();
    const id = ++seq;
    if (kind === "near") {
      const tiles: TileAsk[] = [];
      const transfer: ArrayBuffer[] = [];
      for (const [ax, az] of tilesRead(tx, tz)) {
        const have = eco.tile(ax, az);
        if (have) {
          const tile = copyTile(have);
          tiles.push({ tx: ax, tz: az, tile });
          transfer.push(...[tile.h, tile.gx, tile.gz, tile.valley, tile.wet, tile.green, tile.sand, tile.water, tile.rift].map((a) => a.buffer as ArrayBuffer));
        } else {
          const { hs, fine } = eco.heightsOf(ax, az);
          tiles.push({ tx: ax, tz: az, hs, fine });
          transfer.push(hs.buffer as ArrayBuffer);
        }
      }
      post({ type: "near", seq: id, tx, tz, tiles }, transfer);
    } else {
      const { xs, zs } = farPoints(tx, tz);
      const heights = eco.coarseHeights(xs, zs);
      post({ type: "far", seq: id, tx, tz, heights }, [heights.buffer]);
    }
    inflight.set(id, { kind, key, at, sent: performance.now() });
    asked.add(key);
    stats.askMs += performance.now() - t0;
    return null;
  };

  return {
    /** Whether tiles go to the worker now (else vegetation.ts plants them here). */
    on: () => {
      if (state === "starting") start();
      return state === "ready";
    },
    /** A near tile's candidates if they came, else asked for and null. */
    near: (tx: number, tz: number) => take("near", tx, tz),
    /** A far tile's candidates if they came, else asked for and null. */
    far: (tx: number, tz: number) => take("far", tx, tz),
    /** Asks in flight. */
    busy: () => inflight.size > 0,
    state: () => state,
    stats: () => ({ ...stats, state, inflight: inflight.size, ready: ready.size }),
    dispose() {
      clearTimeout(readyTimer);
      worker?.terminate();
      worker = null;
    },
  };
}

export type Planter = ReturnType<typeof createPlanter>;
