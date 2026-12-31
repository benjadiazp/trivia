import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { buildEraSteps } = await map("townBuild.ts");
const { generatedEra, TOWNS } = await map("townData.ts");
const { townKey } = await map("townCatalog.ts");
const { KIND } = await map("cities.ts");
const { townKind } = await map("townSpec.mjs");
const { places } = await map("atlas.mjs");
const { MODELS } = await map("models.ts");
const { gapBetween } = await map("townStanding.ts");
const { METER } = await map("units.ts");
const { cityWaterside } = await map("cityRiver.ts");
const { riversideOf } = await map("riversides.ts");

// On level ground: what matters here is what a town says of itself.
const of = (id) => places.find((p) => p.id === id);
const flat = {
  project: (lat, lon) => [lon * 9, -lat * 11],
  unproject: (x, z) => [-z / 11, x / 9],
  groundAt: () => 0,
  baseGroundAt: () => 0,
  nearRelief: 1,
  waterAt: () => false,
  setPads: (_, pads) => pads,
  roads: () => ({ key: "", list: [] }),
  centerOf: (id) => (of(id) ? [of(id).lat, of(id).lon] : undefined),
  clearings: [],
  crowdCap: 60,
};
const build = (id, year, skipYards, change = () => {}) => {
  const p = of(id);
  const kind = { ...p, ...townKind(id) };
  const { era } = generatedEra({ id, lat: p.lat, lon: p.lon, size: 1, israel: kind.israel, open: kind.open }, year, flat);
  change(era);
  const steps = buildEraSteps(id, era, year, flat, true, skipYards);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
};

// Marked only where the houses had yards between them, Éfeso and Babilonia
// kept, once the camera was there, the few houses built for one far away.
test("a town of any land built for a far camera says so, and is another once the camera is near", () => {
  for (const [id, year] of [["migdol", -600], ["filipos", 50], ["calah", -800], ["nazaret", 30], ["lakis", -800]]) {
    const [far, near] = [build(id, year, true), build(id, year, false)];
    assert.equal(far.noYards, true, `${id} from afar`);
    assert.equal(near.noYards, false, `${id} near by`);
    assert.ok(near.blocks.length > far.blocks.length + 50, `${id}: ${far.blocks.length} blocks from afar, ${near.blocks.length} near by`);
  }
});

test("a great street runs along the town's grid, clear between its porticoes, with shops along most of it", () => {
  for (const { id, street, year, before, w, road, long } of [
    { id: "efeso", street: "via-puerto-efeso", year: 55, before: 40, w: 20, road: 11, long: 440 },
    { id: "damasco", street: "calle-recta-damasco", year: 34, before: -100, w: 26, road: 15, long: 650 },
  ]) {
    const great = (q) => q.blocks.filter((k) => k.monument?.id === street);
    assert.equal(great(build(id, before, false)).length, 0, `${id}: before its years`);
    const town = build(id, year, false);
    const line = town.streets.find((st) => Math.abs(st.width - road * METER) < 1e-9);
    assert.ok(line, `${id}: no such street`);
    const [a, b] = [line.points[0], line.points[line.points.length - 1]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    assert.ok(length > long * METER, `${id}: ${length / METER} m long`);
    // Between its gates, if it has them.
    const way = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]), hw: (road / 2 - 0.5) * METER, hd: length / 2 - 6 * METER };
    const whole = { ...way, hw: (w / 2) * METER };
    const pieces = great(town);
    // (On this level ground Éfeso's runs across the lanes, one every 24 m; on the map along them, 196 of 228 with shops.)
    assert.ok(pieces.filter((k) => k.monument.height === 1).length > pieces.length * 0.65, `${id}: shops on ${pieces.filter((k) => k.monument.height === 1).length} of ${pieces.length} pieces`);
    for (const k of town.blocks) {
      const own = { x: k.x, z: k.z, yaw: k.yaw, hw: k.w / 2, hd: k.d / 2 };
      // (A yard's wall may end 15 cm within the shops' back wall.)
      assert.ok(gapBetween(own, k.monument ? way : whole) > (k.kind === 8 ? -0.2 : -0.1) * METER || (k.monument && k.w > (w - 2) * METER), `${id}: ${k.part} ${k.kind} ${(k.w / METER).toFixed(1)} x ${(k.d / METER).toFixed(1)} ${k.monument?.id ?? ""} in the street`);
    }
    for (const m of town.models.filter((q) => /^(house-|market-)/.test(q.model))) assert.ok(gapBetween({ x: m.position.x, z: m.position.z, yaw: m.yaw, hw: 2 * METER, hd: 2 * METER }, whole) > 0, `${id}: ${m.model} in the street`);
    for (const p of town.poly) assert.ok(gapBetween({ x: p[0], z: p[1], yaw: 0, hw: 0, hd: 0 }, whole) > 8 * METER, `${id}: through the town's wall`);
    // No lane runs along inside it: those that meet it cross it, or end in it.
    const across = ([x, z]) => Math.abs((x - way.x) * Math.cos(way.yaw) - (z - way.z) * Math.sin(way.yaw));
    const along = ([x, z]) => (x - way.x) * Math.sin(way.yaw) + (z - way.z) * Math.cos(way.yaw);
    for (const st of town.streets)
      if (st !== line)
        for (let i = 2; i < st.points.length - 2; i++) {
          const [p, q] = [st.points[i - 1], st.points[i + 1]];
          if (across(st.points[i]) < whole.hw && Math.abs(along(st.points[i])) < way.hd) assert.ok(Math.abs(along(q) - along(p)) < 0.85 * Math.hypot(q[0] - p[0], q[1] - p[1]), `${id}: a lane along inside it`);
        }
    assert.equal(town.network.parts, 1, `${id}: ${town.network.parts} networks`);
    // The houses that stand are where they stood without it: they keep off it after their draws.
    const without = build(id, year, false, (era) => (era.buildings = era.buildings.filter((q) => !q.road)));
    const houses = (q) => q.models.filter((m) => m.model.startsWith("house-")).map((m) => `${m.model} ${m.position.x.toFixed(6)} ${m.position.z.toFixed(6)}`);
    const stood = new Set(houses(without));
    assert.deepEqual(houses(town).filter((h) => !stood.has(h)), [], `${id}: houses moved`);
  }
});

// It stood on the very point all the main streets run to, and a stall beside
// one street in the middle of the next.
test("the market's awning and stalls stand beside the streets, not in them nor in a house", () => {
  for (const [id, year] of [["raba", 30], ["filipos", 50], ["derbe", 50], ["iconio", 50], ["mercado-de-apio", 50]]) {
    const town = build(id, year, false);
    const box = (m) => ({ x: m.position.x, z: m.position.z, yaw: m.yaw, hw: (MODELS[m.model].meters[0] * m.scale * METER) / 2, hd: (MODELS[m.model].meters[2] * m.scale * METER) / 2 });
    const awnings = town.models.filter((m) => m.model === "market-awning");
    const stalls = town.models.filter((m) => m.model.startsWith("market-stall"));
    if (id !== "mercado-de-apio") assert.equal(awnings.length, 1, `${id}: ${awnings.length} awnings`);
    assert.ok(stalls.length > 5, `${id}: ${stalls.length} stalls`);
    const houses = town.models.filter((m) => m.model.startsWith("house-")).map(box);
    for (const b of [...awnings, ...stalls].map(box)) {
      for (const st of town.streets) for (const [x, z] of st.points) assert.ok(gapBetween({ x, z, yaw: 0, hw: 0, hd: 0 }, b) > st.width / 2 - 0.35 * METER, `${id}: in a street`);
      for (const h of houses) assert.ok(gapBetween(h, b) > -0.6 * METER, `${id}: in a house`);
    }
  }
});

// Some shells on a bare hill stood where the city had been (townRuins.ts).
test("Jerusalén burned lies where it stood, with nobody in it, and is another as the weeds grow", () => {
  const plan = TOWNS.find((t) => t.id === "jerusalen");
  const at = (year) => {
    const era = plan.eras.find((e) => year >= e.from && year < e.until);
    const steps = buildEraSteps("jerusalen", era, year, { ...flat, clearings: [[31.7779, 35.2354, 24]] }, true, false);
    for (;;) {
      const r = steps.next();
      if (r.done) return { ...r.value, key: townKey("jerusalen", era, year, "") };
    }
  };
  const [city, burned, later] = [at(-608), at(-606), at(-500)];
  const isRoom = (k) => k.kind >= KIND.room - 0.05 && k.kind < KIND.tiled - 0.05;
  const spot = (x, z) => `${x.toFixed(6)} ${z.toFixed(6)}`;
  const rooms = new Set(city.blocks.filter(isRoom).map((k) => spot(k.x, k.z)));
  const left = burned.blocks.filter((k) => k.kind > KIND.ruin - 0.05);
  assert.ok(left.length > rooms.size * 0.7, `${left.length} of ${rooms.size} rooms`);
  for (const k of left) {
    assert.ok(rooms.has(spot(k.x, k.z)), "a ruin where no room stood");
    assert.ok(k.h > 0.2 * METER && k.h < 3 * METER, `${k.h / METER} m high`);
  }
  assert.equal(burned.blocks.filter(isRoom).length, 0, "rooms left whole");
  const houses = (t) => t.models.filter((m) => /^house-/.test(m.model));
  assert.ok(houses(burned).length > houses(city).length * 0.9);
  assert.ok(houses(burned).every((m) => m.model.startsWith("house-shell-burned")));
  for (const t of [burned, later]) assert.deepEqual([...new Set(t.models.map((m) => m.model.replace(/-\d$/, "")))].filter((id) => !/^(house-shell-burned|rubble-burned|wall-stub-burned|templo-zorobabel|temple-)/.test(id)), []);
  // What is staged by the temple, or stands there, keeps its ground.
  const [x, z] = flat.project(31.7779, 35.2354);
  for (const p of [...left, ...burned.models.filter((m) => m.model.startsWith("rubble")).map((m) => m.position)]) assert.ok(Math.hypot(p.x - x, p.z - z) > 24 * METER);
  assert.notEqual(burned.key, later.key);
});

// On its high ground, large low houses among gardens (townInsulae.ts `rich`); the rest of Roma as crowded as ever.
test("Roma's rich live on its high ground", () => {
  const p = of("roma");
  const [cx] = flat.project(p.lat, p.lon);
  const ridge = { ...flat, groundAt: (x) => Math.max(0, x - cx) * 0.02, baseGroundAt: (x) => Math.max(0, x - cx) * 0.02 };
  const { era } = generatedEra({ id: "roma", lat: p.lat, lon: p.lon, size: 1, israel: false }, 60, ridge);
  const steps = buildEraSteps("roma", era, 60, ridge, true, false);
  let r = steps.next();
  while (!r.done) r = steps.next();
  const homes = r.value.blocks.filter((k) => k.part === "tiled").map((k) => ({ up: ridge.groundAt(k.x), floors: Math.round((k.kind - KIND.tiled) * 10) }));
  const heights = homes.map((h) => h.up).sort((a, b) => b - a);
  const [top, foot] = [homes.filter((h) => h.up > heights[Math.floor(homes.length * 0.08)]), homes.filter((h) => h.up < heights[Math.floor(homes.length * 0.4)])];
  assert.ok(top.length > 50 && top.every((h) => h.floors <= 2), `up to ${Math.max(...top.map((h) => h.floors))} floors on the hill`);
  assert.ok(foot.filter((h) => h.floors > 2).length > foot.length * 0.8);
});

// Senaquerib's circuit (plans/research/ninive.md): 12 km of wall and fifteen
// gates; no house in the moat or the river; Jonás's town, before it, as small as it was.
test("Nínive's great circuit stands from Senaquerib on, and Jonás never sees it", () => {
  const eras = TOWNS.find((t) => t.id === "ninive").eras;
  assert.ok(!eras.some((e) => e.from < -732), "a planned Nínive before Senaquerib");
  const at = (year) => {
    const era = eras.find((e) => year >= e.from && year < e.until);
    const steps = buildEraSteps("ninive", era, year, flat, true, false);
    let r = steps.next();
    while (!r.done) r = steps.next();
    return { era, town: r.value };
  };
  const { era, town } = at(-700);
  const ring = era.walls.map((p) => flat.project(...p));
  const long = ring.reduce((s, [x, z], i) => s + Math.hypot(ring[(i + 1) % ring.length][0] - x, ring[(i + 1) % ring.length][1] - z), 0) / METER;
  assert.ok(Math.abs(long - 12000) < 300, `${long} m round`);
  assert.equal(era.gates.length, 15);
  assert.equal(town.network.gates, 15);
  assert.equal(town.network.gatesToMarket, 15);
  const water = cityWaterside(era.waterside, era.walls, era.gates, flat.project);
  assert.equal(water.moats.length, 15);
  for (const [x, z] of town.houses) assert.ok(!water.wetAt(x, z), "a house in the water");
  const [burned, mounds] = [at(-600).town, at(50).town];
  assert.equal(burned.houses.length, 0);
  assert.ok(burned.models.length > 3000);
  assert.ok(mounds.models.length < 400 && mounds.blocks.length === 0);
});

// Their rivers are drawn over ground that knows none (riversides.ts).
test("nothing of Ur nor of Roma stands in the river beside it", () => {
  for (const [id, year] of [["ur", -1950], ["roma", 60]]) {
    const beside = riversideOf(id, flat.project);
    const town = build(id, year, false);
    for (const [x, z] of town.poly) assert.ok(!beside.within(x, z), `${id}: its wall in the water`);
    for (const k of [...town.blocks.map((q) => [q.x, q.z, q.part]), ...town.models.map((q) => [q.position.x, q.position.z, q.model])]) assert.ok(!beside.within(k[0], k[1]), `${id}: ${k[2]} in the water`);
    // And the water is by it, not far off.
    assert.ok(town.poly.some(([x, z]) => beside.within(x, z, 60)), `${id}: its river is far off`);
  }
});

// «Solo una aldea» by Jesús' day (Juan 7:42; Perspicacia «Belén»); fortified by Rehoboam (2 Crónicas 11:5, 6).
test("Belén has its wall under the kings and none in Jesús' day", () => {
  const wall = (year) => generatedEra({ id: "belen", lat: of("belen").lat, lon: of("belen").lon, size: 1, israel: true, open: undefined }, year, flat).era.open;
  assert.notEqual(wall(-900), "village");
  assert.equal(wall(-2), "village");
});
