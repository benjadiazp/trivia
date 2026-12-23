// The rock and rubble along the foot of the temple mount's walls
// (townMonuments.ts): Herodes' retaining walls stood on the hill's own rock.
// Without it the wall met the slope in one clean line, and from the Cedrón
// valley the whole platform seemed to float over the hill.

/** The same number for the same place, 0 to 1. */
const hash = (i: number, k: number) => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

// Limestone stained by the hill's red earth, and its paler broken faces (linear).
const ROCK = [0.33, 0.235, 0.15];
const PALE = [0.47, 0.37, 0.245];

/** A stretch of the foot left clear (a gate, its steps): within `half` metres of x, z. */
export type Clear = { x: number; z: number; half: number };

/**
 * `corners`: the walls' outline in the building's own metres, in order round
 * it; `ground`: the ground's height there (own metres); `reach`: how far out
 * the rock may come on the edge starting at each corner. Gives loose
 * triangles: places, linear colours and how high each stands over the ground.
 */
export function rockFoot(corners: number[][], ground: (x: number, z: number) => number, reach: number[], clear: Clear[]) {
  const pos: number[] = [];
  const col: number[] = [];
  const over: number[] = [];
  const mid = [corners.reduce((a, p) => a + p[0], 0) / corners.length, corners.reduce((a, p) => a + p[1], 0) / corners.length];
  type P = [number, number, number, number];
  const tri = (a: P, b: P, c: P, out: number[], tone: number) => {
    // Wound so that it faces out and up.
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const list = n[0] * out[0] + n[1] * 0.7 + n[2] * out[1] < 0 ? [a, c, b] : [a, b, c];
    for (const p of list) {
      pos.push(p[0], p[1], p[2]);
      over.push(p[3]);
      for (let k = 0; k < 3; k++) col.push(ROCK[k] + (PALE[k] - ROCK[k]) * tone);
    }
  };
  corners.forEach((a, e) => {
    const b = corners[(e + 1) % corners.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let o = [u[1], -u[0]];
    if ((a[0] - mid[0]) * o[0] + (a[1] - mid[1]) * o[1] < 0) o = [-o[0], -o[1]];
    const n = Math.max(2, Math.round(len / 3.2));
    let last: P[] | null = null;
    for (let i = 0; i <= n; i++) {
      const h = (k: number) => hash(e * 1000 + i, k);
      // Long swells of rock, broken up station by station.
      const swell = 0.5 + 0.5 * Math.sin(i * 0.31 + e * 2.1) * Math.sin(i * 0.113 + e);
      const t = i === 0 || i === n ? i / n : (i + (h(1) - 0.5) * 0.7) / n;
      const x = a[0] + u[0] * len * t;
      const z = a[1] + u[1] * len * t;
      if (clear.some((c) => Math.hypot(c.x - x, c.z - z) < c.half)) {
        last = null;
        continue;
      }
      const far = reach[e] * (0.35 + 0.4 * swell + 0.25 * h(2));
      const high = (0.8 + 3.6 * swell * swell + 1.5 * h(3)) * Math.min(1, reach[e] / 5);
      const at = (d: number, up: number): P => {
        const px = x + o[0] * d;
        const pz = z + o[1] * d;
        return [px, ground(px, pz) + up, pz, up];
      };
      const row: P[] = [at(-0.4, high), at(far * (0.25 + 0.2 * h(4)), high * (0.6 + 0.35 * h(5))), at(far * (0.6 + 0.15 * h(6)), high * (0.2 + 0.25 * h(7))), at(far, -0.5)];
      if (last)
        for (let k = 0; k < 3; k++) {
          const flip = h(8 + k) < 0.5;
          const [p, q, r, s] = [last[k], row[k], last[k + 1], row[k + 1]];
          tri(p, q, flip ? s : r, o, h(12 + k));
          tri(flip ? p : q, r, s, o, h(16 + k));
        }
      last = row;
      // Loose blocks that rolled down, on the open side.
      if (reach[e] > 5 && h(20) < 0.45) {
        const d = far + 0.5 + h(21) * 5;
        const cx = x + o[0] * d;
        const cz = z + o[1] * d;
        const r = 0.5 + h(22) * 0.8;
        const y = ground(cx, cz);
        const ring = [0, 1, 2, 3, 4].map((k): P => {
          const g = (k / 5) * Math.PI * 2 + h(23);
          const rr = r * (0.75 + 0.5 * h(24 + k));
          return [cx + Math.cos(g) * rr, y - 0.3, cz + Math.sin(g) * rr, 0];
        });
        const tip = ring.map((p, k): P => [cx + (p[0] - cx) * 0.6, y + r * (0.7 + 0.5 * h(30 + k)), cz + (p[2] - cz) * 0.6, r]);
        ring.forEach((p, k) => {
          const k1 = (k + 1) % 5;
          const side = [(p[0] + ring[k1][0]) / 2 - cx, (p[2] + ring[k1][2]) / 2 - cz];
          tri(p, ring[k1], tip[k], side, h(36 + k));
          tri(ring[k1], tip[k1], tip[k], side, h(36 + k));
          if (k > 0 && k < 4) tri(tip[0], tip[k], tip[k1], [0, 0], 0.8);
        });
      }
    }
  });
  return { pos, col, over };
}
