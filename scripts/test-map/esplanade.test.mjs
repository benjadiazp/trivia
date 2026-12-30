import assert from "node:assert/strict";
import test from "node:test";
import { map } from "../map-imports.mjs";

const { monument } = await map("monuments.ts");

// The temple mount as townBuild.ts places it: people, courts and stairs stand
// at `H` over its base. Drawn 20 cm higher, the paving cut off their feet, the
// hems and legs of whoever sat, and hid the soft shadows under them.
const [W, D, H, BASE] = [485, 280, 30, 6];
// Its four corners, as slanted as the real ones (x, z).
const SHAPE = [-242, -128, 236, -140, 242, 140, -229, 106];

/** The heights, over the esplanade, of the level faces that look up at (x, z). */
function floorsAt(g, x, z) {
  const p = g.getAttribute("position").array;
  const n = g.getAttribute("normal").array;
  const out = [];
  for (let i = 0; i < p.length; i += 9) {
    if (n[i + 1] < 0.99) continue;
    const [ax, ay, az, bx, , bz, cx, , cz] = p.subarray(i, i + 9);
    const side = (px, pz, qx, qz) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
    const [u, v, w] = [side(ax, az, bx, bz), side(bx, bz, cx, cz), side(cx, cz, ax, az)];
    const y = ay - H - BASE;
    // (Not the foot of its plinth, 30 m under.)
    if (y > -1 && ((u > 0 && v > 0 && w > 0) || (u < 0 && v < 0 && w < 0))) out.push(y);
  }
  return out;
}

test("the esplanade is one paved sheet at the height people stand on, out to its slanted walls", () => {
  const g = monument("monte-templo", W, D, H, BASE, SHAPE);
  // The middle, and the wedges between the slabs' old square and each wall.
  for (const [x, z] of [[1.3, 2.1], [-100.7, 60.2], [231.1, -130.3], [200.3, 133.2], [-233.1, -100.4], [100.2, -132.1]]) {
    const floors = floorsAt(g, x, z);
    assert.equal(floors.length, 1, `${floors.length} sheets at ${x}, ${z}: ${floors}`);
    assert.ok(Math.abs(floors[0]) < 1e-4, `the paving is ${floors[0]} m off at ${x}, ${z}`);
  }
});

test("a mount without its outline is paved to its edges", () => {
  const g = monument("monte-templo", W, D, H, BASE);
  for (const [x, z] of [[0.3, 0.7], [W / 2 - 0.4, D / 2 - 0.3], [-W / 2 + 0.4, 0.2]]) {
    const floors = floorsAt(g, x, z);
    assert.ok(floors.length === 1 && Math.abs(floors[0]) < 1e-4, `${floors} at ${x}, ${z}`);
  }
});
