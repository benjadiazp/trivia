import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from "three";
import { map } from "../map-imports.mjs";

const root = new URL("../../", import.meta.url);
const { BARE, boneLegs, grounded } = await map("legs.ts");
const { boneKey, retargeter } = await map("mixamo.ts");
const { HOLD_WALK: HOLD, withHoldWalk } = await map("holdWalk.ts");
const { withCodeClips } = await map("codeClips.ts");
const { ALIASES } = await map("aliases.ts");
const { MODELS } = await map("models.ts");

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const read = (file) => io.readBinary(readFileSync(new URL(`public${file}`, root)));
const doc = await read(MODELS.isaac.anim.file);
const clips = { ...doc.getRoot().listScenes()[0].getExtras().mixamo, tracks: {} };
for (const a of doc.getRoot().listAnimations())
  clips.tracks[a.getName()] = a.listChannels().map((ch) => ({ bone: ch.getTargetNode().getName(), path: ch.getTargetPath(), times: ch.getSampler().getInput().getArray(), values: ch.getSampler().getOutput().getArray() }));
const set = withCodeClips(withHoldWalk(clips));

async function level(file) {
  const glb = await read(file);
  const rig = glb.getRoot().listScenes()[0].getExtras().mixamoRig;
  const node = glb.getRoot().listNodes().find((n) => n.getMesh());
  const [prim] = node.getMesh().listPrimitives();
  const g = new BufferGeometry();
  for (const [name, from] of [["position", "POSITION"], ["skinIndex", "JOINTS_0"], ["skinWeight", "WEIGHTS_0"]]) {
    const a = prim.getAttribute(from);
    g.setAttribute(name, new BufferAttribute(a.getArray().slice(), a.getElementSize(), a.getNormalized()));
  }
  g.setIndex(new BufferAttribute(prim.getIndices().getArray().slice(), 1));
  return { rig, g, local: new Matrix4().fromArray(node.getWorldMatrix()) };
}

/** The most any edge of the legs grows in a clip, in metres. */
function torn({ rig, g, local, legs: mine }, clip) {
  const r = retargeter(rig, set);
  const [pos, index, weight] = ["position", "skinIndex", "skinWeight"].map((n) => g.getAttribute(n));
  const rest = Array.from({ length: pos.count }, (_, i) => new Vector3().fromBufferAttribute(pos, i).applyMatrix4(local));
  let most = 0;
  const v = new Vector3();
  for (let k = 0; k < 6; k++) {
    const skin = r.skin(clip, (k * set.layout[clip].seconds) / 6);
    const now = rest.map((p, i) => {
      const to = new Vector3();
      for (let c = 0; c < 4; c++) if (weight.getComponent(i, c)) to.addScaledVector(v.copy(p).applyMatrix4(skin[index.getComponent(i, c)]), weight.getComponent(i, c));
      return to;
    });
    for (let t = 0; t < g.index.count; t += 3)
      for (let e = 0; e < 3; e++) {
        const [a, b] = [g.index.getX(t + e), g.index.getX(t + ((e + 1) % 3))];
        if (mine.has(a) && mine.has(b)) most = Math.max(most, now[a].distanceTo(now[b]) - rest[a].distanceTo(rest[b]));
      }
  }
  return most;
}

for (const model of Object.keys(BARE))
  MODELS[model].files.forEach((file, lod) =>
    test(`${model}, level ${lod}: the legs hold together, each on its own side`, async () => {
      const it = await level(file);
      const faces = it.g.index.count;
      const before = it.g.getAttribute("skinIndex").array.slice();
      const all = it.g.getAttribute("position");
      const points = Array.from({ length: all.count }, (_, i) => new Vector3().fromBufferAttribute(all, i).applyMatrix4(it.local));
      const legs = (it.legs = new Set(grounded(points, it.g.index)));
      boneLegs(model, it.g, it.local, it.rig);
      const [pos, index, weight] = ["position", "skinIndex", "skinWeight"].map((n) => it.g.getAttribute(n));
      const keys = it.rig.names.map(boneKey);
      let changed = 0;
      for (let i = 0; i < pos.count; i++) {
        const w = [0, 1, 2, 3].map((c) => weight.getComponent(i, c));
        assert.ok(Math.abs(w.reduce((a, b) => a + b) - 1) < 0.02, `weights of ${i}: ${w}`);
        if ([0, 1, 2, 3].some((c) => before[i * 4 + c] !== index.getComponent(i, c))) changed++;
        const p = points[i];
        if (p.y > 0.45 || !legs.has(i)) continue;
        const other = p.x > 0 ? /^Right/ : /^Left/;
        if (Math.abs(p.x) > 0.04) assert.ok(!w.some((n, c) => n > 0.1 && other.test(keys[index.getComponent(i, c)])), `${p.toArray()} follows the other leg`);
      }
      // Only the legs: under two fifths of the body.
      assert.ok(changed > 0 && legs.size < pos.count * 0.4, `${changed}, ${legs.size} of ${pos.count}`);
      const most = Object.fromEntries(["look", "walk", "carry", HOLD, "sit", "kneel", "sit-ground"].map((c) => [c, +torn(it, c).toFixed(3)]));
      // The skin under the clothes is gone, and nothing else is.
      const seen = [...it.g.index.array];
      assert.ok(seen.length < faces && seen.length > faces * 0.85, `${seen.length} of ${faces}`);
      for (let t = 0; t < seen.length; t += 3) assert.ok(!legs.has(seen[t]) || seen.slice(t, t + 3).some((i) => points[i].y <= BARE[model]));
      // (As made, up to half a metre. Sitting bends the hips, under the clothes;
      // on the ground the most is of Josué and the centurion, who never sit so.)
      for (const [clip, d] of Object.entries(most)) assert.ok(d < (clip === "sit-ground" ? 0.26 : clip === "sit" ? 0.2 : 0.16), `${clip}: an edge grows ${d} m`);
    }),
  );

test("nobody else has both legs on one shin", async () => {
  const bad = [];
  for (const [id, { anim, files }] of Object.entries(MODELS)) {
    if (anim?.family !== "mixamo" || id in BARE || ALIASES[id]) continue;
    const { rig, g, local } = await level(files[0]);
    const [pos, index, weight] = ["position", "skinIndex", "skinWeight"].map((n) => g.getAttribute(n));
    const keys = rig.names.map(boneKey);
    const p = new Vector3();
    let [wrong, all] = [0, 0];
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(local);
      if (p.y > 0.45 || Math.abs(p.x) < 0.04) continue;
      const other = p.x > 0 ? /^Right.*(Leg|Foot|Toe)/ : /^Left.*(Leg|Foot|Toe)/;
      all++;
      if ([0, 1, 2, 3].reduce((n, c) => n + (other.test(keys[index.getComponent(i, c)]) ? weight.getComponent(i, c) : 0), 0) > 0.3) wrong++;
    }
    // (A robe's hem follows both legs: 13 % of Raquel's.)
    if (wrong / all > 0.18) bad.push(`${id} ${Math.round((wrong / all) * 100)} %`);
  }
  assert.deepEqual(bad, []);
});

test("points at one place move together: no seam of the texture opens", async () => {
  for (const [id, m] of Object.entries(MODELS)) {
    if (m.anim?.family !== "mixamo") continue;
    const { g } = await level(m.files[0]);
    const [pos, index, weight] = ["position", "skinIndex", "skinWeight"].map((n) => g.getAttribute(n));
    const at = new Map();
    let open = 0;
    for (let i = 0; i < pos.count; i++) {
      const key = [0, 1, 2].map((d) => pos.getComponent(i, d)).join();
      const own = [0, 1, 2, 3].filter((c) => weight.getComponent(i, c)).map((c) => `${index.getComponent(i, c)}:${weight.getComponent(i, c).toFixed(3)}`).sort().join();
      if ((at.get(key) ?? own) !== own) open++;
      at.set(key, own);
    }
    assert.equal(open, 0, `${id}: ${open} points of a seam go with other bones than their twins (scripts/models/mend-weights.mjs)`);
  }
});
