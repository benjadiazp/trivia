// The houses' shade on the streets (houseShade.ts `castAway`): it falls away
// from the sun, as far as the house is high, and leaves the sunny side alone.
import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { castAway } = await map("houseShade.ts");

const size = 128;
/** A house 6 m high and 8 by 8 texels (1 m) in the middle; whether the ground (0.1 m) is in its shade at a texel. */
function shadeFrom(sun, wall = 6) {
  const [tops, covers, high, share] = Array.from({ length: 4 }, () => new Float32Array(size * size));
  for (let j = 60; j < 68; j++)
    for (let i = 60; i < 68; i++) {
      tops[j * size + i] = wall;
      covers[j * size + i] = 1;
    }
  const n = Math.hypot(sun.x, sun.y, sun.z);
  castAway({ tops, covers, size, metres: 1, sun: { x: sun.x / n, y: sun.y / n, z: sun.z / n }, high, share });
  return (i, j) => share[j * size + i] > 0.5 && high[j * size + i] > 0.1;
}

test("the shade falls away from the sun, as long as the house is high", () => {
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const dark = shadeFrom({ x, y: 1, z });
    // From the house's side: 4 texels from its middle, then 6 m of shade.
    const at = (d) => dark(Math.round(63.5 - x * d), Math.round(63.5 - z * d));
    assert.ok(at(7), `in the shade, sun ${x},${z}`);
    assert.ok(!at(12), `past it, sun ${x},${z}`);
    assert.ok(!at(-7), `on the sunny side, sun ${x},${z}`);
  }
});

test("a slanting sun lays it slantwise, and a town's wall's reaches far at a low one", () => {
  const dark = shadeFrom({ x: 1, y: 1, z: 0.5 });
  assert.ok(dark(57, 61));
  assert.ok(!dark(57, 69));
  const low = shadeFrom({ x: 1, y: 0.25, z: 0.02 }, 10);
  assert.ok(low(26, 63), "36 m off a wall of 10");
  assert.ok(!low(16, 63));
});

test("no sun over the horizon, no shade", () => {
  const dark = shadeFrom({ x: 1, y: 0.01, z: 0 });
  assert.ok(!dark(57, 63));
});
