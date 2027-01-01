import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const { tableaux } = JSON.parse(readFileSync(new URL("../../src/data/tableaux.json", import.meta.url), "utf8"));
// Here the seat is part of the model: the stone ledge beside Jacob's well.
const LEDGE = new Set(["sicar"]);

test("whoever sits in a story's scene has a seat (on the ground: `sit-ground`)", () => {
  const bad = [];
  for (const [id, { cast }] of Object.entries(tableaux)) {
    if (LEDGE.has(id)) continue;
    const seats = cast.filter((c) => ["+bench", "+seat", "+stool", "+bed"].includes(c.model));
    for (const c of cast)
      if ((c.clip === "sit" || c.clip === "arms-up") && !c.up && !seats.some((s) => Math.hypot(s.x - c.x, s.z - c.z) < 0.35)) bad.push(`${id}: ${c.model} at ${c.x}, ${c.z}`);
  }
  assert.deepEqual(bad, []);
});
