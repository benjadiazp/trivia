import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PerspectiveCamera, Scene } from "three";
import { map } from "../map-imports.mjs";

const { createSigns } = await map("signs.ts");
const { tableauFrame } = await map("tableau.ts");
const journeys = JSON.parse(readFileSync(new URL("../../src/data/journeys.json", import.meta.url), "utf8"));
const steps = journeys.flatMap((j) => j.steps).flatMap((s) => {
  const of = (type) => s.scene?.effects?.find((e) => e.type === type);
  return of("sign") ? [{ sign: of("sign").scene, tableau: of("tableau").id, seconds: s.scene.seconds }] : [];
});
const project = (lat, lon) => [(lon - 35) * 9.4, (32 - lat) * 11.1];

test("what comes from the sky is the same at the same second, and none of it is lost", () => {
  assert.equal(steps.length, 11);
  const camera = new PerspectiveCamera();
  const signs = createSigns({ scene: new Scene(), camera, project, groundAt: () => 0.01, sound() {}, emit() {}, note() {} });
  for (const { sign, tableau, seconds } of steps) {
    const [x, z] = tableauFrame(tableau, project).xz(0, -20);
    camera.position.set(x, 0.0102, z);
    camera.updateMatrixWorld();
    const picture = (t) => {
      const sky = signs.at(sign, tableau, t, false);
      return JSON.stringify([sky, ...signs.group.children.map((m) => {
        if (!m.visible) return 0;
        if (m.isInstancedMesh) return [m.count, ...m.instanceMatrix.array.slice(0, m.count * 16)];
        const g = m.geometry;
        // All the room there is: some would have been left out.
        assert.ok(g.drawRange.count < g.index.count, `${sign} at ${t} s: too many pictures`);
        const p = g.getAttribute("position").array.slice(0, (g.drawRange.count / 6) * 12);
        assert.ok(p.every(Number.isFinite), `${sign} at ${t} s`);
        return [...p];
      })]);
    };
    for (let t = 0; t <= seconds; t += seconds / 7) {
      const first = picture(t);
      picture(seconds - t);
      assert.equal(picture(t), first, `${sign} at ${t} s`);
    }
  }
  signs.dispose();
});
