// The countryside at work (roadmap row 29): people and animals in the
// fields round the towns of the year, doing what the season asks of each
// parcel (farmland.ts `parcels()` and `WORK`), and the workplaces outside the
// towns. Research: Perspicacia «Agricultura», «Cosecha», «Espigar», «Trillar»,
// «Aventar», «Vid», «Olivo», «Alfarero», «Cal», «Pesca», «Cedro»; the
// vegetation notes in ~/trivia-research-cache/research/vegetation.md.
//
// - Ploughing and sowing in the autumn (Isaías 28:24, 25): a ploughman
//   behind a yoke of oxen along the rows, a sower after them.
// - The barley harvest at Passover and the wheat at Pentecost: reapers
//   across the parcel moving along the rows, binders behind them, sheaves
//   stood in stooks over what is reaped (Rut 2:7, 15).
// - Gleaners in the reaped fields and stubble, as Rut (Rut 2:2, 3, 23).
// - Flax pulled (Josué 2:6); vines pruned (Isaías 18:5) and the vintage with
//   its baskets (Jueces 9:27); olives beaten under the trees (Deuteronomio
//   24:20); oxen treading the grain on the threshing floor (Deuteronomio 25:4)
//   from the barley harvest to the end of summer, with a man winnowing.
// - Shepherds with their flocks on fallow and pasture (Lucas 2:8).
// - A lime kiln and a potter's yard outside each walled town (Jeremías 18:2-4);
//   Jerusalén's potters toward the Hinnom valley and the Potsherd Gate
//   (Jeremías 19:2).
// - Fishermen in their boats on the Mar de Galilea (Marcos 1:16-20).
// - Loggers and oxen hauling cedar in the Lebanon (1 Reyes 5:6-9).
//
// Only walking and standing clips exist for the people, so work is shown by
// where they are, which way they face and how fast they move (reapers creep
// along a row and stop, a ploughman walks the furrow and turns), not by
// stooping or swinging. Everything near the camera only; each copy's place is
// a pure function of the clock, so nothing piles up over time. Counts follow
// the memory budget (memory.ts).
//
// Cost: the moving copies cost the model layer every frame (their stretch
// of its buffers is written again), so a crew moves only while it can be
// seen to: under ~3 px tall its copies stand still as plain copies (a pose
// held), and move again from ~6 px; the switch is a new set of copies, at
// most every 1.5 s. Those that move are moved every frame while big (over
// ~10 px), 15 times a second when small, 4 times as specks, and once a
// second out of view. The props never move. The ground under a copy is read
// again only after it has moved half a metre or the ground changed. Nothing
// is allocated per frame.
import * as THREE from "three";
import { METER } from "./units";
import { hash2, type Ecology, type Fields } from "./ecology";
import { CROP, WORK, fieldUniforms, type CountryTown, type Farmland, type Parcel } from "./farmland";
import { createHamlets, type Hamlet, type HamletContext } from "./hamlets";
import { QUARRY_FLOOR } from "./buildings";
import { BUDGET } from "./memory";
import { drawnSea } from "./water";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";
import { MODELS, type ModelInstance } from "./models";

export type CountrysideContext = {
  farmland: Farmland;
  groundAt: (x: number, z: number) => number;
  project: (lat: number, lon: number) => [number, number];
  /** Whether a world point is on the Mar de Galilea. */
  isLake: (x: number, z: number) => boolean;
  /** Slope, water and roads where a workplace is set down. */
  ecology: Ecology;
  /** What the hamlets' places are worked out from (hamlets.ts). */
  hamlets: Pick<HamletContext, "unproject" | "coarseHeight" | "land" | "inWater">;
  /** Where the workplaces are looked for, in steps (none: at once). */
  work?: FrameWork;
  /** The view: which crews are on screen and how big they look. */
  camera: THREE.PerspectiveCamera;
};

// The animals that walk the map (people are the models with walking clips).
const ANIMALS = new Set(["sheep", "goat", "donkey", "camel", "ox", "horse"]);
/** A person or an animal (for the people layer in «Capas»). */
export const isLiving = (model: string) => ANIMALS.has(model) || !!MODELS[model]?.anim || /^(israelite|soldier|water-carrier|levite|pharisee|merchant$|roman-|greek-|egyptian-|centurion|priest)/.test(model);

/** How near the camera's target the countryside works (world units: 1 = 10 km). */
const RANGE = 0.1;
/** Beyond this camera distance, nobody is shown (too small to see). */
const SHOWN_WITHIN = 0.35;
/** The hamlets: how far from the view's target they are shown, and up to what camera distance (world units). */
const HAMLETS = 0.45;
const HAMLETS_WITHIN = 1.2;
/** Room round what stands in a hamlet, in metres: none of its fields there (the rest: 9). */
const SPOT: Record<string, number> = { farmstead: 11, "threshing-floor": 10, sheepfold: 11, "bread-oven": 4, "olive-tree": 5 };
/** The models that are a place of work, not who works there. */
const WORKPLACES = new Set(["lime-kiln", "potter-yard", "smithy", "tannery", "quarry", "farmstead", "fishing-boat"]);
/**
 * Where smoke leaves a workplace: metres in the model's own frame
 * (buildings.ts limeKiln, potterYard), puffs a second, how wide the mouth is
 * and how big the puffs. A lime kiln burned for days, thick and pale
 * (Isaías 33:12); the potter's is a small wood fire.
 */
const SMOKES: Record<string, { at: [number, number, number]; rate: number; spread: number; scale: number }> = {
  "lime-kiln": { at: [0, 2.8, 0], rate: 4, spread: 1.1, scale: 1.9 },
  "smithy": { at: [-1.3, 3, -1.15], rate: 2, spread: 0.25, scale: 1 },
  "potter-yard": { at: [-3.4, 1.7, -1.3], rate: 2.2, spread: 0.3, scale: 1.1 },
};
/** The trodden ground round each, metres: nothing grows there. */
const YARDS: Record<string, number> = { "lime-kiln": 5.5, "potter-yard": 6, smithy: 5.5, tannery: 8, quarry: 8.5, farmstead: 8.8 };
/** Smoke over a workplace, in world units. */
export type WorkSmoke = { x: number; y: number; z: number; rate: number; spread: number; scale: number };
/** A person's height in metres, for how big a crew looks. */
const PERSON = 1.7;
/** The ground is read again after a copy has moved this far. */
const REGROUND = 0.5 * METER;
/** A crew's people this small (px) stand still as plain copies; this big, they move again. */
const FIX_BELOW = 3;
const MOVE_ABOVE = 6;
/** Seconds between two changes of which crews move (each a new set of the map's copies). */
const RESTATE = 1.5;

/** A copy and where it is at second t; the ground under it as last read (gx, gz, gy). */
type Member = { inst: ModelInstance; move: (t: number, out: Place) => void; gx: number; gz: number; gy: number; epoch: number; prop: boolean };
/** y: NaN stands it on the ground. */
type Place = { x: number; z: number; yaw: number; y: number };
/** Who works where (x, z and a radius, for the view tests); when it is moved next, and how often. */
type Crew = { key: string; members: Member[]; x: number; z: number; r: number; y: number; next: number; every: number; fixed: boolean; px: number; always: boolean };

const PEOPLE = { man: "israelite-man", farmer: "israelite-farmer", woman: "israelite-woman", child: "israelite-child", shepherd: "israelite-shepherd", elder: "israelite-elder", fisher: "israelite-fisherman", potter: "potter" };

// Where the Lebanon's cedars were cut (an illustration: the high western
// slopes, where cedars still stand).
const LOGGING: [number, number][] = [
  [34.245, 36.05],
  [34.12, 35.92],
  [33.98, 35.82],
  [33.85, 35.75],
];
// The Mar de Galilea (the boats fish there, off the towns on its shore:
// Mateo 4:18; Lucas 5:1-7), not the Mar Muerto, where nothing lives.
const GALILEE = { lat: [32.69, 32.93], lon: [35.5, 35.67] };

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Is (x, z) inside the polygon? */
const inside = (x: number, z: number, poly: [number, number][]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};

export function createCountryside(ctx: CountrysideContext) {
  const budget = BUDGET.tier === "low" ? 120 : 420;
  let crews = new Map<string, Crew>();
  let list: ModelInstance[] = [];
  let places: ModelInstance[] = [];
  // The smoke over the places shown; made again when they change or the ground does.
  let smoke: WorkSmoke[] = [];
  // Their yards, and a key that changes with them.
  let yards: { x: number; z: number; r: number }[] = [];
  let yardsOf: ModelInstance[] | null = null;
  let yardKey = "";
  let smokeOf: { places: ModelInstance[]; epoch: number; homes: ModelInstance[] } | null = null;
  let shown = true;
  let at = { x: Infinity, z: Infinity, version: -1, season: -1, near: false };
  const tmp: Place = { x: 0, z: 0, yaw: 0, y: NaN };
  // Bumped when the ground changes (finer tiles, the relief): every copy reads it again.
  let epoch = 0;
  // A point whose ground height is watched for a change of relief.
  const ref = { x: 0, z: 0, y: NaN };
  let lakeLevel = NaN;
  // Scratch, so that a frame allocates nothing.
  const pp = { d: 0, back: false };
  const wd = { du: 0, dv: 0 };
  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  const eye = new THREE.Vector3();

  // Whether the copies move is set per crew (`fixed`). A prop near enough to
  // see goes with its crew's moving copies though it stays put: new ground
  // then reaches it the next frame, not with the next whole set of copies.
  const inst = (model: string): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true });
  const member = (i: ModelInstance, move: (t: number, out: Place) => void, prop = false): Member => ({ inst: i, move, gx: Infinity, gz: Infinity, gy: 0, epoch: -1, prop });
  const crewOf = (key: string, members: Member[], x: number, z: number, r: number, always = false): Crew => ({ key, members, x, z, r, y: ctx.groundAt(x, z), next: 0, every: 0, fixed: false, px: Infinity, always });
  // --- The hamlets (hamlets.ts): still copies, chosen on their own ------------------
  const hamlets = createHamlets({
    ...ctx.hamlets,
    roadDistance: ctx.ecology.roadDistance,
    roads: ctx.ecology.roadLines,
    towns: () => ctx.farmland.towns().map((t) => ({ x: t.x, z: t.z, r: t.r + ctx.farmland.reachOf(t), core: t.r })),
    year: ctx.farmland.year,
  });
  let homes: ModelInstance[] = [];
  let homesAt = { x: Infinity, z: Infinity, on: false, epoch: -1 };
  let homesEpoch = 0;
  let homesKey = "";
  // The hamlets whose fields, path and smoke are out: they go a little later than they come.
  let settled: Hamlet[] = [];
  let settledKey = "";
  // Counts the changes of the year's towns and ways, which the fields keep off.
  let relays = 0;
  let trodden: { key: string; lines: [number, number][][]; patches: [number, number, number][] } = { key: "", lines: [], patches: [] };
  /** The hamlets round the view as farmland.ts takes them, with their paths and trodden ground for roads.ts. */
  const settle = (x: number, z: number) => {
    const before = new Set(settled.map((h) => h.key));
    settled = hamlets.round(x, z, HAMLETS * 1.35).filter((h) => before.has(h.key) || Math.hypot(h.x - x, h.z - z) < HAMLETS);
    const key = `${relays}|${settled.map((h) => h.key).join(";")}`;
    if (key === settledKey) return;
    settledKey = key;
    ctx.farmland.setHamlets(
      settled.map((h) => ({
        id: `hamlet:${h.key}`,
        key: `${relays}|${h.x},${h.z}`,
        x: h.x,
        z: h.z,
        r: 28 * METER,
        poly: null,
        open: "hamlet",
        exits: [],
        spots: h.dwellings.map((w): [number, number, number] => [w.x, w.z, (SPOT[w.model] ?? 9) * METER]),
        plots: 2 + h.houses * 3,
      }))
    );
    trodden = {
      key,
      lines: settled.map((h) => hamlets.wayOf(h)).filter((w) => w !== null),
      patches: settled.flatMap((h): [number, number, number][] => [[h.x, h.z, (17 + h.houses) * METER], ...(h.floor ? [[h.floor.x, h.floor.z, 12 * METER] as [number, number, number]] : [])]),
    };
  };
  // Which crews move changes now and then (a new set of copies).
  let restate = false;
  let lastRestate = -Infinity;
  let restateCount = 0;

  /** A parcel's own frame: u along the rows, v across, in metres from its middle. */
  const frame = (p: Parcel) => {
    const ca = Math.cos(p.angle);
    const sa = Math.sin(p.angle);
    // Kept inside the parcel's box, a little in from its edges.
    const U = (p.hw / METER) * 0.8;
    const V = (p.hd / METER) * 0.8;
    const to = (u: number, v: number, out: Place, yaw = 0) => {
      out.x = p.cx + (u * ca - v * sa) * METER;
      out.z = p.cz + (u * sa + v * ca) * METER;
      // The rows run along (ca, sa) in x, z: facing along them.
      out.yaw = Math.atan2(ca, sa) + yaw;
      return out;
    };
    return { U, V, to };
  };

  /** Back and forth along a lane: where along it at time t (metres), and whether going back (scratch: read at once). */
  const pingPong = (t: number, length: number, speed: number, phase: number) => {
    const period = (2 * length) / speed;
    const k = (((t / period + phase) % 1) + 1) % 1;
    pp.back = k >= 0.5;
    pp.d = (pp.back ? 1 - k : k) * 2 * length;
    return pp;
  };

  /** Wandering slowly about a point: smooth noise, the same for the same t (scratch: read at once). */
  const wander = (t: number, seed: number, r: number) => {
    const a = Math.sin(t * 0.05 + seed * 7) * 0.6 + Math.sin(t * 0.13 + seed * 3) * 0.4;
    const b = Math.cos(t * 0.04 + seed * 5) * 0.6 + Math.sin(t * 0.11 + seed * 2) * 0.4;
    wd.du = a * r;
    wd.dv = b * r;
    return wd;
  };

  // The threshing on a floor: oxen treading the grain round it, a man winnowing to the wind.
  const threshing = (sx: number, sz: number): Crew => {
    const seed = Math.round(sx / METER) * 31 + Math.round(sz / METER);
    const members: Member[] = [];
    for (let i = 0; i < 2; i++)
      members.push(
        member(inst("ox"), (t, o) => {
          const a = t * 0.13 + i * 0.5 + seed;
          o.x = sx + Math.cos(a) * (4 - i * 1.2) * METER;
          o.z = sz + Math.sin(a) * (4 - i * 1.2) * METER;
          o.yaw = Math.atan2(-Math.sin(a), Math.cos(a));
        })
      );
    members.push(
      member(inst(PEOPLE.farmer), (t, o) => {
        const a = t * 0.13 + seed + 0.9;
        o.x = sx + Math.cos(a) * 2.2 * METER;
        o.z = sz + Math.sin(a) * 2.2 * METER;
        o.yaw = Math.atan2(-Math.sin(a), Math.cos(a));
      })
    );
    members.push(
      member(inst(PEOPLE.man), (t, o) => {
        o.x = sx + 9 * METER;
        o.z = sz + 2 * METER;
        o.yaw = -Math.PI / 2 + Math.sin(t * 0.3) * 0.3;
      })
    );
    return crewOf(`thresh:${seed}`, members, sx, sz, 10 * METER);
  };

  // --- The crews, by work -----------------------------------------------------------
  const crewFor = (p: Parcel, work: string): Crew | null => {
    const f = frame(p);
    if (f.U < 6 || f.V < 4) return null;
    const seed = p.id;
    const members: Member[] = [];
    const add = (model: string, move: (t: number, out: Place) => void) => members.push(member(inst(model), move));
    const r = (k: number) => hash2(seed, k, 31);
    switch (work) {
      case "plough-sow":
      case "plough": {
        // A yoke of oxen and the ploughman walking the furrows, lane by lane.
        const lanes = Math.max(2, Math.floor((f.V * 2) / 3));
        const speed = 0.7;
        const at = (t: number, behind: number, across: number, out: Place) => {
          const lap = (2 * f.U * 2) / speed;
          const lane = Math.floor(t / (lap / 2) + r(1) * lanes) % lanes;
          const { d, back } = pingPong(t, f.U * 2, speed, r(2));
          const u = -f.U + (back ? d + behind : d - behind);
          return f.to(Math.max(-f.U, Math.min(f.U, u)), -f.V + (lane * 2 * f.V) / lanes + across, out, back ? Math.PI : 0);
        };
        add("ox", (t, o) => at(t, -2.2, -0.75, o));
        add("ox", (t, o) => at(t, -2.2, 0.75, o));
        add(PEOPLE.farmer, (t, o) => at(t, 1.5, 0, o));
        // The sower scatters seed over what is ploughed (Mateo 13:3, 4).
        if (work === "plough-sow") add(PEOPLE.man, (t, o) => at(t + 40, 0, f.V * 0.4, o));
        break;
      }
      case "reap": {
        // A line of reapers across the parcel creeping along the rows,
        // binders behind them, the sheaves stood in stooks over the reaped part.
        const n = 3 + Math.floor(r(3) * 3);
        const length = f.U * 2;
        // How far the reaping has come: slowly through the hours, a parcel per day.
        const front = (t: number) => -f.U + ((t * 0.08 + r(4) * length) % length);
        for (let i = 0; i < n; i++) {
          const v = -f.V + ((i + 0.5) / n) * 2 * f.V;
          // Each moves in short steps: a stretch, then a pause (cutting).
          add(i % 3 === 2 ? PEOPLE.man : PEOPLE.farmer, (t, o) => {
            const step = Math.floor(t / 4 + i * 0.3);
            const within = smooth(0, 1.2, t / 4 + i * 0.3 - step);
            f.to(front(t) - 0.3 + within * 0.3 + (i % 2) * 0.6, v, o);
          });
        }
        for (let i = 0; i < Math.ceil(n / 2); i++) {
          const v = -f.V + ((i * 2 + 1) / n) * 2 * f.V;
          add(PEOPLE.woman, (t, o) => {
            const w = wander(t, seed + i, 1.5);
            f.to(front(t) - 6 - w.du, v + w.dv, o, Math.PI);
          });
        }
        // Stooks in rows over the reaped ground behind the line, each in its
        // place, shown once the reapers are well past it. Shrunk to nothing
        // until then: a new size reaches both model layers the same frame, a
        // hidden flag only when the copies are set again.
        const stooks = Math.min(12, Math.floor(length / 8));
        for (let i = 0; i < stooks; i++) {
          const u = -f.U + 4 + (i % 6) * 9 + Math.floor(i / 6) * 4;
          const v = -f.V + 3 + ((i * 7) % 5) * ((2 * f.V - 6) / 4);
          const s = inst("sheaves");
          members.push(
            member(s, (t, o) => {
              f.to(u, v, o, i);
              s.scale = u < front(t) - 8 ? 1 : 0.001;
            })
          );
        }
        // The sheaf the binders are tying, behind the line.
        add("sheaves", (t, o) => f.to(front(t) - 12, -f.V + 2, o));
        break;
      }
      case "glean": {
        // A few women and children gleaning the ears left behind (Rut 2:2, 3).
        const n = 2 + Math.floor(r(5) * 3);
        for (let i = 0; i < n; i++) {
          const hu = (r(10 + i) - 0.5) * f.U * 1.4;
          const hv = (r(20 + i) - 0.5) * f.V * 1.4;
          add(i === 2 ? PEOPLE.child : PEOPLE.woman, (t, o) => {
            const w = wander(t, seed * 3 + i, Math.min(f.U, f.V) * 0.5);
            f.to(hu + w.du, hv + w.dv, o, Math.atan2(Math.cos(t * 0.05 + i), Math.sin(t * 0.04 + i)));
          });
        }
        break;
      }
      case "pull-flax":
      case "prune": {
        const n = work === "prune" ? 1 + Math.floor(r(6) * 2) : 2 + Math.floor(r(6) * 2);
        for (let i = 0; i < n; i++) {
          const v = -f.V + ((i + 0.5) / n) * 2 * f.V;
          add(i ? PEOPLE.man : PEOPLE.farmer, (t, o) => {
            const { d, back } = pingPong(t, f.U * 2, 0.12, r(7 + i));
            f.to(-f.U + d, v, o, back ? Math.PI : 0);
          });
        }
        break;
      }
      case "vintage":
      case "beat-olives": {
        // Among the trees or the vines: moving from one to the next and
        // standing at each a while; a donkey to carry the baskets.
        const n = 3 + Math.floor(r(8) * 2);
        for (let i = 0; i < n; i++) {
          const model = i === 0 ? PEOPLE.farmer : i === 1 ? PEOPLE.woman : i === 2 ? PEOPLE.child : PEOPLE.man;
          add(model, (t, o) => {
            const hop = Math.floor(t / 10 + i * 0.37);
            const k = smooth(0, 0.25, t / 10 + i * 0.37 - hop);
            const au = (hash2(seed, hop * 7 + i, 1) - 0.5) * f.U * 1.6;
            const av = (hash2(seed, hop * 7 + i, 2) - 0.5) * f.V * 1.6;
            const bu = (hash2(seed, (hop - 1) * 7 + i, 1) - 0.5) * f.U * 1.6;
            const bv = (hash2(seed, (hop - 1) * 7 + i, 2) - 0.5) * f.V * 1.6;
            f.to(bu + (au - bu) * k, bv + (av - bv) * k, o, Math.atan2(av - bv, au - bu) - Math.PI / 2);
          });
        }
        add("donkey", (t, o) => f.to(-f.U * 0.9, f.V * 0.7, o, Math.sin(t * 0.1) * 0.5));
        break;
      }
      case "flock": {
        // A shepherd and his flock grazing, slowly drifting over the pasture.
        const n = 8 + Math.floor(r(9) * 10);
        const R = Math.min(f.U, f.V) * 0.5;
        add(PEOPLE.shepherd, (t, o) => {
          const c = wander(t * 0.6, seed, R);
          f.to(c.du - 6, c.dv, o, 0);
        });
        for (let i = 0; i < n; i++) {
          const hu = (r(40 + i) - 0.5) * 14;
          const hv = (r(60 + i) - 0.5) * 10;
          const turn = (r(90 + i) - 0.5) * 6;
          add(r(80 + i) < 0.6 ? "sheep" : "goat", (t, o) => {
            const c = wander(t * 0.6, seed, R);
            const cu = c.du;
            const cv = c.dv;
            const w = wander(t, seed * 7 + i, 2.5);
            f.to(cu + hu + w.du, cv + hv + w.dv, o, turn + Math.sin(t * 0.07 + i));
          });
        }
        break;
      }
      default:
        return null;
    }
    return crewOf(`${p.id}:${work}`, members, p.cx, p.cz, p.r);
  };

  /** The work in a parcel this season, if any (farmland.ts WORK), or a flock on fallow. */
  const workOf = (p: Parcel, season: number) => {
    const share = hash2(p.id, 5, 77);
    const works = (WORK[p.kind] ?? []).filter((w) => season >= w.season[0] && season <= w.season[1]);
    // About a third of the parcels in season are being worked at once.
    if (works.length && share < 0.38) return works[Math.floor(hash2(p.id, 6, 77) * works.length)].work;
    if (p.kind === CROP.fallow && share < 0.3) return "flock";
    return null;
  };

  /** Water as drawn now (sceneLand.ts underWater), or the lake itself. */
  const wet = (x: number, z: number) => ctx.isLake(x, z) || ctx.hamlets.inWater(x, z);

  /**
   * Open ground outside a walled town for a workplace: not in a field, on a
   * road, a street out of a gate, the town's own spots (threshing floor,
   * presses, folds), another town or water, and fairly level. Tried round the
   * town from `start`, further out each turn; null if there is none.
   */
  type Want = { size?: number; tries?: number; water?: number; fits?: (g: Fields) => boolean; taken?: { x: number; z: number }[] };
  type Spot = { x: number; z: number; a: number; up: number };
  function* freeSpot(town: CountryTown, towns: CountryTown[], start: number, from: number, want: Want = {}): Generator<unknown, Spot | null, undefined> {
    const size = (want.size ?? 0) * METER;
    for (let k = 0; k < (want.tries ?? 40); k++) {
      // The golden angle round the town, from `start`; a ring further out every 8 tries.
      const a = start + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35;
      const d = town.r + (from + Math.floor(k / 8) * 30) * METER;
      const x = town.x + Math.cos(a) * d;
      const z = town.z + Math.sin(a) * d;
      if (ctx.farmland.parcelAt(x, z) || wet(x, z)) continue;
      // The ecology works out a whole tile at its first point: a step each.
      yield;
      const g = ctx.ecology.sample(x, z);
      if (g.water > (want.water ?? 0.1) || g.slope > (want.fits ? 0.45 : 0.3) || (want.fits && !want.fits(g))) continue;
      if (want.taken?.some((o) => Math.hypot(o.x - x, o.z - z) < 40 * METER)) continue;
      // A big one: its corners off the fields and the water too.
      if (size && [0, 1, 2, 3, 4, 5].some((i) => ctx.farmland.parcelAt(x + Math.cos(i * 1.047) * size, z + Math.sin(i * 1.047) * size) || wet(x + Math.cos(i * 1.047) * size, z + Math.sin(i * 1.047) * size))) continue;
      if (ctx.ecology.roadDistance(x, z) < 12 * METER + size) continue;
      let blocked = false;
      for (const t of towns) {
        if (Math.hypot(t.x - x, t.z - z) > t.r + 0.05) continue;
        if (t.poly && inside(x, z, t.poly)) blocked = true;
        for (const [sx, sz, sr] of t.spots) if (Math.hypot(x - sx, z - sz) < sr + 10 * METER) blocked = true;
        for (const e of t.exits) for (const [px, pz] of e.points) if (Math.hypot(px - x, pz - z) < e.width / 2 + 10 * METER + size) blocked = true;
        if (blocked) break;
      }
      if (!blocked) return { x, z, a, up: Math.atan2(-g.gx, -g.gz) };
    }
    return null;
  }
  /** A place found on coarser ground: still level and dry on the ground there is now? */
  const stillFits = (s: { x: number; z: number }) => {
    const g = ctx.ecology.sample(s.x, s.z);
    return g.water <= 0.35 && g.slope <= 0.5 && !wet(s.x, s.z);
  };
  // Workplaces found, by town and kind, and on which layout of the towns
  // (the search reads the ecology: once a layout). It ran in the frame that
  // cut to a town, 30 ms in ground nobody had read: now in steps, and the
  // town's workers come a few frames after. Meanwhile the ones found on the
  // layout before stay.
  let spotsOf = -1;
  const spotCache = new Map<string, { spot: Spot | null; layout: number; town: string }>();
  const searches = new Map<string, WorkHandle>();
  const townKey = (t: CountryTown) => `${t.id}:${t.key}`;
  const search = (town: CountryTown, towns: CountryTown[]) => {
    const name = townKey(town);
    if (searches.has(name)) return;
    const layout = spotsOf;
    const steps = function* () {
      const taken: { x: number; z: number }[] = [];
      for (const s of kindsOf(town)) {
        const key = spotKey(s, town);
        const known = spotCache.get(key);
        const spot = known?.layout === layout ? known.spot : yield* freeSpot(town, towns, s.start, s.from, s.want && { ...s.want, taken });
        spotCache.set(key, { spot, layout, town: name });
        if (spot) taken.push(spot);
      }
      searches.delete(name);
      // Chosen again, with them.
      at.version = NaN;
    };
    if (ctx.work) searches.set(name, ctx.work.add(`workplaces ${town.id}`, steps(), { drawless: true }));
    else runAll(steps());
  };
  const dropSearches = () => {
    for (const h of searches.values()) h.cancel();
    searches.clear();
  };

  type Kind = { model: string; id?: string; worker: string; start: number; from: number; stand?: [number, number, number, number?]; upslope?: boolean; want?: Want };
  /** What is worked at outside a walled town, in the order it is looked for. */
  const kindsOf = (town: CountryTown): Kind[] => {
    const seed = hash2(Math.round(town.x / METER), Math.round(town.z / METER), 5);
    const year = ctx.farmland.year();
    const [lat, lon] = ctx.hamlets.unproject(town.x, town.z);
    const israel = lat > 30.9 && lat < 33.4 && lon > 34.9 && lon < 36.3;
    // Off its water, on ground level enough for a house.
    const level = (g: Fields) => g.slope < 0.13;
    // `stand`: where its worker is, metres in the model's own frame, and which way he looks (0: out of the front); last, how high over the ground of the model's middle he stands (else: on the ground).
    return [
      { model: "lime-kiln", worker: PEOPLE.man, start: seed * Math.PI * 2, from: 45 },
      // Jerusalén's potters worked toward the Hinnom valley, by the
      // Potsherd Gate (Jeremías 19:2): south of the city (+z).
      { model: "potter-yard", worker: PEOPLE.potter, start: town.id === "jerusalen" ? Math.PI / 2 : seed * Math.PI * 2 + 1.3, from: 65 },
      // No smith in all of Israel in Saúl's time; the Philistines, on the
      // coast, had them (1 Samuel 13:19, 20).
      ...(israel && year >= -1117 && year <= -1078 ? [] : [{ model: "smithy", worker: PEOPLE.man, start: seed * Math.PI * 2 + 2.6, from: 30, stand: [0.2, 1.1, Math.PI] as [number, number, number], want: { size: 5, tries: 64, fits: level } }]),
      // By water: the tanner steeps and rinses the hides (wet: ~1 at the water, 0.6 some 250 m off;
      // the photo's water fades in over the last 300 m of dry land).
      { model: "tannery", worker: PEOPLE.elder, start: seed * Math.PI * 2 + 3.9, from: 40, stand: [-5.8, 2.2, Math.PI / 2], upslope: true, want: { size: 8, tries: 240, water: 0.3, fits: (g) => g.slope < 0.2 && g.wet > 0.6 } },
      // In a hillside's rock.
      { model: "quarry", worker: PEOPLE.man, start: seed * Math.PI * 2 + 5.1, from: 130, stand: [0.7, 0.9, Math.PI, QUARRY_FLOOR], upslope: true, want: { size: 9, tries: 96, fits: (g) => g.slope > 0.24 && g.sand < 0.6 } },
      ...[0, 1].map((i) => ({ model: "farmstead", id: `farmstead${i}`, worker: i ? PEOPLE.woman : PEOPLE.farmer, start: seed * Math.PI * 2 + 0.7 + i * 2.9, from: 260 + i * 130, stand: [0, 2.2, 0.6] as [number, number, number], want: { size: 9, tries: 96, fits: level } })),
    ];
  };
  const spotKey = (s: Kind, town: CountryTown) => `${s.id ?? s.model}:${town.id}:${town.key}`;

  // --- By the towns: threshing floors, kilns, potters ---------------------------------
  const townCrews = (x: number, z: number, season: number): Crew[] => {
    const out: Crew[] = [];
    const towns = ctx.farmland.towns();
    for (const town of towns) {
      if (town.razed || town.open === "camp") continue;
      if (Math.hypot(town.x - x, town.z - z) - town.r > RANGE) continue;
      // Threshing: oxen treading the grain round the floor, a man winnowing
      // to the wind (Rut 3:2), from the barley harvest (Nisán, when the
      // reaping starts) to the end of summer.
      if (season >= 0.42 && season < 0.88)
        for (const [sx, sz, sr] of town.spots) {
          if (Math.abs(sr - 14 * METER) > 0.1 * METER) continue;
          if (Math.hypot(sx - x, sz - z) > RANGE) continue;
          out.push(threshing(sx, sz));
        }
      // A lime kiln and a potter's yard outside a walled town, on open ground.
      if (town.poly && town.r > 60 * METER) {
        const kinds = kindsOf(town);
        if (kinds.some((s) => spotCache.get(spotKey(s, town))?.layout !== spotsOf)) search(town, towns);
        for (const s of kinds) {
          const id = s.id ?? s.model;
          const spot = spotCache.get(spotKey(s, town))?.spot;
          if (!spot || Math.hypot(spot.x - x, spot.z - z) > RANGE) continue;
          const { x: sx, z: sz, a } = spot;
          const prop = inst(s.model);
          const yaw = s.upslope ? spot.up : s.stand ? Math.atan2(-Math.cos(a), -Math.sin(a)) : a + Math.PI; // the new ones' fronts toward the town
          const [u, w, look, up] = s.stand ?? [0, 0, 0];
          out.push(
            crewOf(
              // Its place in the key: a spot found again on a new layout of
              // the fields (found first while they were still being laid out)
              // is a new crew, not the old one kept.
              `${id}:${town.id}:${Math.round(sx / METER)},${Math.round(sz / METER)}`,
              [
                member(prop, (_, o) => ((o.x = sx), (o.z = sz), (o.yaw = yaw)), true),
                member(inst(s.worker), (t, o) => s.stand ? ((o.x = sx + (u * Math.cos(yaw) + w * Math.sin(yaw)) * METER), (o.z = sz + (w * Math.cos(yaw) - u * Math.sin(yaw)) * METER), (o.yaw = yaw + look + Math.sin(t * 0.2) * 0.3), up && (o.y = ctx.groundAt(sx, sz) + up * METER)) : ((o.x = sx + Math.cos(a) * 4 * METER), (o.z = sz + Math.sin(a) * 4 * METER), (o.yaw = a + Math.PI + Math.sin(t * 0.2) * 0.4))),
              ],
              sx,
              sz,
              8 * METER
            )
          );
        }
      }
    }
    return out;
  };

  // --- On the lake and in the Lebanon ---------------------------------------------------
  const lakeY = () => {
    const [x, z] = ctx.project(32.83, 35.59);
    // From the water itself once drawn (a point of its ground read 1.6 m too low), the keel 60 cm under it with the 60 cm added below.
    if (Number.isFinite(drawnSea.galilea)) return drawnSea.galilea - 1.2 * METER;
    // The lake's ground reads 1 m under its surface (−213 against −212 m).
    return ctx.groundAt(x, z) * (212 / 213);
  };
  /**
   * Fishing grounds off the towns of the year on the lake's shore near
   * (x, z): open water 500 m to 1.5 km out from the town, at least 150 m
   * from any shore, up to three a town, apart from one another. Worked out
   * once a town (cached by its key).
   */
  const groundsCache = new Map<string, [number, number][]>();
  // The lake's box in world units (x0, x1, z0, z1).
  const corners = [ctx.project(GALILEE.lat[0], GALILEE.lon[0]), ctx.project(GALILEE.lat[1], GALILEE.lon[1])];
  const galilee = [Math.min(corners[0][0], corners[1][0]), Math.max(corners[0][0], corners[1][0]), Math.min(corners[0][1], corners[1][1]), Math.max(corners[0][1], corners[1][1])];
  const fishingGrounds = (x: number, z: number) => {
    const out: [number, number][] = [];
    for (const t of ctx.farmland.towns()) {
      if (t.razed || t.open === "camp" || Math.hypot(t.x - x, t.z - z) > RANGE * 3) continue;
      const key = `${t.id}:${t.key}`;
      let list = groundsCache.get(key);
      if (!list) {
        list = [];
        const open = (px: number, pz: number) => {
          if (px < galilee[0] || px > galilee[1] || pz < galilee[2] || pz > galilee[3] || !ctx.isLake(px, pz)) return false;
          for (let k = 0; k < 8; k++) if (!ctx.isLake(px + Math.cos(k * 0.785) * 150 * METER, pz + Math.sin(k * 0.785) * 150 * METER)) return false;
          return true;
        };
        const seed = hash2(Math.round(t.x / METER), Math.round(t.z / METER), 9) * Math.PI * 2;
        for (const d of [500, 800, 1100, 1500])
          for (let k = 0; k < 24 && list.length < 3; k++) {
            const a = seed + (k * Math.PI * 2) / 24;
            const px = t.x + Math.cos(a) * (t.r + d * METER);
            const pz = t.z + Math.sin(a) * (t.r + d * METER);
            if (list.every(([qx, qz]) => Math.hypot(qx - px, qz - pz) > 400 * METER) && open(px, pz)) list.push([px, pz]);
          }
        groundsCache.set(key, list);
      }
      out.push(...list);
    }
    return out;
  };
  const farCrews = (x: number, z: number): Crew[] => {
    const out: Crew[] = [];
    // Fishermen off the shore towns of the year (Capernaúm, Betsaida,
    // Magdala...): grounds found on the lake round each.
    for (const [i, [bx, bz]] of fishingGrounds(x, z).entries()) {
      if (Math.hypot(bx - x, bz - z) > RANGE * 2) continue;
      // A boat drifting while two men cast and haul the net (Mateo 4:18).
      const drift = (t: number, o: Place, along: number, across: number) => {
        const a = t * 0.01 + i;
        const yaw = i + Math.sin(t * 0.05) * 0.3;
        o.x = bx + Math.cos(a) * 25 * METER + (Math.sin(yaw) * along + Math.cos(yaw) * across) * METER;
        o.z = bz + Math.sin(a) * 15 * METER + (Math.cos(yaw) * along - Math.sin(yaw) * across) * METER;
        o.yaw = yaw;
        // On the crests a little above the still level, as the stories' boats
        // (tales.ts): the drawn waves move, the boat doesn't feel them, and at
        // the still level its hull sank under them.
        o.y = lakeLevel + (0.6 + (along || across ? 0.45 : 0)) * METER + Math.sin(t * 1.1 + i) * 0.08 * METER;
      };
      out.push(
        crewOf(
          `boat:${Math.round(bx / METER)},${Math.round(bz / METER)}`,
          [
            member(inst("fishing-boat"), (t, o) => drift(t, o, 0, 0)),
            member(inst(PEOPLE.fisher), (t, o) => (drift(t, o, 1.5, 0.6), (o.yaw += Math.PI / 2))),
            member(inst(PEOPLE.fisher), (t, o) => (drift(t, o, -1.8, -0.5), (o.yaw -= Math.PI / 2))),
          ],
          bx,
          bz,
          35 * METER,
          // A boat on the open lake is seen moving from far.
          true
        )
      );
    }
    // The cedar trade with Tiro and Sidón, from David's time on (2 Samuel 5:11;
    // 1 Reyes 5:6-10; Esdras 3:7).
    if (ctx.farmland.year() >= -1077)
      LOGGING.forEach(([lat, lon], i) => {
        const [cx, cz] = ctx.project(lat, lon);
        if (Math.hypot(cx - x, cz - z) > RANGE) return;
        // A yoke of oxen dragging a log down the slope and walking back up.
        const haul = (t: number, o: Place, behind: number, across: number) => {
          const { d, back } = pingPong(t, 120, 0.6, i * 0.3);
          const yaw = i * 1.7;
          const along = d - behind;
          o.x = cx + (Math.sin(yaw) * along + Math.cos(yaw) * across) * METER + 12 * METER;
          o.z = cz + (Math.cos(yaw) * along - Math.sin(yaw) * across) * METER;
          o.yaw = yaw + (back ? Math.PI : 0);
        };
        out.push(
          crewOf(
            `logging:${i}`,
            [
              member(inst("cedar-logs"), (_, o) => ((o.x = cx), (o.z = cz), (o.yaw = i)), true),
              member(inst("ox"), (t, o) => haul(t, o, 0, -0.75)),
              member(inst("ox"), (t, o) => haul(t, o, 0, 0.75)),
              member(inst("cedar-log"), (t, o) => haul(t, o, 7.5, 0)),
              member(inst(PEOPLE.man), (t, o) => haul(t, o, -2, 1.8)),
              member(inst(PEOPLE.man), (t, o) => ((o.x = cx - 6 * METER), (o.z = cz + 3 * METER), (o.yaw = i + Math.sin(t * 0.2)))),
              member(inst(PEOPLE.farmer), (_, o) => ((o.x = cx + 3 * METER), (o.z = cz - 5 * METER), (o.yaw = i + 2))),
            ],
            cx + 60 * METER,
            cz,
            130 * METER
          )
        );
      });
    return out;
  };

  /** Who is about in a hamlet: a woman, a child, a few goats. */
  const hamletCrews = (x: number, z: number): Crew[] =>
    hamlets.round(x, z, RANGE).map((h) => {
      const seed = Math.round(hash2(Math.round(h.x / METER), Math.round(h.z / METER), 12) * 1000);
      const about = (model: string, k: number, r: number) =>
        member(inst(model), (t, o) => {
          const w = wander(t + k * 40, seed + k, r);
          o.x = h.x + w.du * METER;
          o.z = h.z + w.dv * METER;
          o.yaw = seed + k * 2.3 + Math.sin(t * 0.07 + k) * 1.2;
        });
      return crewOf(`hamlet:${h.key}`, [about(PEOPLE.woman, 0, 5), about(PEOPLE.child, 1, 6), about("goat", 2, 7), about("goat", 3, 7), about("goat", 4, 7)], h.x, h.z, 10 * METER);
    });

  /** Chooses who works near the camera (when it moves on or the season or parcels change). */
  const choose = (x: number, z: number, season: number, t: number) => {
    const next = new Map<string, Crew>();
    let count = 0;
    lakeLevel = lakeY();
    const add = (c: Crew | null) => {
      if (!c || count + c.members.length > budget) return;
      // A crew already working keeps its copies (no pop on a small move).
      const kept = crews.get(c.key) ?? c;
      next.set(c.key, kept);
      count += kept.members.length;
    };
    for (const c of townCrews(x, z, season)) add(c);
    for (const c of farCrews(x, z)) add(c);
    for (const c of hamletCrews(x, z)) add(c);
    if (season >= 0.42 && season < 0.88) for (const h of hamlets.round(x, z, RANGE)) if (h.floor) add(threshing(h.floor.x, h.floor.z));
    const near = ctx.farmland
      .parcels()
      .map((p) => ({ p, d: Math.hypot(p.cx - x, p.cz - z) - p.r }))
      .filter((e) => e.d < RANGE)
      .sort((a, b) => a.d - b.d);
    for (const { p } of near) {
      if (count >= budget) break;
      const work = workOf(p, season);
      if (!work) continue;
      const key = `${p.id}:${work}`;
      add(crews.get(key) ?? crewFor(p, work));
    }
    const before = crews;
    crews = next;
    // The new crews: still or moving by how big they look now. Not the still
    // ones kept: posed again with the list unchanged, nobody would write them.
    for (const [key, c] of crews)
      if (!before.has(key)) {
        c.px = pxOf(c);
        setFixed(c, !c.always && c.px < FIX_BELOW, t);
      }
    list = [...crews.values()].flatMap((c) => c.members.map((m) => m.inst));
    places = list.filter((i) => WORKPLACES.has(i.model));
    ref.x = x;
    ref.z = z;
    ref.y = ctx.groundAt(x, z);
  };

  /** Moves a crew's copies to second t, reading the ground only where they moved. */
  const move = (c: Crew, t: number) => {
    for (const m of c.members) {
      tmp.y = NaN;
      m.move(t, tmp);
      let y = tmp.y;
      if (y !== y) {
        if (m.epoch !== epoch || Math.abs(tmp.x - m.gx) > REGROUND || Math.abs(tmp.z - m.gz) > REGROUND) {
          m.gx = tmp.x;
          m.gz = tmp.z;
          m.gy = ctx.groundAt(tmp.x, tmp.z);
          m.epoch = epoch;
        }
        y = m.gy;
      }
      m.inst.position.set(tmp.x, y, tmp.z);
      m.inst.yaw = tmp.yaw;
    }
  };

  // The view, for how big each crew looks.
  let pixels = 0;
  const view = () => {
    const cam = ctx.camera;
    cam.getWorldPosition(eye);
    projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen, cam.coordinateSystem, cam.reversedDepth);
    // A person's height in pixels at unit distance.
    pixels = ((typeof window !== "undefined" ? window.innerHeight : 800) / (2 * Math.tan((cam.fov * Math.PI) / 360))) * PERSON * METER;
  };
  /** How tall a person of the crew looks, in pixels. */
  const pxOf = (c: Crew) => pixels / Math.max(METER, Math.hypot(eye.x - c.x, eye.y - c.y, eye.z - c.z) - c.r);
  /** A crew's copies still (placed once at second t, plain copies) or moving. */
  let lastLook = -Infinity;
  /** Where the camera was at the last update. */
  const from = new THREE.Vector3(Infinity, 0, 0);
  const allStill = () => {
    for (const c of crews.values()) if (!c.fixed) return false;
    return true;
  };
  const setFixed = (c: Crew, fixed: boolean, t: number) => {
    c.fixed = fixed;
    for (const m of c.members) m.inst.dynamic = !fixed;
    move(c, t);
    c.next = 0;
  };

  const reground = () => {
    epoch++;
    homesEpoch++;
    for (const c of crews.values()) {
      c.y = ctx.groundAt(c.x, c.z);
      c.next = 0;
    }
    // The still copies are placed again: a new set.
    if ([...crews.values()].some((c) => c.fixed)) restate = true;
    // A kiln's place was found on the ground there was then: one now on a
    // steep or wet spot is looked for again.
    let moved = false;
    for (const [key, { spot }] of spotCache)
      if (!spot) spotCache.delete(key); // none found then: looked for again with the next choice
      else if (!stillFits(spot)) {
        spotCache.delete(key);
        moved = true;
      }
    if (moved) at.version = NaN;
  };

  return {
    /** What people work at here, for the name tags (inspect.ts): the kilns, the potters' yards, the fishing boats. The threshing floors are the towns'. */
    workplaces: () => places,
    /** On a workplace's trodden yard (sceneLand.ts keeps the plants off it)? */
    onYard: (x: number, z: number) => yards.some((y) => Math.abs(x - y.x) < y.r && Math.hypot(x - y.x, z - y.z) < y.r) || hamlets.onYard(x, z),
    /** The year's towns or roads changed (before the plants are laid again, which keep off the hamlets). */
    relay() {
      hamlets.reset();
      relays++;
      homesEpoch++;
    },
    /** Distance to the nearest hamlet's path (world units), up to ~100 m; Infinity beyond. */
    wayDistance: hamlets.wayDistance,
    /** The hamlets' paths and trodden ground (x, z, radius) near the view, for the roads' ring; the key changes with them. */
    trodden: () => trodden,
    /** The hamlets' houses round the view; true when they changed. */
    updateHamlets(target: THREE.Vector3, distance: number) {
      const on = distance < HAMLETS_WITHIN;
      if (on === homesAt.on && homesAt.epoch === homesEpoch && (!on || Math.hypot(target.x - homesAt.x, target.z - homesAt.z) < HAMLETS * 0.15)) return false;
      homesAt = { x: target.x, z: target.z, on, epoch: homesEpoch };
      const round = on ? hamlets.round(target.x, target.z, HAMLETS) : [];
      if (on) settle(target.x, target.z);
      // The same ones on the same ground: the models' whole list isn't made again.
      const key = round.length ? `${homesEpoch}|${round.map((h) => h.key).join(";")}` : "";
      if (key === homesKey) return false;
      homesKey = key;
      homes = round.flatMap((h) =>
            h.dwellings
              // On the ground there is now: not on a bank the coarse map doesn't have, nor in water.
              .filter((w) => ctx.ecology.sample(w.x, w.z).slope < 0.24 && !wet(w.x, w.z))
              .map((w): ModelInstance => {
                const g = ctx.ecology.sample(w.x, w.z);
                const at = { position: new THREE.Vector3(w.x, ctx.groundAt(w.x, w.z), w.z), yaw: w.yaw, scale: 1 };
                // What lies on the ground lies with it, as the towns' does (townStanding.ts LEANS).
                if (w.model === "threshing-floor" || w.model === "sheepfold") {
                  const D = 5 * METER;
                  const lean = (dx: number, dz: number) => Math.max(-0.2, Math.min(0.2, Math.atan((ctx.groundAt(w.x + dx, w.z + dz) - ctx.groundAt(w.x - dx, w.z - dz)) / (2 * D))));
                  return { model: w.model, ...at, tilt: [-lean(0, D), lean(D, 0)] };
                }
                return { model: w.model === "farmstead" && g.slope > 0.14 ? "cottage-1" : w.model, ...at };
              })
          );
      return true;
    },
    hamlets: () => homes,
    /** True once each time the yards have changed: the plants round them are laid again. */
    yardsChanged() {
      if (yardsOf === places) return false;
      yardsOf = places;
      const list = places.filter((p) => YARDS[p.model]);
      const key = list.map((p) => `${Math.round(p.position.x / METER)},${Math.round(p.position.z / METER)}`).sort().join(";");
      if (key === yardKey) return false;
      yardKey = key;
      yards = list.map((p) => ({ x: p.position.x, z: p.position.z, r: YARDS[p.model] * METER }));
      return true;
    },
    /** The smoke over them (scene.ts lights it with the towns' hearths): the same array until it changes. */
    smokes: () => {
      if (smokeOf?.places === places && smokeOf.epoch === epoch && smokeOf.homes === homes) return smoke;
      smokeOf = { places, epoch, homes };
      smoke = places.flatMap((p) => {
        const s = SMOKES[p.model];
        if (!s) return [];
        const [u, v, w] = s.at;
        const c = Math.cos(p.yaw);
        const n = Math.sin(p.yaw);
        return [{ x: p.position.x + (u * c + w * n) * METER, y: ctx.groundAt(p.position.x, p.position.z) + v * METER, z: p.position.z + (w * c - u * n) * METER, rate: s.rate, spread: s.spread, scale: s.scale }];
      });
      // A thin smoke from the ovens of the hamlets nearest the view: from a
      // kilometre or two it is what says somebody lives there. (Under two puffs
      // a second it broke into single faint ones that nobody saw.)
      const ovens = homes.filter((h) => h.model === "bread-oven").sort((a, b) => Math.hypot(a.position.x - homesAt.x, a.position.z - homesAt.z) - Math.hypot(b.position.x - homesAt.x, b.position.z - homesAt.z));
      for (const h of ovens.slice(0, 5)) smoke.push({ x: h.position.x, y: h.position.y + 1.1 * METER, z: h.position.z, rate: 2.2, spread: 0.4, scale: 2.2 });
      return smoke;
    },
    /**
     * Moves the copies to the clock's second (each crew as often as it is
     * seen) and, when the camera has moved on or the parcels or season
     * changed, chooses again. True when the list of copies changed (the
     * model layer must hear of it).
     */
    update(target: THREE.Vector3, cameraDistance: number, seconds: number) {
      const near = shown && cameraDistance < SHOWN_WITHIN;
      const season = Math.round(fieldUniforms.fieldSeason.value * 100) / 100;
      const version = ctx.farmland.version();
      let changed = false;
      if (near !== at.near || (near && (Math.hypot(target.x - at.x, target.z - at.z) > RANGE * 0.25 || version !== at.version || season !== at.season))) {
        const before = list;
        // A new layout of the fields: the workplaces are looked for again.
        if (spotsOf !== ctx.farmland.townsVersion()) {
          dropSearches();
          // Shown till the new ones are found, however many layouts come
          // meanwhile (while the fields are laid out); let go with their town.
          const here = new Set(ctx.farmland.towns().map(townKey));
          for (const [key, s] of spotCache) if (!here.has(s.town)) spotCache.delete(key);
        }
        spotsOf = ctx.farmland.townsVersion();
        if (near) {
          view();
          choose(target.x, target.z, season, seconds);
        }
        else {
          crews = new Map();
          list = [];
          places = [];
        }
        at = { x: target.x, z: target.z, version, season, near };
        changed = before.length !== list.length || before.some((m, i) => m !== list[i]);
      }
      // A cut to somewhere else, or closer to the same place.
      const cut = from.distanceTo(ctx.camera.getWorldPosition(eye)) > Math.max(20 * METER, cameraDistance * 0.25);
      from.copy(eye);
      if (!list.length) return changed;
      if (cut) {
        // A still crew it comes close to moves with this update, not after
        // RESTATE, whose turn the ground's arrival may just have used.
        view();
        if ([...crews.values()].some((c) => c.fixed && pxOf(c) > MOVE_ABOVE)) {
          restate = true;
          lastRestate = -Infinity;
        }
      }
      // The relief changed: the ground is read again everywhere. Not on a
      // few centimetres: where loaded tiles overlap, the ground read at one
      // point differs a little by which tile answered first (scene.ts
      // groundOf), which once regrounded everyone every frame. Finer tiles
      // come through `reground` (regroundSteps).
      const gy = ctx.groundAt(ref.x, ref.z);
      if (Math.abs(gy - ref.y) > 0.5 * METER) {
        ref.y = gy;
        reground();
      }
      // All still (the usual view from afar): looked at four times a second only.
      if (!changed && !restate && seconds - lastLook < 0.25 && allStill()) return changed;
      lastLook = seconds;
      view();
      // Crews that grew or shrank past the thresholds: still or moving again.
      if (restate && seconds - lastRestate > RESTATE) {
        restate = false;
        lastRestate = seconds;
        restateCount++;
        for (const c of crews.values()) {
          c.px = pxOf(c);
          const fixed = !c.always && (c.fixed ? c.px < MOVE_ABOVE : c.px < FIX_BELOW);
          // Still ones are placed again too (the ground may have changed under them).
          if (fixed || fixed !== c.fixed) setFixed(c, fixed, seconds);
        }
        list = [...list];
        changed = true;
      }
      for (const c of crews.values()) {
        sphere.center.set(c.x, c.y, c.z);
        sphere.radius = c.r + 10 * METER;
        const px = (c.px = pxOf(c));
        if (c.fixed) {
          if (px > MOVE_ABOVE) restate = true;
          continue;
        }
        if (px < FIX_BELOW && !c.always) restate = true;
        // Every frame while big; then 15 times a second, 4, and once a second out of view.
        const every = !frustum.intersectsSphere(sphere) ? 1 : px > 10 ? 0 : px > 4 ? 1 / 15 : 0.25;
        if (seconds < c.next && every >= c.every) continue;
        c.every = every;
        // Spread over frames, so the crews seen alike don't all move in one.
        c.next = seconds + every * (0.8 + 0.4 * hash2(c.x / METER, c.z / METER, 3));
        move(c, seconds);
      }
      return changed;
    },
    instances: () => list,
    /** Finer ground arrived (scene.ts regroundSteps): everyone stands on it again. */
    reground,
    /** The people layer («Capas»): off hides them all. */
    setShown(on: boolean) {
      shown = on;
    },
    /** For ?depurar: who works where. */
    debug: () => ({
      crews: [...crews.keys()],
      copies: list.length,
      /** The hamlets' houses shown, and the hamlets near the view's target. */
      homes: homes.length,
      fields: () => settled.map((h) => ({ key: h.key, way: hamlets.wayOf(h)?.length ?? 0, plots: ctx.farmland.parcels().filter((p) => p.town === `hamlet:${h.key}`).length })),
      hamlets: () => hamlets.round(homesAt.x, homesAt.z, HAMLETS).map((h) => ({ x: h.x, z: h.z, n: h.dwellings.length })),
      /** Times the ground was read again everywhere, and the copies set again for still or moving crews. */
      regrounds: epoch,
      /** The countryside alone off and on (the people layer hides it with the rest). */
      show: (on: boolean) => (shown = on),
      restates: restateCount,
      budget,
      /** How many crews move at each rate (every frame, 15/s, 4/s, once a second out of view) and stand still. */
      rates: [...crews.values()].reduce((r, c) => (r[c.fixed ? 4 : c.every === 0 ? 0 : c.every < 0.1 ? 1 : c.every < 0.5 ? 2 : 3]++, r), [0, 0, 0, 0, 0]),
      /** The fishing grounds near the view's target, and how far from it (world units). */
      fishing: () =>
        fishingGrounds(at.x, at.z).map(([bx, bz]) => ({ x: bx, z: bz, d: Math.hypot(bx - at.x, bz - at.z) })),
      /** Copies the model layer moves each frame. */
      moving: list.filter((i) => i.dynamic).length,
      /** Where the first crew whose key starts with `prefix` is (to put the camera on it). */
      where: (prefix: string) => {
        const c = [...crews.entries()].find(([k]) => k.startsWith(prefix) || k.includes(":" + prefix))?.[1];
        const inst = c?.members[0]?.inst;
        return inst ? { x: inst.position.x, y: inst.position.y, z: inst.position.z, yaw: inst.yaw } : null;
      },
    }),
    dispose() {
      crews = new Map();
      list = [];
      homes = [];
      homesKey = "";
      dropSearches();
      spotCache.clear();
    },
  };
}

export type Countryside = ReturnType<typeof createCountryside>;
