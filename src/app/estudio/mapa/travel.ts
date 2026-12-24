// Travellers between the towns: people on the roads of each era (lone
// walkers, families with a donkey, merchants' camel caravans on the great
// highways, Genesis 37:25; an ox and its driver; Roman soldiers and horsemen
// on the Roman roads), and ships sailing between the ports.
//
// Nothing is stored about them: each traveller's place is worked out from
// the clock (where it set off, its pace, back and forth along its road), so
// there can be thousands on the map at no cost, and only those near the
// camera become models. They go a little faster than life, so the eye
// catches them moving.
import * as THREE from "three";
import roadData from "@/data/roads.json";
import { METER, type ModelInstance } from "./models";
import { floatShip } from "./water";

type Road = { id: string; kind: string; from: number | null; until: number | null; points: [number, number][] };
type Line = { id: string; kind: string; from: number; until: number; xz: [number, number][]; lengths: number[]; box: [number, number, number, number]; old?: Traveller[]; rome?: Traveller[] };
type Traveller = { start: number; speed: number; party: Party; members: ModelInstance[]; placed: number };

export type TravelContext = {
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  /** Ports on the coast: where ships sail between (with the years they stood). */
  ports: { id: string; lat: number; lon: number; from?: number; until?: number }[];
  isWater: (x: number, z: number) => boolean;
};

/** Who goes along a road, in a group: each model and how far behind the head (m). */
type Party = { members: { model: string; behind: number; side: number }[]; pace: number };

const seeded = (text: string) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
};

/** A group of travellers fitting the road and the age. */
function party(kind: string, year: number, random: () => number): Party {
  const roman = year >= -63 && kind.startsWith("roman") || kind === "paved-roman";
  const r = random();
  const people = ["israelite-man", "israelite-man", "israelite-woman", "israelite-child"];
  const walker = () => people[Math.floor(random() * people.length)];
  if (roman && r < 0.18) {
    // A squad of soldiers, two abreast, and their centurion.
    const members = [{ model: "centurion", behind: 0, side: 0 }];
    for (let i = 0; i < 8; i++) members.push({ model: "soldier-rome", behind: 3 + Math.floor(i / 2) * 1.6, side: i % 2 ? 0.7 : -0.7 });
    return { members, pace: 1.4 };
  }
  if (roman && r < 0.3) return { members: [{ model: "horse", behind: 0, side: 0 }, { model: "soldier-rome", behind: -1.2, side: 0.9 }], pace: 2.2 };
  if ((kind === "highway" || kind === "roman-main") && r < 0.42) {
    // A caravan of camels with their drivers.
    // In the days of José and the Judges, Midianites (Génesis 37:28, 36; Jueces 8:24-26).
    const driver = year < -1100 ? "midianite" : "israelite-man";
    const members = [{ model: driver, behind: 0, side: 0 }];
    const n = 4 + Math.floor(random() * 6);
    for (let i = 0; i < n; i++) members.push({ model: "camel", behind: 2.5 + i * 3.2, side: 0 });
    members.push({ model: driver, behind: 2.5 + n * 3.2 + 1.5, side: 0.5 });
    return { members, pace: 1.3 };
  }
  if (r < 0.55) {
    // A family, their donkey carrying the load.
    return {
      members: [
        { model: "israelite-man", behind: 0, side: 0 },
        { model: "donkey", behind: 2.2, side: 0 },
        { model: "israelite-woman", behind: 4.2, side: 0.4 },
        { model: "israelite-child", behind: 4.8, side: -0.5 },
      ],
      pace: 1.0,
    };
  }
  if (r < 0.65) return { members: [{ model: "israelite-man", behind: 0, side: 0 }, { model: "ox", behind: 1.8, side: 0 }], pace: 0.9 };
  if (r < 0.75) {
    // A shepherd moving his flock along the road.
    const members = [{ model: "israelite-man", behind: 0, side: 0 }];
    for (let i = 0; i < 10; i++) members.push({ model: random() < 0.6 ? "sheep" : "goat", behind: 2 + random() * 9, side: (random() - 0.5) * 3 });
    return { members, pace: 0.7 };
  }
  // One or two on foot.
  return r < 0.88 ? { members: [{ model: walker(), behind: 0, side: 0 }], pace: 1.2 } : { members: [{ model: walker(), behind: 0, side: -0.4 }, { model: walker(), behind: 0.4, side: 0.4 }], pace: 1.1 };
}

// Travellers per km of road, by kind.
const DENSITY: Record<string, number> = { highway: 0.35, "roman-main": 0.4, roman: 0.25, "paved-roman": 0.4, track: 0.15 };
// Faster than life (the eye catches them moving), and only near the camera.
const HURRY = 2.5;
const RANGE = 0.6; // 6 km around the camera's target
const SHOW_BELOW = 1.0; // camera distance (10 km)
// A party is set down again once it has gone this much of its distance from
// the camera (about half a pixel): those kilometres off, most of them from a
// street, were worked out sixty times a second for steps no one could see.
const UNSEEN_STEP = 0.0005;

export function createTravel(ctx: TravelContext) {
  const lines: Line[] = (roadData as Road[]).map((r) => {
    const xz = r.points.map(([lat, lon]) => ctx.project(lat, lon));
    const lengths = [0];
    for (let i = 1; i < xz.length; i++) lengths.push(lengths[i - 1] + Math.hypot(xz[i][0] - xz[i - 1][0], xz[i][1] - xz[i - 1][1]));
    const xs = xz.map((p) => p[0]);
    const zs = xz.map((p) => p[1]);
    return { id: r.id, kind: r.kind, from: r.from ?? -1e9, until: r.until ?? 1e9, xz, lengths, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
  });

  // Each road's travellers, made once per road and year bracket (kept on
  // the line: no key string made per road per frame).
  let year = 0;
  const of = (line: Line) => {
    const bracket = year < -63 ? "old" : "rome";
    let list = line[bracket];
    if (list) return list;
    const key = `${line.id}|${bracket}`;
    const random = seeded(key);
    const L = line.lengths[line.lengths.length - 1];
    const n = Math.max(1, Math.round((L / (1000 * METER)) * (DENSITY[line.kind] ?? 0.2)));
    list = Array.from({ length: n }, () => {
      const p = party(line.kind, year, random);
      return {
        start: random() * 2 * L,
        speed: p.pace * (0.85 + random() * 0.3) * METER * HURRY,
        party: p,
        placed: -Infinity,
        members: p.members.map((m) => ({ model: m.model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true })),
      };
    });
    line[bracket] = list;
    return list;
  };

  /** Point and heading at distance d along a line, into one object reused (no garbage per traveller per frame). */
  const at = { x: 0, z: 0, dx: 0, dz: 0 };
  const along = (line: Line, d: number) => {
    const L = line.lengths;
    let lo = 0;
    let hi = L.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (L[mid] < d) lo = mid;
      else hi = mid;
    }
    const f = L[hi] > L[lo] ? (d - L[lo]) / (L[hi] - L[lo]) : 0;
    const a = line.xz[lo];
    const b = line.xz[hi];
    at.x = a[0] + (b[0] - a[0]) * f;
    at.z = a[1] + (b[1] - a[1]) * f;
    at.dx = b[0] - a[0];
    at.dz = b[1] - a[1];
    return at;
  };

  // Ships between ports: each port to its two nearest, back and forth.
  type Voyage = { a: [number, number]; b: [number, number]; from: number; until: number; inst: ModelInstance; start: number; speed: number };
  const voyages: Voyage[] = [];
  {
    const ports = ctx.ports.map((p) => ({ ...p, xz: ctx.project(p.lat, p.lon) }));
    const random = seeded("ships");
    const seen = new Set<string>();
    for (const p of ports) {
      const nearest = ports
        .filter((q) => q !== p)
        .sort((q, r) => Math.hypot(q.xz[0] - p.xz[0], q.xz[1] - p.xz[1]) - Math.hypot(r.xz[0] - p.xz[0], r.xz[1] - p.xz[1]))
        .slice(0, 2);
      for (const q of nearest) {
        const key = [p.id, q.id].sort().join("-");
        if (seen.has(key)) continue;
        seen.add(key);
        // A little off each port, out at sea.
        const off = (xz: [number, number]): [number, number] => {
          for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            const x = xz[0] + Math.cos(a) * 0.012;
            const z = xz[1] + Math.sin(a) * 0.012;
            if (ctx.isWater(x, z)) return [x, z];
          }
          return xz;
        };
        for (let s = 0; s < 2; s++)
          voyages.push({
            a: off(p.xz),
            b: off(q.xz),
            from: Math.max(p.from ?? -1e9, q.from ?? -1e9),
            until: Math.min(p.until ?? 1e9, q.until ?? 1e9),
            inst: { model: "merchant-ship", position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true },
            start: random(),
            speed: (3 + random() * 2) * METER * HURRY * 2,
          });
      }
    }
  }

  // Two lists, filled in turn: the one shown and the next (no new array a frame).
  let shown: ModelInstance[] = [];
  let spare: ModelInstance[] = [];
  return {
    setYear(y: number) {
      year = y;
    },
    /** The copies to draw now. */
    instances: () => shown,
    /** Moves them on; returns true when the set of copies changed. */
    update(target: THREE.Vector3, distance: number, seconds: number) {
      const next = spare;
      next.length = 0;
      if (distance < SHOW_BELOW) {
        for (const line of lines) {
          if (year < line.from || year >= line.until) continue;
          const [x0, z0, x1, z1] = line.box;
          if (target.x < x0 - RANGE || target.x > x1 + RANGE || target.z < z0 - RANGE || target.z > z1 + RANGE) continue;
          const L = line.lengths[line.lengths.length - 1];
          for (const t of of(line)) {
            // Back and forth along the road.
            const p = (t.start + t.speed * seconds) % (2 * L);
            const back = p > L;
            const head = back ? 2 * L - p : p;
            const lead = along(line, head);
            // (Squares: Math.hypot makes garbage of its numbers, and the ~500
            // parties of the roads that cross Jerusalén ask it every frame.)
            const ex = lead.x - target.x;
            const ez = lead.z - target.z;
            const far2 = ex * ex + ez * ez;
            if (far2 > RANGE * RANGE) continue;
            const members = t.party.members;
            const off = Math.max(0, Math.sqrt(far2) - distance);
            if (t.speed * Math.abs(seconds - t.placed) < off * UNSEEN_STEP) {
              for (let i = 0; i < members.length; i++) next.push(t.members[i]);
              continue;
            }
            t.placed = seconds;
            for (let i = 0; i < members.length; i++) {
              const m = members[i];
              const d = Math.min(L, Math.max(0, head + (back ? 1 : -1) * m.behind * METER));
              const at = along(line, d);
              const len = Math.sqrt(at.dx * at.dx + at.dz * at.dz) || 1;
              const dir = back ? -1 : 1;
              const nx = (-at.dz / len) * m.side * METER;
              const nz = (at.dx / len) * m.side * METER;
              // Keep to one side of the road, as travellers do.
              const keep = 1.2 * METER * dir;
              const x = at.x + nx + (-at.dz / len) * keep;
              const z = at.z + nz + (at.dx / len) * keep;
              const inst = t.members[i];
              inst.position.set(x, ctx.groundAt(x, z), z);
              inst.yaw = Math.atan2(at.dx * dir, at.dz * dir);
              next.push(inst);
            }
          }
        }
      }
      if (distance < SHOW_BELOW * 3)
        for (const v of voyages) {
          if (year < v.from || year >= v.until) continue;
          const L = Math.hypot(v.b[0] - v.a[0], v.b[1] - v.a[1]);
          if (L < 1e-6) continue;
          const p = (v.start * 2 * L + v.speed * seconds) % (2 * L);
          const back = p > L;
          const f = (back ? 2 * L - p : p) / L;
          const x = v.a[0] + (v.b[0] - v.a[0]) * f;
          const z = v.a[1] + (v.b[1] - v.a[1]) * f;
          if (Math.hypot(x - target.x, z - target.z) > RANGE * 4) continue;
          v.inst.yaw = Math.atan2((v.b[0] - v.a[0]) * (back ? -1 : 1), (v.b[1] - v.a[1]) * (back ? -1 : 1));
          // On the drawn waves (water.ts).
          floatShip(v.inst, x, z);
          next.push(v.inst);
        }
      let changed = next.length !== shown.length;
      for (let i = 0; !changed && i < next.length; i++) changed = next[i] !== shown[i];
      spare = shown;
      shown = next;
      return changed;
    },
  };
}
