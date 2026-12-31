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
//
// Without garbage (plans/performance-assessment.md, package 3): the people
// are kept in typed arrays, one slot each, and the neighbour grid is a
// counting sort into buckets reused every step (it was a Map of new arrays
// per step, 7-10 MB a second of garbage at a town). The network and the
// people's state are plain arrays, so a worker can build a crowd and hand
// it over (crowdData, crowdFromData): the towns' worker does (towns.ts).
import { METER } from "./units";
import type { ModelInstance } from "./models";
import type { Dress, Role } from "./cityProfiles";

export type Poi = { kind: "gate" | "market" | "well" | "temple" | "shore" | "fort"; x: number; z: number };
type Street = { points: [number, number][]; width: number };

const ROLES: Role[] = ["resident", "merchant", "pilgrim", "priest", "soldier", "fisher", "elder", "child", "water"];
type Goal = Poi["kind"] | "home" | "wander";
const GOALS: Goal[] = ["gate", "market", "well", "temple", "shore", "fort", "home", "wander"];
const GOAL = Object.fromEntries(GOALS.map((g, i) => [g, i])) as Record<Goal, number>;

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
  /** A great street's points: one in four starts there and comes back to it. (No house stands near its middle, and nobody was on it until somebody's way led through.) */
  busy?: [number, number][];
  /** What the people wear, by role. */
  dress: Dress;
};

export const TRAIL_STEP = 0.35 * METER;
// The second camel follows farthest. Keep its lookback plus the current
// position in both the CPU and GPU rings.
const LAST_CAMEL = 5.2;
export const TRAIL = 1 + Math.round((LAST_CAMEL * METER) / TRAIL_STEP);
const CELL = 5 * METER;
// Neighbours: a grid of 2 m cells rebuilt each step.
const NEAR = 2 * METER;

/** The street network: each street point a node, joined along its street and where streets cross. */
type Net = {
  n: number;
  xs: Float64Array;
  zs: Float64Array;
  width: Float64Array;
  /** Node i's neighbours: links[linkStart[i] .. linkStart[i + 1]), in the order paths try them. */
  linkStart: Int32Array;
  links: Int32Array;
  /** Which connected part each node is in, and each part's size. */
  comp: Int32Array;
  compSize: Int32Array;
};

/** The people: one slot each, the leader of a group (or someone alone). */
type People = {
  count: number;
  inst: ModelInstance[];
  role: Uint8Array;
  /** Its group: members memberStart[k] .. memberStart[k + 1]. */
  memberStart: Int32Array;
  memberInst: ModelInstance[];
  memberBehind: Float64Array;
  memberSide: Float64Array;
  path: number[][];
  i: Int32Array; // which edge of the path (path[i] → path[i+1])
  t: Float64Array; // how far along it (world units)
  speed: Float64Array; // its own pace (world units a second)
  side: Float64Array; // how far right of the street's middle (world units)
  lane: Float64Array; // where it likes to walk
  linger: Float64Array; // seconds left where it is
  home: Int32Array; // its node
  goal: Uint8Array;
  travelled: Float64Array;
  comp: Int32Array;
  /** The leader's last positions (x, z, yaw), a ring of TRAIL; how many and where the next goes. */
  trail: Float64Array;
  trailStart: Int32Array; // First point in the ring, only for leaders with followers.
  trailCount: Int32Array;
  trailHead: Int32Array;
};

/** A crowd as plain data (typed arrays and model indices), for a worker to hand over. */
export type CrowdData = {
  net: Omit<Net, "n">;
  people: Omit<People, "inst" | "memberInst" | "path"> & { inst: Int32Array; memberInst: Int32Array; pathStart: Int32Array; paths: Int32Array };
  pois: Poi[];
  roles: Partial<Record<Role, number>>;
  houses: [number, number][];
  dress: Dress;
  guard: string;
};

export type Crowd = ReturnType<typeof makeCrowd>;

/** The network of these streets, built in steps (the crossings are the slow part). */
function* netSteps(streets: Street[]): Generator<unknown, { net: Net; grid: ReturnType<typeof nodeGrid> }, undefined> {
  let n = 0;
  for (const st of streets) n += st.points.length;
  const xs = new Float64Array(n);
  const zs = new Float64Array(n);
  const width = new Float64Array(n);
  const lists: number[][] = [];
  let k = 0;
  for (const st of streets) {
    const first = k;
    st.points.forEach(([x, z], j) => {
      xs[k] = x;
      zs[k] = z;
      width[k] = st.width;
      lists.push([]);
      if (j > 0) {
        lists[first + j].push(first + j - 1);
        lists[first + j - 1].push(first + j);
      }
      k++;
    });
  }
  const grid = nodeGrid(xs, zs, n);
  // Crossings: points of different streets close together are joined.
  const near: number[] = [];
  for (let i = 0; i < n; i++) {
    if (i % 2048 === 2047) yield "crowd crossings";
    grid.near(xs[i], zs[i], 3.5 * METER, near);
    for (const j of near) if (j !== i && !lists[i].includes(j) && Math.abs(i - j) > 1) lists[i].push(j);
  }
  const linkStart = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) linkStart[i + 1] = linkStart[i] + lists[i].length;
  const links = new Int32Array(linkStart[n]);
  for (let i = 0; i < n; i++) links.set(lists[i], linkStart[i]);
  // Parts of the network that don't touch (cut by a building): each person stays in its own.
  const comp = new Int32Array(n).fill(-1);
  const sizes: number[] = [];
  for (let s = 0; s < n; s++) {
    if (comp[s] >= 0) continue;
    const c = sizes.length;
    let size = 0;
    const stack = [s];
    comp[s] = c;
    while (stack.length) {
      const v = stack.pop()!;
      size++;
      for (let e = linkStart[v]; e < linkStart[v + 1]; e++) {
        const w = links[e];
        if (comp[w] < 0) {
          comp[w] = c;
          stack.push(w);
        }
      }
    }
    sizes.push(size);
  }
  yield "crowd network";
  return { net: { n, xs, zs, width, linkStart, links, comp, compSize: Int32Array.from(sizes) }, grid };
}

/** Street points in cells of 5 m (numeric keys; each cell's points in order). */
function nodeGrid(xs: Float64Array, zs: Float64Array, n: number) {
  // One linked list per bucket. Insert backwards to visit street points
  // in order, without keeping a Map and an array per cell in every town.
  let size = 16;
  while (size < 2 * n) size *= 2;
  const head = new Int32Array(size).fill(-1);
  const next = new Int32Array(n);
  const bucket = (cx: number, cz: number) => (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & (size - 1);
  for (let i = n - 1; i >= 0; i--) {
    const k = bucket(Math.floor(xs[i] / CELL), Math.floor(zs[i] / CELL));
    next[i] = head[k];
    head[k] = i;
  }
  return {
    /** The nodes within r of x, z, into `out` (cleared first), cell by cell as the crowd always took them. */
    near(x: number, z: number, r: number, out: number[]) {
      out.length = 0;
      const cx = Math.floor(x / CELL);
      const cz = Math.floor(z / CELL);
      const span = Math.ceil(r / CELL);
      for (let a = -span; a <= span; a++)
        for (let b = -span; b <= span; b++) {
          const u = cx + a;
          const v = cz + b;
          for (let i = head[bucket(u, v)]; i >= 0; i = next[i]) {
            if (Math.floor(xs[i] / CELL) !== u || Math.floor(zs[i] / CELL) !== v) continue;
            if (Math.hypot(xs[i] - x, zs[i] - z) <= r) out.push(i);
          }
        }
      return out;
    },
  };
}

function emptyPeople(count: number, members: number, groups: number): People {
  return {
    count,
    inst: [],
    role: new Uint8Array(count),
    memberStart: new Int32Array(count + 1),
    memberInst: [],
    memberBehind: new Float64Array(members),
    memberSide: new Float64Array(members),
    path: [],
    i: new Int32Array(count),
    t: new Float64Array(count),
    speed: new Float64Array(count),
    side: new Float64Array(count),
    lane: new Float64Array(count),
    linger: new Float64Array(count),
    home: new Int32Array(count),
    goal: new Uint8Array(count),
    travelled: new Float64Array(count),
    comp: new Int32Array(count),
    trail: new Float64Array(groups * TRAIL * 3),
    trailStart: new Int32Array(count),
    trailCount: new Int32Array(count),
    trailHead: new Int32Array(count),
  };
}

/**
 * A town's crowd, made in steps (a few milliseconds each: the network's
 * crossings, then the people a batch at a time). The same seeded draws in
 * the same order as ever, so a town's people are as they were.
 */
export function* createCrowdSteps(o: CrowdOptions): Generator<unknown, Crowd, undefined> {
  const d = o.dress;
  const PEOPLE = [...d.men, ...d.women, ...d.men, ...d.women, d.child];
  const { net, grid } = yield* netSteps(o.streets);
  const { n, xs, zs, width, comp, compSize } = net;
  if (!n) return makeCrowd(net, emptyPeople(0, 0, 0), o);
  const nav = navigation(net, grid);
  // The biggest part of the network holds most of the town.
  let main = 0;
  for (let c = 1; c < compSize.length; c++) if (compSize[c] > compSize[main]) main = c;
  const roleList = Object.entries(o.roles).filter(([, w]) => (w ?? 0) > 0) as [Role, number][];
  const total = roleList.reduce((a, [, w]) => a + w, 0);
  const pickRole = (): Role => {
    let r = o.random() * total;
    for (const [role, w] of roleList) if ((r -= w) <= 0) return role;
    return "resident";
  };
  const homeNode = () => {
    if (o.houses.length) {
      const [hx, hz] = o.houses[Math.floor(o.random() * o.houses.length)];
      return nav.nearestIn(main, hx, hz);
    }
    const list = nav.nodesOf(main);
    return list[Math.floor(o.random() * list.length)];
  };
  type Member = { inst: ModelInstance; behind: number; side: number };
  const groupOf = (role: Role, x: number, z: number): Member[] => {
    // Each member made a step (0.2 m) from the last, not on its head's
    // spot: what varies by place (height, clothes: townBuild.ts,
    // webgpu/dress.ts) would make a household all alike. Walking, they
    // keep their place behind the head anyway.
    let made = 0;
    const m = (kind: string, behind: number, side: number) => {
      const inst = o.model(kind, x + 2e-5 * made++, z, 0);
      inst.dynamic = true;
      return { inst, behind, side };
    };
    const r = o.random();
    switch (role) {
      case "merchant":
        return r < 0.5 ? [m("donkey", 1.6, 0)] : r < 0.75 ? [m("camel", 2.2, 0), m("camel", LAST_CAMEL, 0)] : [];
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

  // Made as before (one object each), then laid into the arrays.
  type Made = { inst: ModelInstance; role: Role; members: Member[]; home: number; speed: number; lane: number; linger: number };
  const made: Made[] = [];
  for (let k = 0; k < o.count; k++) {
    if (k % 48 === 47) yield "crowd people";
    const role = pickRole();
    const lives = homeNode();
    const busy = o.busy?.length && k % 4 === 1 ? o.busy[Math.floor(((k * 0.618034) % 1) * o.busy.length)] : null;
    const home = busy ? nav.nearestIn(main, ...busy) : lives;
    const x = xs[home];
    const z = zs[home];
    const inst = o.model(leaderModel(role), x, z, 0);
    inst.dynamic = true;
    const members = groupOf(role, x, z);
    const pace = role === "child" ? 1.5 : role === "soldier" ? 1.25 : role === "elder" ? 0.7 : role === "merchant" && members.length ? 0.9 : 1.05 + o.random() * 0.3;
    const lane = (0.15 + o.random() * 0.25) * width[home];
    const speed = pace * METER * (0.9 + o.random() * 0.2);
    // Not all set off at once.
    const linger = o.random() * 20;
    made.push({ inst, role, members, home, speed, lane, linger });
  }
  let members = 0;
  let groups = 0;
  for (const m of made) {
    members += m.members.length;
    if (m.members.length) groups++;
  }
  const p = emptyPeople(made.length, members, groups);
  let nextTrail = 0;
  made.forEach((m, k) => {
    if (m.members.length) {
      p.trailStart[k] = nextTrail;
      nextTrail += TRAIL;
    }
    p.inst.push(m.inst);
    p.role[k] = ROLES.indexOf(m.role);
    p.memberStart[k + 1] = p.memberStart[k] + m.members.length;
    m.members.forEach((mm, j) => {
      p.memberInst.push(mm.inst);
      p.memberBehind[p.memberStart[k] + j] = mm.behind;
      p.memberSide[p.memberStart[k] + j] = mm.side;
    });
    p.path.push([m.home]);
    p.speed[k] = m.speed;
    p.side[k] = m.lane;
    p.lane[k] = m.lane;
    p.linger[k] = m.linger;
    p.home[k] = m.home;
    p.goal[k] = GOAL.home;
    p.comp[k] = comp[m.home];
  });
  return makeCrowd(net, p, o, nav);
}

/** A crowd made at once (the camp's, which is small). */
export function createCrowd(o: CrowdOptions): Crowd {
  const g = createCrowdSteps(o);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** Finding the way: nodes of a part, the nearest node, routes (scratch arrays reused, no garbage per trip but the path). */
function navigation(net: Net, grid = nodeGrid(net.xs, net.zs, net.n)) {
  const { n, xs, zs, linkStart, links, comp } = net;
  const nodesOfComp = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const list = nodesOfComp.get(comp[i]);
    if (list) list.push(i);
    else nodesOfComp.set(comp[i], [i]);
  }
  const nearby: number[] = [];
  const nearestCache = new Map<string, number>();
  const prev = new Int32Array(n);
  const seen = new Uint32Array(n);
  const queue = new Int32Array(n);
  let stamp = 0;
  return {
    grid,
    nodesOf: (c: number) => nodesOfComp.get(c) ?? [],
    /** The node of a part nearest a point. */
    nearestIn(c: number, x: number, z: number) {
      const k = `${c}|${x.toFixed(6)}|${z.toFixed(6)}`;
      const hit = nearestCache.get(k);
      if (hit != null) return hit;
      let best = -1;
      let bd = Infinity;
      // Most homes are a few metres from a street. Keep the earlier
      // node on a tie, as in the full scan. A distant goal or an isolated
      // street may have no node of this component in reach.
      const nodes = nodesOfComp.get(c) ?? [];
      if (nodes.length > 256) {
        for (const i of grid.near(x, z, 15 * METER, nearby)) {
          if (comp[i] !== c) continue;
          const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2;
          if (d < bd || (d === bd && i < best)) {
            bd = d;
            best = i;
          }
        }
      }
      if (best < 0)
        for (const i of nodes) {
          const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
      nearestCache.set(k, best);
      return best;
    },
    /** Breadth-first, links in their order: the same path as ever. */
    route(from: number, to: number): number[] {
      if (from === to) return [from];
      stamp = (stamp + 1) >>> 0;
      if (stamp === 0) {
        seen.fill(0);
        stamp = 1;
      }
      seen[from] = stamp;
      prev[from] = from;
      let head = 0;
      let tail = 0;
      queue[tail++] = from;
      while (head < tail) {
        const v = queue[head++];
        if (v === to) break;
        for (let e = linkStart[v]; e < linkStart[v + 1]; e++) {
          const w = links[e];
          if (seen[w] !== stamp) {
            seen[w] = stamp;
            prev[w] = v;
            queue[tail++] = w;
          }
        }
      }
      if (seen[to] !== stamp) return [from];
      let len = 1;
      for (let v = to; v !== from; v = prev[v]) len++;
      const path = new Array<number>(len);
      for (let v = to, k = len - 1; ; v = prev[v], k--) {
        path[k] = v;
        if (v === from) break;
      }
      return path;
    },
  };
}

/** The crowd as plain data, its models by their index in the town's list (a worker hands this over). */
export function crowdData(c: Crowd, indexOf: (inst: ModelInstance) => number): { data: CrowdData; transfer: ArrayBuffer[] } {
  const { net, people: p, o } = c.state;
  let total = 0;
  for (const path of p.path) total += path.length;
  const pathStart = new Int32Array(p.count + 1);
  const paths = new Int32Array(total);
  p.path.forEach((path, k) => {
    pathStart[k + 1] = pathStart[k] + path.length;
    paths.set(path, pathStart[k]);
  });
  const people = { ...p, inst: Int32Array.from(p.inst, indexOf), memberInst: Int32Array.from(p.memberInst, indexOf), pathStart, paths };
  delete (people as { path?: unknown }).path;
  const { n: _n, ...plain } = net;
  void _n;
  const data: CrowdData = { net: plain, people, pois: o.pois, roles: o.roles, houses: o.houses, dress: o.dress, guard: o.guard };
  const transfer = ([...Object.values(plain), ...Object.values(people)] as unknown[]).filter((v): v is ArrayBufferView => ArrayBuffer.isView(v)).map((v) => v.buffer as ArrayBuffer);
  return { data, transfer };
}

/** A crowd from a worker's data: its models from the town's list, the town's own random draws for later trips. */
export function crowdFromData(data: CrowdData, models: ModelInstance[], random: () => number): Crowd {
  const net: Net = { ...data.net, n: data.net.xs.length };
  const q = data.people;
  const path: number[][] = [];
  for (let k = 0; k < q.count; k++) path.push(Array.from(q.paths.subarray(q.pathStart[k], q.pathStart[k + 1])));
  const p: People = { ...q, inst: Array.from(q.inst, (i) => models[i]), memberInst: Array.from(q.memberInst, (i) => models[i]), path };
  delete (p as { pathStart?: unknown }).pathStart;
  delete (p as { paths?: unknown }).paths;
  const o: CrowdOptions = { streets: [], pois: data.pois, roles: data.roles, count: q.count, random, model: () => models[0], guard: data.guard, houses: data.houses, dress: data.dress };
  return makeCrowd(net, p, o);
}

function makeCrowd(net: Net, p: People, o: CrowdOptions, nav = net.n ? navigation(net) : null) {
  const { xs, zs, width, comp } = net;
  const N = p.count;
  const all: ModelInstance[] = [];
  for (let k = 0; k < N; k++) {
    all.push(p.inst[k]);
    for (let m = p.memberStart[k]; m < p.memberStart[k + 1]; m++) all.push(p.memberInst[m]);
  }
  const poisOf = (kind: Poi["kind"]) => o.pois.filter((q) => q.kind === kind);
  const pickPoi = (kind: Poi["kind"]) => {
    const list = poisOf(kind);
    return list.length ? list[Math.floor(o.random() * list.length)] : null;
  };
  let mainComp = 0;
  for (let c = 1; c < net.compSize.length; c++) if (net.compSize[c] > net.compSize[mainComp]) mainComp = c;
  const homeNode = () => {
    if (o.houses.length) {
      const [hx, hz] = o.houses[Math.floor(o.random() * o.houses.length)];
      return nav!.nearestIn(mainComp, hx, hz);
    }
    const list = nav!.nodesOf(mainComp);
    return list[Math.floor(o.random() * list.length)];
  };
  const scratch: number[] = [];
  /** Where person k goes next, by its reason to be out. */
  const nextGoal = (k: number): [Goal, number, number] => {
    const path = p.path[k];
    const at = path[Math.min(path.length - 1, p.i[k] + 1)] ?? p.home[k];
    const goal = GOALS[p.goal[k]];
    const back = goal !== "home";
    const go = (kind: Poi["kind"], linger: number): [Goal, number, number] | null => {
      const q = pickPoi(kind);
      return q ? [kind, nav!.nearestIn(p.comp[k], q.x, q.z), linger] : null;
    };
    const home: [Goal, number, number] = ["home", p.home[k], 15 + o.random() * 60];
    const r = o.random();
    switch (ROLES[p.role[k]]) {
      case "merchant":
        return goal === "market" ? go("gate", 5 + o.random() * 10) ?? home : go("market", 60 + o.random() * 120) ?? home;
      case "pilgrim":
        return goal === "temple" ? go("gate", 10) ?? home : go("temple", 90 + o.random() * 120) ?? home;
      case "priest":
        return goal === "temple" ? home : go("temple", 120 + o.random() * 200) ?? home;
      case "soldier":
        // On patrol: gate, market, fort, another gate.
        return (r < 0.35 ? go("gate", 8 + o.random() * 20) : r < 0.6 ? go("market", 10) : go("fort", 20 + o.random() * 30)) ?? go("gate", 10) ?? home;
      case "fisher":
        return goal === "shore" ? home : go("shore", 60 + o.random() * 180) ?? home;
      case "elder":
        return goal === "gate" ? home : go("gate", 120 + o.random() * 300) ?? home;
      case "water":
        return goal === "well" ? home : go("well", 15 + o.random() * 25) ?? home;
      case "child": {
        const near = nav!.grid.near(xs[at], zs[at], 40 * METER, scratch);
        let count = 0;
        for (const i of near) if (comp[i] === p.comp[k]) near[count++] = i;
        near.length = count;
        return back && r < 0.4 ? home : ["wander", near.length ? near[Math.floor(o.random() * near.length)] : p.home[k], o.random() * 6];
      }
      default:
        if (back) return home;
        return (r < 0.4 ? go("market", 20 + o.random() * 60) : r < 0.55 ? go("well", 10 + o.random() * 20) : r < 0.7 ? go("gate", 10 + o.random() * 30) : r < 0.8 ? go("temple", 40) : null) ?? ["wander", homeNode(), 20 + o.random() * 40];
    }
  };

  // The neighbour grid: a counting sort of the people into hashed buckets
  // of their 2 m cell, the arrays kept from step to step. Each person's
  // cell is kept too, and a bucket read for a cell counts only those of
  // that cell: the same neighbours as a grid keyed by cell (as before, a
  // cell asked twice, when x + 2 m rounds into the same cell, is counted
  // twice).
  let buckets = 16;
  while (buckets < N * 2) buckets *= 2;
  const mask = buckets - 1;
  const bucketStart = new Int32Array(buckets + 1);
  const order = new Int32Array(N);
  const bucketOf = new Int32Array(N);
  const cellX = new Float64Array(N);
  const cellZ = new Float64Array(N);
  const bucket = (cx: number, cz: number) => (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & mask;
  // Each bucket's fill cursor (its end, moved down as it fills).
  const ends = new Int32Array(buckets);

  // Trips begun (for ?depurar's statistics: the CPU and the GPU's stepping compared).
  let trips = 0;
  /** Person k's wait is over: its next trip (path, goal, the wait at its end). */
  const setOff = (k: number) => {
    const [goal, to, linger] = nextGoal(k);
    const path = p.path[k];
    const from = path[Math.min(path.length - 1, p.i[k] + (p.t[k] > 0 ? 1 : 0))];
    p.path[k] = nav!.route(from, to);
    p.i[k] = 0;
    p.t[k] = 0;
    p.goal[k] = GOAL[goal];
    p.linger[k] = p.path[k].length < 2 ? linger : -linger; // negative: the wait at the end of the trip
    trips++;
  };

  /** Moves everyone on by dt seconds; true if anyone moved. */
  const step = (dt: number, groundAt: (x: number, z: number) => number) => {
    // The grid of where everyone is now.
    bucketStart.fill(0);
    for (let k = 0; k < N; k++) {
      cellX[k] = Math.floor(p.inst[k].position.x / NEAR);
      cellZ[k] = Math.floor(p.inst[k].position.z / NEAR);
      const b = bucket(cellX[k], cellZ[k]);
      bucketOf[k] = b;
      bucketStart[b + 1]++;
    }
    for (let b = 0; b < buckets; b++) {
      bucketStart[b + 1] += bucketStart[b];
      ends[b] = bucketStart[b + 1];
    }
    for (let k = N - 1; k >= 0; k--) order[--ends[bucketOf[k]]] = k;
    let moved = false;
    for (let k = 0; k < N; k++) {
      const inst = p.inst[k];
      if (p.linger[k] > 0) {
        p.linger[k] -= dt;
        // Turning to look about now and then while they wait.
        if (Math.random() < dt * 0.15) {
          inst.yaw += (Math.random() - 0.5) * 2;
          moved = true;
        }
        if (p.linger[k] <= 0) setOff(k);
        continue;
      }
      const path = p.path[k];
      const last = path.length - 1;
      if (p.i[k] >= last) {
        p.linger[k] = Math.max(1, -p.linger[k]);
        continue;
      }
      const from = path[p.i[k]];
      const to = path[p.i[k] + 1];
      const dx = xs[to] - xs[from];
      const dz = zs[to] - zs[from];
      const len = Math.hypot(dx, dz) || 1e-9;
      const fx = dx / len;
      const fz = dz / len;
      // Keep to one side; slow behind someone, step aside to pass.
      let slow = 1;
      let push = 0;
      const x0 = inst.position.x;
      const z0 = inst.position.z;
      for (let gx = -1; gx <= 1; gx++)
        for (let gz = -1; gz <= 1; gz++) {
          const qx = Math.floor((x0 + gx * NEAR) / NEAR);
          const qz = Math.floor((z0 + gz * NEAR) / NEAR);
          const b = bucket(qx, qz);
          for (let e = bucketStart[b]; e < bucketStart[b + 1]; e++) {
            const j = order[e];
            if (j === k || cellX[j] !== qx || cellZ[j] !== qz) continue;
            const other = p.inst[j].position;
            const rx = other.x - x0;
            const rz = other.z - z0;
            const d = Math.hypot(rx, rz);
            if (d > 1.6 * METER || d < 1e-9) continue;
            const ahead = rx * fx + rz * fz;
            const across = rx * -fz + rz * fx; // + to the right
            if (ahead > 0 && Math.abs(across) < 0.6 * METER) {
              slow = Math.min(slow, Math.max(0.15, d / (1.6 * METER)));
              push += across > 0 ? -1 : 1;
            } else if (d < 0.7 * METER) push += across > 0 ? -0.5 : 0.5;
          }
        }
      const half = width[from] / 2 - 0.4 * METER;
      p.side[k] += (push * 0.8 * METER - (p.side[k] - p.lane[k]) * 0.3) * dt;
      p.side[k] = Math.max(-half, Math.min(half, p.side[k]));
      const stepLen = p.speed[k] * slow * dt;
      p.t[k] += stepLen;
      while (p.i[k] < last) {
        const l = Math.hypot(xs[path[p.i[k] + 1]] - xs[path[p.i[k]]], zs[path[p.i[k] + 1]] - zs[path[p.i[k]]]);
        if (p.t[k] < l) break;
        p.t[k] -= l;
        p.i[k]++;
      }
      if (p.i[k] >= last) {
        p.i[k] = last;
        p.t[k] = 0;
      }
      const f = path[Math.min(p.i[k], last)];
      const g = path[Math.min(p.i[k] + 1, last)];
      const ex = xs[g] - xs[f];
      const ez = zs[g] - zs[f];
      const el = Math.hypot(ex, ez) || 1e-9;
      const u = Math.min(1, p.t[k] / el);
      const x = xs[f] + ex * u + (-ez / el) * p.side[k];
      const z = zs[f] + ez * u + (ex / el) * p.side[k];
      const yaw = el > 1e-8 ? Math.atan2(ex, ez) : inst.yaw;
      inst.position.set(x, groundAt(x, z), z);
      inst.yaw = yaw;
      moved = true;
      // The group follows along the leader's trail.
      const m0 = p.memberStart[k];
      const m1 = p.memberStart[k + 1];
      if (m1 > m0) {
        p.travelled[k] += stepLen;
        if (!p.trailCount[k] || p.travelled[k] >= TRAIL_STEP) {
          p.travelled[k] = 0;
          const slot = (p.trailStart[k] + p.trailHead[k]) * 3;
          p.trail[slot] = x;
          p.trail[slot + 1] = z;
          p.trail[slot + 2] = yaw;
          p.trailHead[k] = (p.trailHead[k] + 1) % TRAIL;
          if (p.trailCount[k] < TRAIL) p.trailCount[k]++;
        }
        for (let m = m0; m < m1; m++) {
          // How many trail points back (0: the newest).
          const back = Math.min(p.trailCount[k] - 1, Math.round((p.memberBehind[m] * METER) / TRAIL_STEP));
          const slot = (p.trailStart[k] + ((p.trailHead[k] - 1 - back + TRAIL * 2) % TRAIL)) * 3;
          const mx = p.trail[slot];
          const mz = p.trail[slot + 1];
          const my = p.trail[slot + 2];
          const sx = mx + Math.cos(my) * p.memberSide[m] * METER;
          const sz = mz - Math.sin(my) * p.memberSide[m] * METER;
          const mi = p.memberInst[m];
          mi.position.set(sx, groundAt(sx, sz), sz);
          mi.yaw = my;
        }
      }
    }
    return moved;
  };
  return {
    all,
    step,
    /**
     * For the crowd stepped on the GPU (webgpu/crowd.ts): the network and the
     * people's arrays, and the decisions, which stay here. `wait` counts a
     * waiting person's wait down and, when it is over, sets them off (their
     * new path in `people.path[k]`): true if they walk now. `arrive`: the
     * GPU found them at the end of their trip.
     */
    brain: {
      net,
      people: p,
      wait(k: number, dt: number) {
        p.linger[k] -= dt;
        if (p.linger[k] > 0) return false;
        setOff(k);
        return p.linger[k] <= 0;
      },
      arrive(k: number) {
        p.i[k] = Math.max(0, p.path[k].length - 1);
        p.t[k] = 0;
        p.linger[k] = Math.max(1, -p.linger[k]);
      },
      trips: () => trips,
    },
    /** The state, for crowdData (a worker hands the crowd over). */
    state: { net, people: p, o },
    /** For ?depurar and the benchmarks: each person, made on asking. */
    get agents() {
      const out: { inst: ModelInstance; role: Role; goal: Goal; linger: number; home: number; speed: number; lane: number; members: { inst: ModelInstance; behind: number; side: number }[] }[] = [];
      for (let k = 0; k < N; k++) {
        const members = [];
        for (let m = p.memberStart[k]; m < p.memberStart[k + 1]; m++) members.push({ inst: p.memberInst[m], behind: p.memberBehind[m], side: p.memberSide[m] });
        out.push({ inst: p.inst[k], role: ROLES[p.role[k]], goal: GOALS[p.goal[k]], linger: p.linger[k], home: p.home[k], speed: p.speed[k], lane: p.lane[k], members });
      }
      return out;
    },
  };
}

