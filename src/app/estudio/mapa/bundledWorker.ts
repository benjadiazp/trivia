/**
 * A worker owns the URL for its script until it starts, fails or is
 * terminated before it answers. Navigating home keeps the document alive,
 * so the browser would otherwise keep every visit's scripts.
 */
export function blobWorker(program: string): Worker {
  let url = URL.createObjectURL(new Blob([program], { type: "text/javascript" }));
  const release = () => {
    if (url) URL.revokeObjectURL(url);
    url = "";
  };
  // Resolve Worker here. Server rendering and the map's Node checks have
  // no Worker global when they load this module.
  try {
    class ScriptWorker extends Worker {
      override terminate() {
        release();
        super.terminate();
      }
    }
    const worker = new ScriptWorker(url);
    worker.addEventListener("message", release, { once: true });
    worker.addEventListener("error", release, { once: true });
    return worker;
  } catch (err) {
    release();
    throw err;
  }
}

/**
 * A bundled worker started from a Blob (towns.ts found why, package 3). The
 * bundler's own way (a shared entry script, `turbopack-worker-….js#params=…`,
 * that reads which chunks to load from its URL's fragment) ran the wrong
 * worker: a second worker made that way started the first one's code
 * (masonry's), so the ground's painting worker never answered. So the
 * bundler is asked for the worker as usual, with a stand-in Worker that only
 * keeps the URL it is given; the chunk list is read from it and loaded by a
 * few lines of our own (the entry's own steps) in a Blob worker. The chunks
 * are the same files, named by their content.
 *
 * `make` must hold the literal `new Worker(new URL("./x.worker.ts",
 * import.meta.url), { type: "module" })`, which is how the bundler finds it.
 */
export function bundledWorker(make: () => void): Worker {
  let asked = "";
  const Real = globalThis.Worker;
  class Keep {
    constructor(url: string | URL) {
      asked = String(url);
    }
  }
  (globalThis as { Worker: unknown }).Worker = Keep;
  try {
    make();
  } finally {
    (globalThis as { Worker: unknown }).Worker = Real;
  }
  const at = asked.indexOf("#params=");
  // Not the bundler's entry (another bundler, the dev server): as it is.
  if (at < 0) return new Real(asked, { type: "module" });
  const params = decodeURIComponent(asked.slice(at + 8));
  const program = `(() => {
    const i = ${params};
    const origin = ${JSON.stringify(location.origin)};
    const t = Array.isArray(i[0]) ? i[0] : [];
    const n = (k) => (typeof i[k] === "string" ? i[k] : "");
    // Built for release, the first chunk is the runtime, which knows its own
    // name and goes last. Under \`npm run dev\` every chunk takes its name from
    // the list, in turn: with the first left out each took the next one's and
    // the last had none ("reading 'replace'" of undefined).
    const a = ${process.env.NODE_ENV === "production"} && t.length > 0 ? t.shift() : undefined;
    // The page's modules may ask window (memory.ts reads window.screen):
    // \`typeof window\` checks are compiled away in the page's bundle.
    self.window = self;
    self.screen = ${JSON.stringify({ width: screen.width, height: screen.height })};
    Object.assign(self, { TURBOPACK_NEXT_CHUNK_URLS: t, TURBOPACK_ASSET_SUFFIX: n(1), TURBOPACK_CHUNK_BASE_PATH: n(2), NEXT_DEPLOYMENT_ID: n(3), NEXT_CLIENT_ASSET_SUFFIX: n(4) });
    const urls = t.map((u) => new URL(u, origin).toString());
    t.reverse();
    if (a) urls.push(new URL(a, origin).toString());
    importScripts(...urls);
  })();`;
  return blobWorker(program);
}
