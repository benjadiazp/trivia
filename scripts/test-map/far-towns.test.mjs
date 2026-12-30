import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { buildEraSteps } = await map("townBuild.ts");
const { generatedEra } = await map("townData.ts");
const { townKind } = await map("townSpec.mjs");
const { places } = await map("atlas.mjs");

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
const build = (id, year, skipYards) => {
  const p = of(id);
  const kind = { ...p, ...townKind(id) };
  const { era } = generatedEra({ id, lat: p.lat, lon: p.lon, size: 1, israel: kind.israel, open: kind.open }, year, flat);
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
