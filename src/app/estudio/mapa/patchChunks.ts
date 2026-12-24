// Which copies of a patch round the camera (grass.ts, groundCover.ts) go to
// the GPU. Each layer is a fixed lattice of copies that wraps round the
// camera's target; the vertex stage finds where each one stands and shrinks
// to nothing those that don't grow. Sent whole, the grass, the crops' stalks,
// the stones and the shrubs were 3.1 million triangles in every view near the
// ground, most of them behind the camera or shrunk to nothing.
//
// So the copies are kept in blocks of the patch and, within a block, in the
// order of the number that says whether they grow (aRand.x), cut in chunks.
// Each frame the CPU lists the chunks that may show: their block in view,
// not past the patch's edge, and something growing there at least as thick as
// the chunk's first copy asks. The bounds are loose on purpose: what is left
// out is what drew nothing, so the picture is the same.
import * as THREE from "three";
import { METER } from "./units";

const BLOCKS = 10; // a side
const CHUNK = 50; // copies

/**
 * What the vertex stage reads: every copy's place and random numbers, in
 * chunks of `size`, and the chunks drawn. The material (webgpu/cover.ts) puts
 * them on the GPU and says how to send the list again and let them go: three's
 * WebGPU build is not imported here, so as not to load it twice.
 */
export type PatchCopies = { offsets: Float32Array; rands: Float32Array; chunks: Uint32Array; size: number; send: () => void; free: () => void };

/** What is known of a map's samples from (i0, j0) to (i1, j1), both included. */
export type Around = { i0: number; i1: number; j0: number; j1: number };

export type PatchChunks = {
  copies: PatchCopies;
  /**
   * Lists the chunks that may show; how many copies that is.
   * `most`: how thick anything can grow among these samples of the maps, for copies
   * from `near` to `far` of the patch's width from its centre (0: nothing).
   */
  pick(o: {
    center: THREE.Vector2;
    /** The maps on the GPU: their middle, width and samples a side; a number that changes with them. */
    maps: { center: THREE.Vector2; span: number; tex: number; version: number };
    heights: Float32Array;
    /** The view (null: everywhere round, for the shadows of what is behind it). */
    camera: THREE.PerspectiveCamera | null;
    most: (a: Around, near: number, far: number) => number;
  }): number;
};

// How far anything drawn reaches from its copy's own spot, and over the ground.
const REACH = 2 * METER;
const TALL = 4 * METER;

const frustum = new THREE.Frustum();
const view = new THREE.Matrix4();
const box = new THREE.Box3();
/** In the view's four side planes (its near and far ones are set later in the frame). */
const inSides = () => {
  for (let k = 0; k < 4; k++) {
    const { normal: n, constant } = frustum.planes[k];
    if (n.x * (n.x > 0 ? box.max.x : box.min.x) + n.y * (n.y > 0 ? box.max.y : box.min.y) + n.z * (n.z > 0 ? box.max.z : box.min.z) + constant < 0) return false;
  }
  return true;
};

/** `offsets` (x, z in the patch, from its middle) and `rands` (four a copy) of `patch`-wide layer. */
export function createPatchChunks(offsets: Float32Array, rands: Float32Array, patch: number): PatchChunks {
  const n = offsets.length / 2;
  const blocks: number[][] = Array.from({ length: BLOCKS * BLOCKS }, () => []);
  const cell = (v: number) => Math.min(BLOCKS - 1, Math.max(0, Math.floor((v / patch + 0.5) * BLOCKS)));
  for (let i = 0; i < n; i++) blocks[cell(offsets[i * 2]) * BLOCKS + cell(offsets[i * 2 + 1])].push(i);
  const total = blocks.reduce((s, b) => s + Math.ceil(b.length / CHUNK), 0);
  const off = new Float32Array(total * CHUNK * 2);
  // (The empty places at a block's end ask for more than can ever grow.)
  const rnd = new Float32Array(total * CHUNK * 4).fill(9);
  /** The least each chunk's copies ask for. */
  const asks = new Float32Array(total);
  const starts: number[] = [];
  let chunk = 0;
  for (const list of blocks) {
    starts.push(chunk);
    list.sort((a, b) => rands[a * 4] - rands[b * 4]);
    for (let k = 0; k < list.length; k++) {
      const to = chunk * CHUNK + k;
      off.set(offsets.subarray(list[k] * 2, list[k] * 2 + 2), to * 2);
      rnd.set(rands.subarray(list[k] * 4, list[k] * 4 + 4), to * 4);
      if (k % CHUNK === 0) asks[chunk + k / CHUNK] = rands[list[k] * 4];
    }
    chunk += Math.ceil(list.length / CHUNK);
  }
  starts.push(chunk);
  const drawn = new Uint32Array(total);
  const copies: PatchCopies = { offsets: off, rands: rnd, chunks: drawn, size: CHUNK, send: () => {}, free: () => {} };

  // Each block's thickest growth and heights, kept until it wraps round, the maps change or the patch moves on.
  const known = Array.from({ length: BLOCKS * BLOCKS }, () => ({ version: NaN, kx: 0, kz: 0, cx: NaN, cz: NaN, most: 0, low: 0, high: 0 }));
  const side = patch / BLOCKS;
  const around: Around = { i0: 0, i1: 0, j0: 0, j1: 0 };
  const now = { most: 0, low: 0, high: 0 };

  return {
    copies,
    pick({ center, maps, heights, camera, most }) {
      if (camera) {
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
      }
      const { tex, span } = maps;
      const sample = (v: number, c: number) => ((v - c) / span + 0.5) * tex - 0.5;
      const clampI = (v: number) => Math.min(tex - 1, Math.max(0, v));
      const look = (x: number, z: number) => {
        // One sample more all round: the GPU blends the four nearest.
        around.i0 = clampI(Math.floor(sample(x, maps.center.x)) - 1);
        around.i1 = clampI(Math.ceil(sample(x + side, maps.center.x)) + 1);
        around.j0 = clampI(Math.floor(sample(z, maps.center.y)) - 1);
        around.j1 = clampI(Math.ceil(sample(z + side, maps.center.y)) + 1);
        const nx = Math.max(0, x - center.x, center.x - x - side);
        const nz = Math.max(0, z - center.y, center.y - z - side);
        const fx = Math.max(Math.abs(x - center.x), Math.abs(x + side - center.x));
        const fz = Math.max(Math.abs(z - center.y), Math.abs(z + side - center.y));
        now.most = most(around, Math.hypot(nx, nz) / patch, Math.hypot(fx, fz) / patch);
        now.low = Infinity;
        now.high = -Infinity;
        if (now.most <= 0) return;
        for (let j = around.j0; j <= around.j1; j++)
          for (let i = around.i0; i <= around.i1; i++) {
            const h = heights[j * tex + i];
            if (h < now.low) now.low = h;
            if (h > now.high) now.high = h;
          }
      };
      const seen = (x: number, z: number, b: { low: number; high: number }) => {
        if (!camera) return true;
        box.min.set(x - REACH, b.low - REACH, z - REACH);
        box.max.set(x + side + REACH, b.high + TALL, z + side + REACH);
        return inSides();
      };
      let count = 0;
      let same = true;
      for (let bx = 0; bx < BLOCKS; bx++)
        for (let bz = 0; bz < BLOCKS; bz++) {
          const at = bx * BLOCKS + bz;
          const x0 = (bx / BLOCKS - 0.5) * patch;
          const z0 = (bz / BLOCKS - 0.5) * patch;
          // Where the patch wraps to round the centre: the seam may cut the block, whose copies then stand on both sides.
          const kx = Math.floor((center.x - x0) / patch + 0.5);
          const kz = Math.floor((center.y - z0) / patch + 0.5);
          const kx1 = Math.floor((center.x - x0 - side) / patch + 0.5);
          const kz1 = Math.floor((center.y - z0 - side) / patch + 0.5);
          let thick = 0;
          if (kx === kx1 && kz === kz1) {
            const b = known[at];
            const x = x0 + kx * patch;
            const z = z0 + kz * patch;
            // (Its distance to the centre may be off by a hundredth of the patch: `most` allows for it.)
            if (b.version !== maps.version || b.kx !== kx || b.kz !== kz || !(Math.hypot(center.x - b.cx, center.y - b.cz) < patch * 0.01)) {
              look(x, z);
              b.version = maps.version;
              b.kx = kx;
              b.kz = kz;
              b.cx = center.x;
              b.cz = center.y;
              b.most = now.most;
              b.low = now.low;
              b.high = now.high;
            }
            if (b.most > 0 && seen(x, z, b)) thick = b.most;
          } else
            for (let kX = kx1; kX <= kx; kX++)
              for (let kZ = kz1; kZ <= kz; kZ++) {
                const x = x0 + kX * patch;
                const z = z0 + kZ * patch;
                look(x, z);
                if (now.most > thick && seen(x, z, now)) thick = now.most;
              }
          if (thick <= 0) continue;
          for (let c = starts[at]; c < starts[at + 1] && asks[c] <= thick; c++) {
            if (drawn[count] !== c) {
              drawn[count] = c;
              same = false;
            }
            count++;
          }
        }
      if (!same) copies.send();
      return count * CHUNK;
    },
  };
}
