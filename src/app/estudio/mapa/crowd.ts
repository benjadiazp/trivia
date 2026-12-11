// The people of a town as a crowd: each one walks the street network toward
// somewhere they have a reason to go (the market, the gate, the well, the
// temple, the shore, home), lingers there, and sets off again. On the way
// they keep to one side of the street, slow down behind someone slower,
// step aside to pass, and groups walk together: a family behind its head, a
// merchant's donkey or camels in a string, soldiers two abreast, pilgrims in
// a band (Lucas 2:44).
//
// Cheap enough for hundreds per town: the street network is a graph of the
// streets' points, paths are found once per trip (breadth-first), and
// neighbours are found through a grid of 2 m cells rebuilt each step.
import * as THREE from "three";
import { METER, type ModelInstance } from "./models";
import type { Dress, Role } from "./cityProfiles";

export type Poi = { kind: "gate" | "market" | "well" | "temple" | "shore" | "fort"; x: number; z: number };
type Street = { points: [number, number][]; width: number };

/** Who walks in a group with the leader: a model, how far behind (m) and how far to the side. */
type Member = { inst: ModelInstance; behind: number; side: number };

type Agent = {
  inst: ModelInstance;
  role: Role;
  members: Member[];
  path: number[];
  i: number; // which edge of the path (path[i] → path[i+1])
  t: number; // how far along it (world units)
  speed: number; // its own pace (world units a second)
  side: number; // how far right of the street's middle (world units)
  lane: number; // where it likes to walk
  linger: number; // seconds left where it is
  home: number; // its node
  goal: Poi["kind"] | "home" | "wander";
  // The leader's last TRAIL_KEEP positions (x, z, yaw), for its group: a
  // ring, so walking adds no garbage. `trailEnd` is where the next goes.
  trail: Float64Array;
  trailCount: number;
  trailEnd: number;
  travelled: number;
  comp: number;
};

export type CrowdOptions = {
  streets: Street[];
  pois: Poi[];
  roles: Partial<Record<Role, number>>;
  count: number;
  random: () => number;
  /** Makes a model copy at a place (the town keeps it in its list). */
  model: (kind: string, x: number, z: number, yaw: number) => ModelInstance;
  /** The guards of the time (soldier-rome...). */
  guard: string;
  /** Houses, to give people homes near them. */
  houses: [number, number][];
  /** What the people wear, by role. */
  dress: Dress;
};

const TRAIL_STEP = 0.35 * METER;
const TRAIL_KEEP = 64;

export function createCrowd(o: CrowdOptions) {
  const d = o.dress;
  const PEOPLE = [...d.men, ...d.women, ...d.men, ...d.women, d.child];
  // --- The street network ---------------------------------------------------
  const xs: number[] = [];
  const zs: number[] = [];
  const width: number[] = [];
  const links: number[][] = [];
  for (const st of o.streets) {
    const first = xs.length;
    st.points.forEach(([x, z], k) => {
      xs.push(x);
      zs.push(z);
      width.push(st.width);
      links.push([]);
      if (k > 0) {
        links[first + k].push(first + k - 1);
        links[first + k - 1].push(first + k);
      }
    });
  }
  const n = xs.length;
  const CELL = 5 * METER;
  const grid = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  for (let i = 0; i < n; i++) {
    const k = key(xs[i], zs[i]);
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  }
  const near = (x: number, z: number, r: number) => {
    const out: number[] = [];
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const span = Math.ceil(r / CELL);
    for (let a = -span; a <= span; a++)
      for (let b = -span; b <= span; b++) for (const i of grid.get(`${cx + a},${cz + b}`) ?? []) if (Math.hypot(xs[i] - x, zs[i] - z) <= r) out.push(i);
    return out;
  };
  // Crossings: points of different streets close together are joined.
  for (let i = 0; i < n; i++) for (const j of near(xs[i], zs[i], 3.5 * METER)) if (j !== i && !links[i].includes(j) && Math.abs(i - j) > 1) links[i].push(j);
  // Parts of the network that don't touch (cut by a building): each person stays in its own.
  const comp = new Int32Array(n).fill(-1);
  const compSize: number[] = [];
  for (let s = 0; s < n; s++) {
    if (comp[s] >= 0) continue;
    const c = compSize.length;
    let size = 0;
    const stack = [s];
    comp[s] = c;
    while (stack.length) {
      const v = stack.pop()!;
      size++;
      for (const w of links[v])
        if (comp[w] < 0) {
          comp[w] = c;
          stack.push(w);
        }
    }
    compSize.push(size);
  }
  const nodesOf = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const list = nodesOf.get(comp[i]);
    if (list) list.push(i);
    else nodesOf.set(comp[i], [i]);
  }
  // The node of a part nearest a point.
  const nearestCache = new Map<string, number>();
  const nearestIn = (c: number, x: number, z: number) => {
    const k = `${c}|${x.toFixed(6)}|${z.toFixed(6)}`;
    const hit = nearestCache.get(k);
    if (hit != null) return hit;
    let best = -1;
    let bd = Infinity;
    for (const i of nodesOf.get(c) ?? []) {
      const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    nearestCache.set(k, best);
    return best;
  };
  const route = (from: number, to: number) => {
    if (from === to) return [from];
    const prev = new Int32Array(n).fill(-1);
    prev[from] = from;
    const queue = [from];
    for (let h = 0; h < queue.length; h++) {
      const v = queue[h];
      if (v === to) break;
      for (const w of links[v])
        if (prev[w] < 0) {
          prev[w] = v;
          queue.push(w);
        }
    }
    if (prev[to] < 0) return [from];
    const path = [to];
    while (path[path.length - 1] !== from) path.push(prev[path[path.length - 1]]);
    return path.reverse();
  };

  // --- The people -----------------------------------------------------------
  const agents: Agent[] = [];
  const all: ModelInstance[] = [];
  if (!n) return { agents, all, step: () => false };
  // The biggest part of the network holds most of the town.
  const main = compSize.indexOf(Math.max(...compSize));
  const roleList = Object.entries(o.roles).filter(([, w]) => (w ?? 0) > 0) as [Role, number][];
  const total = roleList.reduce((a, [, w]) => a + w, 0);
  const pickRole = (): Role => {
    let r = o.random() * total;
    for (const [role, w] of roleList) if ((r -= w) <= 0) return role;
    return "resident";
  };
  const poisOf = (kind: Poi["kind"]) => o.pois.filter((p) => p.kind === kind);
  const pickPoi = (kind: Poi["kind"]) => {
    const list = poisOf(kind);
    return list.length ? list[Math.floor(o.random() * list.length)] : null;
  };
  const homeNode = () => {
    if (o.houses.length) {
      const [hx, hz] = o.houses[Math.floor(o.random() * o.houses.length)];
      return nearestIn(main, hx, hz);
    }
    const list = nodesOf.get(main)!;
    return list[Math.floor(o.random() * list.length)];
  };
  const groupOf = (role: Role, x: number, z: number): Member[] => {
    const m = (kind: string, behind: number, side: number) => {
      const inst = o.model(kind, x, z, 0);
      inst.dynamic = true;
      return { inst, behind, side };
    };
    const r = o.random();
    switch (role) {
      case "merchant":
        return r < 0.5 ? [m("donkey", 1.6, 0)] : r < 0.75 ? [m("camel", 2.2, 0), m("camel", 5.2, 0)] : [];
      case "pilgrim": {
        // A family band on its way up to the feast.
        const size = 2 + Math.floor(o.random() * 4);
        return Array.from({ length: size }, (_, k) => m(PEOPLE[Math.floor(o.random() * PEOPLE.length)], 0.9 + Math.floor(k / 2) * 1.0, k % 2 ? 0.45 : -0.45));
      }
      case "soldier":
        return [m(o.guard, 0, 0.8), ...(r < 0.5 ? [m(o.guard, 1.4, 0), m(o.guard, 1.4, 0.8)] : [])];
      case "resident":
        return r < 0.2 ? [m(d.child, 0.6, 0.45)] : r < 0.3 ? [m(d.women[0], 0.8, -0.4)] : [];
      case "fisher":
        return r < 0.4 ? [m(d.fisher, 0.2, 0.7)] : [];
      default:
        return [];
    }
  };
  const leaderModel = (role: Role) => {
    switch (role) {
      case "soldier":
        return o.guard;
      case "water":
        return d.water;
      case "child":
        return d.child;
      case "priest":
        return d.priest;
      case "elder":
        return d.scholar && o.random() < 0.4 ? d.scholar : d.elder;
      case "fisher":
        return d.fisher;
      case "merchant":
        return d.merchant;
      default:
        return PEOPLE[Math.floor(o.random() * PEOPLE.length)];
    }
  };

  for (let k = 0; k < o.count; k++) {
    const role = pickRole();
    const home = homeNode();
    const x = xs[home];
    const z = zs[home];
    const inst = o.model(leaderModel(role), x, z, 0);
    inst.dynamic = true;
    const members = groupOf(role, x, z);
    const pace = role === "child" ? 1.5 : role === "soldier" ? 1.25 : role === "elder" ? 0.7 : role === "merchant" && members.length ? 0.9 : 1.05 + o.random() * 0.3;
    const lane = (0.15 + o.random() * 0.25) * width[home];
    agents.push({
      inst,
      role,
      members,
      path: [home],
      i: 0,
      t: 0,
      speed: pace * METER * (0.9 + o.random() * 0.2),
      side: lane,
      lane,
      // Not all set off at once.
      linger: o.random() * 20,
      home,
      goal: "home",
      trail: new Float64Array(members.length ? TRAIL_KEEP * 3 : 0),
      trailCount: 0,
      trailEnd: 0,
      travelled: 0,
      comp: comp[home],
    });
    all.push(inst, ...members.map((m) => m.inst));
  }

  /** Where the agent goes next, by its reason to be out. */
  const nextGoal = (a: Agent): [Agent["goal"], number, number] => {
    const at = a.path[Math.min(a.path.length - 1, a.i + 1)] ?? a.home;
    const back = a.goal !== "home";
    const go = (kind: Poi["kind"], linger: number): [Agent["goal"], number, number] | null => {
      const p = pickPoi(kind);
      return p ? [kind, nearestIn(a.comp, p.x, p.z), linger] : null;
    };
    const home: [Agent["goal"], number, number] = ["home", a.home, 15 + o.random() * 60];
    const r = o.random();
    switch (a.role) {
      case "merchant":
        return a.goal === "market" ? go("gate", 5 + o.random() * 10) ?? home : go("market", 60 + o.random() * 120) ?? home;
      case "pilgrim":
        return a.goal === "temple" ? go("gate", 10) ?? home : go("temple", 90 + o.random() * 120) ?? home;
      case "priest":
        return a.goal === "temple" ? home : go("temple", 120 + o.random() * 200) ?? home;
      case "soldier":
        // On patrol: gate, market, fort, another gate.
        return (r < 0.35 ? go("gate", 8 + o.random() * 20) : r < 0.6 ? go("market", 10) : go("fort", 20 + o.random() * 30)) ?? go("gate", 10) ?? home;
      case "fisher":
        return a.goal === "shore" ? home : go("shore", 60 + o.random() * 180) ?? home;
      case "elder":
        return a.goal === "gate" ? home : go("gate", 120 + o.random() * 300) ?? home;
      case "water":
        return a.goal === "well" ? home : go("well", 15 + o.random() * 25) ?? home;
      case "child": {
        const list = near(xs[at], zs[at], 40 * METER).filter((i) => comp[i] === a.comp);
        return back && r < 0.4 ? home : ["wander", list.length ? list[Math.floor(o.random() * list.length)] : a.home, o.random() * 6];
      }
      default:
        if (back) return home;
        return (r < 0.4 ? go("market", 20 + o.random() * 60) : r < 0.55 ? go("well", 10 + o.random() * 20) : r < 0.7 ? go("gate", 10 + o.random() * 30) : r < 0.8 ? go("temple", 40) : null) ?? ["wander", homeNode(), 20 + o.random() * 40];
    }
  };

  // Neighbours: a grid of 2 m cells rebuilt each step, as typed arrays (a
  // counting sort of the agents by their cell's slot in a small hash table)
  // instead of a Map of new arrays each step: that was 7-10 MB of garbage a
  // second. Cells that share a slot only add candidates the distance test
  // then drops.
  const NEAR = 2 * METER;
  let slots = 64;
  while (slots < agents.length * 4) slots *= 2;
  const slotStart = new Int32Array(slots + 1);
  const slotFill = new Int32Array(slots);
  const slotOf = new Int32Array(agents.length);
  const bySlot = new Int32Array(agents.length);
  const slotKey = (x: number, z: number) => (Math.imul(Math.floor(x / NEAR), 73856093) ^ Math.imul(Math.floor(z / NEAR), 19349663)) & (slots - 1);
  const seenSlots = new Int32Array(9);
  const place = (inst: ModelInstance, x: number, z: number, yaw: number, groundAt: (x: number, z: number) => number) => {
    inst.position.set(x, groundAt(x, z), z);
    inst.yaw = yaw;
  };
  const fwd = new THREE.Vector2();

  /** Moves everyone on by dt seconds; true if anyone moved. */
  const step = (dt: number, groundAt: (x: number, z: number) => number) => {
    slotStart.fill(0);
    for (let i = 0; i < agents.length; i++) {
      const k = slotKey(agents[i].inst.position.x, agents[i].inst.position.z);
      slotOf[i] = k;
      slotStart[k + 1]++;
    }
    for (let k = 0; k < slots; k++) slotStart[k + 1] += slotStart[k];
    for (let k = 0; k < slots; k++) slotFill[k] = slotStart[k];
    for (let i = 0; i < agents.length; i++) bySlot[slotFill[slotOf[i]]++] = i;
    let moved = false;
    for (const a of agents) {
      if (a.linger > 0) {
        a.linger -= dt;
        // Turning to look about now and then while they wait.
        if (Math.random() < dt * 0.15) {
          a.inst.yaw += (Math.random() - 0.5) * 2;
          moved = true;
        }
        if (a.linger <= 0) {
          const [goal, to, linger] = nextGoal(a);
          const from = a.path[Math.min(a.path.length - 1, a.i + (a.t > 0 ? 1 : 0))];
          a.path = route(from, to);
          a.i = 0;
          a.t = 0;
          a.goal = goal;
          a.linger = a.path.length < 2 ? linger : -linger; // negative: the wait at the end of the trip
        }
        continue;
      }
      const p = a.path;
      if (a.i >= p.length - 1) {
        a.linger = Math.max(1, -a.linger);
        continue;
      }
      const from = p[a.i];
      const to = p[a.i + 1];
      const dx = xs[to] - xs[from];
      const dz = zs[to] - zs[from];
      const len = Math.hypot(dx, dz) || 1e-9;
      fwd.set(dx / len, dz / len);
      // Keep to one side; slow behind someone, step aside to pass.
      let slow = 1;
      let push = 0;
      const x0 = a.inst.position.x;
      const z0 = a.inst.position.z;
      let seen = 0;
      for (let gx = -1; gx <= 1; gx++)
        for (let gz = -1; gz <= 1; gz++) {
          const k = slotKey(x0 + gx * NEAR, z0 + gz * NEAR);
          // Two cells in one slot: its agents once.
          let again = false;
          for (let j = 0; j < seen; j++) if (seenSlots[j] === k) again = true;
          if (again) continue;
          seenSlots[seen++] = k;
          for (let q = slotStart[k]; q < slotStart[k + 1]; q++) {
            const b = agents[bySlot[q]];
            if (b === a) continue;
            const rx = b.inst.position.x - x0;
            const rz = b.inst.position.z - z0;
            const d = Math.hypot(rx, rz);
            if (d > 1.6 * METER || d < 1e-9) continue;
            const ahead = rx * fwd.x + rz * fwd.y;
            const across = rx * -fwd.y + rz * fwd.x; // + to the right
            if (ahead > 0 && Math.abs(across) < 0.6 * METER) {
              slow = Math.min(slow, Math.max(0.15, d / (1.6 * METER)));
              push += across > 0 ? -1 : 1;
            } else if (d < 0.7 * METER) push += across > 0 ? -0.5 : 0.5;
          }
        }
      const half = width[from] / 2 - 0.4 * METER;
      a.side += (push * 0.8 * METER - (a.side - a.lane) * 0.3) * dt;
      a.side = Math.max(-half, Math.min(half, a.side));
      const stepLen = a.speed * slow * dt;
      a.t += stepLen;
      while (a.i < p.length - 1) {
        const l = Math.hypot(xs[p[a.i + 1]] - xs[p[a.i]], zs[p[a.i + 1]] - zs[p[a.i]]);
        if (a.t < l) break;
        a.t -= l;
        a.i++;
      }
      if (a.i >= p.length - 1) {
        a.i = p.length - 1;
        a.t = 0;
      }
      const f = p[Math.min(a.i, p.length - 1)];
      const g = p[Math.min(a.i + 1, p.length - 1)];
      const ex = xs[g] - xs[f];
      const ez = zs[g] - zs[f];
      const el = Math.hypot(ex, ez) || 1e-9;
      const u = Math.min(1, a.t / el);
      const x = xs[f] + ex * u + (-ez / el) * a.side;
      const z = zs[f] + ez * u + (ex / el) * a.side;
      const yaw = el > 1e-8 ? Math.atan2(ex, ez) : a.inst.yaw;
      place(a.inst, x, z, yaw, groundAt);
      moved = true;
      // The group follows along the leader's trail.
      if (a.members.length) {
        a.travelled += stepLen;
        if (!a.trailCount || a.travelled >= TRAIL_STEP) {
          a.travelled = 0;
          const e = a.trailEnd * 3;
          a.trail[e] = x;
          a.trail[e + 1] = z;
          a.trail[e + 2] = yaw;
          a.trailEnd = (a.trailEnd + 1) % TRAIL_KEEP;
          a.trailCount = Math.min(TRAIL_KEEP, a.trailCount + 1);
        }
        for (const m of a.members) {
          const back = Math.min(a.trailCount - 1, Math.round((m.behind * METER) / TRAIL_STEP));
          const q = ((a.trailEnd - 1 - back + TRAIL_KEEP) % TRAIL_KEEP) * 3;
          const mx = a.trail[q];
          const mz = a.trail[q + 1];
          const my = a.trail[q + 2];
          const sx = mx + Math.cos(my) * m.side * METER;
          const sz = mz - Math.sin(my) * m.side * METER;
          place(m.inst, sx, sz, my, groundAt);
        }
      }
    }
    return moved;
  };
  return { agents, all, step };
}
