import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { Vector3 } from "three";
import { map } from "../map-imports.mjs";

const root = new URL("../../", import.meta.url);
const { HOLD_WALK, withHoldWalk } = await map("holdWalk.ts");
const { retargeter, strideOf } = await map("mixamo.ts");
const { MODELS } = await map("models.ts");

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.readBinary(readFileSync(new URL(`public${MODELS.isaac.anim.file}`, root)));
const file = { ...doc.getRoot().listScenes()[0].getExtras().mixamo, tracks: {} };
for (const a of doc.getRoot().listAnimations())
  file.tracks[a.getName()] = a.listChannels().map((ch) => ({ bone: ch.getTargetNode().getName(), path: ch.getTargetPath(), times: ch.getSampler().getInput().getArray(), values: ch.getSampler().getOutput().getArray() }));
const set = withHoldWalk(file);
/** The skeleton in a level's scene extras: the JSON part of its file. */
const skeleton = (model) => {
  const glb = readFileSync(new URL(`public${MODELS[model].files[0]}`, root));
  return JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))).scenes[0].extras.mixamoRig;
};

test("the holding walk is at the same rows in the models' list and in the clips", () => {
  const own = set.layout[HOLD_WALK];
  const people = Object.entries(MODELS).filter(([, m]) => m.anim?.family === "mixamo");
  assert.ok(people.length > 40);
  for (const [id, { anim }] of people) {
    const { start, frames, seconds } = anim.clips[HOLD_WALK];
    assert.deepEqual([id, anim.file, start, frames], [id, MODELS.isaac.anim.file, own.start, own.frames]);
    // (The list rounds its seconds.)
    assert.ok(Math.abs(seconds - own.seconds) < 1e-3);
  }
});

for (const model of ["isaac", "israelite-fisherman", "sara"])
  test(`${model} holds both hands in front at the waist, and walks as far a step`, () => {
    const r = retargeter(skeleton(model), set);
    const hands = () => {
      const { frames, seconds } = set.layout[HOLD_WALK];
      const sum = [new Vector3(), new Vector3()];
      for (let k = 0; k < frames; k++) {
        const w = r.pose(HOLD_WALK, (k * seconds) / frames);
        ["LeftHand", "RightHand"].forEach((h, i) => sum[i].add(new Vector3().setFromMatrixPosition(w[r.keys.indexOf(h)])));
      }
      return sum.map((v) => v.divideScalar(frames));
    };
    const [left, right] = hands();
    // (In `carry-walk` the left hangs at 0.72, beside the leg.)
    for (const { y } of [left, right]) assert.ok(y > 0.82 && y < 1.1, `a hand at ${y}`);
    assert.ok(Math.abs(left.y - right.y) < 0.1 && left.z > 0.3 && right.z > -0.05);
    assert.ok(Math.abs(strideOf(skeleton(model), set, HOLD_WALK) - strideOf(skeleton(model), set, "carry-walk")) < 1e-6);
  });
