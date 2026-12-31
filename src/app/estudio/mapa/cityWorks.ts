// Great works of cities without a researched plan (their places and measures
// in sites.json), made in code in metres, each in its own frame as those of
// monuments.ts, which draws them. What the publications give, and what is ours:
//
// - Ur's ziggurat (Perspicacia «Ur»: some 61 m long, 46 wide and 21 high; the
//   temple of the moon god Nannar): the sizes. Ours, after its ruins: three
//   stages, the three stairs that meet before the first, the walled court.
// - Cesarea's harbour (Ayuda «Cesarea»: a breakwater some 60 m wide out into
//   the sea, its mouth to the north, 165 m across): how wide it is and its
//   mouth. Ours: how far out it goes, the stores and the towers on it.
// - Roma's Circo Máximo (Perspicacia «Roma»: over 150,000 people; the valleys
//   between the hills had forums and circuses) and a forum with its temple:
//   that they were there. Ours: their sizes (the circus', some 600 by 120 m,
//   are archaeology's) and their shape.
import type { Builder } from "./buildings";

const STONE = "#cfc3a8";
const PALE = "#ddd3bd";
const MARBLE = "#e6e0d2";
const PAVING = "#c9bfa9";
const SAND = "#cdb489";
const TILE = "#99573e";
const DARK = "#2e241a";
// Warm and saturated, so that masonry.ts lays them as courses of brick.
const FIRED = "#a5663f";
// (Warm enough to stay as they are where a land's stone is turned to brick: monuments.ts toBrick.)
export const WAY = "#cbb485";
/** Brick underfoot, trodden and dusty: the walls' red over 400 m of floor shouted. */
const TRODDEN = "#a3835c";
const PLASTER = "#d2b27c";
const MUD = "#b8956a";
/** The ziggurat's stairs: brick, worn paler. */
const TREAD = "#c08a5c";

/** Between x0 and x1 (any order), and so on. */
const block = (b: Builder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: string, jitter = 0.03) =>
  b.box(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), hex, jitter);

/** Ur's ziggurat at the back of its walled court, its stairs to the front (+z). */
function zigguratCourt(b: Builder, W: number, D: number, H: number) {
  const [X, Z] = [W / 2, D / 2];
  block(b, -X, 0, -Z, X, 0.65, Z, "#b39a74", 0.02); // (Its foot is half a metre down: townBuild.ts.)
  // The court's wall, with a gate in the front.
  for (const [x0, z0, x1, z1] of [[-X, -Z, X, -Z + 2.4], [-X, -Z, -X + 2.4, Z], [X - 2.4, -Z, X, Z], [-X, Z - 2.4, -5, Z], [5, Z - 2.4, X, Z]]) block(b, x0, 0, z0, x1, 5, z1, MUD);
  for (const s of [-1, 1]) block(b, s * 5, 0, Z - 5, s * 11, 7.5, Z + 1, MUD);
  // The tower: 61 by 46 m at its foot, each stage's faces with shallow buttresses.
  const [w, d] = [61, 46];
  const back = -Z + 6 + d / 2;
  const stage = (sw: number, sd: number, y0: number, y1: number, hex: string) => {
    // Its walls lean in a little: three courses, each set back from the one below.
    for (let i = 0; i < 3; i++) {
      const k = i * 0.45;
      const [a, c] = [y0 + ((y1 - y0) * i) / 3, y0 + ((y1 - y0) * (i + 1)) / 3];
      block(b, -sw / 2 + k, a, back - sd / 2 + k, sw / 2 - k, c, back + sd / 2 - k, hex, 0.02);
      for (const s of [-1, 1]) {
        for (let x = -sw / 2 + 3; x < sw / 2 - 3; x += 5.5) block(b, x, a, back + s * (sd / 2 - k), x + 2.4, c, back + s * (sd / 2 - k + 0.5), hex, 0.03);
        for (let z = -sd / 2 + 3; z < sd / 2 - 3; z += 5.5) block(b, s * (sw / 2 - k), a, back + z, s * (sw / 2 - k + 0.5), c, back + z + 2.4, hex, 0.03);
      }
    }
  };
  const [first, second] = [H * 0.52, H * 0.76];
  stage(w, d, 0, first, FIRED);
  stage(w * 0.62, d * 0.58, first, second, FIRED);
  stage(w * 0.36, d * 0.36, second, H * 0.99, MUD);
  // The door of the house on its top.
  block(b, -1.3, second, back + d * 0.18, 1.3, second + 3, back + d * 0.18 + 0.6, DARK, 0);
  // Three stairs up to the first stage: one straight out, two along its face; and one on to the second.
  const front = back + d / 2;
  const steps = 24;
  for (let i = 0; i < steps; i++) {
    const y = (first * (steps - i)) / steps;
    const out = (i * 24) / steps;
    block(b, -4, 0, front + out, 4, y, front + out + 24 / steps + 0.05, TREAD, 0.04);
    for (const s of [-1, 1]) block(b, s * (4 + (i * 25) / steps), 0, front, s * (4 + ((i + 1) * 25) / steps), y, front + 4.5, TREAD, 0.04);
  }
  for (const s of [-1, 1]) block(b, s * 4, 0, front, s * 9, first + 2.4, front + 6, FIRED);
  const second0 = back + (d * 0.58) / 2;
  for (let i = 0; i < 10; i++) block(b, -2.6, first, second0 + i * 0.75, 2.6, first + ((second - first) * (10 - i)) / 10, second0 + (i + 1) * 0.75, TREAD, 0.04);
}

/** A stretch of breakwater along z, its way `H` over the sea: the open sea on its +x side, the harbour on the other. */
function mole(b: Builder, W: number, D: number, H: number) {
  const [X, Z] = [W / 2, D / 2];
  // Great blocks along both edges, the way between them.
  for (let z = -Z; z < Z - 0.5; z += 15) {
    const e = Math.min(Z, z + 15);
    block(b, X - 6, 0, z, X, H + 0.25 + b.rnd() * 0.25, e, STONE, 0.1);
    block(b, -X, 0, z, -X + 5, H - 0.15 + b.rnd() * 0.15, e, STONE, 0.08);
  }
  block(b, -X + 5, 0, -Z, X - 6, H, Z, PAVING, 0.02);
  // The sea wall, and against it the stores, their doors to the harbour.
  block(b, X - 9, H, -Z, X - 6.4, H + 6.5, Z, STONE, 0.04);
  const n = Math.max(1, Math.floor((D - 14) / 7));
  const z0 = -(n * 7) / 2;
  block(b, X - 19, H, z0, X - 9, H + 4.4, -z0, PALE, 0.02);
  block(b, X - 19.6, H + 4.4, z0 - 0.4, X - 9, H + 4.9, -z0 + 0.4, "#b8a682", 0.02);
  for (let i = 0; i < n; i++) {
    const z = z0 + i * 7 + 3.5;
    block(b, X - 19.12, H, z - 1.7, X - 18.9, H + 2.9, z + 1.7, DARK, 0);
    block(b, X - 19.35, H, z - 3.7, X - 18.9, H + 4.4, z - 3.1, STONE, 0.04);
  }
  // Mooring stones at the water's edge.
  for (let z = -Z + 6; z < Z - 3; z += 12) b.round(-X + 2, z, 0.45, H, H + 1, STONE, 7);
}

/** A tower at the harbour's mouth. */
function harbourTower(b: Builder, W: number, D: number, H: number) {
  const [X, Z] = [W / 2, D / 2];
  block(b, -X, 0, -Z, X, 3, Z, STONE, 0.04);
  block(b, -X * 0.72, 3, -Z * 0.72, X * 0.72, H * 0.72, Z * 0.72, PALE, 0.02);
  block(b, -X * 0.8, H * 0.72, -Z * 0.8, X * 0.8, H * 0.72 + 0.7, Z * 0.8, STONE, 0.02);
  block(b, -X * 0.48, H * 0.72, -Z * 0.48, X * 0.48, H, Z * 0.48, PALE, 0.02);
  b.hip(-X * 0.56, -Z * 0.56, X * 0.56, Z * 0.56, H, 1.8, TILE);
  for (const s of [-1, 1])
    for (let y = 6; y < H * 0.66; y += 4.5) {
      block(b, -0.6, y, s * Z * 0.72, 0.6, y + 1.8, s * (Z * 0.72 + 0.06), DARK, 0);
      block(b, s * X * 0.72, y, -0.6, s * (X * 0.72 + 0.06), y + 1.8, 0.6, DARK, 0);
    }
}

/** A racecourse along z: its stalls at the back (-z), its round end at the front, seats on all the rest. */
function circus(b: Builder, W: number, D: number, H: number) {
  const [X, Z] = [W / 2, D / 2];
  const TIERS = 6;
  const deep = 30;
  const bend = Z - X; // where the round end begins
  const top = (i: number) => 2 + ((H - 2) * i) / (TIERS - 1);
  b.box(-X + 4, 0, -Z + 8, X - 4, 0.3, bend, SAND, 0.01);
  b.prism(Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * Math.PI) * (X - 4), bend + Math.sin((i / 12) * Math.PI) * (X - 4)]).flat(), 0, 0.3, SAND, [-X * 0.6, bend, X * 0.6, bend + X * 0.6], 0.01);
  // The seats, rising outward in broad bands.
  const at = (i: number) => X - deep + (deep * i) / TIERS;
  for (let i = 0; i < TIERS; i++) {
    const [r0, r1] = [at(i), at(i + 1)];
    for (const s of [-1, 1]) block(b, s * r0, 0, -Z + 14, s * r1, top(i), bend, i % 2 ? PALE : MARBLE, 0.03);
    const N = 18;
    for (let k = 0; k < N; k++) {
      const [a0, a1] = [(k / N) * Math.PI, ((k + 1) / N) * Math.PI];
      const p = (r: number, a: number): [number, number] => [Math.cos(a) * r, bend + Math.sin(a) * r];
      const quad = [...p(r0, a0), ...p(r1, a0), ...p(r1, a1), ...p(r0, a1)];
      const [mx, mz] = p((r0 + r1) / 2, (a0 + a1) / 2);
      b.prism(quad, 0, top(i), i % 2 ? PALE : MARBLE, [mx - 1.5, mz - 1.5, mx + 1.5, mz + 1.5], 0.03);
    }
  }
  // Two storeys of arches round the outside: dark openings between piers.
  for (const y of [0.6, H * 0.52])
    for (const s of [-1, 1])
      for (let z = -Z + 18; z < bend - 2; z += 8) block(b, s * X, y, z, s * (X + 0.08), y + H * 0.34, z + 4.4, DARK, 0);
  for (const s of [-1, 1]) for (let z = -Z + 15.4; z < bend; z += 8) block(b, s * X, 0, z, s * (X + 0.7), H, z + 1.5, STONE, 0.04);
  // The stalls the chariots started from, twelve under one front, a tower at each end.
  block(b, -X + 6, 0, -Z, X - 6, 7, -Z + 8, PALE, 0.02);
  for (let i = 0; i < 12; i++) {
    const x = -X + 14 + ((2 * X - 28) * (i + 0.5)) / 12;
    block(b, x - 2, 0.3, -Z + 8, x + 2, 4.6, -Z + 8.1, DARK, 0);
  }
  for (const s of [-1, 1]) block(b, s * (X - 12), 0, -Z - 1, s * X, 12, -Z + 14, STONE, 0.03);
  // The long low wall down the middle that they raced round, with its obelisk and turning posts.
  const [m0, m1] = [-Z * 0.52, bend - 12];
  block(b, -3.5, 0.3, m0, 3.5, 1.8, m1, MARBLE, 0.02);
  const mid = (m0 + m1) / 2;
  block(b, -2, 1.8, mid - 2, 2, 4, mid + 2, STONE, 0.02);
  block(b, -1.1, 4, mid - 1.1, 1.1, 22, mid + 1.1, "#b98d78", 0.02);
  for (const z of [m0 - 3, m1 + 3]) for (const x of [-1.6, 0, 1.6]) b.round(x, z, 0.75, 0.3, 5.5, "#c9a64a", 8);
  for (const k of [0.25, 0.75]) {
    const z = m0 + (m1 - m0) * k;
    for (const s of [-1, 1]) for (const e of [-1, 1]) b.round(s * 1.8, z + e * 3, 0.35, 1.8, 6, MARBLE, 7);
    block(b, -2.6, 6, z - 4, 2.6, 6.6, z + 4, MARBLE, 0.02);
  }
}

/** A forum along z: a paved square, a colonnade down each side, a temple on its high base at the back. */
function forum(b: Builder, W: number, D: number, H: number) {
  const [X, Z] = [W / 2, D / 2];
  block(b, -X, 0, -Z, X, 0.35, Z, PAVING, 0.02);
  for (const s of [-1, 1]) {
    block(b, s * X, 0, -Z, s * (X - 1), 7.4, Z, PALE, 0.02);
    for (let z = -Z + 3; z <= Z - 2; z += 4.6) b.round(s * (X - 9), z, 0.5, 0.35, 6.6, MARBLE, 8);
    block(b, s * X, 6.6, -Z, s * (X - 9.8), 7.4, Z, MARBLE, 0.02);
    // Its tiles, down toward the square.
    const [a, c] = [s * (X + 0.2), s * (X - 10.4)];
    const [y0, y1] = [9.8, 7.4];
    if (s > 0) b.face([a, y0, -Z], [c, y1, -Z], [c, y1, Z], [a, y0, Z], TILE);
    else b.face([a, y0, Z], [c, y1, Z], [c, y1, -Z], [a, y0, -Z], TILE);
    block(b, s * X, 7.4, -Z, s * (X - 0.8), 9.7, Z, PALE, 0.02);
  }
  // The temple, its porch to the square.
  const w = Math.min(28, W * 0.42);
  const [z0, z1] = [-Z + 2, -Z + 42];
  block(b, -w / 2, 0, z0, w / 2, 4, z1, STONE, 0.03);
  for (let i = 0; i < 12; i++) block(b, -w / 2 + 2, 0, z1 + i * 0.6, w / 2 - 2, 4 * (1 - (i + 1) / 13), z1 + (i + 1) * 0.6, MARBLE, 0.03);
  const eaves = H * 0.72;
  block(b, -w / 2 + 2.4, 4, z0 + 1, w / 2 - 2.4, eaves, z1 - 13, PALE, 0.02);
  block(b, -2, 4, z1 - 13, 2, 4 + (eaves - 4) * 0.72, z1 - 12.9, DARK, 0);
  for (let i = 0; i < 6; i++) {
    const x = -w / 2 + 1.6 + ((w - 3.2) * i) / 5;
    for (const z of [z1 - 1.6, z1 - 7.2]) b.round(x, z, 0.85, 4, eaves, MARBLE, 10);
  }
  for (let z = z1 - 12.8; z > z0; z -= 5.2) for (const s of [-1, 1]) b.round(s * (w / 2 - 1.6), z, 0.85, 4, eaves, MARBLE, 10);
  block(b, -w / 2, eaves, z0, w / 2, eaves + 1.6, z1, MARBLE, 0.02);
  gableAlong(b, w / 2 + 0.6, z0 - 0.5, z1 + 0.5, eaves + 1.6, H - eaves - 1.6);
  // Honorary columns and statues' bases along the square.
  for (const s of [-1, 1])
    for (let z = z1 + 16; z < Z - 8; z += 14) {
      block(b, s * (X - 15) - 1.2, 0.35, z - 1.2, s * (X - 15) + 1.2, 2.2, z + 1.2, MARBLE, 0.03);
      b.round(s * (X - 15), z, 0.55, 2.2, 8.5, MARBLE, 8);
      block(b, s * (X - 15) - 0.8, 8.5, z - 0.8, s * (X - 15) + 0.8, 9.2, z + 0.8, MARBLE, 0.02);
    }
}
/** A gable roof whose ridge runs along z, `x` its half width. */
function gableAlong(b: Builder, x: number, z0: number, z1: number, y: number, h: number) {
  b.face([-x, y, z0], [-x, y, z1], [0, y + h, z1], [0, y + h, z0], TILE);
  b.face([x, y, z1], [x, y, z0], [0, y + h, z0], [0, y + h, z1], TILE);
  b.face([-x, y, z1], [x, y, z1], [0, y + h, z1], [0, y + h, z1], PALE);
  b.face([x, y, z0], [-x, y, z0], [0, y + h, z0], [0, y + h, z0], PALE);
}

/**
 * The floor of Etemenanki's precinct comes in slices from north to south, each
 * at the ground's height: which part of it lies in the slice `t` metres from
 * the middle, said by the slice's height.
 */
export const precinctPart = (t: number) => (Math.abs(t) < 6.5 ? 0.18 : Math.abs(t) < 66 ? 0.17 : 0.15);
/** A brick floor, with pale paved ways from the four gates to a paved court round the tower (their course and colour are ours). */
export function precinctFloor(b: Builder, W: number, D: number, H: number) {
  const X = W / 2;
  b.box(-X, -0.6, -D / 2, X, 0.15, D / 2, TRODDEN, 0.05);
  const half = H > 0.175 ? X - 5 : H > 0.16 ? 66 : 6.5;
  b.box(-half, 0, -D / 2, half, 0.2, D / 2, WAY, 0.05);
}
/**
 * The buildings along the inside of its walls, where the pilgrims lodged and
 * the priests had their houses (Perspicacia «Babilonia» and the card's
 * sources): how many, their size, courts and doors are ours.
 */
export function precinctRooms(b: Builder, W: number, D: number) {
  const DEEP = 17;
  const wing = (x0: number, z0: number, x1: number, z1: number, h: number) => {
    block(b, x0, -3, z0, x1, h, z1, PLASTER, 0.06);
    // The parapet round its roof.
    for (const [a, c, d, e] of [[x0, z0, x1, z0 + 0.5], [x0, z1 - 0.5, x1, z1], [x0, z0, x0 + 0.5, z1], [x1 - 0.5, z0, x1, z1]]) block(b, a, h, c, d, h + 0.8, e, PLASTER, 0.06);
  };
  for (const [side, across, along] of [[0, D / 2, W / 2], [1, W / 2, D / 2], [2, D / 2, W / 2], [3, W / 2, D / 2]]) {
    // `out` metres from the middle towards this side, `u` along it.
    const put = (u0: number, out0: number, u1: number, out1: number, h: number) => {
      const [s, turned] = [side < 2 ? 1 : -1, side % 2];
      const [a, c] = [s * out0, s * out1];
      const [lo, hi] = [Math.min(a, c), Math.max(a, c)];
      if (turned) wing(lo, u0, hi, u1, h);
      else wing(u0, lo, u1, hi, h);
    };
    const door = (u: number, out: number) => {
      const s = side < 2 ? 1 : -1;
      const [lo, hi] = [Math.min(s * out, s * (out - 0.15)), Math.max(s * out, s * (out - 0.15))];
      if (side % 2) block(b, lo, 0.1, u - 0.7, hi, 2.4, u + 0.7, DARK, 0);
      else block(b, u - 0.7, 0.1, lo, u + 0.7, 2.4, hi, DARK, 0);
    };
    const back = across - 5;
    for (const k of [-1, 1])
      for (let i = 0; i < 4; i++) {
        // Houses of rooms round a court, a passage between one and the next; clear of the gate and the corners.
        const first = 20 + i * ((along - 47) / 4);
        const last = first + (along - 47) / 4 - 4;
        const [u0, u1] = k > 0 ? [first, last] : [-last, -first];
        const h = 4 + ((i * 7 + side * 3 + (k > 0 ? 1 : 0)) % 4) * 0.5;
        put(u0, back - 5.5, u1, back, h + 0.6);
        put(u0, back - DEEP, u1, back - DEEP + 4.5, h);
        put(u0, back - DEEP + 4.5, u0 + 4.5, back - 5.5, h);
        put(u1 - 4.5, back - DEEP + 4.5, u1, back - 5.5, h);
        door((u0 + u1) / 2, back - DEEP);
        door((u0 + u1) / 2, back - 5.5);
      }
  }
}

const WORKS: [RegExp, (b: Builder, W: number, D: number, H: number) => void][] = [
  [/^zigurat-ur$/, zigguratCourt],
  [/^(puerto|muelle)-cesarea/, mole],
  [/^faro-cesarea/, harbourTower],
  [/^circo-/, circus],
  [/^foro-/, forum],
];
/** What draws a building, if it is one of these. */
export const cityWork = (id: string) => WORKS.find(([of]) => of.test(id))?.[1];
/** Those that stand in the sea: measured from its surface, not from the ground under it. */
export const inSea = (id: string) => /^(puerto|muelle|faro)-cesarea/.test(id);
