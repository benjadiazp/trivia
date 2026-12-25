// The wadis: stream beds that are dry most of the year and run after rain
// (Job 6:15-17; 1 Reyes 17:7). The terrain has no picture of them, so they
// are worked out from its shape: rain is let run downhill over a grid of
// heights round the view (hollows filled first, so it always finds a way
// out), and where enough ground drains through a cell there is a stream bed.
// The beds are drawn into a picture (webgpu/wadis.ts paints water by it).
//
// Two grids: one of the country round, 16 km across, only to know how much
// water comes in from outside, and one of the 2.4 km near the view, whose
// beds are drawn. Made only after rain and close to the ground: in fair
// weather none of this runs. The steps go through the frame's work budget.
import * as THREE from "three";
import type { FrameWork, WorkHandle } from "./frameWork";
import { METER } from "./units";

const NEAR = 256;
const NEAR_SIZE = 2400 * METER;
const WIDE = 128;
const WIDE_SIZE = 16000 * METER;
/** Texels a side of the picture (2.3 m each). */
const MASK = 1024;
/** The least ground (km²) whose rain makes a stream worth drawing. */
const LEAST = 0.12;
/** The view's distance (world units) past which no water shows. */
const FAR = 0.45;

export const wadiUniforms = {
  /** How near the middle of a bed (0 outside, 1 there), where it runs (x, z as 0-1), how big it is. */
  wadiMap: { value: null as THREE.Texture | null },
  /** x0, z0, size, how much water runs (0-1; 0 also when there is no picture). */
  wadiBox: { value: new THREE.Vector4(0, 0, 1, 0) },
};

type Grid = { n: number; x0: number; z0: number; cell: number; to: Int32Array; area: Float32Array; order: Int32Array };

/**
 * Where rain runs over a square of ground: for each cell the one it drains to
 * (-1 off the edge) and the ground that drains through it (km²). Heights are
 * flooded from the edges inward, lowest first (priority flood).
 */
function* drain(groundAt: (x: number, z: number) => number, n: number, x0: number, z0: number, cell: number, inflow?: (g: Grid) => void): Generator<string, Grid, undefined> {
  const h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) h[j * n + i] = groundAt(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell);
    if (j % 8 === 7) yield "heights";
  }
  const to = new Int32Array(n * n).fill(-1);
  const seen = new Uint8Array(n * n);
  const order = new Int32Array(n * n);
  // A binary heap of cells by height.
  const heap = new Int32Array(n * n);
  let size = 0;
  const push = (c: number) => {
    let k = size++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (h[heap[p]] <= h[c]) break;
      heap[k] = heap[p];
      k = p;
    }
    heap[k] = c;
  };
  const pop = () => {
    const top = heap[0];
    const last = heap[--size];
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= size) break;
      if (c + 1 < size && h[heap[c + 1]] < h[heap[c]]) c++;
      if (h[heap[c]] >= h[last]) break;
      heap[k] = heap[c];
      k = c;
    }
    heap[k] = last;
    return top;
  };
  for (let i = 0; i < n; i++)
    for (const c of [i, (n - 1) * n + i, i * n, i * n + n - 1])
      if (!seen[c]) {
        seen[c] = 1;
        push(c);
      }
  let count = 0;
  while (size) {
    const c = pop();
    order[count++] = c;
    const cx = c % n;
    const cz = (c / n) | 0;
    let best = 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        const z = cz + dz;
        if ((!dx && !dz) || x < 0 || z < 0 || x >= n || z >= n) continue;
        const o = z * n + x;
        if (!seen[o]) {
          seen[o] = 1;
          // A hollow fills to the lip its water leaves by.
          h[o] = Math.max(h[o], h[c]);
          to[o] = c;
          push(o);
        } else {
          // The steepest way down, where the ground gives one.
          const drop = (h[c] - h[o]) / (dx && dz ? Math.SQRT2 : 1);
          if (drop > best && to[c] >= 0) {
            best = drop;
            to[c] = o;
          }
        }
      }
    if (count % 1500 === 0) yield "flood";
  }
  const own = (cell / METER / 1000) ** 2;
  const g: Grid = { n, x0, z0, cell, to, area: new Float32Array(n * n).fill(own), order };
  inflow?.(g);
  // From the highest down, each gives what it has to the next.
  for (let k = count - 1; k >= 0; k--) {
    const c = order[k];
    if (to[c] >= 0) g.area[to[c]] += g.area[c];
  }
  yield "areas";
  return g;
}

/** The streams of the wide grid that enter the near one, given to the lowest cell of its edge there. */
const streamsFrom = (wide: Grid, heightAt: (x: number, z: number) => number) => (g: Grid) => {
  const side = g.n * g.cell;
  const inside = (c: number) => {
    const x = wide.x0 + ((c % wide.n) + 0.5) * wide.cell - g.x0;
    const z = wide.z0 + (((c / wide.n) | 0) + 0.5) * wide.cell - g.z0;
    return x > 0 && z > 0 && x < side && z < side;
  };
  for (let c = 0; c < wide.to.length; c++) {
    const o = wide.to[c];
    if (o < 0 || wide.area[c] < LEAST || inside(c) || !inside(o)) continue;
    const px = wide.x0 + ((c % wide.n) + (o % wide.n) + 1) * 0.5 * wide.cell;
    const pz = wide.z0 + (((c / wide.n) | 0) + ((o / wide.n) | 0) + 1) * 0.5 * wide.cell;
    let best = -1;
    let low = Infinity;
    for (let i = 0; i < g.n; i++)
      for (const e of [i, (g.n - 1) * g.n + i, i * g.n, i * g.n + g.n - 1]) {
        const x = g.x0 + ((e % g.n) + 0.5) * g.cell;
        const z = g.z0 + (((e / g.n) | 0) + 0.5) * g.cell;
        if (Math.abs(x - px) > wide.cell * 1.2 || Math.abs(z - pz) > wide.cell * 1.2) continue;
        const y = heightAt(x, z);
        if (y < low) {
          low = y;
          best = e;
        }
      }
    if (best < 0) continue;
    // The edge's own cells drain off it: the stream starts one cell in.
    const x = Math.min(g.n - 2, Math.max(1, best % g.n));
    const z = Math.min(g.n - 2, Math.max(1, (best / g.n) | 0));
    g.area[z * g.n + x] += wide.area[c];
  }
};

/** The beds of a grid as a picture (wadiUniforms.wadiMap). */
function* paint(g: Grid): Generator<string, Uint8Array, undefined> {
  const { n, to, area, order } = g;
  // A bed's line: the cells' middles, drawn toward the cells before and
  // after, so it bends instead of turning by eighths.
  const px = new Float32Array(n * n);
  const pz = new Float32Array(n * n);
  const from = new Int32Array(n * n).fill(-1);
  const bed: number[] = [];
  for (const c of order) {
    if (area[c] < LEAST) continue;
    bed.push(c);
    px[c] = (c % n) + 0.5;
    pz[c] = ((c / n) | 0) + 0.5;
    const o = to[c];
    if (o >= 0 && (from[o] < 0 || area[from[o]] < area[c])) from[o] = c;
  }
  for (let pass = 0; pass < 14; pass++) {
    const nx = px.slice();
    const nz = pz.slice();
    for (const c of bed) {
      const a = to[c];
      const b = from[c];
      if (a < 0 || b < 0) continue;
      nx[c] = px[c] * 0.5 + (px[a] + px[b]) * 0.25;
      nz[c] = pz[c] * 0.5 + (pz[a] + pz[b]) * 0.25;
    }
    px.set(nx);
    pz.set(nz);
  }
  yield "lines";
  const data = new Uint8Array(MASK * MASK * 4);
  for (let k = 0; k < data.length; k += 4) data[k + 1] = data[k + 2] = 128;
  const s = MASK / n;
  const texel = (n * g.cell) / MASK / METER;
  let done = 0;
  for (const c of bed) {
    const o = to[c];
    if (o < 0) continue;
    const ax = px[c] * s;
    const az = pz[c] * s;
    const dx = px[o] * s - ax;
    const dz = pz[o] * s - az;
    const len = Math.hypot(dx, dz) || 1;
    // Wider with the ground it drains: about 3 m of water for 1 km², 12 m for
    // 100 km². The picture reaches past it, for the damp banks.
    const wide = Math.sqrt(area[c]);
    const half = ((1.1 + 0.5 * wide) * 2.4) / texel;
    const reach = Math.min(12, Math.max(2.2, half));
    const big = Math.min(255, Math.round(40 + 60 * wide));
    for (let z = Math.max(0, Math.floor(Math.min(az, az + dz) - reach)); z <= Math.min(MASK - 1, Math.max(az, az + dz) + reach); z++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, ax + dx) - reach)); x <= Math.min(MASK - 1, Math.max(ax, ax + dx) + reach); x++) {
        const qx = x + 0.5 - ax;
        const qz = z + 0.5 - az;
        const t = Math.min(1, Math.max(0, (qx * dx + qz * dz) / (len * len)));
        const near = Math.round(255 * (1 - Math.hypot(qx - dx * t, qz - dz * t) / reach));
        const k = (z * MASK + x) * 4;
        if (near <= data[k]) continue;
        data[k] = near;
        data[k + 1] = Math.round(127.5 + (127 * dx) / len);
        data[k + 2] = Math.round(127.5 + (127 * dz) / len);
        data[k + 3] = big;
      }
    if (++done % 150 === 0) yield "picture";
  }
  return data;
}

export function createWadis(o: { work: FrameWork; /** The ground's height (any unit) at world x, z. */ groundAt: (x: number, z: number) => number; requestRender: () => void }) {
  let texture: THREE.DataTexture | null = null;
  let job: WorkHandle | null = null;
  /** Where the picture (or the one being made) is centred. */
  let at: [number, number] | null = null;
  let staleAt = 0;
  let staleTimer: ReturnType<typeof setTimeout> | undefined;
  const stats = { made: 0, beds: 0 };

  function* build(cx: number, cz: number): Generator<string, void, undefined> {
    const wideCell = WIDE_SIZE / WIDE;
    const wide = yield* drain(o.groundAt, WIDE, cx - WIDE_SIZE / 2, cz - WIDE_SIZE / 2, wideCell);
    const cell = NEAR_SIZE / NEAR;
    const near = yield* drain(o.groundAt, NEAR, cx - NEAR_SIZE / 2, cz - NEAR_SIZE / 2, cell, streamsFrom(wide, o.groundAt));
    const data = yield* paint(near);
    if (!texture) {
      texture = new THREE.DataTexture(data, MASK, MASK, THREE.RGBAFormat);
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.generateMipmaps = true;
    } else texture.image.data = data;
    texture.needsUpdate = true;
    wadiUniforms.wadiMap.value = texture;
    wadiUniforms.wadiBox.value.set(near.x0, near.z0, NEAR_SIZE, wadiUniforms.wadiBox.value.w);
    stats.made++;
    stats.beds = near.area.reduce((s, a) => s + (a >= LEAST ? 1 : 0), 0);
    o.requestRender();
  }

  return {
    stats,
    /** ?depurar: the picture itself. */
    box: () => wadiUniforms.wadiBox.value,
    picture: () => texture?.image.data ?? null,
    /** Each frame: the view, and how much water runs (weather.ts `run`). True while water shows. */
    update(target: THREE.Vector3, distance: number, run: number): boolean {
      const on = run > 0.02 && distance < FAR;
      wadiUniforms.wadiBox.value.w = on && texture ? run * (1 - THREE.MathUtils.smoothstep(distance, FAR * 0.6, FAR)) : 0;
      if (!on) return false;
      const moved = !at || Math.hypot(target.x - at[0], target.z - at[1]) > NEAR_SIZE * 0.2;
      const stale = staleAt > 0 && performance.now() > staleAt;
      if ((moved || stale) && (!job || job.done)) {
        // Kept to whole cells, so the same beds come out as the view moves on.
        const cell = WIDE_SIZE / WIDE;
        at = [Math.round(target.x / cell) * cell, Math.round(target.z / cell) * cell];
        staleAt = 0;
        job = o.work.add("wadis", build(at[0], at[1]), { priority: 2 });
      }
      return texture !== null;
    },
    /** Finer ground came or went in these areas: the beds are worked out again once it settles. */
    groundChanged(areas: THREE.Box3[]) {
      if (!at) return;
      const [x, z] = at;
      const r = NEAR_SIZE / 2;
      if (!areas.some((b) => b.min.x < x + r && b.max.x > x - r && b.min.z < z + r && b.max.z > z - r)) return;
      staleAt = performance.now() + 1500;
      // `update` looks at it in a frame: a map at rest («Animación» off) draws none by then.
      clearTimeout(staleTimer);
      staleTimer = setTimeout(o.requestRender, 1550);
    },
    dispose() {
      clearTimeout(staleTimer);
      job?.cancel();
      texture?.dispose();
      wadiUniforms.wadiMap.value = null;
      wadiUniforms.wadiBox.value.w = 0;
    },
  };
}
