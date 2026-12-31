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
// - A group that was saved has a copy of its pages apart (COPIES below), which
//   only a finished update replaces.
// Registered only in production builds (see src/app/OfflineSupport.tsx).

// Every file, and the pages as they were last visited. The name stays: the
// devices that saved with an earlier worker have hundreds of files in it.
const CACHE = "trivia-v1";
// What each "save" button keeps: one entry per finished save, a JSON with the
// texts of the group's pages and the names of all the files they need. The
// files themselves stay in CACHE, shared by the groups and by the versions, so
// an update downloads only what changed. An entry is written once and never
// changed: until the new one is whole, the old one is in force.
const COPIES = "trivia-copies-v1";
// Indexes: they name other files, so they belong to one version, as pages do.
const INDEXES = ["/terrain/terrain.json"];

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

const hrefOf = (path) => new URL(path, self.location.origin).href;
const pathOf = (request) => new URL(request.url).pathname;

// The copy in force of each group, the last one saved first. An entry that
// can't be read (the device went off while it was being written) doesn't
// count: the one before it is still there.
const copyKeys = async () =>
  (await (await caches.open(COPIES)).keys())
    .map((request) => {
      const [, , group, number] = pathOf(request).split("/");
      return { request, group, number: Number(number) };
    })
    .sort((a, b) => b.number - a.number);
const readCopies = async () => {
  const copies = new Map();
  try {
    const cache = await caches.open(COPIES);
    for (const { request, group } of await copyKeys()) {
      if (copies.has(group)) continue;
      try {
        const copy = await (await cache.match(request)).json();
        if (copy.texts && copy.files) copies.set(group, copy);
      } catch {}
    }
  } catch {}
  return copies;
};

// A page (or an index) of a saved copy. The home page is in both groups: the
// last one saved answers.
const fromCopies = async (path) => {
  for (const { texts } of (await readCopies()).values())
    if (texts[path]) return new Response(texts[path].body, { headers: { "Content-Type": texts[path].type } });
};

const networkFirst = async (event, request) => {
  try {
    return saveBehind(event, request, await fetch(request));
  } catch (error) {
    // The saved copy before the page as last visited: a visit may have been
    // cut before all its scripts arrived.
    if (request.mode === "navigate" || INDEXES.includes(pathOf(request))) {
      const kept = await fromCopies(pathOf(request));
      if (kept) return kept;
    }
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

  if (INDEXES.includes(url.pathname)) {
    // On a device with a saved copy, an index must be of the page's version:
    // both from the network, or both from the copy.
    event.respondWith(fromCopies(url.pathname).then((kept) => (kept ? networkFirst(event, request) : cacheFirst(event, request, true))));
  } else if (isImmutable(url) || isRefreshable(url)) {
    const full = request.headers.has("range") ? fullRequest(request) : request;
    event.respondWith(cacheFirst(event, full, isRefreshable(url)).then((response) => withRange(request, response)));
  } else {
    event.respondWith(networkFirst(event, request));
  }
});

// "Save": the page sends a list of files (the games, or the study tools).
// Nothing in force is touched until everything is here:
// 1. The pages are downloaded again (they may have changed) and held apart.
// 2. The files they need that aren't saved yet are added to CACHE.
// 3. All of them are looked for once more, and only then is the new copy
//    written, in one entry. From here on it is the one in force.
// 4. Then the files that nothing uses any more are deleted, and the old copy.
// Cut anywhere, the copy in force is whole; what was downloaded stays, and
// the next try goes on from there.

// The files of /_next/static/ that a page, script or stylesheet names. Scripts
// name the ones they load later (the map's renderer, the creative days), and
// stylesheets their fonts.
const filesNamedIn = (path, text) => {
  if (path.endsWith(".css"))
    return [...text.matchAll(/url\(["']?([^"')]+)/g)]
      .map(([, url]) => new URL(url, hrefOf(path)).pathname)
      .filter((file) => file.startsWith("/_next/static/"));
  if (path.endsWith(".js"))
    return (text.match(/static\/(?:chunks\/[\w.~-]+?\.(?:js|css)|media\/[\w.~-]+\.\w+)(?![\w.])/g) ?? []).map((file) => `/_next/${file}`);
  return text.match(/\/_next\/static\/[^"'\s)\\]+/g) ?? [];
};
const isPage = (path) => !path.startsWith("/_next/") && !/\.\w+$/.test(path);
const namesOthers = (path) => path.startsWith("/_next/static/chunks/") && /\.(js|css)$/.test(path);

// Everything the pages need at any depth, looked up in CACHE only: what is
// there and what isn't. (What a missing script would load isn't known.)
const lookUp = async (cache, pages) => {
  const used = new Set();
  const missing = new Set();
  const queue = pages.flatMap(([path, text]) => filesNamedIn(path, text));
  while (queue.length) {
    const path = queue.pop();
    if (used.has(path)) continue;
    used.add(path);
    const saved = await cache.match(path, { ignoreVary: true });
    if (!saved) missing.add(path);
    else if (namesOthers(path)) queue.push(...filesNamedIn(path, await saved.text()));
  }
  return { used, missing };
};

const savedHrefs = async (cache) => new Set((await cache.keys()).map((request) => request.url));
const groupOf = (list) => list.group ?? (list.pages.some((page) => page.startsWith("/estudio/")) ? "estudio" : "juegos");
// The build a page belongs to (src/app/layout.tsx).
const versionOf = (html) => /<html[^>]* data-version="([^"]+)"/.exec(html)?.[1];

// The group's pages and indexes as the network has them now.
const fetchTexts = async ({ pages, files }) => {
  const texts = {};
  for (const path of [...pages, ...files.filter((file) => INDEXES.includes(file))]) {
    const response = await fetch(path, { cache: "no-store" });
    if (!canSave(response)) throw new Error(`${path}: ${response.status}`);
    texts[path] = { body: await response.text(), type: response.headers.get("Content-Type") ?? "text/html; charset=utf-8" };
  }
  return texts;
};

const fetchFile = async (path) => {
  let response = await fetch(path);
  // A "not found" in the hashed folders may be the browser's own, kept for a
  // year (public/_headers): asked again past it, or no retry would ever work.
  if (!response.ok) response = await fetch(path, { cache: "reload" });
  if (!canSave(response)) throw new Error(`${path}: ${response.status}`);
  return response;
};

// Both buttons can be saving at once: what one is downloading is not unused.
const beingSaved = new Set();
// Copies are written and files deleted one at a time.
let turn = Promise.resolve();
const inTurn = (work) => {
  const mine = turn.then(work);
  turn = mine.catch(() => {});
  return mine;
};

// Puts a whole copy in force: one entry, read back before anything of the old
// one goes.
const writeCopy = async (group, copy) => {
  const cache = await caches.open(COPIES);
  // Numbered, not dated: the device's clock can be set back.
  const number = ((await copyKeys())[0]?.number ?? 0) + 1;
  const key = `/copies/${group}/${number}`;
  const body = JSON.stringify(copy);
  await cache.put(key, new Response(body, { headers: { "Content-Type": "application/json" } }));
  if ((await (await cache.match(key))?.text()) !== body) {
    await cache.delete(key);
    throw new Error("the copy was not written whole");
  }
};

// Deletes what no copy uses, and the group's older copies last: while one is
// there, the cleaning isn't finished (countMissing goes on with it).
const cleanUp = async (group, prune = []) => {
  const cache = await openCache();
  const copies = await readCopies();
  const texts = Object.assign({}, ...[...copies.values()].reverse().map((copy) => copy.texts));
  // The pages as last visited are now the saved ones: older ones would keep
  // their scripts from being deleted.
  for (const [path, { body, type }] of Object.entries(copies.get(group)?.texts ?? {}))
    await cache.put(path, new Response(body, { headers: { "Content-Type": type } }));

  const live = new Set(Object.keys(texts).map(hrefOf));
  for (const { files } of copies.values()) for (const path of files) live.add(hrefOf(path));
  for (const wanted of beingSaved) for (const path of wanted) live.add(hrefOf(path));
  // Pages visited but in no copy (the study tools, for somebody who saved only
  // the games) keep their scripts.
  const visited = [];
  for (const request of await cache.keys()) {
    const path = pathOf(request);
    if (!isPage(path) || texts[path]) continue;
    visited.push([path, await (await cache.match(request, { ignoreVary: true })).text()]);
  }
  for (const path of (await lookUp(cache, visited)).used) live.add(hrefOf(path));

  // Files the group's older copies named and the one in force doesn't.
  const former = new Set();
  const older = (await copyKeys()).filter((key) => key.group === group).slice(1);
  const copiesCache = await caches.open(COPIES);
  for (const { request } of older) {
    try {
      for (const path of (await (await copiesCache.match(request)).json()).files) former.add(hrefOf(path));
    } catch {}
  }
  // `prune`: folders of this group alone, where whatever isn't listed is an
  // old version.
  for (const request of await cache.keys()) {
    const path = pathOf(request);
    // A saved page opened with a query (?persona=…) leaves one more of itself.
    const again = isPage(path) && texts[path] && request.url.includes("?");
    const mayGo = again || path.startsWith("/_next/static/") || prune.some((folder) => path.startsWith(folder)) || former.has(request.url);
    if (mayGo && !live.has(request.url)) await cache.delete(request);
  }
  for (const { request } of older) await copiesCache.delete(request);
};

// After a save that failed: is there still a copy of the whole group?
const hasCopy = async (list) => {
  const copy = (await readCopies()).get(groupOf(list));
  return list.pages.every((page) => copy?.texts[page]);
};

const saveAll = async (list, report) => {
  const group = groupOf(list);
  const texts = await fetchTexts(list);
  // The page asking is of another build than the pages just downloaded: its
  // list of files is not theirs. It has to be opened again first.
  if (list.pages.some((page) => versionOf(texts[page].body) !== list.version)) return report({ type: "stale" });

  const cache = await openCache();
  const saved = await savedHrefs(cache);
  const wanted = new Set([...list.pages.flatMap((page) => filesNamedIn(page, texts[page].body)), ...list.files.filter((file) => !texts[file])]);
  beingSaved.add(wanted);
  try {
    let done = 0;
    let failed = 0;
    const queue = [...wanted];
    const worker = async () => {
      while (queue.length) {
        const path = queue.shift();
        try {
          let response = saved.has(hrefOf(path)) ? await cache.match(path, { ignoreVary: true }) : undefined;
          if (!response) {
            response = await fetchFile(path);
            await cache.put(path, namesOthers(path) ? response.clone() : response);
          }
          // What a script loads later can load others in turn (the map's scene
          // its WebGPU part): to any depth.
          if (namesOthers(path))
            for (const file of filesNamedIn(path, await response.text()))
              if (!wanted.has(file)) {
                wanted.add(file);
                queue.push(file);
              }
        } catch {
          failed++;
        }
        done++;
        report({ type: "progress", done, total: wanted.size });
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));

    if (!failed) {
      const now = await savedHrefs(cache);
      for (const path of wanted) if (!now.has(hrefOf(path))) failed++;
    }
    if (failed) return report({ type: "done", total: wanted.size, failed, kept: await hasCopy(list) });
    await inTurn(() => writeCopy(group, { version: list.version, texts, files: [...wanted] }));
    // The new copy is in force: a cleaning that fails is only space.
    await inTurn(() => cleanUp(group, list.prune)).catch(() => {});
    report({ type: "done", total: wanted.size, failed: 0 });
  } finally {
    beingSaved.delete(wanted);
  }
};

// How many of the group's files are not saved yet, the scripts of its pages
// included.
const countMissing = async (list) => {
  const group = groupOf(list);
  const cache = await openCache();
  const saved = await savedHrefs(cache);
  const notSaved = (paths) => [...paths].filter((path) => !saved.has(hrefOf(path)));
  const copy = (await readCopies()).get(group);
  const listed = notSaved([...list.pages, ...list.files]).length;
  // Never saved: no need to ask for the pages.
  if (!copy && listed) return listed;

  if (copy?.version && copy.version === list.version) {
    const missing = notSaved(copy.files).length;
    if (!missing && (await copyKeys()).filter((key) => key.group === group).length > 1) await inTurn(() => cleanUp(group, list.prune)).catch(() => {});
    return missing;
  }

  // The copy is of another version, or there is only what an earlier worker
  // saved: what do the pages of today need?
  let texts;
  try {
    texts = await fetchTexts(list);
  } catch {
    // No network: the copy is what will be used.
    return copy?.version ? notSaved(copy.files).length : listed;
  }
  const { missing } = await lookUp(cache, list.pages.map((page) => [page, texts[page].body]));
  for (const file of notSaved(list.files)) if (!texts[file]) missing.add(file);
  if (missing.size) return missing.size;
  // Nothing to download (a new build with the same files, or everything was
  // seen on a visit): the copy moves to the new pages by itself.
  let result;
  await saveAll(list, (message) => (result = message)).catch(() => {});
  return copy || result?.failed === 0 ? 0 : 1;
};

// A device that saved with an earlier worker has its pages in CACHE only, where
// the next visit writes over them. Each one that is whole becomes part of a
// copy (with no version, so an update is offered), without downloading
// anything. One being visited for the first time may not be whole yet: it is
// tried again the next time a page opens.
const takeOver = async ({ group, pages }) => {
  const copy = (await readCopies()).get(group);
  if (copy?.version) return;
  const cache = await openCache();
  const texts = { ...copy?.texts };
  const files = new Set(copy?.files);
  for (const path of [...pages, ...(group === "estudio" ? INDEXES : [])]) {
    if (texts[path]) continue;
    const response = await cache.match(path, { ignoreVary: true });
    if (!response) continue;
    const type = response.headers.get("Content-Type") ?? "text/html; charset=utf-8";
    const body = await response.text();
    const { used, missing } = await lookUp(cache, [[path, body]]);
    // The earlier workers never saved what is in media/ (fonts for rare
    // letters, a spare copy of the map's picture decoder): the page works
    // without it.
    if ([...missing].some(namesOthers)) continue;
    texts[path] = { body, type };
    for (const file of used) if (!missing.has(file)) files.add(file);
  }
  if (Object.keys(texts).length > Object.keys(copy?.texts ?? {}).length) await writeCopy(group, { texts, files: [...files] });
};

// The pages asking may be older than this worker (a saved copy opened without
// internet), so these messages keep their form.
self.addEventListener("message", (event) => {
  const { type, list, groups } = event.data ?? {};
  if (type === "take-over") {
    for (const group of groups) event.waitUntil(inTurn(() => takeOver(group)).catch(() => {}));
    return;
  }
  const port = event.ports[0];
  if (!port) return;
  if (type === "save-all") {
    event.waitUntil(
      saveAll(list, (message) => port.postMessage(message)).catch(async (error) =>
        port.postMessage({ type: "error", message: String(error), kept: await hasCopy(list) })
      )
    );
  } else if (type === "count-missing") {
    event.waitUntil(countMissing(list).then((missing) => port.postMessage({ type: "missing", missing })));
  }
});
