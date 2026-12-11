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
// Cost (the people were ~3.4 ms of a frame by Jerusalén): a crew is moved
// every frame only while its people look big (over ~10 px tall); smaller
// ones 15 times a second, specks 4 times, and crews out of view once a
// second, so they are in place when the view turns. The ground under a copy
// is read again only after it has moved half a metre or the ground changed.
// Nothing is allocated per frame.
import * as THREE from "three";
import { METER } from "./units";
import { hash2, type Ecology } from "./ecology";
import { CROP, WORK, fieldUniforms, type CountryTown, type Farmland, type Parcel } from "./farmland";
import { BUDGET } from "./memory";
import { MODELS, type ModelInstance } from "./models";

export type CountrysideContext = {
  farmland: Farmland;
  groundAt: (x: number, z: number) => number;
  project: (lat: number, lon: number) => [number, number];
  /** Whether a world point is on the Mar de Galilea. */
  isLake: (x: number, z: number) => boolean;
  /** Slope, water and roads where a workplace is set down. */
  ecology: Ecology;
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
/** A town on the shore within this of a fishing ground (world units): its boats. */
const SHORE_TOWN = 0.3;
/** A person's height in metres, for how big a crew looks. */
const PERSON = 1.7;
/** The ground is read again after a copy has moved this far. */
const REGROUND = 0.5 * METER;

/** A copy and where it is at second t; the ground under it as last read (gx, gz, gy). */
type Member = { inst: ModelInstance; move: (t: number, out: Place) => void; gx: number; gz: number; gy: number; epoch: number };
/** y: NaN stands it on the ground. */
type Place = { x: number; z: number; yaw: number; y: number };
/** Who works where (x, z and a radius, for the view tests); when it is moved next, and how often. */
type Crew = { key: string; members: Member[]; x: number; z: number; r: number; y: number; next: number; every: number };

const PEOPLE = { man: "israelite-man", farmer: "israelite-farmer", woman: "israelite-woman", child: "israelite-child", shepherd: "israelite-shepherd", elder: "israelite-elder", fisher: "israelite-fisherman" };

// Where the Lebanon's cedars were cut (an illustration: the high western
// slopes, where cedars still stand).
const LOGGING: [number, number][] = [
  [34.245, 36.05],
  [34.12, 35.92],
  [33.98, 35.82],
  [33.85, 35.75],
];
// Fishing grounds near the north shore of the Mar de Galilea, off Capernaúm,
// Betsaida and Magdala (Mateo 4:18; Lucas 5:1-7).
const FISHING: [number, number][] = [
  [32.872, 35.565],
  [32.868, 35.592],
  [32.86, 35.62],
  [32.845, 35.555],
  [32.83, 35.535],
  [32.815, 35.56],
];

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

  // Every copy moves as far as the model layers know (its place is written
  // each frame): the props too, so a new ground height under them reaches
  // the layer without all the map's copies being set again.
  const inst = (model: string): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true });
  const member = (i: ModelInstance, move: (t: number, out: Place) => void): Member => ({ inst: i, move, gx: Infinity, gz: Infinity, gy: 0, epoch: -1 });
  const crewOf = (key: string, members: Member[], x: number, z: number, r: number): Crew => ({ key, members, x, z, r, y: ctx.groundAt(x, z), next: 0, every: 0 });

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

  /**
   * Open ground outside a walled town for a workplace: not in a field, on a
   * road, a street out of a gate, the town's own spots (threshing floor,
   * presses, folds), another town or water, and fairly level. Tried round the
   * town from `start`, further out each turn; null if there is none.
   */
  const freeSpot = (town: CountryTown, towns: CountryTown[], start: number, from: number) => {
    for (let k = 0; k < 40; k++) {
      // The golden angle round the town, from `start`; a ring further out every 8 tries.
      const a = start + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35;
      const d = town.r + (from + Math.floor(k / 8) * 30) * METER;
      const x = town.x + Math.cos(a) * d;
      const z = town.z + Math.sin(a) * d;
      if (ctx.farmland.parcelAt(x, z) || ctx.isLake(x, z)) continue;
      const g = ctx.ecology.sample(x, z);
      if (g.water > 0.1 || g.slope > 0.3) continue;
      if (ctx.ecology.roadDistance(x, z) < 12 * METER) continue;
      let blocked = false;
      for (const t of towns) {
        if (Math.hypot(t.x - x, t.z - z) > t.r + 0.05) continue;
        if (t.poly && inside(x, z, t.poly)) blocked = true;
        for (const [sx, sz, sr] of t.spots) if (Math.hypot(x - sx, z - sz) < sr + 10 * METER) blocked = true;
        for (const e of t.exits) for (const [px, pz] of e.points) if (Math.hypot(px - x, pz - z) < e.width / 2 + 10 * METER) blocked = true;
        if (blocked) break;
      }
      if (!blocked) return { x, z, a };
    }
    return null;
  };
  // Workplaces found, by town and kind (the search reads the ecology: once a year's layout).
  const spotCache = new Map<string, { x: number; z: number; a: number } | null>();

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
          out.push(crewOf(`thresh:${seed}`, members, sx, sz, 10 * METER));
        }
      // A lime kiln and a potter's yard outside a walled town, on open ground.
      if (town.poly && town.r > 60 * METER) {
        const seed = hash2(Math.round(town.x / METER), Math.round(town.z / METER), 5);
        const kinds: { model: string; worker: string; start: number; from: number }[] = [
          { model: "lime-kiln", worker: PEOPLE.man, start: seed * Math.PI * 2, from: 45 },
          // Jerusalén's potters worked toward the Hinnom valley, by the
          // Potsherd Gate (Jeremías 19:2): south of the city (+z).
          { model: "potter-yard", worker: PEOPLE.elder, start: town.id === "jerusalen" ? Math.PI / 2 : seed * Math.PI * 2 + 1.3, from: 65 },
        ];
        for (const s of kinds) {
          const key = `${s.model}:${town.id}:${town.key}`;
          if (!spotCache.has(key)) spotCache.set(key, freeSpot(town, towns, s.start, s.from));
          const spot = spotCache.get(key);
          if (!spot || Math.hypot(spot.x - x, spot.z - z) > RANGE) continue;
          const { x: sx, z: sz, a } = spot;
          const prop = inst(s.model);
          out.push(
            crewOf(
              `${s.model}:${town.id}`,
              [
                member(prop, (_, o) => ((o.x = sx), (o.z = sz), (o.yaw = a + Math.PI))),
                member(inst(s.worker), (t, o) => ((o.x = sx + Math.cos(a) * 4 * METER), (o.z = sz + Math.sin(a) * 4 * METER), (o.yaw = a + Math.PI + Math.sin(t * 0.2) * 0.4))),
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
    // The lake's ground reads 1 m under its surface (−213 against −212 m).
    return ctx.groundAt(x, z) * (212 / 213);
  };
  const farCrews = (x: number, z: number): Crew[] => {
    const out: Crew[] = [];
    // Fishermen only where a town of the year stands on the shore near by
    // (the grounds lie 1-2 km off Capernaúm, Betsaida and Magdala).
    const towns = ctx.farmland.towns();
    FISHING.forEach(([lat, lon], i) => {
      const [bx, bz] = ctx.project(lat, lon);
      if (Math.hypot(bx - x, bz - z) > RANGE * 2 || !ctx.isLake(bx, bz)) return;
      if (!towns.some((t) => !t.razed && t.open !== "camp" && Math.hypot(t.x - bx, t.z - bz) < SHORE_TOWN)) return;
      // A boat drifting while two men cast and haul the net (Mateo 4:18).
      const drift = (t: number, o: Place, along: number, across: number) => {
        const a = t * 0.01 + i;
        const yaw = i + Math.sin(t * 0.05) * 0.3;
        o.x = bx + Math.cos(a) * 25 * METER + (Math.sin(yaw) * along + Math.cos(yaw) * across) * METER;
        o.z = bz + Math.sin(a) * 15 * METER + (Math.cos(yaw) * along - Math.sin(yaw) * across) * METER;
        o.yaw = yaw;
        o.y = lakeLevel + (along || across ? 0.45 : 0) * METER + Math.sin(t * 1.1 + i) * 0.08 * METER;
      };
      out.push(
        crewOf(
          `boat:${i}`,
          [
            member(inst("fishing-boat"), (t, o) => drift(t, o, 0, 0)),
            member(inst(PEOPLE.fisher), (t, o) => (drift(t, o, 1.5, 0.6), (o.yaw += Math.PI / 2))),
            member(inst(PEOPLE.fisher), (t, o) => (drift(t, o, -1.8, -0.5), (o.yaw -= Math.PI / 2))),
          ],
          bx,
          bz,
          35 * METER
        )
      );
    });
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
              member(inst("cedar-logs"), (_, o) => ((o.x = cx), (o.z = cz), (o.yaw = i))),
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

  /** Chooses who works near the camera (when it moves on or the season or parcels change). */
  const choose = (x: number, z: number, season: number) => {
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
    crews = next;
    list = [...crews.values()].flatMap((c) => c.members.map((m) => m.inst));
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

  const reground = () => {
    epoch++;
    for (const c of crews.values()) {
      c.y = ctx.groundAt(c.x, c.z);
      c.next = 0;
    }
  };

  return {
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
        if (version !== at.version) spotCache.clear();
        if (near) choose(target.x, target.z, season);
        else {
          crews = new Map();
          list = [];
        }
        at = { x: target.x, z: target.z, version, season, near };
        changed = before.length !== list.length || before.some((m, i) => m !== list[i]);
      }
      if (!list.length) return changed;
      // The relief changed (or finer ground came in under the view): the
      // ground is read again everywhere.
      const gy = ctx.groundAt(ref.x, ref.z);
      if (gy !== ref.y) {
        ref.y = gy;
        reground();
      }
      const cam = ctx.camera;
      cam.getWorldPosition(eye);
      projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreen, cam.coordinateSystem, cam.reversedDepth);
      // A person's height in pixels at unit distance.
      const pixels = ((typeof window !== "undefined" ? window.innerHeight : 800) / (2 * Math.tan((cam.fov * Math.PI) / 360))) * PERSON * METER;
      for (const c of crews.values()) {
        sphere.center.set(c.x, c.y, c.z);
        sphere.radius = c.r + 10 * METER;
        const px = pixels / Math.max(METER, Math.hypot(eye.x - c.x, eye.y - c.y, eye.z - c.z) - c.r);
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
      budget,
      /** How many crews were moved at each rate last time (every frame, 15/s, 4/s, out of view). */
      rates: [...crews.values()].reduce((r, c) => (r[c.every === 0 ? 0 : c.every < 0.1 ? 1 : c.every < 0.5 ? 2 : 3]++, r), [0, 0, 0, 0]),
      /** Where the first crew whose key starts with `prefix` is (to put the camera on it). */
      where: (prefix: string) => {
        const c = [...crews.entries()].find(([k]) => k.startsWith(prefix) || k.includes(":" + prefix))?.[1];
        const at = c?.members[0]?.inst.position;
        return at ? { x: at.x, y: at.y, z: at.z } : null;
      },
    }),
    dispose() {
      crews = new Map();
      list = [];
      spotCache.clear();
    },
  };
}

export type Countryside = ReturnType<typeof createCountryside>;
