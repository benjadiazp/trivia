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
// - A lime kiln and a potter's yard outside each walled town (Jeremías 18:2-4).
// - Fishermen in their boats on the Mar de Galilea (Marcos 1:16-20).
// - Loggers and oxen hauling cedar in the Lebanon (1 Reyes 5:6-9).
//
// Only walking and standing clips exist for the people, so work is shown by
// where they are, which way they face and how fast they move (reapers creep
// along a row and stop, a ploughman walks the furrow and turns), not by
// stooping or swinging. Everything near the camera only; each copy's place is
// a pure function of the clock, so nothing piles up over time. Counts follow
// the memory budget (memory.ts).
import * as THREE from "three";
import { METER } from "./units";
import { hash2 } from "./ecology";
import { CROP, WORK, fieldUniforms, type Farmland, type Parcel } from "./farmland";
import { BUDGET } from "./memory";
import { MODELS, type ModelInstance } from "./models";

export type CountrysideContext = {
  farmland: Farmland;
  groundAt: (x: number, z: number) => number;
  project: (lat: number, lon: number) => [number, number];
  /** The Mar de Galilea's surface at a world point (null away from the lake). */
  isLake: (x: number, z: number) => boolean;
};

// The animals that walk the map (people are the models with walking clips).
const ANIMALS = new Set(["sheep", "goat", "donkey", "camel", "ox", "horse"]);
/** A person or an animal (for the people layer in «Capas»). */
export const isLiving = (model: string) => ANIMALS.has(model) || !!MODELS[model]?.anim || /^(israelite|soldier|water-carrier|levite|pharisee|merchant$|roman-|greek-|egyptian-|centurion|priest)/.test(model);

/** How near the camera's target the countryside works (world units: 1 = 10 km). */
const RANGE = 0.1;
/** Beyond this camera distance, nobody is shown (too small to see). */
const SHOWN_WITHIN = 0.35;

type Member = { inst: ModelInstance; move: (t: number, out: Place) => void };
type Place = { x: number; z: number; yaw: number; y?: number };
type Crew = { key: string; members: Member[]; statics: ModelInstance[] };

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

export function createCountryside(ctx: CountrysideContext) {
  const budget = BUDGET.tier === "low" ? 120 : 420;
  let crews = new Map<string, Crew>();
  let list: ModelInstance[] = [];
  let shown = true;
  let at = { x: Infinity, z: Infinity, version: -1, season: -1, near: false };
  const tmp: Place = { x: 0, z: 0, yaw: 0 };

  const inst = (model: string, dynamic = true): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic });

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

  /** Back and forth along a lane: where along it at time t (metres), and whether going back. */
  const pingPong = (t: number, length: number, speed: number, phase: number) => {
    const period = (2 * length) / speed;
    const k = (((t / period + phase) % 1) + 1) % 1;
    return k < 0.5 ? { d: k * 2 * length, back: false } : { d: (1 - k) * 2 * length, back: true };
  };

  /** Wandering slowly about a point: smooth noise, the same for the same t. */
  const wander = (t: number, seed: number, r: number) => {
    const a = Math.sin(t * 0.05 + seed * 7) * 0.6 + Math.sin(t * 0.13 + seed * 3) * 0.4;
    const b = Math.cos(t * 0.04 + seed * 5) * 0.6 + Math.sin(t * 0.11 + seed * 2) * 0.4;
    return { du: a * r, dv: b * r };
  };

  // --- The crews, by work -----------------------------------------------------------
  const crewFor = (p: Parcel, work: string): Crew | null => {
    const f = frame(p);
    if (f.U < 6 || f.V < 4) return null;
    const seed = p.id;
    const members: Member[] = [];
    const statics: ModelInstance[] = [];
    const person = (model: string, move: (t: number, out: Place) => void) => members.push({ inst: inst(model), move });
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
        members.push({ inst: inst("ox"), move: (t, o) => at(t, -2.2, -0.75, o) });
        members.push({ inst: inst("ox"), move: (t, o) => at(t, -2.2, 0.75, o) });
        person(PEOPLE.farmer, (t, o) => at(t, 1.5, 0, o));
        // The sower scatters seed over what is ploughed (Mateo 13:3, 4).
        if (work === "plough-sow") person(PEOPLE.man, (t, o) => at(t + 40, 0, f.V * 0.4, o));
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
          person(i % 3 === 2 ? PEOPLE.man : PEOPLE.farmer, (t, o) => {
            const step = Math.floor(t / 4 + i * 0.3);
            const within = smooth(0, 1.2, t / 4 + i * 0.3 - step);
            f.to(front(t) - 0.3 + within * 0.3 + (i % 2) * 0.6, v, o);
          });
        }
        for (let i = 0; i < Math.ceil(n / 2); i++) {
          const v = -f.V + ((i * 2 + 1) / n) * 2 * f.V;
          person(PEOPLE.woman, (t, o) => {
            const w = wander(t, seed + i, 1.5);
            f.to(front(t) - 6 - w.du, v + w.dv, o, Math.PI);
          });
        }
        // Stooks in rows over the reaped ground behind the line.
        const stooks = Math.min(12, Math.floor(length / 8));
        for (let i = 0; i < stooks; i++) statics.push(inst("sheaves")); // Moved with the reaping, so drawn as moving copies.
        const stookAt = (t: number) => {
          const reaped = front(t) + f.U;
          statics.forEach((s, i) => {
            const u = -f.U + 4 + (i % 6) * 9 + Math.floor(i / 6) * 4;
            const v = -f.V + 3 + ((i * 7) % 5) * ((2 * f.V - 6) / 4);
            f.to(u, v, tmp);
            s.position.set(tmp.x, ctx.groundAt(tmp.x, tmp.z), tmp.z);
            s.yaw = i;
            s.visible = u + f.U < reaped - 8;
          });
        };
        members.push({ inst: inst("sheaves", false), move: (t, o) => (stookAt(t), f.to(front(t) - 12, -f.V + 2, o)) });
        break;
      }
      case "glean": {
        // A few women and children gleaning the ears left behind (Rut 2:2, 3).
        const n = 2 + Math.floor(r(5) * 3);
        for (let i = 0; i < n; i++) {
          const home = { u: (r(10 + i) - 0.5) * f.U * 1.4, v: (r(20 + i) - 0.5) * f.V * 1.4 };
          person(i === 2 ? PEOPLE.child : PEOPLE.woman, (t, o) => {
            const w = wander(t, seed * 3 + i, Math.min(f.U, f.V) * 0.5);
            f.to(home.u + w.du, home.v + w.dv, o, Math.atan2(Math.cos(t * 0.05 + i), Math.sin(t * 0.04 + i)));
          });
        }
        break;
      }
      case "pull-flax":
      case "prune": {
        const n = work === "prune" ? 1 + Math.floor(r(6) * 2) : 2 + Math.floor(r(6) * 2);
        for (let i = 0; i < n; i++) {
          const v = -f.V + ((i + 0.5) / n) * 2 * f.V;
          person(i ? PEOPLE.man : PEOPLE.farmer, (t, o) => {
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
          person(model, (t, o) => {
            const hop = Math.floor(t / 10 + i * 0.37);
            const k = smooth(0, 0.25, t / 10 + i * 0.37 - hop);
            const a = { u: (hash2(seed, hop * 7 + i, 1) - 0.5) * f.U * 1.6, v: (hash2(seed, hop * 7 + i, 2) - 0.5) * f.V * 1.6 };
            const b = { u: (hash2(seed, (hop - 1) * 7 + i, 1) - 0.5) * f.U * 1.6, v: (hash2(seed, (hop - 1) * 7 + i, 2) - 0.5) * f.V * 1.6 };
            f.to(b.u + (a.u - b.u) * k, b.v + (a.v - b.v) * k, o, Math.atan2(a.v - b.v, a.u - b.u) - Math.PI / 2);
          });
        }
        members.push({ inst: inst("donkey"), move: (t, o) => f.to(-f.U * 0.9, f.V * 0.7, o, Math.sin(t * 0.1) * 0.5) });
        break;
      }
      case "flock": {
        // A shepherd and his flock grazing, slowly drifting over the pasture.
        const n = 8 + Math.floor(r(9) * 10);
        const centre = (t: number) => wander(t * 0.6, seed, Math.min(f.U, f.V) * 0.5);
        person(PEOPLE.shepherd, (t, o) => {
          const c = centre(t);
          f.to(c.du - 6, c.dv, o, 0);
        });
        for (let i = 0; i < n; i++) {
          const home = { u: (r(40 + i) - 0.5) * 14, v: (r(60 + i) - 0.5) * 10 };
          members.push({
            inst: inst(r(80 + i) < 0.6 ? "sheep" : "goat"),
            move: (t, o) => {
              const c = centre(t);
              const w = wander(t, seed * 7 + i, 2.5);
              f.to(c.du + home.u + w.du, c.dv + home.v + w.dv, o, (r(90 + i) - 0.5) * 6 + Math.sin(t * 0.07 + i));
            },
          });
        }
        break;
      }
      default:
        return null;
    }
    return { key: `${p.id}:${work}`, members, statics };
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

  // --- By the towns: threshing floors, kilns, potters ---------------------------------
  const townCrews = (x: number, z: number, season: number): Crew[] => {
    const out: Crew[] = [];
    for (const town of ctx.farmland.towns()) {
      if (town.razed || town.open === "camp") continue;
      if (Math.hypot(town.x - x, town.z - z) - town.r > RANGE) continue;
      // Threshing: oxen treading the grain round the floor, a man winnowing
      // to the wind (Rut 3:2), from the barley harvest to the end of summer.
      if (season > 0.45 && season < 0.88)
        for (const [sx, sz, sr] of town.spots) {
          if (Math.abs(sr - 14 * METER) > 0.1 * METER) continue;
          if (Math.hypot(sx - x, sz - z) > RANGE) continue;
          const seed = Math.round(sx / METER) * 31 + Math.round(sz / METER);
          const members: Member[] = [];
          for (let i = 0; i < 2; i++)
            members.push({
              inst: inst("ox"),
              move: (t, o) => {
                const a = t * 0.13 + i * 0.5 + seed;
                o.x = sx + Math.cos(a) * (4 - i * 1.2) * METER;
                o.z = sz + Math.sin(a) * (4 - i * 1.2) * METER;
                o.yaw = Math.atan2(-Math.sin(a), Math.cos(a));
              },
            });
          members.push({
            inst: inst(PEOPLE.farmer),
            move: (t, o) => {
              const a = t * 0.13 + seed + 0.9;
              o.x = sx + Math.cos(a) * 2.2 * METER;
              o.z = sz + Math.sin(a) * 2.2 * METER;
              o.yaw = Math.atan2(-Math.sin(a), Math.cos(a));
            },
          });
          members.push({
            inst: inst(PEOPLE.man),
            move: (t, o) => {
              o.x = sx + 9 * METER;
              o.z = sz + 2 * METER;
              o.yaw = -Math.PI / 2 + Math.sin(t * 0.3) * 0.3;
            },
          });
          out.push({ key: `thresh:${seed}`, members, statics: [] });
        }
      // A lime kiln and a potter's yard outside a walled town, away from its gates' roads.
      if (town.poly && town.r > 60 * METER) {
        const seed = hash2(Math.round(town.x / METER), Math.round(town.z / METER), 5);
        const spots: { model: string; worker: string }[] = [
          { model: "lime-kiln", worker: PEOPLE.man },
          { model: "potter-yard", worker: PEOPLE.elder },
        ];
        spots.forEach((s, i) => {
          const a = seed * Math.PI * 2 + i * 1.3;
          const d = town.r + (45 + i * 20) * METER;
          const sx = town.x + Math.cos(a) * d;
          const sz = town.z + Math.sin(a) * d;
          if (Math.hypot(sx - x, sz - z) > RANGE || ctx.farmland.parcelAt(sx, sz) || ctx.isLake(sx, sz)) return;
          const prop = inst(s.model, false);
          prop.position.set(sx, ctx.groundAt(sx, sz), sz);
          prop.yaw = a + Math.PI;
          out.push({
            key: `${s.model}:${town.id}`,
            statics: [prop],
            members: [{ inst: inst(s.worker), move: (t, o) => ((o.x = sx + Math.cos(a) * 4 * METER), (o.z = sz + Math.sin(a) * 4 * METER), (o.yaw = a + Math.PI + Math.sin(t * 0.2) * 0.4)) }],
          });
        });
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
    // Fishermen only where a town of the year stands on the shore near by.
    const towns = ctx.farmland.towns();
    FISHING.forEach(([lat, lon], i) => {
      const [bx, bz] = ctx.project(lat, lon);
      if (Math.hypot(bx - x, bz - z) > RANGE * 1.5 || !ctx.isLake(bx, bz)) return;
      if (!towns.some((t) => !t.razed && Math.hypot(t.x - bx, t.z - bz) < 0.08)) return;
      // A boat drifting while two men cast and haul the net (Mateo 4:18).
      const drift = (t: number, o: Place, along: number, across: number) => {
        const a = t * 0.01 + i;
        const yaw = i + Math.sin(t * 0.05) * 0.3;
        o.x = bx + Math.cos(a) * 25 * METER + (Math.sin(yaw) * along + Math.cos(yaw) * across) * METER;
        o.z = bz + Math.sin(a) * 15 * METER + (Math.cos(yaw) * along - Math.sin(yaw) * across) * METER;
        o.yaw = yaw;
        o.y = lakeY() + (along || across ? 0.45 : 0) * METER + Math.sin(t * 1.1 + i) * 0.08 * METER;
      };
      out.push({
        key: `boat:${i}`,
        statics: [],
        members: [
          { inst: inst("fishing-boat"), move: (t, o) => drift(t, o, 0, 0) },
          { inst: inst(PEOPLE.fisher), move: (t, o) => (drift(t, o, 1.5, 0.6), (o.yaw += Math.PI / 2)) },
          { inst: inst(PEOPLE.fisher), move: (t, o) => (drift(t, o, -1.8, -0.5), (o.yaw -= Math.PI / 2)) },
        ],
      });
    });
    // The cedar trade with Tiro and Sidón, from David's time on (2 Samuel 5:11;
    // 1 Reyes 5:6-10; Esdras 3:7).
    if (ctx.farmland.year() >= -1077)
    LOGGING.forEach(([lat, lon], i) => {
      const [cx, cz] = ctx.project(lat, lon);
      if (Math.hypot(cx - x, cz - z) > RANGE) return;
      const pile = inst("cedar-logs", false);
      pile.position.set(cx, ctx.groundAt(cx, cz), cz);
      pile.yaw = i;
      // A yoke of oxen dragging a log down the slope and walking back up.
      const haul = (t: number, o: Place, behind: number, across: number) => {
        const { d, back } = pingPong(t, 120, 0.6, i * 0.3);
        const yaw = i * 1.7;
        const along = d - behind;
        o.x = cx + (Math.sin(yaw) * along + Math.cos(yaw) * across) * METER + 12 * METER;
        o.z = cz + (Math.cos(yaw) * along - Math.sin(yaw) * across) * METER;
        o.yaw = yaw + (back ? Math.PI : 0);
      };
      out.push({
        key: `logging:${i}`,
        statics: [pile],
        members: [
          { inst: inst("ox"), move: (t, o) => haul(t, o, 0, -0.75) },
          { inst: inst("ox"), move: (t, o) => haul(t, o, 0, 0.75) },
          { inst: inst("cedar-log"), move: (t, o) => haul(t, o, 7.5, 0) },
          { inst: inst(PEOPLE.man), move: (t, o) => haul(t, o, -2, 1.8) },
          { inst: inst(PEOPLE.man), move: (t, o) => ((o.x = cx - 6 * METER), (o.z = cz + 3 * METER), (o.yaw = i + Math.sin(t * 0.2))) },
          { inst: inst(PEOPLE.farmer), move: (t, o) => ((o.x = cx + 3 * METER), (o.z = cz - 5 * METER), (o.yaw = i + 2)) },
        ],
      });
    });
    return out;
  };

  /** Chooses who works near the camera (when it moves on or the season or parcels change). */
  const choose = (x: number, z: number, season: number) => {
    const next = new Map<string, Crew>();
    let count = 0;
    const add = (c: Crew | null) => {
      if (!c || count + c.members.length + c.statics.length > budget) return;
      // A crew already working keeps its copies (no pop on a small move).
      const kept = crews.get(c.key) ?? c;
      next.set(c.key, kept);
      count += kept.members.length + kept.statics.length;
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
    list = [...crews.values()].flatMap((c) => [...c.members.map((m) => m.inst), ...c.statics]);
  };

  return {
    /**
     * Moves everyone to the clock's second and, when the camera has moved on
     * or the parcels or season changed, chooses again. True when the list of
     * copies changed (the model layer must hear of it).
     */
    update(target: THREE.Vector3, cameraDistance: number, seconds: number) {
      const near = shown && cameraDistance < SHOWN_WITHIN;
      const season = Math.round(fieldUniforms.fieldSeason.value * 100) / 100;
      const version = ctx.farmland.version();
      let changed = false;
      if (near !== at.near || (near && (Math.hypot(target.x - at.x, target.z - at.z) > RANGE * 0.25 || version !== at.version || season !== at.season))) {
        const before = list;
        if (near) choose(target.x, target.z, season);
        else {
          crews = new Map();
          list = [];
        }
        at = { x: target.x, z: target.z, version, season, near };
        changed = before.length !== list.length || before.some((m, i) => m !== list[i]);
      }
      if (!list.length) return changed;
      for (const c of crews.values())
        for (const m of c.members) {
          tmp.y = undefined;
          m.move(seconds, tmp);
          m.inst.position.set(tmp.x, tmp.y ?? ctx.groundAt(tmp.x, tmp.z), tmp.z);
          m.inst.yaw = tmp.yaw;
        }
      return changed;
    },
    instances: () => list,
    /** The people layer («Capas»): off hides them all. */
    setShown(on: boolean) {
      shown = on;
    },
    /** For ?depurar: who works where. */
    debug: () => ({
      crews: [...crews.keys()],
      copies: list.length,
      budget,
      /** Where the first crew whose key starts with `prefix` is (to put the camera on it). */
      where: (prefix: string) => {
        const c = [...crews.entries()].find(([k]) => k.startsWith(prefix) || k.includes(":" + prefix))?.[1];
        const at = c?.members[0]?.inst.position ?? c?.statics[0]?.position;
        return at ? { x: at.x, y: at.y, z: at.z } : null;
      },
    }),
    dispose() {
      crews = new Map();
      list = [];
    },
  };
}

export type Countryside = ReturnType<typeof createCountryside>;
