import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { events, eventsOf, isStop, journeys, placeById } = await map("atlas.mjs");
const { adjacentStop, cardShift, frameStop, nearestPlace, timelineText } = await map("mapNavigation.ts");
const { showStep, narrateStep } = await map("mapPlayback.ts");
const { MIN_STEP, readingTime } = await map("stories.ts");
const journey = (id) => journeys.find((j) => j.id === id);

test("timeline arrows visit every stop in both directions, including a person's filtered events", () => {
  for (const list of [events, eventsOf("abrahan"), eventsOf("pablo")]) {
    const stops = list.filter(isStop);
    assert.ok(stops.length);
    for (const [i, e] of stops.entries()) {
      assert.equal(adjacentStop(list, e.when, e.id, -1), stops[i - 1]);
      assert.equal(adjacentStop(list, e.when, e.id, 1), stops[i + 1]);
    }
  }
});

test("a year jump enters the first of three Ararat stops and skips the duplicate account", () => {
  const year = -2369;
  let selected = null;
  for (const id of ["diluvio-5", "diluvio-6", "diluvio-7"]) {
    selected = adjacentStop(events, year, selected, 1).id;
    assert.equal(selected, id);
  }
  assert.ok(adjacentStop(events, year, selected, 1).when > year);
  assert.ok(adjacentStop(events, year, null, -1).when < year);
  assert.match(timelineText(events, year, false, null, 0), /El arca toca tierra.*La paloma.*El arcoíris/);
  assert.doesNotMatch(timelineText(events, year, false, journey("diluvio"), 5), /La paloma|El arcoíris/);
});

test("the context menu only suggests a nearby place standing in the selected year", () => {
  const rome = placeById.get("roma");
  assert.equal(nearestPlace(null, 30), null);
  assert.equal(nearestPlace(rome, rome.from - 1), null);
  assert.equal(nearestPlace(rome, rome.from), rome.id);
  assert.equal(nearestPlace({ lat: 0, lon: 0 }, 30), null);
});

test("ordinary stops clear the card, filmed and travelling shots retain their own camera", () => {
  const flights = [];
  const views = [];
  const camera = { flyTo: (...args) => flights.push(args), frameAt: (...args) => views.push(args) };
  const desktop = cardShift(1400);
  assert.deepEqual(desktop, { shiftX: 0.15 });
  assert.deepEqual(cardShift(640), { shiftX: 0.3 });
  assert.deepEqual(cardShift(639), { shiftX: 0, shiftY: 0.2 });
  const exodus = journey("exodo");
  frameStop(camera, exodus, 0, cardShift(400));
  frameStop(camera, journey("abrahan"), 0, desktop);
  frameStop(camera, journey("abrahan"), 1, desktop);
  const creation = journey("creacion");
  const view = creation.steps[0].scene.view;
  frameStop(camera, creation, 0, desktop);
  assert.deepEqual(flights, [[[exodus.steps[0].place], { distance: 45, shiftX: 0, shiftY: 0.2 }]]);
  assert.deepEqual(views, [[view.lat, view.lon, view.distance, desktop.shiftX]]);
});

test("a creative day prefetches the next step and waits for both clocks", async () => {
  const land = Promise.withResolvers();
  const play = Promise.withResolvers();
  const calls = [];
  const creation = journey("creacion");
  const shown = showStep({
    playStory(step) { calls.push(step.event); return play.promise; },
    prefetchStory(step) { calls.push(step.event); },
    playCreation(from, to) { calls.push([from, to]); return land.promise; },
  }, creation, 0, cardShift(1024));
  assert.deepEqual(calls, ["creacion-0", "creacion-1", [creation.steps[0].period, creation.steps[1].period]]);
  let complete = false;
  shown.then(() => { complete = true; });
  play.resolve();
  await new Promise((done) => setImmediate(done));
  assert.equal(complete, false);
  land.resolve();
  await shown;
  assert.equal(complete, true);
});

test("a skipped step never starts its narration when preparation completes", async () => {
  const ready = Promise.withResolvers();
  const calls = [];
  const stop = narrateStep((on) => calls.push(on), {
    enabled: true,
    speak: () => assert.fail("old narration started"),
    cancel: () => calls.push("cancelled"),
  }, events[0], ready.promise, null, () => assert.fail("advanced"));
  stop();
  ready.resolve(true);
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(calls, ["cancelled", false]);
});

for (const enabled of [true, false]) {
  test(`automatic playback waits for the cut, reading and speech (narrator ${enabled ? "on" : "off"})`, async (t) => {
    const ready = Promise.withResolvers();
    const shown = Promise.withResolvers();
    const calls = [];
    let finishReading, finishSpeech;
    const event = events.find((e) => e.id === "abrahan-1");
    t.mock.method(globalThis, "setTimeout", (done, duration) => {
      assert.equal(duration, enabled ? MIN_STEP : readingTime(event.text));
      finishReading = done;
    });
    const stop = narrateStep((on) => calls.push(on), {
      enabled,
      speak: (_, done) => { finishSpeech = done; },
      cancel() {},
    }, event, ready.promise, shown.promise, () => calls.push("advanced"));
    assert.equal(finishReading, undefined);
    ready.resolve(true);
    await ready.promise;
    assert.deepEqual(calls, enabled ? [true] : []);
    assert.equal(!!finishSpeech, enabled);
    finishReading();
    finishSpeech?.();
    await new Promise((done) => setImmediate(done));
    assert.deepEqual(calls, enabled ? [true, false] : []);
    shown.resolve();
    await new Promise((done) => setImmediate(done));
    assert.equal(calls.at(-1), "advanced");
    stop();
  });
}
