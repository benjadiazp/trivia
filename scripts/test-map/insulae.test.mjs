import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { insulaSteps } = await map("townInsulae.ts");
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
const build = () => {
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

test("the same houses always give the same rooms", () => assert.deepEqual(build().blocks, built.blocks));
