import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { boxesNear, folkSteps } = await map("townFolk.ts");
const { dressOf } = await map("cityProfiles.ts");
const { MODELS } = await map("models.ts");
const { gapBetween } = await map("townStanding.ts");
const { METER: M } = await map("units.ts");

const line = (z, width) => ({ points: Array.from({ length: 101 }, (_, k) => [k * 6 * M, z * M]), width: width * M });
const streets = [line(0, 4), line(40, 3), line(80, 1.6)];
// Houses along one side of the first lane, up against it.
const houses = Array.from({ length: 30 }, (_, k) => ({ x: k * 20 * M, z: 6 * M, yaw: 0, hw: 6 * M, hd: 4 * M }));
const solid = boxesNear(houses);
const build = (more = {}) => {
  const steps = folkSteps({ streets, dress: dressOf("levant", 30, false), men: ["townsman"], women: ["townswoman"], taken: solid, most: 1000, ground: () => 0, stone: () => "#cdb294", ...more });
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
};
const people = (l) => l.filter((f) => !/^(jars|drying-mat|hand-mill|donkey)/.test(f.id));

test("people stay along the lanes, by their edges, in nobody's house and in no narrow alley", () => {
  const { folk, seats } = build();
  assert.ok(people(folk).length > 40, `${people(folk).length} people`);
  for (const f of folk) {
    assert.ok(MODELS[f.id], f.id);
    if (f.clip) assert.ok(MODELS[f.id].anim.clips[f.clip], `${f.id} cannot ${f.clip}`);
    const lane = streets.slice(0, 2).find((s) => Math.abs(f.z - s.points[0][1]) < s.width / 2 + 0.1 * M);
    assert.ok(lane, "someone off the lanes, or in the alley");
    assert.ok(Math.abs(f.z - lane.points[0][1]) > lane.width / 2 - 0.8 * M, "someone in the middle of the lane");
    for (const h of houses) assert.ok(gapBetween({ x: f.x, z: f.z, yaw: f.yaw, hw: 0.1 * M, hd: 0.1 * M }, h) > 0, "someone in a house");
  }
  const sitting = folk.filter((f) => f.clip === "sit");
  assert.equal(seats.length, sitting.length, "a seat for each who sits");
  for (const [i, f] of sitting.entries()) assert.ok(Math.hypot(seats[i].x - f.x, seats[i].z - f.z) < 0.1 * M);
});

test("a great city's lanes share no more people than they may have, and the same lanes always have the same ones", () => {
  assert.ok(people(build({ most: 20 }).folk).length <= 23);
  assert.deepEqual(build(), build());
  assert.equal(build({ taken: () => true }).folk.length, 0);
});
