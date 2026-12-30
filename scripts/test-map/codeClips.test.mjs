import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { Matrix4, Vector3 } from "three";
import { map } from "../map-imports.mjs";

const root = new URL("../../", import.meta.url);
const { boneKey, retargeter } = await map("mixamo.ts");
const { withHoldWalk } = await map("holdWalk.ts");
const { CODE_CLIPS, withCodeClips } = await map("codeClips.ts");
const { baseOf } = await map("aliases.ts");
const { MODELS } = await map("models.ts");
const { tableaux } = JSON.parse(readFileSync(new URL("src/data/tableaux.json", root), "utf8"));

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const read = (file) => io.readBinary(readFileSync(new URL(`public${file}`, root)));
const doc = await read(MODELS.isaac.anim.file);
const clips = { ...doc.getRoot().listScenes()[0].getExtras().mixamo, tracks: {} };
for (const a of doc.getRoot().listAnimations())
  clips.tracks[a.getName()] = a.listChannels().map((ch) => ({ bone: ch.getTargetNode().getName(), path: ch.getTargetPath(), times: ch.getSampler().getInput().getArray(), values: ch.getSampler().getOutput().getArray() }));
const set = withCodeClips(withHoldWalk(clips));

/** Where the points of a person's skin are at t seconds into a clip, each with the bone it goes with most. */
async function skinned(model, clip, t) {
  const glb = await read(MODELS[baseOf(model)].files[0]);
  const rig = glb.getRoot().listScenes()[0].getExtras().mixamoRig;
  const node = glb.getRoot().listNodes().find((n) => n.getMesh());
  const local = new Matrix4().fromArray(node.getWorldMatrix());
  const [pos, joints, weights] = ["POSITION", "JOINTS_0", "WEIGHTS_0"].map((a) => node.getMesh().listPrimitives()[0].getAttribute(a));
  const skin = retargeter(rig, set).skin(clip, t);
  return Array.from({ length: pos.getCount() }, (_, i) => {
    const rest = new Vector3(...pos.getElement(i, [])).applyMatrix4(local);
    const [j, w] = [joints.getElement(i, []), weights.getElement(i, [])];
    const at = new Vector3();
    j.forEach((b, c) => at.addScaledVector(rest.clone().applyMatrix4(skin[b]), w[c]));
    return { at, bone: boneKey(rig.names[j[w.indexOf(Math.max(...w))]]) };
  });
}

test("the clips made in code are where the models' list says", () => {
  for (const [id, { anim }] of Object.entries(MODELS)) {
    if (anim?.family !== "mixamo") continue;
    for (const name of CODE_CLIPS) {
      const [listed, made] = [anim.clips[name], set.layout[name]];
      assert.deepEqual([listed.start, listed.frames, listed.seconds], [made.start, made.frames, made.seconds], `${id}: ${name}`);
    }
  }
});

test("whoever sits on the ground sits on it: not over it, nor cut by it", async () => {
  const sitting = new Set(Object.values(tableaux).flatMap(({ cast }) => cast.filter((c) => c.clip === "sit-ground").map((c) => baseOf(c.model))));
  assert.ok(sitting.size > 5);
  for (const model of sitting) {
    // (A cloak's end may lie in it.)
    const low = Math.min(...(await skinned(model, "sit-ground", 0)).filter((p) => /Hips|Leg|Foot/.test(p.bone)).map((p) => p.at.y));
    assert.ok(low < 0.01 && low > -0.13, `${model}: its lowest point is at ${low.toFixed(3)} m`);
  }
});
