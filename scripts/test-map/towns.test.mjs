import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { createTownCatalog, townKey } = await map("townCatalog.ts");
const { beginTownJob, claim, nextTowns, reconcileTowns, wanted } = await map("townJobs.ts");
const { createTownSites, townReach } = await map("townSites.ts");
const { createTownWorker } = await map("townWorkerClient.ts");
const { createTownModels } = await map("townModels.ts");
const { METER } = await map("units.ts");

function terrain() {
  const ground = { ultra: new Map(), fine: new Map(), ahead: { ultra: new Map(), fine: new Map() }, relief: 1 };
  const roads = { key: "old", list: [] };
  const ctx = {
    project: (lat, lon) => [lon, -lat],
    unproject: (x, z) => [-z, x],
    centerOf: () => [0, 0],
    nearRelief: 0.25,
    ground: () => ground,
    roads: () => roads,
    waterAt: () => false,
    work: { fail: assert.fail },
    padsKept: (pads) => pads,
  };
  const sites = createTownSites(ctx, 160, () => {});
  return { ctx, ground, roads, sites };
}

const plan = { id: "a", key: "a|1", era: { walls: [] } };
const tile = () => ({ grid: { lat: [-1, 1], lon: [-1, 1] }, base: new Float32Array([7, 13]) });

test("a researched plan wins over a generated one until the city falls", () => {
  const { ctx } = terrain();
  const place = { id: "jerusalen", lat: 31.78, lon: 35.23, israel: true };
  ctx.centerOf = (id) => id === place.id ? [place.lat, place.lon] : undefined;
  const catalog = createTownCatalog(ctx, [place], 2);
  const at = (year) => catalog.forYear(year).map((town) => town.era.id);
  assert.deepEqual(at(-1000), ["salomon"]);
  assert.deepEqual(at(69), ["siglo-primero"]);
  assert.deepEqual(at(70), ["ruins-burned"]);
});

test("town keys account for building and wall dates, guards and approach roads", () => {
  const era = { id: "town", inner: [{ from: 18 }], buildings: [{ id: "house", from: 20, until: 30 }] };
  const key = (year, road = "A") => townKey("a", era, year, road);
  assert.equal(key(30), key(31));
  assert.notEqual(key(-64), key(-63));
  assert.notEqual(key(17), key(18));
  assert.notEqual(key(19), key(20));
  assert.notEqual(key(29), key(30));
  assert.notEqual(key(30), key(30, "B"));
});

test("plan reuse is bounded by the configured number of recent highway layouts", () => {
  const { ctx, roads } = terrain();
  ctx.centerOf = () => undefined;
  const village = { id: "belen", lat: 31.7, lon: 35.2, israel: true, open: "village" };
  const catalog = createTownCatalog(ctx, [village], 2);
  const read = (route) => {
    roads.key = route;
    const [town] = catalog.forYear(30);
    catalog.pruneGenerated();
    return town.era;
  };
  const first = read("A");
  read("B");
  assert.equal(read("A"), first);
  read("B");
  read("C");
  const regenerated = read("A");
  assert.notEqual(regenerated, first);
  assert.deepEqual(regenerated, first);
});

test("an interrupted build resumes once, cancelling only obsolete work", () => {
  const unpack = { id: "b", key: "b|1" };
  const fresh = { id: "c", key: "c|2" };
  const list = [plan, unpack, fresh];
  const previous = { year: 30, since: 7, done: new Map(), old: new Map(), current: { todo: plan } };
  const cancelled = [];
  const unpacking = new Map([
    [{ cancel: () => assert.fail("still wanted") }, unpack],
    [{ cancel: () => cancelled.push("c") }, { id: "c", key: "c|1" }],
  ]);
  const plans = reconcileTowns(list, previous, new Map(), () => true, () => false);
  const job = beginTownJob(plans, 30, previous, unpacking);
  assert.equal(job.current, previous.current);
  assert.equal(job.since, 7);
  assert.deepEqual(cancelled, ["c"]);
  assert.equal(unpacking.size, 1);
  assert.deepEqual(job.todo, [fresh]);
  assert.ok(claim(job.todo, fresh));
  assert.ok(!claim(job.todo, fresh));
  assert.ok(wanted(job, fresh));
  job.done.set("c", fresh);
  assert.ok(!wanted(job, fresh));
});

test("an early swap keeps distant towns and lets nearby ones wait for exact ground", () => {
  const far = { id: "b", key: "b|new" };
  const visible = [{ id: "a", key: "a|old" }, { id: "b", key: "b|old" }];
  const old = { ...plan, exact: false };
  const previous = { done: new Map([["a", old]]), old: new Map() };
  const cache = new Map(visible.map((b) => [b.id, b]));
  const plans = reconcileTowns([plan, far], previous, cache, () => true, () => false);
  assert.deepEqual(plans.todo, [plan, far]);
  const job = beginTownJob(plans, 30, null, new Map());
  assert.deepEqual(nextTowns(job, true, visible, cache), visible);
  job.since -= 8100;
  assert.deepEqual(nextTowns(job, true, visible, cache), [old, visible[1]]);
  const exact = { ...old, exact: true };
  job.done.set("a", exact);
  assert.deepEqual(nextTowns(job, true, visible, cache), [exact, visible[1]]);
});

test("worker and inline builds distinguish staged tiles from visible terrain", () => {
  const { ctx, ground, sites } = terrain();
  assert.equal(townReach(plan, ctx.project, ctx.centerOf).maxX, 400 * METER);
  ground.ahead.fine.set("a", tile());
  const town = { center: [0, 0] };
  assert.equal(sites.groundFor(plan).tiles.size, 0);
  sites.settleBuilt(town, plan, { epoch: sites.epoch, tiles: new Set(["fine/a"]) });
  assert.equal(town.exact, true);
  assert.equal(sites.waitingForTiles([town]), true);
  ground.fine.set("a", ground.ahead.fine.get("a"));
  ground.ahead.fine.clear();
  assert.equal(sites.waitingForTiles([town]), false);
  assert.equal(sites.needsPlacement(town, ctx.nearRelief), false);
});

test("pads for the next build do not alter the standing town before the swap", () => {
  const { ctx, sites } = terrain();
  let visible;
  ctx.keepPads = (pads) => { visible = pads; };
  const old = { id: "a", pads: [{ y: 8 }] };
  sites.showPads([old], false);
  sites.stagePads("a", [{ y: 4 }]);
  sites.showPads([old], true);
  assert.equal(visible.get("a")[0].y, 8);
  assert.equal(new Map(sites.pads()).get("a")[0].y, 16);
  sites.showPads([], false);
  assert.equal(sites.pads().length, 0);
});

test("a town stood between a tile's arrival and its news is stood again on the new ground", () => {
  const { ground, sites } = terrain();
  const town = { models: [{ position: { x: 0, y: 0, z: 0 } }], modelOff: [0], blocks: [], houses: [], streets: [], exits: [], center: [0, 0] };
  sites.settleBuilt(town, plan, sites.groundFor(plan));
  const stand = (height) => {
    const g = sites.regroundOne(town, [], 1, () => height);
    let step = g.next();
    while (!step.done) step = g.next();
    step.value();
  };
  stand(8);
  // The finer tile is drawn; the towns hear of it a moment later.
  ground.fine.set("a", tile());
  stand(20);
  assert.equal(town.models[0].position.y, 20);
  const news = [{ min: { x: -1, z: -1 }, max: { x: 1, z: 1 } }];
  sites.update(news, news, new Map([["a", town]]), null, () => false);
  assert.equal(sites.needsPlacement(town, 1), false);
});

test("zoom reuses full heights, and a new tile during sampling prevents stale reuse", () => {
  const { sites } = terrain();
  const town = { models: Array.from({ length: 64 }, () => ({ position: { x: 0, y: 0, z: 0 } })), modelOff: Array(64).fill(1), blocks: [], houses: [], streets: [], exits: [], center: [0, 0] };
  let samples = 0;
  const sample = () => { samples++; return 8; };
  const first = sites.regroundOne(town, [], 1, sample);
  assert.equal(first.next().done, false);
  sites.update(undefined, undefined, new Map(), null, () => false);
  const move = first.next().value;
  assert.equal(town.models[0].position.y, 0);
  move();
  assert.equal(town.models[0].position.y, 9);
  assert.ok(sites.needsPlacement(town, 1));
  const second = sites.regroundOne(town, [], 0.5, sample);
  second.next();
  second.next().value();
  assert.equal(samples, 128);
  sites.regroundOne(town, [], 0.25, sample).next().value();
  assert.equal(town.models[0].position.y, 3);
  assert.equal(samples, 128);
});

function replaceGlobal(t, key, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key);
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, key, previous);
    else delete globalThis[key];
  });
  globalThis[key] = value;
}

function clientFixture(t) {
  const { ctx, sites, ground } = terrain();
  const posted = [];
  const received = [];
  const retried = [];
  let worker, timeout;
  // The constructor chosen by bundledWorker receives a module URL in Node.
  replaceGlobal(t, "Worker", class {
    constructor() { worker = this; }
    postMessage(message) { posted.push(message); }
    terminate() { this.terminated = true; }
  });
  replaceGlobal(t, "window", { setTimeout(fn) { timeout = fn; return 0; } });
  const client = createTownWorker(ctx, sites, {
    note() {},
    receive: (request) => received.push(request.todo),
    retry: (town) => retried.push(town),
  });
  client.start([], []);
  return {
    client, posted, received, retried, ground, worker, timeout,
    reply: (data) => worker.onmessage({ data }),
    send: (town) => client.send(town, 30, false, false, []),
  };
}

test("cancelled worker replies cannot replace the next town or discard shared tiles", (t) => {
  const { client, posted, received, ground, worker, send, reply } = clientFixture(t);
  const next = { ...plan, id: "b" };
  const fine = tile();
  ground.fine.set("k", fine);
  send(plan);
  const first = posted.at(-1);
  assert.notEqual(first.add[0].base.buffer, fine.base.buffer);
  client.cancelBuild();
  assert.deepEqual(posted.at(-1), { type: "cancel", seq: first.seq });
  send(next);
  const second = posted.at(-1);
  assert.deepEqual(second.add, []);
  reply({ type: "built", seq: first.seq, data: { id: plan.id } });
  assert.equal(client.pending, next);
  reply({ type: "built", seq: second.seq, data: { id: next.id } });
  assert.deepEqual(received, [next]);
  assert.equal(client.pending, undefined);
  ground.fine.clear();
  send(plan);
  assert.deepEqual(posted.at(-2), { type: "drop", ids: ["fine/k"] });
  client.dispose();
  assert.ok(worker.terminated);
  reply({ type: "built", seq: posted.at(-1).seq, data: { id: plan.id } });
  assert.deepEqual(received, [next]);
});

test("a silent worker falls back once and can recover after a delayed ready message", (t) => {
  const { client, send, timeout, retried, reply } = clientFixture(t);
  send(plan);
  timeout();
  timeout();
  assert.deepEqual(retried, [plan]);
  assert.equal(client.available, false);
  assert.equal(client.pending, undefined);
  reply({ type: "ready" });
  assert.equal(client.available, true);
  client.dispose();
});

test("house models are requested by frequency, preserving order within a group", () => {
  const list = [];
  const models = createTownModels((copies) => {
    list.push(...copies);
    return () => false;
  });
  const town = { models: ["house-b", "house-a", "house-c", "house-a", "house-a"].map((model, id) => ({ model, id })) };
  models.bringTown(town);
  assert.deepEqual(list.map((m) => m.id), [1, 3, 4, 0, 2]);
  assert.equal(models.ready(town), false);
  assert.ok(models.housesReady(town, (ids) => ids.has("house-a")));
  assert.ok(!models.housesReady(town, (ids) => !ids.has("house-a")));
});

test("a delayed renderer callback cannot display a different swap or revive a closed map", (t) => {
  replaceGlobal(t, "window", { setTimeout: () => 0 });
  const events = [];
  const models = createTownModels(undefined, () => [], () => 1, () => events.push("resume"));
  const callbacks = [];
  models.onModels((list, relief, shown) => callbacks.push(shown));
  const submit = (label) => models.submit({ built: [], models: [], relief: 1, show: () => events.push(label) });
  submit("first");
  models.showComing();
  submit("second");
  callbacks[0]();
  assert.deepEqual(events, ["first", "resume"]);
  callbacks[1]();
  callbacks[1]();
  submit("third");
  models.dispose();
  callbacks[2]();
  assert.deepEqual(events, ["first", "resume", "second", "resume"]);
});
