// The towns' worker (plans/performance-assessment.md, package 3): builds a
// town (townBuild.ts) on a copy of the ground near it (townGround.ts), with
// its great buildings' geometry, and hands it all
// back as typed arrays without a copy. The main thread asks for one town at
// a time (towns.ts), each with the pads standing then, so the towns come
// out as they would have built there.
import { buildEraSteps, monumentKey, packBuilt, packGeometry, setHouseVariety, type BuildContext, type Era } from "./townBuild";
import { townGround, type TileData, type TownGround } from "./townGround";
import { monument } from "./monuments";
import type { Pad } from "./pads";
import type { TerrainMeta } from "./terrain";
import { METER } from "./units";

export type TownsAsk =
  | { type: "init"; meta: TerrainMeta; wide: Int16Array; detail: Int16Array; centers: Record<string, [number, number]>; crowdCap: number; clearings: BuildContext["clearings"]; vary: boolean }
  | { type: "roads"; key: string; list: [number, number][][] }
  | { type: "drop"; ids: string[] }
  | { type: "cancel"; seq: number }
  | { type: "build"; seq: number; id: string; era: Era; year: number; skipWall: boolean; skipYards: boolean; tiles: string[]; add: TileData[]; pads: [string, Pad[]][]; relief: number; monuments: string[] };
export type TownsAnswer =
  | { type: "ready" }
  | { type: "built"; seq: number; data: ReturnType<typeof packBuilt>["data"]; monuments: [string, ReturnType<typeof packGeometry>][]; asked: { minX: number; minZ: number; maxX: number; maxZ: number }; ms: number }
  | { type: "failed"; seq: number; error: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<TownsAsk>) => void) | null; postMessage(m: TownsAnswer, transfer?: Transferable[]): void };
let ground: TownGround | null = null;
let roads: { key: string; list: [number, number][][] } = { key: "", list: [] };
let centers: Record<string, [number, number]> = {};
let crowdCap = 600;
let clearings: BuildContext["clearings"] = [];

// A large city takes seconds on a slow CPU. Give incoming requests a
// turn between batches, including a cancellation if the year changed.
// The tiles sent with an abandoned request must stay available here.
const nextTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
let active = 0;

scope.onmessage = async (e) => {
  const ask = e.data;
  if (ask.type === "init") {
    ground = townGround(ask.meta, ask.wide, ask.detail);
    centers = ask.centers;
    crowdCap = ask.crowdCap;
    clearings = ask.clearings;
    setHouseVariety(ask.vary);
    scope.postMessage({ type: "ready" });
    return;
  }
  if (ask.type === "roads") {
    roads = { key: ask.key, list: ask.list };
    return;
  }
  if (ask.type === "drop") {
    ground?.drop(ask.ids);
    return;
  }
  if (ask.type === "cancel") {
    if (ask.seq === active) active = 0;
    return;
  }
  // Every build installs its own pads and roads before it reads the
  // ground. A superseded generator cannot resume on the next city's state.
  active = ask.seq;
  const g = ground;
  if (!g) {
    scope.postMessage({ type: "failed", seq: ask.seq, error: "not started" });
    return;
  }
  const t0 = performance.now();
  try {
    g.set({ tiles: ask.tiles, add: ask.add, pads: ask.pads, relief: ask.relief });
    const ctx: BuildContext = {
      project: g.project,
      unproject: g.unproject,
      groundAt: g.groundAt,
      baseGroundAt: g.baseGroundAt,
      waterAt: g.waterAt,
      setPads: g.setPads,
      roads: () => roads,
      centerOf: (id) => centers[id],
      crowdCap,
      clearings,
    };
    const steps = buildEraSteps(ask.id, ask.era, ask.year, ctx, ask.skipWall, ask.skipYards);
    let since = t0;
    let turn: Promise<void> | undefined;
    let r = steps.next();
    while (!r.done) {
      // Schedule the timer a little before giving up the thread. Its
      // delay then overlaps useful work, even with coarse system timers.
      const elapsed = performance.now() - since;
      if (elapsed >= 100) turn ??= nextTurn();
      if (turn && elapsed >= 120) {
        await turn;
        if (active !== ask.seq) return;
        since = performance.now();
        turn = undefined;
      }
      r = steps.next();
    }
    const built = r.value;
    // The great buildings' geometry the main thread doesn't have yet.
    const have = new Set(ask.monuments);
    const transfer: ArrayBuffer[] = [];
    const monuments: [string, ReturnType<typeof packGeometry>][] = [];
    for (const k of built.blocks) {
      if (!k.monument) continue;
      const key = monumentKey(k);
      if (have.has(key)) continue;
      have.add(key);
      const mo = k.monument;
      const geometry = monument(mo.id, k.w / METER, k.d / METER, mo.height, mo.slope, mo.shape);
      monuments.push([key, packGeometry(geometry, transfer)]);
    }
    const asked = g.asked();
    const { data, transfer: more } = packBuilt(built);
    scope.postMessage({ type: "built", seq: ask.seq, data, monuments, asked, ms: performance.now() - t0 }, [...transfer, ...more]);
  } catch (err) {
    scope.postMessage({ type: "failed", seq: ask.seq, error: err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err) });
  }
};
