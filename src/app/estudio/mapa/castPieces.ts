// A large merged mesh (a year's great buildings, a town's walls) casts its
// shadow piece by piece: whole, all its triangles went into each of the
// shadow maps (webgpu/shadows.ts), the nearest of them 140 m wide at street
// level. Each piece has its own bounds, so three leaves out those outside the
// map it draws. They are cut twice:
// - For the nearest map, by place: the squares of ground the triangles stand
//   on, through a list of them sorted by square (12 bytes a triangle, so only
//   for what stands near the camera). Along the buffers alone, a piece ran on
//   for most of a kilometre and none was left out.
// - For the wide maps, which need nearly all of it, in a few long stretches
//   of the buffers: a draw for each square would cost more than it leaves out.
import * as THREE from "three";
import { METER } from "./models";

/** webgpu/shadows.ts CAST_LAYER and CASCADES (not imported: it would bring the WebGPU build in here): a layer for each map, the nearest first. */
const CAST_LAYER = 6;
const CASCADES = 3;
/** The squares' side (m). */
const SIDE = 160;
/** Triangles in a stretch for the wide maps. */
const STRETCH = 12000;
/** Triangles sorted in a step of cutting the squares ahead (some 3 ms). */
const A_STEP = 40000;

/**
 * Makes `mesh` (not indexed) cast through pieces. Gives the switch for the
 * squares: `true` near the camera, where the nearest map can see the mesh;
 * its `ahead` cuts them beforehand, a few milliseconds a step (Babilonia's
 * walls took 20-45 ms in one).
 */
export function castInPieces(mesh: THREE.Mesh, near = false) {
  mesh.castShadow = false;
  const whole = mesh.geometry;
  const at = whole.getAttribute("position");
  const p = at.array;
  const tris = Math.floor(at.count / 3);
  const pieces: THREE.BufferGeometry[] = [];
  // A wall moved with its ground (cityWalls.ts regroundWall) goes up or down
  // this far at most from where it was built: its pieces' bounds, taken as
  // they are cut, are widened by that rather than worked out again.
  const bounds: { sphere: THREE.Sphere; radius: number }[] = [];
  const movedBy = () => ((whole.userData.movedBy as number | undefined) ?? 0);
  /** A piece: `count` triangles from `from` on, of the buffers or of the sorted list. */
  const piece = (from: number, count: number, index: THREE.BufferAttribute | null) => {
    let [ax, ay, az, bx, by, bz] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let o = from * 3, end = o + count * 3; o < end; o++) {
      const i = (index ? index.array[o] : o) * 3;
      const x = p[i];
      const y = p[i + 1];
      const z = p[i + 2];
      if (x < ax) ax = x;
      if (x > bx) bx = x;
      if (y < ay) ay = y;
      if (y > by) by = y;
      if (z < az) az = z;
      if (z > bz) bz = z;
    }
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(whole.attributes)) g.setAttribute(name, a);
    if (index) g.setIndex(index);
    g.setDrawRange(from * 3, count * 3);
    g.boundingSphere = new THREE.Box3(new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz)).getBoundingSphere(new THREE.Sphere());
    bounds.push({ sphere: g.boundingSphere, radius: g.boundingSphere.radius + movedBy() });
    pieces.push(g);
    const twin = new THREE.Mesh(g);
    // Its mesh's material, whichever that is now (a falling wall has its own).
    Object.defineProperty(twin, "material", { get: () => mesh.material, set: () => {} });
    twin.castShadow = true;
    // Not in the water's mirror, whatever the material says (webgpu/reflections.ts).
    twin.userData.reflect = false;
    return twin;
  };
  const stretches: THREE.Mesh[] = [];
  for (let from = 0; from < tris; from += STRETCH) {
    const twin = piece(from, Math.min(STRETCH, tris - from), null);
    twin.layers.disableAll();
    for (let c = 0; c < CASCADES; c++) twin.layers.enable(CAST_LAYER + c);
    stretches.push(twin);
    mesh.add(twin);
  }
  function* cutSquares(): Generator<unknown, THREE.Group, undefined> {
    const side = (SIDE * METER) / mesh.scale.x;
    // The square each triangle's middle stands on, numbered as they are met.
    const numbers = new Map<number, number>();
    const square = new Uint32Array(tris);
    const counts: number[] = [];
    for (let t = 0, i = 0; t < tris; t++, i += 9) {
      const key = Math.floor((p[i] + p[i + 3] + p[i + 6]) / 3 / side) * 2 ** 22 + Math.floor((p[i + 2] + p[i + 5] + p[i + 8]) / 3 / side);
      let n = numbers.get(key);
      if (n === undefined) {
        numbers.set(key, (n = counts.length));
        counts.push(0);
      }
      square[t] = n;
      counts[n]++;
      if (t % A_STEP === A_STEP - 1) yield;
    }
    const starts = counts.map(() => 0);
    for (let n = 1; n < counts.length; n++) starts[n] = starts[n - 1] + counts[n - 1];
    const next = starts.slice();
    const list = new Uint32Array(tris * 3);
    for (let t = 0; t < tris; t++) {
      const o = next[square[t]]++ * 3;
      list[o] = t * 3;
      list[o + 1] = t * 3 + 1;
      list[o + 2] = t * 3 + 2;
      if (t % A_STEP === A_STEP - 1) yield;
    }
    const index = new THREE.BufferAttribute(list, 1);
    const group = new THREE.Group();
    for (const [n, count] of counts.entries()) {
      const twin = piece(starts[n], count, index);
      twin.layers.set(CAST_LAYER);
      group.add(twin);
      if (n % 16 === 15) yield;
    }
    return group;
  }
  let squares: THREE.Group | null = null;
  let cutting: ReturnType<typeof cutSquares> | null = null;
  /** One step more of the cut, whoever asked for it first; false when it is done. */
  const cut = () => {
    if (squares) return false;
    const { done, value } = (cutting ??= cutSquares()).next();
    if (!done) return true;
    cutting = null;
    mesh.add((squares = value));
    return false;
  };
  const show = (on: boolean) => {
    if (on) while (cut());
    if (squares) squares.visible = on;
    // The nearest map takes the stretches where there are no squares.
    for (const twin of stretches)
      if (on) twin.layers.disable(CAST_LAYER);
      else twin.layers.enable(CAST_LAYER);
  };
  show(near);
  (whole as unknown as THREE.EventDispatcher<{ moved: object }>).addEventListener("moved", () => bounds.forEach((b) => (b.sphere.radius = b.radius + movedBy())));
  // They share its buffers: gone from the GPU together.
  whole.addEventListener("dispose", () => pieces.forEach((g) => g.dispose()));
  return Object.assign(show, {
    *ahead(): Generator<unknown, void, undefined> {
      while (cut()) yield "walls ahead";
    },
  });
}
