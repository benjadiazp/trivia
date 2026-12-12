// Checks the Mixamo retarget (src/app/estudio/mapa/mixamo.ts) of every clip
// of the shared file on some people's levels: no broken numbers, feet on
// the ground (the lowest toe over each clip against the toes at rest), the
// hips' height, the walk's stride, and that the clips' own skeleton played
// on itself gives back each clip's bones exactly (the T-pose references
// cancel out).
//
//   node scripts/models/mixamo-check.mjs <mixamo-clips.glb> <lod0.glb with skin> …
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { Matrix4, Quaternion, Vector3 } from "three";
import { bakeClips, boneKey, retargeter, strideOf } from "../../src/app/estudio/mapa/mixamo.ts";
import { rigOf } from "./mixamo-rig.mjs";

const [clipsGlb, ...people] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(clipsGlb);
const set = { ...doc.getRoot().listScenes()[0].getExtras().mixamo, tracks: {} };
for (const a of doc.getRoot().listAnimations())
  set.tracks[a.getName()] = a.listChannels().map((ch) => ({ bone: ch.getTargetNode().getName(), path: ch.getTargetPath(), times: ch.getSampler().getInput().getArray(), values: ch.getSampler().getOutput().getArray() }));

// The clips on their own skeleton, against plain forward kinematics of the file's nodes.
{
  const sk = set.skeleton;
  const r = retargeter(sk, set);
  let worst = 0;
  for (const [name, c] of Object.entries(set.layout)) {
    for (const t of [0, Math.round(c.seconds * 10) / 30, Math.round(c.seconds * 24) / 30]) {
      const w = r.pose(name, t);
      const at = t + c.from;
      const local = sk.rest.map((x) => ({ t: new Vector3(x[0], x[1], x[2]), q: new Quaternion(x[3], x[4], x[5], x[6]), s: new Vector3(x[7], x[8], x[9]) }));
      for (const tr of set.tracks[name]) {
        const i = sk.names.findIndex((n) => boneKey(n) === boneKey(tr.bone));
        const k = Math.max(0, Array.from(tr.times).findIndex((x) => x >= at - 1e-6));
        if (tr.path === "rotation") local[i].q.fromArray(tr.values, k * 4);
        else local[i].t.fromArray(tr.values, k * 3);
      }
      const world = [];
      const order = sk.names.map((_, i) => i).sort((a, b) => depth(a) - depth(b));
      function depth(i) {
        return sk.parents[i] < 0 ? 0 : 1 + depth(sk.parents[i]);
      }
      for (const i of order) {
        const m = new Matrix4().compose(local[i].t, local[i].q, local[i].s);
        world[i] = (sk.parents[i] < 0 ? new Matrix4().fromArray(sk.base) : world[sk.parents[i]].clone()).multiply(m);
      }
      // Turns only (the clips' armature is in centimetres under a scaled
      // node; a person's bones keep unit scale, so places aren't comparable).
      for (let i = 0; i < sk.names.length; i++) {
        const a = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(w[i]));
        const b = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(world[i]));
        worst = Math.max(worst, a.angleTo(b));
      }
    }
  }
  console.log(`clips on their own skeleton: largest turn off by ${((worst * 180) / Math.PI).toFixed(3)}° (sampled at keyframes)`);
}

for (const path of people) {
  const person = rigOf(await io.read(path), path);
  const r = retargeter(person, set);
  const toes = ["LeftToeBase", "RightToeBase"].map((n) => r.keys.indexOf(n));
  const hips = r.keys.indexOf("Hips");
  const restToe = Math.min(...toes.map((i) => worldY(person, i)));
  const lines = [];
  for (const [name, c] of Object.entries(set.layout)) {
    let low = Infinity;
    let hi = -Infinity;
    let hl = Infinity;
    for (let k = 0; k < c.frames; k++) {
      const w = r.pose(name, (k * c.seconds) / c.frames);
      for (const i of toes) low = Math.min(low, new Vector3().setFromMatrixPosition(w[i]).y);
      const hy = new Vector3().setFromMatrixPosition(w[hips]).y;
      hi = Math.max(hi, hy);
      hl = Math.min(hl, hy);
    }
    const stride = name.startsWith("walk") ? ` stride ${strideOf(person, set, name).toFixed(2)} m` : "";
    lines.push(`${name}: lowest toe ${(low * 100).toFixed(1)} cm (rest ${(restToe * 100).toFixed(1)}), hips ${hl.toFixed(2)}-${hi.toFixed(2)} m${stride}`);
  }
  const data = bakeClips(person, set);
  const bad = data.some((h) => (h & 0x7c00) === 0x7c00);
  console.log(path, `\n  ${lines.join("\n  ")}\n  texture ${data.length * 2} bytes, ${bad ? "HAS NaN/Inf" : "no NaN"}`);
}

function worldY(sk, i) {
  let m = new Matrix4();
  const chain = [];
  for (let j = i; j >= 0; j = sk.parents[j]) chain.unshift(j);
  for (const j of chain) {
    const x = sk.rest[j];
    m = m.multiply(new Matrix4().compose(new Vector3(x[0], x[1], x[2]), new Quaternion(x[3], x[4], x[5], x[6]), new Vector3(x[7], x[8], x[9])));
  }
  return new Vector3().setFromMatrixPosition(m).y;
}
