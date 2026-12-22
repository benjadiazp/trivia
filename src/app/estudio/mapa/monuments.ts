// The great buildings of the researched towns (Jerusalén's palaces, courts,
// porticoes, fortresses...), built in code from what the Bible and the
// publications say of each, at the size the JW maps give (towns.json):
//
// - Courts (1 Reyes 6:36; 7:12): a wall of three courses of hewn stone and a
//   course of cedar beams, a paved floor, gates.
// - The House of the Forest of Lebanon (1 Reyes 7:2-5): a hall on rows of
//   cedar pillars, cedar beams over them, windows in three rows.
// - The Porch of the Throne and the Porch of Pillars (1 Reyes 7:6, 7).
// - Palaces: rooms round an inner court with a colonnade, a flat roof with a
//   parapet, rows of windows.
// - Fortresses (the stronghold of Zion, the Antonia): walls with towers and
//   battlements round a court.
// - Herodes' temple mount: huge retaining walls of dressed stone with
//   pilasters, a paved esplanade, porticoes along its edges, the Royal
//   Portico (a basilica of four rows of columns) along the south.
// - The soreg, a low stone balustrade; stairways; a temple's own shape.
//
// Each is made in metres in its own frame (width along x, depth along z,
// feet on the ground); a building on a slope stands on a stone base up to
// the level of its highest corner.
import * as THREE from "three";
import townData from "@/data/towns.json";
import { Builder } from "./buildings";
import { vertexOcclusionSteps } from "./vertexAO";

// What the great buildings of a land were built of (cityProfiles.ts gives the
// houses the same): Mesopotamia's of fired brick laid in bitumen
// (Perspicacia «Babilonia»; «Ladrillo»), Egypt's of brick too, mud brick for
// the most part, with stone kept for temples. Read from each town's era
// style in towns.json, so a building is brick wherever its town is drawn so.
type TownLook = { eras: { look?: { style?: string }; buildings?: { id: string; model?: string }[] }[] };
const BUILT_OF = new Map<string, "fired" | "mud">();
for (const town of ((townData as { towns?: TownLook[] }).towns ?? (townData as unknown as TownLook[])))
  for (const era of town.eras) {
    const style = era.look?.style;
    if (style !== "mesopotamia" && style !== "egypt") continue;
    for (const b of era.buildings ?? []) if (!b.model) BUILT_OF.set(b.id, style === "mesopotamia" ? "fired" : "mud");
  }
// Brick as masonry.ts reads it (warm and saturated: red fired, tan mud).
const BRICK = { fired: new THREE.Color("#a5663f"), mud: new THREE.Color("#b8956a") };

/** Stone colours (light, unsaturated) turned to the land's brick, keeping their light and dark. */
function toBrick(col: number[], kind: "fired" | "mud") {
  const c = new THREE.Color();
  const hsl = { h: 0, s: 0, l: 0 };
  const stoneL = new THREE.Color(STONE).getHSL({ h: 0, s: 0, l: 0 }).l;
  for (let i = 0; i < col.length; i += 3) {
    c.setRGB(col[i], col[i + 1], col[i + 2]).getHSL(hsl);
    // Stone, ashlar and paving are pale greys and creams; wood, gold, openings stay.
    if (hsl.s > 0.35 || hsl.l < 0.45) continue;
    c.copy(BRICK[kind]).multiplyScalar(Math.min(1.25, hsl.l / stoneL));
    col[i] = c.r;
    col[i + 1] = c.g;
    col[i + 2] = c.b;
  }
}

const STONE = "#cfc3a8";
const ASHLAR = "#cdc2a8";
const PAVING = "#c9bfa9";
const CEDAR = "#7a5a3a";
const ROOF = "#b8a682";
const DARK = "#2e241a";
const GOLD = "#c9a64a";

/** Columns in a row along x at z, from x0 to x1, every `step` metres. */
function columns(b: Builder, x0: number, x1: number, z: number, step: number, h: number, r: number, hex: string, y = 0) {
  for (let x = x0; x <= x1 + 1e-6; x += step) b.round(x, z, r, y, y + h, hex, 8);
}

/** A wall round [x0,x1]×[z0,z1], `t` thick, `h` high, with a gate gap in the front (+z) side. */
function enclosure(b: Builder, x0: number, z0: number, x1: number, z1: number, h: number, t: number, hex: string, gate = 6, y = 0, beams = false) {
  const g0 = (x0 + x1) / 2 - gate / 2;
  const g1 = (x0 + x1) / 2 + gate / 2;
  b.box(x0, y, z0, x1, y + h, z0 + t, hex);
  b.box(x0, y, z0, x0 + t, y + h, z1, hex);
  b.box(x1 - t, y, z0, x1, y + h, z1, hex);
  b.box(x0, y, z1 - t, g0, y + h, z1, hex);
  b.box(g1, y, z1 - t, x1, y + h, z1, hex);
  // Three courses of hewn stone, and a course of cedar beams on top.
  if (beams) {
    b.box(x0, y + h, z0, x1, y + h + 0.35, z0 + t, CEDAR);
    b.box(x0, y + h, z1 - t, g0, y + h + 0.35, z1, CEDAR);
    b.box(g1, y + h, z1 - t, x1, y + h + 0.35, z1, CEDAR);
    b.box(x0, y + h, z0, x0 + t, y + h + 0.35, z1, CEDAR);
    b.box(x1 - t, y + h, z0, x1, y + h + 0.35, z1, CEDAR);
  }
}

/** Battlements along the top of a wall from (x0,z) to (x1,z). */
function crenels(b: Builder, x0: number, x1: number, z0: number, z1: number, y: number, hex: string) {
  const alongX = x1 - x0 >= z1 - z0;
  const len = alongX ? x1 - x0 : z1 - z0;
  for (let s = 0.3; s < len - 0.5; s += 1.6) {
    if (alongX) b.box(x0 + s, y, z0, x0 + s + 0.8, y + 0.9, z1, hex);
    else b.box(x0, y, z0 + s, x1, y + 0.9, z0 + s + 0.8, hex);
  }
}

/** A tower with battlements at x,z. */
function tower(b: Builder, x: number, z: number, s: number, h: number, hex: string) {
  b.box(x - s / 2, 0, z - s / 2, x + s / 2, h, z + s / 2, hex);
  b.box(x - s / 2 - 0.3, h, z - s / 2 - 0.3, x + s / 2 + 0.3, h + 0.4, z + s / 2 + 0.3, hex);
  crenels(b, x - s / 2 - 0.3, x + s / 2 + 0.3, z - s / 2 - 0.3, z - s / 2 + 0.3, h + 0.4, hex);
  crenels(b, x - s / 2 - 0.3, x + s / 2 + 0.3, z + s / 2 - 0.3, z + s / 2 + 0.3, h + 0.4, hex);
  for (let y = 3; y < h - 2; y += 4) b.box(x - 0.3, y, z + s / 2 - 0.02, x + 0.3, y + 1.2, z + s / 2 + 0.05, DARK, 0);
}

/** Rows of windows along a wall face at z, between x0 and x1. */
function windows(b: Builder, x0: number, x1: number, z: number, h: number, rows: number) {
  for (let r = 0; r < rows; r++) {
    const y = 2 + (r * (h - 3)) / Math.max(1, rows);
    for (let x = x0 + 2; x < x1 - 1.5; x += 3.2) b.box(x, y, z - 0.02, x + 0.9, y + 1.4, z + 0.06, DARK, 0);
  }
}

function court(b: Builder, W: number, D: number, h: number, paved: string) {
  b.box(-W / 2, 0, -D / 2, W / 2, 0.25, D / 2, paved, 0.03);
  enclosure(b, -W / 2, -D / 2, W / 2, D / 2, Math.max(2.4, h), 1.4, ASHLAR, Math.min(10, W / 6), 0, true);
}

function hallOfPillars(b: Builder, W: number, D: number, H: number, rows: number) {
  // Walls round three sides, open on rows of cedar pillars in front.
  b.box(-W / 2, 0, -D / 2, W / 2, H, -D / 2 + 1.2, ASHLAR);
  b.box(-W / 2, 0, -D / 2, -W / 2 + 1.2, H, D / 2, ASHLAR);
  b.box(W / 2 - 1.2, 0, -D / 2, W / 2, H, D / 2, ASHLAR);
  for (let r = 0; r < rows; r++) columns(b, -W / 2 + 3, W / 2 - 3, -D / 2 + 3 + (r * (D - 5)) / Math.max(1, rows - 1), (W - 6) / 14, H, 0.45, CEDAR);
  // The cedar beams and the roof over them, its edge plastered.
  b.box(-W / 2, H, -D / 2, W / 2, H + 0.6, D / 2, CEDAR);
  b.box(-W / 2 - 0.2, H + 0.6, -D / 2 - 0.2, W / 2 + 0.2, H + 1.2, D / 2 + 0.2, ROOF);
  windows(b, -W / 2, W / 2, -D / 2, H, 3);
}

function palace(b: Builder, W: number, D: number, H: number, towers = 0) {
  const t = Math.min(10, Math.min(W, D) * 0.28);
  // Wings round an inner court with a colonnade.
  for (const [x0, z0, x1, z1] of [
    [-W / 2, -D / 2, W / 2, -D / 2 + t],
    [-W / 2, D / 2 - t, W / 2, D / 2],
    [-W / 2, -D / 2 + t, -W / 2 + t, D / 2 - t],
    [W / 2 - t, -D / 2 + t, W / 2, D / 2 - t],
  ]) {
    b.box(x0, 0, z0, x1, H, z1, ASHLAR);
    b.box(x0 - 0.15, H, z0 - 0.15, x1 + 0.15, H + 0.4, z1 + 0.15, ROOF);
    crenels(b, x0, x1, z0, Math.min(z1, z0 + 0.4), H + 0.4, ASHLAR);
  }
  const ix = W / 2 - t;
  const iz = D / 2 - t;
  b.box(-ix, 0, -iz, ix, 0.15, iz, PAVING, 0.03);
  if (ix > 4 && iz > 4) {
    columns(b, -ix + 1.5, ix - 1.5, -iz + 1.5, Math.max(3, (2 * ix - 3) / 8), H * 0.6, 0.3, "#efe9dc");
    columns(b, -ix + 1.5, ix - 1.5, iz - 1.5, Math.max(3, (2 * ix - 3) / 8), H * 0.6, 0.3, "#efe9dc");
  }
  windows(b, -W / 2, W / 2, D / 2, H, H > 11 ? 3 : 2);
  b.box(-1.6, 0, D / 2 - 0.02, 1.6, 4, D / 2 + 0.1, DARK, 0);
  // Herodes' palace had three great towers at its north side.
  for (let i = 0; i < towers; i++) tower(b, -W / 2 + 10 + i * 14, -D / 2 - 6, 11, H + 14 - i * 3, ASHLAR);
}

function fortress(b: Builder, W: number, D: number, H: number, tall = false) {
  enclosure(b, -W / 2, -D / 2, W / 2, D / 2, H, 3, STONE, 5);
  crenels(b, -W / 2, W / 2, -D / 2, -D / 2 + 1, H, STONE);
  crenels(b, -W / 2, W / 2, D / 2 - 1, D / 2, H, STONE);
  crenels(b, -W / 2, -W / 2 + 1, -D / 2, D / 2, H, STONE);
  crenels(b, W / 2 - 1, W / 2, -D / 2, D / 2, H, STONE);
  const s = Math.min(14, Math.min(W, D) * 0.25);
  for (const [x, z] of [
    [-W / 2 + s / 2, -D / 2 + s / 2],
    [W / 2 - s / 2, -D / 2 + s / 2],
    [-W / 2 + s / 2, D / 2 - s / 2],
    [W / 2 - s / 2, D / 2 - s / 2],
  ])
    // The Antonia's south-east tower stood higher than the rest.
    tower(b, x, z, s, H + (tall && x > 0 && z > 0 ? 12 : 5), STONE);
  // Barracks along the inside of the walls.
  b.box(-W / 2 + 3, 0, -D / 2 + 3, W / 2 - 3, H * 0.6, -D / 2 + 9, "#c7bb9f");
  b.box(-W / 2 + 0.5, 0.01, -D / 2 + 0.5, W / 2 - 0.5, 0.1, D / 2 - 0.5, PAVING, 0.03);
}

/**
 * The temple mount's four walls in its own frame (metres; x along its width,
 * south to north, z along its depth, west to east): where each stands along
 * the other axis. On the research's four corners (plans/research/jerusalem.md,
 * the OSM outline of the platform) when given, else the box. The real mount
 * is no rectangle: its west wall runs ~3.5° off the east one, the north-west
 * corner some 22 m further west than the box and the east wall ~8 m further
 * east (drawn as the box until 2026-12-11).
 */
type MountWalls = { S: (z: number) => number; N: (z: number) => number; Wst: (x: number) => number; E: (x: number) => number; corners: { nw: number[]; ne: number[]; se: number[]; sw: number[] } };
function mountWalls(W: number, D: number, shape?: number[]): MountWalls {
  const pts: number[][] = [];
  if (shape) for (let i = 0; i < shape.length; i += 2) pts.push([shape[i], shape[i + 1]]);
  const pick = (north: boolean, east: boolean) => pts.find((p) => p[0] > 0 === north && p[1] > 0 === east);
  const nw = pick(true, false);
  const ne = pick(true, true);
  const se = pick(false, true);
  const sw = pick(false, false);
  if (!nw || !ne || !se || !sw) {
    const c = { nw: [W / 2, -D / 2], ne: [W / 2, D / 2], se: [-W / 2, D / 2], sw: [-W / 2, -D / 2] };
    return { S: () => -W / 2, N: () => W / 2, Wst: () => -D / 2, E: () => D / 2, corners: c };
  }
  // The west and east walls run along x: their z at an x. The south and north ones along z: their x at a z.
  const zOf = (a: number[], b: number[]) => (x: number) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  const xOf = (a: number[], b: number[]) => (z: number) => a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]);
  return { S: xOf(sw, se), N: xOf(nw, ne), Wst: zOf(sw, nw), E: zOf(se, ne), corners: { nw, ne, se, sw } };
}

function templeMount(b: Builder, W: number, D: number, H: number, shape?: number[], base = 0) {
  const wall = mountWalls(W, D, shape);
  const { nw, ne, se, sw } = wall.corners;
  // The retaining walls of great dressed stones, from below the ground (its
  // lowest corner is the block's; the outline reaches past the box, over
  // lower ground on the Cedrón side) up to the court.
  const outline = [nw, ne, se, sw].flat();
  const inner: [number, number, number, number] = [Math.max(sw[0], se[0]), Math.max(nw[1], sw[1]), Math.min(nw[0], ne[0]), Math.min(ne[1], se[1])];
  b.prism(outline, -base - 12, H, ASHLAR, inner);
  // Pilasters along the upper part of each wall, every 5 m.
  for (let x = sw[0] + 3; x < nw[0] - 2; x += 5) {
    const z = wall.Wst(x + 0.7);
    b.box(x, H - 9, z - 0.6, x + 1.4, H, z, STONE, 0.04);
  }
  for (let x = se[0] + 3; x < ne[0] - 2; x += 5) {
    const z = wall.E(x + 0.7);
    b.box(x, H - 9, z, x + 1.4, H, z + 0.6, STONE, 0.04);
  }
  for (let z = sw[1] + 3; z < se[1] - 2; z += 5) {
    const x = wall.S(z + 0.7);
    b.box(x - 0.6, H - 9, z, x, H, z + 1.4, STONE, 0.04);
  }
  for (let z = nw[1] + 3; z < ne[1] - 2; z += 5) {
    const x = wall.N(z + 0.7);
    b.box(x, H - 9, z, x + 0.6, H, z + 1.4, STONE, 0.04);
  }
  // Courses of stone, a darker line every few metres, on each face (a
  // little out from it, wound both ways: the faces slant).
  const out = 0.08;
  const faces: [number[], number[], number[]][] = [
    [sw, nw, [0, -out]],
    [ne, se, [0, out]],
    [se, sw, [-out, 0]],
    [nw, ne, [out, 0]],
  ];
  for (let y = 3; y < H - 9; y += 3.2)
    for (const [a, c, [ox, oz]] of faces) {
      const A0 = [a[0] + ox, y, a[1] + oz];
      const A1 = [a[0] + ox, y + 0.15, a[1] + oz];
      const C0 = [c[0] + ox, y, c[1] + oz];
      const C1 = [c[0] + ox, y + 0.15, c[1] + oz];
      b.face(A0, C0, C1, A1, "#b9ad92");
      b.face(A0, A1, C1, C0, "#b9ad92");
    }
  // The esplanade, paved.
  b.prism(outline, H, H + 0.2, PAVING, inner, 0.02);
  templeGates(b, H, wall);
}

/**
 * The gates of the temple mount in the first century (Perspicacia «Puerta»;
 * plans/research/jerusalem.md (f), whose positions are the archaeological
 * ones). The platform is laid long north-south (towns.json: w 485 along the
 * west wall, d 280, bearing 84°), so in its own frame −x is the south wall,
 * +x the north, −z the west, +z the east. Each gate is at the research's
 * place, projected into this frame and set on the nearest wall:
 * - south: the Huldah gates, the double (z −50) and the triple (z +7.5),
 *   at the top of the steps up from the Ofel;
 * - west: Robinson's Arch near the south-west corner (x −229), the
 *   stairway that came down to the Tiropeón street on arches; Barclay's gate
 *   (x −181) and Warren's (x +60) at the street; Wilson's Arch (x −89), the
 *   bridge over the Tiropeón to the upper city (perhaps the Coponio gate);
 * - north: Tadi (z +11; its place is invented in the research);
 * - east: the east gate (x +91), where the Golden Gate stands by tradition.
 * Shut doors are not shown: openings in dark wood under stone lintels.
 */
function templeGates(b: Builder, H: number, wall: MountWalls) {
  const LINTEL = "#e2d8c0";
  // An opening on a face: `along` its middle, `w` wide, from y0 to y1; `face` x or z, `out` +1 or −1.
  const opening = (axis: "x" | "z", at: number, out: number, along: number, w: number, y0: number, y1: number) => {
    const t0 = at + out * 0.02;
    const t1 = at + out * 0.6;
    const [a, c] = [Math.min(t0, t1), Math.max(t0, t1)];
    const [a2, c2] = [Math.min(at, at + out * 1.1), Math.max(at, at + out * 1.1)];
    if (axis === "x") {
      b.box(a, y0, along - w / 2, c, y1, along + w / 2, DARK, 0);
      // The lintel and the jambs, a lighter dressed stone.
      b.box(a2, y1, along - w / 2 - 1, c2, y1 + 1.4, along + w / 2 + 1, LINTEL, 0.02);
      b.box(a2, y0, along - w / 2 - 1, c2, y1, along - w / 2, LINTEL, 0.02);
      b.box(a2, y0, along + w / 2, c2, y1, along + w / 2 + 1, LINTEL, 0.02);
    } else {
      b.box(along - w / 2, y0, a, along + w / 2, y1, c, DARK, 0);
      b.box(along - w / 2 - 1, y1, a2, along + w / 2 + 1, y1 + 1.4, c2, LINTEL, 0.02);
      b.box(along - w / 2 - 1, y0, a2, along - w / 2, y1, c2, LINTEL, 0.02);
      b.box(along + w / 2, y0, a2, along + w / 2 + 1, y1, c2, LINTEL, 0.02);
    }
  };
  // The ground outside each gate, in this frame (metres; 0 is the highest
  // corner, where the platform's own base ends): measured on the map's
  // terrain at the near relief (Jerusalén 30 E.C., 12 m out from each wall).
  // The real drops are about two thirds of these (the relief is drawn 1.5×
  // near the camera), so the platform stands as tall over the valleys as
  // the drawn ground makes it.
  const G = { doble: -38, triple: -45, robinson: -41, barclay: -33, wilson: -16, warren: -12, tadi: -13 };
  const BURIED = 8;
  // South: the Huldah gates, double and triple (each opening its own arch),
  // at the top of the steps up from the Ofel.
  for (const [mid, n, w, g] of [
    [-50, 2, 5.5, G.doble],
    [7.5, 3, 4.8, G.triple],
  ] as const) {
    const sill = g + 3;
    for (let k = 0; k < n; k++) {
      const along = mid + (k - (n - 1) / 2) * (w + 1.6);
      opening("x", wall.S(along), -1, along, w, sill, sill + 7);
    }
    const half = (n * (w + 1.6)) / 2 + 3;
    const S = wall.S(mid);
    for (let i = 0; i < 6; i++) b.box(S - 18 + i * 3, g - BURIED, mid - half, S, g + ((i + 1) * 3) / 6, mid + half, "#c9bea6", 0.03);
  }
  // West, at the street of the Tiropeón: Barclay's and Warren's gates.
  opening("z", wall.Wst(-181), -1, -181, 5.5, G.barclay + 0.3, G.barclay + 9);
  opening("z", wall.Wst(60), -1, 60, 5, G.warren + 0.3, G.warren + 8);
  // Robinson's Arch: from a gate high in the wall (at the Royal Portico's
  // level), a span out to a pier, and a stairway down from it southward to
  // the street on its smaller arches.
  const ry = H - 9;
  const rg = G.robinson;
  const Wst = wall.Wst(-229);
  opening("z", Wst, -1, -229, 6, ry, ry + 6);
  b.box(-236, ry - 2, Wst - 15, -222, ry, Wst, ASHLAR, 0.02);
  b.box(-236, rg - BURIED, Wst - 22, -222, ry, Wst - 15, ASHLAR, 0.03);
  const steps = 22;
  for (let i = 0; i < steps; i++) {
    const x1 = -236 - i * 3.6;
    const top = ry + (rg - ry) * ((i + 1) / (steps + 1));
    b.box(x1 - 3.6, rg - BURIED, Wst - 22, x1, top, Wst - 15, "#c9bea6", 0.03);
  }
  // Wilson's Arch: the gate at the court's level, the bridge out from it.
  opening("z", wall.Wst(-89), -1, -89, 7, H - 8, H - 2);
  wilsonBridge(b, wall.Wst(-89), H - 2, G.wilson - BURIED - 10);
  // North: Tadi, at the ground there. East: the east gate at the court's
  // level, a double opening.
  opening("x", wall.N(11), 1, 11, 4.5, G.tadi + 0.3, G.tadi + 7);
  for (const k of [-1, 1]) opening("z", wall.E(91 + k * 4.4), 1, 91 + k * 4.4, 5.2, H - 12, H - 3);
}

/**
 * The ground under Wilson's bridge, in the mount's frame (metres; 0 is its
 * highest corner), every 10 m west from the platform's west wall: measured
 * on the map's terrain at the near relief (Jerusalén 30 E.C.), as `G` above,
 * to 190 m; on from there at the slope it had. The drawn western hill is
 * lower than the court (the real upper city stood about level with it), so
 * the road reaches it only some 250 m out.
 */
const WILSON_GROUND = [-16, -16, -17, -17, -17, -17, -17, -17, -16, -14, -13, -12, -9, -7, -5, -2, 1, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26];

/**
 * Wilson's bridge (plans/research/jerusalem.md (f); Perspicacia «Puerta»,
 * «Jerusalén»): the causeway that carried the street (and the aqueduct) at
 * the court's level from the upper city across the Tiropeón to the
 * mount's west wall. Archaeology finds it a row of arches, the one against
 * the wall (the arch named after Wilson) about 13 m across and the bridge
 * some 15 m broad. Drawn as round arches on square piers until the western
 * hill rises to the road, where the causeway runs on into it; built as one
 * piece across, so seen from the west it reads as a road on arches, not a
 * tower. In the mount's frame: −z is west, the bridge spans x −96 to −82.
 */
const wilsonGround = (out: number) => {
  const i = Math.max(0, Math.min(WILSON_GROUND.length - 1.001, out / 10));
  const k = Math.floor(i);
  return WILSON_GROUND[k] + (WILSON_GROUND[k + 1] - WILSON_GROUND[k]) * (i - k);
};
const WILSON = { X0: -96, X1: -82, SPAN: 13, PIER: 4 };
/** How far west of the wall the bridge's spans reach (metres), for a court H high (as wilsonBridge lays them). */
const wilsonReach = (H: number) => {
  const crown = H - 2 - 1.4;
  let at = 0;
  for (let n = 0; n < 17; n++) {
    at += WILSON.SPAN + WILSON.PIER;
    if (wilsonGround(at) > crown - 2) break;
  }
  return at;
};
/**
 * Where Wilson's bridge stands, in the mount's frame (metres): across x0-x1,
 * from the west wall's z westward `length` (the road on into the hill
 * included). The town keeps houses out of it (townBuild.ts).
 */
export function wilsonFootprint(H: number, shape?: number[]) {
  const z1 = mountWalls(0, 0, shape).Wst(-89);
  return { x0: WILSON.X0, x1: WILSON.X1, z0: z1 - wilsonReach(H) - 8, z1 };
}

function wilsonBridge(b: Builder, wall: number, deck: number, deep: number) {
  const { X0, X1, SPAN, PIER } = WILSON;
  const crown = deck - 1.4;
  const r = SPAN / 2;
  const spring = crown - r;
  const groundAt = wilsonGround;
  // Spans west from the wall until the hill is up at the arches' crown.
  let at = 0;
  for (let n = 0; n < 17; n++) {
    const z0 = wall - at;
    const z1 = z0 - SPAN;
    // The arch: its soffit in slices, the spandrel above it to the road.
    const SLICES = 10;
    for (let k = 0; k < SLICES; k++) {
      const u = (k + 0.5) / SLICES;
      const off = (u - 0.5) * SPAN;
      const y = spring + Math.sqrt(Math.max(0, r * r - off * off));
      b.box(X0, y, z0 - (k + 1) * (SPAN / SLICES), X1, deck - 0.4, z0 - k * (SPAN / SLICES), ASHLAR, 0.02);
    }
    // A string course at the springing, a pier to the next span.
    b.box(X0 - 0.3, spring - 0.5, z1 - PIER, X1 + 0.3, spring, z1, "#e2d8c0", 0.02);
    b.box(X0, deep, z1 - PIER, X1, spring - 0.5, z1, ASHLAR, 0.03);
    b.box(X0, spring, z1 - PIER, X1, deck - 0.4, z1, ASHLAR, 0.02);
    at += SPAN + PIER;
    if (groundAt(at) > crown - 2) break;
  }
  // The road and its parapets, on into the hill a little.
  const end = wall - at - 8;
  b.box(X0, deck - 0.4, end, X1, deck, wall, PAVING, 0.02);
  b.box(X0, deck, end, X0 + 0.6, deck + 1.1, wall, ASHLAR, 0.02);
  b.box(X1 - 0.6, deck, end, X1, deck + 1.1, wall, ASHLAR, 0.02);
}

function stoa(b: Builder, W: number, D: number, H: number, rows: number) {
  // Rows of columns under a roof, a back wall behind them.
  b.box(-W / 2, 0, -D / 2, W / 2, H, -D / 2 + 1.2, ASHLAR);
  for (let r = 0; r < rows; r++) columns(b, -W / 2 + 2, W / 2 - 2, -D / 2 + 3 + (r * (D - 5)) / Math.max(1, rows - 1), 6, H * (rows > 2 && r > 0 && r < rows - 1 ? 1.25 : 1), 0.55, "#efe9dc");
  if (rows > 2) {
    // The Royal Portico: a high nave between lower aisles.
    b.box(-W / 2, H, -D / 2, W / 2, H + 0.6, D / 2, ROOF);
    b.gable(-W / 2, -D / 4, W / 2, D / 4, H * 1.25, 4, "#c9b48a");
    b.box(-W / 2, H, -D / 4, W / 2, H * 1.25, -D / 4 + 0.6, ASHLAR);
    b.box(-W / 2, H, D / 4 - 0.6, W / 2, H * 1.25, D / 4, ASHLAR);
  } else b.box(-W / 2 - 0.2, H, -D / 2, W / 2 + 0.2, H + 0.8, D / 2 + 0.3, ROOF);
}

function soreg(b: Builder, W: number, D: number) {
  // A low latticed stone balustrade round the inner courts, with openings.
  const h = 1.3;
  for (const [x0, z0, x1, z1] of [
    [-W / 2, -D / 2, W / 2, -D / 2 + 0.4],
    [-W / 2, D / 2 - 0.4, -4, D / 2],
    [4, D / 2 - 0.4, W / 2, D / 2],
    [-W / 2, -D / 2, -W / 2 + 0.4, D / 2],
    [W / 2 - 0.4, -D / 2, W / 2, D / 2],
  ])
    b.box(x0, 0, z0, x1, h, z1, "#efe9dc", 0.02);
}

function temple(b: Builder, W: number, D: number, H: number) {
  // A porch, tall at the front, the house behind, side chambers round it.
  b.box(-W * 0.32, 0, -D / 2 + D * 0.12, W * 0.32, H * 0.7, D / 2, "#e9e1cc");
  b.box(-W / 2, 0, -D / 2 + D * 0.12, W / 2, H * 0.35, D / 2 - D * 0.15, "#ddd3bb");
  b.box(-W / 2, 0, D / 2 - D * 0.15, W / 2, H, D / 2, "#efe7d2");
  b.box(-W / 2 - 0.2, H, D / 2 - D * 0.15, W / 2 + 0.2, H + 0.5, D / 2, GOLD);
  b.box(-2, 0, D / 2 - 0.02, 2, H * 0.45, D / 2 + 0.1, DARK, 0);
}

function stairs(b: Builder, W: number, D: number, H: number) {
  const steps = Math.max(6, Math.round(D / 3));
  for (let i = 0; i < steps; i++) b.box(-W / 2, 0, -D / 2 + (i * D) / steps, W / 2, Math.max(0.2, (H * (i + 1)) / steps), -D / 2 + ((i + 1) * D) / steps, "#c9bea6", 0.04);
}

function ruin(b: Builder, W: number, D: number) {
  let seed = 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 40; i++) {
    const x = (rnd() - 0.5) * W;
    const z = (rnd() - 0.5) * D;
    const s = 0.8 + rnd() * 2;
    b.box(x, 0, z, x + s, s * (0.4 + rnd() * 0.6), z + s * 0.7, "#9e9078", 0.15);
  }
  b.box(-W / 2, 0, -D / 2, -W / 2 + 1.5, 2.5, D / 2, "#9e9078");
}

/**
 * The geometry of a building, in its own frame: `W`×`D` on the ground, `H`
 * high, standing on a base `base` metres high (a slope's difference).
 */
export function monument(id: string, W: number, D: number, H: number, base: number, shape?: number[]) {
  const steps = monumentGeometrySteps(id, W, D, H, base, shape);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/**
 * The same in steps of a few milliseconds, for the towns built on the main
 * thread's frame budget (townMonuments.ts): the temple mount or a palace in
 * one go took over 100 ms, most of it the occlusion of its vertices.
 */
export function* monumentGeometrySteps(id: string, W: number, D: number, H: number, base: number, shape?: number[]): Generator<string, THREE.BufferGeometry, undefined> {
  const b = new Builder(id.length * 977);
  const top = new Builder(id.length * 131);
  // The stone base up to the highest corner (the temple mount's walls go down
  // to it on their own outline).
  if (base > 0.3 && !(id === "monte-templo" && shape)) b.box(-W / 2, 0, -D / 2, W / 2, base, D / 2, STONE, 0.04);
  const on = top;
  if (id === "monte-templo") templeMount(on, W, D, H, shape, base > 0.3 ? base : 0);
  else if (id === "portico-real") stoa(on, W, D, H, 4);
  else if (id.startsWith("portico-salomon") || id.startsWith("porticos")) stoa(on, W, D, H, 2);
  else if (id === "portico-columnas") stoa(on, W, D, H, 2);
  else if (id === "soreg") soreg(on, W, D);
  else if (id === "casa-bosque-libano") hallOfPillars(on, W, D, H, 3);
  else if (id === "portico-trono") hallOfPillars(on, W, D, H, 2);
  else if (id.startsWith("patio") || id.startsWith("gran-patio") || id.startsWith("recinto")) court(on, W, D, H, PAVING);
  else if (id === "antonia") fortress(on, W, D, H, true);
  else if (id.startsWith("fortaleza") || id === "castillo") fortress(on, W, D, H);
  else if (id === "palacio-herodes") palace(on, W, D, H, 3);
  else if (id.startsWith("templo")) temple(on, W, D, H);
  else if (id.startsWith("escalera")) stairs(on, W, D, H);
  else if (id.startsWith("ruinas")) ruin(on, W, D);
  else if (id.startsWith("muro")) {
    on.box(-W / 2, 0, -D / 2, W / 2, H, D / 2, STONE);
    crenels(on, -W / 2, W / 2, -D / 2, D / 2, H, STONE);
  } else if (id.startsWith("altar")) {
    on.box(-W / 2, 0, -D / 2, W / 2, H, D / 2, "#a89a80");
    on.box(-W * 0.2, 0, D / 2, W * 0.2, H * 0.9, D / 2 + W, "#a89a80");
  } else if (id.startsWith("era")) {
    on.round(0, 0, Math.min(W, D) / 2, 0, 0.3, "#c7b088", 20);
    on.round(1, -1, 1.4, 0.3, 0.9, "#d9c27a", 10, true);
  } else palace(on, W, D, H);
  yield "shape";
  // Lift what stands on the base onto it.
  return yield* mergeLifted(b, top, base > 0.3 ? base : 0, BUILT_OF.get(id));
}

function* mergeLifted(base: Builder, top: Builder, lift: number, brick?: "fired" | "mud"): Generator<string, THREE.BufferGeometry, undefined> {
  const pos = [...base.pos];
  const col = [...base.col];
  for (let i = 0; i < top.pos.length; i += 3) pos.push(top.pos[i], top.pos[i + 1] + lift, top.pos[i + 2]);
  for (const c of top.col) col.push(c);
  if (brick) toBrick(col, brick);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  yield "normals";
  // Corners, colonnades, the foot of a wall on a court: occlusion per vertex.
  const solids = [...base.solids, ...top.solids.map((s) => ({ ...s, y0: s.y0 + lift, y1: s.y1 + lift }))];
  const ao = yield* vertexOcclusionSteps(g.getAttribute("position").array as Float32Array, g.getAttribute("normal").array as Float32Array, solids);
  g.setAttribute("aAO", new THREE.BufferAttribute(ao, 1));
  return g;
}
