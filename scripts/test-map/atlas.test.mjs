import assert from "node:assert/strict";
import test from "node:test";
import { eventsOf, journeys, places, whenOf } from "../../src/app/estudio/mapa/atlas.mjs";
import { ACTIVE_YEARS, markersFor, routesFor } from "../../src/app/estudio/mapa/atlasLayers.ts";

const overview = {
  year: -1943, today: false, journey: null, journeyId: null, step: 0,
  personId: null, personPlaced: [], placeId: null, showPlaces: true, showRoutes: true,
};

test("a place lights up at its latest event and fades at the year boundary", () => {
  const ur = (year) => markersFor({ ...overview, year }).get("ur");
  assert.equal(ur(-1950 + ACTIVE_YEARS - 1), "active");
  assert.equal(ur(-1950 + ACTIVE_YEARS), "past");
  const hidden = markersFor({ ...overview, showPlaces: false, placeId: "egipto" });
  assert.equal(hidden.get("ur"), "active");
  assert.equal(hidden.get("egipto"), "selected");
  assert.equal(hidden.get("roma"), "hidden");
});

test("today and the creative days hide the place layer even with a selection", () => {
  for (const view of [{ today: true }, { year: whenOf(journeys.find((j) => j.id === "creacion").steps[0]) }]) {
    const states = markersFor({ ...overview, ...view, placeId: "basan" });
    assert.equal(states.size, places.length);
    assert.deepEqual(new Set(states.values()), new Set(["hidden"]));
  }
  assert.deepEqual(routesFor({ ...overview, today: true }), []);
});

test("the overview names routes and advances through all stops in the year", () => {
  const line = () => routesFor(overview).find((r) => r.id === "abrahan");
  const route = line();
  assert.equal(route.name, journeys.find((j) => j.id === route.id).title);
  assert.equal(route.recent, overview.year);
  assert.equal(route.visibleSegments, 2);
  assert.equal(route.emphasis, false);
  route.points.pop();
  assert.equal(line().points.length, route.points.length + 1);
});

test("each story follows its step, including repeat visits and stops in the same year", () => {
  for (const journey of journeys) {
    const points = journey.steps.map((s) => s.place).filter(Boolean);
    const visited = new Set();
    for (const [step, stop] of journey.steps.entries()) {
      const view = { ...overview, journey, journeyId: journey.id, step, year: whenOf(stop), showRoutes: false };
      const routes = routesFor(view);
      if (journey.id === "creacion") {
        assert.deepEqual(routes, []);
        continue;
      }
      assert.equal(routes.length, 1);
      assert.equal(routes[0].id, journey.id);
      assert.equal(routes[0].visibleSegments, step);
      assert.deepEqual(routes[0].points, points);
      const states = markersFor(view);
      if (stop.place) assert.equal(states.get(stop.place), "active");
      for (const id of visited) if (id !== stop.place) assert.equal(states.get(id), "past");
      if (stop.place) visited.add(stop.place);
    }
  }
});

test("following a person confines the line and highlights to their places", () => {
  const personPlaced = eventsOf("abrahan").filter((e) => e.place);
  const view = { ...overview, personId: "abrahan", personPlaced, year: 30 };
  const routes = routesFor(view);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].id, "persona-abrahan");
  assert.deepEqual(routes[0].points, personPlaced.map((e) => e.place));
  assert.deepEqual(routesFor({ ...view, showRoutes: false }), []);
  assert.equal(markersFor(view).get("nazaret"), "idle");
  assert.equal(markersFor(view).get("ur"), "past");
});
