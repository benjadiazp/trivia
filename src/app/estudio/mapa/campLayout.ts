// Israel's camp in the wilderness (camp.ts): who camps where (Números 1-3,
// 26), the stops of the Éxodo, and the layout of a stay's tents on the flat
// ground of its site. No drawing here: camp.ts draws what this lays out.
import siteData from "@/data/camp-sites.json";
import { METER } from "./units";

export type LatLon = [number, number];
type Site = { name: string; nominal: LatLon; center: LatLon; origin: LatLon; cell: LatLon; w: number; h: number; flat: string; source: string };
export const SITES = (siteData as unknown as { sites: Record<string, Site> }).sites;

// --- Who camps where (Números 1-3, 26) -----------------------------------------

/** Sides of the camp: east, south, west, north. As (east, south) steps. */
export const SIDES: [number, number][] = [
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
export const TRIBES: Tribe[] = [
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
export type Stay = {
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
  /**
   * Without the pillar of cloud and fire: it is last heard of at the tent in
   * the plains of Moab, just before Israel entered the land (Deuteronomio
   * 31:15; Perspicacia «Columna»).
   */
  noPillar?: boolean;
  /** Its middle left to palms and springs, this far out in metres (campOasis.ts). */
  oasis?: number;
};
export const STAYS: Stay[] = [
  // The first stops (Éxodo 12:37; 15:23, 27): before the manna (Éxodo 16:1, 4).
  { id: "sucot", site: "sucot-egipto", years: [], story: [{ place: "sucot-egipto", year: -1513 }], orderFrom: Infinity, censusFrom: Infinity, manna: false },
  { id: "mara", site: "mara", years: [], story: [{ place: "mara", year: -1513 }], orderFrom: Infinity, censusFrom: Infinity, manna: false },
  { id: "elim", site: "elim", years: [], story: [{ place: "elim", year: -1513 }], orderFrom: Infinity, censusFrom: Infinity, manna: false, oasis: 82 },
  // Before the mountain from the third month of 1513 to the 20th of the
  // second month of 1512 (Éxodo 19:1, 2; Números 10:11); the tabernacle set up
  // on the first day of 1512 (Éxodo 40:17). Moisés' tent of meeting outside
  // the camp, toward Ras Safsafa (Éxodo 33:7; Perspicacia «Sinaí»).
  { id: "sinai", site: "sinai", years: [-1513, -1512], story: [{ place: "sinai", year: -1513 }, { place: "sinai", year: -1512 }], orderFrom: -1512, censusFrom: Infinity, manna: true, meeting: [28.553, 33.962] },
  // Cadés: the spies (1512), "many days" there (Deuteronomio 1:46), and back
  // in the first month of the 40th year (Números 20:1). The 38 years between
  // are left empty: their stops (Números 33:18-36) can't be placed.
  { id: "cades", site: "cades", years: [-1511, -1474], story: [{ place: "cades", year: -1512 }, { place: "cades", year: -1474 }], orderFrom: -1512, censusFrom: -1474, manna: true },
  { id: "hor", site: "hor", years: [], story: [{ place: "hor", year: -1474 }], orderFrom: -1512, censusFrom: -1474, manna: true },
  // The plains of Moab, from Bet-Jesimot to Abel-Sitim (Números 33:49), where
  // Moisés died (Deuteronomio 34:1, 8).
  { id: "moab", site: "llanuras-de-moab", years: [-1473], story: [{ place: "nebo", year: -1473 }, { place: "sitim", year: -1473 }], orderFrom: -1512, censusFrom: -1474, manna: true },
  // Guilgal, from the 10th of the first month (Josué 4:19), the camp of the
  // conquest (Josué 10:15, 43; 14:6) until the tent of meeting went to Siló
  // (Josué 18:1). The manna stopped there (Josué 5:12).
  { id: "guilgal", site: "guilgal", years: [-1472, -1471, -1470, -1469, -1468], story: [{ place: "guilgal", year: -1473 }, { place: "jerico", year: -1473 }, { place: "gabaon", year: -1473 }], orderFrom: -1512, censusFrom: -1474, manna: false, noPillar: true },
];

// --- The layout --------------------------------------------------------------

// Tents on a grid: a slot every 12 m (an 8 × 6 m tent with its ropes), a
// lane of 8 m more every 8 slots (the "ways across" of Perspicacia
// «Campamento», after Josefo).
export const PITCH = 12;
export const BLOCK = 8;
export const LANE = 8;
export const slotPos = (k: number) => (k === 0 ? 0 : Math.sign(k) * (Math.abs(k) * PITCH + Math.floor((Math.abs(k) - 1) / BLOCK) * LANE));
const MAX_RING = 900; // ~11 km out
// The court, 100 × 50 codos (44.5 × 22.2 m, Éxodo 27:9-18; Perspicacia «Tabernáculo»).
export const COURT: [number, number] = [44.5, 22.2];
// 2,000 codos (Josué 3:4): the space some commentators suppose between the
// tribes and the tabernacle (Perspicacia «Campamento»). Kept where the ground
// is open enough; at Sinaí the tribes start right after the Levites.
const GAP = 890;
export const BIG_CHUNK = 1000;
export const CELL = 250;

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export type Layout = {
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
  /** First and last tent of each run drawn from afar, by block. */
  runs: Map<string, Int32Array>;
  tribe: Int8Array;
  /** The tents of each block and cell, by key. */
  chunks: Map<string, Int32Array>;
  cells: Map<string, Int32Array>;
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

const typed = (m: Map<string, number[]>) => new Map([...m].map(([k, l]) => [k, Int32Array.from(l)]));

type PackedBlocks = { keys: string[]; ends: Int32Array; tents: Int32Array };
/** A layout as the worker hands it over: a few arrays given away, not ~1,000 lists copied. */
export type PackedLayout = Omit<Layout, "chunks" | "cells" | "runs"> & { runs: PackedBlocks; chunks: PackedBlocks; cells: PackedBlocks };
export function packLayout(l: Layout): { packed: PackedLayout; transfer: ArrayBuffer[] } {
  const pack = (m: Map<string, Int32Array>): PackedBlocks => {
    const ends = new Int32Array(m.size);
    const tents = new Int32Array([...m.values()].reduce((n, t) => n + t.length, 0));
    let at = 0;
    [...m.values()].forEach((t, k) => {
      tents.set(t, at);
      ends[k] = at += t.length;
    });
    return { keys: [...m.keys()], ends, tents };
  };
  const packed = { ...l, runs: pack(l.runs), chunks: pack(l.chunks), cells: pack(l.cells) };
  const transfer = [l.e, l.s, l.yaw, l.tone, l.size, packed.runs.ends, packed.runs.tents, l.tribe, l.occupied.bits, packed.chunks.ends, packed.chunks.tents, packed.cells.ends, packed.cells.tents].map((a) => a.buffer as ArrayBuffer);
  return { packed, transfer };
}
export function unpackLayout(p: PackedLayout): Layout {
  const unpack = (b: PackedBlocks) => new Map(b.keys.map((key, k) => [key, b.tents.subarray(k ? b.ends[k - 1] : 0, b.ends[k])]));
  // The stay as this side has it (it came as a copy).
  return { ...p, stay: STAYS.find((s) => s.id === p.stay.id)!, runs: unpack(p.runs), chunks: unpack(p.chunks), cells: unpack(p.cells) };
}

function decodeBits(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const keyOf = (e: number, s: number, size: number) => `${Math.floor(e / size)},${Math.floor(s / size)}`;

/**
 * Lays out a stay in steps of a few milliseconds (frameWork.ts): Sinaí's
 * camp in one go took ~0.45 s on the Mac, a frozen picture when a step of
 * the Éxodo started. A step ends once 3 ms are used.
 */
export function* layoutSteps(stay: Stay, year: number, centre: (lat: number, lon: number) => [number, number], perMeter: { lat: number; lon: number }): Generator<unknown, Layout, undefined> {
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
  const list = { e: [] as number[], s: [] as number[], yaw: [] as number[], tone: [] as number[], size: [] as number[], order: [] as number[], tribe: [] as number[] };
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
    // Runs go along columns on two sides of the camp and rows on the
    // others. Sort by direction, row, then slot, using the drawn yaw.
    const along = Math.abs(Math.sin(Math.fround(yaw))) > 0.7;
    list.order.push(along ? 2 ** 32 + i * 65536 + j : j * 65536 + i);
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
      let order = new Uint32Array(slots.length);
      for (let q = 0; q < order.length; q++) order[q] = q;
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
          const [i, j] = slots[order[q]];
          // A fold for the family's sheep and goats now and then (Éxodo 12:38).
          if (random() < 0.02) pens.push({ e: slotPos(i), s: slotPos(j), yaw: random() * 6.28, big: false });
          else add(i, j, FACE[side] + (random() - 0.5) * 0.12, k, 1, 1.6);
          sumE += slotPos(i);
          sumS += slotPos(j);
          const d = dist(i, j);
          // The banner of the tribe before its tents, toward the tabernacle.
          const mid = Math.abs(angle[order[q]] - angle[order[at + (count >> 1)]]);
          if (d + mid * 4000 < frontD) {
            frontD = d + mid * 4000;
            front = [i, j];
          }
        }
        if (front) banners.push({ e: slotPos(front[0]) - dx * 16, s: slotPos(front[1]) - dz * 16, tribe: k, lead: LEADS.has(t.name) });
        at += count;
      }
      sides.push({ name: TRIBES.find((t) => t.side === side && LEADS.has(t.name))!.name, e: sumE / Math.max(1, slots.length), s: sumS / Math.max(1, slots.length), tents: slots.length });
      // The folds below only sample the last 4,000 sorted slots.
      if (side === 1 || side === 2) bySide[side] = Array.from(order.subarray(-4000), (q) => slots[q]);
      else bySide[side] = [];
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
        if (stay.oasis && Math.hypot(e, s) < stay.oasis) continue;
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
  const pillar: [number, number] = ordered ? [-COURT[0] / 2 + 6.5, 0] : meeting ? [meeting[0] + 12, meeting[1]] : [0, stay.oasis ? -stay.oasis - 30 : -40];
  // Nearby tents share both keys. Intern a block name once instead of
  // formatting two strings for every one of the 300,000 tents.
  const blocks = (size: number) => {
    const byCell = new Map<number, number[]>();
    const named = new Map<string, number[]>();
    const insert = (k: number) => {
      const x = Math.floor(e[k] / size);
      const z = Math.floor(s[k] / size);
      const key = x * 65536 + z;
      let block = byCell.get(key);
      if (!block) {
        block = [];
        byCell.set(key, block);
        named.set(`${x},${z}`, block);
      }
      block.push(k);
    };
    return { named, insert };
  };
  const chunks = blocks(BIG_CHUNK);
  const cells = blocks(CELL);
  let e0 = Infinity;
  let s0 = Infinity;
  let e1 = -Infinity;
  let s1 = -Infinity;
  for (let k = 0; k < n; k++) {
    if (due()) {
      yield "blocks";
      resumed();
    }
    chunks.insert(k);
    cells.insert(k);
    e0 = Math.min(e0, e[k]);
    s0 = Math.min(s0, s[k]);
    e1 = Math.max(e1, e[k]);
    s1 = Math.max(s1, s[k]);
  }
  // Prepare the far ridges in the layout worker. Only the two ends
  // reach the drawing thread, which sets them on today's terrain.
  const yaw = new Float32Array(list.yaw);
  const runs = new Map<string, Int32Array>();
  const order = list.order;
  for (const [key, tents] of chunks.named) {
    // Keep the tents themselves in arrival order for striking the camp.
    const sorted = tents.slice().sort((a, b) => order[a] - order[b]);
    const ends: number[] = [];
    for (let k = 0; k < sorted.length; ) {
      const first = sorted[k++];
      let last = first;
      while (k < sorted.length && order[sorted[k]] === order[last] + 1 && order[last] - order[first] < 4) last = sorted[k++];
      ends.push(first, last);
    }
    runs.set(key, Int32Array.from(ends));
    if (performance.now() - since > 3) {
      yield "rows";
      resumed();
    }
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
  if (stay.oasis) mark(0, 0, stay.oasis);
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
    yaw,
    tone: new Uint8Array(list.tone),
    size: new Float32Array(list.size),
    runs,
    tribe: new Int8Array(list.tribe),
    chunks: typed(chunks.named),
    cells: typed(cells.named),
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
