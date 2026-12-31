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
// The temple mount alone has more than 100,000 vertices. Limit the
// work between yields for both new placements and cached city merges.
const TRANSFORM_BATCH = 3000;
const MERGE_BATCH = 8192;
type Ground = (x: number, z: number) => number;

// The transform is affine. Keep the same operation order and round the
// coordinates and unit normals to float32 before measuring the wall foot.
function transform(own: ArrayLike<number>, normals: ArrayLike<number>, pos: Float32Array, nor: Float32Array, m: THREE.Matrix4, normal: THREE.Matrix3, start: number, end: number) {
  const e = m.elements;
  const u = normal.elements;
  for (let j = start * 3; j < end * 3; j += 3) {
    const px = own[j];
    const py = own[j + 1];
    const pz = own[j + 2];
    pos[j] = e[0] * px + e[4] * py + e[8] * pz + e[12];
    pos[j + 1] = e[1] * px + e[5] * py + e[9] * pz + e[13];
    pos[j + 2] = e[2] * px + e[6] * py + e[10] * pz + e[14];
    const a = normals[j];
    const b = normals[j + 1];
    const c = normals[j + 2];
    const nx = u[0] * a + u[3] * b + u[6] * c;
    const ny = u[1] * a + u[4] * b + u[7] * c;
    const nz = u[2] * a + u[5] * b + u[8] * c;
    const scale = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    nor[j] = nx * scale;
    nor[j + 1] = ny * scale;
    nor[j + 2] = nz * scale;
  }
}

export function createTownMonuments(group: THREE.Group, monumentMaterial: THREE.Material, shadows?: boolean, sunShade = false) {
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
  function* placeSteps(k: Instance, groundAt: Ground, g: THREE.BufferGeometry, m: THREE.Matrix4, pause: () => void): Generator<unknown, Placed, undefined> {
    // Colours and ambient occlusion belong to the original model. They
    // never change with placement and are copied only into the final mesh.
    const own = g.getAttribute("position").array;
    const normals = g.getAttribute("normal").array;
    const col = g.getAttribute("color").array as Float32Array;
    const ao = (g.getAttribute("aAO")?.array as Float32Array | undefined) ?? null;
    const pos = new Float32Array(own.length);
    const nor = new Float32Array(own.length);
    const n = pos.length / 3;
    const foot = new Float32Array(n).fill(CLEAR);
    const normal = new THREE.Matrix3().getNormalMatrix(m);
    // On flat ground the block's own base (sunk half a metre) is the ground.
    const height = k.y;
    const level = height + 0.5 * METER;
    // The few walls that go down a hill share their corners: each place asked once.
    const known = new Map<number, number>();
    const { shape } = k.monument!;
    // Adjacent faces share corners on the temple wall. Keep a few recent
    // shape tests, using a result only at the same exact coordinates.
    const recent = shape ? new Float64Array(256 * 3) : null;
    const sloped = k.monument!.slope > 1;
    const reach = Math.max(1, Math.min(18, (k.h / METER) * 0.35)) * METER;
    for (let i = 0; i < n; i++) {
      if (i % TRANSFORM_BATCH === 0) {
        if (i) {
          pause();
          yield "monuments";
        }
        transform(own, normals, pos, nor, m, normal, i, Math.min(i + TRANSFORM_BATCH, n));
      }
      const j = i * 3;
      if (Math.abs(nor[j + 1]) > 0.5) continue;
      // The stairs and arches outside the temple mount's walls stay as they are: low, they would be dark all over.
      if (shape && recent) {
        const px = own[j];
        const pz = own[j + 2];
        const slot = ((Math.round(px * 100) ^ Math.round(pz * 100)) & 255) * 3;
        if (!recent[slot + 2] || recent[slot] !== px || recent[slot + 1] !== pz) {
          recent[slot] = px;
          recent[slot + 1] = pz;
          recent[slot + 2] = inShape(px, pz, shape, 0.5) ? 1 : -1;
        }
        if (recent[slot + 2] < 0) continue;
      }
      const x = k.x + pos[j];
      const z = k.z + pos[j + 2];
      let y = level;
      if (sloped) {
        const key = Math.round((x - k.x) / METER) * 4096 + Math.round((z - k.z) / METER);
        const previous = known.get(key);
        if (previous !== undefined) y = previous;
        else {
          y = groundAt(x, z);
          known.set(key, y);
        }
      }
      foot[i] = Math.min(CLEAR, (pos[j + 1] - y) / reach);
    }
    return { y: height, pos, col, nor, ao, foot };
  }
  /** The rock at the foot of the temple mount's walls (rockFoot.ts), set on the ground as it is now; its own foot takes the wall's shade. */
  function* rockSteps(k: Instance, groundAt: Ground, pause: () => void): Generator<unknown, Placed, undefined> {
    const height = k.y;
    pause();
    yield "monument rocks";
    const c = Math.cos(k.yaw);
    const s = Math.sin(k.yaw);
    const { corners, reach, clear } = mountFoot(k.w / METER, k.d / METER, k.monument!.shape);
    const g = rockFoot(corners, (x, z) => (groundAt(k.x + (x * c + z * s) * METER, k.z + (z * c - x * s) * METER) - height) / METER, reach, clear);
    pause();
    yield "monument rocks";
    // Round to float32 after each of rotation, scaling and translation.
    // Changing the order changes the normals at the temple mount.
    const pos = new Float32Array(g.pos);
    for (let j = 0; j < pos.length; j += 3) {
      const x = pos[j];
      const z = pos[j + 2];
      pos[j] = Math.fround(x * c + z * s) * METER;
      pos[j + 1] = Math.fround(pos[j + 1] * METER) + height;
      pos[j + 2] = Math.fround(z * c - x * s) * METER;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    pause();
    yield "monument rocks";
    geometry.computeVertexNormals();
    return {
      y: height,
      pos,
      col: new Float32Array(g.col),
      nor: geometry.getAttribute("normal").array as Float32Array,
      ao: null,
      foot: new Float32Array(g.over.map((y) => 0.35 + Math.max(0, y) / 4)),
    };
  }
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
        if (mo.tilt) m.elements[1] += mo.tilt * METER;
        placed = yield* placeSteps(k, groundAt, g, m, pause);
        placedMonuments.set(k, placed);
      }
      parts.push(placed);
      middles.push(k);
      if (k.monument!.id === "monte-templo" && k.monument!.slope > 1) {
        let rock = placedRock.get(k);
        if (!rock || rock.y !== k.y) {
          rock = yield* rockSteps(k, groundAt, pause);
          placedRock.set(k, rock);
        }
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
    let remaining = MERGE_BATCH;
    for (const [n, p] of parts.entries()) {
      const dx = middles[n].x - origin.x;
      const dz = middles[n].z - origin.z;
      const size = p.pos.length / 3;
      for (let start = 0; start < size;) {
        if (!remaining) {
          pause();
          yield "monument merge";
          remaining = MERGE_BATCH;
        }
        const end = Math.min(size, start + remaining);
        for (let i = start * 3, q = o * 3; i < end * 3; i += 3, q += 3) {
          pos[q] = p.pos[i] + dx;
          pos[q + 1] = p.pos[i + 1];
          pos[q + 2] = p.pos[i + 2] + dz;
        }
        col.set(p.col.subarray(start * 3, end * 3), o * 3);
        nor.set(p.nor.subarray(start * 3, end * 3), o * 3);
        if (p.ao) ao.set(p.ao.subarray(start, end), o);
        foot.set(p.foot.subarray(start, end), o);
        o += end - start;
        remaining -= end - start;
        start = end;
      }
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
    mesh.receiveShadow = !!shadows || sunShade;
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
