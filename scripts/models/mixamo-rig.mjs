// The skeleton of a skinned level (a person rigged for the Mixamo family), in
// the shape src/app/estudio/mapa/mixamo.ts takes: bone names, parents, and
// each bone's rest place, turn and size (a root's in world space). The
// browser gets it in the level's scene extras (`mixamoRig`): the levels drop
// their skin on import (import-models.mjs unskin), the shader moves them.
import { Matrix4, Quaternion, Vector3 } from "three";

export function rigOf(doc, id = "") {
  const node = doc.getRoot().listNodes().find((n) => n.getSkin());
  if (!node) throw new Error(`${id}: no skinned mesh`);
  const skin = node.getSkin();
  const joints = skin.listJoints();
  const names = joints.map((j) => j.getName());
  const parents = joints.map((j) => joints.indexOf(j.getParentNode()));
  const round = (a) => a.map((x) => +x.toFixed(6));
  const rest = joints.map((j, i) => {
    if (parents[i] >= 0) return round([...j.getTranslation(), ...j.getRotation(), ...j.getScale()]);
    const t = new Vector3();
    const q = new Quaternion();
    const s = new Vector3();
    new Matrix4().fromArray(j.getWorldMatrix()).decompose(t, q, s);
    return round([...t.toArray(), ...q.toArray(), ...s.toArray()]);
  });
  // The shader takes each bone's matrix as "from its rest place to its
  // place now", which holds when the skin was bound at rest with the mesh
  // in place (as mixamo.py exports it): say so if not.
  const ibm = skin.getInverseBindMatrices()?.getArray();
  const meshWorld = new Matrix4().fromArray(node.getWorldMatrix());
  let worst = 0;
  joints.forEach((j, i) => {
    if (!ibm) return;
    const m = new Matrix4().fromArray(j.getWorldMatrix()).multiply(new Matrix4().fromArray(Array.from(ibm.slice(i * 16, i * 16 + 16)))).multiply(meshWorld.clone().invert());
    const e = m.elements;
    const id4 = new Matrix4().elements;
    for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(e[k] - id4[k]));
  });
  if (worst > 1e-3) console.warn(`${id}: the skin was not bound at rest (off by ${worst.toFixed(4)})`);
  return { names, parents, rest };
}
