import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { map } from "../map-imports.mjs";

// The falloff is painted on a canvas: a stand-in is enough, nothing is drawn here.
globalThis.document ??= { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const { createContactShadows } = await map("contactShadows.ts");
const { METER } = await map("units.ts");

const person = (x, extra = {}) => ({ model: "isaac", position: new THREE.Vector3(x * METER, 0, 0), yaw: 0, scale: 1, dynamic: true, ...extra });
const seat = (x) => ({ position: new THREE.Vector3(x * METER, 0.003, 0), yaw: Math.PI / 2, width: 0.62 * METER, depth: 0.36 * METER });

test("a story's seats get a soft patch too, beside the people's and gone with the scene", () => {
  const scene = new THREE.Scene();
  const contact = createContactShadows(scene);
  const eye = new THREE.Vector3();
  contact.set([person(1), person(2)]);
  contact.update(eye);
  assert.equal(contact.mesh.count, 2);

  contact.setSeats([seat(3), seat(4)]);
  contact.update(eye);
  assert.equal(contact.mesh.count, 4);
  const m = new THREE.Matrix4();
  contact.mesh.getMatrixAt(2, m);
  const at = new THREE.Vector3().setFromMatrixPosition(m).add(contact.mesh.position);
  // (The matrices are 32-bit.)
  assert.ok(Math.abs(at.x - 3 * METER) < 1e-9 && Math.abs(at.y - 0.003 - 0.02 * METER) < 1e-9, `${at.x / METER}, ${at.y}`);

  contact.setSeats([]);
  contact.update(eye);
  assert.equal(contact.mesh.count, 2);
  contact.dispose();
  assert.equal(scene.children.length, 0);
});

test("someone let down to sit on the ground keeps the patch on the ground", () => {
  const contact = createContactShadows(new THREE.Scene());
  const sitting = person(1, { sunk: 0.4 * METER });
  sitting.position.y = -0.4 * METER;
  contact.set([sitting]);
  contact.update(new THREE.Vector3());
  const m = new THREE.Matrix4();
  contact.mesh.getMatrixAt(0, m);
  assert.ok(Math.abs(new THREE.Vector3().setFromMatrixPosition(m).y - 0.02 * METER) < 1e-9);
  contact.dispose();
});
