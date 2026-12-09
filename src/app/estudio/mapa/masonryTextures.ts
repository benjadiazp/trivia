// The PBR pictures of masonry.ts, made in code: for each material a height
// field that tiles, and from it the albedo, the normals, the roughness and
// the occlusion of the hollows. Pure numbers (no canvas, no three.js), so it
// runs the same in the browser at load and in Node.
//
// One tile is 2 m of wall, 512 pixels (4 mm a pixel). The atlas holds eight
// tiles, four across and two down, in two pictures:
//   A: R albedo (0.5 = the colour the piece was built with), G roughness,
//      B ambient occlusion, A unused (255)
//   B: RG the tangent-space normal (x, y; z = sqrt(1 - x² - y²)),
//      B height, A unused (255)
// The albedo stays grey on purpose: the vertex colour carries the hue, as
// before, so built things keep matching the textured models beside them.

export const TILE = 512;
export const COLS = 4;
export const ROWS = 2;

/** The materials, in atlas order (index = row * COLS + col). */
export const MASONRY = ["fieldstone", "ashlar", "plaster", "mudbrick", "firedbrick", "earth", "basalt", "wood"] as const;
export type MasonryKind = (typeof MASONRY)[number];

type Rnd = () => number;
const rng = (seed: number): Rnd => {
  let s = seed >>> 0 || 1;
  return () => {
    // mulberry32: quick, good enough, the same everywhere.
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const N = TILE * TILE;
const wrap = (i: number) => ((i % TILE) + TILE) % TILE;
const smooth = (t: number) => t * t * (3 - 2 * t);
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Value noise that tiles over the picture: `cells` lattice cells across it. */
function noiseField(rnd: Rnd, cells: number): Float32Array {
  const lat = new Float32Array(cells * cells);
  for (let i = 0; i < lat.length; i++) lat[i] = rnd();
  const out = new Float32Array(N);
  const k = cells / TILE;
  // Per column, the lattice column and weight once.
  const cx0 = new Int32Array(TILE);
  const cfx = new Float32Array(TILE);
  for (let x = 0; x < TILE; x++) {
    const fx = x * k;
    cx0[x] = Math.floor(fx);
    cfx[x] = smooth(fx - cx0[x]);
  }
  for (let y = 0; y < TILE; y++) {
    const fy = y * k;
    const y0 = Math.floor(fy);
    const ty = smooth(fy - y0);
    const r0 = (y0 % cells) * cells;
    const r1 = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < TILE; x++) {
      const x0 = cx0[x] % cells;
      const x1 = (cx0[x] + 1) % cells;
      const tx = cfx[x];
      const a = lat[r0 + x0] + (lat[r0 + x1] - lat[r0 + x0]) * tx;
      const b = lat[r1 + x0] + (lat[r1 + x1] - lat[r1 + x0]) * tx;
      out[y * TILE + x] = a + (b - a) * ty;
    }
  }
  return out;
}

/** Fractal noise in 0..1 (about), from `cells` cells for the widest octave. */
function fbm(rnd: Rnd, cells: number, octaves: number, gain = 0.5): Float32Array {
  const out = new Float32Array(N);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const f = noiseField(rnd, Math.min(TILE, cells << o));
    for (let i = 0; i < N; i++) out[i] += f[i] * amp;
    total += amp;
    amp *= gain;
  }
  for (let i = 0; i < N; i++) out[i] /= total;
  return out;
}

/** Box blur with wrap, separable, `r` pixels each way, twice (close to a Gaussian). */
function blur(src: Float32Array, r: number): Float32Array {
  let a = src;
  const tmp = new Float32Array(N);
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(N);
    const w = 2 * r + 1;
    for (let y = 0; y < TILE; y++) {
      const row = y * TILE;
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[row + wrap(k)];
      for (let x = 0; x < TILE; x++) {
        tmp[row + x] = s / w;
        s += a[row + wrap(x + r + 1)] - a[row + wrap(x - r)];
      }
    }
    for (let x = 0; x < TILE; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[wrap(k) * TILE + x];
      for (let y = 0; y < TILE; y++) {
        out[y * TILE + x] = s / w;
        s += tmp[wrap(y + r + 1) * TILE + x] - tmp[wrap(y - r) * TILE + x];
      }
    }
    a = out;
  }
  return a;
}

/**
 * Stones (or bricks) laid in courses that tile: for each pixel, which stone
 * it is in and how far it is from the stone's edges. `warp` bends the joints
 * (pixels) so fieldstone looks rough and bricks stay straight.
 */
type Courses = { id: Int32Array; edge: Float32Array; tone: Float32Array };
function courses(rnd: Rnd, o: { rowH: [number, number]; ratio: [number, number]; warp: number; warpCells: number; bevel: number; round: boolean; bond?: boolean }): Courses {
  // Courses down the tile, scaled to fill it exactly.
  const rowsH: number[] = [];
  let sum = 0;
  while (sum < TILE) {
    const h = o.rowH[0] + rnd() * (o.rowH[1] - o.rowH[0]);
    rowsH.push(h);
    sum += h;
  }
  const k = TILE / sum;
  const rows: { y0: number; h: number; xs: number[]; s0: number; tones: number[]; ids: number[] }[] = [];
  let y = 0;
  let id = 0;
  for (let r = 0; r < rowsH.length; r++) {
    const h = rowsH[r] * k;
    // Stones along the course, also scaled to fill the tile exactly, so the
    // stone across the right edge is the one across the left.
    const ws: number[] = [];
    let wsum = 0;
    while (wsum < TILE) {
      const w = h * (o.ratio[0] + rnd() * (o.ratio[1] - o.ratio[0]));
      ws.push(w);
      wsum += w;
    }
    const kw = TILE / wsum;
    const s0 = o.bond ? (r % 2 ? -ws[0] * kw * 0.5 : 0) : -rnd() * ws[0] * kw;
    const xs = [s0];
    for (const w of ws) xs.push(xs[xs.length - 1] + w * kw);
    rows.push({ y0: y, h, xs, s0, tones: ws.map(() => rnd()), ids: ws.map(() => id++) });
    y += h;
  }
  const wx = fbm(rnd, o.warpCells, 3);
  const wy = fbm(rnd, o.warpCells, 3);
  const out: Courses = { id: new Int32Array(N), edge: new Float32Array(N), tone: new Float32Array(N) };
  for (let py = 0; py < TILE; py++)
    for (let px = 0; px < TILE; px++) {
      const i = py * TILE + px;
      let fy = py + (wy[i] - 0.5) * 2 * o.warp;
      fy = ((fy % TILE) + TILE) % TILE;
      let r = 0;
      while (r < rows.length - 1 && fy >= rows[r].y0 + rows[r].h) r++;
      const row = rows[r];
      let fx = px + (wx[i] - 0.5) * 2 * o.warp;
      fx = ((fx % TILE) + TILE) % TILE;
      if (fx < row.s0) fx += TILE;
      if (fx >= row.s0 + TILE) fx -= TILE;
      let s = 0;
      while (s < row.xs.length - 2 && fx >= row.xs[s + 1]) s++;
      const dx = Math.min(fx - row.xs[s], row.xs[s + 1] - fx);
      const dy = Math.min(fy - row.y0, row.y0 + row.h - fy);
      let e: number;
      if (o.round) {
        // Rounded corners: the distance inside a rounded rectangle.
        const qx = Math.max(o.bevel - dx, 0);
        const qy = Math.max(o.bevel - dy, 0);
        e = o.bevel - Math.hypot(qx, qy);
      } else e = Math.min(dx, dy);
      out.id[i] = row.ids[s];
      out.edge[i] = e;
      out.tone[i] = row.tones[s];
    }
  return out;
}

type Tile = { albedo: Float32Array; height: Float32Array; rough: Float32Array; depth: number; aoRadius: number; aoStrength: number };

function fieldstoneLike(seed: number, dark: boolean): Tile {
  const rnd = rng(seed);
  const c = dark
    ? courses(rnd, { rowH: [40, 70], ratio: [0.9, 1.7], warp: 9, warpCells: 10, bevel: 14, round: true })
    : courses(rnd, { rowH: [34, 74], ratio: [1, 2.4], warp: 10, warpCells: 8, bevel: 16, round: true });
  const lumps = fbm(rnd, 16, 4);
  const fine = fbm(rnd, 64, 3);
  const stains = fbm(rnd, 4, 3);
  const pits = dark ? noiseField(rnd, 170) : null;
  const height = new Float32Array(N);
  const albedo = new Float32Array(N);
  const rough = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const inside = sstep(-1, 4, c.edge[i]);
    const pillow = Math.sqrt(Math.max(0, Math.min(1, c.edge[i] / 16)));
    const stone = 0.35 + 0.4 * pillow + 0.25 * (lumps[i] - 0.5) + 0.08 * (fine[i] - 0.5);
    let h = 0.12 + 0.06 * (fine[i] - 0.5) + inside * (stone - 0.12);
    let vesicle = 0;
    if (pits) {
      // Basalt's gas bubbles: small round pits.
      vesicle = sstep(0.8, 0.86, pits[i]) * inside;
      h -= vesicle * 0.25;
    }
    height[i] = h;
    const toneS = dark ? 0.42 + 0.14 * c.tone[i] : 0.38 + 0.24 * c.tone[i];
    const mortar = dark ? 0.55 : 0.6;
    let a = mortar + (toneS - mortar) * inside;
    a *= 0.9 + 0.2 * stains[i] + 0.1 * (fine[i] - 0.5);
    a *= 1 - vesicle * 0.25;
    albedo[i] = a;
    rough[i] = (dark ? 0.8 : 0.86) + 0.1 * (1 - inside) - 0.06 * pillow * inside + 0.06 * (fine[i] - 0.5);
  }
  return { albedo, height, rough, depth: 0.04, aoRadius: 10, aoStrength: 3 };
}

function ashlar(seed: number): Tile {
  // Dressed blocks in regular courses, thin joints, a drafted margin round
  // each face (the Herodian way: a band chiselled flat round a slightly
  // raised boss).
  const rnd = rng(seed);
  const c = courses(rnd, { rowH: [120, 136], ratio: [1.6, 3], warp: 0.6, warpCells: 8, bevel: 2, round: false, bond: true });
  const fine = fbm(rnd, 96, 3);
  const tool = fbm(rnd, 32, 3);
  const stains = fbm(rnd, 4, 3);
  const height = new Float32Array(N);
  const albedo = new Float32Array(N);
  const rough = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const e = c.edge[i];
    const inside = sstep(0.5, 2.5, e);
    const boss = sstep(12, 16, e);
    height[i] = 0.1 + inside * (0.6 + 0.15 * boss + 0.1 * (tool[i] - 0.5)) + 0.04 * (fine[i] - 0.5);
    let a = 0.52 + (0.44 + 0.12 * c.tone[i] - 0.52) * inside;
    a *= 0.92 + 0.16 * stains[i] + 0.06 * (fine[i] - 0.5) - 0.03 * (1 - boss) * inside;
    albedo[i] = a;
    rough[i] = 0.78 + 0.12 * (1 - inside) + 0.05 * boss + 0.05 * (fine[i] - 0.5);
  }
  return { albedo, height, rough, depth: 0.012, aoRadius: 4, aoStrength: 4 };
}

function plaster(seed: number): Tile {
  const rnd = rng(seed);
  const wave = fbm(rnd, 6, 3);
  const fine = fbm(rnd, 128, 2);
  const stains = fbm(rnd, 5, 4);
  const patches = fbm(rnd, 6, 4);
  const height = new Float32Array(N);
  const albedo = new Float32Array(N);
  const rough = new Float32Array(N);
  // Hairline cracks: short random walks pressed into the height.
  const crack = new Float32Array(N);
  for (let k = 0; k < 7; k++) {
    let x = rnd() * TILE;
    let y = rnd() * TILE;
    let dir = rnd() * Math.PI * 2;
    for (let s = 0; s < 220; s++) {
      dir += (rnd() - 0.5) * 0.7;
      x += Math.cos(dir);
      y += Math.sin(dir) * 0.6 + 0.4;
      crack[wrap(Math.round(y)) * TILE + wrap(Math.round(x))] = 1;
    }
  }
  // Rain streaks down the wall.
  const streak = new Float32Array(TILE);
  for (let k = 0; k < 14; k++) {
    const x = Math.floor(rnd() * TILE);
    const w = 3 + Math.floor(rnd() * 10);
    const k = 0.3 + rnd() * 0.5;
    // Soft-edged, darkest in the middle.
    for (let d = -w; d <= w; d++) streak[wrap(x + d)] = Math.max(streak[wrap(x + d)], k * (1 - smooth(Math.abs(d) / w)));
  }
  for (let i = 0; i < N; i++) {
    const y = Math.floor(i / TILE);
    const x = i % TILE;
    // Where the coat fell off, the rougher layer below shows.
    const bare = sstep(0.68, 0.72, patches[i]);
    height[i] = 0.6 + 0.25 * (wave[i] - 0.5) + 0.06 * (fine[i] - 0.5) - 0.5 * crack[i] - 0.3 * bare + 0.12 * bare * (fine[i] - 0.5) * 4;
    albedo[i] = 0.5 * (0.88 + 0.24 * stains[i]) * (1 - 0.25 * crack[i]) * (1 - 0.12 * streak[x] * (y / TILE)) * (1 - 0.15 * bare);
    rough[i] = 0.84 + 0.1 * bare + 0.08 * (fine[i] - 0.5) + 0.04 * streak[x];
  }
  return { albedo, height, rough, depth: 0.004, aoRadius: 3, aoStrength: 3 };
}

function brick(seed: number, fired: boolean): Tile {
  const rnd = rng(seed);
  // Sun-dried mud brick: big bricks (about 40 × 12 cm), thick mud mortar,
  // worn edges. Fired brick: smaller, sharp, thin light joints.
  const c = fired
    ? courses(rnd, { rowH: [24, 26], ratio: [3.6, 4.4], warp: 0.8, warpCells: 8, bevel: 2, round: true, bond: true })
    : courses(rnd, { rowH: [30, 34], ratio: [2.8, 3.6], warp: 2.5, warpCells: 12, bevel: 7, round: true, bond: true });
  const fine = fbm(rnd, 96, 3);
  const lumps = fbm(rnd, 24, 3);
  const stains = fbm(rnd, 5, 3);
  const straw = noiseField(rnd, 200);
  const height = new Float32Array(N);
  const albedo = new Float32Array(N);
  const rough = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const inside = fired ? sstep(1, 3, c.edge[i]) : sstep(1, 6, c.edge[i]);
    const wear = fired ? 0 : 0.2 * (lumps[i] - 0.5);
    height[i] = 0.15 + inside * (0.55 + wear) + (fired ? 0.04 : 0.1) * (fine[i] - 0.5);
    const tone = fired ? 0.42 + 0.14 * c.tone[i] : 0.46 + 0.1 * c.tone[i];
    const mortar = fired ? 0.64 : 0.5;
    let a = mortar + (tone - mortar) * inside;
    a *= 0.9 + 0.2 * stains[i] + 0.1 * (fine[i] - 0.5);
    if (!fired) a *= 1 + 0.12 * sstep(0.8, 0.86, straw[i]);
    albedo[i] = a;
    rough[i] = (fired ? 0.82 : 0.93) + 0.05 * (1 - inside) + 0.05 * (fine[i] - 0.5);
  }
  return { albedo, height, rough, depth: fired ? 0.01 : 0.02, aoRadius: fired ? 4 : 7, aoStrength: 3 };
}

function earth(seed: number): Tile {
  const rnd = rng(seed);
  const lumps = fbm(rnd, 12, 5);
  const fine = fbm(rnd, 128, 2);
  const pebbles = noiseField(rnd, 90);
  const height = new Float32Array(N);
  const albedo = new Float32Array(N);
  const rough = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const peb = sstep(0.78, 0.84, pebbles[i]);
    height[i] = 0.4 + 0.3 * (lumps[i] - 0.5) + 0.1 * (fine[i] - 0.5) + 0.25 * peb;
    albedo[i] = (0.5 * (0.86 + 0.28 * lumps[i]) + 0.06 * (fine[i] - 0.5)) * (1 + 0.1 * peb);
    rough[i] = 0.95 + 0.04 * (fine[i] - 0.5) - 0.1 * peb;
  }
  // Straw pressed into the mud: short light strokes.
  for (let k = 0; k < 500; k++) {
    const x0 = rnd() * TILE;
    const y0 = rnd() * TILE;
    const a = rnd() * Math.PI;
    for (let s = 0; s < 10; s++) {
      const i = wrap(Math.round(y0 + Math.sin(a) * s)) * TILE + wrap(Math.round(x0 + Math.cos(a) * s));
      albedo[i] *= 1.18;
      height[i] += 0.06;
    }
  }
  return { albedo, height, rough, depth: 0.012, aoRadius: 6, aoStrength: 2 };
}

function wood(seed: number): Tile {
  // Beams and boards, the grain along u.
  const rnd = rng(seed);
  const knots = fbm(rnd, 8, 3);
  const fine = fbm(rnd, 128, 2);
  const height = new Float32Array(N);
  const albedo = new Float32Array(N);
  const rough = new Float32Array(N);
  const board = TILE / 6;
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const i = y * TILE + x;
      const b = Math.floor(y / board);
      const v = (y % board) / board;
      const joint = 1 - sstep(0, 0.03, v) * sstep(0, 0.03, 1 - v);
      const grain = Math.sin((y + knots[i] * 40 + b * 13) * 0.9) * 0.5 + 0.5;
      height[i] = 0.6 - 0.5 * joint + 0.06 * grain + 0.03 * (fine[i] - 0.5);
      albedo[i] = (0.46 + 0.1 * grain + 0.06 * ((b * 0.37) % 1)) * (1 - 0.4 * joint);
      rough[i] = 0.8 + 0.08 * grain + 0.1 * joint;
    }
  return { albedo, height, rough, depth: 0.004, aoRadius: 3, aoStrength: 2 };
}

const MAKERS: Record<MasonryKind, () => Tile> = {
  fieldstone: () => fieldstoneLike(101, false),
  ashlar: () => ashlar(111),
  plaster: () => plaster(202),
  mudbrick: () => brick(303, false),
  firedbrick: () => brick(313, true),
  earth: () => earth(404),
  basalt: () => fieldstoneLike(505, true),
  wood: () => wood(606),
};

/** Builds the two atlas pictures (RGBA, 8 bits, COLS·TILE × ROWS·TILE). */
export function buildMasonryAtlas() {
  const W = TILE * COLS;
  const a = new Uint8Array(W * TILE * ROWS * 4);
  const b = new Uint8Array(W * TILE * ROWS * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  MASONRY.forEach((kind, t) => {
    const tile = MAKERS[kind]();
    const { height } = tile;
    // Normals from the height: slope in metres per metre. A height of 1 is
    // `depth` metres; a pixel is 2 m / TILE.
    const s = tile.depth / (2 / TILE) / 2;
    // Occlusion: how far a point lies below the average round it.
    const avg = blur(height, tile.aoRadius);
    const ox = (t % COLS) * TILE;
    const oy = Math.floor(t / COLS) * TILE;
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const i = y * TILE + x;
        const nx = -(height[y * TILE + wrap(x + 1)] - height[y * TILE + wrap(x - 1)]) * s;
        const ny = -(height[wrap(y + 1) * TILE + x] - height[wrap(y - 1) * TILE + x]) * s;
        const l = Math.hypot(nx, ny, 1);
        const ao = Math.max(0.35, Math.min(1, 1 - (avg[i] - height[i]) * tile.aoStrength));
        const o = ((oy + y) * W + ox + x) * 4;
        a[o] = byte(tile.albedo[i]);
        a[o + 1] = byte(tile.rough[i]);
        a[o + 2] = byte(ao);
        a[o + 3] = 255;
        b[o] = byte(nx / l / 2 + 0.5);
        b[o + 1] = byte(ny / l / 2 + 0.5);
        b[o + 2] = byte(height[i]);
        b[o + 3] = 255;
      }
  });
  return { width: W, height: TILE * ROWS, a, b };
}
