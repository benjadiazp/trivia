import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { map } from "../map-imports.mjs";

const { applyPose, evaluateShots, lensFor, makePose, prepareShots } = await map("cinema.ts");
const { METER } = await map("units.ts");

// Jesús among the teachers: a court 59 m over the land under it (tableaux.json «templo-doce»).
const FLOOR = 59;
const court = new Vector3(0.35, (FLOOR + 1100) * METER, 2.47);
const land = () => 1100 * METER;
const close = { kind: "dolly", at: 0, subject: "@stage", distance: 6, height: 1.8, angle: 200, aim: 0.95, fov: 42 };
const env = (more = {}) => ({ subject: () => () => ({ pos: court }), unit: METER, end: 20, aspect: 16 / 9, groundAt: land, ...more });

/** The lens of a shot list at t, as scene.ts works it out: from the camera as it is finally placed. */
function filmed(shots, t, e = env()) {
  const camera = new PerspectiveCamera(45, e.aspect, 1e-5, 100);
  const pose = evaluateShots(prepareShots(shots, e.end), t, e, makePose());
  applyPose(camera, pose);
  return { camera, pose, lens: lensFor(camera, pose.optic, e.unit) };
}
/** How far ahead of the camera a point is, in metres. */
const ahead = (camera, p) => -p.clone().applyMatrix4(camera.matrixWorldInverse.copy(camera.matrixWorld).invert()).z / METER;
const near = (a, b, by) => assert.ok(Math.abs(a - b) < by, `${a} is not within ${by} of ${b}`);

test("on a raised court the lens is on the people, and the orbit point stays on the land", () => {
  const { camera, pose, lens } = filmed([close], 1);
  near(pose.focus.y, land(), 1e-12);
  assert.ok(camera.position.distanceTo(pose.focus) > 55 * METER);
  near(lens.depth / METER, ahead(camera, court.clone().setY(court.y + 0.95 * METER)), 0.01);
  assert.ok(lens.depth < 7 * METER);
  assert.equal(lens.amount, 1);
});

test("making room for the story card doesn't move the lens off the people", () => {
  const chest = court.clone().setY(court.y + 0.95 * METER);
  for (const more of [{ shiftX: 0.2 }, { aspect: 402 / 874, covered: () => ({ top: 0.07, bottom: 0.55 }) }]) {
    const { camera, pose, lens } = filmed([close], 1, env(more));
    assert.ok(pose.look.distanceTo(chest) > 0.3 * METER);
    near(lens.depth / METER, ahead(camera, chest), 0.01);
  }
});

test("a cut changes the lens at once and a blended shot carries it over, whatever was shown before", () => {
  const far = { ...close, at: 5, distance: 30 };
  const depth = (blend, t) => filmed([close, { ...far, blend }], t).lens.depth / METER;
  near(depth(0, 4.99), 6, 0.6);
  near(depth(0, 5), 30, 0.6);
  assert.ok(depth(2, 5) < 7);
  assert.ok(depth(2, 6) > 8 && depth(2, 6) < 29);
  near(depth(2, 7.01), 30, 0.6);
});

test("an aim off the subject on purpose leaves the lens on it", () => {
  const { camera, lens } = filmed([{ ...close, tilt: -12 }], 1);
  near(lens.depth / METER, ahead(camera, court.clone().setY(court.y + 0.95 * METER)), 0.01);
});

test("the sky, a landscape and what is behind the camera are not blurred", () => {
  assert.equal(filmed([{ kind: "lookUp", at: 0, subject: "@stage", distance: 0, height: 1.7, angle: 200, tilt: [50, 68] }], 1).lens.amount, 0);
  assert.equal(filmed([{ kind: "establish", at: 0, subject: "@stage", distance: 2500, height: 1100 }], 1).lens.amount, 0);
  const camera = new PerspectiveCamera();
  assert.equal(lensFor(camera, new Vector3(0, 0, 5 * METER), METER).amount, 0);
});

test("people drawn larger than life are filmed by a lens as much larger", () => {
  const camera = new PerspectiveCamera();
  const one = lensFor(camera, new Vector3(0, 0, -6 * METER), METER);
  const giant = lensFor(camera, new Vector3(0, 0, -6 * METER * 400), METER * 400);
  assert.equal(giant.amount, one.amount);
  near(giant.range / one.range, 400, 1e-6);
});
