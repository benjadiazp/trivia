// The map's first-view files, preloaded from the page's head (page.tsx):
// terrain.json, the two coarse height maps and the three photos. Without it
// they waited for the page's scripts, hydration, the scene's chunk and
// terrain.json in turn before being asked for.
//
// The height maps and photos are fetched by terrain.ts's worker, which can't
// take a preload from the page's memory: it reads them from the HTTP cache
// (their names carry a hash, served immutable: next.config.js). So the
// scene waits for a preload to finish before the worker asks
// (`preloaded`), or the same file would download twice.

type Region = { file: string; color?: { file: string } };
type Meta = { regions: { wide: Region; detail: Region; fine: { color?: { file: string } } } };

export const TERRAIN_JSON = "/terrain/terrain.json";

/** What the first picture needs, in the order the scene asks for it. */
export const firstViewFiles = (meta: Meta) => {
  const { wide, detail, fine } = meta.regions;
  return [TERRAIN_JSON, wide.file, detail.file, wide.color?.file, detail.color?.file, fine.color?.file].filter((f): f is string => !!f);
};

/**
 * Resolves when the page's preload of `url` has finished (or failed), at
 * once if there was none (another page, or a browser that ignored it).
 * Never waits more than `cap` ms.
 */
export const preloaded = (url: string, cap = 15000): Promise<void> => {
  const abs = new URL(url, location.href).href;
  const link = [...document.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')].find((l) => l.href === abs);
  // Done already: its timing entry is written when it finishes.
  const finished = () => performance.getEntriesByName(abs, "resource").length > 0;
  if (!link || finished()) return Promise.resolve();
  return new Promise((resolve) => {
    // The entry is checked too: its load event may have gone by already.
    const poll = setInterval(() => finished() && done(), 100);
    const done = () => {
      clearTimeout(timer);
      clearInterval(poll);
      link.removeEventListener("load", done);
      link.removeEventListener("error", done);
      resolve();
    };
    const timer = setTimeout(done, cap);
    link.addEventListener("load", done);
    link.addEventListener("error", done);
  });
};
