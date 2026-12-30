import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { Vector3 } from "three";
import { map } from "../map-imports.mjs";

const root = new URL("../../", import.meta.url);
const { ROW, ROWER, strokeAt, withMadeClips } = await map("rowing.ts");
const { retargeter } = await map("mixamo.ts");
const { MODELS } = await map("models.ts");

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.readBinary(readFileSync(new URL(`public${MODELS.isaac.anim.file}`, root)));
const file = { ...doc.getRoot().listScenes()[0].getExtras().mixamo, tracks: {} };
for (const a of doc.getRoot().listAnimations())
  file.tracks[a.getName()] = a.listChannels().map((ch) => ({ bone: ch.getTargetNode().getName(), path: ch.getTargetPath(), times: ch.getSampler().getInput().getArray(), values: ch.getSampler().getOutput().getArray() }));
const set = withMadeClips(file);

test("the rowing is at the same rows in the models' list and in the clips", () => {
  const own = set.layout[ROW];
  const people = Object.entries(MODELS).filter(([, m]) => m.anim?.family === "mixamo" && m.anim.clips.sit);
  assert.ok(people.length > 40);
  for (const [id, { anim }] of people) assert.deepEqual([id, anim.clips[ROW]?.start, anim.clips[ROW]?.frames], [id, own.start, own.frames]);
});

test("every clip is at the same rows in the models' list and in the clips, and none over another", () => {
  // (Those made in code are put in by three modules: in two orders, people played one another's.)
  for (const [id, { anim }] of Object.entries(MODELS)) {
    if (anim?.family !== "mixamo" || anim.file !== MODELS.isaac.anim.file) continue;
    // (A few have another's walk under the name.)
    for (const [name, { start, frames }] of Object.entries(anim.clips)) {
      const own = file.layout[name] ? Object.values(file.layout).find((c) => c.start === start) : set.layout[name];
      assert.deepEqual([id, name, start, frames], [id, name, own?.start, own?.frames]);
    }
  }
  let end = 0;
  for (const { start, frames } of Object.values(set.layout).sort((a, b) => a.start - b.start)) {
    assert.ok(start >= end);
    end = start + frames;
  }
});

test("a rower sits, and both hands go with the oar's handle", () => {
  const glb = readFileSync(new URL(`public${MODELS["israelite-fisherman"].files[0]}`, root));
  const r = retargeter(JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))).scenes[0].extras.mixamoRig, set);
  for (let f = 0; f < 30; f += 3) {
    const pose = r.pose(ROW, f / 30);
    const at = (k) => new Vector3().setFromMatrixPosition(pose[r.keys.indexOf(k)]);
    const { back, lift } = strokeAt(f / 30);
    const [y, z] = [0.95 - 0.24 * lift, ROWER.behind + 0.3 * (1 - 2 * back)];
    for (const h of ["LeftHand", "RightHand"]) assert.ok(Math.hypot(at(h).y - y, at(h).z - z) < 0.36, `${h} at ${f}: ${at(h).toArray()} for ${y}, ${z}`);
    assert.ok(at("Hips").y < 0.7 && at("LeftLeg").z > 0.3);
  }
});
