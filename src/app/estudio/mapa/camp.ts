// Israel's camp in the wilderness, at its real size: some three million
// people (Perspicacia «Campamento») in about 300,000 goat-hair tents, laid
// out as Números 2-3 orders it once the tabernacle stood (1512 a.E.C.): the
// tabernacle in its court in the middle, the Levites round it (Moisés,
// Aarón and the priests east, Cohat south, Guersón west, Merarí north), and
// the twelve tribes beyond in four divisions of three, each by its banner.
// Before the tabernacle (1513) the tribes camp in looser clusters. The
// research is in ~/trivia-research-cache/research/stories/camp.md.
//
// Where: each stop has a mask of the ground flat and dry enough for tents,
// worked out once from the terrain (scripts/build-camp-sites.mjs), so the
// camp follows the land (at Sinaí it fills the plain of er-Raha and the wadi
// floors around it) and is laid out the same way whatever tiles are loaded.
//
// Drawing: far too many tents for the model layer (models.ts), so the camp
// draws itself, by distance:
// - beyond ~5 km, each square kilometre is a few hundred dark ridges, one
//   for each run of tents along a row;
// - nearer, each tent is a small ridge (4 triangles);
// - within a few hundred metres, a tent in code (34 triangles);
// - the nearest few dozen are the Meshy tent, with the people walking the
//   lanes (crowd.ts), the flocks in their folds, the tabernacle and the
//   carts going to the model layer like any other copies.
// Each layer is an instanced mesh per block, written once and culled whole,
// so a frame costs a loop over a few hundred blocks.
import * as THREE from "three";
import siteData from "@/data/camp-sites.json";
import { METER } from "./units";
import type { ModelInstance } from "./models";
import type { Vfx } from "./vfx";
import { createCrowd, type Poi } from "./crowd";
import { dressOf } from "./cityProfiles";
import { sunAt } from "./sky";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";

type LatLon = [number, number];
type Site = { name: string; nominal: LatLon; center: LatLon; origin: LatLon; cell: LatLon; w: number; h: number; flat: string; source: string };
const SITES = (siteData as unknown as { sites: Record<string, Site> }).sites;

// --- Who camps where (Números 1-3, 26) -----------------------------------------

/** Sides of the camp: east, south, west, north. As (east, south) steps. */
const SIDES: [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
// The dyes of the tabernacle's cloths (Éxodo 26:1, 31): blue, reddish
// purple, scarlet, and undyed linen. The Bible doesn't say what the banners
// looked like (Perspicacia «Campamento»), so they are plain cloths in two of
// these, with no emblems.
const DYE = { blue: "#2c4a86", purple: "#6a2c5a", scarlet: "#a8282c", linen: "#e8dfc8" };
type Tribe = { name: string; side: number; men: [number, number]; flag: [string, string] };
// Each side lists the tribe on one flank, the leading tribe in the middle and
// the other flank (Números 2:3-31). Men of twenty and up at the census of
// Sinaí (Números 1) and of the plains of Moab (Números 26).
const TRIBES: Tribe[] = [
  { name: "Isacar", side: 0, men: [54400, 64300], flag: [DYE.blue, DYE.linen] },
  { name: "Judá", side: 0, men: [74600, 76500], flag: [DYE.scarlet, DYE.linen] },
  { name: "Zabulón", side: 0, men: [57400, 60500], flag: [DYE.purple, DYE.linen] },
  { name: "Simeón", side: 1, men: [59300, 22200], flag: [DYE.linen, DYE.blue] },
  { name: "Rubén", side: 1, men: [46500, 43730], flag: [DYE.scarlet, DYE.blue] },
  { name: "Gad", side: 1, men: [45650, 40500], flag: [DYE.purple, DYE.blue] },
  { name: "Manasés", side: 2, men: [32200, 52700], flag: [DYE.linen, DYE.purple] },
  { name: "Efraín", side: 2, men: [40500, 32500], flag: [DYE.blue, DYE.purple] },
  { name: "Benjamín", side: 2, men: [35400, 45600], flag: [DYE.scarlet, DYE.purple] },
  { name: "Aser", side: 3, men: [41500, 53400], flag: [DYE.linen, DYE.scarlet] },
  { name: "Dan", side: 3, men: [62700, 64400], flag: [DYE.blue, DYE.scarlet] },
  { name: "Neftalí", side: 3, men: [53400, 45400], flag: [DYE.purple, DYE.scarlet] },
];
const LEADS = new Set(["Judá", "Rubén", "Efraín", "Dan"]);
/**
 * The order of the march (Números 10:14-28), for the story of the camp
 * setting out (tales.ts): each division's tribes as they went, the Levites
 * carrying the tabernacle after Judá's (Guersón and Merarí, with the carts,
 * 7:6-8) and the holy things after Rubén's (Cohat).
 */
export const MARCH_ORDER: { tribes: { name: string; flag: [string, string] }[]; levites?: "carts" | "holy" }[] = (
  [
    [["Judá", "Isacar", "Zabulón"], "carts"],
    [["Rubén", "Simeón", "Gad"], "holy"],
    [["Efraín", "Manasés", "Benjamín"]],
    [["Dan", "Aser", "Neftalí"]],
  ] as [string[], ("carts" | "holy")?][]
).map(([names, levites]) => ({ tribes: names.map((n) => TRIBES.find((t) => t.name === n)!).map((t) => ({ name: t.name, flag: t.flag })), levites }));
// The Levites (males from a month old, Números 3:22, 28, 34, 39), round the
// court: Moisés, Aarón and his sons before its entrance on the east (3:38).
const LEVITES = [
  { name: "Moisés, Aarón y los sacerdotes", side: 0, males: 0, tents: 24 },
  { name: "cohatitas", side: 1, males: 8600, tents: 0 },
  { name: "guersonitas", side: 2, males: 7500, tents: 0 },
  { name: "meraritas", side: 3, males: 6200, tents: 0 },
];
// "Quizás más de 3.000.000 de personas" (Perspicacia «Campamento»). About
// ten to a tent (an extended family under one goat-hair tent) is our own
// reckoning; at ~150 m² a tent the camp comes to some 8 km across, as in
// the plains of Moab, "from Bet-jesimot to Abel-sitim" (Números 33:49).
const PEOPLE = 3_000_000;
const PER_TENT = 10;
// The twelve sons of Jacob, for the camp before the order of Números 2
// (Leví still among them, José as one).
const SONS = ["Rubén", "Simeón", "Leví", "Judá", "Isacar", "Zabulón", "Dan", "Neftalí", "Gad", "Aser", "José", "Benjamín"];

/** A stay of the camp: where, in which years of the timeline, and on which steps of the Éxodo. */
type Stay = {
  id: string;
  site: string;
  /** Years of the timeline that show it. */
  years: number[];
  /** Steps of a journey (their place and year) that show it. */
  story: { place: string; year: number }[];
  /** Numbers 2's order (with the tabernacle) from this year on; before it, the looser camp. */
  orderFrom: number;
  /** Which census: the second (Números 26) from this year on. */
  censusFrom: number;
  /** Manna on the ground in the mornings (Éxodo 16:35; Josué 5:12). */
  manna: boolean;
  /** Moisés' tent of meeting outside the camp, toward this point (Éxodo 33:7). */
  meeting?: LatLon;
};
const STAYS: Stay[] = [
  // The first stops (Éxodo 12:37; 15:23, 27): before the manna (Éxodo 16:1, 4).
  { id: "sucot", site: "sucot-egipto", years: [], story: [{ place: "sucot-egipto", year: -1513 }], orderFrom: Infinity, censusFrom: Infinity, manna: false },
  { id: "mara", site: "mara", years: [], story: [{ place: "mara", year: -1513 }], orderFrom: Infinity, censusFrom: Infinity, manna: false },
  { id: "elim", site: "elim", years: [], story: [{ place: "elim", year: -1513 }], orderFrom: Infinity, censusFrom: Infinity, manna: false },
  // Before the mountain from the third month of 1513 to the 20th of the
  // second month of 1512 (Éxodo 19:1, 2; Números 10:11); the tabernacle set up
  // on the first day of 1512 (Éxodo 40:17). Moisés' tent of meeting outside
  // the camp, toward Ras Safsafa (Éxodo 33:7; Perspicacia «Sinaí»).
  { id: "sinai", site: "sinai", years: [-1513, -1512], story: [{ place: "sinai", year: -1513 }, { place: "sinai", year: -1512 }], orderFrom: -1512, censusFrom: Infinity, manna: true, meeting: [28.553, 33.962] },
  // Cadés: the spies (1512), "many days" there (Deuteronomio 1:46), and back
  // in the first month of the 40th year (Números 20:1). The 38 years between
  // are left empty: their stops (Números 33:18-36) can't be placed.
  { id: "cades", site: "cades", years: [-1511, -1474], story: [{ place: "cades", year: -1512 }], orderFrom: -1512, censusFrom: -1474, manna: true },
  { id: "hor", site: "hor", years: [], story: [{ place: "hor", year: -1474 }], orderFrom: -1512, censusFrom: -1474, manna: true },
  // The plains of Moab, from Bet-Jesimot to Abel-Sitim (Números 33:49), where
  // Moisés died (Deuteronomio 34:1, 8).
  { id: "moab", site: "llanuras-de-moab", years: [-1473], story: [{ place: "nebo", year: -1473 }], orderFrom: -1512, censusFrom: -1474, manna: true },
  // Guilgal, from the 10th of the first month (Josué 4:19), the camp of the
  // conquest (Josué 10:15, 43; 14:6) until the tent of meeting went to Siló
  // (Josué 18:1). The manna stopped there (Josué 5:12).
  { id: "guilgal", site: "guilgal", years: [-1472, -1471, -1470, -1469, -1468], story: [{ place: "jerico", year: -1473 }, { place: "gabaon", year: -1473 }], orderFrom: -1512, censusFrom: -1474, manna: false },
];

// --- The layout --------------------------------------------------------------

// Tents on a grid: a slot every 12 m (an 8 × 6 m tent with its ropes), a
// lane of 8 m more every 8 slots (the "ways across" of Perspicacia
// «Campamento», after Josefo).
const PITCH = 12;
const BLOCK = 8;
const LANE = 8;
const slotPos = (k: number) => (k === 0 ? 0 : Math.sign(k) * (Math.abs(k) * PITCH + Math.floor((Math.abs(k) - 1) / BLOCK) * LANE));
const MAX_RING = 900; // ~11 km out
// The court, 100 × 50 codos (44.5 × 22.2 m, Éxodo 27:9-18; Perspicacia «Tabernáculo»).
const COURT: [number, number] = [44.5, 22.2];
// 2,000 codos (Josué 3:4): the space some commentators suppose between the
// tribes and the tabernacle (Perspicacia «Campamento»). Kept where the ground
// is open enough; at Sinaí the tribes start right after the Levites.
const GAP = 890;
const BIG_CHUNK = 1000;
const CELL = 250;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

type Layout = {
  key: string;
  stay: Stay;
  ordered: boolean;
  /** World position of the centre (the tabernacle). */
  cx: number;
  cz: number;
  n: number;
  /** Each tent: where (world metres from the centre, east and south), facing, look, slot. */
  e: Float32Array;
  s: Float32Array;
  yaw: Float32Array;
  tone: Uint8Array;
  size: Float32Array;
  si: Int16Array;
  sj: Int16Array;
  tribe: Int8Array;
  /** The tents of each block and cell, by key. */
  chunks: Map<string, number[]>;
  cells: Map<string, number[]>;
  banners: { e: number; s: number; tribe: number; lead: boolean }[];
  pens: { e: number; s: number; yaw: number; big: boolean }[];
  meeting: [number, number] | null;
  pillar: [number, number];
  people: number;
  wanted: number;
  fitted: number;
  sides: { name: string; e: number; s: number; tents: number }[];
  occupied: { e0: number; s0: number; w: number; h: number; bits: Uint8Array };
};

function decodeBits(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const keyOf = (e: number, s: number, size: number) => `${Math.floor(e / size)},${Math.floor(s / size)}`;

/**
 * Lays out a stay in steps of a few milliseconds (frameWork.ts): Sinaí's
 * camp in one go took ~0.45 s on the Mac, a frozen picture when a step of
 * the Éxodo started. A step ends once 3 ms are used.
 */
function* layoutSteps(stay: Stay, year: number, centre: (lat: number, lon: number) => [number, number], perMeter: { lat: number; lon: number }): Generator<unknown, Layout, undefined> {
  let since = performance.now();
  let count = 0;
  // Checked every 1,024 slots, so the clock is read rarely.
  const due = () => (++count & 1023) === 0 && performance.now() - since > 3;
  const resumed = () => {
    since = performance.now();
  };
  const site = SITES[stay.site];
  const bits = decodeBits(site.flat);
  const [clat, clon] = site.center;
  const flat = (e: number, s: number) => {
    const lat = clat + s * perMeter.lat;
    const lon = clon + e * perMeter.lon;
    const r = Math.floor((site.origin[0] - lat) / site.cell[0]);
    const c = Math.floor((lon - site.origin[1]) / site.cell[1]);
    if (r < 0 || c < 0 || r >= site.h || c >= site.w) return false;
    const i = r * site.w + c;
    return ((bits[i >> 3] >> (i & 7)) & 1) === 1;
  };
  const ordered = year >= stay.orderFrom;
  const census = year >= stay.censusFrom ? 1 : 0;
  const random = rng([...stay.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) + (ordered ? 1 : 0));
  const [cx, cz] = centre(clat, clon);
  const list = { e: [] as number[], s: [] as number[], yaw: [] as number[], tone: [] as number[], size: [] as number[], si: [] as number[], sj: [] as number[], tribe: [] as number[] };
  const tone = () => {
    const r = random();
    return r < 0.06 ? 6 : Math.floor(random() * 6);
  };
  const add = (i: number, j: number, yaw: number, tribe: number, size = 1, jitter = 0) => {
    list.e.push(slotPos(i) + (jitter ? (random() - 0.5) * jitter : 0));
    list.s.push(slotPos(j) + (jitter ? (random() - 0.5) * jitter : 0));
    list.yaw.push(yaw);
    list.tone.push(tone());
    list.size.push(size);
    list.si.push(i);
    list.sj.push(j);
    list.tribe.push(tribe);
  };
  // Facing the middle of the camp (Números 2:2): toward the tabernacle.
  const FACE = [-Math.PI / 2, Math.PI, Math.PI / 2, 0];
  const sideOf = (i: number, j: number) => (Math.abs(i) > Math.abs(j) ? (i > 0 ? 0 : 2) : j > 0 ? 1 : 3);
  const banners: Layout["banners"] = [];
  const pens: Layout["pens"] = [];
  const sides: Layout["sides"] = [];
  const men = TRIBES.reduce((a, t) => a + t.men[census], 0);
  let wanted = 0;
  // Ring k's 8k slots in a fixed order (rows -k and k pairwise, then the
  // columns -k and k between them), by index: no array made per slot.
  let ri = 0;
  let rj = 0;
  const ringAt = (k: number, p: number) => {
    const top = 2 * (2 * k + 1);
    if (p < top) {
      ri = -k + (p >> 1);
      rj = p & 1 ? k : -k;
    } else {
      const q = p - top;
      rj = -k + 1 + (q >> 1);
      ri = q & 1 ? k : -k;
    }
  };
  const dist = (i: number, j: number) => Math.max(Math.abs(slotPos(i)), Math.abs(slotPos(j)));
  // Moisés' tent of meeting "outside the camp, at a distance" (Éxodo 33:7):
  // on the nearest flat ground toward the mountain, the tents kept clear of it.
  let meeting: [number, number] | null = null;
  if (!ordered && stay.meeting) {
    const [tx, tz] = centre(...stay.meeting);
    const te = (tx - cx) / METER;
    const ts = (tz - cz) / METER;
    for (let r = 0; r < 4000 && !meeting; r += 25)
      for (let a = 0; a < 24 && !meeting; a++) {
        const pe = te + Math.cos((a / 24) * Math.PI * 2) * r;
        const ps = ts + Math.sin((a / 24) * Math.PI * 2) * r;
        if (flat(pe, ps) && flat(pe + 20, ps) && flat(pe - 20, ps) && flat(pe, ps + 20) && flat(pe, ps - 20)) meeting = [pe, ps];
      }
  }
  if (ordered) {
    // The Levites, ring by ring from the court out, each family on its side.
    const levTents = LEVITES.map((l) => l.tents || Math.round((l.males * (census ? 23000 / 22000 : 1) * 2) / PER_TENT));
    const levLeft = [...levTents];
    wanted += levTents.reduce((a, b) => a + b, 0);
    let levOuter = 0;
    const clear = Math.max(...COURT) / 2 + 22;
    for (let k = 1; k < MAX_RING && levLeft.some((x) => x > 0); k++)
      for (let p = 0; p < 8 * k; p++) {
        if (due()) {
          yield "levites";
          resumed();
        }
        ringAt(k, p);
        const i = ri;
        const j = rj;
        if (Math.abs(i) === Math.abs(j)) continue;
        const d = dist(i, j);
        if (d < clear) continue;
        const side = sideOf(i, j);
        if (levLeft[side] <= 0 || !flat(slotPos(i), slotPos(j))) continue;
        levLeft[side]--;
        // Moisés' and Aarón's households under larger tents.
        add(i, j, FACE[side] + (random() - 0.5) * 0.1, -1 - side, side === 0 ? 1.35 : 1, 1.2);
        levOuter = Math.max(levOuter, d);
      }
    // The tribes: beyond 2,000 codos where the ground is open, else just
    // past the Levites.
    let open = 0;
    let all = 0;
    for (let k = 1; slotPos(k) < GAP; k += 3)
      for (let p = 0; p < 8 * k; p++) {
        if (due()) {
          yield "open ground";
          resumed();
        }
        ringAt(k, p);
        all++;
        if (flat(slotPos(ri), slotPos(rj))) open++;
      }
    const start = open / all > 0.8 ? GAP : levOuter + 60;
    const sideTents = SIDES.map((_, side) => TRIBES.filter((t) => t.side === side).reduce((a, t) => a + Math.round(((PEOPLE - 22000 * 2) * t.men[census]) / men / PER_TENT), 0));
    wanted += sideTents.reduce((a, b) => a + b, 0);
    const left = [...sideTents];
    const bySide: [number, number][][] = SIDES.map(() => []);
    for (let k = 1; k < MAX_RING && left.some((x) => x > 0); k++)
      for (let p = 0; p < 8 * k; p++) {
        if (due()) {
          yield "tribes";
          resumed();
        }
        ringAt(k, p);
        const i = ri;
        const j = rj;
        if (Math.abs(i) === Math.abs(j)) continue;
        if (dist(i, j) < start) continue;
        const side = sideOf(i, j);
        if (left[side] <= 0 || !flat(slotPos(i), slotPos(j))) continue;
        left[side]--;
        bySide[side].push([i, j]);
      }
    // Within a side, the three tribes side by side: one flank, the leading
    // tribe, the other flank (by the angle from the middle).
    for (let side = 0; side < bySide.length; side++) {
      const slots = bySide[side];
      const [dx, dz] = SIDES[side];
      const across = (i: number, j: number) => Math.atan2(dx ? j * dx : -i * dz, dx ? i * dx : j * dz);
      // Sorted by angle: a stable merge sort in steps, so the same order as
      // Array.prototype.sort comparing the angles (stable too), without one
      // ~45 ms step for a side's ~75,000 slots.
      const angle = new Float64Array(slots.length);
      for (let q = 0; q < slots.length; q++) angle[q] = across(slots[q][0], slots[q][1]);
      let order = new Uint32Array(slots.length).map((_, q) => q);
      let spare = new Uint32Array(slots.length);
      for (let width = 1; width < slots.length; width *= 2) {
        for (let lo = 0; lo < slots.length; lo += 2 * width) {
          const mid = Math.min(lo + width, slots.length);
          const hi = Math.min(lo + 2 * width, slots.length);
          let a = lo;
          let b = mid;
          for (let k = lo; k < hi; k++) {
            if (due()) {
              yield "side sorted";
              resumed();
            }
            spare[k] = a < mid && (b >= hi || angle[order[a]] <= angle[order[b]]) ? order[a++] : order[b++];
          }
        }
        [order, spare] = [spare, order];
      }
      const sorted = Array.from(order, (q) => slots[q]);
      for (let q = 0; q < slots.length; q++) slots[q] = sorted[q];
      const tribes = TRIBES.map((t, k) => [t, k] as const).filter(([t]) => t.side === side);
      const total = tribes.reduce((a, [t]) => a + t.men[census], 0);
      let at = 0;
      let sumE = 0;
      let sumS = 0;
      for (let n = 0; n < tribes.length; n++) {
        const [t, k] = tribes[n];
        const count = n === tribes.length - 1 ? slots.length - at : Math.round((slots.length * t.men[census]) / total);
        let front: [number, number] | null = null;
        let frontD = Infinity;
        for (let q = at; q < at + count; q++) {
          if (due()) {
            yield "tribe's tents";
            resumed();
          }
          const [i, j] = slots[q];
          // A fold for the family's sheep and goats now and then (Éxodo 12:38).
          if (random() < 0.02) pens.push({ e: slotPos(i), s: slotPos(j), yaw: random() * 6.28, big: false });
          else add(i, j, FACE[side] + (random() - 0.5) * 0.12, k, 1, 1.6);
          sumE += slotPos(i);
          sumS += slotPos(j);
          const d = dist(i, j);
          // The banner of the tribe before its tents, toward the tabernacle.
          const mid = Math.abs(across(i, j) - across(slots[at + (count >> 1)][0], slots[at + (count >> 1)][1]));
          if (d + mid * 4000 < frontD) {
            frontD = d + mid * 4000;
            front = [i, j];
          }
        }
        if (front) banners.push({ e: slotPos(front[0]) - dx * 16, s: slotPos(front[1]) - dz * 16, tribe: k, lead: LEADS.has(t.name) });
        at += count;
      }
      sides.push({ name: TRIBES.find((t) => t.side === side && LEADS.has(t.name))!.name, e: sumE / Math.max(1, slots.length), s: sumS / Math.max(1, slots.length), tents: slots.length });
      yield "side done";
      resumed();
    }
    // The great folds of the tribes rich in cattle at the edges (Números 32:1).
    for (const side of [1, 2]) {
      const [dx, dz] = SIDES[side];
      for (let n = 0; n < 40; n++) {
        const slots = bySide[side];
        if (!slots.length) break;
        const [i, j] = slots[slots.length - 1 - Math.floor(random() * Math.min(slots.length, 4000))];
        pens.push({ e: slotPos(i) + dx * 30, s: slotPos(j) + dz * 30, yaw: random() * 6.28, big: true });
      }
    }
  } else {
    // Before the order of Números 2: each son of Jacob's house in its own
    // part of a rough ring, the tents less regular.
    const counts = SONS.map((name) => {
      if (name === "Leví") return 22000 * 2;
      if (name === "José") return ((TRIBES[6].men[0] + TRIBES[7].men[0]) * (PEOPLE - 44000)) / men;
      return (TRIBES.find((t) => t.name === name)!.men[0] * (PEOPLE - 44000)) / men;
    }).map((p) => Math.round(p / PER_TENT));
    wanted = counts.reduce((a, b) => a + b, 0);
    const total = wanted;
    const turn = random() * Math.PI * 2;
    const edges: number[] = [];
    let acc = 0;
    for (const c of counts) edges.push((acc += c) / total);
    const left = [...counts];
    for (let k = 4; k < MAX_RING && left.some((x) => x > 0); k++)
      for (let p = 0; p < 8 * k; p++) {
        if (due()) {
          yield "loose camp";
          resumed();
        }
        ringAt(k, p);
        const i = ri;
        const j = rj;
        const e = slotPos(i);
        const s = slotPos(j);
        if (random() < 0.1 || !flat(e, s)) continue;
        if (meeting && Math.hypot(e - meeting[0], s - meeting[1]) < 250) continue;
        const a = (((Math.atan2(s, e) + turn) / (Math.PI * 2)) % 1 + 1) % 1;
        const son = edges.findIndex((x) => a < x);
        if (son < 0 || left[son] <= 0) continue;
        left[son]--;
        // Facing more or less the middle.
        add(i, j, Math.atan2(-e, -s) + (random() - 0.5) * 0.8, son, son === 2 && k < 8 ? 1.3 : 1, 5);
        if (random() < 0.015) pens.push({ e: e + (random() - 0.5) * 20, s: s + (random() - 0.5) * 20, yaw: random() * 6.28, big: random() < 0.3 });
      }
  }
  const n = list.e.length;
  const e = new Float32Array(list.e);
  const s = new Float32Array(list.s);
  // The pillar: over the Most Holy, at the west end of the tent (Perspicacia
  // «Nube»), or before the tent of meeting, or over the camp on the move.
  const pillar: [number, number] = ordered ? [-COURT[0] / 2 + 6.5, 0] : meeting ? [meeting[0] + 12, meeting[1]] : [0, -40];
  const chunks = new Map<string, number[]>();
  const cells = new Map<string, number[]>();
  let e0 = Infinity;
  let s0 = Infinity;
  let e1 = -Infinity;
  let s1 = -Infinity;
  for (let k = 0; k < n; k++) {
    if (due()) {
      yield "blocks";
      resumed();
    }
    for (const [map, size] of [
      [chunks, BIG_CHUNK],
      [cells, CELL],
    ] as const) {
      const key = keyOf(e[k], s[k], size);
      const l = map.get(key);
      if (l) l.push(k);
      else map.set(key, [k]);
    }
    e0 = Math.min(e0, e[k]);
    s0 = Math.min(s0, s[k]);
    e1 = Math.max(e1, e[k]);
    s1 = Math.max(s1, s[k]);
  }
  // Where the camp stands (25 m cells), so no trees or grass grow among the tents.
  const OCC = 25;
  e0 -= 30;
  s0 -= 30;
  const w = Math.max(1, Math.ceil((e1 + 30 - e0) / OCC));
  const h = Math.max(1, Math.ceil((s1 + 30 - s0) / OCC));
  const occ = new Uint8Array(w * h);
  const mark = (pe: number, ps: number, r: number) => {
    for (let a = Math.floor((pe - r - e0) / OCC); a <= Math.floor((pe + r - e0) / OCC); a++)
      for (let b = Math.floor((ps - r - s0) / OCC); b <= Math.floor((ps + r - s0) / OCC); b++) if (a >= 0 && b >= 0 && a < w && b < h) occ[b * w + a] = 1;
  };
  for (let k = 0; k < n; k++) {
    if (due()) {
      yield "occupied";
      resumed();
    }
    mark(e[k], s[k], 6);
  }
  if (ordered) mark(0, 0, 40);
  if (meeting) mark(meeting[0], meeting[1], 20);
  return {
    key: `${stay.id}:${ordered ? 1 : 0}:${census}`,
    stay,
    ordered,
    cx,
    cz,
    n,
    e,
    s,
    yaw: new Float32Array(list.yaw),
    tone: new Uint8Array(list.tone),
    size: new Float32Array(list.size),
    si: new Int16Array(list.si),
    sj: new Int16Array(list.sj),
    tribe: new Int8Array(list.tribe),
    chunks,
    cells,
    banners,
    pens,
    meeting,
    pillar,
    people: n * PER_TENT,
    wanted,
    fitted: n,
    sides,
    occupied: { e0, s0, w, h, bits: occ },
  };
}

// --- Shapes ----------------------------------------------------------------

/** Triangles (x, y, z in metres, front toward +z) with a colour each, into a geometry. */
function shape(tris: [number, number, number][][], colors: string[]) {
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  tris.forEach((t, k) => {
    c.set(colors[k]);
    for (const p of t) {
      pos.push(...p);
      col.push(c.r, c.g, c.b);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const quad = (a: number[], b: number[], c: number[], d: number[]) => [a, b, c, a, c, d].reduce<[number, number, number][][]>((out, p, i) => (i % 3 ? out[out.length - 1].push(p as [number, number, number]) : out.push([p as [number, number, number]]), out), []);

// Goat-hair tents (Perspicacia «Tienda»): black cloth on poles of 1.5-2 m,
// the tallest in the middle, the roof sagging between them, the sides closed
// with cloths and the front open.
function midTent() {
  const hair = "#ffffff";
  const cloth = "#a8a8a8";
  const inside = "#3a3a3a";
  // Three poles along the ridge, the cloth sagging between them (as the Meshy tent).
  const xs = [-4, -2.6, -1.3, 0, 1.3, 2.6, 4];
  const ridge = [1.7, 2.3, 1.95, 2.35, 1.95, 2.3, 1.7];
  const back = 1.1;
  const front = 1.5;
  const tris: [number, number, number][][] = [];
  const cols: string[] = [];
  const push = (q: [number, number, number][][], color: string) => {
    for (const t of q) {
      tris.push(t);
      cols.push(color);
    }
  };
  for (let k = 0; k < xs.length - 1; k++) {
    // Back slope, front slope.
    push(quad([xs[k], back, -3], [xs[k + 1], back, -3], [xs[k + 1], ridge[k + 1], 0], [xs[k], ridge[k], 0]), hair);
    push(quad([xs[k], ridge[k], 0], [xs[k + 1], ridge[k + 1], 0], [xs[k + 1], front, 3], [xs[k], front, 3]), hair);
  }
  // The back cloth to the ground, and the side cloths.
  push(quad([4, 0, -3], [-4, 0, -3], [-4, back, -3], [4, back, -3]), cloth);
  for (const x of [-4, 4]) {
    const flip = x < 0;
    const pts: [number, number, number][] = [
      [x, 0, -3],
      [x, 0, 3],
      [x, front, 3],
      [x, ridge[flip ? 0 : xs.length - 1], 0],
      [x, back, -3],
    ];
    for (const [a, b, c] of [
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 4],
    ]) {
      tris.push(flip ? [pts[a], pts[b], pts[c]] : [pts[a], pts[c], pts[b]]);
      cols.push(cloth);
    }
  }
  // The shade inside the open front.
  push(quad([-3.9, 0, 1.2], [3.9, 0, 1.2], [3.9, 2.1, 1.2], [-3.9, 2.1, 1.2]), inside);
  return shape(tris, cols);
}
/**
 * A far tent: two roof slopes to the ground (4 triangles), inside the near
 * one. `wide`: a little longer and wider than the tent (with its shade and
 * ropes, as the far rows are), for blocks with no near tents in them, so
 * that from half a kilometre and more, where a tent is a few pixels, the
 * camp still reads as tents in rows rather than a faint dotted grid (seen
 * at Sinaí from 1.2 km, 2026-12-11).
 */
function miniTent(wide = false) {
  const c = "#ffffff";
  const [x, z, h] = wide ? [4.8, 3.8, 2.1] : [3.8, 2.8, 1.9];
  // Both slopes wound to face up and out (they faced down: from above, where
  // the far camp is seen from, the small tents and the rows were culled away).
  return shape([...quad([-x, 0, -z], [-x, h, 0], [x, h, 0], [x, 0, -z]), ...quad([-x, h, 0], [-x, 0, z], [x, 0, z], [x, h, 0])], [c, c, c, c]);
}
/**
 * A run of tents along a row, seen from far: one ridge 1 m long (stretched),
 * closed at the ends. Wider than a tent (a tent and its shade), so that from
 * kilometres away, where a tent is under a pixel, the camp still reads as the
 * dark spread it was.
 */
function rowRidge() {
  const c = "#ffffff";
  const w = 4.8;
  const h = 2.2;
  return shape(
    [
      ...quad([-0.5, 0, -w], [-0.5, h, 0], [0.5, h, 0], [0.5, 0, -w]),
      ...quad([-0.5, h, 0], [-0.5, 0, w], [0.5, 0, w], [0.5, h, 0]),
      [
        [-0.5, 0, w],
        [-0.5, h, 0],
        [-0.5, 0, -w],
      ],
      [
        [0.5, 0, -w],
        [0.5, h, 0],
        [0.5, 0, w],
      ],
    ],
    [c, c, c, c, c, c]
  );
}
// The goat hair: black and dark browns, now and then a faded, patched one.
const TONES = ["#262220", "#2e2823", "#211d1b", "#362e27", "#2b2725", "#3b3229", "#5a4d3f"].map((h) => new THREE.Color(h));

/** Banners: a pole and a cloth in two bands, the leading tribes' larger. */
function bannerGeometry(list: Layout["banners"], groundAt: (e: number, s: number) => number) {
  // Built in world units around the camp's centre: metres across, the ground's height up.
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string) => {
    c.set(color);
    const v = [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ].map(([x, y, z]) => [x * METER, y, z * METER]);
    for (const f of [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [3, 7, 6, 2],
      [0, 1, 5, 4],
    ])
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.push(...v[f[k]]);
        col.push(c.r, c.g, c.b);
      }
  };
  for (const b of list) {
    const t = TRIBES[b.tribe];
    const k = b.lead ? 1.4 : 1;
    const y = groundAt(b.e, b.s);
    const m = METER;
    const pole = 7 * k;
    box(b.e - 0.08, y, b.s - 0.08, b.e + 0.08, y + pole * m, b.s + 0.08, "#6b5236");
    box(b.e + 0.08, y + (pole - 1.1 * k) * m, b.s - 0.03, b.e + 0.08 + 3 * k, y + (pole - 0.05) * m, b.s + 0.03, t.flag[0]);
    box(b.e + 0.08, y + (pole - 2.1 * k) * m, b.s - 0.03, b.e + 0.08 + 3 * k, y + (pole - 1.1 * k) * m, b.s + 0.03, t.flag[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function softSprite(core: number) {
  const S = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, `rgba(255,255,255,${core})`);
  grad.addColorStop(0.45, `rgba(255,255,255,${core * 0.45})`);
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A soft, lumpy puff for the pillar of cloud (as vfx.ts draws its smoke). */
function puffTexture() {
  const S = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  const random = rng(11);
  for (let i = 0; i < 16; i++) {
    const x = S / 2 + (random() - 0.5) * S * 0.4;
    const y = S / 2 + (random() - 0.5) * S * 0.4;
    const r = S * (0.16 + random() * 0.2);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.5)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// --- The camp on the map -------------------------------------------------------

// Distances (metres) at which each way of drawing takes over.
const MID_RANGE = 450;
// Beyond ~900 m the small tents were a dotted grid two pixels wide the
// anti-aliasing smoothed away: the runs of rows read from there on.
const MINI_RANGE = 900;
const ROWS_RANGE = 30000;
const NEAR_RANGE = 110;
const NEAR_MAX = 40;
// People, flocks and fires around the point the camera looks at.
const PATCH = 220;

type Block = {
  key: string;
  tents: number[];
  e0: number;
  s0: number;
  size: number;
  tier: number;
  /** From the eye to its nearest point (metres), as last measured. */
  d?: number;
  mini?: THREE.InstancedMesh;
  rows?: THREE.InstancedMesh;
  mid?: THREE.InstancedMesh;
  glow?: THREE.Points | THREE.Mesh;
  epoch: number;
  /** The ground it was set on (the terrain's level of detail drawn there then). */
  ground?: (x: number, z: number) => number;
  drawnKey?: object | null;
  /** Instance index of each of its tents in its mesh. */
  index?: Map<number, number>;
};

export type CampOptions = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  project: (lat: number, lon: number) => [number, number];
  unproject: (x: number, z: number) => [number, number];
  /** Ground height (world units, current relief) at a world x, z. */
  groundAt: (x: number, z: number) => number;
  /** The ground as drawn now around a point (the terrain's level of detail there); `key` changes with it. */
  drawnGround?: (x: number, z: number) => { key: object | null; at: (x: number, z: number) => number };
  /** Where a place of places.json is. */
  placeAt: (id: string) => LatLon | undefined;
  vfx: Vfx;
  /** The camp changed: its models, and (`ground`) where nothing else should grow. */
  changed: (ground: boolean) => void;
  /**
   * On WebGPU, where THREE.Points are one pixel: points of a size as quads
   * (webgpu/materials.ts pointSprites).
   */
  points?: (geometry: THREE.BufferGeometry, material: THREE.PointsMaterial) => THREE.Mesh;
  /** The building work's frame budget: a new stay is laid out a few ms after each frame. Without it, at once. */
  work?: FrameWork;
};

export function createCamp(o: CampOptions) {
  const group = new THREE.Group();
  group.name = "camp";
  o.scene.add(group);
  const [ox, oz] = o.project(30, 35);
  const [, dz] = o.project(30.001, 35);
  const [dx] = o.project(30, 35.001);
  // Degrees per world metre (the projection is linear).
  const perMeter = { lat: 0.001 / ((dz - oz) / METER), lon: 0.001 / ((dx - ox) / METER) };

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const geometries = { mid: midTent(), mini: miniTent(), miniWide: miniTent(true), rows: rowRidge() };
  const glowMaterial = new THREE.PointsMaterial({ size: 8 * METER, map: softSprite(1), color: "#ffb35c", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const bannerMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  const mannaMaterial = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, color: "#f6f3ea", transparent: true, opacity: 0, depthWrite: false });

  // The pillar: camera-facing puffs written each frame, cloud by day, fire by night.
  const PUFFS = 56;
  const pillarGeometry = new THREE.BufferGeometry();
  pillarGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PUFFS * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
  pillarGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: PUFFS }, () => [0, 0, 1, 0, 1, 1, 0, 1]).flat(), 2));
  pillarGeometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(PUFFS * 4 * 3), 3));
  pillarGeometry.setIndex(Array.from({ length: PUFFS }, (_, k) => [0, 1, 2, 0, 2, 3].map((v) => v + k * 4)).flat());
  const puff = puffTexture();
  const cloudMaterial = new THREE.MeshBasicMaterial({ map: puff, vertexColors: true, transparent: true, depthWrite: false, fog: true });
  const fireMaterial = new THREE.MeshBasicMaterial({ map: puff, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const cloudMesh = new THREE.Mesh(pillarGeometry, cloudMaterial);
  const fireMesh = new THREE.Mesh(pillarGeometry, fireMaterial);
  for (const m of [cloudMesh, fireMesh]) {
    m.frustumCulled = false;
    m.renderOrder = 3;
    group.add(m);
  }
  const random = rng(97);
  const puffs = Array.from({ length: PUFFS }, (_, k) => ({ h: k / PUFFS, a: random() * 6.28, r: random(), size: 0.7 + random() * 0.6, spin: (random() - 0.5) * 0.3, rise: 0.004 + random() * 0.004 }));

  let year = NaN;
  let story: { to: LatLon; year: number } | null = null;
  let shown = true;
  let layout: Layout | null = null;
  const cache = new Map<string, Layout>();
  let blocks: Block[] = [];
  let cellBlocks = new Map<string, Block>();
  let epoch = 0;
  let banners: THREE.Mesh | null = null;
  let manna: THREE.Points | THREE.Mesh | null = null;
  const pointsOf = (g: THREE.BufferGeometry, m: THREE.PointsMaterial) => {
    if (!o.points) return new THREE.Points(g, m);
    const p = o.points(g, m);
    g.dispose();
    return p;
  };
  let near: ModelInstance[] = [];
  let fixed: ModelInstance[] = [];
  let nearSet = new Set<number>();
  let patch: { x: number; z: number } | null = null;
  let crowd: ReturnType<typeof createCrowd> | null = null;
  let fires: (() => void)[] = [];
  let fireAt: { x: number; z: number } | null = null;
  let altarSmoke: (() => void) | null = null;
  const eye = new THREE.Vector3();
  const world = (e: number, s: number): [number, number] => [layout!.cx + e * METER, layout!.cz + s * METER];
  const groundLocal = (e: number, s: number) => o.groundAt(layout!.cx + e * METER, layout!.cz + s * METER);
  /** The ground a block stands on: as the terrain is drawn there now. */
  const groundFor = (b: Block) => {
    const [x, z] = world(b.e0 + b.size / 2, b.s0 + b.size / 2);
    const g = o.drawnGround?.(x, z);
    b.drawnKey = g?.key ?? null;
    b.ground = g?.at ?? o.groundAt;
    return b.ground;
  };

  const stayFor = (step = story, y = year): { stay: Stay; year: number } | null => {
    // A step of the Éxodo being shown decides, while the timeline is on its year.
    if (step && step.year === y) {
      for (const st of STAYS)
        for (const p of st.story) {
          const at = o.placeAt(p.place);
          if (at && p.year === step.year && Math.hypot(at[0] - step.to[0], at[1] - step.to[1]) < 0.01) return { stay: st, year: step.year };
        }
      return null;
    }
    const st = STAYS.find((s) => s.years.includes(y));
    return st ? { stay: st, year: y } : null;
  };

  const disposeBlock = (b: Block) => {
    for (const m of [b.mini, b.rows, b.mid]) if (m) {
      group.remove(m);
      m.dispose();
    }
    if (b.glow) {
      group.remove(b.glow);
      b.glow.geometry.dispose();
    }
    b.mini = b.rows = b.mid = b.glow = undefined;
  };
  const clear = () => {
    for (const b of blocks) disposeBlock(b);
    for (const b of cellBlocks.values()) disposeBlock(b);
    blocks = [];
    cellBlocks = new Map();
    if (banners) {
      group.remove(banners);
      banners.geometry.dispose();
      banners = null;
    }
    if (manna) {
      group.remove(manna);
      manna.geometry.dispose();
      manna = null;
    }
    stopFires();
    altarSmoke?.();
    altarSmoke = null;
    crowd = null;
    patch = null;
    near = [];
    fixed = [];
    nearSet = new Set();
  };
  const stopFires = () => {
    for (const f of fires) f();
    fires = [];
    fireAt = null;
  };

  /** Chooses the stay for the year or the story step, and lays it out. */
  // The camp is laid out only once the camera comes within this distance of
  // it (metres): seen from further, it is under a pixel.
  const LAYOUT_RANGE = 45000;
  let pending: { stay: Stay; year: number } | null = null;
  const siteXZ = (st: Stay) => o.project(...SITES[st.site].center);
  const choose = () => {
    const pick = stayFor();
    const key = pick ? `${pick.stay.id}:${pick.year >= pick.stay.orderFrom ? 1 : 0}:${pick.year >= pick.stay.censusFrom ? 1 : 0}` : "";
    if ((layout?.key ?? laying?.key ?? (pending ? keyOfPick(pending) : "")) === key) return;
    clear();
    stopLaying();
    layout = null;
    pending = pick;
    if (pick) {
      o.camera.getWorldPosition(eye);
      const [sx, sz] = siteXZ(pick.stay);
      // Also when out of range if it was already being worked out ahead (the step frames it from afar).
      if (Math.hypot(eye.x - sx, eye.z - sz) / METER < LAYOUT_RANGE || preparing?.key === key) lay();
    }
    o.changed(true);
  };
  const keyOfPick = (pick: { stay: Stay; year: number }) => `${pick.stay.id}:${pick.year >= pick.stay.orderFrom ? 1 : 0}:${pick.year >= pick.stay.censusFrom ? 1 : 0}`;
  // Layouts being worked out in the frames' spare time (frameWork): the one
  // the view waits for (`laying`, first in the queue) and the next story
  // step's, worked out ahead in idle time (`preparing`, prepare()).
  type Job = { key: string; task: Generator<unknown, void, undefined>; made: Layout | null; handle: WorkHandle | null };
  let laying: Job | null = null;
  let preparing: Job | null = null;
  const stop = (job: Job | null) => job?.handle?.cancel();
  const stopLaying = () => {
    stop(laying);
    laying = null;
  };
  const cacheLayout = (key: string, l: Layout) => {
    if (cache.has(key)) return;
    cache.set(key, l);
    if (cache.size > 3) cache.delete(cache.keys().next().value!);
  };
  const newJob = (key: string, pick: { stay: Stay; year: number }): Job => {
    const steps = layoutSteps(pick.stay, pick.year, o.project, perMeter);
    const job: Job = { key, task: null!, made: null, handle: null };
    job.task = (function* () {
      job.made = yield* steps;
    })();
    return job;
  };
  /**
   * Queues a job's steps: ahead in idle time, or first in the queue (again,
   * for a job worked out ahead once the view waits for it: the same
   * generator goes on). When done it is cached, and shown if the view waits for it.
   */
  const schedule = (job: Job, ahead: boolean) => {
    job.handle?.cancel();
    job.handle = o.work!.add("camp layout", job.task, {
      priority: ahead ? 10 : -1,
      // Not idle: in a story there is always other work queued, and idle tasks wait for none.
      idle: false,
      onDone: () => {
        if (preparing === job) preparing = null;
        // A step that threw (frameWork logs it) leaves no layout: no camp.
        if (job.made) cacheLayout(job.key, job.made);
        if (laying !== job) return;
        laying = null;
        if (!job.made) return;
        adopt(job.key, job.made);
        o.changed(true);
      },
    });
  };
  /** Lays out the chosen stay (or takes it from the cache); new ones in budgeted steps when there is a frameWork. */
  const lay = () => {
    const pick = pending;
    pending = null;
    stopLaying();
    if (!pick) return;
    const key = keyOfPick(pick);
    const cached = cache.get(key);
    if (cached || !o.work) {
      adopt(key, cached ?? runAll(layoutSteps(pick.stay, pick.year, o.project, perMeter)));
      return;
    }
    // Being worked out ahead: that one goes on, now first in the queue.
    if (preparing?.key === key) {
      laying = preparing;
      preparing = null;
    } else laying = newJob(key, pick);
    schedule(laying, false);
  };
  const adopt = (key: string, l: Layout) => {
    cacheLayout(key, l);
    layout = l;
    for (const [key, tents] of l.chunks) {
      const [a, b] = key.split(",").map(Number);
      blocks.push({ key, tents, e0: a * BIG_CHUNK, s0: b * BIG_CHUNK, size: BIG_CHUNK, tier: 0, epoch: -1 });
    }
    for (const [key, tents] of l.cells) {
      const [a, b] = key.split(",").map(Number);
      cellBlocks.set(key, { key, tents, e0: a * CELL, s0: b * CELL, size: CELL, tier: 0, epoch: -1 });
    }
    placeFixed();
  };

  /** The tabernacle, the Levites' carts and oxen, the tent of meeting, the banners. */
  const placeFixed = () => {
    if (!layout) return;
    const l = layout;
    fixed = [];
    const at = (e: number, s: number, model: string, yaw: number, scale = 1, stretch?: [number, number, number]): ModelInstance => {
      const [x, z] = world(e, s);
      return { model, position: new THREE.Vector3(x, o.groundAt(x, z), z), yaw, scale, stretch };
    };
    if (l.ordered) {
      // The court, 44.5 × 22.2 m, its gate to the east (Números 3:38); the
      // model is 26.6 m wide and its tent 6.7 m high (the tent was 10 codos,
      // 4.5 m, Perspicacia «Tabernáculo»).
      fixed.push(at(0, 0, "tabernacle", Math.PI / 2, 1, [COURT[1] / 26.591, 0.8, 1]));
      // The Guersonitas' 2 carts and 4 oxen west, the Meraritas' 4 carts and
      // 8 oxen north (Números 7:6-8).
      for (const [side, carts] of [
        [2, 2],
        [3, 4],
      ] as const) {
        const [dx, dz] = SIDES[side];
        for (let k = 0; k < carts; k++) {
          const across = (k - (carts - 1) / 2) * 7;
          const e = dx * 48 + (dz ? across : 0);
          const s = dz * 48 + (dx ? across : 0);
          const yaw = Math.atan2(dx, dz);
          fixed.push(at(e, s, "cart", yaw));
          for (const side2 of [-0.8, 0.8]) fixed.push(at(e + Math.cos(yaw) * side2 + Math.sin(yaw) * 3.6, s - Math.sin(yaw) * side2 + Math.cos(yaw) * 3.6, "ox", yaw));
        }
      }
      banners = new THREE.Mesh(bannerGeometry(l.banners, groundLocal), bannerMaterial);
      banners.position.set(l.cx, 0, l.cz);
      group.add(banners);
    } else if (l.meeting) {
      // "The tent of meeting", larger, facing the camp.
      fixed.push(at(l.meeting[0], l.meeting[1], "tent", Math.atan2(-l.meeting[0], -l.meeting[1]), 1.5));
    }
  };

  // --- Building the blocks' meshes ---
  const matrix = (out: Float32Array, o16: number, x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, rise = 0) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    out[o16] = c * sx;
    // A rise along its length: a long ridge follows the slope of the ground.
    out[o16 + 1] = rise;
    out[o16 + 2] = -s * sx;
    out[o16 + 3] = 0;
    out[o16 + 4] = 0;
    out[o16 + 5] = sy;
    out[o16 + 6] = 0;
    out[o16 + 7] = 0;
    out[o16 + 8] = s * sz;
    out[o16 + 9] = 0;
    out[o16 + 10] = c * sz;
    out[o16 + 11] = 0;
    out[o16 + 12] = x;
    out[o16 + 13] = y;
    out[o16 + 14] = z;
    out[o16 + 15] = 1;
  };
  const tentMesh = (b: Block, geometry: THREE.BufferGeometry) => {
    const l = layout!;
    const n = b.tents.length;
    const mesh = new THREE.InstancedMesh(geometry, material, n);
    const arr = mesh.instanceMatrix.array as Float32Array;
    const colors = new Float32Array(n * 3);
    const [bx, bz] = world(b.e0, b.s0);
    const ground = groundFor(b);
    const index = new Map<number, number>();
    b.tents.forEach((t, k) => {
      const [x, z] = world(l.e[t], l.s[t]);
      const sc = METER * l.size[t];
      const hidden = nearSet.has(t);
      matrix(arr, k * 16, x - bx, ground(x, z), z - bz, l.yaw[t], hidden ? 0 : sc, hidden ? 0 : sc, hidden ? 0 : sc);
      const c = TONES[l.tone[t]];
      colors.set([c.r, c.g, c.b], k * 3);
      index.set(t, k);
    });
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.position.set(bx, 0, bz);
    mesh.computeBoundingSphere();
    b.index = index;
    return mesh;
  };
  const rowsMesh = (b: Block) => {
    const l = layout!;
    // Runs of neighbours along a row: in the east and west the rows run
    // north-south, in the north and south east-west.
    const along = (t: number) => Math.abs(Math.sin(l.yaw[t])) > 0.7;
    const sorted = [...b.tents].sort((p, q) => {
      const ap = along(p) ? 1 : 0;
      const aq = along(q) ? 1 : 0;
      if (ap !== aq) return ap - aq;
      const rp = ap ? l.si[p] : l.sj[p];
      const rq = aq ? l.si[q] : l.sj[q];
      if (rp !== rq) return rp - rq;
      return (ap ? l.sj[p] - l.sj[q] : l.si[p] - l.si[q]);
    });
    const runs: number[][] = [];
    for (const t of sorted) {
      const run = runs[runs.length - 1];
      const last = run?.[run.length - 1];
      const a = along(t);
      if (
        run &&
        run.length < 5 &&
        along(last) === a &&
        (a ? l.si[last] === l.si[t] && l.sj[t] - l.sj[last] === 1 : l.sj[last] === l.sj[t] && l.si[t] - l.si[last] === 1)
      )
        run.push(t);
      else runs.push([t]);
    }
    const mesh = new THREE.InstancedMesh(geometries.rows, material, runs.length);
    const arr = mesh.instanceMatrix.array as Float32Array;
    const colors = new Float32Array(runs.length * 3);
    const [bx, bz] = world(b.e0, b.s0);
    const ground = groundFor(b);
    runs.forEach((run, k) => {
      const a = run[0];
      const z1 = run[run.length - 1];
      const [x0, zz0] = world(l.e[a], l.s[a]);
      const [x1, zz1] = world(l.e[z1], l.s[z1]);
      const len = Math.hypot(x1 - x0, zz1 - zz0) / METER + 10;
      const yaw = run.length > 1 ? Math.atan2(-(zz1 - zz0), x1 - x0) : l.yaw[a] + Math.PI / 2;
      const mx = (x0 + x1) / 2;
      const mz = (zz0 + zz1) / 2;
      // Laid along the ground from its first tent to its last.
      const y0 = ground(x0, zz0);
      const y1 = ground(x1, zz1);
      const rise = run.length > 1 ? ((y1 - y0) * len) / (len - 10) : 0;
      // Lifted a little: the block's ground is the chunk drawn at its middle,
      // and where a coarser one is drawn toward its edges the rows sank out
      // of sight (Sinaí's camp from 3 km). Seen only from 900 m on, where
      // a metre and a half is under a pixel.
      matrix(arr, k * 16, mx - bx, Math.max((y0 + y1) / 2, ground(mx, mz) - 0.5 * METER) + 1.5 * METER, mz - bz, yaw, len * METER, METER, METER, rise);
      const c = TONES[l.tone[a] % 6];
      colors.set([c.r, c.g, c.b], k * 3);
    });
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.position.set(bx, 0, bz);
    mesh.computeBoundingSphere();
    return mesh;
  };
  /** The fires before every third tent, glowing at night. */
  const glowPoints = (b: Block) => {
    const l = layout!;
    const pts: number[] = [];
    const [bx, bz] = world(b.e0, b.s0);
    for (const t of b.tents) {
      if (t % 3) continue;
      const fe = l.e[t] + Math.sin(l.yaw[t]) * 5;
      const fs = l.s[t] + Math.cos(l.yaw[t]) * 5;
      const [x, z] = world(fe, fs);
      pts.push(x - bx, (b.ground ?? o.groundAt)(x, z) + 0.6 * METER, z - bz);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    g.computeBoundingSphere();
    const p = pointsOf(g, glowMaterial);
    p.position.set(bx, 0, bz);
    return p;
  };

  // --- The near patch: Meshy tents, people, flocks, fires, manna ---
  const nearestTents = (x: number, z: number, range: number) => {
    const l = layout!;
    const e = (x - l.cx) / METER;
    const s = (z - l.cz) / METER;
    const out: { t: number; d: number }[] = [];
    for (let a = Math.floor((e - range) / CELL); a <= Math.floor((e + range) / CELL); a++)
      for (let b = Math.floor((s - range) / CELL); b <= Math.floor((s + range) / CELL); b++)
        for (const t of l.cells.get(`${a},${b}`) ?? []) {
          const d = Math.hypot(l.e[t] - e, l.s[t] - s);
          if (d < range) out.push({ t, d });
        }
    return out.sort((p, q) => p.d - q.d);
  };
  /** Hides (or shows again) a tent in its far and mid meshes while the Meshy tent stands there. */
  const setHidden = (t: number, hide: boolean) => {
    const l = layout!;
    for (const b of [blocks.find((q) => q.key === keyOf(l.e[t], l.s[t], BIG_CHUNK)), cellBlocks.get(keyOf(l.e[t], l.s[t], CELL))]) {
      const k = b?.index?.get(t);
      if (!b || k == null) continue;
      for (const m of [b.mini, b.mid]) {
        if (!m) continue;
        const arr = m.instanceMatrix.array as Float32Array;
        const [x, z] = world(l.e[t], l.s[t]);
        const [bx, bz] = world(b.e0, b.s0);
        const sc = hide ? 0 : METER * l.size[t];
        matrix(arr, k * 16, x - bx, (b.ground ?? o.groundAt)(x, z), z - bz, l.yaw[t], sc, sc, sc);
        m.instanceMatrix.needsUpdate = true;
      }
    }
  };
  const lastNear = new THREE.Vector3(Infinity, 0, 0);
  const updateNear = () => {
    const l = layout!;
    const cand = eye.y - o.groundAt(eye.x, eye.z) < NEAR_RANGE * METER ? nearestTents(eye.x, eye.z, NEAR_RANGE).slice(0, NEAR_MAX) : [];
    const next = new Set(cand.map((c) => c.t));
    if (next.size === nearSet.size && [...next].every((t) => nearSet.has(t))) return false;
    const before = nearSet;
    nearSet = next;
    for (const t of before) if (!next.has(t)) setHidden(t, false);
    for (const t of next) if (!before.has(t)) setHidden(t, true);
    near = [...next].map((t) => {
      const [x, z] = world(l.e[t], l.s[t]);
      // The Meshy tent (8 × 5.9 m) has its open side toward -z: turned to face the middle.
      return { model: "tent", position: new THREE.Vector3(x, o.groundAt(x, z), z), yaw: l.yaw[t] + Math.PI, scale: l.size[t] };
    });
    return true;
  };

  const buildPatch = (x: number, z: number) => {
    const l = layout!;
    const random = rng(Math.floor(x * 1e4) ^ Math.floor(z * 1e4));
    const ce = (x - l.cx) / METER;
    const cs = (z - l.cz) / METER;
    // The lanes and the gaps between every other row, as streets.
    const streets: { points: [number, number][]; width: number }[] = [];
    const ks = (c: number) => {
      const out: number[] = [];
      const k0 = Math.round(c / (PITCH + LANE / BLOCK));
      for (let k = k0 - 22; k <= k0 + 22; k++) {
        const between = (slotPos(k) + slotPos(k + 1)) / 2;
        if (Math.abs(between - c) < PATCH && (k % 2 === 0 || Math.abs(k + 1) % BLOCK === 0)) out.push(between);
      }
      return out;
    };
    const open = (e: number, s: number) => Math.max(Math.abs(e), Math.abs(s)) > 40 && occupiedAt(e, s);
    for (const [axis, lines] of [
      [0, ks(cs)],
      [1, ks(ce)],
    ] as const)
      for (const line of lines) {
        let pts: [number, number][] = [];
        for (let u = -PATCH; u <= PATCH; u += 6) {
          const e = axis === 0 ? ce + u : line;
          const s = axis === 0 ? line : cs + u;
          if (open(e, s)) pts.push(world(e, s));
          else {
            if (pts.length > 2) streets.push({ points: pts, width: 3 * METER });
            pts = [];
          }
        }
        if (pts.length > 2) streets.push({ points: pts, width: 3 * METER });
      }
    const homes: [number, number][] = [];
    const pois: Poi[] = [];
    const tents = nearestTents(x, z, PATCH);
    for (const { t } of tents) {
      if (t % 4 === 0) homes.push(world(l.e[t] + Math.sin(l.yaw[t]) * 5, l.s[t] + Math.cos(l.yaw[t]) * 5));
      // Water jars and the day's chores at some of the crossings.
      if (t % 97 === 0) pois.push({ kind: "well", ...xz(world(l.e[t] + Math.sin(l.yaw[t]) * 6, l.s[t] + Math.cos(l.yaw[t]) * 6)) });
    }
    for (const b of l.banners) if (Math.hypot(b.e - ce, b.s - cs) < PATCH) pois.push({ kind: "market", ...xz(world(b.e, b.s)) });
    if (l.ordered && Math.hypot(ce, cs) < PATCH + 60) pois.push({ kind: "temple", ...xz(world(COURT[0] / 2 + 6, 0)) });
    const dress = dressOf("hill", -1500, false);
    crowd = streets.length
      ? createCrowd({
          streets,
          pois,
          roles: { resident: 6, child: 3, water: 2, elder: 1, priest: l.ordered && Math.hypot(ce, cs) < 600 ? 2 : 0 },
          count: Math.min(160, 30 + tents.length / 3),
          random,
          model: (kind, px, pz, yaw) => ({ model: kind, position: new THREE.Vector3(px, o.groundAt(px, pz), pz), yaw, scale: 1 }),
          guard: "israelite-man",
          houses: homes,
          dress,
        })
      : null;
    // Flocks in the folds near by.
    const animals: ModelInstance[] = [];
    for (const p of l.pens) {
      if (Math.hypot(p.e - ce, p.s - cs) > PATCH * 1.6) continue;
      const k = p.big ? 1 : 0.6;
      const [px, pz] = world(p.e, p.s);
      animals.push({ model: "sheepfold", position: new THREE.Vector3(px, o.groundAt(px, pz), pz), yaw: p.yaw, scale: k });
      const count = p.big ? 26 : 10;
      for (let a = 0; a < count; a++) {
        const r = Math.sqrt(random()) * 6.5 * k;
        const ang = random() * 6.28;
        const [ax, az] = world(p.e + Math.cos(ang) * r, p.s + Math.sin(ang) * r);
        const kind = p.big && a % 9 === 0 ? "ox" : random() < 0.65 ? "sheep" : "goat";
        animals.push({ model: kind, position: new THREE.Vector3(ax, o.groundAt(ax, az), az), yaw: random() * 6.28, scale: 0.9 + random() * 0.2 });
      }
    }
    patchModels = [...(crowd?.all ?? []), ...animals];
    // The manna: "fine as the frost on the ground" round the camp in the
    // morning (Éxodo 16:14; Números 11:9).
    if (manna) {
      group.remove(manna);
      manna.geometry.dispose();
      manna = null;
    }
    if (l.stay.manna) {
      const pts: number[] = [];
      for (let k = 0; k < 9000; k++) {
        const e = ce + (random() - 0.5) * 300;
        const s = cs + (random() - 0.5) * 300;
        const [px, pz] = world(e, s);
        pts.push(px - x, o.groundAt(px, pz) + 0.03 * METER, pz - z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      g.computeBoundingSphere();
      manna = pointsOf(g, mannaMaterial);
      manna.position.set(x, 0, z);
      group.add(manna);
    }
    patch = { x, z };
  };
  let patchModels: ModelInstance[] = [];
  const xz = ([x, z]: [number, number]) => ({ x, z });
  const occupiedAt = (e: number, s: number) => {
    const q = layout!.occupied;
    const a = Math.floor((e - q.e0) / 25);
    const b = Math.floor((s - q.s0) / 25);
    return a >= 0 && b >= 0 && a < q.w && b < q.h && q.bits[b * q.w + a] === 1;
  };

  const lightFires = (x: number, z: number) => {
    const l = layout!;
    stopFires();
    fireAt = { x, z };
    for (const { t } of nearestTents(x, z, 260).filter(({ t }) => t % 3 === 0).slice(0, 22)) {
      const [fx, fz] = world(l.e[t] + Math.sin(l.yaw[t]) * 5, l.s[t] + Math.cos(l.yaw[t]) * 5);
      const at = new THREE.Vector3(fx, o.groundAt(fx, fz) + 0.3 * METER, fz);
      fires.push(o.vfx.source("fire", at, 6, 0.4, 0.55), o.vfx.source("smoke", at, 1.2, 0.4, 1.2));
    }
  };

  let lastPillar = performance.now() / 1000;
  const cloudTint = new THREE.Color();
  const writePillar = (now: number, night: number) => {
    const l = layout!;
    const dt = Math.min(0.1, now - lastPillar);
    lastPillar = now;
    const [px, pz] = world(...l.pillar);
    const base = o.groundAt(px, pz);
    const H = 240 * METER;
    const R = 16 * METER;
    const cam = o.camera as THREE.PerspectiveCamera;
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const pos = pillarGeometry.getAttribute("position") as THREE.BufferAttribute;
    const col = pillarGeometry.getAttribute("color") as THREE.BufferAttribute;
    puffs.forEach((p, k) => {
      p.h = (p.h + p.rise * dt) % 1;
      p.a += p.spin * dt;
      const y = base + p.h * H;
      // A column, a little wider at the top where it spreads over the tent.
      const spread = R * (0.7 + p.h * 0.8) * p.r;
      const cx = px + Math.cos(p.a) * spread;
      const cz = pz + Math.sin(p.a) * spread;
      const size = (32 + p.h * 26) * p.size * METER;
      const fade = Math.min(1, p.h * 12) * Math.min(1, (1 - p.h) * 5);
      for (let v = 0; v < 4; v++) {
        const sx = (v === 1 || v === 2 ? 0.5 : -0.5) * size;
        const sy = (v >= 2 ? 0.5 : -0.5) * size;
        pos.setXYZ(k * 4 + v, cx + right.x * sx + up.x * sy, y + right.y * sx + up.y * sy, cz + right.z * sx + up.z * sy);
        // Light grey below, white above by day; a core of fire by night.
        if (night > 0.5) cloudTint.setRGB(1, 0.55 + 0.25 * (1 - p.r), 0.18 + 0.15 * (1 - p.r)).multiplyScalar(fade * (0.75 + 0.25 * Math.sin(now * 6 + k)));
        else cloudTint.setRGB(0.86 + p.h * 0.14, 0.86 + p.h * 0.14, 0.88 + p.h * 0.12).multiplyScalar(0.4 + 0.6 * fade);
        col.setXYZ(k * 4 + v, cloudTint.r, cloudTint.g, cloudTint.b);
      }
    });
    pos.needsUpdate = true;
    col.needsUpdate = true;
    cloudMaterial.opacity = 1 - night;
    fireMaterial.opacity = night;
    cloudMesh.visible = night < 0.98;
    fireMesh.visible = night > 0.02;
  };

  let eyeHeight = 0;
  let check = 0;
  const tierOf = (b: Block, current: number) => {
    // From the camera to the nearest point of the block.
    const [x0, z0] = world(b.e0, b.s0);
    const s = b.size * METER;
    const dx = Math.max(x0 - eye.x, 0, eye.x - (x0 + s));
    const dzz = Math.max(z0 - eye.z, 0, eye.z - (z0 + s));
    const d = Math.hypot(dx, dzz, eyeHeight) / METER;
    b.d = d;
    // A little give, so a block on the edge doesn't flip back and forth.
    const give = (limit: number, tier: number) => limit * (current === tier ? 1.1 : 1);
    if (b.size === CELL) return d < give(MID_RANGE, 1) ? 1 : 0;
    return d < give(MINI_RANGE, 1) ? 1 : d < give(ROWS_RANGE, 2) ? 2 : 0;
  };

  const api = {
    group,
    setYear(y: number) {
      year = y;
      choose();
    },
    /** A story step plays (its place and year), or none (null). */
    setStory(to: LatLon | null, y?: number) {
      story = to && y != null ? { to, year: y } : null;
      choose();
    },
    /**
     * The next story step (its place and year): its camp, if it has one,
     * laid out ahead in idle time, so the step shows it at once (Sinaí's
     * camp takes ~0.45 s of work on the Mac, several seconds of budgeted
     * steps on a phone).
     */
    prepare(to: LatLon, y: number) {
      if (!o.work) return;
      const pick = stayFor({ to, year: y }, y);
      const key = pick ? keyOfPick(pick) : "";
      if (!pick || cache.has(key) || laying?.key === key || preparing?.key === key) return;
      stop(preparing);
      preparing = newJob(key, pick);
      schedule(preparing, true);
    },
    setShown(on: boolean) {
      if (on === shown) return;
      shown = on;
      group.visible = on;
      if (!on) stopFires();
      o.changed(true);
    },
    /** The ground changed (a fine tile came, the relief changed): stand everything on it again. */
    reground() {
      if (!layout) return;
      epoch++;
      // The near tents are placed again on the new ground.
      for (const t of nearSet) setHidden(t, false);
      nearSet = new Set();
      near = [];
      lastNear.set(Infinity, 0, 0);
      if (banners) {
        group.remove(banners);
        banners.geometry.dispose();
        banners = null;
      }
      placeFixed();
      patch = null;
      stopFires();
      o.changed(false);
    },
    /** The copies for the model layer: the tabernacle, the nearest tents, the people and the flocks. */
    instances(): ModelInstance[] {
      if (!layout || !shown) return [];
      return [...fixed, ...near, ...patchModels];
    },
    /** Whether a world point is inside the camp (no trees or grass there). */
    contains(x: number, z: number) {
      if (!layout || !shown) return false;
      return occupiedAt((x - layout.cx) / METER, (z - layout.cz) / METER);
    },
    /**
     * Each frame: which way each block is drawn, the near tents, the people,
     * the fires and the pillar. `focus` is the point the camera looks at.
     * Returns true when something moved.
     */
    update(focus: THREE.Vector3, hour: number, alive: boolean, dt: number) {
      if (pending && shown) {
        o.camera.getWorldPosition(eye);
        const [sx, sz] = siteXZ(pending.stay);
        if (Math.hypot(eye.x - sx, eye.z - sz) / METER < LAYOUT_RANGE) {
          lay();
          o.changed(true);
        }
      }
      if (!layout || !shown) return false;
      const l = layout;
      o.camera.getWorldPosition(eye);
      const now = performance.now() / 1000;
      const night = 1 - THREE.MathUtils.smoothstep(sunAt(hour).y, -0.18, 0.02);
      let changed = false;
      const start = performance.now();
      eyeHeight = Math.max(0, eye.y - o.groundAt(eye.x, eye.z));
      // Blocks: the far ones as rows, nearer as small tents, the cells near
      // the camera as tents in code. Building is spread over the frames.
      // A block whose ground is now drawn at another level of detail is set again.
      if (o.drawnGround) {
        const all = blocks.length + cellBlocks.size;
        const cellList = [...cellBlocks.values()];
        for (let k = 0; k < 12 && all; k++) {
          check = (check + 1) % all;
          const b = check < blocks.length ? blocks[check] : cellList[check - blocks.length];
          if (b.epoch !== epoch || (!b.mini && !b.rows && !b.mid)) continue;
          const [x, z] = world(b.e0 + b.size / 2, b.s0 + b.size / 2);
          if (o.drawnGround(x, z).key !== b.drawnKey) b.epoch = -1;
        }
      }
      const want: { b: Block; tier: number; d: number }[] = [];
      for (const b of [...blocks, ...cellBlocks.values()]) {
        const tier = tierOf(b, b.tier);
        const built = tier === 0 || (b.epoch === epoch && (b.size === CELL ? !!b.mid : tier === 1 ? !!b.mini : !!b.rows));
        if (built) {
          if (b.tier !== tier) {
            b.tier = tier;
            changed = true;
          }
          continue;
        }
        const [x, z] = world(b.e0 + b.size / 2, b.s0 + b.size / 2);
        want.push({ b, tier, d: Math.hypot(x - eye.x, z - eye.z) });
      }
      want.sort((p, q) => p.d - q.d);
      for (const { b, tier } of want) {
        if (performance.now() - start > 2.5) break;
        if (b.epoch !== epoch) disposeBlock(b);
        b.epoch = epoch;
        if (b.size === CELL) {
          b.mid = tentMesh(b, geometries.mid);
          group.add(b.mid);
        } else if (tier === 1) {
          b.mini = tentMesh(b, geometries.mini);
          group.add(b.mini);
        } else {
          b.rows = rowsMesh(b);
          group.add(b.rows);
        }
        if (b.size !== CELL && !b.glow) {
          b.glow = glowPoints(b);
          group.add(b.glow);
        }
        b.tier = tier;
        changed = true;
      }
      for (const b of blocks) {
        if (b.mini) {
          b.mini.visible = b.tier === 1;
          // Wider small tents once the block has no near tents (those stand inside the small ones).
          const g = (b.d ?? 0) > MID_RANGE * 1.2 ? geometries.miniWide : geometries.mini;
          if (b.mini.geometry !== g) {
            b.mini.geometry = g;
            changed = true;
          }
        }
        if (b.rows) b.rows.visible = b.tier === 2;
        if (b.glow) b.glow.visible = b.tier > 0 && night > 0.02;
        // Far ones not needed for a while are let go.
        if (b.tier === 0 && (b.mini || b.rows)) disposeBlock(b);
      }
      for (const b of cellBlocks.values()) {
        if (b.mid) b.mid.visible = b.tier === 1;
        if (b.tier === 0 && b.mid) disposeBlock(b);
      }
      glowMaterial.opacity = night * 0.9;
      // The nearest tents, as the Meshy model.
      if (eye.distanceTo(lastNear) > 6 * METER) {
        lastNear.copy(eye);
        if (updateNear()) {
          changed = true;
          o.changed(false);
        }
      }
      // People, flocks and manna around the point looked at, when it is low and inside the camp.
      const close = eye.distanceTo(focus) < 700 * METER && api.contains(focus.x, focus.z);
      if (close && (!patch || Math.hypot(focus.x - patch.x, focus.z - patch.z) > 110 * METER)) {
        buildPatch(focus.x, focus.z);
        o.changed(false);
        changed = true;
      } else if (!close && patch) {
        patch = null;
        crowd = null;
        patchModels = [];
        if (manna) manna.visible = false;
        o.changed(false);
      }
      if (crowd && alive && crowd.step(Math.min(0.1, dt), o.groundAt)) changed = true;
      // Morning manna, melting as the sun grows hot (Éxodo 16:21).
      if (manna) {
        const m = THREE.MathUtils.smoothstep(hour, 5, 6.2) * (1 - THREE.MathUtils.smoothstep(hour, 8.5, 10));
        mannaMaterial.opacity = m * 0.9;
        manna.visible = !!patch && m > 0.01;
      }
      // Cooking fires and their smoke near the camera.
      if (alive && close) {
        if (!fireAt || Math.hypot(focus.x - fireAt.x, focus.z - fireAt.z) > 60 * METER) lightFires(focus.x, focus.z);
      } else if (fires.length) stopFires();
      // Smoke from the altar of burnt offering, inside the gate (Éxodo 29:38-42).
      const altarNear = alive && l.ordered && eye.distanceTo(new THREE.Vector3(l.cx, eye.y, l.cz)) < 3000 * METER;
      if (altarNear && !altarSmoke) {
        const [ax, az] = world(COURT[0] / 2 - 9, 0);
        altarSmoke = o.vfx.source("smoke", new THREE.Vector3(ax, o.groundAt(ax, az) + 1.5 * METER, az), 2.5, 1, 2);
      } else if (!altarNear && altarSmoke) {
        altarSmoke();
        altarSmoke = null;
      }
      writePillar(now, night);
      return changed || alive;
    },
    /** For ?depurar: which stay is shown, waited for, worked out ahead, cached. */
    state: () => ({ shown, layout: layout?.key ?? null, pending: pending ? keyOfPick(pending) : null, laying: laying?.key ?? null, preparing: preparing?.key ?? null, cached: [...cache.keys()], story, year }),
    debug() {
      if (!layout) return null;
      const l = layout;
      const ll = (e: number, s: number) => o.unproject(...world(e, s)).map((v) => +v.toFixed(4));
      let tris = 0;
      let draws = 0;
      for (const b of [...blocks, ...cellBlocks.values()])
        for (const [m, per] of [
          [b.mini, 4],
          [b.rows, 6],
          [b.mid, 34],
        ] as const)
          if (m?.visible) {
            tris += m.count * per;
            draws++;
          }
      return {
        stay: l.stay.id,
        ordered: l.ordered,
        site: SITES[l.stay.site].name,
        centre: ll(0, 0),
        tents: l.n,
        wanted: l.wanted,
        people: l.people,
        sides: l.sides.map((s) => ({ ...s, at: ll(s.e, s.s) })),
        banners: l.banners.length,
        pens: l.pens.length,
        meeting: l.meeting && ll(...l.meeting),
        near: nearSet.size,
        crowd: crowd?.all.length ?? 0,
        blocks: blocks.length,
        cells: cellBlocks.size,
        drawn: { tris, draws },
        // Some blocks drawn as rows or small tents: where (world), the ground they were set on and the samples there (metres).
        rows: blocks
          .filter((b) => b.rows?.visible || b.mini?.visible)
          .slice(0, 6)
          .map((b) => {
            const [x, z] = world(b.e0 + b.size / 2, b.s0 + b.size / 2);
            return { x, z, tier: b.tier, set: +((b.ground ?? o.groundAt)(x, z) / METER).toFixed(1), samples: +(o.groundAt(x, z) / METER).toFixed(1), keyed: !!b.drawnKey };
          }),
      };
    },
    dispose() {
      clear();
      stopLaying();
      stop(preparing);
      for (const g of Object.values(geometries)) g.dispose();
      for (const m of [material, glowMaterial, bannerMaterial, mannaMaterial, cloudMaterial, fireMaterial]) m.dispose();
      glowMaterial.map?.dispose();
      puff.dispose();
      pillarGeometry.dispose();
      o.scene.remove(group);
    },
  };
  return api;
}

export type Camp = ReturnType<typeof createCamp>;
