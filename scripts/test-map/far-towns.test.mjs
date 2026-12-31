import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { buildEraSteps } = await map("townBuild.ts");
const { generatedEra } = await map("townData.ts");
const { townKind } = await map("townSpec.mjs");
const { places } = await map("atlas.mjs");
const { MODELS } = await map("models.ts");
const { gapBetween } = await map("townStanding.ts");
const { METER } = await map("units.ts");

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

test("Éfeso's street to the harbour runs clear between its porticoes, and is a street of the town from the year 50", () => {
  assert.ok(!build("efeso", 40, false).streets.some((st) => st.width > 10 * METER), "before its years");
  const town = build("efeso", 55, false);
  const road = town.streets.find((st) => st.width > 10 * METER);
  assert.ok(road, "no such street");
  const [a, b] = [road.points[0], road.points[road.points.length - 1]];
  const way = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]), hw: 5 * METER, hd: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 - 6 * METER };
  assert.ok(way.hd > 220 * METER, "too short");
  const pieces = town.blocks.filter((k) => k.monument?.id === "via-puerto-efeso");
  assert.ok(pieces.length > 60, `${pieces.length} pieces`);
  const whole = { ...way, hw: 10 * METER };
  for (const k of town.blocks) {
    const own = { x: k.x, z: k.z, yaw: k.yaw, hw: k.w / 2, hd: k.d / 2 };
    assert.ok(gapBetween(own, k.monument ? way : whole) > -0.1 * METER || (k.monument && k.w > 18 * METER), `${k.part} ${k.kind} ${(k.w / METER).toFixed(1)} x ${(k.d / METER).toFixed(1)} x ${(k.h / METER).toFixed(1)} ${k.monument?.id ?? ""} in the street`);
  }
  for (const m of town.models.filter((q) => /^(house-|market-)/.test(q.model))) assert.ok(gapBetween({ x: m.position.x, z: m.position.z, yaw: m.yaw, hw: 2 * METER, hd: 2 * METER }, whole) > 0, `${m.model} in the street`);
  for (const p of town.poly) assert.ok(gapBetween({ x: p[0], z: p[1], yaw: 0, hw: 0, hd: 0 }, whole) > 8 * METER, "through the town's wall");
  // The houses that stand are where they stood without it: they keep off it after their draws.
  const without = build("efeso", 55, false, (era) => (era.buildings = era.buildings.filter((b) => !b.road)));
  const houses = (q) => q.models.filter((m) => m.model.startsWith("house-")).map((m) => `${m.model} ${m.position.x.toFixed(6)} ${m.position.z.toFixed(6)}`);
  const stood = new Set(houses(without));
  assert.deepEqual(houses(town).filter((h) => !stood.has(h)), [], "houses moved");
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
