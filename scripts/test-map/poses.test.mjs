import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { map } from "../map-imports.mjs";

const json = (name) => JSON.parse(readFileSync(new URL(`../../src/data/${name}.json`, import.meta.url), "utf8"));
await map("animation.ts"); // (It adds the clips made in code.)
const { MODELS: models } = await map("models.ts");
const { aliases } = json("aliases");
const clipsOf = (m) => (models[m] ?? models[aliases[m]?.base])?.anim?.clips;

// (`look` and `idle` are left out: whoever lacks them stands, which is much the same.)
const ACTIONS = new Set(["talk", "pray", "sit", "sit-ground", "point", "carry", "bow", "work", "water", "kneel", "arms-up", "hold-up", "embrace", "angry", "raise-staff", "spread-hands", "lead-walk", "led-left", "led-right"]);

test("whoever a story's scene gives something to do has a model that can do it", () => {
  const bad = [];
  for (const [id, { cast }] of Object.entries(json("tableaux").tableaux))
    for (const c of cast) if (ACTIONS.has(c.clip) && clipsOf(c.model) && !clipsOf(c.model)[c.clip]) bad.push(`${id}: ${c.model} can't ${c.clip}`);
  assert.deepEqual(bad, []);
});

test("a carrying walk steps with the distance covered, no faster than a brisk pace, and stops with the story", async () => {
  const { clipState, steppedClip } = await map("animation.ts");
  const { anim } = models[aliases.townsman.base];
  const { seconds, stride } = anim.clips["carry-walk"];
  const phase = (metres, time) => {
    const [, frames, , start] = clipState(anim, steppedClip(anim, "carry-walk", metres, time, 7));
    // (Above zero: on the story's clock, not the one that never stops.)
    assert.ok(frames > 0);
    return (7 - start) / seconds;
  };
  assert.ok(Math.abs(phase(stride * 2.5, 10) - 0.5) < 1e-9);
  assert.ok(Math.abs(phase(1000, 2) - 0.2) < 1e-9);
});

test("whoever holds something carries it, and the thing exists", () => {
  const code = readFileSync(new URL("../../src/app/estudio/mapa/tableau.ts", import.meta.url), "utf8");
  const bad = [];
  let held = 0;
  for (const [id, { cast }] of Object.entries(json("tableaux").tableaux))
    for (const c of cast) {
      if (!c.holds) continue;
      held++;
      if (c.clip !== "carry" || !code.includes(`"${c.holds}": `)) bad.push(`${id}: ${c.model} holds ${c.holds}`);
    }
  assert.deepEqual(bad, []);
  assert.ok(held > 0);
});
