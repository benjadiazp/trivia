// A large merged mesh (a year's great buildings, a town's walls) casts its
// shadow piece by piece: whole, its half a million triangles went into each
// of the shadow maps (webgpu/shadows.ts), one of them 80 m wide. The pieces
// are stretches of the same buffers, each with its own bounds, so three
// leaves out those outside the map it draws.
import * as THREE from "three";

/** Triangles a piece: small enough to leave most out, large enough to stay a few dozen draws. */
const PIECE = 12000;
/** Seen by the shadow maps' cameras alone, as the ground's casters (webgpu/shadows.ts). */
const CASTER_LAYER = 1;

/** Makes `mesh` (not indexed; its builder adds one building or stretch after another) cast through pieces, once. */
export function castInPieces(mesh: THREE.Mesh) {
  mesh.castShadow = false;
  const whole = mesh.geometry;
  const at = whole.getAttribute("position");
  const p = at.array;
  const pieces: THREE.BufferGeometry[] = [];
  const box = new THREE.Box3();
  for (let from = 0; from < at.count; from += PIECE * 3) {
    const count = Math.min(PIECE * 3, at.count - from);
    let [ax, ay, az, bx, by, bz] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = from * 3, end = (from + count) * 3; i < end; i += 3) {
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
    box.min.set(ax, ay, az);
    box.max.set(bx, by, bz);
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(whole.attributes)) g.setAttribute(name, a);
    g.setDrawRange(from, count);
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    pieces.push(g);
    const twin = new THREE.Mesh(g);
    // Its mesh's material, whichever that is now (a falling wall has its own).
    Object.defineProperty(twin, "material", { get: () => mesh.material, set: () => {} });
    twin.layers.set(CASTER_LAYER);
    twin.castShadow = true;
    // Not in the water's mirror, whatever the material says (webgpu/reflections.ts).
    twin.userData.reflect = false;
    mesh.add(twin);
  }
  // They share its buffers: gone from the GPU together.
  whole.addEventListener("dispose", () => pieces.forEach((g) => g.dispose()));
}
