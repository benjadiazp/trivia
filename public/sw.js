// Service worker: lets the games run without internet once their files are
// saved (the "Guardar para jugar sin internet" button on the home page).
//
// - Pages and their data: network first, so a new deploy shows up right
//   away; the saved copy is used only when the network fails.
// - Files whose name changes with their content (/_next/static, /audio, the
//   map's models and height files, named with a hash): saved copy first,
//   they never change.
// - Sound effects, prize photos and terrain.json: saved copy first,
//   refreshed in the background.
// Registered only in production builds (see src/app/OfflineSupport.tsx).

const CACHE = "trivia-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Opened once while the worker runs, not again for each of a page's files.
let opened = null;
const openCache = () => (opened ??= caches.open(CACHE).catch((error) => {
  opened = null;
  throw error;
}));

const isImmutable = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  url.pathname.startsWith("/audio/") ||
  /^\/terrain\/.*\.[0-9a-f]{10}\.(bin|jpg)$/.test(url.pathname) ||
  // The map's models: named with a hash of their content too.
  // (Perf package 1: the cards baked offline are .ktx2.)
  /^\/models\/[^/]+-[0-9a-f]{12}\.(glb|bin|ktx2)$/.test(url.pathname);
const isRefreshable = (url) => url.pathname.startsWith("/sfx/") || url.pathname.startsWith("/prizes/") || url.pathname === "/terrain/terrain.json";

// Full responses only: a partial (206) answer can't be stored or sliced.
const canSave = (response) => response.status === 200 && response.type === "basic";
// Uses the response up: give it a clone if the page needs it too.
const save = async (request, response) => {
  if (canSave(response)) await (await openCache()).put(request, response);
};

// The answer goes to the page at once and its copy is written behind it. A
// copy that can't be written (the device's storage is full) must not cost the
// page a file that did arrive: one script failed that way left the map on
// «Cargando el mapa…» for good (2026-12-24). One copy at a time: a first visit
// to the map brings hundreds of files while it is being made.
let writing = Promise.resolve();
const saveBehind = (event, request, response) => {
  if (!canSave(response)) return response;
  const copy = response.clone();
  writing = writing.then(() => save(request, copy)).catch(() => {});
  event.waitUntil(writing);
  return response;
};

// Saved copies that can't be read count as not saved: the network is asked.
const fromCache = async (request) => {
  try {
    return await (await openCache()).match(request, { ignoreVary: true });
  } catch {
    return undefined;
  }
};

const networkFirst = async (event, request) => {
  try {
    return saveBehind(event, request, await fetch(request));
  } catch (error) {
    const saved = await fromCache(request);
    if (saved) return saved;
    // A page opened with a query (/estudio/mapa?persona=moises) is the same
    // page: the query is read in the browser. Only for page loads, since
    // other requests (?_rsc=…) differ by their query.
    if (request.mode === "navigate") {
      const bare = new URL(request.url);
      bare.search = "";
      const page = await fromCache(bare.href);
      if (page) return page;
    }
    throw error;
  }
};

const cacheFirst = async (event, request, refresh) => {
  const saved = await fromCache(request);
  if (saved) {
    if (refresh) event.waitUntil(fetch(request).then((response) => save(request, response)).catch(() => {}));
    return saved;
  }
  return saveBehind(event, request, await fetch(request));
};

// Audio elements ask for byte ranges. Answer them from the full saved file,
// so a recording plays the same from the cache as from the network.
const withRange = async (request, response) => {
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!range || response.status !== 200) return response;
  const body = await response.arrayBuffer();
  const size = body.byteLength;
  let start = range[1] === "" ? size - Number(range[2]) : Number(range[1]);
  let end = range[1] !== "" && range[2] !== "" ? Number(range[2]) : size - 1;
  start = Math.max(0, start);
  end = Math.min(end, size - 1);
  if (start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  return new Response(body.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": response.headers.get("Content-Type") ?? "application/octet-stream",
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
    },
  });
};

// The whole file, without the Range header, so it can be saved.
const fullRequest = (request) => new Request(request.url, { credentials: "same-origin" });

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js") return;

  if (isImmutable(url) || isRefreshable(url)) {
    const full = request.headers.has("range") ? fullRequest(request) : request;
    event.respondWith(cacheFirst(event, full, isRefreshable(url)).then((response) => withRange(request, response)));
  } else {
    event.respondWith(networkFirst(event, request));
  }
});

// "Save": the page sends a list of files (the games, or the study tools);
// the worker downloads the missing ones and reports progress. Pages are
// fetched again (they may have changed) along with the scripts and styles
// they use. `prune`: folders whose saved files not in the list are old
// versions, deleted (the games' recordings, the map's height files).
const pageAssets = (html) => [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) ?? [])];
// The chunks a page's scripts load later (the map's WebGPU renderer, the
// creative days): named inside those scripts, not in the page.
const lazyChunks = (js) => [...new Set(js.match(/static\/chunks\/[A-Za-z0-9_.-]+\.js/g) ?? [])].map((path) => `/_next/${path}`);

const saveAll = async ({ pages, files, prune = [] }, report) => {
  const cache = await openCache();
  let assets = [];
  for (const page of pages) {
    const response = await fetch(page, { cache: "no-store" });
    await save(page, response.clone());
    assets.push(...pageAssets(await response.text()));
  }
  const all = [...new Set([...assets, ...files])];
  // Drop old versions that are no longer used.
  const wanted = new Set(all.map((path) => new URL(path, self.location.origin).href));
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (prune.some((folder) => path.startsWith(folder)) && !wanted.has(request.url)) await cache.delete(request);
  }
  let done = 0;
  let failed = 0;
  const queue = [...all];
  const known = new Set(all);
  // The pages' own scripts: the chunks they load later are saved too.
  const scanned = new Set(assets.filter((path) => path.endsWith(".js")));
  const worker = async () => {
    while (queue.length) {
      const path = queue.shift();
      try {
        let saved = await cache.match(path);
        if (!saved) {
          const response = await fetch(path);
          if (!response.ok) throw new Error(String(response.status));
          await cache.put(path, response.clone());
          saved = response;
        }
        if (scanned.has(path))
          for (const chunk of lazyChunks(await saved.text()))
            if (!known.has(chunk)) {
              known.add(chunk);
              // A lazy chunk can load others in turn (the scene its WebGPU part).
              scanned.add(chunk);
              all.push(chunk);
              queue.push(chunk);
            }
      } catch {
        failed++;
      }
      done++;
      report({ type: "progress", done, total: all.length });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  report({ type: "done", total: all.length, failed });
};

// How many of the files are not saved yet.
const countMissing = async ({ pages, files }) => {
  const cache = await openCache();
  let missing = 0;
  for (const path of [...pages, ...files]) if (!(await cache.match(path, { ignoreVary: true }))) missing++;
  return missing;
};

self.addEventListener("message", (event) => {
  const port = event.ports[0];
  if (!port) return;
  const { type, list } = event.data ?? {};
  if (type === "save-all") {
    event.waitUntil(
      saveAll(list, (message) => port.postMessage(message)).catch((error) =>
        port.postMessage({ type: "error", message: String(error) })
      )
    );
  } else if (type === "count-missing") {
    event.waitUntil(countMissing(list).then((missing) => port.postMessage({ type: "missing", missing })));
  }
});
