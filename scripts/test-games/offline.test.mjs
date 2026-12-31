import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// The service worker (public/sw.js) in a browser made of maps: a cache whose
// writes can fail, a site that can be deployed again and a network that can go.

const SITE = "https://juegos.test";
const source = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
const hrefOf = (request) => new URL(typeof request === "string" ? request : request.url, SITE).href;

class Dead extends Error {}

function device() {
  const stores = new Map();
  const d = {
    stores,
    site: {}, // path → text
    online: true,
    broken: new Set(), // paths that never arrive
    fetched: [],
    steps: 0, // what the worker did to the caches or the network
    dieAt: Infinity, // the worker stops for good at this step
    fullAt: Infinity, // no room in the caches from this step on
  };
  const step = (writes) => {
    d.steps++;
    if (d.steps >= d.dieAt) throw new Dead("the worker is gone");
    if (writes && d.steps >= d.fullAt) throw new Error("QuotaExceededError");
  };
  const cacheOf = (store) => ({
    match: async (request) => {
      step();
      const saved = store.get(hrefOf(request));
      return saved && response(saved.body, saved.type);
    },
    put: async (request, answer) => {
      const body = await answer.text();
      step(true);
      store.set(hrefOf(request), { body, type: answer.headers.get("Content-Type") });
    },
    delete: async (request) => (step(), store.delete(hrefOf(request))),
    keys: async () => (step(), [...store.keys()].map((url) => ({ url }))),
  });
  const response = (body, type, status = 200) => {
    const made = new Response(body, { status, headers: { "Content-Type": type } });
    // Node's own can't be told where they come from.
    Object.defineProperty(made, "type", { value: "basic" });
    const clone = made.clone.bind(made);
    made.clone = () => Object.defineProperty(clone(), "type", { value: "basic" });
    return made;
  };
  const fetch = async (request) => {
    step();
    const url = new URL(hrefOf(request));
    if (!d.online || d.broken.has(url.pathname)) throw new TypeError("Failed to fetch");
    d.fetched.push(url.pathname);
    const body = d.site[url.pathname];
    return body === undefined ? response("not found", "text/html", 404) : response(body, /\.\w+$/.test(url.pathname) ? "text/plain" : "text/html");
  };
  // Each worker starts with an empty memory, on the same caches.
  d.start = (code = source) => {
    d.steps = 0;
    const listeners = {};
    const self = { addEventListener: (type, on) => (listeners[type] = on), skipWaiting() {}, clients: { claim() {} }, location: { origin: SITE } };
    const caches = {
      open: async (name) => {
        step();
        if (!stores.has(name)) stores.set(name, new Map());
        return cacheOf(stores.get(name));
      },
    };
    vm.runInNewContext(code, { self, caches, fetch, URL, Response, Request, Set, Map, Promise, console });
    d.listeners = listeners;
  };
  d.send = async (data) => {
    const said = [];
    const waiting = [];
    d.listeners.message({ data, ports: [{ postMessage: (message) => said.push(message) }], waitUntil: (p) => waiting.push(p) });
    await Promise.allSettled(waiting);
    return said.at(-1);
  };
  d.get = async (path, mode = "cors") => {
    const waiting = [];
    let answer;
    d.listeners.fetch({
      request: { method: "GET", url: SITE + path, mode, headers: new Headers(), credentials: "same-origin" },
      respondWith: (p) => (answer = p),
      waitUntil: (p) => waiting.push(p),
    });
    const body = await (await answer).text();
    await Promise.allSettled(waiting);
    return body;
  };
  return d;
}

// A build: pages with a script each, which loads another later, a stylesheet
// with a font, recordings, and the map's index with a tile.
const build = (n, { stamp = `b${n}` } = {}) => {
  const page = (name) => `<html lang="es" data-version="${stamp}"><script src="/_next/static/chunks/${name}-${n}.js"></script><link href="/_next/static/chunks/style.css">`;
  const site = {
    "/": page("home"),
    "/trivia": page("trivia"),
    "/estudio/mapa": page("mapa"),
    "/_next/static/chunks/style.css": "@font-face{src:url(../media/letra.woff2)}",
    "/_next/static/media/letra.woff2": "font",
    "/_next/static/media/letra-spare.js": "spare",
    "/audio/trivia/same.mp3": "same",
    [`/audio/trivia/new-${n}.mp3`]: `voice ${n}`,
    "/terrain/terrain.json": `index ${n}`,
    [`/terrain/tile-${n}.bin`]: `tile ${n}`,
  };
  for (const name of ["home", "trivia", "mapa"]) {
    site[`/_next/static/chunks/${name}-${n}.js`] = `load("static/chunks/${name}-later-${n}.js");spare("/_next/static/media/letra-spare.js")`;
    site[`/_next/static/chunks/${name}-later-${n}.js`] = `later ${n}`;
  }
  return {
    site,
    juegos: { group: "juegos", version: stamp, pages: ["/", "/trivia"], files: ["/audio/trivia/same.mp3", `/audio/trivia/new-${n}.mp3`], prune: ["/audio/trivia/"] },
    estudio: { group: "estudio", version: stamp, pages: ["/", "/estudio/mapa"], files: ["/terrain/terrain.json", `/terrain/tile-${n}.bin`], prune: ["/terrain/"] },
  };
};
const one = build(1);
const two = build(2);

const save = (d, list) => d.send({ type: "save-all", list });
const count = async (d, list) => (await d.send({ type: "count-missing", list })).missing;

// Opens a page without network, with all it loads, and says which version it is.
const openOffline = async (d, path, versions = [one, two]) => {
  const was = d.online;
  d.online = false;
  try {
    const html = await d.get(path, "navigate");
    const n = versions.findIndex((v) => v.site[path] === html);
    assert.notEqual(n, -1, `${path} is of no version`);
    const { site, juegos, estudio } = versions[n];
    const name = path === "/" ? "home" : path.split("/").at(-1);
    const files = Object.keys(site).filter((file) => file.includes(`/${name}-`) || file.includes("letra") || file.includes("style"));
    if (path !== "/") files.push(...(path === "/trivia" ? juegos : estudio).files);
    for (const file of files) assert.equal(await d.get(file), site[file], `${file} for ${path}`);
    return n + 1;
  } finally {
    d.online = was;
  }
};

const savedOne = async () => {
  const d = device();
  d.site = one.site;
  d.start();
  assert.equal((await save(d, one.juegos)).failed, 0);
  assert.equal((await save(d, one.estudio)).failed, 0);
  d.fetched = [];
  return d;
};
const names = (d) => [...d.stores.get("trivia-v1").keys()].map((url) => url.slice(SITE.length));

test("a saved group opens without network, fonts and late scripts included", async () => {
  const d = await savedOne();
  for (const page of ["/", "/trivia", "/estudio/mapa"]) assert.equal(await openOffline(d, page), 1);
  assert.equal(await count(d, one.juegos), 0);
});

test("an update downloads only what changed, takes over and leaves nothing old", async () => {
  const d = await savedOne();
  d.site = two.site;
  assert.ok((await count(d, two.juegos)) > 0);
  assert.equal(await openOffline(d, "/trivia"), 1); // asking changes nothing
  d.fetched = [];
  assert.equal((await save(d, two.juegos)).failed, 0);
  assert.ok(!d.fetched.includes("/audio/trivia/same.mp3"));
  assert.ok(!d.fetched.includes("/_next/static/media/letra.woff2"));
  assert.equal(await openOffline(d, "/trivia"), 2);
  assert.equal(await count(d, two.juegos), 0);
  // The other group is still of the first version, and whole.
  assert.equal(await openOffline(d, "/estudio/mapa"), 1);
  assert.ok(!names(d).includes("/audio/trivia/new-1.mp3"));
  assert.ok(!names(d).includes("/_next/static/chunks/trivia-1.js"));

  assert.equal((await save(d, two.estudio)).failed, 0);
  assert.equal(await openOffline(d, "/estudio/mapa"), 2);
  assert.deepEqual(names(d).filter((name) => name.includes("-1")), []);
  assert.equal(d.stores.get("trivia-copies-v1").size, 2);
});

test("a new script alone counts as missing", async () => {
  const d = await savedOne();
  d.site = two.site;
  const list = { ...one.juegos, version: "b2" }; // the same recordings
  assert.ok((await count(d, list)) >= 2);
});

test("the worker stopped at any step of an update leaves a whole copy", async () => {
  const whole = await savedOne();
  whole.site = two.site;
  whole.start();
  await save(whole, two.juegos);
  const total = whole.steps;
  assert.ok(total > 30);
  const seen = new Set();
  for (let at = 1; at <= total; at++) {
    const d = await savedOne();
    d.site = two.site;
    d.start();
    d.dieAt = at;
    await save(d, two.juegos);
    d.dieAt = Infinity;
    d.start();
    const version = await openOffline(d, "/trivia");
    assert.equal(await openOffline(d, "/"), version, `step ${at}`);
    assert.equal(await openOffline(d, "/estudio/mapa"), 1, `step ${at}`);
    seen.add(version);
    // The next try finishes it, cleaning included.
    d.site = two.site;
    if (await count(d, two.juegos)) assert.equal((await save(d, two.juegos)).failed, 0);
    assert.equal(await openOffline(d, "/trivia"), 2);
    assert.deepEqual(names(d).filter((name) => /trivia.*-1/.test(name)), [], `step ${at}`);
  }
  assert.deepEqual([...seen], [1, 2]);
});

test("a full device, or a file that never arrives, leaves the old copy", async () => {
  const whole = await savedOne();
  whole.site = two.site;
  whole.start();
  await save(whole, two.juegos);
  for (let at = 1; at <= whole.steps; at++) {
    const d = await savedOne();
    d.site = two.site;
    d.start();
    d.fullAt = at;
    const said = await save(d, two.juegos);
    d.fullAt = Infinity;
    d.start();
    const version = await openOffline(d, "/trivia");
    assert.equal(await openOffline(d, "/"), version);
    if (said.type !== "done" || said.failed) {
      assert.equal(version, 1);
      assert.equal(said.kept, true);
    } else assert.equal(version, 2);
  }
  for (const file of ["/trivia", "/_next/static/chunks/trivia-later-2.js", "/audio/trivia/new-2.mp3"]) {
    const d = await savedOne();
    d.site = two.site;
    d.broken.add(file);
    const said = await save(d, two.juegos);
    assert.ok(said.type === "error" || said.failed > 0);
    assert.equal(said.kept, true);
    assert.equal(await openOffline(d, "/trivia"), 1);
  }
});

test("an entry cut while it was being written doesn't count", async () => {
  const d = await savedOne();
  d.stores.get("trivia-copies-v1").set(`${SITE}/copies/juegos/99`, { body: '{"texts":{"/triv', type: "application/json" });
  assert.equal(await openOffline(d, "/trivia"), 1);
});

test("a visit cut half way doesn't touch the saved copy", async () => {
  const d = await savedOne();
  d.site = two.site;
  assert.equal(await d.get("/trivia", "navigate"), two.site["/trivia"]); // network first
  assert.equal(await openOffline(d, "/trivia"), 1); // its scripts never came
});

test("the map's index is of the same version as its page", async () => {
  const d = await savedOne();
  d.site = two.site;
  assert.equal(await d.get("/terrain/terrain.json"), "index 2");
  assert.equal(await openOffline(d, "/estudio/mapa"), 1); // index 1, with its tile
});

test("a page left open since before a deploy can't save its old list", async () => {
  const d = await savedOne();
  d.site = two.site;
  assert.equal((await save(d, one.juegos)).type, "stale");
  assert.equal(await openOffline(d, "/trivia"), 1);
});

test("a new build with the same files moves the copy by itself", async () => {
  const d = await savedOne();
  const again = build(1, { stamp: "other" });
  d.site = again.site;
  assert.equal(await count(d, again.juegos), 0);
  assert.deepEqual([...new Set(d.fetched)], ["/", "/trivia"]);
  assert.equal(await openOffline(d, "/trivia", [one, again]), 2);
});

test("without network the count is of the copy, not of today's list", async () => {
  const d = await savedOne();
  d.online = false;
  assert.equal(await count(d, two.juegos), 0);
  // The home page of an earlier build, opened from its copy: no group, no version.
  const { pages, files, prune } = one.juegos;
  assert.equal(await count(d, { pages, files, prune }), 0);
});

test("never saved: visits are kept as before, and nothing is a copy", async () => {
  const d = device();
  d.site = one.site;
  d.start();
  await d.get("/trivia", "navigate");
  assert.equal(await count(d, one.juegos), 3); // the home page and the two recordings
  assert.equal(await d.get("/terrain/terrain.json"), "index 1");
  d.site = two.site;
  assert.equal(await d.get("/terrain/terrain.json"), "index 1"); // saved first…
  assert.equal(await d.get("/terrain/terrain.json"), "index 2"); // …refreshed behind
  d.online = false;
  assert.equal(await d.get("/trivia", "navigate"), one.site["/trivia"]);
  assert.equal(d.stores.get("trivia-copies-v1")?.size ?? 0, 0);
});

// A device that saved both groups with the earlier worker: everything in one
// cache, the fonts' files left out.
const earlier = () => {
  const d = device();
  const store = new Map(
    Object.entries(one.site)
      .filter(([path]) => !path.includes("letra"))
      .map(([path, body]) => [SITE + path, { body, type: "text/html" }])
  );
  store.set(`${SITE}/_next/static/chunks/older-0.js`, { body: "from two deploys ago", type: "text/plain" });
  d.stores.set("trivia-v1", store);
  d.site = two.site;
  d.start();
  return d;
};
const groups = [one.juegos, one.estudio].map(({ group, pages }) => ({ group, pages }));

test("what an earlier worker saved is taken over without downloading it", async () => {
  const d = earlier();
  await d.send({ type: "take-over", groups });
  assert.deepEqual(d.fetched, []);
  for (const [group, texts] of [["juegos", ["/", "/trivia"]], ["estudio", ["/", "/estudio/mapa", "/terrain/terrain.json"]]]) {
    const [, copy] = [...d.stores.get("trivia-copies-v1")].find(([key]) => key.includes(group));
    assert.deepEqual(Object.keys(JSON.parse(copy.body).texts).sort(), texts);
  }
  // A visit to the new version, cut before its scripts came.
  await d.get("/trivia", "navigate");
  d.online = false;
  assert.equal(await d.get("/trivia", "navigate"), one.site["/trivia"]);
  assert.equal(await d.get("/_next/static/chunks/trivia-later-1.js"), "later 1");
  d.online = true;

  assert.ok((await count(d, two.juegos)) > 0);
  d.fetched = [];
  assert.equal((await save(d, two.juegos)).failed, 0);
  assert.ok(!d.fetched.includes("/audio/trivia/same.mp3"));
  assert.equal((await save(d, two.estudio)).failed, 0);
  assert.equal(await openOffline(d, "/trivia"), 2);
  assert.deepEqual(names(d).filter((name) => /-[01]\./.test(name)), []);
  assert.equal(d.stores.get("trivia-copies-v1").size, 2);
});

test("an earlier save of today's files needs only what it left out", async () => {
  const d = earlier();
  d.site = one.site;
  await d.send({ type: "take-over", groups });
  assert.equal(await count(d, one.juegos), 2);
  d.fetched = [];
  await save(d, one.juegos);
  assert.deepEqual(d.fetched.filter((path) => path.includes(".")).sort(), ["/_next/static/media/letra-spare.js", "/_next/static/media/letra.woff2"]);
});
