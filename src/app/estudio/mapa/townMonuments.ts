// The towns' great buildings (towns.ts): each made by monuments.ts, turned
// and set in place, all merged into one mesh.
import * as THREE from "three";
import { castInPieces } from "./castPieces";
import type { Instance } from "./cities";
import { METER } from "./models";
import { monumentGeometrySteps } from "./monuments";
import { monumentKey } from "./townBuild";

export function createTownMonuments(group: THREE.Group, monumentMaterial: THREE.Material, shadows?: boolean) {
  const monumentCache = new Map<string, THREE.BufferGeometry>();
  let monumentMesh: THREE.Mesh | null = null;
  /** The great buildings merged into one geometry, in steps (`pause` before each), not yet shown. */
  // Each great building turned and set in place, kept with the height it
  // was set at: a finish only places again those whose ground moved (it
  // used to place every one of every town each time).
  type Placed = { y: number; pos: Float32Array; col: Float32Array; nor: Float32Array; ao: Float32Array | null };
  const placedMonuments = new WeakMap<Instance, Placed>();
  function* monumentSteps(list: Instance[], pause: () => void): Generator<unknown, THREE.BufferGeometry | null, undefined> {
    const parts: Placed[] = [];
    const m = new THREE.Matrix4();
    for (const k of list) {
      let placed = placedMonuments.get(k);
      if (!placed || placed.y !== k.y) {
        pause();
        yield "monuments";
        const mo = k.monument!;
        const key = monumentKey(k);
        let g = monumentCache.get(key);
        // Made here only without the towns' worker (which sends it): in its own steps.
        if (!g) {
          const steps = monumentGeometrySteps(mo.id, k.w / METER, k.d / METER, mo.height, mo.slope, mo.shape);
          for (;;) {
            const r = steps.next();
            if (r.done) {
              monumentCache.set(key, (g = r.value));
              break;
            }
            pause();
            yield `monument ${mo.id} ${r.value}`;
          }
        }
        // Metres to world units, turned and set where the block stands.
        m.makeRotationY(k.yaw).premultiply(new THREE.Matrix4().makeTranslation(k.x, k.y, k.z)).multiply(new THREE.Matrix4().makeScale(METER, METER, METER));
        const p = g.clone().applyMatrix4(m);
        const occ = p.getAttribute("aAO");
        placed = { y: k.y, pos: p.getAttribute("position").array as Float32Array, col: p.getAttribute("color").array as Float32Array, nor: p.getAttribute("normal").array as Float32Array, ao: occ ? (occ.array as Float32Array) : null };
        placedMonuments.set(k, placed);
      }
      parts.push(placed);
    }
    pause();
    yield "monuments";
    if (!parts.length) return null;
    let count = 0;
    for (const p of parts) count += p.pos.length / 3;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const ao = new Float32Array(count);
    let o = 0;
    for (const p of parts) {
      pos.set(p.pos, o * 3);
      col.set(p.col, o * 3);
      nor.set(p.nor, o * 3);
      if (p.ao) ao.set(p.ao, o);
      o += p.pos.length / 3;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geometry.setAttribute("aAO", new THREE.BufferAttribute(ao, 1));
    return geometry;
  }
  const attachMonuments = (geometry: THREE.BufferGeometry | null) => {
    if (monumentMesh) {
      group.remove(monumentMesh);
      monumentMesh.geometry.dispose();
      monumentMesh = null;
    }
    if (!geometry) return;
    monumentMesh = new THREE.Mesh(geometry, monumentMaterial);
    monumentMesh.receiveShadow = !!shadows;
    if (shadows) castInPieces(monumentMesh);
    group.add(monumentMesh);
  };
  return {
    /** Each great building's geometry in metres, by monumentKey (the worker sends those it made). */
    monumentCache,
    monumentSteps,
    attachMonuments,
    /** The merged mesh shown now. */
    mesh: () => monumentMesh,
  };
}
