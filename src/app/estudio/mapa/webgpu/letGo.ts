// What three itself still holds of a map that was left (2026-12-24, read in a
// heap snapshot at home after one visit): the whole scene, some 300 MB of heap
// and 1.5 GB of the tab with its buffers, until the next map took its place.
//
// Two kinds of object live as long as three's own code, not as long as a
// renderer, and keep the last thing they drew:
// - The one quad each effect draws with (GTAO, TRAA, bloom, ...): its material
//   leads to the scene pass, and that to the scene.
// - The nodes behind `materialColor`, `materialOpacity` and the rest: one a
//   property, pointing at the last material drawn.
// None can be reached from outside, so they are noted as they are used.
import * as THREE from "three/webgpu";

type Quad = { material: unknown };
type Reference = { material: unknown; reference: unknown };

// In the place of what a quad drew: three still disposes the quad's material
// after this (Renderer.dispose waits first), so it can't be null.
const blank = new THREE.NodeMaterial();
const quads = new Map<Quad, unknown>();
const references = new Set<Reference>();

const drawQuad = THREE.QuadMesh.prototype.render;
THREE.QuadMesh.prototype.render = function (renderer) {
  quads.set(this as unknown as Quad, renderer);
  drawQuad.call(this, renderer);
};

const refer = THREE.MaterialReferenceNode.prototype.updateReference;
THREE.MaterialReferenceNode.prototype.updateReference = function (state) {
  // Asked for every object drawn: noted only the first time (and after a let go).
  const node = this as unknown as Reference;
  if (node.reference === null) references.add(node);
  return refer.call(this, state);
};

/**
 * Lets go of what `renderer` drew last. Its own quads only: another map may be
 * drawing already. The references are any map's: each is set again before it
 * is read.
 */
export function letGo(renderer: unknown) {
  for (const [quad, by] of quads) {
    if (by !== renderer) continue;
    quad.material = blank;
    quads.delete(quad);
  }
  for (const node of references) node.reference = null;
  references.clear();
}
