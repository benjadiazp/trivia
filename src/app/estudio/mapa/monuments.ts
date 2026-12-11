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
import { Builder, withOcclusion } from "./buildings";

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

function templeMount(b: Builder, W: number, D: number, H: number) {
  // The retaining walls of great dressed stones, pilasters along the upper part.
  b.box(-W / 2, 0, -D / 2, W / 2, H, D / 2, ASHLAR, 0.03);
  for (let x = -W / 2 + 3; x < W / 2 - 2; x += 5) {
    b.box(x, H - 9, D / 2, x + 1.4, H, D / 2 + 0.6, STONE, 0.04);
    b.box(x, H - 9, -D / 2 - 0.6, x + 1.4, H, -D / 2, STONE, 0.04);
  }
  for (let z = -D / 2 + 3; z < D / 2 - 2; z += 5) {
    b.box(W / 2, H - 9, z, W / 2 + 0.6, H, z + 1.4, STONE, 0.04);
    b.box(-W / 2 - 0.6, H - 9, z, -W / 2, H, z + 1.4, STONE, 0.04);
  }
  // Courses of stone, a darker line every few metres.
  for (let y = 3; y < H - 9; y += 3.2) b.box(-W / 2 - 0.05, y, D / 2, W / 2 + 0.05, y + 0.15, D / 2 + 0.08, "#b9ad92", 0);
  // The esplanade, paved.
  b.box(-W / 2, H, -D / 2, W / 2, H + 0.2, D / 2, PAVING, 0.02);
  // The gates in the south wall (the Huldah gates) and the arches west.
  for (const x of [-W * 0.25, W * 0.05]) b.box(x, H - 18, D / 2 - 0.02, x + 9, H - 12, D / 2 + 0.7, DARK, 0);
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
export function monument(id: string, W: number, D: number, H: number, base: number) {
  const b = new Builder(id.length * 977);
  const top = new Builder(id.length * 131);
  // The stone base up to the highest corner.
  if (base > 0.3) b.box(-W / 2, 0, -D / 2, W / 2, base, D / 2, STONE, 0.04);
  const on = top;
  if (id === "monte-templo") templeMount(on, W, D, H);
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
  // Lift what stands on the base onto it.
  const g = mergeLifted(b, top, base > 0.3 ? base : 0, BUILT_OF.get(id));
  return g;
}

function mergeLifted(base: Builder, top: Builder, lift: number, brick?: "fired" | "mud") {
  const pos = [...base.pos];
  const col = [...base.col];
  for (let i = 0; i < top.pos.length; i += 3) pos.push(top.pos[i], top.pos[i + 1] + lift, top.pos[i + 2]);
  col.push(...top.col);
  if (brick) toBrick(col, brick);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // Corners, colonnades, the foot of a wall on a court: occlusion per vertex.
  return withOcclusion(g, [...base.solids, ...top.solids.map((s) => ({ ...s, y0: s.y0 + lift, y1: s.y1 + lift }))]);
}
