import assert from "node:assert/strict";
import test from "node:test";
import { EventDispatcher, Mesh, PerspectiveCamera, Vector2, Vector3, Vector4 } from "three";
import { map } from "../map-imports.mjs";

const { createSceneNavigation, pointOnGround, searchDistance } = await map("sceneNavigation.ts");
const { createSceneRoutes } = await map("sceneRoutes.ts");
const { createScenePacing } = await map("scenePacing.ts");
const { createTownSoil } = await map("townSoil.ts");
const { createStoryPrefetch } = await map("storyPrefetch.ts");
const { terrainMath } = await map("terrain.ts");
const { METER, NEAR_RELIEF } = await map("units.ts");

test("the scene and town worker share coordinates and near relief", () => {
  const grid = { lon: [0, 50], lat: [20, 40], width: 2, height: 2 };
  const m = terrainMath({ midLat: 32, regions: { wide: grid, detail: grid } }, new Int16Array(4), new Int16Array(4));
  for (const [lat, lon] of [[31.7767, 35.2335], [32.824, 35.51], [0, 0], [38, 15]]) {
    const [la, lo] = m.unproject(...m.project(lat, lon));
    assert.ok(Math.abs(lat - la) < 1e-10 && Math.abs(lon - lo) < 1e-10);
  }
  assert.ok(Math.abs(m.yOf(100) * NEAR_RELIEF - 150 * METER) < 1e-10);
});

test("route names update independently, geometry follows relief and retired draws are disposed", () => {
  const points = new Map([["a", new Vector3()], ["b", new Vector3(2, 0, 3)], ["c", new Vector3(5, 0, 8)]]);
  let builds = 0;
  let released = 0;
  let labels;
  const routes = createSceneRoutes(points, (geometry) => {
    builds++;
    const mesh = new Mesh(geometry);
    mesh.material.addEventListener("dispose", () => released++);
    geometry.addEventListener("dispose", () => released++);
    return mesh;
  }, (names) => { labels = names; });
  const r = { id: "voyage", points: ["a", "unknown", "a", "b", "c"], color: "#fff", name: "Viaje", visibleSegments: 2, emphasis: false };
  routes.setRoutes([r]);
  const pairs = labels[0].ends();
  assert.equal(pairs.length, 32 * 6);
  routes.setRoutes([{ ...r, recent: 30 }]);
  assert.equal(builds, 1);
  assert.equal(labels[0].recent, 30);
  assert.equal(labels[0].ends(), pairs);
  points.get("b").y = 7;
  routes.reground();
  assert.ok(Math.abs(pairs.at(-2) - 7.15) < 1e-5);
  assert.ok(routes.group.children[0].geometry.boundingBox.max.y > 7);
  routes.setRoutes([{ ...r, visibleSegments: 3 }]);
  assert.equal(labels[0].ends().length, 64 * 6);
  routes.setRoutes([{ ...r, visibleSegments: 3, emphasis: true, name: undefined }]);
  assert.equal(builds, 3);
  assert.deepEqual(labels, []);
  routes.setRoutes([]);
  routes.dispose();
  assert.equal(released, 6);
  assert.equal(routes.group.children.length, 0);
});

test("a story flight follows changes of relief and stops following on a drag", () => {
  const camera = new PerspectiveCamera(45, 2, 0.001, 100);
  camera.position.set(0, 8, 6);
  const controls = Object.assign(new EventDispatcher(), { target: new Vector3(), minDistance: 0.006, maxDistance: 420 });
  let bound;
  const nav = createSceneNavigation({
    camera, controls, container: { clientHeight: 400, clientWidth: 800 }, pixelRatio: 1,
    standXZ: () => 2, taken: () => false, setBound: (at) => { bound = at; }, requestRender() {},
  });
  nav.frameView([new Vector3(4, 0, 1)], { distance: 1 });
  assert.ok(nav.flying && bound.x === 4);
  nav.raiseFlight(1);
  nav.advance(performance.now() + 1200);
  assert.equal(nav.flying, false);
  assert.equal(controls.target.y, 3);
  assert.ok(Math.abs(camera.position.distanceTo(controls.target) - 1) < 1e-10);
  controls.dispatchEvent({ type: "start" });
  nav.arrived(new Vector3(8, 0, 6));
  assert.equal(nav.flying, false);
  nav.beginStory();
  nav.arrived(new Vector3(8, 0, 6));
  assert.equal(nav.flying, true);
  nav.cancelFlight();
  nav.dispose();
  controls.dispatchEvent({ type: "start" });
  assert.equal(nav.userMoved, false);
  assert.equal(searchDistance(0.1, 0), 0.1);
  assert.equal(searchDistance(2, 0), 1.3);
  assert.equal(searchDistance(2, 400), 45);
});

test("walking starts on the selected slope and cannot start over the sky", () => {
  const camera = new PerspectiveCamera(45, 1, 0.01, 100);
  camera.position.set(0, 3, 3);
  const target = new Vector3();
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const at = pointOnGround(camera, target, new Vector2(), (_, z) => 1 + z / 2);
  assert.ok(Math.abs(at.y - 2) < 1e-6);
  camera.lookAt(0, 6, 1);
  camera.updateMatrixWorld();
  assert.equal(pointOnGround(camera, target, new Vector2(), () => 0), null);
});

function pacingFixture(upscaling) {
  const state = { ratio: 2, scale: 1 };
  const pace = createScenePacing({
    fullRatio: 2, sharpness: 0, minScale: 0.5, lowMemory: false,
    prof: { timing: true, takeGpuTimes: () => [40], busy: () => false, newSize() {} },
    renderer: { getPixelRatio: () => state.ratio, setPixelRatio: (r) => { state.ratio = r; }, setSize() {} },
    post: { upscaling, setRenderScale: (s) => { state.scale = s; } },
    container: { clientWidth: 900, clientHeight: 600 }, distance: 1, flying: false, pictured: true,
    cut: 0, directing: false, followingStory: false, step: null,
  });
  return { state, pace };
}

test("fixed sharpness disables frame skipping after a series of slow frames", () => {
  const { state, pace } = pacingFixture(false);
  for (let i = 1; i <= 35; i++) {
    pace.beforeDraw(40 * i, true, true, false);
    pace.pace(40 * i, false);
  }
  assert.equal(state.ratio, 1.5);
  assert.equal(pace.skipAlternate, true);
  pace.moving();
  assert.equal(state.ratio, 1);
  assert.equal(pace.settle(false), true);
  assert.equal(state.ratio, 1.5);
  pace.setSharpness(2);
  pace.moving();
  assert.equal(pace.skipAlternate, false);
  assert.equal(state.ratio, 2);
});

test("upscaling leaves labels sharp and restores the moving scale on resume", () => {
  const { state, pace } = pacingFixture(true);
  for (let i = 1; i <= 25; i++) pace.pace(i * 100, false);
  assert.equal(state.ratio, 2);
  const moving = state.scale;
  assert.ok(moving >= 0.5 && moving < 1);
  assert.equal(pace.settle(false), true);
  assert.equal(state.scale, 1);
  pace.resume();
  assert.equal(state.scale, moving);
  pace.setSharpness(1.5);
  assert.deepEqual(state, { ratio: 1.5, scale: 1 });
});

// Control exactly how much of a scheduled task gets to run before replacement.
function queue() {
  const jobs = [];
  return {
    jobs,
    add(name, task, options) {
      const job = {
        done: false,
        cancel() { this.done = true; },
        step() {
          if (!this.done && task.next().done) {
            this.done = true;
            options.onDone?.();
          }
        },
        drain() { while (!this.done) this.step(); },
      };
      jobs.push(job);
      return job;
    },
  };
}

test("a later town invalidates an unfinished soil sample before it can write a reused slot", () => {
  const work = queue();
  let version = 0;
  let reads = 0;
  const land = [new Vector4()];
  const update = createTownSoil({
    work, slots: [new Vector4()], land, gridZones() {}, requestRender() {},
    towns: { version: () => version, paintable: () => [{ box: [version, 0, version, 0] }] },
    groundEpoch: () => 1, ecology: { epoch: () => 0, sample(x) { reads++; return { water: 0, moist: x < 0.5 ? 0.2 : 0.8 }; } },
  });
  const target = { x: 0, z: 0 };
  update(target);
  work.jobs[0].step();
  version++;
  update(target);
  assert.equal(work.jobs[0].done, true);
  work.jobs[1].drain();
  assert.equal(land[0].x, 0.8);
  update(target);
  assert.equal(work.jobs.length, 2);
  update({ x: 1, z: 0 });
  work.jobs[2].drain();
  assert.equal(reads, 9);
});

test("prefetch cancels obsolete stops, limits low-memory tiles and retries failed requests", async (t) => {
  const work = queue();
  const files = [];
  const cast = [];
  const fine = { lat: [0, 3], lon: [0, 3], width: 300, height: 300, tile: 100, tiles: { "1-1": "here", "0-1": "next" } };
  t.mock.method(globalThis, "fetch", async (file) => {
    files.push(file);
    return { ok: file !== "model", blob: async () => null };
  });
  const prefetch = createStoryPrefetch(work, { fine }, true, () => ["model", "model"], (s) => cast.push(s.id));
  const step = { to: [1.5, 1.5], id: 1 };
  prefetch.next(step);
  work.jobs[0].step();
  prefetch.next({ ...step, id: 2 });
  assert.equal(work.jobs[0].done, true);
  work.jobs[1].drain();
  await Promise.resolve();
  prefetch.next({ ...step, id: 3 });
  work.jobs[2].drain();
  assert.deepEqual(cast, [2, 3]);
  assert.deepEqual(files, ["here", "model", "model"]);
});
