import assert from "node:assert/strict";
import test from "node:test";
import { createSceneLifetime, openScene } from "../../src/app/estudio/mapa/sceneLifetime.ts";

test("closing an open scene stops work, disposes layers, then releases the renderer once", async () => {
  const page = new AbortController();
  const order = [];
  const scene = await openScene(page.signal, async (life) => {
    life.onRelease(() => order.push("device"), () => order.push("canvas"));
    life.onStop(() => order.push("worker"));
    life.own({ dispose: () => order.push("ground") }, { dispose: () => order.push("towns") });
    life.onRelease(() => order.push("labels"));
    life.onStop(() => order.push("story"));
    return life;
  });
  page.abort();
  scene.dispose();
  assert.throws(scene.check, /closed/);
  assert.deepEqual(order, ["story", "worker", "ground", "towns", "labels", "device", "canvas"]);
});

test("a page left before the scene chunk arrives never starts work", async () => {
  const page = new AbortController();
  page.abort();
  await assert.rejects(openScene(page.signal, () => assert.fail("started")), { name: "AbortError" });
});

test("an abandoned worker need not reply and a late renderer is released immediately", async () => {
  const page = new AbortController();
  let late;
  const order = [];
  const opening = openScene(page.signal, async (life) => {
    life.onStop(() => order.push("worker"));
    late = () => life.onRelease(() => order.push("device"), () => order.push("canvas"));
    return new Promise(() => {});
  });
  page.abort();
  await assert.rejects(opening, { name: "AbortError" });
  late();
  assert.deepEqual(order, ["worker", "device", "canvas"]);
});

test("failed assembly cleans up before the error reaches the UI", async () => {
  const page = new AbortController();
  const order = [];
  const failure = new Error("no canvas");
  await assert.rejects(openScene(page.signal, async (life) => {
    life.own({ dispose: () => order.push("layer") });
    life.onRelease(() => order.push("device"));
    throw failure;
  }), (error) => error === failure);
  assert.deepEqual(order, ["layer", "device"]);
  page.abort();
  assert.equal(order.length, 2);
});

test("a broken layer is reported and cannot strand later resources", (t) => {
  const errors = [];
  t.mock.method(console, "error", (_, error) => errors.push(error));
  const life = createSceneLifetime();
  const failure = new Error("bad shadow caster");
  const order = [];
  life.own({ dispose() { throw failure; } }, { dispose: () => order.push("towns") });
  life.onRelease(() => order.push("device"));
  life.dispose();
  assert.deepEqual(errors, [failure]);
  assert.deepEqual(order, ["towns", "device"]);
});
