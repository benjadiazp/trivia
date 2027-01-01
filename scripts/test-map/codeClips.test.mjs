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
  const sitting = new Set(Object.values(tableaux).flatMap(({ cast }) => cast.filter((c) => c.clip === "sit-ground" || c.clip === "tell-ground").map((c) => baseOf(c.model))));
  assert.ok(sitting.size > 5);
  // The hem of a long robe, or a bag, that goes with the legs' bones and lies
  // under the ground: looked at in Filipos and Listra, it doesn't show. Few of
  // their points may do so, no more: the legs themselves stay on top.
  const loose = new Set(["pablo", "rebeca", "lot"]);
  for (const model of sitting) {
    // (A cloak's end may lie in it.)
    const heights = (await skinned(model, "sit-ground", 0)).filter((p) => /Hips|Leg|Foot/.test(p.bone)).map((p) => p.at.y);
    const low = Math.min(...heights);
    if (loose.has(model)) {
      const under = heights.filter((y) => y < -0.03).length / heights.length;
      assert.ok(low < 0.03 && low > -0.2 && under < 0.05, `${model}: ${(under * 100).toFixed(1)} % of it is in the ground, down to ${low.toFixed(3)} m`);
    } else assert.ok(low < 0.03 && low > -0.08, `${model}: its lowest point is at ${low.toFixed(3)} m`);
  }
});

/** Where a bone of someone in a scene is: right, ahead and up of the scene's middle, metres. */
async function boneAt(c, bone, t) {
  const rig = (await read(MODELS[baseOf(c.model)].files[0])).getRoot().listScenes()[0].getExtras().mixamoRig;
  const p = new Vector3().setFromMatrixPosition(retargeter(rig, set).pose(c.clip, t)[rig.names.findIndex((n) => boneKey(n) === bone)]);
  const [a, x, z] = [(c.face * Math.PI) / 180, ...(c.to ?? [c.x, c.z])];
  // (A model's left is +x; a scene's right is.)
  return new Vector3(x - p.x * Math.cos(a) + p.z * Math.sin(a), p.y, z + p.x * Math.sin(a) + p.z * Math.cos(a));
}

test("Aarón and Hur have their hands on Moisés's forearms, both held up", async () => {
  const [moises, aaron, hur] = ["moises", "aaron-antes", "hur"].map((m) => tableaux.amalec.cast.find((c) => c.model === m));
  for (const [who, side] of [[aaron, "Left"], [hur, "Right"]]) {
    const [elbow, wrist] = [await boneAt(moises, `${side}ForeArm`, 0), await boneAt(moises, `${side}Hand`, 0)];
    assert.ok(wrist.y > elbow.y + 0.15 && elbow.y > 0.9, `${side}: his hand is down`);
    const middle = elbow.add(wrist).divideScalar(2);
    const near = Math.min(...(await Promise.all(["LeftHand", "RightHand"].map((h) => boneAt(who, h, 0)))).map((h) => h.distanceTo(middle)));
    assert.ok(near < 0.2, `${who.model}: his nearest hand is ${near.toFixed(2)} m away`);
  }
});

test("José's and Jacob's hands reach behind each other", async () => {
  const pair = ["jacob", "jose-gobernante"].map((m) => tableaux.gosen.cast.find((c) => c.model === m));
  assert.equal(pair[0].begin, pair[1].begin);
  for (const [a, b] of [pair, [...pair].reverse()]) {
    const chest = await boneAt(b, "Spine1", 2);
    for (const side of ["Left", "Right"]) {
      const hand = await boneAt(a, `${side}Hand`, 2);
      assert.ok(Math.hypot(hand.x - chest.x, hand.z - chest.z) < 0.35, `${a.model}: his ${side} hand is far from the other's back`);
    }
  }
});

test("Lot, his wife and his daughters are held by the hand as they are led out", async () => {
  const walkers = tableaux["sodoma-salida"].cast.filter((c) => /^(lead-walk|led-)/.test(c.clip));
  const leaders = walkers.filter((c) => c.clip === "lead-walk");
  assert.equal(walkers.length, 6);
  for (const one of walkers.filter((c) => c.clip !== "lead-walk")) {
    const leader = leaders.find((c) => c.to[1] === one.to[1]);
    const [his, theirs] = one.clip === "led-left" ? ["LeftHand", "RightHand"] : ["RightHand", "LeftHand"];
    for (const t of [0, 0.3, 0.6]) {
      const apart = (await boneAt(leader, his, t)).distanceTo(await boneAt(one, theirs, t));
      // (From wrist to wrist: two hands lie between.)
      assert.ok(apart < 0.24, `${one.model} at ${one.x}: ${apart.toFixed(2)} m from hand to hand`);
    }
  }
});
