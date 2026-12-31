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
import { cityWork, precinctFloor, precinctRooms, WAY } from "./cityWorks";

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
BUILT_OF.set("cerca-etemenanki", "fired"); // added by townBuild.ts, not in towns.json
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

/**
 * How high the inner courts of Herodes' temple stand (metres over the
 * esplanade): the Women's Court fourteen steps up, the court of Israel and
 * the priests fifteen more (Perspicacia «Templo»). The rise of a step is a
 * guess, half a codo of 44.5 cm: the publications count the steps, not their
 * height.
 */
const STEP_RISE = 0.22;
const WOMEN_STEPS = 14;
const ISRAEL_STEPS = 15;
export const COURT_LEVEL: Record<string, number> = {
  "patio-mujeres": WOMEN_STEPS * STEP_RISE,
  "patios-israel-sacerdotes": (WOMEN_STEPS + ISRAEL_STEPS) * STEP_RISE,
};
// The paving's thickness in a court, and how deep a building's foot is sunk (townBuild.ts).
const COURT_PAVING = 0.25;
const SUNK = 0.5;
// The flight up to the Women's Court from the east: half its width, a tread's
// depth. The half-round steps inside it: the top one's radius, their depth.
const EAST_HALF = 16;
const EAST_TREAD = 0.4;
const ROUND_TOP = 5.6;
const ROUND_TREAD = 0.5;
const PLINTH = 0.7;

/**
 * Where people stand on the steps between the courts, in the Women's Court's
 * frame (metres, over the esplanade): a few slabs, not every step (each is
 * tested for every person in the town).
 */
export function courtStairs(D: number) {
  const level = COURT_LEVEL["patio-mujeres"];
  const out: { x0: number; x1: number; z0: number; z1: number; y: number }[] = [];
  const run = WOMEN_STEPS * EAST_TREAD;
  for (let i = 0; i < 5; i++) out.push({ x0: -EAST_HALF, x1: EAST_HALF, z0: D / 2 + PLINTH + (i * run) / 5, z1: D / 2 + PLINTH + ((i + 1) * run) / 5, y: level * (1 - (i + 0.5) / 5) });
  const rise = ISRAEL_STEPS * STEP_RISE;
  for (let i = 0; i < 5; i++) {
    const r = ROUND_TOP + ((i + 0.5) * ISRAEL_STEPS * ROUND_TREAD) / 5;
    out.push({ x0: -r * 0.8, x1: r * 0.8, z0: -D / 2, z1: -D / 2 + 1.4 + r * 0.8, y: level + rise * (1 - (i + 0.5) / 5) });
  }
  return out;
}

/** The ground under a raised court and its stairs: a plinth, and a flight to each gate. `lift` is the foot of the court's paving. */
function courtBase(b: Builder, W: number, D: number, lift: number, women: boolean) {
  const X = W / 2;
  const Z = D / 2;
  b.box(-X - PLINTH, 0, -Z, X + PLINTH, lift, Z + PLINTH, ASHLAR, 0.02);
  const foot = SUNK;
  const top = lift + COURT_PAVING;
  const steps = women ? WOMEN_STEPS : WOMEN_STEPS + ISRAEL_STEPS;
  const rise = (top - foot) / steps;
  if (women) for (let i = 1; i < steps; i++) b.box(-EAST_HALF, 0, Z + PLINTH, EAST_HALF, foot + (steps - i) * rise, Z + PLINTH + i * EAST_TREAD, TREAD, 0.03);
  // The side gates' flights, out past the gate houses (templeCourt).
  for (const s of [-1, 1])
    for (const z of women ? [0] : [-Z * 0.6, 0, Z * 0.6]) {
      const x0 = X + 1.6;
      const landing = x0 + 1.6;
      b.box(Math.min(s * X, s * landing), 0, z - 4, Math.max(s * X, s * landing), top, z + 4, TREAD, 0.02);
      for (let i = 1; i < steps; i++) b.box(Math.min(s * landing, s * (landing + i * 0.32)), 0, z - 4, Math.max(s * landing, s * (landing + i * 0.32)), foot + (steps - i) * rise, z + 4, TREAD, 0.03);
    }
}

/**
 * A court of Herodes' temple (plans/research/jerusalem.md, from B11 and
 * Perspicacia «Templo»): its wall on a plinth, with pilasters and a cornice;
 * gate houses on the north and south; in the Women's Court a storeroom in
 * each corner, porticoes along the sides and the 13 treasury chests. In its
 * frame +z is the front (east).
 */
function templeCourt(b: Builder, W: number, D: number, h: number, women: boolean) {
  const X = W / 2;
  const Z = D / 2;
  if (!women) court(b, W, D, h, PAVING);
  else {
    // As court(), with a gateway at the back too: the way on into the inner
    // courts, its bronze doors standing open.
    const T = 1.4;
    const g = Math.min(10, W / 6) / 2;
    b.box(-X, 0, -Z, X, 0.25, Z, PAVING, 0.03);
    const wall = (x0: number, z0: number, x1: number, z1: number) => {
      b.box(x0, 0, z0, x1, h, z1, ASHLAR);
      b.box(x0, h, z0, x1, h + 0.35, z1, CEDAR);
    };
    wall(-X, -Z, -X + T, Z);
    wall(X - T, -Z, X, Z);
    for (const z of [-Z, Z - T]) {
      wall(-X + T, z, -g, z + T);
      wall(g, z, X - T, z + T);
    }
    // Up to the court of Israel: fifteen half-round steps before its gate
    // (Perspicacia «Templo»); their back halves are inside its plinth.
    const up = ISRAEL_STEPS * STEP_RISE;
    for (let i = 1; i < ISRAEL_STEPS; i++) b.round(0, -Z + T, ROUND_TOP + i * ROUND_TREAD, 0, COURT_PAVING + up - i * STEP_RISE, TREAD, 40);
    b.box(-g, 0, -Z, g, COURT_PAVING + up, -Z + T + 0.6, TREAD, 0.02);
    for (const s of [-1, 1]) b.box(Math.min(s * g, s * (g - 0.3)), COURT_PAVING + up, -Z + T, Math.max(s * g, s * (g - 0.3)), 10.5, -Z + T + g - 0.4, "#8a5f2e", 0.02);
  }
  const TRIM = "#e2d8c0";
  for (const s of [-1, 1]) {
    const side = (a: number, c: number, y0: number, y1: number, z0: number, z1: number, hex: string) => b.box(Math.min(s * a, s * c), y0, z0, Math.max(s * a, s * c), y1, z1, hex, 0.02);
    side(X, X + 0.7, 0, 1.4, -Z, Z, TRIM);
    side(X, X + 0.5, h - 1.2, h - 0.5, -Z, Z, TRIM);
    for (let z = -Z + 2; z < Z - 2; z += 5) side(X, X + 0.4, 1.4, h - 1.2, z, z + 1.1, STONE);
    // The gate houses, taller than the wall, their doors plated with gold.
    for (const z of women ? [0] : [-Z * 0.6, 0, Z * 0.6]) {
      side(X - 4, X + 1.6, 0, h + 2.5, z - 5, z + 5, ASHLAR);
      side(X - 4.3, X + 1.9, h + 2.5, h + 3.2, z - 5.3, z + 5.3, TRIM);
      side(X + 1.6, X + 1.75, 0, 8.6, z - 2.9, z + 2.9, TRIM);
      side(X + 1.7, X + 1.9, 0, 8, z - 2.2, z + 2.2, GOLD);
      side(X + 1.85, X + 1.95, 0, 8, z - 0.12, z + 0.12, DARK);
    }
  }
  // The front, both sides of its gateway.
  const gate = Math.min(10, W / 6) / 2;
  for (const s of [-1, 1]) {
    const across = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hex: string) => b.box(Math.min(s * x0, s * x1), y0, z0, Math.max(s * x0, s * x1), y1, z1, hex, 0.02);
    across(gate + 3, X, 0, 1.4, Z, Z + 0.7, TRIM);
    across(gate + 3, X, h - 1.2, h - 0.5, Z, Z + 0.5, TRIM);
    for (let x = gate + 5; x < X - 1.5; x += 5) across(x, x + 1.1, 1.4, h - 1.2, Z, Z + 0.4, STONE);
    across(gate, gate + 3, 0, h + 2.5, Z - 2.5, Z + 1.2, ASHLAR);
  }
  b.box(-gate - 3.3, h + 2.5, Z - 2.8, gate + 3.3, h + 3.6, Z + 1.5, TRIM, 0.02);
  if (!women) return;
  const room = 12;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x0 = sx < 0 ? -X + 1.4 : X - 1.4 - room;
      const z0 = sz < 0 ? -Z + 1.4 : Z - 1.4 - room;
      b.box(x0, 0, z0, x0 + room, 5, z0 + room, STONE, 0.02);
      b.box(x0 - 0.2, 5, z0 - 0.2, x0 + room + 0.2, 5.5, z0 + room + 0.2, TRIM, 0.02);
      b.box(x0 + room / 2 - 0.9, 0, sz < 0 ? z0 + room : z0 - 0.08, x0 + room / 2 + 0.9, 2.8, sz < 0 ? z0 + room + 0.08 : z0, DARK, 0);
    }
  // The porticoes between the storerooms, north and south.
  const z1 = Z - 1.4 - room;
  for (const s of [-1, 1]) {
    const x = s * (X - 6.4);
    for (let z = -z1 + 1.5; z <= z1 - 1; z += 4) b.round(x, z, 0.4, 0, 5, "#efe9dc", 8);
    b.box(Math.min(x - s * 0.7, s * (X - 1.4)), 5, -z1, Math.max(x - s * 0.7, s * (X - 1.4)), 5.6, z1, ROOF, 0.02);
    ceiling(b, Math.min(x - s * 0.7, s * (X - 1.4)), -z1, Math.max(x - s * 0.7, s * (X - 1.4)), z1, 5);
    for (let i = 0; i < (s < 0 ? 7 : 6); i++) b.round(s * (X - 8), -z1 + 3 + i * 4.5, 0.35, 0, 1.1, GOLD, 8);
  }
}

/** A paved way or court laid in slices over a slope: paving with a kerb each side, no walls. */
function pavedWay(b: Builder, W: number, D: number) {
  b.box(-W / 2, -0.6, -D / 2, W / 2, 0.15, D / 2, WAY, 0.03);
  if (D < W) return;
  for (const s of [-1, 1]) b.box(Math.min(s * (W / 2 - 0.8), (s * W) / 2), -0.6, -D / 2, Math.max(s * (W / 2 - 0.8), (s * W) / 2), 0.4, D / 2, STONE, 0.03);
}

/** The great streets with porticoes (sites.json `road`). */
const AVENUES = new Set(["via-puerto-efeso", "calle-recta-damasco"]);
/** How deep the gates at the ends of a great street are (m). */
export const AVENUE_GATE = 5;
const TILE = "#99573e";
const MARBLE = "#dad3c4";
const RAFTERS = "#6b4a2e";

/**
 * A piece of a great street's portico, its front (+z) to the street, or a gate at
 * one of its ends. Éfeso's from the theatre to the harbour: porticoes some 4.5 m
 * deep along both sides, shops and other buildings behind, a monumental gate at
 * the beginning and at the end (Perspicacia «Éfeso»). Damasco's calle Recta:
 * covered ways with columns on each side of it for those on foot (Perspicacia
 * «Recta»). Their height, the columns' spacing, the tiled roof, Damasco's shops
 * and the gates' shape are ours. `H` says which piece: AVENUE_PIECE.
 * All goes a metre into the ground, which falls away a little under each piece.
 */
export const AVENUE_PIECE = { /** Shops behind. */ shops: 1, /** Open behind, where a lane comes in. */ open: 0.9, /** The same with no column in the lane's way. */ way: 0.8, gate: 1.1 } as const;
function avenue(b: Builder, W: number, D: number, H: number) {
  const X = W / 2;
  const Z = D / 2;
  const column = (x: number, z: number, h: number, r: number) => {
    b.box(x - r * 1.35, -1, z - r * 1.35, x + r * 1.35, 0.45, z + r * 1.35, MARBLE, 0.02);
    b.round(x, z, r, 0.45, h - 0.4, MARBLE, 8);
    b.box(x - r * 1.45, h - 0.4, z - r * 1.45, x + r * 1.45, h, z + r * 1.45, MARBLE, 0.02);
  };
  if (H > 1.05) {
    // One arch as wide as the street, whose people keep to its sides, between piers with a door each under the porticoes.
    const R = 4.95;
    const [d0, d1] = [6.6, 8.6];
    for (const s of [-1, 1]) {
      const across = (x0: number, x1: number, y0: number, y1: number) => b.box(Math.min(s * x0, s * x1), y0, -Z + 0.9, Math.max(s * x0, s * x1), y1, Z - 0.9, ASHLAR, 0.03);
      across(R, d0, -1, 9.4);
      across(d1, X, -1, 9.4);
      across(d0, d1, 3.2, 9.4);
      for (const x of [R + 0.85, X - 0.7]) for (const z of [-Z + 0.5, Z - 0.5]) column(s * x, z, 9.4, 0.42);
    }
    const SLICES = 12;
    for (let k = 0; k < SLICES; k++) {
      const [x0, x1] = [-R + (k * 2 * R) / SLICES, -R + ((k + 1) * 2 * R) / SLICES];
      const off = (x0 + x1) / 2;
      const y = 3.9 + Math.sqrt(R * R - off * off);
      b.box(x0, y, -Z + 0.9, x1, 9.4, Z - 0.9, ASHLAR, 0.02);
      // (`box` has no underside.)
      b.face([x0, y, -Z + 0.9], [x1, y, -Z + 0.9], [x1, y, Z - 0.9], [x0, y, Z - 0.9], ASHLAR);
    }
    b.box(-X, 9.4, -Z, X, 10.2, Z, MARBLE, 0.02);
    b.box(-X - 0.25, 10.2, -Z - 0.25, X + 0.25, 10.55, Z + 0.25, MARBLE, 0.02);
    b.box(-X + 0.6, 10.55, -Z + 0.7, X - 0.6, 12.2, Z - 0.7, ASHLAR, 0.03);
    b.box(-X + 0.4, 12.2, -Z + 0.5, X - 0.4, 12.5, Z - 0.5, MARBLE, 0.02);
    return;
  }
  const count = Math.round(W / 4);
  if (H > AVENUE_PIECE.way) for (let i = 0; i < count; i++) column(-X + ((i + 0.5) * W) / count, Z - 0.5, 4.8, 0.33);
  b.box(-X, 4.8, Z - 0.9, X, 5.4, Z - 0.1, MARBLE, 0.02);
  b.face([-X, 4.8, Z - 0.9], [X, 4.8, Z - 0.9], [X, 4.8, Z - 0.1], [-X, 4.8, Z - 0.1], MARBLE);
  if (H > 0.95) {
    // The shops, a door each in a wall of dressed stone, and the paving before them.
    b.box(-X, -1, -Z, X, 0.2, Z, PAVING, 0.02);
    b.box(-X, 0.2, -Z, X, 6.1, -Z + 0.4, ASHLAR, 0.03);
    for (let i = 0; i < count; i++) {
      const x = -X + ((i + 0.5) * W) / count;
      b.box(x - 1.15, 0.2, -Z + 0.38, x + 1.15, 3, -Z + 0.46, DARK, 0);
      b.box(x - 1.4, 3, -Z + 0.38, x + 1.4, 3.3, -Z + 0.52, MARBLE, 0.02);
    }
  } else {
    // Where a lane comes in, open behind too, and no paving over the lane's own.
    if (H > AVENUE_PIECE.way) for (let i = 0; i < count; i++) column(-X + ((i + 0.5) * W) / count, -Z + 0.4, 5.5, 0.33);
    b.box(-X, 5.5, -Z, X, 6.1, -Z + 0.8, MARBLE, 0.02);
  }
  b.slope(-X, X, -Z - 0.1, 6.5, Z + 0.35, 5.7, 0.3, TILE);
  // Seen from under it (`slope` has no underside).
  b.face([-X, 6.18, -Z - 0.1], [X, 6.18, -Z - 0.1], [X, 5.38, Z + 0.35], [-X, 5.38, Z + 0.35], RAFTERS);
}

/** A brick wall face with the shallow buttresses of Mesopotamia's great buildings, along the outside of a box. */
function buttresses(b: Builder, x0: number, z0: number, x1: number, z1: number, h: number, step: number, out: number) {
  for (let x = x0 + step / 2; x < x1 - step / 4; x += step) {
    b.box(x - step / 5, 0, z0 - out, x + step / 5, h, z0, STONE, 0.03);
    b.box(x - step / 5, 0, z1, x + step / 5, h, z1 + out, STONE, 0.03);
  }
  for (let z = z0 + step / 2; z < z1 - step / 4; z += step) {
    b.box(x0 - out, 0, z - step / 5, x0, h, z + step / 5, STONE, 0.03);
    b.box(x1, 0, z - step / 5, x1 + out, h, z + step / 5, STONE, 0.03);
  }
}

/**
 * Babilonia's palaces and its great temple: blank brick walls with
 * buttresses, and inside them wings of rooms round several courts, one
 * behind the other (the excavated Southern Palace has a row of five), each
 * wing at its own height; the doors in tall recesses, the main ones framed
 * in blue glazed brick. It was a ring of wall round bare earth.
 */
function brickPalace(b: Builder, W: number, D: number, H: number, courts: number, temple = false) {
  const BLUE = "#2f5f8f";
  const t = Math.min(16, Math.min(W, D) * 0.17);
  const X = W / 2;
  const Z = D / 2;
  const block = (x0: number, z0: number, x1: number, z1: number, h: number) => {
    b.box(x0, 0, z0, x1, h, z1, ASHLAR, 0.04);
    // The roof of beaten earth inside its parapet.
    b.box(x0 + 0.9, h, z0 + 0.9, x1 - 0.9, h + 0.1, z1 - 0.9, ROOF, 0.04);
    b.box(x0, h, z0, x1, h + 1.1, z0 + 0.9, ASHLAR, 0.03);
    b.box(x0, h, z1 - 0.9, x1, h + 1.1, z1, ASHLAR, 0.03);
    b.box(x0, h, z0 + 0.9, x0 + 0.9, h + 1.1, z1 - 0.9, ASHLAR, 0.03);
    b.box(x1 - 0.9, h, z0 + 0.9, x1, h + 1.1, z1 - 0.9, ASHLAR, 0.03);
  };
  // A door in a face at z, looking to `out`.
  const door = (x: number, z: number, out: number, w: number, h: number, frame: string) => {
    const f = (a: number, c: number): [number, number] => [Math.min(z + out * a, z + out * c), Math.max(z + out * a, z + out * c)];
    const [f0, f1] = f(0, 0.3);
    const [d0, d1] = f(0.2, 0.4);
    b.box(x - w, 0, f0, x + w, h + 2, f1, frame, 0.02);
    b.box(x - w / 2, 0, d0, x + w / 2, h, d1, DARK, 0);
  };
  b.box(-X + 1, 0, -Z + 1, X - 1, 0.15, Z - 1, PAVING, 0.03);
  // The long wings, and the cross wings between the courts.
  block(-X, -Z, -X + t, Z, H);
  block(X - t, -Z, X, Z, H);
  const inner = X - t;
  const pitch = (D - t) / courts;
  for (let i = 0; i <= courts; i++) {
    const z0 = -Z + i * pitch;
    const last = i === courts;
    // A temple's holy room stands high at the back, a palace's throne room between its courts.
    const h = temple ? (i === 0 ? H * 1.3 : H * 0.85) : i === 1 ? H * 1.2 : last ? H : H * 0.8;
    block(-inner, z0, inner, z0 + t, h);
    const main = temple ? i === 0 : i === 1;
    if (!last) door(0, z0 + t, 1, main ? 7 : 4, Math.min(h - 3, main ? 9 : 6), main ? BLUE : STONE);
    if (i > 0 && !last) door(0, z0, -1, 4, 6, STONE);
    if (last) door(0, z0, -1, 5, 6, STONE);
    // Doors of the rooms along the court's sides.
    if (last) continue;
    for (const s of [-1, 1])
      for (let z = z0 + t + 5; z < z0 + pitch - 4; z += 8) b.box(Math.min(s * inner, s * (inner - 0.12)), 0, z - 0.9, Math.max(s * inner, s * (inner - 0.12)), 3.2, z + 0.9, DARK, 0);
  }
  buttresses(b, -X, -Z, X, Z, H - 1.2, 7, 0.8);
  // The gate between two towers, its front glazed blue.
  for (const s of [-1, 1]) {
    const [x0, x1] = [Math.min(s * 5, s * 14), Math.max(s * 5, s * 14)];
    b.box(x0, 0, Z - 5, x1, H + 4, Z + 3, ASHLAR, 0.03);
    crenels(b, x0, x1, Z + 2.2, Z + 3, H + 4, ASHLAR);
    crenels(b, x0, x1, Z - 5, Z - 4.2, H + 4, ASHLAR);
    b.box(x0 + 0.8, 2, Z + 3, x1 - 0.8, H + 1, Z + 3.1, BLUE, 0.02);
  }
  door(0, Z, 1, 7, 9, BLUE);
}

/** A palace of courts (metres): its terrace, and its wings (odd places) and courts from front to back and, of its front and back rows of courts, from left to right. `stone`: of hewn stone, with plain walls. */
type CourtsPlan = { terrace: number; deep: number[]; front: number[]; back: number[]; bulls?: boolean; stone?: boolean };
const KINGS_PALACE: CourtsPlan = { terrace: 2.5, deep: [12, 22, 12, 16, 10], front: [10, 74, 10], back: [10, 30, 10, 34, 10] };
const SENAQUERIB: CourtsPlan = { terrace: 6, deep: [18, 64, 22, 74, 20], front: [18, 62, 16, 46, 16, 122, 16, 70, 16, 38, 18], back: [18, 56, 16, 60, 20, 96, 18, 72, 16, 48, 18], bulls: true };
/** On its foundations of some 90 × 180 m, of splendid masonry (Perspicacia «Arqueología»); how its courts lay is ours. */
const SAMARIA: CourtsPlan = { terrace: 1.5, deep: [9, 26, 10, 30, 9], front: [9, 36, 9, 66, 9, 36, 9], back: [9, 28, 9, 44, 9, 30, 9, 27, 9], stone: true };
/**
 * The palaces of Nínive, of mud brick on a terrace faced with stone, their
 * wings of rooms round open courts. Of Senaquerib's the ground plan's size is
 * known, that it was halls, courts and rooms (Perspicacia «Senaquerib»), its
 * bands of glazed brick, blue, orange and red, and the ten winged bulls at its
 * entrance (La Atalaya 15/11/1960 págs. 685-688): here plain blocks of pale alabaster, with
 * no figure cut in them. The layout, the heights and the terrace are ours, and
 * all of the palace of Jonás's day but that there was one (Jonás 3:6).
 */
function courtsPalace(b: Builder, W: number, D: number, H: number, plan: CourtsPlan) {
  const [BRICKS, PARAPET, FACING, ALABASTER] = plan.stone ? ["#b3a78c", "#a99d82", "#a0957c", "#c9c0aa"] : ["#b8956a", "#ae8a60", "#b3a78f", "#ded7c8"];
  const T = plan.terrace;
  const sum = (l: number[]) => l.reduce((a, v) => a + v, 0);
  b.box(-W / 2, 0, -D / 2, W / 2, T, D / 2, FACING, 0.03);
  buttresses(b, -W / 2, -D / 2, W / 2, D / 2, T - 0.6, 12, 0.5);
  const [X, Z] = [sum(plan.front) / 2, sum(plan.deep) / 2];
  // Merlons of two steps, wide below and narrow above.
  const merlons = (x0: number, x1: number, z0: number, z1: number, y: number, every: number) => {
    const alongX = x1 - x0 >= z1 - z0;
    const len = alongX ? x1 - x0 : z1 - z0;
    const n = Math.max(1, Math.round(len / every));
    for (let i = 0; i < n; i++) {
      const m = (alongX ? x0 : z0) + ((i + 0.5) * len) / n;
      for (const [r, a, c] of [[0.75, 0, 0.6], [0.36, 0.6, 1.2]]) {
        if (alongX) b.box(m - r, y + a, z0, m + r, y + c, z1, PARAPET, 0.02);
        else b.box(x0, y + a, m - r, x1, y + c, m + r, PARAPET, 0.02);
      }
    }
  };
  const wing = (x0: number, z0: number, x1: number, z1: number, h: number) => {
    const y = T + h;
    b.box(x0, T - 0.1, z0, x1, y, z1, BRICKS, 0.03);
    b.box(x0 + 0.8, y, z0 + 0.8, x1 - 0.8, y + 0.1, z1 - 0.8, ROOF, 0.04);
    for (const [a, c, e, f] of [[x0, x1, z0, z0 + 0.8], [x0, x1, z1 - 0.8, z1], [x0, x0 + 0.8, z0 + 0.8, z1 - 0.8], [x1 - 0.8, x1, z0 + 0.8, z1 - 0.8]]) b.box(a, y, e, c, y + 1, f, PARAPET, 0.02);
  };
  // The bull's block: its plinth, its body and its raised head, told only by their outline.
  const bull = (x: number, z: number, k: number) => {
    b.box(x - 0.95 * k, T, z - 0.4 * k, x + 0.95 * k, T + 0.35 * k, z + 4.6 * k, ALABASTER, 0.01);
    b.box(x - 0.75 * k, T + 0.35 * k, z - 0.2 * k, x + 0.75 * k, T + 3.1 * k, z + 4 * k, ALABASTER, 0.01);
    b.box(x - 0.6 * k, T + 3.1 * k, z + 2.6 * k, x + 0.6 * k, T + 4.7 * k, z + 4 * k, ALABASTER, 0.01);
  };
  // A door in a wall's face at z, looking to the front.
  const door = (x: number, z: number, w: number, h: number) => {
    b.box(x - w / 2 - 0.8, T, z, x + w / 2 + 0.8, T + h + 0.9, z + 0.25, ALABASTER, 0.01);
    b.box(x - w / 2, T, z + 0.1, x + w / 2, T + h, z + 0.35, DARK, 0);
  };
  const glazed = (x0: number, x1: number, z: number, y: number) => {
    for (const [a, c, hex] of [[0, 0.5, "#3f6f9c"], [0.5, 0.75, "#c98a3c"], [0.75, 1.25, "#3f6f9c"]] as const) b.box(x0, y + a, z, x1, y + c, z + 0.12, hex, 0.01);
  };
  // The outer wings, and the cross wing of the throne between the two rows of courts.
  const zs = [Z];
  for (const v of plan.deep) zs.push(zs[zs.length - 1] - v);
  wing(-X, zs[1], X, zs[0], H * 0.9);
  wing(-X, zs[3], X, zs[2], H * 1.2);
  wing(-X, zs[5], X, zs[4], H);
  // The wings between the courts of each row, some higher, the rooms' doors on the courts.
  for (const [row, near, far] of [[plan.front, zs[1], zs[2]], [plan.back, zs[3], zs[4]]] as const) {
    let x = -X;
    row.forEach((w, i) => {
      if (i % 2 === 0) wing(x, far, x + w, near, i === 0 || i === row.length - 1 ? H : H * (0.72 + 0.1 * ((i * 7) % 4)));
      else {
        b.box(x, T, far, x + w, T + 0.12, near, "#a38c69", 0.03);
        for (let u = 5; u < w - 3; u += 9) b.box(x + u, T, far, x + u + 1.7, T + 3, far + 0.12, DARK, 0);
        for (let v = 6; v < near - far - 4; v += 10)
          for (const [a, c] of [[x, x + 0.12], [x + w - 0.12, x + w]]) b.box(a, T, far + v, c, T + 3, far + v + 1.7, DARK, 0);
      }
      x += w;
    });
  }
  // The outside: blank walls with buttresses, stepped merlons along the top.
  if (!plan.stone) for (const s of [-1, 1]) {
    for (let x = -X + 4; x < X - 3; x += 8) if (s < 0 || Math.abs(x) > 17) b.box(x - 1.4, T, Math.min(s * Z, s * (Z + 0.7)), x + 1.4, T + H * 0.8, Math.max(s * Z, s * (Z + 0.7)), BRICKS, 0.03);
    for (let z = -Z + 4; z < Z - 3; z += 8) b.box(Math.min(s * X, s * (X + 0.7)), T, z - 1.4, Math.max(s * X, s * (X + 0.7)), T + H * 0.85, z + 1.4, BRICKS, 0.03);
  }
  merlons(-X, X, Z - 0.8, Z, T + H * 0.9 + 1, 3);
  merlons(-X, X, -Z, -Z + 0.8, T + H + 1, 5);
  for (const row of [-X, X - 0.8]) merlons(row, row + 0.8, zs[4], zs[1], T + H + 1, 5);
  merlons(-X, X, zs[2] - 0.8, zs[2], T + H * 1.2 + 1, 4);
  // The gate between two towers, and the way up the terrace to it.
  const k = plan.bulls ? 1.15 : 0.7;
  const g = 4 * k;
  for (const s of [-1, 1]) {
    const [x0, x1] = [Math.min(s * g, s * (g + 10 * k)), Math.max(s * g, s * (g + 10 * k))];
    b.box(x0, T - 0.1, Z - 4, x1, T + H * 1.15 + 1, Z + 2.5 * k, BRICKS, 0.03);
    merlons(x0, x1, Z + 2.5 * k - 0.8, Z + 2.5 * k, T + H * 1.15 + 1, 2.4);
    merlons(x0, x1, Z - 4, Z - 3.2, T + H * 1.15 + 1, 2.4);
    if (!plan.bulls) continue;
    glazed(x0 + 0.6, x1 - 0.6, Z + 2.5 * k, T + H * 1.02);
    // Two at the gate, two before each tower; four at the throne's door.
    bull(s * (g + 1.1), Z + 2.2 * k, k);
    bull(s * (g + 7.4), Z + 2.2 * k, k * 0.9);
    bull(s * 5, zs[2], k);
    bull(s * 9, zs[2], k * 0.9);
  }
  door(0, Z, 2 * g - 1.6, plan.bulls ? 7.5 : 4.6);
  door(0, zs[2], plan.bulls ? 6 : 3.4, plan.bulls ? 8 : 4.4);
  if (plan.bulls) {
    bull(-g - 14.5, Z, k * 0.9);
    bull(g + 14.5, Z, k * 0.9);
    glazed(-16, 16, zs[2], T + H * 1.05);
  }
  const STEPS = Math.ceil(T / 0.5);
  for (let i = 0; i < STEPS; i++) b.box(-g - 1, 0, D / 2 - 0.1, g + 1, (T * (i + 1)) / STEPS, D / 2 + (STEPS - i) * 1.1, FACING, 0.02);
}

/** The great buildings with their gate between two towers in the middle of their front (+z). */
export const GATED = new Set(["palacio-babilonia", "palacio-verano", "esagila", "palacio-senaquerib", "palacio-rey-ninive", "palacio-samaria"]);

/** The wall round the ziggurat's precinct, 7 m high, with buttresses and a gate each side. */
function precinctWall(b: Builder, W: number, D: number) {
  const X = W / 2;
  const Z = D / 2;
  const T = 5;
  const [y0, h, gate] = [-4, 7, 5];
  for (const s of [-1, 1])
    for (const k of [-1, 1]) {
      b.box(Math.min(k * gate, k * X), y0, Math.min(s * Z, s * (Z - T)), Math.max(k * gate, k * X), h, Math.max(s * Z, s * (Z - T)), ASHLAR, 0.03);
      b.box(Math.min(s * X, s * (X - T)), y0, Math.min(k * gate, k * (Z - T)), Math.max(s * X, s * (X - T)), h, Math.max(k * gate, k * (Z - T)), ASHLAR, 0.03);
      // A tower each side of every gate.
      b.box(Math.min(k * gate, k * (gate + 7)), y0, Math.min(s * (Z + 1.5), s * (Z - T - 1.5)), Math.max(k * gate, k * (gate + 7)), h + 4, Math.max(s * (Z + 1.5), s * (Z - T - 1.5)), ASHLAR, 0.03);
      b.box(Math.min(s * (X + 1.5), s * (X - T - 1.5)), y0, Math.min(k * gate, k * (gate + 7)), Math.max(s * (X + 1.5), s * (X - T - 1.5)), h + 4, Math.max(k * gate, k * (gate + 7)), ASHLAR, 0.03);
    }
  for (const s of [-1, 1])
    for (let v = 20; v < X - 6; v += 12)
      for (const k of [-1, 1]) {
        b.box(k * v - 1.5, y0, Math.min(s * Z, s * (Z + 0.8)), k * v + 1.5, h - 0.8, Math.max(s * Z, s * (Z + 0.8)), STONE, 0.03);
        b.box(Math.min(s * X, s * (X + 0.8)), y0, k * v - 1.5, Math.max(s * X, s * (X + 0.8)), h - 0.8, k * v + 1.5, STONE, 0.03);
      }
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
  // In stretches of 12 m, so that each knows the ground at its own foot (townMonuments.ts `aFoot`).
  b.prism(outline, -base - 12, H, ASHLAR, inner, 0.03, 12, true);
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
  // Courses of great stones on each face, down to the ground: a darker line
  // every few metres and, here and there, a block of another tone, which
  // still shows from a kilometre away, where the lines are thinner than a
  // pixel. In stretches, as the wall behind them (`aFoot`).
  const faces: [number[], number[], number[]][] = [
    [sw, nw, [0, -1]],
    [ne, se, [0, 1]],
    [se, sw, [-1, 0]],
    [nw, ne, [1, 0]],
  ];
  const ROW = 3.2;
  const tint = new THREE.Color();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [a, c, [ox, oz]] of faces) {
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    /** A patch of the face from `d0` to `d1` along it, `out` from it, facing outward. */
    const patch = (d0: number, d1: number, y0: number, y1: number, out: number, hex: string) => {
      const at = (d: number, y: number) => [a[0] + ((c[0] - a[0]) * d) / len + ox * out, y, a[1] + ((c[1] - a[1]) * d) / len + oz * out];
      const turn = (c[0] - a[0]) * oz - (c[1] - a[1]) * ox > 0;
      if (turn) b.face(at(d0, y0), at(d1, y0), at(d1, y1), at(d0, y1), hex);
      else b.face(at(d1, y0), at(d0, y0), at(d0, y1), at(d1, y1), hex);
    };
    const BLOCK = 5.2;
    for (let i = 0; i * BLOCK * 2 < len; i++) {
      const d0 = i * BLOCK * 2;
      const d1 = Math.min(len, d0 + BLOCK * 2);
      for (let y = H - 9 - ROW, r = 0; y > -base - 2; y -= ROW, r++) {
        patch(d0, d1, y, y + 0.3, 0.2, "#a4987c");
        for (const d of [d0, d0 + BLOCK].map((d) => d + (r % 2 ? 0 : BLOCK / 2))) {
          if (rnd() > 0.34 || d + BLOCK > len) continue;
          const k = rnd() < 0.6 ? 0.85 + rnd() * 0.09 : 1.04 + rnd() * 0.04;
          patch(d, d + BLOCK, y + 0.3, y + ROW, 0.12, `#${tint.set(ASHLAR).multiplyScalar(k).getHexString()}`);
        }
      }
    }
  }
  // The esplanade, paved (Perspicacia; Josefo: with stones of many colours):
  // large slabs of a few near tones, instead of one bare sheet. The slabs
  // are the surface itself, out to the walls, so nothing lies over anything
  // and flickers from afar. At H, where townBuild.ts stands the courts and the
  // people: 20 cm higher, they cut off everybody's feet and the soft shadows.
  const tones = [PAVING, "#cdc2aa", "#c4b9a2", "#c7bca4"];
  b.paved(outline, H, 5, (i, k) => tones[(i * i * 3 + k * 7 + ((i * k) % 5)) % tones.length]);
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
    // With three steps down round it, where the ground falls away.
    for (let i = 0; i < 4; i++) {
      const g = 1.4 + i * 0.6;
      const [a2, c2] = out > 0 ? [a, c + i * 0.6] : [a - i * 0.6, c];
      if (axis === "x") b.box(a2, y - BURIED, along - w / 2 - g, c2, y - i * 0.35, along + w / 2 + g, TREAD, 0.03);
      else b.box(along - w / 2 - g, y - BURIED, a2, along + w / 2 + g, y - i * 0.35, c2, TREAD, 0.03);
    }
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
    // The treads follow the higher side of the hill: a few steeper ones more
    // at the foot, for the side where the ground lies lower.
    const foot = profile(g.high, g.reach);
    for (let i = 1; i <= 7; i++) b.box(S - g.reach - i * 0.45, foot - BURIED, g.z0, S - g.reach - (i - 1) * 0.45, foot + 0.15 - i * 0.35, g.z1, TREAD, 0.03);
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

/** The mount's corners in order round it, how far out rock may lie along the wall from each (m), and where none may: its gates and their steps (rockFoot.ts). */
export function mountFoot(W: number, D: number, shape?: number[]) {
  const wall = mountWalls(W, D, shape);
  const { nw, ne, se, sw } = wall.corners;
  return {
    corners: [nw, ne, se, sw],
    // North, by the Antonia; east, the open side over the Cedrón; south, the
    // Ofel's houses; west, the Tiropeón's street.
    reach: [3.5, 14, 4, 2.5],
    clear: [
      ...HULDA.map((g) => ({ x: wall.S(g.mid), z: (g.z0 + g.z1) / 2, half: (g.z1 - g.z0) / 2 + 2.5 })),
      { x: -181, z: wall.Wst(-181), half: 7 },
      { x: 60, z: wall.Wst(60), half: 7 },
      { x: wall.N(11), z: 11, half: 7 },
      { x: 91, z: wall.E(91), half: 12 },
    ],
  };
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
    // A slice under each tread, so that no gap shows between them.
    const SLICES = Math.round(BAY / TREAD_DEPTH);
    for (let k = 0; k < SLICES; k++) {
      const off = ((k + 0.5) / SLICES - 0.5) * BAY;
      const y = crown - r + Math.sqrt(Math.max(0, r * r - off * off));
      const e = d + ((k + 1) * BAY) / SLICES;
      b.box(X0 - e, y, z0, X0 - d - (k * BAY) / SLICES, height(e) - 1.5, z1, BRIDGE, 0.02);
    }
    const post = Math.min(run, end + POST);
    b.box(X0 - post, deep(post), z0, X0 - end, height(post) - 1.5, z1, BRIDGE, 0.03);
    for (let e = end; e < post - TREAD_DEPTH - 1e-6; e += TREAD_DEPTH) b.box(X0 - e - TREAD_DEPTH, height(post) - 1.5, z0, X0 - e, height(e + TREAD_DEPTH) - 1.5, z1, BRIDGE, 0.02);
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
 * the town to keep houses off (townBuild.ts); `gates`, where the west gates'
 * streets start; `tops`, how high people stand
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
  // Where a street comes up to a gate at the ground, by its sill, 5 m out: Barclay's and Warren's.
  const gates = [-181, 60].map((x) => [x, wall.Wst(x) - 5]);
  return { boxes, tops, gates };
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
// The road over the ground it runs on (m): enough that the hill, which is not
// level across it, doesn't come through.
const ROAD_OVER = 1.6;
/** The road's height `out` metres west of the wall, `deck` high there. */
const wilsonRoad = (deck: number, out: number) => {
  const { LEVEL, LANDS } = WILSON;
  if (out >= LANDS) return wilsonGround(out) + ROAD_OVER;
  const k = Math.max(0, (out - LEVEL) / (LANDS - LEVEL));
  return deck + (wilsonGround(LANDS) + ROAD_OVER - deck) * k;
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
  // Its end, square: a pier at each parapet, and steps down to the street.
  const last = wall - end;
  const y = road(end);
  for (const x of [X0 - 0.3, X1 - 1.3]) b.box(x, y - BURIED, last - 0.8, x + 1.6, y + 1.7, last + 0.8, BRIDGE, 0.02);
  for (let i = 0; i < 8; i++) b.box(X0 + 1.3, y - BURIED, last - (i + 1) * 0.6, X1 - 1.3, y - (i + 1) * 0.35, last - i * 0.6, TREAD, 0.03);
}

/**
 * What one sees looking up under a portico's roof. The boxes have no
 * underside, and from among the columns the roof was not there: the sky was.
 * Drawn as wood, which is a guess: no source was looked up for it.
 */
function ceiling(b: Builder, x0: number, z0: number, x1: number, z1: number, y: number) {
  b.face([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], "#66594c");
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
    ceiling(b, -W / 2, -D / 2 + 1.2, W / 2, -D / 4, H);
    ceiling(b, -W / 2, -D / 4, W / 2, D / 4, H * 1.25);
    ceiling(b, -W / 2, D / 4, W / 2, D / 2, H);
  } else {
    b.box(-W / 2 - 0.2, H, -D / 2, W / 2 + 0.2, H + 0.8, D / 2 + 0.3, ROOF);
    ceiling(b, -W / 2 - 0.2, -D / 2 + 1.2, W / 2 + 0.2, D / 2 + 0.3, H);
  }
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
  // Posts along it, and the warning stones by its openings (Perspicacia «Templo»; Hechos 21:28).
  for (const s of [-1, 1]) {
    for (let x = -W / 2; x <= W / 2; x += 5) if (s < 0 || Math.abs(x) > 4) b.box(x - 0.25, 0, s * (D / 2 - 0.2) - 0.25, x + 0.25, h + 0.3, s * (D / 2 - 0.2) + 0.25, "#ddd3bb", 0.02);
    for (let z = -D / 2 + 5; z < D / 2; z += 5) b.box(s * (W / 2 - 0.2) - 0.25, 0, z - 0.25, s * (W / 2 - 0.2) + 0.25, h + 0.3, z + 0.25, "#ddd3bb", 0.02);
    b.box(s * 5 - 0.45, 0, D / 2, s * 5 + 0.45, 1.7, D / 2 + 0.25, "#f4f0e6", 0.01);
  }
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
  // Herodes' temple courts stand one above the other.
  const level = COURT_LEVEL[id] ?? 0;
  const lift = (base > 0.3 ? base : 0) + (level && level + SUNK - COURT_PAVING);
  if (level) courtBase(b, W, D, lift, id === "patio-mujeres");
  else if (base > 0.3 && !(id === "monte-templo" && shape)) b.box(-W / 2, 0, -D / 2, W / 2, base, D / 2, STONE, 0.04);
  const on = top;
  // The works of cities without a plan have a file of their own.
  const work = cityWork(id);
  if (work) work(on, W, D, H);
  else if (id === "monte-templo") templeMount(on, W, D, H, shape, base > 0.3 ? base : 0);
  else if (id === "portico-real") stoa(on, W, D, H, 4);
  else if (id.startsWith("portico-salomon") || id.startsWith("porticos")) stoa(on, W, D, H, 2);
  else if (id === "portico-columnas") stoa(on, W, D, H, 2);
  else if (id === "soreg") soreg(on, W, D);
  else if (id === "patio-mujeres" || id === "patios-israel-sacerdotes") templeCourt(on, W, D, H, id === "patio-mujeres");
  else if (id === "recinto-etemenanki") precinctFloor(on, W, D, H);
  else if (id === "via-procesional") pavedWay(on, W, D);
  else if (AVENUES.has(id)) avenue(on, W, D, H);
  else if (id === "cerca-etemenanki") {
    precinctWall(on, W, D);
    precinctRooms(on, W, D);
  }
  else if (id === "palacio-babilonia" || id === "palacio-verano") brickPalace(on, W, D, H, 3);
  else if (id === "esagila") brickPalace(on, W, D, H, 2, true);
  else if (id === "palacio-senaquerib") courtsPalace(on, W, D, H, SENAQUERIB);
  else if (id === "palacio-rey-ninive") courtsPalace(on, W, D, H, KINGS_PALACE);
  else if (id === "palacio-samaria") courtsPalace(on, W, D, H, SAMARIA);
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
  return yield* mergeLifted(b, top, lift, BUILT_OF.get(id));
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
