// Contact shadows wherever no shadow maps are drawn (the shadows off, the
// default): a soft dark patch on the ground under each
// person, animal and small thing near the camera, so they stand on the ground
// instead of floating over it. The buildings carry their contact with the
// ground in their bake (scripts/models/blender-pbr.py) and in the masonry's
// grime.
//
// One instanced mesh of flat cards with a radial falloff drawn in code, stock
// material only (no shader patch). The cards follow the copies that move.
import * as THREE from "three";
import { MODELS, type ModelInstance } from "./models";
import { METER } from "./units";

// Out to this distance from the camera (world units: 250 m), at most this many.
const RANGE = 250 * METER;
const CAP = 4000;

function falloff() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  // Dark under the feet, fading out to the edge (alphaMap reads green).
  grad.addColorStop(0, "rgb(255,255,255)");
  grad.addColorStop(0.35, "rgb(170,170,170)");
  grad.addColorStop(0.7, "rgb(50,50,50)");
  grad.addColorStop(1, "rgb(0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** People, animals and things smaller than a house; not houses, not the great buildings. */
const castsCache = new Map<string, boolean>();
const casts = (model: string) => {
  let c = castsCache.get(model);
  if (c === undefined) {
    const m = MODELS[model];
    c = !!m && !model.startsWith("house-") && m.kind !== "hero" && Math.max(m.meters[0], m.meters[2]) <= 8 && m.meters[1] <= 12;
    castsCache.set(model, c);
  }
  return c;
};

// The copies that stand still are kept in a grid of CELL-sized squares, so a
// frame looks only at the squares within RANGE of the camera, not at every
// copy on the map (that walk was 1-2 ms a frame on WebGPU, where these are
// the default). Their cards are written again only when the camera has gone
// MOVE or more, or every REFRESH seconds (a wall falling hides its stones);
// the moving copies' cards, after them, every frame.
const CELL = 50 * METER;
const MOVE = 5 * METER;
const REFRESH = 0.5;
const cellKey = (cx: number, cz: number) => cx * 1e6 + cz;
const cellOf = (x: number, z: number) => cellKey(Math.floor(x / CELL), Math.floor(z / CELL));

/** Something a story sets on the ground that is no model: a seat. Its footprint in world units. */
export type Seat = { position: THREE.Vector3; yaw: number; width: number; depth: number };

export function createContactShadows(scene: THREE.Scene) {
  const texture = falloff();
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: texture, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geometry, material, CAP);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.renderOrder = 1;
  scene.add(mesh);
  const matrices = mesh.instanceMatrix.array as Float32Array;
  // The still ones by cell: `order` lists them cell after cell; `cells` gives
  // a cell's number, and its stretch of `order` ends at `cellEnd`.
  type Layer = { still: ModelInstance[]; moving: ModelInstance[]; order: Int32Array; cells: Map<number, number>; cellEnd: Int32Array };
  const empty = (): Layer => ({ still: [], moving: [], order: new Int32Array(0), cells: new Map(), cellEnd: new Int32Array(0) });
  // The map's copies, and the few that come and go as the camera moves
  // (webgpu/models.ts setLoose), sorted again by themselves.
  const layers: [base: Layer, loose: Layer] = [empty(), empty()];
  // Where the still cards were last written from, how many, and when.
  const from = new THREE.Vector3(Infinity, 0, 0);
  let stillCount = 0;
  let stillAt = -Infinity;

  let seats: Seat[] = [];

  // A card's turn, width, depth and height over its place, for patch: handed
  // over as arguments, each number was garbage (a third of the street's).
  const size = new Float64Array(4);
  /** If a place is near enough for a card. */
  const inRange = (p: THREE.Vector3, eye: THREE.Vector3) => {
    const dx = p.x - eye.x;
    const dz = p.z - eye.z;
    return dx * dx + dz * dz <= RANGE * RANGE;
  };
  /** Writes the card of `size` at slot n, over `p`, in range (shrinking away at its edge). */
  const patch = (n: number, p: THREE.Vector3, eye: THREE.Vector3) => {
    const dx = p.x - eye.x;
    const dz = p.z - eye.z;
    const fade = 1 - Math.max(0, Math.sqrt(dx * dx + dz * dz) / RANGE - 0.8) / 0.2;
    const sx = size[1] * fade;
    const sz = size[2] * fade;
    const c = Math.cos(size[0]);
    const sn = Math.sin(size[0]);
    // A turn about the vertical, then the scale (as Object3D's matrix).
    const o = n * 16;
    matrices[o] = c * sx;
    matrices[o + 1] = 0;
    matrices[o + 2] = -sn * sx;
    matrices[o + 3] = 0;
    matrices[o + 4] = 0;
    matrices[o + 5] = 1;
    matrices[o + 6] = 0;
    matrices[o + 7] = 0;
    matrices[o + 8] = sn * sz;
    matrices[o + 9] = 0;
    matrices[o + 10] = c * sz;
    matrices[o + 11] = 0;
    // (From the mesh, which stands by the camera: a 32-bit number at Roma moves in steps of 15 cm.)
    matrices[o + 12] = p.x - mesh.position.x;
    matrices[o + 13] = p.y + size[3] + 0.02 * METER;
    matrices[o + 14] = p.z - mesh.position.z;
    matrices[o + 15] = 1;
  };
  /** A copy's card, a little wider than its footprint; false out of range (most of those that move). */
  const card = (n: number, inst: ModelInstance, eye: THREE.Vector3) => {
    if (!inRange(inst.position, eye)) return false;
    const m = MODELS[inst.model].meters;
    const s = inst.scale * METER * (inst.stretch ? Math.max(inst.stretch[0], inst.stretch[2]) : 1);
    size[0] = inst.yaw;
    size[1] = Math.max(m[0] * 1.7, 0.9) * s;
    size[2] = Math.max(m[2] * 1.7, 0.9) * s;
    size[3] = inst.sunk ?? 0;
    patch(n, inst.position, eye);
    return true;
  };

  return {
    mesh,
    /** [crowds hook, #13] The falloff and the scene, for the GPU crowds' own cards (the same look). */
    driven: { texture, scene },
    /** The copies on the map (those that cast are kept). */
    set(all: ModelInstance[]) {
      const g = this.setSteps(all);
      while (!g.next().done);
    },
    /**
     * As set, a stretch of copies a step (frameWork.ts): the whole list
     * (~175,000 copies with the trees) took ~10 ms on the Mac and 40+ on a
     * slow device, and it came at every change of the copies (package 6).
     * The cards drawn stay the old ones until the last step.
     */
    *setSteps(all: ModelInstance[], chunk = 20000, layer: 0 | 1 = 0): Generator<unknown, void, undefined> {
      const nextStill: ModelInstance[] = [];
      const nextMoving: ModelInstance[] = [];
      // [crowds hook, #13] A crowd stepped on the GPU draws its own cards
      // (webgpu/crowd.ts), from the places the GPU wrote this frame: from
      // here they would trail its walkers by the read-back's 0.2 s.
      for (let j = 0; j < all.length; j++) {
        const i = all[j];
        if (casts(i.model) && !i.driven) (i.dynamic ? nextMoving : nextStill).push(i);
        if (j % chunk === chunk - 1) yield "contact list";
      }
      // Sorted by cell: a count per cell, then each copy into its cell's stretch.
      const keys = new Float64Array(nextStill.length);
      const nextCells = new Map<number, number>();
      const counts: number[] = [];
      for (let i = 0; i < nextStill.length; i++) {
        const k = cellOf(nextStill[i].position.x, nextStill[i].position.z);
        keys[i] = k;
        let c = nextCells.get(k);
        if (c === undefined) {
          c = counts.length;
          nextCells.set(k, c);
          counts.push(0);
        }
        counts[c]++;
        if (i % chunk === chunk - 1) yield "contact cells";
      }
      const nextEnd = new Int32Array(counts.length);
      const fill = new Int32Array(counts.length);
      let at = 0;
      for (let c = 0; c < counts.length; c++) {
        fill[c] = at;
        at += counts[c];
        nextEnd[c] = at;
      }
      const nextOrder = new Int32Array(nextStill.length);
      for (let i = 0; i < nextStill.length; i++) nextOrder[fill[nextCells.get(keys[i])!]++] = i;
      layers[layer] = { still: nextStill, moving: nextMoving, order: nextOrder, cells: nextCells, cellEnd: nextEnd };
      // Written again next frame.
      from.set(Infinity, 0, 0);
    },
    /** The loose copies alone, at once: a few thousand. */
    setLoose(loose: ModelInstance[]) {
      const g = this.setSteps(loose, Infinity, 1);
      while (!g.next().done);
    },
    /** The seats of the story shown now (none: an empty list). */
    setSeats(list: Seat[]) {
      seats = list;
    },
    /** Each frame: the cards near `eye`, under the copies where they are now. */
    update(eye: THREE.Vector3) {
      const now = performance.now() / 1000;
      let first = stillCount;
      if (Math.hypot(eye.x - from.x, eye.z - from.z) >= MOVE || now - stillAt > REFRESH) {
        from.copy(eye);
        mesh.position.set(eye.x, 0, eye.z);
        stillAt = now;
        let n = 0;
        const cx = Math.floor(eye.x / CELL);
        const cz = Math.floor(eye.z / CELL);
        const span = Math.ceil(RANGE / CELL);
        for (const { still, order, cells, cellEnd } of layers)
          for (let a = -span; a <= span && n < CAP; a++)
            for (let b = -span; b <= span && n < CAP; b++) {
              const c = cells.get(cellKey(cx + a, cz + b));
              if (c === undefined) continue;
              for (let q = c ? cellEnd[c - 1] : 0; q < cellEnd[c] && n < CAP; q++) {
                const inst = still[order[q]];
                if (inst.visible !== false && card(n, inst, eye)) n++;
              }
            }
        stillCount = n;
        first = 0;
      }
      let n = stillCount;
      for (const { moving } of layers)
        for (let i = 0; i < moving.length && n < CAP; i++) {
          const inst = moving[i];
          if (inst.visible !== false && card(n, inst, eye)) n++;
        }
      for (let i = 0; i < seats.length && n < CAP; i++) {
        const s = seats[i];
        if (!inRange(s.position, eye)) continue;
        size[0] = s.yaw;
        size[1] = s.width * 1.7;
        size[2] = s.depth * 1.7;
        size[3] = 0;
        patch(n++, s.position, eye);
      }
      mesh.count = n;
      // Only what was written goes up to the GPU (fewer cards: only the count).
      if (n > first) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(first * 16, (n - first) * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
