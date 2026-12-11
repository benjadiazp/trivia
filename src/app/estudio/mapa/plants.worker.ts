// The planting worker (plans/performance-assessment.md #28): works out the
// ecology's 500 m tiles and the wild plants' candidates (plantScatter.ts)
// off the main thread. It keeps no ground of its own: the main thread sends
// the heights each tile is worked out from (read from its own ground, as the
// tiles there always were) or the tile itself when it has one, so what comes
// back is what the main thread would have made. Only the photo's land kinds
// are copied here, once.
import { buildTile, coarseFrom, packLand, sampleTile, smoothLand, ECO_TILE, type EcoTile, type Fields, type LandKind } from "./ecology";
import { packCandidates, scatterFarTile, scatterTile } from "./plantScatter";

/** A 500 m tile of the ecology: as the main thread has it, or its heights to work it out from. */
export type TileAsk = { tx: number; tz: number } & ({ tile: Omit<EcoTile, "stamp"> } | { hs: Float32Array; fine: boolean });

export type PlantsAsk =
  | { type: "init"; land: LandKind[]; rift: { lon: number[]; lat: number[] }; frame: [number, number, number, number] }
  | { type: "near"; seq: number; tx: number; tz: number; tiles: TileAsk[] }
  | { type: "far"; seq: number; tx: number; tz: number; heights: Float64Array };
export type PlantsAnswer =
  | { type: "ready" }
  | { type: "near"; seq: number; tx: number; tz: number; candidates: Float64Array; built: { tx: number; tz: number; tile: Omit<EcoTile, "stamp"> }[]; ms: number }
  | { type: "far"; seq: number; tx: number; tz: number; candidates: Float64Array; ms: number }
  | { type: "failed"; seq: number; error: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<PlantsAsk>) => void) | null; postMessage(m: PlantsAnswer, transfer?: Transferable[]): void };
let ctx: { unproject: (x: number, z: number) => [number, number]; land: ReturnType<typeof smoothLand>; inRift: (lat: number, lon: number) => boolean } | null = null;
const f: Fields = { stamp: 0, lat: 0, lon: 0, h: 0, gx: 0, gz: 0, slope: 0, north: 0, valley: 0, wet: 0, green: 0, sand: 0, water: 0, moist: 0, rift: false };

const arrays = (t: EcoTile | Omit<EcoTile, "stamp">) => [t.h, t.gx, t.gz, t.valley, t.wet, t.green, t.sand, t.water, t.rift].map((a) => a.buffer as ArrayBuffer);

scope.onmessage = (e) => {
  const ask = e.data;
  if (ask.type === "init") {
    const [x0, z0, perLat, perLon] = ask.frame;
    const { lon: rl, lat: ra } = ask.rift;
    ctx = {
      // scene.ts's unproject and terrain.ts's inRift, with the same numbers.
      unproject: (x, z) => [(z - z0) / perLat, (x - x0) / perLon],
      land: smoothLand(packLand(ask.land)),
      inRift: (lat, lon) => lon >= rl[0] && lon <= rl[1] && lat >= ra[0] && lat <= ra[1],
    };
    scope.postMessage({ type: "ready" });
    return;
  }
  const c = ctx;
  if (!c) {
    scope.postMessage({ type: "failed", seq: ask.seq, error: "not started" });
    return;
  }
  const t0 = performance.now();
  try {
    if (ask.type === "near") {
      const tiles = new Map<number, EcoTile>();
      const built: { tx: number; tz: number; tile: Omit<EcoTile, "stamp"> }[] = [];
      const key = (tx: number, tz: number) => (tx - ask.tx + 1) * 3 + (tz - ask.tz + 1);
      for (const t of ask.tiles) {
        if ("tile" in t) tiles.set(key(t.tx, t.tz), { ...t.tile, stamp: 0 });
        else {
          const { stamp: _stamp, ...tile } = buildTile(t.tx, t.tz, t.hs, t.fine, 0, c);
          void _stamp;
          tiles.set(key(t.tx, t.tz), { ...tile, stamp: 0 });
          built.push({ tx: t.tx, tz: t.tz, tile });
        }
      }
      const sample = (x: number, z: number, into: Fields) => {
        const tx = Math.floor(x / ECO_TILE);
        const tz = Math.floor(z / ECO_TILE);
        const t = tiles.get(key(tx, tz));
        if (!t) throw new Error(`tile ${tx},${tz} not sent`);
        const [lat, lon] = c.unproject(x, z);
        return sampleTile(t, tx, tz, x, z, lat, lon, into);
      };
      const candidates = packCandidates(scatterTile(ask.tx, ask.tz, sample, f));
      // The built tiles' arrays go back to the main thread's ecology (they are tiny; sent, not copied).
      scope.postMessage({ type: "near", seq: ask.seq, tx: ask.tx, tz: ask.tz, candidates, built, ms: performance.now() - t0 }, [candidates.buffer, ...built.flatMap((b) => arrays(b.tile))]);
      return;
    }
    const hs = ask.heights;
    const coarse = (q: number, x: number, z: number, into: Fields) => {
      const [lat, lon] = c.unproject(x, z);
      return coarseFrom(lat, lon, hs[q * 3], hs[q * 3 + 1], hs[q * 3 + 2], c, into);
    };
    const candidates = packCandidates(scatterFarTile(ask.tx, ask.tz, coarse, f));
    scope.postMessage({ type: "far", seq: ask.seq, tx: ask.tx, tz: ask.tz, candidates, ms: performance.now() - t0 }, [candidates.buffer]);
  } catch (err) {
    scope.postMessage({ type: "failed", seq: ask.seq, error: err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err) });
  }
};
