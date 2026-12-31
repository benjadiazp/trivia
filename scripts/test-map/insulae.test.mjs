import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { doorOf, insulaSteps } = await map("townInsulae.ts");
const { gapBetween } = await map("townStanding.ts");
const { KIND } = await map("cities.ts");
const { METER: M } = await map("units.ts");

// A quarter of 120 x 100 m on a gentle hill, two lanes and four modelled houses.
const line = (ax, az, bx, bz) => Array.from({ length: 31 }, (_, k) => [(ax + ((bx - ax) * k) / 30) * M, (az + ((bz - az) * k) / 30) * M]);
const streets = [
  { points: line(-60, 0, 60, 6), width: 3.5 * M },
  { points: line(5, -50, -8, 50), width: 3 * M },
];
const homes = [[-25, -8, 0], [30, -5, 0], [-30, 11, Math.PI], [25, 14, Math.PI]].map(([x, z, yaw]) => ({ x: x * M, z: z * M, yaw, hw: 4 * M, hd: 4 * M }));
const kept = { x: 45 * M, z: 35 * M, yaw: 0.2, hw: 7 * M, hd: 6 * M };
const build = (more = {}) => {
  const steps = insulaSteps({
    poly: [[-60, -50], [60, -50], [60, 50], [-60, 50]].map(([x, z]) => [x * M, z * M]),
    streets,
    paths: [],
    homes,
    kept: [{ boxes: [kept], by: 1 }],
    circles: [],
    terraces: [],
    courts: [],
    ground: (x, z) => x * 0.08 + z * 0.05,
    wet: () => false,
    look: () => ({ color: "#dcc5a6", kind: KIND.room }),
    stone: () => "#cdb294",
    ...more,
  });
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
};
const box = (k) => ({ x: k.x, z: k.z, yaw: k.yaw, hw: k.w / 2, hd: k.d / 2 });
const built = build();
// (Upper rooms stand on others' roofs.)
const rooms = built.blocks.filter((k) => k.kind >= KIND.room && k.y < k.x * 0.08 + k.z * 0.05 + 0.8 * M);

test("a quarter is built up wall to wall, with yards and lanes left open", () => {
  let roofed = 0;
  let all = 0;
  const under = [...rooms.map(box), ...homes];
  for (let x = -58; x < 58; x++)
    for (let z = -48; z < 48; z++) {
      all++;
      const spot = { x: x * M, z: z * M, yaw: 0, hw: 0, hd: 0 };
      if (under.some((b) => gapBetween(spot, b) < 0)) roofed++;
    }
  assert.ok(roofed / all > 0.4 && roofed / all < 0.75, `${Math.round((roofed / all) * 100)} % under a roof`);
  const alone = rooms.filter((k) => ![...rooms, ...homes].some((o) => o !== k && gapBetween(box(k), o.w ? box(o) : o) < 0.1 * M));
  assert.ok(alone.length <= rooms.length * 0.03, `${alone.length} of ${rooms.length} rooms touch no other`);
});

test("no room stands in a lane, before a house's door or by what is kept clear", () => {
  for (const k of built.blocks.filter((q) => q.kind >= KIND.room)) {
    for (const st of streets) for (const [x, z] of st.points) assert.ok(gapBetween({ x, z, yaw: 0, hw: 0, hd: 0 }, box(k)) > st.width / 2 - 0.5 * M);
    assert.ok(gapBetween(kept, box(k)) > 0.2 * M);
    for (const h of homes) assert.ok(gapBetween({ x: h.x + Math.sin(h.yaw) * (h.hd + 0.8 * M), z: h.z + Math.cos(h.yaw) * (h.hd + 0.8 * M), yaw: h.yaw, hw: 0.4 * M, hd: 0.4 * M }, box(k)) > 0);
  }
});

test("a town of Mesopotamia is built of whole houses round their courts, with gardens, off the lanes and out of the water", () => {
  // A river along the quarter's east side.
  const wet = (x) => x > 40 * M;
  const { blocks, things } = build({ river: true, palms: true, wet });
  const houses = blocks.filter((k) => k.part === "court");
  assert.ok(houses.length > 12, `${houses.length} houses`);
  assert.ok(houses.filter((k) => k.kind - Math.floor(k.kind) < 0.3).length > houses.length / 3, "a third of them at least with a door on the lane");
  assert.ok(things.some((t) => t.id === "date-palm"), "no palm");
  assert.ok(!build({ river: true, wet }).things.some((t) => t.id === "date-palm"), "a palm in the north");
  for (const k of houses) {
    assert.ok(Math.min(k.w, k.d) > 6.1 * M, "a house too narrow for its court");
    for (const st of streets) for (const [x, z] of st.points) assert.ok(gapBetween({ x, z, yaw: 0, hw: 0, hd: 0 }, box(k)) > st.width / 2 - 0.5 * M);
    const reach = Math.abs(Math.cos(k.yaw)) * (k.w / 2) + Math.abs(Math.sin(k.yaw)) * (k.d / 2);
    assert.ok(k.x + reach < 41 * M, "a house in the river");
  }
  for (const [i, a] of houses.entries()) for (const b of houses.slice(i + 1)) assert.ok(gapBetween(box(a), box(b)) > -0.8 * M, "two houses one in the other");
});

// Walked, not asked of the builder: from the lanes and the open ground round the quarter, 60 cm wide at least.
test("in Mesopotamia and Egypt nearly every house has a door, and nearly every door a way to a lane", () => {
  const { blocks } = build({ river: true, palms: true, homes: homes.slice(0, 2) });
  const houses = blocks.filter((k) => k.part === "court");
  const doors = houses.filter((k) => k.kind - Math.floor(k.kind) < 0.3);
  assert.ok(doors.length > houses.length * 0.9, `${doors.length} of ${houses.length} houses with a door`);
  const STEP = 0.25 * M;
  const solid = [...blocks.filter((k) => k.part === "court" || k.kind >= KIND.room || (k.kind === KIND.yard && k.h > 1.2 * M)).map(box), ...homes.slice(0, 2), kept];
  const key = (i, j) => i * 1000 + j;
  const shut = new Set();
  for (const b of solid) {
    const r = Math.hypot(b.hw, b.hd) + 0.3 * M;
    for (let i = Math.floor((b.x - r) / STEP); i <= (b.x + r) / STEP; i++)
      for (let j = Math.floor((b.z - r) / STEP); j <= (b.z + r) / STEP; j++) if (gapBetween({ x: i * STEP, z: j * STEP, yaw: 0, hw: 0, hd: 0 }, b) < 0.3 * M) shut.add(key(i, j));
  }
  const seen = new Set();
  const next = streets.flatMap((st) => st.points.map(([x, z]) => [Math.round(x / STEP), Math.round(z / STEP)]));
  while (next.length) {
    const [i, j] = next.pop();
    if (Math.abs(i) > 272 || Math.abs(j) > 232 || seen.has(key(i, j)) || shut.has(key(i, j))) continue;
    seen.add(key(i, j));
    next.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  const reached = doors.filter((k) => {
    const [t, out] = [doorOf(k.w), k.d / 2 + 0.5 * M];
    const [x, z] = [k.x + Math.cos(k.yaw) * t + Math.sin(k.yaw) * out, k.z - Math.sin(k.yaw) * t + Math.cos(k.yaw) * out];
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (seen.has(key(Math.round(x / STEP) + a, Math.round(z / STEP) + b))) return true;
    return false;
  });
  assert.ok(reached.length > doors.length * 0.9, `${reached.length} of ${doors.length} doors reached from a lane`);
});

test("the same houses always give the same rooms", () => assert.deepEqual(build().blocks, built.blocks));

test("a Greek or Roman city is built of blocks under tiles, Roma's taller but never over 21 m", () => {
  const flat = { river: true, ground: () => 0, look: () => ({ color: "#e4d6bd", kind: KIND.tiled }) };
  for (const [tiled, least, most] of [["roma", 2, 6], ["other", 1, 3]]) {
    const { blocks } = build({ ...flat, tiled });
    const houses = blocks.filter((k) => k.part === "tiled");
    assert.ok(houses.length > 12, `${houses.length} blocks`);
    assert.ok(!blocks.some((k) => k.part === "court" || k.part === "yard"), "a flat roof among the tiles");
    for (const k of houses) {
      const floors = Math.round((k.kind - KIND.tiled) * 10);
      assert.ok(floors >= least && floors <= most, `${floors} floors`);
      assert.ok(k.h < 21.4 * M, `${k.h / M} m high`);
      for (const st of streets) for (const [x, z] of st.points) assert.ok(gapBetween({ x, z, yaw: 0, hw: 0, hd: 0 }, box(k)) > st.width / 2 - 0.5 * M, "a block in the street");
      for (const h of homes) assert.ok(gapBetween({ x: h.x + Math.sin(h.yaw) * (h.hd + 0.8 * M), z: h.z + Math.cos(h.yaw) * (h.hd + 0.8 * M), yaw: h.yaw, hw: 0.4 * M, hd: 0.4 * M }, box(k)) > 0, "a block before a door");
    }
  }
});

test("a village has rooms and courts only by its houses, of one storey", () => {
  const { blocks } = build({ village: true, ground: () => 0 });
  const rooms = blocks.filter((k) => k.kind >= KIND.room && k.y < 1 * M);
  assert.ok(rooms.length > 4 && rooms.length < built.blocks.filter((k) => k.kind >= KIND.room).length * 0.7, `${rooms.length} rooms`);
  for (const k of rooms) {
    assert.ok(homes.some((h) => gapBetween(h, box(k)) < 9 * M), "a room far from every house");
    assert.ok(k.h < 4.5 * M, "a second storey");
  }
});
