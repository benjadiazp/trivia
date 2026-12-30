import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three/webgpu";
import { map } from "../map-imports.mjs";

const { createGpuModels } = await map("webgpu/models.ts");
const { createModelBuffers, upload } = await map("webgpu/modelBuffers.ts");
const { partitionCopies, PLACE_CHUNK } = await map("webgpu/modelCopies.ts");
const { CAST_FROM, CAST_LISTS, FADE, L, STAND, VIEW_LISTS } = await map("webgpu/modelLayout.ts");

const house = (x, options) => ({
  model: "house-isr-0",
  position: new THREE.Vector3(x, 0, -x),
  yaw: 0,
  scale: 1,
  ...options,
});

test("a placement keeps town, loose, CPU-moving and GPU-driven copies in their own ranges", () => {
  const town = house(1);
  const walking = house(2, { dynamic: true });
  const crowd = house(3, { dynamic: true, driven: true });
  const loose = house(4);
  const moving = house(5, { dynamic: true });
  const base = [town, walking, crowd, house(6, { model: "absent-model" })];
  const result = partitionCopies(base, [moving, loose], 2, 100, false).next().value;
  assert.deepEqual(result.next, [town, loose, walking, moving, crowd]);
  assert.equal(result.townStill, 1);
  assert.equal(result.stillFrom, 1);
  assert.equal(result.firstDynamic, 2);
  assert.equal(result.movingFrom, 1);
  assert.equal(result.firstDriven, 4);
  assert.equal(result.room, 100);
});

test("a large placement can pause before sorting finishes without writing the live slots", () => {
  const copy = house(1, { slotA: 10, slotB: 3 });
  const base = new Array(PLACE_CHUNK * 8).fill(copy);
  const steps = partitionCopies(base, [], base.length, 0, true);
  assert.deepEqual(steps.next(), { value: "sort", done: false });
  steps.return();
  assert.deepEqual([copy.slotA, copy.slotB], [10, 3]);
});

test("cancelling growth preserves live bindings and a finished swap retires them after three frames", (t) => {
  const buffers = createModelBuffers({}, true);
  t.after(() => buffers.dispose());
  const first = buffers.makeBuffers(8);
  buffers.publish(8, first);
  const node = buffers.bind(() => buffers.current.posYaw, "vec4");
  assert.equal(buffers.S, VIEW_LISTS + CAST_LISTS);
  // Four compute-only state arrays share the list's initial zero allocation.
  for (const a of [first.animState, first.lastPos, first.spareAnim, first.sparePos]) {
    assert.equal(a.array.buffer, first.list.array.buffer);
    assert.notEqual(a, first.list);
  }
  assert.notEqual(first.posYaw.array.buffer, first.list.array.buffer);
  const growing = buffers.resizeSteps(16);
  assert.equal(growing.next().value, "buffers");
  growing.return();
  buffers.dropComing();
  assert.equal(node.value, first.posYaw);
  assert.equal(buffers.capU.value, 8);

  const old = first.posYaw;
  assert.equal([...buffers.resizeSteps(16)].length, Object.keys(first).length);
  assert.notEqual(node.value, old);
  assert.equal(node.value, buffers.current.posYaw);
  assert.equal(buffers.capU.value, 16);
  buffers.releaseRetired();
  buffers.releaseRetired();
  assert.equal(old.array.length, 32);
  buffers.releaseRetired();
  assert.equal(old.array.length, 4);
});

test("merging upload ranges keeps earlier writes for a draw that has been asleep", () => {
  const attr = new THREE.StorageBufferAttribute(new Float32Array(256), 4);
  for (let i = 0; i < 8; i++) upload(attr, i * 5 + 2, i * 5 + 3);
  upload(attr, 1, 2);
  assert.deepEqual(attr.updateRanges, [{ start: 4, count: 37 * 4 }]);
  attr.dispose();
});

test("the same model draws separate fade and shadow lists and forgets replaced copies", (t) => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(16, 2, -16);
  // No GPU calls here. Build actual procedural geometry, materials and
  // compute nodes, stopping before the first renderer dispatch.
  const renderer = { compileComputeAsync: async () => {} };
  const models = createGpuModels(scene, camera, renderer, () => {}, undefined, undefined, true);
  t.after(() => models.dispose());
  const old = house(16.25, { slotA: -1, slotB: -1 });
  models.set([old]);
  const slots = new Set(models.group.children.map((mesh) => mesh.userData.level));
  assert.deepEqual(slots, new Set([L - 1, FADE + L - 1, STAND, ...CAST_FROM.map((start, c) => start + L - 1 - c)]));
  assert.deepEqual(models.copiesOf(old.model)[0].pos, [0.25, 0, -0.25, 0]);
  assert.equal(models.driven.slotOf(old), 0);
  const replacement = house(16.5, { slotA: -1, slotB: -1 });
  models.set([replacement]);
  assert.equal(models.driven.slotOf(old), -1);
  assert.equal(models.driven.slotOf(replacement), 0);
  assert.deepEqual(models.copiesOf(old.model)[0].pos, [0.5, 0, -0.5, 0]);
});
