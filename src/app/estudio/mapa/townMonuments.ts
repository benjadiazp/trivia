// The towns' great buildings (towns.ts): each made by monuments.ts, turned
// and set in place, all merged into one mesh.
import * as THREE from "three";
import { castInPieces } from "./castPieces";
import type { Instance } from "./cities";
import { METER } from "./models";
import { monumentGeometrySteps, mountFoot } from "./monuments";
import { rockFoot } from "./rockFoot";
import { inShape, monumentKey } from "./townBuild";

/** As good as far from the ground. */
const CLEAR = 1000;
const FLAT = new Float32Array(0);
type Ground = (x: number, z: number) => number;

export function createTownMonuments(group: THREE.Group, monumentMaterial: THREE.Material, shadows?: boolean) {
  const monumentCache = new Map<string, THREE.BufferGeometry>();
  let monumentMesh: THREE.Mesh | null = null;
  /** The great buildings merged into one geometry, in steps (`pause` before each), not yet shown. */
  // Each great building turned and set in place, kept with the height it
  // was set at: a finish only places again those whose ground moved (it
  // used to place every one of every town each time).
  // `foot`: how high each corner of a wall stands over the ground outside it,
  // in the lengths its foot's shade fades by (a third of its height, 18 m at
  // most): it darkens the walls toward their foot (webgpu/materials.ts).
  // `pos`: x and z from the building's own middle.
  type Placed = { y: number; pos: Float32Array; col: Float32Array; nor: Float32Array; ao: Float32Array | null; foot: Float32Array };
  function* footOf(k: Instance, groundAt: Ground, own: ArrayLike<number>, pos: Float32Array, nor: Float32Array, pause: () => void): Generator<unknown, Float32Array, undefined> {
    const n = pos.length / 3;
    const foot = new Float32Array(n).fill(CLEAR);
    // On flat ground the block's own base (sunk half a metre) is the ground.
    const level = k.y + 0.5 * METER;
    // The few walls that go down a hill share their corners: each place asked once.
    const known = new Map<number, number>();
    const { shape } = k.monument!;
    const sloped = k.monument!.slope > 1;
    const reach = Math.max(1, Math.min(18, (k.h / METER) * 0.35)) * METER;
    for (let i = 0; i < n; i++) {
      if (sloped && i % 6000 === 5999) {
        pause();
        yield "monuments";
      }
      if (Math.abs(nor[i * 3 + 1]) > 0.5) continue;
      // The stairs and arches outside the temple mount's walls stay as they are: low, they would be dark all over.
      if (shape && !inShape(own[i * 3], own[i * 3 + 2], shape, 0.5)) continue;
      const x = k.x + pos[i * 3];
      const z = k.z + pos[i * 3 + 2];
      let y = level;
      if (sloped) {
        const key = Math.round((x - k.x) / METER) * 4096 + Math.round((z - k.z) / METER);
        y = known.get(key) ?? groundAt(x, z);
        known.set(key, y);
      }
      foot[i] = Math.min(CLEAR, (pos[i * 3 + 1] - y) / reach);
    }
    return foot;
  }
  /** The rock at the foot of the temple mount's walls (rockFoot.ts), set on the ground as it is now; its own foot takes the wall's shade. */
  const rockOf = (k: Instance, groundAt: Ground): Placed => {
    const c = Math.cos(k.yaw);
    const s = Math.sin(k.yaw);
    const { corners, reach, clear } = mountFoot(k.w / METER, k.d / METER, k.monument!.shape);
    const g = rockFoot(corners, (x, z) => (groundAt(k.x + (x * c + z * s) * METER, k.z + (z * c - x * s) * METER) - k.y) / METER, reach, clear);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(g.pos, 3));
    geometry.rotateY(k.yaw).scale(METER, METER, METER).translate(0, k.y, 0);
    geometry.computeVertexNormals();
    return {
      y: k.y,
      pos: geometry.getAttribute("position").array as Float32Array,
      col: new Float32Array(g.col),
      nor: geometry.getAttribute("normal").array as Float32Array,
      ao: null,
      foot: new Float32Array(g.over.map((y) => 0.35 + Math.max(0, y) / 4)),
    };
  };
  const placedMonuments = new WeakMap<Instance, Placed>();
  const placedRock = new WeakMap<Instance, Placed>();
  /** `origin`: what the merged geometry is measured from (bringMonuments); `groundAt`: the ground they are to stand on. */
  function* monumentSteps(list: Instance[], origin: { x: number; z: number }, groundAt: Ground, pause: () => void): Generator<unknown, THREE.BufferGeometry | null, undefined> {
    // A mesh of nothing until the first great building comes: its pipelines
    // are made ahead (sceneWarm.ts hides a new mesh while they are).
    if (!monumentMesh) bringMonuments(null, origin)();
    const parts: Placed[] = [];
    const middles: Instance[] = [];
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
        m.makeRotationY(k.yaw).premultiply(new THREE.Matrix4().makeTranslation(0, k.y, 0)).multiply(new THREE.Matrix4().makeScale(METER, METER, METER));
        const p = g.clone().applyMatrix4(m);
        const occ = p.getAttribute("aAO");
        placed = { y: k.y, pos: p.getAttribute("position").array as Float32Array, col: p.getAttribute("color").array as Float32Array, nor: p.getAttribute("normal").array as Float32Array, ao: occ ? (occ.array as Float32Array) : null, foot: FLAT };
        placed.foot = yield* footOf(k, groundAt, g.getAttribute("position").array, placed.pos, placed.nor, pause);
        placedMonuments.set(k, placed);
      }
      parts.push(placed);
      middles.push(k);
      if (k.monument!.id === "monte-templo" && k.monument!.slope > 1) {
        let rock = placedRock.get(k);
        if (!rock || rock.y !== k.y) placedRock.set(k, (rock = rockOf(k, groundAt)));
        parts.push(rock);
        middles.push(k);
      }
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
    const foot = new Float32Array(count);
    let o = 0;
    for (const [n, p] of parts.entries()) {
      const dx = middles[n].x - origin.x;
      const dz = middles[n].z - origin.z;
      for (let i = 0, q = o * 3; i < p.pos.length; i += 3, q += 3) {
        pos[q] = p.pos[i] + dx;
        pos[q + 1] = p.pos[i + 1];
        pos[q + 2] = p.pos[i + 2] + dz;
      }
      col.set(p.col, o * 3);
      nor.set(p.nor, o * 3);
      if (p.ao) ao.set(p.ao, o);
      foot.set(p.foot, o);
      o += p.pos.length / 3;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geometry.setAttribute("aAO", new THREE.BufferAttribute(ao, 1));
    geometry.setAttribute("aFoot", new THREE.BufferAttribute(foot, 1));
    return geometry;
  }
  /** One triangle with no size. */
  const nothing = () => {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [["position", 3], ["color", 3], ["normal", 3], ["aAO", 1], ["aFoot", 1]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * size), size));
    return g;
  };
  let coming: THREE.Mesh | null = null;
  const letGo = (mesh: THREE.Mesh | null) => {
    if (!mesh) return;
    group.remove(mesh);
    mesh.geometry.dispose();
  };
  /**
   * The next merged mesh, in the scene but drawing nothing, so that its
   * buffers reach the GPU before the swap and not in its frame. The function
   * returned puts it in the place of the one shown.
   */
  const bringMonuments = (made: THREE.BufferGeometry | null, origin: { x: number; z: number }) => {
    // (One brought before and never shown.)
    letGo(coming);
    const mesh = (coming = new THREE.Mesh(made ?? nothing(), monumentMaterial));
    mesh.position.set(origin.x, 0, origin.z);
    mesh.userData.warmed = !!monumentMesh; // sceneWarm.ts
    mesh.receiveShadow = !!shadows;
    if (shadows && made) castInPieces(mesh, true);
    mesh.count = 0;
    for (const twin of mesh.children) twin.visible = false;
    group.add(mesh);
    return () => {
      if (coming !== mesh) return;
      coming = null;
      letGo(monumentMesh);
      monumentMesh = mesh;
      mesh.count = 1;
      for (const twin of mesh.children) twin.visible = true;
    };
  };
  return {
    /** Each great building's geometry in metres, by monumentKey (the worker sends those it made). */
    monumentCache,
    monumentSteps,
    bringMonuments,
    /** The merged mesh shown now. */
    mesh: () => monumentMesh,
  };
}
