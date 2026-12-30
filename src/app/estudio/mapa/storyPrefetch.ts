// Fetch the next stop's files while the current one plays. The browser
// keeps the responses. Each scene only tracks which files it requested.
import { latestWork, type FrameWork } from "./frameWork";
import type { StoryStep } from "./story";
import type { FineRegion, TerrainMeta } from "./terrain";

export function createStoryPrefetch(
  work: Pick<FrameWork, "add">,
  regions: TerrainMeta["regions"],
  lowMemory: boolean,
  modelFiles: (step: StoryStep) => string[],
  prepareCast: (step: StoryStep) => void,
) {
  const task = latestWork(work, "prefetch", { idle: true, priority: 10 });
  const reach = lowMemory ? 0 : 1;
  const prefetched = new Set<string>();
  const tilesAround = (region: FineRegion | undefined, lat: number, lon: number) => {
    if (!region) return [];
    const x = (((lon - region.lon[0]) / (region.lon[1] - region.lon[0])) * region.width) / region.tile;
    const y = (((region.lat[1] - lat) / (region.lat[1] - region.lat[0])) * region.height) / region.tile;
    const out: string[] = [];
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const file = region.tiles[`${Math.floor(x) + dx}-${Math.floor(y) + dy}`];
        if (file) out.push(file);
      }
    return out;
  };
  function* prefetchSteps(step: StoryStep) {
    const [lat, lon] = step.to;
    const files = [...tilesAround(regions.fine, lat, lon), ...tilesAround(regions.ultra, lat, lon), ...modelFiles(step)];
    for (const file of files) {
      if (prefetched.has(file)) continue;
      prefetched.add(file);
      // Read to the end (as a blob, off the JS heap), so the whole file is in the cache.
      void fetch(file, { priority: "low" } as RequestInit)
        .then((r) => {
          if (!r.ok) prefetched.delete(file);
          else return r.blob();
        })
        .catch(() => prefetched.delete(file));
      yield "prefetch";
    }
    prepareCast(step);
  }

  return {
    next: (step: StoryStep) => task.replace(prefetchSteps(step)),
    cancel: task.cancel,
  };
}
