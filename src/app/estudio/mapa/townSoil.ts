// Soil for the ground shader under ancient towns, where the photograph
// often shows a modern city. An ecology sample may build a whole tile,
// so spread the work over frames and reuse it while the ground is valid.
import type { Vector4 } from "three";
import type { Ecology } from "./ecology";
import { latestWork, type FrameWork } from "./frameWork";
import type { createTowns } from "./towns";
import { METER } from "./units";

type SoilZone = { cx: number; cz: number; r: number; key: string };
type Position = { x: number; z: number };
const DEFAULT_MOISTURE = 0.3;

export function createTownSoil(options: {
  work: Pick<FrameWork, "add">;
  towns: Pick<ReturnType<typeof createTowns>, "version" | "paintable">;
  ecology: Pick<Ecology, "epoch" | "sample">;
  groundEpoch: () => number;
  slots: Vector4[];
  land: Vector4[];
  gridZones: () => void;
  requestRender: () => void;
}) {
  const { work, towns, ecology, groundEpoch, slots, land, gridZones, requestRender } = options;
  const samples = latestWork(work, "town soil", { drawless: true });
  const moistRound = new Map<string, { value: number; ground: number; tiles: number }>();
  let version = -1;
  let zones: SoilZone[] = [];
  let lastX = NaN;
  let lastZ = NaN;

  function nearest(target: Position) {
    return zones
      .map((zone) => ({ zone, d: Math.hypot(zone.cx - target.x, zone.cz - target.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, slots.length)
      .map(({ zone }) => zone);
  }

  function* moistSteps(near: SoilZone[]): Generator<unknown, void, undefined> {
    for (const [i, t] of near.entries()) {
      // The slot was filled from the cache already. Re-sample only when
      // terrain changed, including while these eight reads were in flight.
      const cached = moistRound.get(t.key);
      const ground = groundEpoch();
      const tiles = ecology.epoch();
      if (cached?.ground === ground && cached.tiles === tiles) continue;
      // The middle of eight looks past its edge.
      const moist: number[] = [];
      for (let k = 0; k < 8; k++) {
        const f = ecology.sample(t.cx + Math.cos((k * Math.PI) / 4) * (t.r + 1200 * METER), t.cz + Math.sin((k * Math.PI) / 4) * (t.r + 1200 * METER));
        if (f.water < 0.5) moist.push(f.moist);
        yield;
      }
      moist.sort((a, b) => a - b);
      const m = moist[moist.length >> 1] ?? DEFAULT_MOISTURE;
      moistRound.set(t.key, { value: m, ground, tiles });
      land[i].x = m;
      requestRender();
    }
  }

  // A flight changes the nearest towns every few kilometres, but their
  // outlines only change when a new set of towns is shown.
  return function update(target: Position) {
    const x = Math.round(target.x / 0.5);
    const z = Math.round(target.z / 0.5);
    const next = towns.version();
    if (version === next && x === lastX && z === lastZ) return;
    lastX = x;
    lastZ = z;
    if (version !== next) {
      version = next;
      zones = towns.paintable().map(({ box }) => {
        const cx = (box[0] + box[2]) / 2;
        const cz = (box[1] + box[3]) / 2;
        const r = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2;
        return { cx, cz, r, key: `${cx},${cz},${r}` };
      });
    }
    const near = nearest(target);
    for (let i = 0; i < slots.length; i++) {
      const t = near[i];
      if (t) {
        slots[i].set(t.cx, t.cz, t.r + 150 * METER, 300 * METER);
        land[i].set(moistRound.get(t.key)?.value ?? DEFAULT_MOISTURE, 0, 0, 0);
      } else slots[i].set(0, 0, -1, 1);
    }
    gridZones();
    samples.replace(moistSteps(near));
    requestRender();
  };
}
