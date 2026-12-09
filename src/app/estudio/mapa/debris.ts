// Things breaking apart in the stories: a wall, a tower, a house comes down
// as blocks of stone and brick that fall, bounce once, slide and come to
// rest. Every block's path is worked out from the time since the break
// (falling, a bounce, sliding to a stop, tumbling until it rests), not
// stepped frame by frame: the stories can be scrubbed back and forth and a
// collapse always looks the same; nothing is simulated while it isn't seen.
// All the blocks of a collapse are one instanced mesh with the masonry
// surface (masonry.ts), so a whole town's wall costs one draw call.
//
// Made for every story that needs it: `collapse` takes any set of boxes
// (wall stretches, towers, houses, a roof) and how they fall.
import * as THREE from "three";
import { METER } from "./units";
import { createMasonryMaterial } from "./masonry";

/** A piece to break: a box standing on the ground, in world units. */
export type Breakable = {
  x: number;
  z: number;
  /** Ground under it (its base). */
  y: number;
  yaw: number;
  /** Size in metres: along its length, height, and thickness. */
  w: number;
  h: number;
  d: number;
  /** Seconds after the start before it gives way. */
  delay: number;
  /** The way it falls (a unit vector on the ground), e.g. outward from a town. */
  out: [number, number];
  color: string;
};

export type CollapseOptions = {
  /** Size of a block, metres. */
  block?: number;
  /** How hard the top is thrown outward, m/s (the base barely moves). */
  push?: number;
  seed?: number;
  /** Called once when blocks first land (for dust): world position and how many landed nearby. */
  onLand?: (at: THREE.Vector3, count: number) => void;
};

const G = 9.8;
const MAX_BLOCKS = 60000;

type Block = {
  // Start, in metres relative to the piece's base centre (world axes).
  x0: number;
  y0: number;
  z0: number;
  vx: number;
  vy: number;
  vz: number;
  start: number;
  // When it lands, bounces, stops.
  tLand: number;
  tBounce: number;
  tStop: number;
  spin: THREE.Vector3;
  size: [number, number, number];
  yaw: number;
  piece: number;
  landed: boolean;
};

/** `gpu`: on the WebGPU path, the blocks' masonry node material (webgpu/materials.ts). */
export function createDebris(scene: THREE.Scene, gpu?: typeof import("./webgpu/materials").masonryNodeMaterial) {
  // A unit block with white vertex colours (the instance colour tints it).
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  box.setAttribute("color", new THREE.Float32BufferAttribute(new Array(box.attributes.position.count * 3).fill(1), 3));
  box.computeVertexNormals();
  // The block's own faces carry the masonry picture: a block is ~1.5 m, so
  // two units of its geometry make a metre-ish patch of stone.
  const material = gpu ? (gpu(0.6, { instanced: true }) as unknown as THREE.MeshStandardMaterial) : createMasonryMaterial(0.6);
  const collapses = new Map<string, { mesh: THREE.InstancedMesh; blocks: Block[]; pieces: Breakable[]; opts: CollapseOptions; shown: number }>();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const q = new THREE.Quaternion();
  const axis = new THREE.Vector3();

  /** Where a block is (metres from its piece's base) at `s` seconds after it gave way. */
  const pose = (b: Block, s: number, out: THREE.Vector3) => {
    if (s <= b.tLand) {
      out.set(b.x0 + b.vx * s, b.y0 + b.vy * s - (G / 2) * s * s, b.z0 + b.vz * s);
      return 0;
    }
    // Where it landed and how fast it was going.
    const lx = b.x0 + b.vx * b.tLand;
    const lz = b.z0 + b.vz * b.tLand;
    const ground = b.size[1] / 2;
    const vyLand = Math.abs(b.vy - G * b.tLand);
    // One low bounce, losing most of its speed.
    const hx = b.vx * 0.45;
    const hz = b.vz * 0.45;
    const hy = vyLand * 0.22;
    if (s <= b.tBounce) {
      const u = s - b.tLand;
      out.set(lx + hx * u, ground + hy * u - (G / 2) * u * u, lz + hz * u);
      return 1;
    }
    // Then it slides to a stop on the ground.
    const bx = lx + hx * (b.tBounce - b.tLand);
    const bz = lz + hz * (b.tBounce - b.tLand);
    const speed = Math.hypot(hx, hz);
    const decel = 7;
    const u = Math.min(s - b.tBounce, b.tStop - b.tBounce);
    const along = speed > 1e-6 ? speed * u - (decel / 2) * u * u : 0;
    out.set(bx + (speed > 1e-6 ? (hx / speed) * along : 0), ground, bz + (speed > 1e-6 ? (hz / speed) * along : 0));
    return 2;
  };

  return {
    /**
     * Breaks `pieces` into blocks under `key` (once; again only after
     * `clear`). They stay hidden until `at` is given a time past their delay.
     */
    collapse(key: string, pieces: Breakable[], opts: CollapseOptions = {}) {
      if (collapses.has(key)) return;
      let seed = opts.seed ?? 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const size = opts.block ?? 1.6;
      const push = opts.push ?? 3.2;
      const blocks: Block[] = [];
      pieces.forEach((p, pi) => {
        const nx = Math.max(1, Math.round(p.w / size));
        const ny = Math.max(1, Math.round(p.h / (size * 0.7)));
        const nz = Math.max(1, Math.round(p.d / size));
        const ca = Math.cos(p.yaw);
        const sa = Math.sin(p.yaw);
        for (let i = 0; i < nx && blocks.length < MAX_BLOCKS; i++)
          for (let j = 0; j < ny; j++)
            for (let k = 0; k < nz; k++) {
              // Inner blocks of a thick wall are rubble fill: fewer of them.
              const inner = k > 0 && k < nz - 1 && j > 0;
              if (inner && rnd() < 0.6) continue;
              const lx = ((i + 0.5) / nx - 0.5) * p.w;
              const ly = ((j + 0.5) / ny) * p.h;
              const lz = ((k + 0.5) / nz - 0.5) * p.d;
              // To world axes (the piece's yaw), metres from its base.
              const x0 = lx * ca + lz * sa;
              const z0 = -lx * sa + lz * ca;
              // The wall goes from its foot: the higher a block, the later it
              // leaves and the harder it is thrown out (a wall toppling),
              // with some scatter.
              const up = ly / p.h;
              const throwOut = push * (0.25 + up) * (0.7 + rnd() * 0.6);
              const vx = p.out[0] * throwOut + (rnd() - 0.5) * 2.4;
              const vz = p.out[1] * throwOut + (rnd() - 0.5) * 2.4;
              const vy = (rnd() - 0.3) * 1.5;
              const bs: [number, number, number] = [size * (0.75 + rnd() * 0.5), size * 0.7 * (0.75 + rnd() * 0.4), size * (0.75 + rnd() * 0.5)];
              // Lands when its bottom reaches the ground.
              const h0 = ly - bs[1] / 2;
              const tLand = (vy + Math.sqrt(vy * vy + 2 * G * Math.max(0, h0))) / G;
              const vyLand = Math.abs(vy - G * tLand);
              const tBounce = tLand + (2 * vyLand * 0.22) / G;
              const slide = Math.hypot(vx, vz) * 0.45;
              const tStop = tBounce + slide / 7;
              blocks.push({
                x0,
                y0: ly,
                z0,
                vx,
                vy,
                vz,
                start: p.delay + (1 - up) * 0.15 + rnd() * 0.25,
                tLand,
                tBounce,
                tStop,
                spin: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(2 + rnd() * 5),
                size: bs,
                yaw: p.yaw,
                piece: pi,
                landed: false,
              });
            }
      });
      const mesh = new THREE.InstancedMesh(box, material, Math.max(1, blocks.length));
      mesh.frustumCulled = false;
      mesh.count = 0;
      blocks.forEach((b, n) => {
        const p = pieces[b.piece];
        color.set(p.color).multiplyScalar(0.8 + ((n * 2654435761) % 1000) / 2500);
        mesh.setColorAt(n, color);
      });
      // Ported: drawn on the WebGPU path (and by ?spike).
      mesh.userData.webgpu = true;
      scene.add(mesh);
      collapses.set(key, { mesh, blocks, pieces, opts, shown: 0 });
    },
    has: (key: string) => collapses.has(key),
    /** Shows a collapse `seconds` after it started (below 0: nothing has fallen yet). */
    at(key: string, seconds: number) {
      const c = collapses.get(key);
      if (!c) return;
      const { mesh, blocks, pieces } = c;
      const pos = new THREE.Vector3();
      let n = 0;
      const landing = new Map<number, number>();
      for (const b of blocks) {
        const s = seconds - b.start;
        if (s < 0) continue;
        const phase = pose(b, s, pos);
        const p = pieces[b.piece];
        // Tumbling while it flies, slowing as it slides, still at rest.
        const turning = Math.min(s, b.tLand) + Math.max(0, Math.min(s, b.tStop) - b.tLand) * 0.3;
        axis.copy(b.spin).normalize();
        q.setFromAxisAngle(axis, b.spin.length() * turning);
        dummy.quaternion.setFromAxisAngle(axis.set(0, 1, 0), b.yaw).multiply(q);
        dummy.position.set(p.x + pos.x * METER, p.y + pos.y * METER, p.z + pos.z * METER);
        dummy.scale.set(b.size[0] * METER, b.size[1] * METER, b.size[2] * METER);
        dummy.updateMatrix();
        mesh.setMatrixAt(n++, dummy.matrix);
        if (phase > 0 && !b.landed) {
          b.landed = true;
          landing.set(b.piece, (landing.get(b.piece) ?? 0) + 1);
        } else if (phase === 0 && b.landed) b.landed = false;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (c.opts.onLand)
        for (const [pi, count] of landing) {
          const p = pieces[pi];
          c.opts.onLand(new THREE.Vector3(p.x + p.out[0] * 3 * METER, p.y, p.z + p.out[1] * 3 * METER), count);
        }
    },
    clear(key: string) {
      const c = collapses.get(key);
      if (!c) return;
      scene.remove(c.mesh);
      c.mesh.dispose();
      collapses.delete(key);
    },
    dispose() {
      for (const key of [...collapses.keys()]) this.clear(key);
      box.dispose();
      material.dispose();
    },
  };
}
