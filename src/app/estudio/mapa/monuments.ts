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
 * - east: the east gate (x +91), where the Golden Gate stands by tradition,
 *   at the ground, where the road up from the Cedrón ends.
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
  // A stone sill in front of a gate, level with its threshold, down into the
  // ground: on a cross slope no gap shows under the lower side.
  const sill = (axis: "x" | "z", at: number, out: number, along: number, w: number, y: number, reach = 1.8) => {
    const [a, c] = [Math.min(at, at + out * reach), Math.max(at, at + out * reach)];
    if (axis === "x") b.box(a, y - BURIED, along - w / 2 - 1.4, c, y, along + w / 2 + 1.4, TREAD, 0.03);
    else b.box(along - w / 2 - 1.4, y - BURIED, a, along + w / 2 + 1.4, y, c, TREAD, 0.03);
  };
  // South: the Huldah gates, double and triple (each opening its own arch),
  // at the top of the steps up from the Ofel. The steps follow the hill
  // under them (HULDA), so they end at the street at its foot.
  for (const g of HULDA) {
    for (let k = 0; k < g.n; k++) {
      const along = g.mid + (k - (g.n - 1) / 2) * (g.w + 1.6);
      opening("x", wall.S(along), -1, along, g.w, g.high[0] + 0.15, g.high[0] + 7.15);
    }
    const S = wall.S(g.mid);
    for (let d = 0; d < g.reach - 1e-6; d += TREAD_DEPTH) {
      const y = profile(g.high, d) + 0.15;
      // The first tread runs in under the gate: the wall slants.
      b.box(S - d - TREAD_DEPTH, profile(g.high, d) - BURIED, g.z0, d ? S - d : S + 0.6, y, g.z1, TREAD, 0.03);
    }
  }
  // West, at the street of the Tiropeón: Barclay's and Warren's gates.
  opening("z", wall.Wst(-181), -1, -181, 5.5, SILL.barclay, SILL.barclay + 8.7);
  sill("z", wall.Wst(-181), -1, -181, 5.5, SILL.barclay);
  opening("z", wall.Wst(60), -1, 60, 5, SILL.warren, SILL.warren + 7.7);
  sill("z", wall.Wst(60), -1, 60, 5, SILL.warren);
  robinsonStair(b, H, wall.Wst(-229), opening);
  // Wilson's Arch: the gate at the court's level, the bridge out from it.
  opening("z", wall.Wst(-89), -1, -89, 7, H - 2, H + 4);
  wilsonBridge(b, wall.Wst(-89), H - 2);
  // North: Tadi. East: the east gate, a double opening. Both at the ground,
  // where the roads out of them start.
  opening("x", wall.N(11), 1, 11, 4.5, SILL.tadi, SILL.tadi + 6.7);
  sill("x", wall.N(11), 1, 11, 4.5, SILL.tadi);
  for (const k of [-1, 1]) opening("z", wall.E(91 + k * 3.6), 1, 91 + k * 3.6, 5.2, SILL.este, SILL.este + 8.5);
  sill("z", wall.E(91), 1, 91, 12.4, SILL.este);
}

// The ground at the gates, in the mount's frame (metres; 0 is the highest
// corner, where the platform's own base ends): measured on the map's terrain
// at the near relief (Jerusalén 30 E.C.), at the foot of the walls as they
// stand on the research's four corners (2026-12-23; until then these were
// the heights 12 m out from the older box). The real drops are about two
// thirds of these (the relief is drawn 1.5× near the camera), so the
// platform stands as tall over the valleys as the drawn ground makes it.
// Each is the highest ground across the gate: its threshold.
const SILL = { barclay: -30.8, warren: -11.6, tadi: -12.7, este: -37.1 };
const BURIED = 8;
const TREAD = "#a8987a";
const TREAD_DEPTH = 0.75;

/** The value `d` metres along a list measured every `every` metres. */
function profile(list: number[], d: number, every = 2) {
  const i = Math.max(0, Math.min(list.length - 1.001, d / every));
  const k = Math.floor(i);
  return list[k] + (list[k + 1] - list[k]) * (i - k);
}

/**
 * The Huldah gates' steps: `high` the highest ground across them, every 2 m
 * out from the south wall (the hill falls to the east too: the steps stand
 * on a cheek of masonry on that side).
 */
const HULDA = [
  { mid: -50, n: 2, w: 5.5, z0: -60.5, z1: -39.5, reach: 21, high: [-34.2, -34.7, -35.3, -35.9, -36.5, -37.1, -37.7, -38.3, -38.9, -39.5, -40.1, -40.7] },
  { mid: 7.5, n: 3, w: 4.8, z0: -5, z1: 20, reach: 21, high: [-38.3, -38.7, -39.2, -39.7, -40.2, -40.9, -41.6, -42.4, -43.1, -43.9, -44.6, -45.3] },
];

/**
 * Robinson's Arch: from a gate high in the wall (at the Royal Portico's
 * level) one wide arch out to a pier, and from the pier a stairway south
 * down to the Tiropeón's street, carried on arches that get lower with it
 * (plans/research/jerusalem.md (f)). See-through, so from afar it reads as a
 * stair in front of the wall and not as a part of it.
 */
const ROBINSON = {
  X0: -236,
  X1: -222,
  SPAN: 15,
  PIER: 7,
  /** How far the stair falls each metre. */
  FALL: 0.82,
  BAY: 9,
  POST: 3,
  /** The highest ground under the stair every 5 m south from the pier. */
  GROUND: [-41.9, -42.2, -42.5, -42.9, -43.5, -44.1, -44.6, -45.2, -45.8, -46.6, -47.5, -48.3, -49.1, -49.7, -50.2, -50.5, -50.8, -51.1, -51.7, -52.7],
};
/** Where Robinson's stair meets the street, metres south of its pier, for a court H high. */
const robinsonRun = (H: number) => {
  let d = 0;
  while (d < 95 && H - 9 - d * ROBINSON.FALL > profile(ROBINSON.GROUND, d, 5) + 0.3) d += TREAD_DEPTH;
  return d;
};
type Opening = (axis: "x" | "z", at: number, out: number, along: number, w: number, y0: number, y1: number) => void;
function robinsonStair(b: Builder, H: number, wall: number, opening: Opening) {
  const { X0, X1, SPAN, PIER, FALL, BAY, POST, GROUND } = ROBINSON;
  const top = H - 9;
  const z1 = wall - SPAN;
  const z0 = z1 - PIER;
  const deep = (d: number) => profile(GROUND, d, 5) - BURIED;
  opening("z", wall, -1, -229, 6, top, top + 6);
  // The great arch from the wall to the pier, and the pier.
  archAlongZ(b, X0, X1, wall, SPAN, top - 1.4, top - 0.4, BRIDGE);
  b.box(X0, top - 0.4, z1, X1, top, wall, TREAD, 0.02);
  b.box(X0, deep(0), z0, X1, top, z1, BRIDGE, 0.03);
  // The parapets of the landing.
  b.box(X1 - 0.6, top, z0, X1, top + 1.1, wall, BRIDGE, 0.02);
  b.box(X0, top, z0, X1, top + 1.1, z0 + 0.6, BRIDGE, 0.02);
  const run = robinsonRun(H);
  const height = (d: number) => top - d * FALL;
  for (let d = 0; d < run; d += TREAD_DEPTH) {
    const y = height(d + TREAD_DEPTH);
    b.box(X0 - d - TREAD_DEPTH, y - 1.6, z0 + 0.6, X0 - d, y, z1 - 0.6, TREAD, 0.03);
    // Its parapets, in the bridge's stone, step with it.
    for (const [a, c] of [
      [z0, z0 + 0.6],
      [z1 - 0.6, z1],
    ])
      b.box(X0 - d - TREAD_DEPTH, y - 1.6, a, X0 - d, y + 1.1, c, BRIDGE, 0.02);
  }
  // The arches under it, each lower than the last, on posts down to the
  // street; solid where no one could walk under.
  for (let d = 0; d < run; d += BAY + POST) {
    const end = Math.min(run, d + BAY);
    const crown = height(end) - 2;
    const clear = crown - profile(GROUND, end, 5);
    if (clear < 3 || end - d < BAY) {
      b.box(X0 - run, deep(run), z0, X0 - d, Math.min(crown, height(run) - 0.2), z1, BRIDGE, 0.03);
      // Up to the treads, in steps.
      for (let e = d; e < run; e += TREAD_DEPTH) b.box(X0 - e - TREAD_DEPTH, deep(e), z0, X0 - e, height(e + TREAD_DEPTH) - 1.5, z1, BRIDGE, 0.02);
      break;
    }
    const r = BAY / 2;
    const SLICES = 9;
    for (let k = 0; k < SLICES; k++) {
      const off = ((k + 0.5) / SLICES - 0.5) * BAY;
      const y = crown - r + Math.sqrt(Math.max(0, r * r - off * off));
      const e = d + ((k + 1) * BAY) / SLICES;
      b.box(X0 - e, y, z0, X0 - d - (k * BAY) / SLICES, height(e) - 1.5, z1, BRIDGE, 0.02);
    }
    const post = Math.min(run, end + POST);
    b.box(X0 - post, deep(post), z0, X0 - end, height(post) - 1.5, z1, BRIDGE, 0.03);
  }
}

/** A round arch spanning `span` west (−z) from `from`: its soffit in slices, filled up to `top`. */
function archAlongZ(b: Builder, x0: number, x1: number, from: number, span: number, crown: number, top: number, hex: string) {
  const r = span / 2;
  const SLICES = 10;
  for (let k = 0; k < SLICES; k++) {
    const off = ((k + 0.5) / SLICES - 0.5) * span;
    const y = crown - r + Math.sqrt(Math.max(0, r * r - off * off));
    b.box(x0, y, from - (k + 1) * (span / SLICES), x1, top, from - k * (span / SLICES), hex, 0.02);
  }
}

/**
 * The ground the gates' stairs stand on, in the mount's frame (metres), for
 * the town to keep houses off (townBuild.ts); `tops`, how high people stand
 * on the Huldah steps, in slabs.
 */
export function mountStairs(H: number, shape?: number[]) {
  const wall = mountWalls(0, 0, shape);
  const w0 = wall.Wst(-229);
  const boxes = [{ x0: ROBINSON.X0 - robinsonRun(H), x1: ROBINSON.X1, z0: w0 - ROBINSON.SPAN - ROBINSON.PIER, z1: w0 }];
  const tops: { x0: number; x1: number; z0: number; z1: number; y: number }[] = [];
  for (const g of HULDA) {
    const S = wall.S(g.mid);
    boxes.push({ x0: S - g.reach, x1: S, z0: g.z0, z1: g.z1 });
    for (let d = 0; d < g.reach - 1e-6; d += 1.5) tops.push({ x0: S - d - 1.5, x1: S - d, z0: g.z0, z1: g.z1, y: profile(g.high, d + 0.75) + 0.1 });
  }
  return { boxes, tops };
}

/**
 * The ground under Wilson's bridge, in the mount's frame (metres; 0 is its
 * highest corner), every 10 m west from the platform's west wall: measured
 * as SILL above. The drawn western hill is lower than the court (the real
 * upper city stood about level with it): its top is 240 m out and 15 m below
 * the road at the wall.
 */
const WILSON_GROUND = [-15.6, -15.8, -16, -16.1, -16.3, -16.1, -16, -16.1, -14.8, -13.2, -12.2, -10.1, -7.6, -5.5, -2.8, 0.2, 3, 5.3, 7.3, 9.4, 10.7, 11.9, 13, 13.3, 12.9, 12.5, 12.1, 11.7, 11.3, 11.5];
// The bridges' stone and their roads, a little darker and warmer than the
// mount's walls: all in one pale stone they merged with it from 3 km.
const BRIDGE = "#b7a685";

/**
 * Wilson's bridge (plans/research/jerusalem.md (f); Perspicacia «Puerta»,
 * «Jerusalén»): the causeway that carried the street (and the aqueduct) at
 * the court's level from the upper city across the Tiropeón to the
 * mount's west wall. Archaeology finds it a row of arches, the one against
 * the wall (the arch named after Wilson) about 13 m across and the bridge
 * some 15 m broad. Drawn as round arches on square piers; the road falls
 * gently from the court's level to the top of the drawn western hill, which
 * is lower than the real one, and runs on along the ground there (level, its
 * end hung 17 m in the air). In the mount's frame: −z is west, the bridge
 * spans x −96 to −82.
 */
const wilsonGround = (out: number) => profile(WILSON_GROUND, out, 10);
const WILSON = { X0: -96, X1: -82, SPAN: 13, PIER: 4, LEVEL: 34, LANDS: 236 };
/** The road's height `out` metres west of the wall, `deck` high there. */
const wilsonRoad = (deck: number, out: number) => {
  const { LEVEL, LANDS } = WILSON;
  if (out >= LANDS) return wilsonGround(out) + 0.6;
  const k = Math.max(0, (out - LEVEL) / (LANDS - LEVEL));
  return deck + (wilsonGround(LANDS) + 0.6 - deck) * k;
};
/** How far west of the wall the road is drawn (metres). */
const WILSON_REACH = 289;
/**
 * Where Wilson's bridge stands, in the mount's frame (metres): across x0-x1,
 * from the west wall's z westward `length` (the road on into the hill
 * included). The town keeps houses out of it (townBuild.ts).
 */
export function wilsonFootprint(shape?: number[]) {
  const z1 = mountWalls(0, 0, shape).Wst(-89);
  return { x0: WILSON.X0, x1: WILSON.X1, z0: z1 - WILSON_REACH - 8, z1 };
}

function wilsonBridge(b: Builder, wall: number, deck: number) {
  const { X0, X1, SPAN, PIER } = WILSON;
  const road = (out: number) => wilsonRoad(deck, out);
  const end = WILSON_REACH + 8;
  for (let at = 0; at < end; at += SPAN + PIER) {
    const z0 = wall - at;
    const z1 = z0 - SPAN;
    const far = at + SPAN + PIER;
    // An arch while there is room to walk under it, then a solid causeway.
    const crown = road(at + SPAN) - 1.8;
    const deep = Math.min(wilsonGround(at), wilsonGround(far)) - BURIED;
    if (crown - wilsonGround(at + SPAN) > 3) {
      const spring = crown - SPAN / 2;
      archAlongZ(b, X0, X1, z0, SPAN, crown, road(at + SPAN) - 0.4, BRIDGE);
      // A string course at the springing (where it is over the ground), the pier to the next span.
      if (spring > wilsonGround(far)) b.box(X0 - 0.3, spring - 0.5, z1 - PIER, X1 + 0.3, spring, z1, "#d9cdb2", 0.02);
      b.box(X0, deep, z1 - PIER, X1, road(far) - 0.4, z1, BRIDGE, 0.03);
    } else b.box(X0, deep, wall - Math.min(far, end), X1, Math.min(road(at), road(Math.min(far, end))) - 0.4, z0, BRIDGE, 0.03);
    // The road and its parapets, sloping.
    const a = wall - Math.min(far, end);
    const ya = road(Math.min(far, end));
    const y0 = road(at);
    b.slope(X0, X1, a, ya, z0, y0, 1, TREAD);
    b.slope(X0, X0 + 0.6, a, ya + 1.1, z0, y0 + 1.1, 1.1, BRIDGE);
    b.slope(X1 - 0.6, X1, a, ya + 1.1, z0, y0 + 1.1, 1.1, BRIDGE);
  }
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
