// Ambient occlusion per vertex for what is built in code (buildings.ts
// Builder: houses, wells, folds, stalls; monuments.ts: the great buildings),
// worked out once when a model is built, like a bake.
//
// Each vertex looks out over its side of the surface: points a little way
// out in a dozen directions (cosine-weighted, two distances: 35 cm and 90 cm)
// are tested against the solid blocks the model is made of. The share that
// falls inside a block is its occlusion: corners where walls meet, the wall
// under an eave or a roof's overhang, the floor of a courtyard by its walls,
// the sill of a recess. The ground itself is left to the material, which
// already darkens the foot of every wall by height (masonry.ts `grime`).
//
// Written as the attribute `aAO` (0: open, 1: shut in); masonry.ts puts part
// of it in the colour (so it shows in sunlight too) and the rest on the
// light from the sky, as the baked Meshy models do (scripts/models).
// Geometry without it reads 0: nothing changes.
//
// Vertices only at a face's corners, so on a long wall the darkening of a
// corner fades across the whole face: soft, as vertex AO is.

/** A solid block, in the geometry's own units (metres). */
export type Solid = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number };

const CELL = 2;
// Vertices worked out in one step of vertexOcclusionSteps (~2 ms).
const STEP_VERTICES = 2000;
const DIRS = 12;
const DISTANCES = [0.35, 0.9];
const WEIGHTS = [1, 0.6];

// Directions over a hemisphere around +z, cosine-weighted (a spiral).
const HEMI: [number, number, number][] = [];
for (let i = 0; i < DIRS; i++) {
  const r = Math.sqrt((i + 0.5) / DIRS);
  const a = i * 2.399963;
  HEMI.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(Math.max(0, 1 - r * r))]);
}

/**
 * Occlusion (0-1) of each vertex of a triangle soup (`pos`, `nor`: 3 floats a
 * vertex, three vertices a triangle) by `solids`. Vertices that share a place
 * and a normal are worked out once.
 */
export function vertexOcclusion(pos: ArrayLike<number>, nor: ArrayLike<number>, solids: Solid[]): Float32Array {
  const steps = vertexOcclusionSteps(pos, nor, solids);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** The same in steps of a few milliseconds (a great building has tens of thousands of vertices). */
export function* vertexOcclusionSteps(pos: ArrayLike<number>, nor: ArrayLike<number>, solids: Solid[]): Generator<string, Float32Array, undefined> {
  const count = pos.length / 3;
  const out = new Float32Array(count);
  if (!solids.length) return out;
  // The blocks by cell of the ground plan.
  const grid = new Map<number, number[]>();
  const key = (cx: number, cz: number) => cx * 73856093 + cz * 19349663;
  solids.forEach((s, i) => {
    for (let cx = Math.floor(s.x0 / CELL); cx <= Math.floor(s.x1 / CELL); cx++)
      for (let cz = Math.floor(s.z0 / CELL); cz <= Math.floor(s.z1 / CELL); cz++) {
        const k = key(cx, cz);
        const list = grid.get(k);
        if (list) list.push(i);
        else grid.set(k, [i]);
      }
  });
  const inside = (x: number, y: number, z: number) => {
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return 0;
    for (const i of list) {
      const s = solids[i];
      if (x > s.x0 + 1e-3 && x < s.x1 - 1e-3 && y > s.y0 + 1e-3 && y < s.y1 - 1e-3 && z > s.z0 + 1e-3 && z < s.z1 - 1e-3) return 1;
    }
    return 0;
  };
  yield "ao grid";
  const seen = new Map<number, number>();
  for (let v = 0; v < count; v += STEP_VERTICES) {
    occlusionBy(pos, nor, inside, HEMI, DISTANCES, WEIGHTS, v, Math.min(count, v + STEP_VERTICES), undefined, 1, out, seen);
    yield "ao";
  }
  return out;
}

/**
 * A block on four ground corners in order round it (x, z; convex), from `y0`
 * to `y1`, in the geometry's own units: the towers, curtains and parapets of
 * a city wall (cityWalls.ts), which turn with the wall and so aren't boxes.
 */
export type Prism = { c: [number, number][]; y0: number; y1: number };

// Fewer rays for the city walls (a city's are some 100 000 vertices): eight
// over the hemisphere at one distance, 70 cm.
const HEMI8: [number, number, number][] = [];
const CHUNK = 6000;
for (let i = 0; i < 8; i++) {
  const r = Math.sqrt((i + 0.5) / 8);
  const a = i * 2.399963;
  HEMI8.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(Math.max(0, 1 - r * r))]);
}

/**
 * Occlusion of the vertices `from` to `to` by `prisms` and by the ground:
 * the inner corners where a tower meets the curtain, the walk under its
 * parapet, the faces between merlons; and the foot of every face (its
 * vertices are buried a little under the ground, so the darkening fades up
 * the face). `groundOf(v)`: the ground's height under vertex v, in the same
 * units. The ground's share is held to `groundMax`, or a tall face would go
 * dark to its middle.
 */
export function* prismOcclusionSteps(
  pos: ArrayLike<number>,
  nor: ArrayLike<number>,
  prisms: Prism[],
  groundOf: (v: number) => number,
  out: Float32Array,
  from = 0,
  to = pos.length / 3,
  groundMax = 0.45
): Generator<string, void, undefined> {
  const PCELL = 4;
  // The wall's coordinates are in metres relative to its town. Cells
  // only a few hundred apart fit in small integer keys.
  const grid = new Map<number, number[]>();
  const key = (cx: number, cz: number) => cx * 65536 + cz;
  const bounds = new Float64Array(prisms.length * 4);
  for (let i = 0; i < prisms.length; i++) {
    if (i % 2000 === 1999) yield "wall ao grid";
    const p = prisms[i];
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const [x, z] of p.c) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    bounds[i * 4] = x0;
    bounds[i * 4 + 1] = x1;
    bounds[i * 4 + 2] = z0;
    bounds[i * 4 + 3] = z1;
    for (let cx = Math.floor(x0 / PCELL); cx <= Math.floor(x1 / PCELL); cx++)
      for (let cz = Math.floor(z0 / PCELL); cz <= Math.floor(z1 / PCELL); cz++) {
        const k = key(cx, cz);
        const list = grid.get(k);
        if (list) list.push(i);
        else grid.set(k, [i]);
      }
  }
  // Inside a convex quad: on the same side of all four edges.
  const inQuad = (c: [number, number][], x: number, z: number) => {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, az] = c[i];
      const [bx, bz] = c[(i + 1) & 3];
      const cr = (bx - ax) * (z - az) - (bz - az) * (x - ax);
      if (Math.abs(cr) < 1e-4) return false;
      const sg = cr > 0 ? 1 : -1;
      if (sign && sg !== sign) return false;
      sign = sg;
    }
    return true;
  };
  let ground = 0;
  let previous = NaN;
  let list: number[] | undefined;
  const inside = (x: number, y: number, z: number) => {
    // Nearby rays often land in the same cell. Only the prisms whose
    // bounding box contains the sample need the four edge tests.
    const k = key(Math.floor(x / PCELL), Math.floor(z / PCELL));
    if (k !== previous) {
      previous = k;
      list = grid.get(k);
    }
    if (list)
      for (const i of list) {
        const p = prisms[i];
        if (y <= p.y0 + 1e-3 || y >= p.y1 - 1e-3) continue;
        const j = i * 4;
        if (x < bounds[j] || x > bounds[j + 1] || z < bounds[j + 2] || z > bounds[j + 3]) continue;
        if (inQuad(p.c, x, z)) return 1;
      }
    return y < ground ? 2 : 0;
  };
  yield "wall ao grid";
  // A few thousand vertices a step (~2 ms): a city's walls take some 40 steps.
  const seen = new Map<number, number>();
  for (let v = from; v < to; v += CHUNK) {
    occlusionBy(pos, nor, inside, HEMI8, [0.7], [1], v, Math.min(to, v + CHUNK), (u) => (ground = groundOf(u)), groundMax, out, seen);
    yield "wall ao";
  }
}

/**
 * The rays: from each vertex (a little out from its surface and into its
 * triangle), over the hemisphere about its normal; the weighted share that
 * ends inside something (`inside`: 0 open, 1 a solid, 2 the ground).
 */
function occlusionBy(
  pos: ArrayLike<number>,
  nor: ArrayLike<number>,
  inside: (x: number, y: number, z: number) => number,
  hemi: [number, number, number][],
  distances: number[],
  weights: number[],
  from = 0,
  to = pos.length / 3,
  before?: (v: number) => void,
  groundMax = 1,
  out: Float32Array<ArrayBufferLike> = new Float32Array(pos.length / 3),
  seen = new Map<number, number>()
): Float32Array<ArrayBufferLike> {
  // Vertices already worked out, by place (cm) and normal (tenths), hashed
  // to a number: a string key per vertex cost more than the rays on a city's
  // walls. A rare collision only borrows a neighbour's shade.
  const wsum = weights.reduce((a, w) => a + w, 0);
  // Consecutive vertices of a face share the same normal and ray offsets.
  const rays = new Float64Array(hemi.length * 3);
  let prevX = NaN;
  let prevY = NaN;
  let prevZ = NaN;
  let length = 0;
  for (let v = from; v < to; v++) {
    const px = pos[v * 3];
    const py = pos[v * 3 + 1];
    const pz = pos[v * 3 + 2];
    const nx = nor[v * 3];
    const ny = nor[v * 3 + 1];
    const nz = nor[v * 3 + 2];
    let h = Math.imul(Math.round(px * 100), 73856093) ^ Math.imul(Math.round(py * 100), 19349663) ^ Math.imul(Math.round(pz * 100), 83492791);
    h = Math.imul(h ^ (Math.round(nx * 10) + 11 * Math.round(ny * 10) + 121 * Math.round(nz * 10)), 2654435761);
    const id = (h >>> 0) * 4096 + ((Math.round(px * 100) + Math.round(pz * 100) * 7) & 4095);
    const known = seen.get(id);
    if (known !== undefined) {
      out[v] = known;
      continue;
    }
    before?.(v);
    // Out from the surface, and a little into its own triangle, so a block
    // that only touches this corner doesn't count as covering it.
    const t = Math.floor(v / 3) * 3;
    let cx = (pos[t * 3] + pos[t * 3 + 3] + pos[t * 3 + 6]) / 3 - px;
    let cy = (pos[t * 3 + 1] + pos[t * 3 + 4] + pos[t * 3 + 7]) / 3 - py;
    let cz = (pos[t * 3 + 2] + pos[t * 3 + 5] + pos[t * 3 + 8]) / 3 - pz;
    const cl = Math.hypot(cx, cy, cz) || 1;
    const nudge = Math.min(0.06, cl * 0.25) / cl;
    cx *= nudge;
    cy *= nudge;
    cz *= nudge;
    const ox = px + nx * 0.03 + cx;
    const oy = py + ny * 0.03 + cy;
    const oz = pz + nz * 0.03 + cz;
    if (nx !== prevX || ny !== prevY || nz !== prevZ) {
      prevX = nx;
      prevY = ny;
      prevZ = nz;
      length = 0;
      // A frame about the normal.
      const ax = Math.abs(ny) < 0.9 ? 0 : 1;
      const ay = Math.abs(ny) < 0.9 ? 1 : 0;
      let tx = ay * nz - 0 * ny;
      let ty = 0 * nx - ax * nz;
      let tz = ax * ny - ay * nx;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const bx = ny * tz - nz * ty;
      const by = nz * tx - nx * tz;
      const bz = nx * ty - ny * tx;
      // A wall's own floor is left out: a wall has vertices only at its foot
      // and top, so the floor's occlusion at the foot would spread up the whole
      // wall. The material's grime darkens the foot instead.
      const wall = Math.abs(ny) < 0.5;
      for (const [hx, hy, hz] of hemi) {
        const dy = ty * hx + by * hy + ny * hz;
        if (wall && dy < -0.25) continue;
        rays[length++] = tx * hx + bx * hy + nx * hz;
        rays[length++] = dy;
        rays[length++] = tz * hx + bz * hy + nz * hz;
      }
    }
    let hit = 0;
    let low = 0;
    let all = 0;
    for (let i = 0; i < length; i += 3) {
      const dx = rays[i];
      const dy = rays[i + 1];
      const dz = rays[i + 2];
      all += wsum;
      for (let k = 0; k < distances.length; k++) {
        const d = distances[k];
        const r = inside(ox + dx * d, oy + dy * d, oz + dz * d);
        if (r === 1) hit += weights[k];
        else if (r === 2) low += weights[k];
      }
    }
    const occ = all ? Math.min(1, hit / all + Math.min(groundMax, low / all)) : 0;
    seen.set(id, occ);
    out[v] = occ;
  }
  return out;
}
